/**
 * Live headless-Chrome telemetry runners for cold loads, View Transitions,
 * and interactive user flows.
 *
 * Supports `--mode ci` (fast, flake-proof CI subset) and `--mode full`
 * (comprehensive statistical audit across all routes, hops, and profiles).
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";
import puppeteer from "puppeteer-core";
import {
  DEFAULT_FORBIDDEN_COLD_PATTERNS,
  summarizeSeries,
} from "./perf-browser-audit.mjs";

const DESKTOP_VIEWPORT = {
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
  isMobile: false,
};

const MOBILE_VIEWPORT = {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

const FAST_4G_NETWORK = {
  offline: false,
  downloadThroughput: (1.6 * 1000 * 1000) / 8,
  uploadThroughput: (750 * 1000) / 8,
  latency: 150,
};

const ALL_COLD_ROUTES = [
  "/",
  "/power/",
  "/might/",
  "/power/alteration/",
  "/power/destruction/",
  "/power/classes/shifter/",
  "/power/casting-traditions/",
  "/feats/",
  "/magic-items/",
  "/store/",
  "/search/",
  "/power/alteration/size-change/",
];

const DESKTOP_THROTTLED_ROUTES = [
  "/",
  "/power/alteration/",
  "/power/destruction/",
  "/power/classes/shifter/",
  "/feats/",
  "/magic-items/",
  "/store/",
];

const CI_DESKTOP_COLD_ROUTES = [
  "/",
  "/power/",
  "/power/alteration/",
  "/power/classes/shifter/",
  "/power/casting-traditions/",
  "/feats/",
  "/magic-items/",
  "/store/",
  "/power/alteration/size-change/",
];

const CI_MOBILE_COLD_ROUTES = ["/", "/power/alteration/", "/feats/", "/store/"];

const ALL_VT_HOPS = [
  { id: "/ -> /power/", from: "/", to: "/power/" },
  { id: "/power/ -> /", from: "/power/", to: "/" },
  {
    id: "/power/ -> /power/alteration/",
    from: "/power/",
    to: "/power/alteration/",
  },
  {
    id: "/power/alteration/ -> /power/alteration/size-change/",
    from: "/power/alteration/",
    to: "/power/alteration/size-change/",
  },
  {
    id: "/power/alteration/ -> /feats/",
    from: "/power/alteration/",
    to: "/feats/",
  },
  {
    id: "/feats/ -> /power/classes/shifter/",
    from: "/feats/",
    to: "/power/classes/shifter/",
  },
  {
    id: "/power/classes/shifter/ -> /store/",
    from: "/power/classes/shifter/",
    to: "/store/",
  },
];

const CI_VT_HOPS = [
  ALL_VT_HOPS[0],
  ALL_VT_HOPS[2],
  ALL_VT_HOPS[4],
  ALL_VT_HOPS[5],
];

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
  "--disable-sync",
  "--disable-extensions",
  "--metrics-recording-only",
  "--no-first-run",
  "--mute-audio",
];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Resolve the Chrome/Chromium executable path from environment or standard paths.
 *
 * @public
 */
export function resolveChromeExecutable() {
  const explicit =
    process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(`Configured Chrome executable not found: ${explicit}`);
    }
    return explicit;
  }
  if (process.env.CI) {
    throw new Error("CI requires CHROME_PATH for the provisioned browser");
  }
  const found = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      "Chrome executable not found; set CHROME_PATH before running check-perf-browser",
    );
  }
  return found;
}

function readChromeVersion(chromePath) {
  try {
    return execFileSync(chromePath, ["--version"], {
      encoding: "utf8",
      timeout: 5000,
    }).trim();
  } catch {
    return "unknown";
  }
}

async function applyEmulationProfile(page, cdp, profile) {
  await page.setViewport(profile.viewport);
  await cdp.send("Emulation.setCPUThrottlingRate", {
    rate: Math.max(profile.cpuThrottle, 1),
  });
  if (profile.network) {
    await cdp.send("Network.emulateNetworkConditions", profile.network);
  }
}

function metricsToMap(metricsArray) {
  const map = {};
  for (const item of metricsArray) {
    map[item.name] = item.value;
  }
  return map;
}

function metricDelta(before, after, name) {
  return Math.max(0, (after[name] ?? 0) - (before[name] ?? 0));
}

function summarizeRunMetrics(runs, keys) {
  const summary = {};
  for (const key of keys) {
    summary[key] = summarizeSeries(runs.map((run) => run[key]));
  }
  return summary;
}

async function withCdpPage(browser, profile, options, fn) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const cdp = await page.createCDPSession();
  const errors = attachErrorCollector(page);

  try {
    await cdp.send("Network.enable");
    if (typeof options.cacheDisabled === "boolean") {
      await cdp.send("Network.setCacheDisabled", {
        cacheDisabled: options.cacheDisabled,
      });
    }
    if (options.enablePerformance) {
      await cdp.send("Performance.enable");
    }
    await applyEmulationProfile(page, cdp, profile);
    return await fn({ page, cdp, errors });
  } finally {
    errors.detach();
    await cdp.detach().catch(() => {});
    await context.close().catch(() => {});
  }
}

function attachErrorCollector(page) {
  const state = { consoleErrors: [], pageErrors: [] };
  const onConsole = (msg) => {
    if (msg.type() === "error") state.consoleErrors.push(msg.text());
  };
  const onPageError = (err) => {
    state.pageErrors.push(err instanceof Error ? err.message : String(err));
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  return {
    state,
    reset() {
      state.consoleErrors = [];
      state.pageErrors = [];
    },
    detach() {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
    },
  };
}

function buildModeConfig(mode) {
  const isFull = mode === "full";
  const coldRuns = isFull ? 7 : 3;
  const vtRuns = isFull ? 10 : 4;
  const interactiveRuns = isFull ? 8 : 3;

  const coldProfiles = [
    {
      id: "desktop_unthrottled",
      label: "Desktop 1440x900 (Unthrottled)",
      viewport: DESKTOP_VIEWPORT,
      cpuThrottle: 1,
      network: null,
      routes: isFull ? ALL_COLD_ROUTES : CI_DESKTOP_COLD_ROUTES,
      iterations: coldRuns,
    },
    ...(isFull
      ? [
          {
            id: "desktop_throttled",
            label: "Desktop 1440x900 (Fast-4G + 4x CPU)",
            viewport: DESKTOP_VIEWPORT,
            cpuThrottle: 4,
            network: FAST_4G_NETWORK,
            routes: DESKTOP_THROTTLED_ROUTES,
            iterations: coldRuns,
          },
        ]
      : []),
    {
      id: "mobile_throttled",
      label: "Mobile 390x844 (Fast-4G + 4x CPU)",
      viewport: MOBILE_VIEWPORT,
      cpuThrottle: 4,
      network: FAST_4G_NETWORK,
      routes: isFull ? ALL_COLD_ROUTES : CI_MOBILE_COLD_ROUTES,
      iterations: coldRuns,
    },
  ];

  const vtProfiles = [
    {
      id: "desktop_warm",
      label: "Desktop 1440x900 (Warm Cache, Unthrottled)",
      viewport: DESKTOP_VIEWPORT,
      cpuThrottle: 1,
      network: null,
      hops: isFull ? ALL_VT_HOPS : CI_VT_HOPS,
      iterations: vtRuns,
    },
    {
      id: "mobile_warm_4x",
      label: "Mobile 390x844 (Warm Cache, 4x CPU Throttle)",
      viewport: MOBILE_VIEWPORT,
      cpuThrottle: 4,
      network: null,
      hops: isFull ? ALL_VT_HOPS : CI_VT_HOPS,
      iterations: vtRuns,
    },
  ];

  const interactiveProfiles = [
    {
      id: "desktop",
      label: "Desktop 1440x900 (Unthrottled)",
      viewport: DESKTOP_VIEWPORT,
      cpuThrottle: 1,
      network: null,
      iterations: interactiveRuns,
    },
    {
      id: "mobile_4x",
      label: "Mobile 390x844 (4x CPU Throttle)",
      viewport: MOBILE_VIEWPORT,
      cpuThrottle: 4,
      network: null,
      iterations: interactiveRuns,
    },
  ];

  return { coldProfiles, vtProfiles, interactiveProfiles };
}

// --- Cold-load runner ---

function installColdDocumentProbes() {
  window.__perfCold = {
    lcp: null,
    lcpElement: null,
    fcp: null,
    clsShifts: [],
    longTasks: [],
    incompleteEagerImages: 0,
    incompleteEagerSrcs: [],
  };

  const observeSafe = (type, cb) => {
    try {
      new PerformanceObserver(cb).observe({ type, buffered: true });
    } catch {}
  };

  observeSafe("paint", (list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === "first-contentful-paint") {
        window.__perfCold.fcp = entry.startTime;
      }
    }
  });

  observeSafe("largest-contentful-paint", (list) => {
    const entries = list.getEntries();
    const last = entries[entries.length - 1];
    if (!last) return;
    window.__perfCold.lcp = last.startTime;
    const el = last.element;
    window.__perfCold.lcpElement = el
      ? {
          tag: el.tagName,
          id: el.id || null,
          src: el.currentSrc || el.getAttribute?.("src") || null,
          size: last.size,
        }
      : null;
  });

  observeSafe("layout-shift", (list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) {
        window.__perfCold.clsShifts.push({
          startTime: entry.startTime,
          value: entry.value,
        });
      }
    }
  });

  observeSafe("longtask", (list) => {
    for (const entry of list.getEntries()) {
      window.__perfCold.longTasks.push({
        startTime: entry.startTime,
        duration: entry.duration,
      });
    }
  });

  window.addEventListener(
    "load",
    () => {
      const incomplete = [];
      for (const img of Array.from(document.images)) {
        if ((img.getAttribute("loading") || "").toLowerCase() === "lazy") {
          continue;
        }
        if (!img.complete || img.naturalWidth === 0) {
          incomplete.push(
            img.getAttribute("src") || img.currentSrc || "(no-src)",
          );
        }
      }
      window.__perfCold.incompleteEagerImages = incomplete.length;
      window.__perfCold.incompleteEagerSrcs = incomplete;
    },
    { once: true },
  );
}

function readRawColdDomProbe() {
  const nav = performance.getEntriesByType("navigation")[0];
  const fcpEntry = performance
    .getEntriesByType("paint")
    .find((entry) => entry.name === "first-contentful-paint");
  const probe = window.__perfCold || {};
  return {
    ttfb: nav ? nav.responseStart : 0,
    fcp: probe.fcp ?? (fcpEntry ? fcpEntry.startTime : 0),
    lcp: probe.lcp ?? 0,
    lcpElement: probe.lcpElement ?? null,
    dcl: nav ? nav.domContentLoadedEventEnd : 0,
    load: nav ? nav.loadEventEnd : 0,
    clsShifts: probe.clsShifts || [],
    longTasksRaw: probe.longTasks || [],
    domNodes: document.getElementsByTagName("*").length,
    incompleteEagerImages: probe.incompleteEagerImages ?? 0,
    incompleteEagerSrcs: probe.incompleteEagerSrcs ?? [],
  };
}

function computeSessionWindowCls(clsShifts) {
  let maxCls = 0;
  let winValue = 0;
  let winStart = 0;
  let prevTime = 0;
  for (const shift of clsShifts) {
    const expired =
      shift.startTime - prevTime > 1000 || shift.startTime - winStart > 5000;
    if (winValue > 0 && expired) {
      maxCls = Math.max(maxCls, winValue);
      winValue = 0;
      winStart = shift.startTime;
    }
    if (winValue === 0) winStart = shift.startTime;
    winValue += shift.value;
    prevTime = shift.startTime;
  }
  return Math.max(maxCls, winValue);
}

function sumBlockingTime(longTasks) {
  let tbtMs = 0;
  for (const task of longTasks) {
    tbtMs += Math.max(0, task.duration - 50);
  }
  return tbtMs;
}

function attachColdNetworkTracker(cdp, origin) {
  const reqInfo = new Map();
  const urlCounts = new Map();
  const state = { wireBytes: 0, httpRequests: 0, failedRequests: 0 };

  cdp.on("Network.requestWillBeSent", (ev) => {
    if (ev.request.url.startsWith("http")) {
      reqInfo.set(ev.requestId, ev.request.url.replace(origin, ""));
    }
  });
  cdp.on("Network.responseReceived", (ev) => {
    const relUrl = reqInfo.get(ev.requestId);
    if (!relUrl) return;
    state.httpRequests += 1;
    urlCounts.set(relUrl, (urlCounts.get(relUrl) ?? 0) + 1);
  });
  cdp.on("Network.loadingFinished", (ev) => {
    if (reqInfo.has(ev.requestId)) {
      state.wireBytes += ev.encodedDataLength || 0;
    }
  });
  cdp.on("Network.loadingFailed", (ev) => {
    if (reqInfo.has(ev.requestId) && !ev.canceled) {
      state.failedRequests += 1;
    }
  });

  return {
    snapshot(forbiddenPatterns) {
      const duplicateFetches = [];
      const lazyLeaks = [];
      for (const [url, count] of urlCounts.entries()) {
        if (count > 1) duplicateFetches.push({ url, count });
        if (forbiddenPatterns.some((pattern) => url.includes(pattern))) {
          lazyLeaks.push(url);
        }
      }
      return {
        ...state,
        wireKb: state.wireBytes / 1024,
        duplicateFetches,
        duplicateFetchCount: duplicateFetches.length,
        lazyLeaks,
        lazyLeakCount: lazyLeaks.length,
      };
    },
  };
}

async function runSingleColdLoad(
  browser,
  origin,
  route,
  profile,
  forbiddenPatterns,
) {
  return withCdpPage(
    browser,
    profile,
    { cacheDisabled: true, enablePerformance: true },
    async ({ page, cdp, errors }) => {
      await page.evaluateOnNewDocument(installColdDocumentProbes);

      const net = attachColdNetworkTracker(cdp, origin);
      const before = metricsToMap(
        (await cdp.send("Performance.getMetrics")).metrics,
      );

      await page.goto(`${origin}${route}`, {
        waitUntil: "load",
        timeout: 60000,
      });
      await delay(250);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );

      const after = metricsToMap(
        (await cdp.send("Performance.getMetrics")).metrics,
      );
      const rawDom = await page.evaluate(readRawColdDomProbe);
      const netSnap = net.snapshot(forbiddenPatterns);

      return {
        route,
        ttfb: rawDom.ttfb,
        fcp: rawDom.fcp,
        lcp: rawDom.lcp,
        lcpElement: rawDom.lcpElement,
        dcl: rawDom.dcl,
        load: rawDom.load,
        cls: computeSessionWindowCls(rawDom.clsShifts),
        longTasks: rawDom.longTasksRaw.length,
        tbtMs: sumBlockingTime(rawDom.longTasksRaw),
        domNodes: rawDom.domNodes,
        incompleteEagerImages: rawDom.incompleteEagerImages,
        incompleteEagerSrcs: rawDom.incompleteEagerSrcs,
        ...netSnap,
        consoleErrors: errors.state.consoleErrors.length,
        pageErrors: errors.state.pageErrors.length,
        scriptDurationMs: metricDelta(before, after, "ScriptDuration") * 1000,
        layoutDurationMs: metricDelta(before, after, "LayoutDuration") * 1000,
        recalcStyleDurationMs:
          metricDelta(before, after, "RecalcStyleDuration") * 1000,
        layoutCount: metricDelta(before, after, "LayoutCount"),
        recalcStyleCount: metricDelta(before, after, "RecalcStyleCount"),
      };
    },
  );
}

const COLD_SUMMARY_KEYS = [
  "ttfb",
  "fcp",
  "lcp",
  "dcl",
  "load",
  "cls",
  "longTasks",
  "tbtMs",
  "domNodes",
  "wireKb",
  "wireBytes",
  "httpRequests",
  "failedRequests",
  "duplicateFetchCount",
  "incompleteEagerImages",
  "lazyLeakCount",
  "consoleErrors",
  "pageErrors",
  "scriptDurationMs",
  "layoutDurationMs",
  "recalcStyleDurationMs",
  "layoutCount",
  "recalcStyleCount",
];

function aggregateColdInvariants(runs) {
  const dupMap = new Map();
  const leakSet = new Set();
  const imgSrcSet = new Set();
  let consoleErrors = 0;
  let pageErrors = 0;
  let failedRequests = 0;
  let maxDuplicateFetchCount = 0;
  let maxIncompleteEagerImages = 0;

  for (const run of runs) {
    consoleErrors += run.consoleErrors;
    pageErrors += run.pageErrors;
    failedRequests += run.failedRequests;
    if (run.duplicateFetchCount > maxDuplicateFetchCount) {
      maxDuplicateFetchCount = run.duplicateFetchCount;
    }
    if (run.incompleteEagerImages > maxIncompleteEagerImages) {
      maxIncompleteEagerImages = run.incompleteEagerImages;
    }
    for (const dup of run.duplicateFetches) {
      dupMap.set(dup.url, Math.max(dupMap.get(dup.url) ?? 0, dup.count));
    }
    for (const leak of run.lazyLeaks) leakSet.add(leak);
    for (const src of run.incompleteEagerSrcs) imgSrcSet.add(src);
  }

  return {
    consoleErrors,
    pageErrors,
    failedRequests,
    duplicateFetches: [...dupMap.entries()].map(([url, count]) => ({
      url,
      count,
    })),
    maxDuplicateFetchCount,
    maxIncompleteEagerImages,
    incompleteEagerSrcs: [...imgSrcSet],
    lazyLeaks: [...leakSet],
  };
}

async function runColdSuite(browser, origin, profiles, forbiddenPatterns) {
  const outProfiles = {};
  for (const profile of profiles) {
    const perRoute = {};
    const allRuns = [];
    for (const route of profile.routes) {
      const runs = [];
      for (let i = 0; i < profile.iterations; i++) {
        const run = await runSingleColdLoad(
          browser,
          origin,
          route,
          profile,
          forbiddenPatterns,
        );
        runs.push(run);
        allRuns.push(run);
      }
      perRoute[route] = {
        runs,
        summary: summarizeRunMetrics(runs, COLD_SUMMARY_KEYS),
        invariants: aggregateColdInvariants(runs),
        sampleLcpElement: runs[runs.length - 1]?.lcpElement ?? null,
      };
    }
    outProfiles[profile.id] = {
      label: profile.label,
      iterations: profile.iterations,
      routes: profile.routes,
      perRoute,
      aggregate: summarizeRunMetrics(allRuns, COLD_SUMMARY_KEYS),
    };
  }
  return { profiles: outProfiles };
}

// --- View Transitions runner ---

function installVtPageProbe() {
  if (window.__perfVtInstalled) return;
  window.__perfVtInstalled = true;
  window.__perfVtLongTasks = [];
  window.__perfVtShifts = [];
  window.__perfVtActive = null;

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__perfVtLongTasks.push({
          startTime: entry.startTime,
          duration: entry.duration,
        });
      }
    }).observe({ type: "longtask", buffered: false });
  } catch {}

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__perfVtShifts.push({
          startTime: entry.startTime,
          value: entry.value || 0,
          hadRecentInput: Boolean(entry.hadRecentInput),
        });
      }
    }).observe({ type: "layout-shift", buffered: false });
  } catch {}

  const mark = (field) => () => {
    if (window.__perfVtActive) window.__perfVtActive[field] = performance.now();
  };
  document.addEventListener("astro:before-preparation", mark("tBeforePrep"));
  document.addEventListener("astro:after-preparation", mark("tAfterPrep"));
  document.addEventListener("astro:before-swap", mark("tBeforeSwap"));
  document.addEventListener("astro:after-swap", () => {
    const active = window.__perfVtActive;
    if (!active) return;
    active.tAfterSwap = performance.now();
    const incomplete = [];
    for (const img of Array.from(document.images)) {
      if ((img.getAttribute("loading") || "").toLowerCase() === "lazy") {
        continue;
      }
      if (!img.complete || img.naturalWidth === 0) {
        incomplete.push(
          img.getAttribute("src") || img.currentSrc || "(no-src)",
        );
      }
    }
    active.incompleteEagerImages = incomplete.length;
    active.incompleteEagerSrcs = incomplete;
  });
  document.addEventListener("astro:page-load", () => {
    const active = window.__perfVtActive;
    if (active && active.tBeforePrep !== null) {
      active.tPageLoad = performance.now();
      active._resolve?.();
    }
  });
}

function triggerVtNavigate(page, targetPath) {
  return page.evaluate((to) => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`VT timeout navigating to ${to}`)),
        30000,
      );
      window.__perfVtLongTasks = [];
      window.__perfVtShifts = [];
      window.__perfVtActive = {
        tBeforePrep: null,
        tAfterPrep: null,
        tBeforeSwap: null,
        tAfterSwap: null,
        tPageLoad: null,
        incompleteEagerImages: 0,
        incompleteEagerSrcs: [],
        _resolve: () => {
          clearTimeout(timer);
          resolve();
        },
      };

      let link = document.querySelector(`a[href="${to}"]`);
      let tempLink = null;
      if (!link) {
        tempLink = document.createElement("a");
        tempLink.href = to;
        tempLink.style.display = "none";
        document.body.appendChild(tempLink);
        link = tempLink;
      }
      link.click();
      if (tempLink?.isConnected) tempLink.remove();
    });
  }, targetPath);
}

function readVtMeasurement() {
  if (!window.__perfVtInstalled) {
    throw new Error("Full page reload occurred instead of View Transition");
  }
  const active = window.__perfVtActive;
  const tasks = (window.__perfVtLongTasks || []).filter(
    (task) =>
      task.startTime + task.duration >= active.tBeforePrep - 1 &&
      task.startTime <= active.tPageLoad + 16,
  );
  let tbtMs = 0;
  for (const task of tasks) tbtMs += Math.max(0, task.duration - 50);
  const shifts = (window.__perfVtShifts || []).filter(
    (shift) =>
      shift.startTime >= active.tBeforeSwap - 1 &&
      shift.startTime <= active.tPageLoad + 32,
  );
  let cls = 0;
  let unfilteredShiftSum = 0;
  for (const shift of shifts) {
    unfilteredShiftSum += shift.value;
    if (!shift.hadRecentInput) cls += shift.value;
  }

  return {
    pathname: location.pathname,
    totalMs: active.tPageLoad - active.tBeforePrep,
    prepToSwapMs: active.tBeforeSwap - active.tBeforePrep,
    swapMs: active.tAfterSwap - active.tBeforeSwap,
    hydrationMs: active.tPageLoad - active.tAfterSwap,
    incompleteEagerImages: active.incompleteEagerImages,
    incompleteEagerSrcs: active.incompleteEagerSrcs,
    cls,
    unfilteredShiftSum,
    longTasks: tasks.length,
    tbtMs,
  };
}

const VT_SUMMARY_KEYS = [
  "totalMs",
  "prepToSwapMs",
  "swapMs",
  "hydrationMs",
  "tbtMs",
  "longTasks",
  "incompleteEagerImages",
  "cls",
  "unfilteredShiftSum",
  "wireKb",
  "wireBytes",
  "consoleErrors",
  "pageErrors",
];

async function runSingleVtProfile(browser, origin, profile) {
  return withCdpPage(
    browser,
    profile,
    { cacheDisabled: false, enablePerformance: false },
    async ({ page, cdp, errors }) => {
      let tracking = false;
      let hopWireBytes = 0;
      cdp.on("Network.loadingFinished", (ev) => {
        if (tracking) hopWireBytes += ev.encodedDataLength || 0;
      });

      await page.goto(`${origin}/`, { waitUntil: "load", timeout: 60000 });
      await delay(300);
      await page.evaluate(installVtPageProbe);

      const perHopRuns = Object.fromEntries(
        profile.hops.map((hop) => [hop.id, []]),
      );

      for (let iter = 0; iter < profile.iterations; iter++) {
        for (const hop of profile.hops) {
          const curPath = await page.evaluate(() => location.pathname);
          if (curPath !== hop.from) {
            tracking = false;
            await triggerVtNavigate(page, hop.from);
            await delay(100);
          }
          await page.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(resolve)),
          );

          errors.reset();
          hopWireBytes = 0;
          tracking = true;
          await triggerVtNavigate(page, hop.to);
          await delay(120);
          tracking = false;

          const measured = await page.evaluate(readVtMeasurement);
          if (measured.pathname !== hop.to) {
            throw new Error(
              `VT expected ${hop.to}, arrived at ${measured.pathname}`,
            );
          }
          perHopRuns[hop.id].push({
            iter,
            ...measured,
            wireBytes: hopWireBytes,
            wireKb: hopWireBytes / 1024,
            consoleErrors: errors.state.consoleErrors.length,
            pageErrors: errors.state.pageErrors.length,
          });
        }
      }

      const perHop = {};
      const allRuns = [];
      for (const hop of profile.hops) {
        const runs = perHopRuns[hop.id];
        allRuns.push(...runs);
        const srcSet = new Set();
        for (const r of runs) {
          for (const src of r.incompleteEagerSrcs) srcSet.add(src);
        }
        perHop[hop.id] = {
          runs,
          summary: summarizeRunMetrics(runs, VT_SUMMARY_KEYS),
          invariants: {
            consoleErrors: runs.reduce((acc, r) => acc + r.consoleErrors, 0),
            pageErrors: runs.reduce((acc, r) => acc + r.pageErrors, 0),
            maxIncompleteEagerImages: Math.max(
              0,
              ...runs.map((r) => r.incompleteEagerImages),
            ),
            incompleteEagerSrcs: [...srcSet],
          },
        };
      }

      return {
        label: profile.label,
        iterations: profile.iterations,
        hops: profile.hops.map((hop) => hop.id),
        perHop,
        aggregate: summarizeRunMetrics(allRuns, VT_SUMMARY_KEYS),
      };
    },
  );
}

async function runVtSuite(browser, origin, profiles) {
  const outProfiles = {};
  for (const profile of profiles) {
    outProfiles[profile.id] = await runSingleVtProfile(
      browser,
      origin,
      profile,
    );
  }
  return { profiles: outProfiles };
}

// --- Interactive flows runner ---

function computeLongTasksInWindow(longTasks, t0, t1) {
  const matching = longTasks.filter(
    (task) =>
      task.startTime + task.duration >= t0 - 1 && task.startTime <= t1 + 16,
  );
  let tbtMs = 0;
  for (const task of matching) tbtMs += Math.max(0, task.duration - 50);
  return { longTasks: matching.length, tbtMs };
}

function hasRequestedPattern(urls, patterns) {
  return urls.some((url) => patterns.some((pattern) => url.includes(pattern)));
}

async function withInteractivePage(browser, origin, route, profile, fn) {
  return withCdpPage(
    browser,
    profile,
    { enablePerformance: true },
    async ({ page, cdp, errors }) => {
      await page.evaluateOnNewDocument(() => {
        window.__perfIntLongTasks = [];
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              window.__perfIntLongTasks.push({
                startTime: entry.startTime,
                duration: entry.duration,
              });
            }
          }).observe({ type: "longtask", buffered: false });
        } catch {}
      });

      const reqUrls = new Map();
      let tracking = false;
      let wireBytes = 0;
      let requestedUrls = [];

      cdp.on("Network.requestWillBeSent", (ev) => {
        if (!ev.request.url.startsWith("http")) return;
        const rel = ev.request.url.replace(origin, "");
        reqUrls.set(ev.requestId, rel);
        if (tracking) requestedUrls.push(rel);
      });
      cdp.on("Network.loadingFinished", (ev) => {
        if (tracking) wireBytes += ev.encodedDataLength || 0;
      });

      await page.goto(`${origin}${route}`, {
        waitUntil: "load",
        timeout: 60000,
      });
      await delay(150);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      errors.reset();

      const startNet = () => {
        wireBytes = 0;
        requestedUrls = [];
        tracking = true;
      };
      const stopNet = () => {
        tracking = false;
        return {
          wireBytes,
          wireKb: wireBytes / 1024,
          requestedUrls: [...requestedUrls],
        };
      };

      const result = await fn({ page, cdp, startNet, stopNet });
      return {
        ...result,
        consoleErrors: errors.state.consoleErrors.length,
        pageErrors: errors.state.pageErrors.length,
      };
    },
  );
}

async function beginInteractionWindow(page, cdp, startNet) {
  const before = metricsToMap(
    (await cdp.send("Performance.getMetrics")).metrics,
  );
  await page.evaluate(() => {
    window.__perfIntLongTasks = [];
    window.__perfT0 = performance.now();
  });
  startNet();
  return before;
}

async function finishInteractionWindow(cdp, stopNet, before, end) {
  const net = stopNet();
  const after = metricsToMap(
    (await cdp.send("Performance.getMetrics")).metrics,
  );
  const lt = computeLongTasksInWindow(end.longTasks, end.t0, end.t1);
  return {
    net,
    after,
    baseMetrics: {
      totalMs: end.t1 - end.t0,
      longTasks: lt.longTasks,
      tbtMs: lt.tbtMs,
      wireBytes: net.wireBytes,
      wireKb: net.wireKb,
      scriptDurationMs: metricDelta(before, after, "ScriptDuration") * 1000,
    },
  };
}

async function runQuickSearchFlow(browser, origin, profile) {
  const isMobile = profile.viewport.isMobile;
  const route = isMobile ? "/" : "/power/";
  const inputSel = isMobile ? "#hero-search-input" : "#page-search";
  const resultsSel = isMobile ? "#hero-search-results" : "#search-results";

  return withInteractivePage(
    browser,
    origin,
    route,
    profile,
    async ({ page, cdp, startNet, stopNet }) => {
      await page.waitForSelector(inputSel, { visible: true, timeout: 10000 });
      const before = await beginInteractionWindow(page, cdp, startNet);

      await page.focus(inputSel);
      await page.keyboard.type("shifter", { delay: 10 });
      const tInputDone = await page.evaluate(() => performance.now());

      await page.waitForFunction(
        (sel) => {
          const el = document.querySelector(sel);
          return Boolean(
            el &&
              !el.hidden &&
              el.querySelectorAll('a[href], [role="option"]').length > 0,
          );
        },
        { timeout: 15000 },
        resultsSel,
      );

      const end = await page.evaluate(
        (sel) =>
          new Promise((resolve) =>
            requestAnimationFrame(() => {
              const el = document.querySelector(sel);
              resolve({
                t0: window.__perfT0,
                t1: performance.now(),
                longTasks: window.__perfIntLongTasks,
                resultCount: el
                  ? el.querySelectorAll('a[href], [role="option"]').length
                  : 0,
              });
            }),
          ),
        resultsSel,
      );

      const { net, baseMetrics } = await finishInteractionWindow(
        cdp,
        stopNet,
        before,
        end,
      );
      const lazyFetchVerified =
        hasRequestedPattern(net.requestedUrls, [
          "quickSearch",
          "quick-manifest.json",
        ]) && end.resultCount > 0;

      return {
        ...baseMetrics,
        postInputMs: end.t1 - tInputDone,
        resultCount: end.resultCount,
        lazyFetchVerified,
      };
    },
  );
}

async function runThemeSwitcherFlow(browser, origin, profile) {
  return withInteractivePage(
    browser,
    origin,
    "/power/",
    profile,
    async ({ page, cdp, startNet, stopNet }) => {
      await page.waitForSelector("#theme-cycle-btn", {
        visible: true,
        timeout: 10000,
      });
      const before = await beginInteractionWindow(page, cdp, startNet);

      await page.click("#theme-cycle-btn");
      await page.waitForFunction(
        () => {
          const modal = document.getElementById("theme-modal");
          return Boolean(
            modal?.hasAttribute("open") &&
              modal.querySelector(".theme-modal-panel"),
          );
        },
        { timeout: 10000 },
      );

      const end = await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              resolve({
                t0: window.__perfT0,
                t1: performance.now(),
                longTasks: window.__perfIntLongTasks,
              }),
            ),
          ),
      );

      const { net, baseMetrics } = await finishInteractionWindow(
        cdp,
        stopNet,
        before,
        end,
      );
      return {
        ...baseMetrics,
        lazyFetchVerified: hasRequestedPattern(net.requestedUrls, [
          "themeModalClient",
        ]),
      };
    },
  );
}

async function verifyFeatsLazyTomSelect(page, startNet, stopNet) {
  const placeholderSel = await page.evaluate(() => {
    for (const id of [
      "#browse-system-placeholder",
      "#browse-category-placeholder",
      "#browse-tags-placeholder",
    ]) {
      if (document.querySelector(id)) return id;
    }
    return null;
  });
  if (!placeholderSel) return true;

  startNet();
  await page.click(placeholderSel);
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".ts-wrapper:not(.ts-placeholder-wrapper)")
        .length > 0,
    { timeout: 15000 },
  );
  const tsNet = stopNet();
  return hasRequestedPattern(tsNet.requestedUrls, ["tomSelectInit"]);
}

async function runFeatsFilterTailFlow(browser, origin, profile) {
  return withInteractivePage(
    browser,
    origin,
    "/feats/",
    profile,
    async ({ page, cdp, startNet, stopNet }) => {
      await page.waitForSelector("#browse-search", {
        visible: true,
        timeout: 10000,
      });
      const before = await beginInteractionWindow(page, cdp, startNet);

      await page.focus("#browse-search");
      await page.keyboard.type("vital", { delay: 10 });
      const tInputDone = await page.evaluate(() => performance.now());

      await page.waitForFunction(
        () => {
          const st = document.querySelector("[data-browse-tail-status]");
          const tailDone = !st || st.getAttribute("data-state") === "done";
          return (
            tailDone &&
            document.querySelectorAll(".browse-row:not([hidden])").length > 0
          );
        },
        { timeout: 25000 },
      );

      const end = await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              resolve({
                t0: window.__perfT0,
                t1: performance.now(),
                longTasks: window.__perfIntLongTasks,
                visibleRows: document.querySelectorAll(
                  ".browse-row:not([hidden])",
                ).length,
                totalRows: document.querySelectorAll(".browse-row").length,
              }),
            ),
          ),
      );

      const { net, after, baseMetrics } = await finishInteractionWindow(
        cdp,
        stopNet,
        before,
        end,
      );
      const lazyDataVerified = hasRequestedPattern(net.requestedUrls, [
        "feats/data.json",
        "data.json",
      ]);
      const lazyTomSelectVerified = await verifyFeatsLazyTomSelect(
        page,
        startNet,
        stopNet,
      );

      return {
        ...baseMetrics,
        postInputMs: end.t1 - tInputDone,
        visibleRows: end.visibleRows,
        totalRows: end.totalRows,
        lazyDataVerified,
        lazyTomSelectVerified,
        lazyFetchVerified: lazyDataVerified && lazyTomSelectVerified,
        layoutCount: metricDelta(before, after, "LayoutCount"),
        recalcCount: metricDelta(before, after, "RecalcStyleCount"),
      };
    },
  );
}

async function runShifterArchetypeSwapFlow(browser, origin, profile) {
  return withInteractivePage(
    browser,
    origin,
    "/power/classes/shifter/",
    profile,
    async ({ page, cdp, startNet, stopNet }) => {
      await page.waitForSelector("#archetype-select-placeholder", {
        visible: true,
        timeout: 10000,
      });
      const before = await beginInteractionWindow(page, cdp, startNet);

      await page.click("#archetype-select-placeholder");
      await page.waitForFunction(
        () =>
          document.querySelectorAll(".ts-dropdown-content .option").length > 0,
        { timeout: 15000 },
      );
      const tOpen = await page.evaluate(() => performance.now());

      const clicked = await page.evaluate(() => {
        const opts = Array.from(
          document.querySelectorAll(".ts-dropdown-content .option"),
        );
        const target = opts.find((el) =>
          (el.textContent || "").includes("Champion Shifter"),
        );
        if (!target) return false;
        target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        target.click();
        return true;
      });
      if (!clicked) {
        throw new Error(
          "Could not find Champion Shifter option in TomSelect dropdown",
        );
      }

      await page.waitForFunction(
        () => document.querySelectorAll(".is-altered").length > 0,
        { timeout: 15000 },
      );

      const end = await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              resolve({
                t0: window.__perfT0,
                t1: performance.now(),
                alteredCount: document.querySelectorAll(".is-altered").length,
                longTasks: window.__perfIntLongTasks,
              }),
            ),
          ),
      );

      const { net, after, baseMetrics } = await finishInteractionWindow(
        cdp,
        stopNet,
        before,
        end,
      );

      return {
        ...baseMetrics,
        openMs: tOpen - end.t0,
        swapMs: end.t1 - tOpen,
        alteredCount: end.alteredCount,
        lazyFetchVerified:
          hasRequestedPattern(net.requestedUrls, ["archetype-features.json"]) &&
          end.alteredCount > 0,
        layoutCount: metricDelta(before, after, "LayoutCount"),
        recalcCount: metricDelta(before, after, "RecalcStyleCount"),
      };
    },
  );
}

async function runAlterationScrollStressFlow(browser, origin, profile) {
  return withInteractivePage(
    browser,
    origin,
    "/power/alteration/",
    profile,
    async ({ page, cdp }) => {
      await page.evaluate(() => {
        window.__perfSsWrites = 0;
        const origSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function patchedSetItem(k, v) {
          if (this === window.sessionStorage) window.__perfSsWrites += 1;
          return origSetItem.call(this, k, v);
        };
        window.__perfIntLongTasks = [];
        window.__perfFrameGaps = [];
        window.__perfRafActive = true;
        let lastTs = performance.now();
        function tick(now) {
          if (!window.__perfRafActive) return;
          window.__perfFrameGaps.push(now - lastTs);
          lastTs = now;
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });

      const before = metricsToMap(
        (await cdp.send("Performance.getMetrics")).metrics,
      );
      const t0 = await page.evaluate(() => performance.now());

      await page.evaluate(async () => {
        const maxY = Math.max(
          1000,
          document.documentElement.scrollHeight - window.innerHeight,
        );
        for (let step = 1; step <= 25; step++) {
          window.scrollTo(0, Math.round((maxY * step) / 25));
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      });

      const scroll = await page.evaluate(() => {
        window.__perfRafActive = false;
        const gaps = window.__perfFrameGaps || [];
        return {
          t1: performance.now(),
          maxFrameGapMs: gaps.length > 0 ? Math.max(...gaps) : 0,
          longTasks: window.__perfIntLongTasks,
          sessionStorageWrites: window.__perfSsWrites,
        };
      });

      const after = metricsToMap(
        (await cdp.send("Performance.getMetrics")).metrics,
      );
      const lt = computeLongTasksInWindow(scroll.longTasks, t0, scroll.t1);

      return {
        maxFrameGapMs: scroll.maxFrameGapMs,
        longTasks: lt.longTasks,
        tbtMs: lt.tbtMs,
        recalcCount: metricDelta(before, after, "RecalcStyleCount"),
        layoutCount: metricDelta(before, after, "LayoutCount"),
        recalcStyleDurationMs:
          metricDelta(before, after, "RecalcStyleDuration") * 1000,
        layoutDurationMs: metricDelta(before, after, "LayoutDuration") * 1000,
        scriptDurationMs: metricDelta(before, after, "ScriptDuration") * 1000,
        sessionStorageWrites: scroll.sessionStorageWrites,
      };
    },
  );
}

const INTERACTIVE_FLOWS = [
  {
    id: "quicksearch",
    label: "QuickSearch open + query (shifter)",
    run: runQuickSearchFlow,
  },
  {
    id: "theme_switcher",
    label: "ThemeSwitcher open (#theme-modal)",
    run: runThemeSwitcherFlow,
  },
  {
    id: "feats_filter_tail",
    label: "/feats/ filter + tail hydration (vital)",
    run: runFeatsFilterTailFlow,
  },
  {
    id: "shifter_archetype_swap",
    label: "/power/classes/shifter/ archetype swap (Champion Shifter)",
    run: runShifterArchetypeSwapFlow,
  },
  {
    id: "alteration_scroll_stress",
    label: "/power/alteration/ 25-step scroll stress",
    run: runAlterationScrollStressFlow,
  },
];

function summarizeInteractiveFlowRuns(runs) {
  const numericKeys = Object.keys(runs[0] || {}).filter(
    (key) => typeof runs[0][key] === "number",
  );
  const invariants = {
    consoleErrors: runs.reduce((acc, r) => acc + r.consoleErrors, 0),
    pageErrors: runs.reduce((acc, r) => acc + r.pageErrors, 0),
  };
  if (typeof runs[0]?.lazyFetchVerified === "boolean") {
    invariants.lazyFetchVerified = runs.every((r) => r.lazyFetchVerified);
  }
  return {
    summary: summarizeRunMetrics(runs, numericKeys),
    invariants,
  };
}

async function runInteractiveSuite(browser, origin, profiles) {
  const outProfiles = {};
  for (const profile of profiles) {
    const flows = {};
    for (const flow of INTERACTIVE_FLOWS) {
      const runs = [];
      for (let i = 0; i < profile.iterations; i++) {
        runs.push(await flow.run(browser, origin, profile));
      }
      const { summary, invariants } = summarizeInteractiveFlowRuns(runs);
      flows[flow.id] = { label: flow.label, runs, summary, invariants };
    }
    outProfiles[profile.id] = {
      label: profile.label,
      iterations: profile.iterations,
      flows,
    };
  }
  return { profiles: outProfiles };
}

/**
 * Execute the selected live browser telemetry suites against `origin`.
 *
 * @public
 * @param {{
 *   origin: string;
 *   mode?: "ci" | "full";
 *   suite?: "all" | "cold" | "vt" | "interactive";
 *   forbiddenColdPatterns?: readonly string[];
 *   chromePath?: string;
 * }} options
 */
export async function runBrowserPerfSuite({
  origin,
  mode = "ci",
  suite = "all",
  forbiddenColdPatterns = DEFAULT_FORBIDDEN_COLD_PATTERNS,
  chromePath,
}) {
  const resolvedChrome = chromePath || resolveChromeExecutable();
  const chromeVersion = readChromeVersion(resolvedChrome);
  const startedAt = Date.now();
  const config = buildModeConfig(mode);

  const browser = await puppeteer.launch({
    executablePath: resolvedChrome,
    headless: true,
    args: CHROME_ARGS,
  });

  try {
    const report = {
      meta: {
        timestamp: new Date().toISOString(),
        mode,
        suite,
        origin,
        chromePath: resolvedChrome,
        chromeVersion,
        durationMs: 0,
      },
      cold: null,
      vt: null,
      interactive: null,
    };

    if (suite === "all" || suite === "cold") {
      report.cold = await runColdSuite(
        browser,
        origin,
        config.coldProfiles,
        forbiddenColdPatterns,
      );
    }
    if (suite === "all" || suite === "vt") {
      report.vt = await runVtSuite(browser, origin, config.vtProfiles);
    }
    if (suite === "all" || suite === "interactive") {
      report.interactive = await runInteractiveSuite(
        browser,
        origin,
        config.interactiveProfiles,
      );
    }

    report.meta.durationMs = Date.now() - startedAt;
    return report;
  } finally {
    await browser.close().catch(() => {});
  }
}
