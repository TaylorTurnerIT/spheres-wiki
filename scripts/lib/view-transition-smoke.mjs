/**
 * Parameterized View Transition and interactive route smoke engine (Gate C5, V79).
 *
 * Accepts `fromRoute`, `toRoute`, `expectedSystem`, and site-defined `routeChecks`
 * so both Spheres Wiki and partner wikis share one browser verification engine.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";

const WAIT_MS = 450;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function resolveChromePath() {
  const explicit =
    process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(
        `Configured Chrome executable does not exist: ${explicit}`,
      );
    }
    return explicit;
  }
  if (process.env.CI) {
    throw new Error("CI requires CHROME_PATH for the provisioned browser");
  }
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const executable = candidates.find((candidate) => existsSync(candidate));
  if (!executable) {
    throw new Error(
      "Chrome not found; set CHROME_PATH before running the browser smoke test",
    );
  }
  return executable;
}

async function startCapture(page, run, capture, artifactDir) {
  if (!capture) return async () => {};

  const client = await page.createCDPSession();
  const runDir = path.join(artifactDir, `run-${run}`);
  await mkdir(runDir, { recursive: true });
  const writes = [];
  let frame = 0;
  let active = true;
  client.on("Page.screencastFrame", ({ data, sessionId }) => {
    void client.send("Page.screencastFrameAck", { sessionId });
    if (!active || frame >= 32) return;
    const target = path.join(runDir, `${String(frame++).padStart(2, "0")}.png`);
    writes.push(writeFile(target, Buffer.from(data, "base64")));
  });
  await client.send("Page.startScreencast", {
    format: "png",
    quality: 90,
    maxWidth: 1280,
    maxHeight: 900,
    everyNthFrame: 1,
  });
  return async () => {
    active = false;
    await client.send("Page.stopScreencast").catch(() => {});
    await Promise.all(writes);
    await client.detach().catch(() => {});
  };
}

function validateLifecycle(trace, run) {
  const names = trace.events.map((event) => event.name);
  const required = [
    "astro:before-preparation",
    "astro:after-preparation",
    "astro:before-swap",
    "astro:after-swap",
    "astro:page-load",
  ];
  let previous = -1;
  for (const name of required) {
    const index = names.indexOf(name);
    assert(
      index > previous,
      `run ${run}: missing or out-of-order ${name}: ${names.join(" → ")}`,
    );
    previous = index;
  }
  if (trace.native) {
    assert(
      names.includes("view-transition-start"),
      `run ${run}: native View Transition did not start`,
    );
    assert(
      names.includes("view-transition-finished"),
      `run ${run}: native View Transition did not finish`,
    );
  }
}

function validateTargetStyle(trace, run, expectedSystem) {
  const swap = trace.events.find((event) => event.name === "astro:after-swap");
  if (expectedSystem) {
    assert(
      swap?.style?.targetSystem === expectedSystem,
      `run ${run}: target system was not styled at after-swap (expected "${expectedSystem}", got "${swap?.style?.targetSystem}")`,
    );
  }
  assert(
    swap?.style?.stylesheetsReady,
    `run ${run}: target stylesheet was not ready at after-swap`,
  );
  assert(
    swap?.style?.eagerAsyncDecoding === 0,
    `run ${run}: ${swap?.style?.eagerAsyncDecoding} eager viewport image(s) still use decoding="async" at after-swap`,
  );
  assert(
    swap?.style?.eagerImagesIncomplete === 0,
    `run ${run}: ${swap?.style?.eagerImagesIncomplete} eager viewport image(s) were incomplete at after-swap`,
  );
  if (swap?.style?.hasCollageGrid) {
    assert(
      swap.style.collageShuffled === true,
      `run ${run}: system collage grid was not shuffled before after-swap`,
    );
  }
}

function isBadFrame(frame) {
  const live = frame.live;
  return [
    !live.hasMain,
    live.mainDisplay === "none",
    live.mainVisibility === "hidden",
    live.mainOpacity === "0",
    !live.viewportElement,
  ].some(Boolean);
}

function validateTrace(trace, run, toPath, expectedSystem) {
  validateLifecycle(trace, run);
  validateTargetStyle(trace, run, expectedSystem);
  const targetFrames = trace.frames.filter((frame) => frame.path === toPath);
  assert(
    targetFrames.length > 0,
    `run ${run}: no target-page frame was sampled`,
  );
  const badFrames = trace.frames.filter(isBadFrame);
  assert(
    badFrames.length === 0,
    `run ${run}: blank or unstyled live-DOM frame at ${badFrames[0]?.t}ms`,
  );
  const pseudoFrames = trace.frames.filter((frame) => frame.old || frame.new);
  const additiveFrame = pseudoFrames.find((frame) =>
    [frame.old, frame.new].some(
      (pseudo) => pseudo?.mixBlendMode === "plus-lighter",
    ),
  );
  assert(
    !additiveFrame,
    `run ${run}: root transition still uses additive plus-lighter compositing at ${additiveFrame?.t}ms`,
  );
}

/**
 * Wait until at least `minCount` elements match `selector` on the Puppeteer page.
 *
 * @public
 */
export async function waitForSelectorCount(page, selector, minCount = 1) {
  await page.waitForFunction(
    (sel, min) => document.querySelectorAll(sel).length >= min,
    { timeout: 15_000 },
    selector,
    minCount,
  );
}

function installTransitionProbe() {
  const state = { events: [], frames: [], native: false, sampling: false };
  window.__spheresTransitionProbe = state;

  const mainSnapshot = () => {
    const main = document.querySelector("main");
    if (!main) {
      return {
        hasMain: false,
        mainDisplay: undefined,
        mainVisibility: undefined,
        mainOpacity: undefined,
      };
    }
    const style = getComputedStyle(main);
    return {
      hasMain: true,
      mainDisplay: style.display,
      mainVisibility: style.visibility,
      mainOpacity: style.opacity,
    };
  };

  const contentSnapshot = () => {
    const content = document.querySelector(".content-area");
    if (!content) return { targetSystem: null, systemColor: "" };
    return {
      targetSystem: content.getAttribute("data-system"),
      systemColor: getComputedStyle(content)
        .getPropertyValue("--clr-ns")
        .trim(),
    };
  };

  const eagerImageSnapshot = () => {
    const imgs = [...document.querySelectorAll('img[loading="eager"]')];
    let eagerImagesIncomplete = 0;
    let eagerAsyncDecoding = 0;
    for (const img of imgs) {
      const rect = img.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom <= 0 || rect.top >= innerHeight) continue;
      if (img.getAttribute("decoding") === "async") eagerAsyncDecoding += 1;
      if (!img.complete || img.naturalWidth === 0) eagerImagesIncomplete += 1;
    }
    const collageGrid = document.querySelector(".system-collage-grid");
    return {
      eagerImagesIncomplete,
      eagerAsyncDecoding,
      hasCollageGrid: Boolean(collageGrid),
      collageShuffled: collageGrid?.dataset.collageShuffled === "true",
    };
  };

  const styleSnapshot = () => ({
    ...mainSnapshot(),
    ...contentSnapshot(),
    ...eagerImageSnapshot(),
    stylesheetsReady: [
      ...document.querySelectorAll('link[rel="stylesheet"]'),
    ].every((link) => Boolean(link.sheet)),
    viewportElement: Boolean(
      document.elementFromPoint(innerWidth / 2, Math.min(200, innerHeight - 1)),
    ),
  });

  const pseudoSnapshot = (pseudo) => {
    try {
      const style = getComputedStyle(document.documentElement, pseudo);
      return {
        opacity: style.opacity,
        animationName: style.animationName,
        mixBlendMode: style.mixBlendMode,
      };
    } catch {
      return null;
    }
  };

  const record = (name, event) => {
    state.events.push({
      name,
      t: performance.now(),
      path: location.pathname,
      from: event?.from?.pathname,
      to: event?.to?.pathname,
      style: styleSnapshot(),
    });
    if (name === "astro:before-preparation") {
      state.sampling = true;
      state.sampleStart = performance.now();
      const sample = () => {
        const t = performance.now();
        state.frames.push({
          t: t - state.sampleStart,
          path: location.pathname,
          live: styleSnapshot(),
          old: pseudoSnapshot("::view-transition-old(root)"),
          new: pseudoSnapshot("::view-transition-new(root)"),
        });
        if (state.sampling && t - state.sampleStart < 900) {
          requestAnimationFrame(sample);
        } else {
          state.sampling = false;
        }
      };
      requestAnimationFrame(sample);
    }
  };

  for (const name of [
    "astro:before-preparation",
    "astro:after-preparation",
    "astro:before-swap",
    "astro:after-swap",
    "astro:page-load",
  ]) {
    document.addEventListener(name, (event) => record(name, event));
  }

  const native = document.startViewTransition?.bind(document);
  state.native = Boolean(native);
  if (native) {
    document.startViewTransition = (callback) => {
      record("view-transition-start");
      const transition = native(callback);
      transition.finished.then(
        () => record("view-transition-finished"),
        () => record("view-transition-finished-error"),
      );
      return transition;
    };
  }
}

async function runConfiguredRouteChecks(page, baseUrl, routeChecks) {
  const checkedLabels = [];
  const runtimeErrors = [];
  const onPageError = (err) => runtimeErrors.push(`pageerror: ${err.message}`);
  const onConsole = (msg) => {
    if (msg.type() === "error") runtimeErrors.push(`console: ${msg.text()}`);
  };
  page.on("pageerror", onPageError);
  page.on("console", onConsole);
  try {
    for (const check of routeChecks) {
      await check.run(page, baseUrl, { assert, waitForSelectorCount });
      checkedLabels.push(check.label);
    }
    assert(
      runtimeErrors.length === 0,
      `Route smoke errors: ${runtimeErrors.join("; ")}`,
    );
  } finally {
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
  return checkedLabels;
}

async function runSingleTransition(
  page,
  { baseUrl, fromRoute, toPath, expectedSystem, run, capture, artifactDir },
) {
  await page.goto(`${baseUrl}${fromRoute}`, { waitUntil: "load" });
  await delay(250);
  const stopCapture = await startCapture(page, run, capture, artifactDir);
  try {
    await page.evaluate((targetHref) => {
      const state = window.__spheresTransitionProbe;
      state.events = [];
      state.frames = [];
      const link = [...document.querySelectorAll("a")].find(
        (candidate) => candidate.getAttribute("href") === targetHref,
      );
      if (!link)
        throw new Error(`Target navigation link not found: ${targetHref}`);
      link.click();
    }, toPath);
    await page.waitForFunction(
      (targetPath, expSys) =>
        location.pathname === targetPath &&
        (!expSys ||
          Boolean(
            document.querySelector(`.content-area[data-system="${expSys}"]`),
          )),
      { timeout: 15_000 },
      toPath,
      expectedSystem ?? "",
    );
    await delay(WAIT_MS);
    const trace = await page.evaluate(() => window.__spheresTransitionProbe);
    validateTrace(trace, run, toPath, expectedSystem);
    return trace;
  } finally {
    await stopCapture();
  }
}

/**
 * Run the View Transition & interactive route smoke suite against a served site.
 *
 * @public
 * @param {{
 *   baseUrl?: string;
 *   fromRoute: string;
 *   toRoute: string;
 *   expectedSystem?: string;
 *   runs?: number;
 *   artifactDir?: string;
 *   capture?: boolean;
 *   routeChecks?: readonly { label: string; run: (page: any, baseUrl: string, helpers: { assert: typeof assert; waitForSelectorCount: typeof waitForSelectorCount }) => Promise<void> }[];
 * }} options
 */
export async function runViewTransitionSmoke(options) {
  const baseUrl = (
    options.baseUrl ??
    process.env.VIEW_TRANSITION_BASE_URL ??
    "http://127.0.0.1:4321"
  ).replace(/\/+$/, "");
  const basePath = new URL(`${baseUrl}/`).pathname.replace(/\/+$/, "");
  const fromPath = `${basePath}${options.fromRoute}`;
  const toPath = `${basePath}${options.toRoute}`;
  const runs = Math.max(
    1,
    options.runs ??
      (Number.parseInt(process.env.VIEW_TRANSITION_RUNS ?? "3", 10) || 3),
  );
  const artifactDir = path.resolve(
    options.artifactDir ??
      process.env.VIEW_TRANSITION_ARTIFACT_DIR ??
      "test-results/view-transition",
  );
  const capture =
    options.capture ?? process.env.VIEW_TRANSITION_CAPTURE === "1";

  await mkdir(artifactDir, { recursive: true });
  const report = {
    baseUrl,
    from: fromPath,
    to: toPath,
    runs: [],
    routeChecks: [],
    capture,
    status: "starting",
    browser: {
      executablePath:
        process.env.CHROME_PATH ||
        process.env.PUPPETEER_EXECUTABLE_PATH ||
        null,
      version: null,
    },
  };

  let browser;
  try {
    report.browser.executablePath = resolveChromePath();
    report.browser.version = execFileSync(
      report.browser.executablePath,
      ["--version"],
      { encoding: "utf8", timeout: 5_000 },
    ).trim();
    console.log(`Chrome executable: ${report.browser.executablePath}`);
    console.log(`Chrome version: ${report.browser.version}`);
    browser = await puppeteer.launch({
      headless: true,
      executablePath: report.browser.executablePath,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
      dumpio: true,
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(installTransitionProbe);

    for (let run = 1; run <= runs; run += 1) {
      const trace = await runSingleTransition(page, {
        baseUrl,
        fromRoute: options.fromRoute,
        toPath,
        expectedSystem: options.expectedSystem,
        run,
        capture,
        artifactDir,
      });
      report.runs.push(trace);
    }

    report.routeChecks = await runConfiguredRouteChecks(
      page,
      baseUrl,
      options.routeChecks ?? [],
    );
    report.status = "passed";
  } catch (error) {
    report.status = "failed";
    report.error = error instanceof Error ? error.stack : String(error);
    throw error;
  } finally {
    await writeFile(
      path.join(artifactDir, "report.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    await browser?.close();
  }

  console.log(
    `View Transition smoke passed: ${runs} run(s), artifacts at ${path.relative(process.cwd(), path.join(artifactDir, "report.json"))}`,
  );
  return report;
}
