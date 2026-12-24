#!/usr/bin/env node
/**
 * Deterministic CI flash & layout-shift invariant gate.
 *
 * Uses CDP `Fetch.enable` hold-and-release resource barriers, synchronous Astro
 * View Transition lifecycle probes, and above-the-fold eager-image checks to
 * deterministically detect visual flashes, FOUC, and layout shifts with zero
 * wall-clock timing flake.
 *
 * Usage:
 *   node scripts/check-flash-invariants.mjs [--dist dist] [--base-url http://127.0.0.1:4321] [--json <path>] [--markdown <path>]
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";
import {
  evaluateFlashAudit,
  FLASH_BARRIER_SCENARIOS,
  FLASH_EAGER_IMAGE_ROUTES,
  FLASH_VT_SCENARIOS,
  formatFlashAuditMarkdown,
} from "./lib/flash-invariants.mjs";
import { resolvePerfServer } from "./lib/perf-browser-server.mjs";
import { comparePngBuffers } from "./lib/visual-diff.mjs";

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

const CHROME_ARGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-background-networking",
  "--disable-default-apps",
  "--disable-extensions",
  "--disable-sync",
  "--metrics-recording-only",
  "--no-first-run",
  "--disable-renderer-backgrounding",
  "--disable-background-timer-throttling",
];

function parseCliArgs(argv) {
  const opts = {
    distDir: "dist",
    baseUrl:
      process.env.FLASH_INVARIANTS_BASE_URL ||
      process.env.PERF_BROWSER_BASE_URL ||
      "",
    jsonOut: "",
    markdownOut: "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dist" && argv[i + 1]) opts.distDir = argv[++i];
    else if (arg === "--base-url" && argv[i + 1]) opts.baseUrl = argv[++i];
    else if (arg === "--json" && argv[i + 1]) opts.jsonOut = argv[++i];
    else if (arg === "--markdown" && argv[i + 1]) opts.markdownOut = argv[++i];
  }
  return opts;
}

function findChromePath() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    "Chrome executable not found. Set CHROME_PATH or install Chrome/Chromium.",
  );
}

async function waitTwoFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

function seedStorageOnNewDocument(page, scenario) {
  const ls = scenario.localStorage ?? {};
  const ss = scenario.sessionStorage ?? {};
  return page.evaluateOnNewDocument(
    (localEntries, sessionEntries) => {
      window.__flashShiftSum = 0;
      window.__flashShiftEntries = [];
      window.__flashPageLoaded = false;
      document.addEventListener("astro:page-load", () => {
        window.__flashPageLoaded = true;
      });
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__flashShiftSum += entry.value || 0;
            const sources = (entry.sources || []).slice(0, 3).map((s) => {
              const n = s.node;
              const tag = n ? `${n.tagName}${n.id ? `#${n.id}` : ""}` : "null";
              const cls =
                n && typeof n.className === "string" && n.className.trim()
                  ? `.${n.className.trim().split(/\s+/).slice(0, 2).join(".")}`
                  : "";
              return `${tag}${cls}(${Math.round(s.previousRect.top)}->${Math.round(s.currentRect.top)})`;
            });
            window.__flashShiftEntries.push({
              value: entry.value,
              startTime: Math.round(entry.startTime),
              hadRecentInput: entry.hadRecentInput,
              sources,
            });
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}

      if (!window.__flashSeeded) {
        window.__flashSeeded = true;
        try {
          for (const [k, v] of Object.entries(localEntries)) {
            localStorage.setItem(k, v);
          }
          for (const [k, v] of Object.entries(sessionEntries)) {
            sessionStorage.setItem(k, v);
          }
        } catch {}
      }
    },
    ls,
    ss,
  );
}

async function createConfiguredPage(browser, origin, scenario) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const vp = scenario.viewport;
  await page.setViewport({
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: 1,
    isMobile: Boolean(vp.isMobile),
    hasTouch: Boolean(vp.isMobile),
  });
  await page.emulateMediaFeatures([
    { name: "prefers-color-scheme", value: scenario.colorScheme || "light" },
  ]);
  if (scenario.cookies?.length) {
    for (const cookie of scenario.cookies) {
      await context.setCookie({
        name: cookie.name,
        value: cookie.value,
        url: origin,
        path: "/",
      });
    }
  }
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  return { context, page, cdp };
}

function captureDomSnapshot(page, scenario) {
  return page.evaluate((cfg) => {
    const readLandmarks = (selectors) => {
      const out = {};
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        out[sel] = {
          top: r.top + window.scrollY,
          left: r.left + window.scrollX,
          width: r.width,
          height: r.height,
        };
      }
      return out;
    };

    const countVisibleFiltered = (tokens) => {
      let count = 0;
      for (const token of tokens) {
        const nodes = document.querySelectorAll(
          `[data-pref-provenance~="${token}"], [data-provenance~="${token}"]`,
        );
        for (const node of nodes) {
          if (getComputedStyle(node).display !== "none") count += 1;
        }
      }
      return count;
    };

    const readLineCounts = (selectors) => {
      const out = {};
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const range = document.createRange();
        range.selectNodeContents(el);
        out[sel] = range.getClientRects().length;
      }
      return out;
    };

    const readStyleProp = (selector, prop) => {
      const el = document.querySelector(selector);
      return el ? getComputedStyle(el)[prop] : null;
    };

    const visibleDarkSphereCount =
      typeof cfg.expectDarkSphereCount === "number"
        ? Array.from(
            document.querySelectorAll('a[href*="/power/dark"]'),
          ).filter((el) => getComputedStyle(el).display !== "none").length
        : null;
    const activeTabDisplay = readStyleProp(
      ".tabbed-content .tab-panel.active",
      "display",
    );
    const heroArt = cfg.checkHeroVar
      ? document.querySelector(".hero-art")
      : null;
    const heroVarValue = heroArt
      ? getComputedStyle(heroArt)
          .getPropertyValue(cfg.checkHeroVar)
          .trim()
          .toLowerCase()
      : null;

    return {
      rootOpacity: getComputedStyle(document.documentElement).opacity,
      landmarks: readLandmarks(cfg.landmarks ?? []),
      visibleFilteredCount: countVisibleFiltered(cfg.checkFilteredTokens ?? []),
      visibleDarkSphereCount,
      firstPreviewDisplay: readStyleProp(
        ".entry-card--collapsible > .entry-card-preview",
        "display",
      ),
      activeTabPanelVisible:
        activeTabDisplay === null ? null : activeTabDisplay !== "none",
      recentStripOpacity: readStyleProp("[data-recent-jump-strip]", "opacity"),
      heroVarValue,
      lineCounts: readLineCounts(cfg.checkSingleLineSelectors ?? []),
    };
  }, scenario);
}

function computeMaxLandmarkDelta(landmarksA, landmarksB) {
  let maxDelta = 0;
  for (const [sel, a] of Object.entries(landmarksA ?? {})) {
    const b = landmarksB?.[sel];
    if (!b) continue;
    maxDelta = Math.max(
      maxDelta,
      Math.abs(b.top - a.top),
      Math.abs(b.left - a.left),
    );
  }
  return maxDelta;
}

async function runBarrierScenario(browser, origin, scenario) {
  const { context, page, cdp } = await createConfiguredPage(
    browser,
    origin,
    scenario,
  );
  let consoleErrors = 0;
  let pageErrors = 0;
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors += 1;
  });
  page.on("pageerror", () => {
    pageErrors += 1;
  });

  const paused = [];
  let holding = true;
  await cdp.send("Fetch.enable", {
    patterns: scenario.patterns.map((urlPattern) => ({ urlPattern })),
  });
  cdp.on("Fetch.requestPaused", (ev) => {
    if (holding) {
      paused.push(ev.requestId);
    } else {
      void cdp
        .send("Fetch.continueRequest", { requestId: ev.requestId })
        .catch(() => {});
    }
  });

  try {
    await seedStorageOnNewDocument(page, scenario);
    const expectedPath = scenario.route.split(/[?#]/)[0];
    const navPromise = page.goto(`${origin}${scenario.route}`, {
      waitUntil: "load",
      timeout: 30000,
    });
    navPromise.catch(() => {});
    // Wait for HTML parse on the target route (readyState !== "loading") and all
    // non-lazy stylesheets so first paint occurs while JS / fonts / images stay paused.
    await page.waitForFunction(
      (pathname) => {
        if (location.pathname !== pathname) return false;
        if (document.readyState === "loading") return false;
        const sheets = Array.from(
          document.querySelectorAll('link[rel="stylesheet"]'),
        );
        return (
          sheets.length > 0 &&
          sheets.every((link) => {
            const media = link.getAttribute("media");
            if (media && media.trim() === "print") return true;
            if (link.getAttribute("data-lazy-stylesheet") === "true")
              return true;
            return Boolean(link.sheet);
          })
        );
      },
      { timeout: 15000 },
      expectedPath,
    );
    await waitTwoFrames(page);

    const stateA = await captureDomSnapshot(page, scenario);
    const pngA =
      typeof scenario.maxPixelDiffPct === "number"
        ? await page.screenshot()
        : null;

    holding = false;
    const toRelease = paused.splice(0, paused.length);
    for (const requestId of toRelease) {
      await cdp.send("Fetch.continueRequest", { requestId }).catch(() => {});
    }
    await cdp.send("Fetch.disable").catch(() => {});
    await navPromise;

    if (scenario.barrier === "js") {
      await page.waitForFunction(() => window.__flashPageLoaded === true, {
        timeout: 15000,
      });
    }
    await page.evaluate(() => document.fonts.ready);
    const missingWaitSelectors = [];
    for (const sel of scenario.waitSelectors ?? []) {
      try {
        await page.waitForSelector(sel, { timeout: 6000 });
      } catch {
        missingWaitSelectors.push(sel);
      }
    }
    if (scenario.barrier === "images") {
      await page.evaluate(async () => {
        await Promise.all(
          Array.from(document.images)
            .filter((img) => img.loading !== "lazy")
            .map((img) =>
              img.complete
                ? img.decode?.().catch(() => {})
                : new Promise((r) => {
                    img.addEventListener("load", r, { once: true });
                    img.addEventListener("error", r, { once: true });
                  }),
            ),
        );
      });
    }
    await waitTwoFrames(page);

    const stateB = await captureDomSnapshot(page, scenario);
    const pngB = pngA ? await page.screenshot() : null;
    const pixelDiffPct =
      pngA && pngB ? comparePngBuffers(pngA, pngB).diffPercentage : null;
    const { unfilteredCls, shiftEntries } = await page.evaluate(() => ({
      unfilteredCls: window.__flashShiftSum || 0,
      shiftEntries: window.__flashShiftEntries || [],
    }));

    return {
      stateA,
      stateB,
      missingWaitSelectors,
      unfilteredCls,
      shiftEntries,
      maxLandmarkDeltaPx: computeMaxLandmarkDelta(
        stateA.landmarks,
        stateB.landmarks,
      ),
      pixelDiffPct,
      consoleErrors,
      pageErrors,
    };
  } finally {
    await context.close();
  }
}

function installVtLifecycleProbe(page, scenario) {
  const ls = scenario.localStorage ?? {};
  return page.evaluateOnNewDocument((localEntries) => {
    window.__vtFlashProbe = {
      shifts: [],
      lastAfterSwap: null,
      tBeforeSwap: 0,
      plusLighterAnimations: 0,
      namedTransitionNames: [],
    };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__vtFlashProbe.shifts.push({
            value: entry.value || 0,
            startTime: entry.startTime,
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}

    if (!window.__vtSeeded) {
      window.__vtSeeded = true;
      try {
        for (const [k, v] of Object.entries(localEntries)) {
          localStorage.setItem(k, v);
        }
      } catch {}
    }

    const parseLuminance = (rgb) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb || "");
      if (!m) return 255;
      return (
        0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])
      );
    };

    const readLandmarks = () => {
      const selectors = [
        ".hero-section",
        ".section-group-header",
        ".home-ref-grid",
        ".sphere-overview",
        "h1.page-title",
        ".browse-controls",
      ];
      const out = {};
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        out[sel] = {
          top: r.top + window.scrollY,
          left: r.left + window.scrollX,
        };
      }
      return out;
    };

    const origStartVT = document.startViewTransition;
    if (typeof origStartVT === "function") {
      document.startViewTransition = function wrappedStartVT(cb) {
        const t = origStartVT.call(this, cb);
        t.ready
          .then(() => {
            const probe = window.__vtFlashProbe;
            const anims = document.getAnimations?.() ?? [];
            const named = new Set();
            for (const anim of anims) {
              const eff = anim.effect;
              const pseudo =
                eff && "pseudoElement" in eff
                  ? String(eff.pseudoElement || "")
                  : "";
              if (!pseudo.startsWith("::view-transition")) continue;
              const nameMatch = /\(([^)]+)\)/.exec(pseudo);
              if (nameMatch && nameMatch[1] !== "root") {
                named.add(nameMatch[1]);
              }
              const keyframes =
                typeof eff.getKeyframes === "function"
                  ? eff.getKeyframes()
                  : [];
              for (const kf of keyframes) {
                if (kf.mixBlendMode === "plus-lighter") {
                  probe.plusLighterAnimations += 1;
                }
              }
            }
            probe.namedTransitionNames = Array.from(named);
          })
          .catch(() => {});
        return t;
      };
    }

    document.addEventListener("astro:before-swap", () => {
      window.__vtFlashProbe.tBeforeSwap = performance.now();
      window.__vtFlashProbe.plusLighterAnimations = 0;
      window.__vtFlashProbe.namedTransitionNames = [];
    });

    document.addEventListener("astro:after-swap", () => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      let incompleteViewportImages = 0;
      for (const img of Array.from(document.images)) {
        if ((img.getAttribute("loading") || "").toLowerCase() === "lazy")
          continue;
        const r = img.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw)
          continue;
        if (!img.complete || img.naturalWidth === 0)
          incompleteViewportImages += 1;
      }
      const headerSearch = document.querySelector(".header-search-anchor");
      const recentStrip = document.querySelector("#hero-recent-jump");
      window.__vtFlashProbe.lastAfterSwap = {
        rootOpacity: getComputedStyle(document.documentElement).opacity,
        bodyLuminance: parseLuminance(
          getComputedStyle(document.body).backgroundColor,
        ),
        headerSearchOpacity: headerSearch
          ? getComputedStyle(headerSearch).opacity
          : null,
        recentStripOpacity: recentStrip
          ? getComputedStyle(recentStrip).opacity
          : null,
        incompleteViewportImages,
        landmarks: readLandmarks(),
      };
    });

    window.__vtReadSettled = () => ({
      landmarks: readLandmarks(),
      tBeforeSwap: window.__vtFlashProbe.tBeforeSwap,
      shifts: window.__vtFlashProbe.shifts,
      afterSwap: window.__vtFlashProbe.lastAfterSwap,
      plusLighterAnimations: window.__vtFlashProbe.plusLighterAnimations,
      namedTransitionNames: window.__vtFlashProbe.namedTransitionNames,
    });
  }, ls);
}

async function triggerHop(page, hop) {
  await page.evaluate((step) => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`VT timeout for ${step.to || step.action}`)),
        15000,
      );
      document.addEventListener(
        "astro:page-load",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      if (step.action === "back") {
        history.back();
        return;
      }
      let link = document.querySelector(`a[href="${step.to}"]`);
      let temp = null;
      if (!link) {
        temp = document.createElement("a");
        temp.href = step.to;
        temp.style.display = "none";
        document.body.appendChild(temp);
        link = temp;
      }
      link.click();
      if (temp?.isConnected) temp.remove();
    });
  }, hop);
}

async function runVtScenario(browser, origin, scenario) {
  const { context, page, cdp } = await createConfiguredPage(
    browser,
    origin,
    scenario,
  );
  if (scenario.delayPattern && scenario.delayMs) {
    await cdp.send("Fetch.enable", {
      patterns: [{ urlPattern: scenario.delayPattern }],
    });
    cdp.on("Fetch.requestPaused", (ev) => {
      setTimeout(() => {
        void cdp
          .send("Fetch.continueRequest", { requestId: ev.requestId })
          .catch(() => {});
      }, scenario.delayMs);
    });
  }

  try {
    await installVtLifecycleProbe(page, scenario);
    await page.goto(`${origin}${scenario.startRoute}`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await waitTwoFrames(page);
    if (scenario.scrollBeforeHopY) {
      await page.evaluate(
        (y) => window.scrollTo(0, y),
        scenario.scrollBeforeHopY,
      );
      await waitTwoFrames(page);
    }

    const hopResults = [];
    for (const hop of scenario.hops) {
      await triggerHop(page, hop);
      await waitTwoFrames(page);
      const data = await page.evaluate(() => window.__vtReadSettled());
      const postSwapCls = (data.shifts ?? [])
        .filter((s) => s.startTime >= data.tBeforeSwap)
        .reduce((acc, s) => acc + s.value, 0);
      const afterSwap = data.afterSwap ?? {
        rootOpacity: "1",
        bodyLuminance: 0,
        headerSearchOpacity: null,
        recentStripOpacity: null,
        incompleteViewportImages: 0,
        landmarks: {},
      };
      hopResults.push({
        label: hop.action ? `history.${hop.action}()` : `-> ${hop.to}`,
        to: hop.to ?? "",
        expectHeaderSearchHiddenAtSwap: Boolean(
          hop.expectHeaderSearchHiddenAtSwap,
        ),
        afterSwap,
        postSwapCls,
        maxLandmarkDeltaPx: computeMaxLandmarkDelta(
          afterSwap.landmarks,
          data.landmarks,
        ),
        plusLighterAnimations: data.plusLighterAnimations,
        namedTransitionNames: data.namedTransitionNames,
        namedTransitionPseudoCount: data.namedTransitionNames.length,
      });
    }
    return hopResults;
  } finally {
    await context.close();
  }
}

async function runEagerImageCheck(browser, origin, item) {
  const { context, page } = await createConfiguredPage(browser, origin, {
    viewport: item.viewport,
    colorScheme: "light",
  });
  try {
    await page.goto(`${origin}${item.route}`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await waitTwoFrames(page);
    const findings = await page.evaluate(() => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const lazyViewportImages = [];
      const asyncViewportImages = [];
      for (const img of Array.from(document.images)) {
        const r = img.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw)
          continue;
        const src = img.getAttribute("src") || img.currentSrc || "(no-src)";
        if ((img.getAttribute("loading") || "").toLowerCase() === "lazy") {
          lazyViewportImages.push(src);
        }
        if ((img.getAttribute("decoding") || "").toLowerCase() === "async") {
          asyncViewportImages.push(src);
        }
      }
      return { lazyViewportImages, asyncViewportImages };
    });
    return { id: item.id, ...findings, postSwapImageFetches: [] };
  } finally {
    await context.close();
  }
}

async function runStoreVtSrcsetCheck(browser, origin) {
  const { context, page, cdp } = await createConfiguredPage(browser, origin, {
    viewport: { width: 1440, height: 900, isMobile: false },
    colorScheme: "light",
  });
  let afterBeforeSwap = false;
  const postSwapUrls = new Set();
  cdp.on("Network.requestWillBeSent", (ev) => {
    if (!afterBeforeSwap) return;
    if (ev.type === "Image") postSwapUrls.add(ev.request.url);
  });

  try {
    await page.goto(`${origin}/`, { waitUntil: "load", timeout: 30000 });
    await page.exposeFunction("__markStoreBeforeSwap", () => {
      afterBeforeSwap = true;
    });
    await page.evaluate(() => {
      document.addEventListener("astro:before-swap", () => {
        window.__markStoreBeforeSwap?.();
      });
    });
    await triggerHop(page, { to: "/store/" });
    await waitTwoFrames(page);
    const viewportImgUrls = await page.evaluate(() => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      return Array.from(document.images)
        .filter((img) => {
          const r = img.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.bottom > 0 &&
            r.top < vh &&
            r.right > 0 &&
            r.left < vw
          );
        })
        .map((img) => img.currentSrc || img.src);
    });
    const postSwapImageFetches = viewportImgUrls.filter((u) =>
      postSwapUrls.has(u),
    );
    return {
      id: "vt-store-srcset-preload",
      lazyViewportImages: [],
      asyncViewportImages: [],
      postSwapImageFetches,
    };
  } finally {
    await context.close();
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const chromePath = findChromePath();
  const server = await resolvePerfServer({
    distDir: opts.distDir,
    baseUrl: opts.baseUrl,
  });
  let browser = null;

  try {
    browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: true,
      args: CHROME_ARGS,
    });
    const barrierResults = [];
    for (const scenario of FLASH_BARRIER_SCENARIOS) {
      const result = await runBarrierScenario(browser, server.origin, scenario);
      barrierResults.push({ scenario, result });
    }

    const vtResults = [];
    for (const scenario of FLASH_VT_SCENARIOS) {
      const hopResults = await runVtScenario(browser, server.origin, scenario);
      vtResults.push({ scenario, hopResults });
    }

    const eagerResults = [];
    for (const item of FLASH_EAGER_IMAGE_ROUTES) {
      eagerResults.push(await runEagerImageCheck(browser, server.origin, item));
    }
    eagerResults.push(await runStoreVtSrcsetCheck(browser, server.origin));

    const evaluation = evaluateFlashAudit({
      barrierResults,
      vtResults,
      eagerResults,
    });
    const markdown = formatFlashAuditMarkdown({
      barrierResults,
      vtResults,
      eagerResults,
      evaluation,
    });

    if (opts.jsonOut) {
      mkdirSync(path.dirname(opts.jsonOut), { recursive: true });
      writeFileSync(
        opts.jsonOut,
        JSON.stringify(
          { evaluation, barrierResults, vtResults, eagerResults },
          null,
          2,
        ),
      );
    }
    if (opts.markdownOut) {
      mkdirSync(path.dirname(opts.markdownOut), { recursive: true });
      writeFileSync(opts.markdownOut, markdown);
    }

    process.stdout.write(`${markdown}\n`);
    if (!evaluation.passed) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
