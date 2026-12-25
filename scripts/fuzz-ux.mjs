#!/usr/bin/env node
/**
 * Automated UX & micro-interaction browser fuzzer (Issues #110, #313).
 *
 * Uses puppeteer-core + CDP CSS.forcePseudoState against a built site served at
 * UX_FUZZ_BASE_URL (default http://127.0.0.1:4321).
 *
 * Usage:
 *   node scripts/fuzz-ux.mjs                # enforces 0 errors + scripts/ux-fuzzer-budget.json
 *   node scripts/fuzz-ux.mjs --strict       # exits 1 when any finding (error or warn) exists
 *   node scripts/fuzz-ux.mjs --report-only  # writes report and exits 0 regardless of findings
 *   node scripts/fuzz-ux.mjs --write-budget # updates scripts/ux-fuzzer-budget.json from current warnings
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { PNG } from "pngjs";
import puppeteer from "puppeteer-core";
import {
  getChromeVersion,
  resolveChromePath,
  waitForAnimationFrames,
  waitForElementSettled,
  waitForPageSettled,
} from "./lib/chrome.mjs";
import {
  checkAnchorScrollMargin,
  checkControlClipping,
  checkCrossTabBannerDrift,
  checkDarkModeContrast,
  checkMobileInputFontSize,
  checkNativeSelectAppearance,
  checkNoPillShapedControl,
  checkPaintedInkCentering,
  checkReducedMotionSuppression,
  checkSvgUseTarget,
  checkToolbarRowHeights,
  checkTouchTarget,
  checkTransitionPolicy,
  checkViewportOverflow,
  DEFAULT_DIFF_PROPS,
  diffComputedStyles,
  evaluateUxFuzzerBudget,
  summarizeFindings,
} from "./lib/ux-fuzzer-checks.mjs";
import { SPHERES_UX_FUZZ_CONFIG } from "./lib/ux-fuzzer-config.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const BASE_URL = (
  process.env.UX_FUZZ_BASE_URL ?? "http://127.0.0.1:4321"
).replace(/\/+$/, "");
const REPORT_PATH = path.resolve(
  process.env.UX_FUZZ_REPORT_PATH ?? "test-results/ux-fuzz-report.json",
);
const BUDGET_PATH = path.resolve(
  process.env.UX_FUZZ_BUDGET_PATH ?? "scripts/ux-fuzzer-budget.json",
);
const STRICT = process.argv.includes("--strict");
const REPORT_ONLY = process.argv.includes("--report-only");
const WRITE_BUDGET = process.argv.includes("--write-budget");
const HAS_EXPLICIT_CONFIG = process.argv.includes("--config");
const MAX_SAMPLES_PER_SIGNATURE = 4;

const DESKTOP_VIEWPORT = {
  name: "desktop",
  width: 1280,
  height: 900,
  deviceScaleFactor: 1,
};

const MOBILE_VIEWPORTS = [
  {
    name: "mobile-390",
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  },
  {
    name: "mobile-360",
    width: 360,
    height: 800,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  },
];

const MICRO_INTERACTION_SELECTOR = [
  "button",
  "a.btn",
  "a.pub-btn",
  "a.tab",
  "a.entry-card",
  "a.build-link",
  '[role="button"]',
  '[role="tab"]',
  "summary",
  "label.sphere-seg-option",
].join(", ");

const TOUCH_CONTROL_SELECTOR = [
  "button",
  "a[href]",
  "input",
  "select",
  "textarea",
  '[role="button"]',
  '[role="tab"]',
  "summary",
  "label.sphere-seg-option",
].join(", ");

const PSEUDO_CHECKS = [
  { states: ["hover"], category: "missing-hover", label: ":hover" },
  { states: ["active"], category: "missing-active", label: ":active" },
  {
    states: ["focus-visible"],
    category: "missing-focus-visible",
    label: ":focus-visible",
  },
];

const NO_TRANSITION_STYLE_ID = "__ux-fuzz-no-transition";
const NO_TRANSITION_CSS =
  "*, *::before, *::after, *::placeholder { transition: none !important; transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; }";

function makeFinding(route, viewport, category, severity, selector, message) {
  return { route, viewport, category, severity, selector, message };
}

async function installDomHelpers(page) {
  await page.evaluateOnNewDocument(() => {
    function describe(el) {
      const tag = el.tagName.toLowerCase();
      if (el.id) return `${tag}#${el.id}`;
      const cls = [...el.classList].slice(0, 2).join(".");
      return cls ? `${tag}.${cls}` : tag;
    }

    function hasVisibleStyles(el) {
      const style = getComputedStyle(el);
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.opacity !== "0"
      );
    }

    function isDisabledControl(el) {
      if (el.closest("[hidden]") || el.matches(":disabled")) return true;
      if (
        el.classList.contains("ts-hidden-accessible") ||
        el.classList.contains("ts-hidden-select")
      ) {
        return true;
      }
      return el.getAttribute("aria-disabled") === "true";
    }

    function hasPositiveRect(el) {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function isVisibleControl(el) {
      if (isDisabledControl(el)) return false;
      return hasVisibleStyles(el) && hasPositiveRect(el);
    }

    function isVisibleElement(el) {
      if (el.closest("[hidden]")) return false;
      return hasVisibleStyles(el) && hasPositiveRect(el);
    }

    function pickProps(style, props) {
      const out = {};
      for (const prop of props) out[prop] = style[prop] || "";
      return out;
    }

    function isHorizontalScroller(el) {
      const overflowX = getComputedStyle(el).overflowX;
      return (
        (overflowX === "auto" || overflowX === "scroll") &&
        el.scrollWidth > el.clientWidth
      );
    }

    function isBodyAncestor(el) {
      return Boolean(
        el && el !== document.body && el !== document.documentElement,
      );
    }

    function hasHorizontalScrollAncestor(el) {
      for (
        let cur = el.parentElement;
        isBodyAncestor(cur);
        cur = cur.parentElement
      ) {
        if (isHorizontalScroller(cur)) return true;
      }
      return false;
    }

    window.__uxFuzzDom = {
      describe,
      hasHorizontalScrollAncestor,
      isVisibleControl,
      isVisibleElement,
      pickProps,
    };
  });
}

async function setNoTransitionOverride(page, enabled) {
  await page.evaluate(
    (styleId, css, active) => {
      const existing = document.getElementById(styleId);
      if (!active) {
        existing?.remove();
        return;
      }
      if (existing) return;
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = css;
      document.head.appendChild(style);
    },
    NO_TRANSITION_STYLE_ID,
    NO_TRANSITION_CSS,
    enabled,
  );
}

async function sampleDesktopControls(page) {
  return page.evaluate(
    (selector, maxPerSig) => {
      const helpers = window.__uxFuzzDom;
      const seen = new Map();
      const targets = [];

      function shouldSkip(el, count) {
        return !el.id && count >= maxPerSig;
      }

      function tryAddSample(el) {
        if (!helpers.isVisibleControl(el)) return;
        const sig = `${el.tagName.toLowerCase()}|${el.className}`;
        const count = seen.get(sig) || 0;
        if (shouldSkip(el, count)) return;
        seen.set(sig, count + 1);
        const token = String(targets.length);
        el.dataset.uxFuzzId = token;
        targets.push({ token, selector: helpers.describe(el) });
      }

      for (const el of document.querySelectorAll(selector)) {
        tryAddSample(el);
      }
      return targets;
    },
    MICRO_INTERACTION_SELECTOR,
    MAX_SAMPLES_PER_SIGNATURE,
  );
}

async function readElementSnapshot(page, token, props) {
  return page.evaluate(
    (id, diffProps) => {
      const el = document.querySelector(`[data-ux-fuzz-id="${id}"]`);
      if (!el) return null;
      const pick = window.__uxFuzzDom.pickProps;
      const base = getComputedStyle(el);
      const childStyles = [...el.children]
        .slice(0, 6)
        .map((child) => getComputedStyle(child));
      return {
        base: {
          cursor: base.cursor,
          transitionProperty: base.transitionProperty,
          transitionDuration: base.transitionDuration,
          childTransitions: childStyles.map((style) => ({
            transitionProperty: style.transitionProperty,
            transitionDuration: style.transitionDuration,
          })),
        },
        snapshot: {
          target: pick(base, diffProps),
          children: childStyles.map((style) => pick(style, diffProps)),
          before: pick(getComputedStyle(el, "::before"), diffProps),
          after: pick(getComputedStyle(el, "::after"), diffProps),
        },
      };
    },
    token,
    props,
  );
}

function collectBaseControlFindings(route, selector, base) {
  const findings = [];
  if (base.cursor !== "pointer") {
    findings.push(
      makeFinding(
        route,
        DESKTOP_VIEWPORT.name,
        "missing-cursor-pointer",
        "warn",
        selector,
        `Interactive control has cursor "${base.cursor}" instead of "pointer"`,
      ),
    );
  }
  const transition = checkTransitionPolicy(base);
  if (transition.reasons.includes("transition-all")) {
    findings.push(
      makeFinding(
        route,
        DESKTOP_VIEWPORT.name,
        "transition-all",
        "error",
        selector,
        `Uses "transition: all" (${base.transitionDuration})`,
      ),
    );
  }
  if (transition.reasons.includes("missing-transition")) {
    findings.push(
      makeFinding(
        route,
        DESKTOP_VIEWPORT.name,
        "missing-transition",
        "warn",
        selector,
        "Interactive control has no explicit non-zero CSS transition",
      ),
    );
  }
  return findings;
}

async function resolveNodeId(cdp, rootNodeId, token) {
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: rootNodeId,
    selector: `[data-ux-fuzz-id="${token}"]`,
  });
  return nodeId || null;
}

async function checkSinglePseudoState(
  page,
  cdp,
  route,
  control,
  nodeId,
  check,
) {
  await cdp.send("CSS.forcePseudoState", {
    nodeId,
    forcedPseudoClasses: check.states,
  });
  const after = await readElementSnapshot(
    page,
    control.token,
    DEFAULT_DIFF_PROPS,
  );
  if (!after) return null;
  const diff = diffComputedStyles(
    control.beforeSnapshot,
    after.snapshot,
    DEFAULT_DIFF_PROPS,
  );
  if (diff.changed) return null;
  const severity =
    check.category === "missing-focus-visible" ? "error" : "warn";
  return makeFinding(
    route,
    DESKTOP_VIEWPORT.name,
    check.category,
    severity,
    control.selector,
    `No visual style change detected on ${check.label}`,
  );
}

async function checkPseudoStatesForControl(
  page,
  cdp,
  rootNodeId,
  route,
  control,
) {
  const nodeId = await resolveNodeId(cdp, rootNodeId, control.token);
  if (!nodeId) return [];
  const findings = [];
  for (const check of PSEUDO_CHECKS) {
    const finding = await checkSinglePseudoState(
      page,
      cdp,
      route,
      control,
      nodeId,
      check,
    );
    if (finding) findings.push(finding);
  }
  await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
  return findings;
}

async function checkReducedMotionOnPage(page, route, controls) {
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "reduce" },
  ]);
  const styles = await page.evaluate(
    (tokens) => {
      return tokens.map((token) => {
        const el = document.querySelector(`[data-ux-fuzz-id="${token}"]`);
        if (!el) return null;
        const style = getComputedStyle(el);
        return {
          transitionProperty: style.transitionProperty,
          transitionDuration: style.transitionDuration,
          animationName: style.animationName,
          animationDuration: style.animationDuration,
        };
      });
    },
    controls.map((c) => c.token),
  );

  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "no-preference" },
    { name: "prefers-color-scheme", value: "light" },
  ]);

  const findings = [];
  for (let i = 0; i < controls.length; i += 1) {
    const style = styles[i];
    if (!style) continue;
    const check = checkReducedMotionSuppression(style);
    if (!check.ok) {
      findings.push(
        makeFinding(
          route,
          DESKTOP_VIEWPORT.name,
          "reduced-motion-unsuppressed",
          "error",
          controls[i].selector,
          `Unsuppressed motion under prefers-reduced-motion: ${check.reasons.join(", ")}`,
        ),
      );
    }
  }
  return findings;
}

function isAcceptedResponse(res) {
  if (!res) return false;
  return res.ok() || res.status() === 304;
}

async function gotoRoute(page, route, viewportName) {
  const url = `${BASE_URL}${route}`;
  const res = await page.goto(url, { waitUntil: "load" });
  if (isAcceptedResponse(res)) return;
  const status = res?.status() ?? "no response";
  throw new Error(`Failed to load ${url} (${viewportName}): HTTP ${status}`);
}

async function runDesktopSweep(page, cdp, route, config) {
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "no-preference" },
    { name: "prefers-color-scheme", value: "light" },
  ]);
  await page.setViewport(DESKTOP_VIEWPORT);
  await gotoRoute(page, route, DESKTOP_VIEWPORT.name);
  await waitForPageSettled(page);
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });

  const sampled = await sampleDesktopControls(page);
  const findings = [];
  const prepared = [];

  for (const item of sampled) {
    const initial = await readElementSnapshot(
      page,
      item.token,
      DEFAULT_DIFF_PROPS,
    );
    if (!initial) continue;
    findings.push(
      ...collectBaseControlFindings(route, item.selector, initial.base),
    );
    prepared.push({ ...item, beforeSnapshot: initial.snapshot });
  }

  await setNoTransitionOverride(page, true);
  try {
    for (const control of prepared) {
      findings.push(
        ...(await checkPseudoStatesForControl(
          page,
          cdp,
          root.nodeId,
          route,
          control,
        )),
      );
    }
  } finally {
    await setNoTransitionOverride(page, false);
  }

  findings.push(...(await checkReducedMotionOnPage(page, route, prepared)));
  findings.push(
    ...(await runDesktopVisualChecks(
      page,
      route,
      DESKTOP_VIEWPORT.name,
      config,
    )),
  );
  if (route === config.builderRoute && config.builderTabSelector) {
    const builderTab = await page.$(config.builderTabSelector);
    if (builderTab) {
      await builderTab.click();
      if (config.builderReadySelector) {
        await waitForElementSettled(page, config.builderReadySelector);
      } else {
        await waitForAnimationFrames(page, 2);
      }
      findings.push(
        ...(await runDesktopVisualChecks(
          page,
          `${route}#builder`,
          DESKTOP_VIEWPORT.name,
          config,
        )),
      );
    }
  }
  return findings;
}

async function collectDesktopVisualSnapshot(page, toolbarSelectors) {
  return page.evaluate((sels) => {
    const helpers = window.__uxFuzzDom;

    function resolveToolbarTarget(child) {
      if (!helpers.isVisibleElement(child)) return null;
      if (child.matches(".info-tooltip, .sphere-wb-status-text")) return null;
      if (child.matches(".browse-filter-group, .sp-filter-group")) {
        return (
          child.querySelector(".ts-wrapper .ts-control") ||
          child.querySelector(
            "select:not(.ts-hidden-select):not(.ts-hidden-accessible)",
          ) ||
          child.querySelector("input")
        );
      }
      if (child.matches(".select-wrap, .browse-sort-wrap, .ts-wrapper")) {
        return child.querySelector(".ts-control, select") || child;
      }
      return child;
    }

    function collectToolbarItems(container) {
      const items = [];
      for (const child of container.children) {
        const target = resolveToolbarTarget(child);
        if (!target || !helpers.isVisibleElement(target)) continue;
        const rect = target.getBoundingClientRect();
        items.push({
          selector: helpers.describe(target),
          top: rect.top,
          left: rect.left,
          height: rect.height,
        });
      }
      return items;
    }

    const selects = [...document.querySelectorAll("select")]
      .filter((el) => helpers.isVisibleElement(el))
      .map((el) => {
        const s = getComputedStyle(el);
        return {
          selector: helpers.describe(el),
          tagName: "select",
          classList: [...el.classList],
          appearance: s.appearance,
          webkitAppearance: s.getPropertyValue("-webkit-appearance"),
        };
      });

    const definedIds = [...document.querySelectorAll("[id]")]
      .map((el) => el.id)
      .filter(Boolean);
    const svgUses = [...document.querySelectorAll("svg use")].map((el) => ({
      selector: helpers.describe(el.closest("svg") || el),
      href: el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "",
    }));

    const headerBottom = [...document.querySelectorAll(".site-header-wrap")]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.top <= 10)
      .reduce((max, r) => Math.max(max, r.bottom), 0);

    const anchorHeadings = [
      ...document.querySelectorAll(
        "h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]",
      ),
    ]
      .filter(
        (el) =>
          !el.closest(".site-header-wrap") && helpers.isVisibleElement(el),
      )
      .map((el) => ({
        selector: helpers.describe(el),
        scrollMarginTopPx:
          Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0,
      }));

    const toolbars = [...document.querySelectorAll(sels.join(", "))]
      .filter((c) => helpers.isVisibleElement(c))
      .map((c) => ({
        container: helpers.describe(c),
        items: collectToolbarItems(c),
      }))
      .filter((t) => t.items.length >= 2);

    const pillControlSelector =
      'a, button, input, select, [role="button"], [role="tab"], summary';
    const pillControls = [...document.querySelectorAll(pillControlSelector)]
      .filter((el) => helpers.isVisibleControl(el))
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          selector: helpers.describe(el),
          tagName: el.tagName.toLowerCase(),
          inputType: el.getAttribute("type") ?? "",
          role: el.getAttribute("role") ?? "",
          rect: { width: rect.width, height: rect.height },
          radii: {
            borderTopLeftRadius: s.borderTopLeftRadius,
            borderTopRightRadius: s.borderTopRightRadius,
            borderBottomRightRadius: s.borderBottomRightRadius,
            borderBottomLeftRadius: s.borderBottomLeftRadius,
          },
        };
      });

    return {
      selects,
      definedIds,
      svgUses,
      headerBottom,
      anchorHeadings,
      toolbars,
      pillControls,
    };
  }, toolbarSelectors);
}

async function collectDarkNightControls(page, darkTheme) {
  const themeName = darkTheme?.name ?? "dark-night";
  const themePolarity = darkTheme?.polarity ?? "dark";
  await setNoTransitionOverride(page, true);
  try {
    return await page.evaluate(
      (name, polarity) => {
        const helpers = window.__uxFuzzDom;
        const root = document.documentElement;
        const prevTheme = root.getAttribute("data-theme");
        const prevPolarity = root.getAttribute("data-polarity");
        void root.offsetHeight;
        root.setAttribute("data-theme", name);
        root.setAttribute("data-polarity", polarity);
        void root.offsetHeight;

        try {
          const sel =
            'button, a.btn, input, select, textarea, .ts-control, [role="button"], [role="tab"], summary';
          const controls = [...document.querySelectorAll(sel)].filter((el) =>
            helpers.isVisibleControl(el),
          );
          return controls.map((el) => {
            const s = getComputedStyle(el);
            const bgChain = [];
            for (let cur = el; cur; cur = cur.parentElement) {
              bgChain.push(getComputedStyle(cur).backgroundColor);
            }
            const hasPh =
              el.matches("input[placeholder], textarea[placeholder]") &&
              (el.getAttribute("placeholder") || "").length > 0;
            const ph = hasPh ? getComputedStyle(el, "::placeholder") : null;
            return {
              selector: helpers.describe(el),
              color: s.color,
              opacity: Number.parseFloat(s.opacity) || 1,
              bgChain,
              phColor: ph ? ph.color : null,
              phOpacity: ph ? Number.parseFloat(ph.opacity) || 1 : 1,
            };
          });
        } finally {
          if (prevTheme === null) root.removeAttribute("data-theme");
          else root.setAttribute("data-theme", prevTheme);
          if (prevPolarity === null) root.removeAttribute("data-polarity");
          else root.setAttribute("data-polarity", prevPolarity);
          void root.offsetHeight;
        }
      },
      themeName,
      themePolarity,
    );
  } finally {
    await setNoTransitionOverride(page, false);
  }
}

function evaluateDesktopSnapshotFindings(route, viewportName, snapshot) {
  const findings = [];
  const definedIds = new Set(snapshot.definedIds);

  for (const sel of snapshot.selects) {
    const res = checkNativeSelectAppearance(sel);
    if (!res.ok) {
      findings.push(
        makeFinding(
          route,
          viewportName,
          "native-select-arrow",
          "error",
          sel.selector,
          `Visible <select> has appearance="${res.appearance}" instead of "none"`,
        ),
      );
    }
  }

  for (const use of snapshot.svgUses) {
    const res = checkSvgUseTarget(use.href, definedIds);
    if (!res.ok) {
      findings.push(
        makeFinding(
          route,
          viewportName,
          "broken-svg-use",
          "error",
          use.selector,
          `SVG <use> references missing symbol "${use.href}"`,
        ),
      );
    }
  }

  for (const heading of snapshot.anchorHeadings) {
    const res = checkAnchorScrollMargin(
      heading.scrollMarginTopPx,
      snapshot.headerBottom,
    );
    if (!res.ok) {
      findings.push(
        makeFinding(
          route,
          viewportName,
          "anchor-under-sticky-header",
          "error",
          heading.selector,
          `Anchored heading scroll-margin-top (${res.scrollMarginTopPx}px) < header clearance (${res.minClearancePx}px)`,
        ),
      );
    }
  }

  for (const toolbar of snapshot.toolbars) {
    const res = checkToolbarRowHeights(toolbar.items);
    for (const v of res.violations) {
      findings.push(
        makeFinding(
          route,
          viewportName,
          "toolbar-height-mismatch",
          "error",
          toolbar.container,
          `Toolbar row height mismatch of ${v.diffPx.toFixed(1)}px (${v.minHeight.toFixed(1)}px..${v.maxHeight.toFixed(1)}px) across [${v.selectors.join(", ")}]`,
        ),
      );
    }
  }

  for (const ctrl of snapshot.pillControls ?? []) {
    const res = checkNoPillShapedControl(ctrl.rect, ctrl.radii, {
      tagName: ctrl.tagName,
      inputType: ctrl.inputType,
      role: ctrl.role,
    });
    if (!res.ok) {
      findings.push(
        makeFinding(
          route,
          viewportName,
          "pill-shaped-control",
          "error",
          ctrl.selector,
          `Rectangular control (${Math.round(res.width)}x${Math.round(res.height)}px) has pill border-radius (${res.maxCornerRadius.toFixed(1)}px >= ${res.threshold.toFixed(1)}px)`,
        ),
      );
    }
  }
  return findings;
}

function evaluateDarkContrastFindings(route, viewportName, controls) {
  const findings = [];
  for (const ctrl of controls) {
    const ctrlContrast = checkDarkModeContrast(ctrl.color, ctrl.bgChain, {
      kind: "control",
      opacity: ctrl.opacity,
    });
    if (!ctrlContrast.ok && !ctrlContrast.exempt) {
      findings.push(
        makeFinding(
          route,
          viewportName,
          "dark-mode-control-contrast",
          "error",
          ctrl.selector,
          `Control contrast in dark-night is ${ctrlContrast.ratio.toFixed(2)}:1 (< ${ctrlContrast.minRatio}:1)`,
        ),
      );
    }
    if (ctrl.phColor) {
      const phContrast = checkDarkModeContrast(ctrl.phColor, ctrl.bgChain, {
        kind: "placeholder",
        opacity: ctrl.phOpacity,
      });
      if (!phContrast.ok && !phContrast.exempt) {
        findings.push(
          makeFinding(
            route,
            viewportName,
            "dark-mode-placeholder-contrast",
            "error",
            ctrl.selector,
            `Placeholder contrast in dark-night is ${phContrast.ratio.toFixed(2)}:1 (< ${phContrast.minRatio}:1)`,
          ),
        );
      }
    }
  }
  return findings;
}

async function runDesktopVisualChecks(page, route, viewportName, config) {
  const snapshot = await collectDesktopVisualSnapshot(
    page,
    config.toolbarRowSelectors,
  );
  const darkControls = await collectDarkNightControls(page, config.darkTheme);
  return [
    ...evaluateDesktopSnapshotFindings(route, viewportName, snapshot),
    ...evaluateDarkContrastFindings(route, viewportName, darkControls),
  ];
}

async function readOverflowAndSticky(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const stickyBottom = [...document.querySelectorAll(".site-header-wrap")]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.top <= 10)
      .reduce((max, r) => Math.max(max, r.bottom), 0);
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      stickyBottom,
    };
  });
}

async function collectMobileControls(page) {
  return page.evaluate((selector) => {
    const helpers = window.__uxFuzzDom;
    const proseScope =
      ".entry-description, .talent-body, .tag-tooltip-desc, .tag-row-desc, .article-content, p, li";
    const controls = [];

    for (const el of document.querySelectorAll(selector)) {
      if (!helpers.isVisibleControl(el)) continue;
      const r = el.getBoundingClientRect();
      controls.push({
        selector: helpers.describe(el),
        tagName: el.tagName.toLowerCase(),
        inputType: el.getAttribute("type") ?? "",
        fontSizePx: Number.parseFloat(getComputedStyle(el).fontSize),
        classList: [...el.classList],
        inProse: Boolean(el.closest(proseScope)),
        insideStickyHeader: Boolean(el.closest(".site-header-wrap")),
        insideHorizontalScroller: helpers.hasHorizontalScrollAncestor(el),
        rect: {
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        },
      });
    }
    return controls;
  }, TOUCH_CONTROL_SELECTOR);
}

function evaluateMobileControl(route, viewport, control, stickyBottom) {
  const findings = [];
  const touch = checkTouchTarget(control.rect, control);
  if (!touch.ok) {
    findings.push(
      makeFinding(
        route,
        viewport.name,
        "touch-target-small",
        "warn",
        control.selector,
        `Touch target ${Math.round(touch.width)}x${Math.round(touch.height)}px is below ${touch.minSize}x${touch.minSize}px`,
      ),
    );
  }

  const fontCheck = checkMobileInputFontSize(
    control.tagName,
    control.fontSizePx,
    control.inputType,
  );
  if (!fontCheck.ok) {
    findings.push(
      makeFinding(
        route,
        viewport.name,
        "ios-input-font-size",
        "error",
        control.selector,
        `Computed font-size ${fontCheck.fontSizePx}px is below ${fontCheck.minFontSizePx}px (triggers iOS zoom)`,
      ),
    );
  }

  const clipping = checkControlClipping(
    control.rect,
    viewport.width,
    stickyBottom,
    {
      insideStickyHeader: control.insideStickyHeader,
      insideHorizontalScroller: control.insideHorizontalScroller,
      tolerance: 0.5,
    },
  );
  if (!clipping.ok) {
    findings.push(
      makeFinding(
        route,
        viewport.name,
        "control-clipping",
        "error",
        control.selector,
        `Control layout violation: ${clipping.reasons.join(", ")}`,
      ),
    );
  }
  return findings;
}

async function collectMobileAnchors(page) {
  return page.evaluate(() => {
    const helpers = window.__uxFuzzDom;
    const stickyOutlineH = [...document.querySelectorAll(".mobile-toc--sticky")]
      .filter((el) => helpers.isVisibleElement(el))
      .reduce((max, el) => Math.max(max, el.getBoundingClientRect().height), 0);
    const headings = [
      ...document.querySelectorAll(
        "h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]",
      ),
    ]
      .filter(
        (el) =>
          !el.closest(".site-header-wrap") && helpers.isVisibleElement(el),
      )
      .map((el) => ({
        selector: helpers.describe(el),
        scrollMarginTopPx:
          Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0,
      }));
    return { stickyOutlineH, headings };
  });
}

async function runMobileSweep(page, route, viewport, config) {
  await page.setViewport(viewport);
  await gotoRoute(page, route, viewport.name);
  await waitForPageSettled(page);
  const readySelector = config.mobileReadyChecks?.[route];
  if (readySelector) {
    await page
      .waitForFunction(
        (sel) => {
          const el = document.querySelector(sel);
          return !el || el.hidden || getComputedStyle(el).display === "none";
        },
        { timeout: 3000 },
        readySelector,
      )
      .catch(() => {});
    await waitForAnimationFrames(page, 2);
  }

  const metrics = await readOverflowAndSticky(page);
  const controls = await collectMobileControls(page);
  const anchors = await collectMobileAnchors(page);
  const findings = [];
  const overflow = checkViewportOverflow(
    metrics.scrollWidth,
    metrics.clientWidth,
  );
  if (!overflow.ok) {
    findings.push(
      makeFinding(
        route,
        viewport.name,
        "horizontal-overflow",
        "error",
        "html",
        `Horizontal overflow of ${overflow.overflowPx}px (scrollWidth=${overflow.scrollWidth}, clientWidth=${overflow.clientWidth})`,
      ),
    );
  }

  for (const heading of anchors.headings) {
    const res = checkAnchorScrollMargin(
      heading.scrollMarginTopPx,
      metrics.stickyBottom,
      { extraClearancePx: anchors.stickyOutlineH },
    );
    if (!res.ok) {
      findings.push(
        makeFinding(
          route,
          viewport.name,
          "anchor-under-sticky-header",
          "error",
          heading.selector,
          `Anchored heading scroll-margin-top (${res.scrollMarginTopPx}px) < header + outline clearance (${res.minClearancePx}px)`,
        ),
      );
    }
  }

  for (const control of controls) {
    findings.push(
      ...evaluateMobileControl(route, viewport, control, metrics.stickyBottom),
    );
  }
  return findings;
}

async function runCrossTabBannerCheck(page, config) {
  const bannerRoutes = config.systemBannerRoutes ?? [];
  if (bannerRoutes.length < 2) return [];
  const bcSelector =
    config.bannerSelectors?.breadcrumb ??
    ".system-collage-copy .breadcrumb, .breadcrumb";
  const headingSelector =
    config.bannerSelectors?.heading ?? ".system-collage-copy h1, main h1, h1";
  const containerSelector =
    config.bannerSelectors?.container ?? ".system-collage-banner";
  const referenceRoute =
    config.bannerSelectors?.referenceRoute ?? bannerRoutes[0];

  await page.setViewport(DESKTOP_VIEWPORT);
  const samples = [];
  for (const route of bannerRoutes) {
    await gotoRoute(page, route, DESKTOP_VIEWPORT.name);
    await waitForPageSettled(page);
    await page
      .waitForFunction(
        (bcSel, h1Sel) =>
          Boolean(
            document.querySelector(bcSel) && document.querySelector(h1Sel),
          ),
        { timeout: 5_000 },
        bcSelector,
        headingSelector,
      )
      .catch(() => {});
    const coords = await page.evaluate(
      (bcSel, h1Sel) => {
        const bc = document.querySelector(bcSel);
        const h1 = document.querySelector(h1Sel);
        return {
          breadcrumbTop: bc ? bc.getBoundingClientRect().top : Number.NaN,
          h1Top: h1 ? h1.getBoundingClientRect().top : Number.NaN,
        };
      },
      bcSelector,
      headingSelector,
    );
    samples.push({ route, ...coords });
  }
  const res = checkCrossTabBannerDrift(samples);
  if (res.ok) return [];
  const detail = samples
    .map(
      (s) =>
        `${s.route}(bc=${s.breadcrumbTop.toFixed(1)}, h1=${s.h1Top.toFixed(1)})`,
    )
    .join(", ");
  return [
    makeFinding(
      referenceRoute,
      DESKTOP_VIEWPORT.name,
      "cross-tab-banner-drift",
      "error",
      containerSelector,
      `Banner vertical drift (${res.reasons.join(", ")}): bcDrift=${res.breadcrumbDriftPx.toFixed(2)}px, h1Drift=${res.h1DriftPx.toFixed(2)}px [${detail}]`,
    ),
  ];
}

async function measureSingleButtonInk(page, route, selector) {
  const handle = await page.$(selector);
  if (!handle) {
    return makeFinding(
      route,
      DESKTOP_VIEWPORT.name,
      "icon-not-centered",
      "error",
      selector,
      `Icon-only button "${selector}" was not found for centering check`,
    );
  }
  const meta = await page.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      width: r.width,
      height: r.height,
      borderRadius: cs.borderRadius,
      borderLeft: Number.parseFloat(cs.borderLeftWidth) || 0,
      borderTop: Number.parseFloat(cs.borderTopWidth) || 0,
    };
  }, handle);

  if (meta.width <= 0 || meta.height <= 0) {
    return makeFinding(
      route,
      DESKTOP_VIEWPORT.name,
      "icon-not-centered",
      "error",
      selector,
      `Icon-only button "${selector}" is not visible (${meta.width}x${meta.height})`,
    );
  }

  const buf = await handle.screenshot();
  const png = PNG.sync.read(buf);
  const insetPx = Math.max(
    2,
    Math.ceil(Math.max(meta.borderLeft, meta.borderTop)) + 2,
  );
  const isCircle =
    meta.borderRadius.includes("50%") ||
    Number.parseFloat(meta.borderRadius) >=
      Math.min(meta.width, meta.height) / 2;

  const check = checkPaintedInkCentering(png.data, png.width, png.height, {
    insetPx,
    isCircle,
  });
  if (check.ok) return null;
  return makeFinding(
    route,
    DESKTOP_VIEWPORT.name,
    "icon-not-centered",
    "error",
    selector,
    `Icon painted ink off-center (${check.reason}): dx=${Number(check.dx).toFixed(2)}px, dy=${Number(check.dy).toFixed(2)}px`,
  );
}

async function runIconCenteringChecks(page, config) {
  const checks = config.iconCenteringChecks ?? [];
  const findings = [];
  let currentRoute = null;
  await page.setViewport(DESKTOP_VIEWPORT);

  for (const spec of checks) {
    if (spec.route !== currentRoute) {
      await gotoRoute(page, spec.route, DESKTOP_VIEWPORT.name);
      await waitForPageSettled(page);
      currentRoute = spec.route;
    }
    if (spec.clickBefore) {
      await page.waitForSelector(spec.clickBefore, { timeout: 10_000 });
      await page.click(spec.clickBefore);
    }
    if (typeof spec.scrollY === "number") {
      await page.evaluate((y) => window.scrollTo(0, y), spec.scrollY);
      await page.waitForFunction(
        (targetY) => Math.abs(window.scrollY - targetY) <= 4,
        { timeout: 5_000 },
        spec.scrollY,
      );
    }
    if (spec.waitForSelector) {
      await waitForElementSettled(page, spec.waitForSelector);
    }
    if (spec.scrollIntoView) {
      await page.evaluate(
        (sel) =>
          document.querySelector(sel)?.scrollIntoView({ block: "center" }),
        spec.scrollIntoView,
      );
      await waitForElementSettled(page, spec.selector);
    }
    const finding = await measureSingleButtonInk(
      page,
      spec.reportRoute ?? spec.route,
      spec.selector,
    );
    if (finding) findings.push(finding);
    if (spec.clickAfter) {
      await page.click(spec.clickAfter);
      await waitForAnimationFrames(page, 2);
    }
  }

  return findings;
}

async function resolveUxFuzzConfig() {
  if (!HAS_EXPLICIT_CONFIG) return SPHERES_UX_FUZZ_CONFIG;
  const loaded = await loadVerifyConfig();
  return (
    (await resolveConfigSection(loaded.uxFuzz, loaded)) ??
    SPHERES_UX_FUZZ_CONFIG
  );
}

function createInitialReport(config) {
  return {
    baseUrl: BASE_URL,
    strict: STRICT,
    generatedAt: new Date().toISOString(),
    routes: config.routes,
    viewports: [DESKTOP_VIEWPORT, ...MOBILE_VIEWPORTS].map(
      ({ name, width, height }) => ({ name, width, height }),
    ),
    status: "starting",
    browser: { executablePath: null, version: null },
    summary: null,
    ratchet: null,
  };
}

async function runAuditRoutes(page, cdp, config) {
  const allFindings = [];
  for (const route of config.routes) {
    allFindings.push(...(await runDesktopSweep(page, cdp, route, config)));
    for (const viewport of MOBILE_VIEWPORTS) {
      allFindings.push(
        ...(await runMobileSweep(page, route, viewport, config)),
      );
    }
  }
  allFindings.push(...(await runCrossTabBannerCheck(page, config)));
  allFindings.push(...(await runIconCenteringChecks(page, config)));
  return allFindings;
}

async function closeBrowserSession(cdp, browser) {
  if (cdp) await cdp.detach().catch(() => {});
  if (browser) await browser.close().catch(() => {});
}

function loadBudget() {
  if (!existsSync(BUDGET_PATH)) {
    return { warnings: {}, uniqueWarnings: {} };
  }
  return JSON.parse(readFileSync(BUDGET_PATH, "utf8"));
}

async function writeBudgetFile(ratchet) {
  const payload = {
    $comment:
      "Conflict-free UX fuzzer warning ratchet (Issues #110, #313). Errors must always be 0. Raw counts in `warnings` fail if exceeded; categories in `uniqueWarnings` track distinct `(viewport, route, selector)` UI signatures so benign content additions (more hub links or rows) do not flake CI while new small-control components or regressed routes fail.",
    warnings: ratchet.warningCounts,
    uniqueWarnings: ratchet.uniqueWarningCounts,
  };
  await writeFile(BUDGET_PATH, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(
    `Updated UX fuzzer budget at ${path.relative(process.cwd(), BUDGET_PATH)}`,
  );
}

async function recordReportResult(report, findings) {
  report.summary = summarizeFindings(findings);
  const budget = loadBudget();
  const ratchet = evaluateUxFuzzerBudget(
    { ...report.summary, findings },
    budget,
  );
  report.ratchet = ratchet;

  if (WRITE_BUDGET) {
    await writeBudgetFile(ratchet);
  }

  const failedStrict = STRICT && report.summary.total > 0;
  const failedRatchet = !REPORT_ONLY && !WRITE_BUDGET && !ratchet.passed;
  const failed = failedStrict || failedRatchet;
  report.status = failed ? "failed" : "completed";

  console.log(`\n${report.summary.text}`);
  if (ratchet.reductions.length > 0) {
    console.log(
      "\nUX fuzzer budget can be tightened (lower scripts/ux-fuzzer-budget.json):",
    );
    for (const line of ratchet.reductions) console.log(`  ${line}`);
  }
  if (failedRatchet) {
    console.error("\nUX fuzzer ratchet failed:");
    for (const line of ratchet.violations) console.error(`  ${line}`);
  }
  console.log(
    `\nUX fuzz report written to ${path.relative(process.cwd(), REPORT_PATH)}`,
  );
  if (failed) process.exitCode = 1;
}

async function openAuditSession(report) {
  const executablePath = resolveChromePath({ purpose: "the UX fuzzer" });
  report.browser.executablePath = executablePath;
  report.browser.version = getChromeVersion(executablePath);
  console.log(`Chrome executable: ${executablePath}`);
  console.log(`Chrome version: ${report.browser.version}`);

  const browser = await puppeteer.launch({
    headless: true,
    executablePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  let cdp = null;
  try {
    const page = await browser.newPage();
    await installDomHelpers(page);
    cdp = await page.createCDPSession();
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    return { browser, page, cdp };
  } catch (error) {
    await closeBrowserSession(cdp, browser);
    throw error;
  }
}

async function main() {
  await mkdir(path.dirname(REPORT_PATH), { recursive: true });
  const config = await resolveUxFuzzConfig();
  const report = createInitialReport(config);
  let session = { browser: null, cdp: null };

  try {
    session = await openAuditSession(report);
    const findings = await runAuditRoutes(session.page, session.cdp, config);
    await recordReportResult(report, findings);
  } catch (error) {
    report.status = "error";
    report.error = error instanceof Error ? error.stack : String(error);
    throw error;
  } finally {
    await closeBrowserSession(session.cdp, session.browser);
    await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
