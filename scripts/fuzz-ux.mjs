#!/usr/bin/env node
/**
 * Automated UX & micro-interaction browser fuzzer (Issue #110).
 *
 * Uses puppeteer-core + CDP CSS.forcePseudoState against a built site served at
 * UX_FUZZ_BASE_URL (default http://127.0.0.1:4321).
 *
 * Usage:
 *   node scripts/fuzz-ux.mjs            # baseline/report mode (writes report, exits 0)
 *   node scripts/fuzz-ux.mjs --strict   # exits 1 when any UX finding is detected
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";
import {
  checkControlClipping,
  checkMobileInputFontSize,
  checkReducedMotionSuppression,
  checkTouchTarget,
  checkTransitionPolicy,
  checkViewportOverflow,
  DEFAULT_DIFF_PROPS,
  diffComputedStyles,
  summarizeFindings,
} from "./lib/ux-fuzzer-checks.mjs";

const BASE_URL = (
  process.env.UX_FUZZ_BASE_URL ?? "http://127.0.0.1:4321"
).replace(/\/+$/, "");
const REPORT_PATH = path.resolve(
  process.env.UX_FUZZ_REPORT_PATH ?? "test-results/ux-fuzz-report.json",
);
const STRICT = process.argv.includes("--strict");
const MAX_SAMPLES_PER_SIGNATURE = 4;

const ROUTES = [
  "/",
  "/power/",
  "/power/alteration/",
  "/power/casting-traditions/",
  "/feats/",
  "/tags/",
  "/power/classes/shifter/",
  "/search/",
  "/store/",
  "/preferences/",
  "/pages/",
];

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
  "*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; }";

const CHROME_CANDIDATES = [
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function resolveExplicitChrome() {
  const explicit =
    process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (!explicit) return null;
  if (!existsSync(explicit)) {
    throw new Error(`Configured Chrome executable does not exist: ${explicit}`);
  }
  return explicit;
}

function resolveChromePath() {
  const explicit = resolveExplicitChrome();
  if (explicit) return explicit;
  if (process.env.CI) {
    throw new Error("CI requires CHROME_PATH for the provisioned browser");
  }
  const executable = CHROME_CANDIDATES.find((candidate) =>
    existsSync(candidate),
  );
  if (!executable) {
    throw new Error(
      "Chrome not found; set CHROME_PATH before running the UX fuzzer",
    );
  }
  return executable;
}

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

async function runDesktopSweep(page, cdp, route) {
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "no-preference" },
  ]);
  await page.setViewport(DESKTOP_VIEWPORT);
  await gotoRoute(page, route, DESKTOP_VIEWPORT.name);
  await delay(150);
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
  return findings;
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

async function runMobileSweep(page, route, viewport) {
  await page.setViewport(viewport);
  await gotoRoute(page, route, viewport.name);
  await delay(150);

  const metrics = await readOverflowAndSticky(page);
  const controls = await collectMobileControls(page);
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

  for (const control of controls) {
    findings.push(
      ...evaluateMobileControl(route, viewport, control, metrics.stickyBottom),
    );
  }
  return findings;
}

function createInitialReport() {
  return {
    baseUrl: BASE_URL,
    strict: STRICT,
    generatedAt: new Date().toISOString(),
    routes: ROUTES,
    viewports: [DESKTOP_VIEWPORT, ...MOBILE_VIEWPORTS].map(
      ({ name, width, height }) => ({ name, width, height }),
    ),
    status: "starting",
    browser: { executablePath: null, version: null },
    summary: null,
  };
}

async function runAuditRoutes(page, cdp) {
  const allFindings = [];
  for (const route of ROUTES) {
    allFindings.push(...(await runDesktopSweep(page, cdp, route)));
    for (const viewport of MOBILE_VIEWPORTS) {
      allFindings.push(...(await runMobileSweep(page, route, viewport)));
    }
  }
  return allFindings;
}

async function closeBrowserSession(cdp, browser) {
  if (cdp) await cdp.detach().catch(() => {});
  if (browser) await browser.close().catch(() => {});
}

function recordReportResult(report, findings) {
  report.summary = summarizeFindings(findings);
  const failedStrict = STRICT && report.summary.total > 0;
  report.status = failedStrict ? "failed" : "completed";
  console.log(`\n${report.summary.text}`);
  console.log(
    `\nUX fuzz report written to ${path.relative(process.cwd(), REPORT_PATH)}`,
  );
  if (failedStrict) process.exitCode = 1;
}

async function openAuditSession(report) {
  const executablePath = resolveChromePath();
  report.browser.executablePath = executablePath;
  report.browser.version = execFileSync(executablePath, ["--version"], {
    encoding: "utf8",
    timeout: 5_000,
  }).trim();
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
  const report = createInitialReport();
  let session = { browser: null, cdp: null };

  try {
    session = await openAuditSession(report);
    const findings = await runAuditRoutes(session.page, session.cdp);
    recordReportResult(report, findings);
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
