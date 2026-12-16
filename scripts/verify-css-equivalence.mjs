#!/usr/bin/env node
/**
 * Provable CSS equivalence harness (Gate C1).
 *
 * Compares a baseline static `dist/` directory against a candidate `dist/`
 * directory in headless Chrome across canonical routes, desktop/mobile
 * viewports, light/dark/high-contrast/custom themes, and interactive/media
 * states using both computed-style diffs (including `::before`/`::after`) and
 * deterministic pixel diffs (`pngjs` + `pixelmatch`).
 *
 * Usage:
 *   node scripts/verify-css-equivalence.mjs --self-test [--quick]
 *   node scripts/verify-css-equivalence.mjs --baseline dist-before --candidate dist
 */

import fs from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";
import {
  buildEquivalenceCells,
  comparePngBuffers,
  compareStyleMaps,
  DETERMINISTIC_RANDOM_INIT_SCRIPT,
  EQUIVALENCE_LANDMARK_SELECTORS,
  EQUIVALENCE_STYLE_PROPS,
  EQUIVALENCE_VIEWPORTS,
  parseEquivalenceArgs,
  summarizeEquivalenceRun,
} from "./lib/css-equivalence.mjs";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

function findChromeExecutable() {
  const explicit =
    process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (explicit) {
    if (!fs.existsSync(explicit)) {
      throw new Error(`Configured Chrome executable not found: ${explicit}`);
    }
    return explicit;
  }
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("Chrome not found; set CHROME_PATH to a Chrome binary.");
  }
  return found;
}

function resolveStaticFile(rootDir, rawUrl) {
  const urlPath = (rawUrl || "/").split("?")[0].split("#")[0];
  const cleanRel = path.posix.normalize(urlPath).replace(/^\/+/, "");
  let candidate = path.join(rootDir, cleanRel);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.join(candidate, "index.html");
  } else if (
    !fs.existsSync(candidate) &&
    fs.existsSync(`${candidate}/index.html`)
  ) {
    candidate = path.join(candidate, "index.html");
  }
  if (!candidate.startsWith(rootDir) || !fs.existsSync(candidate)) {
    return null;
  }
  return candidate;
}

function startStaticServer(dirPath) {
  const rootDir = path.resolve(dirPath);
  if (!fs.existsSync(rootDir)) {
    throw new Error(`Static build directory does not exist: ${rootDir}`);
  }
  const server = http.createServer((req, res) => {
    const filePath = resolveStaticFile(rootDir, req.url);
    if (!filePath) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
    });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function applyThemeAndPreferences(page, cell) {
  await page.evaluate(
    (theme, state) => {
      localStorage.clear();
      if (theme && theme !== "custom-preview") {
        localStorage.setItem("spheres-wiki-theme", theme);
      }
      if (state === "edition-ultimate") {
        localStorage.setItem("pref:power-edition", "ultimate");
        localStorage.setItem(
          "pref:hidden-publishers",
          JSON.stringify(["diamond-recreational-studios"]),
        );
      }
    },
    cell.theme,
    cell.state,
  );
}

async function runInteractiveState(page, state) {
  if (state === "default" || state === "edition-ultimate") return;

  if (state === "print-media") {
    await page.emulateMediaType("print");
    return;
  }
  if (state === "theme-modal") {
    await page.click("#theme-cycle-btn");
    await page.waitForSelector("dialog.theme-modal[open]", { timeout: 5000 });
    return;
  }
  if (state === "entry-card-toggle") {
    const toggle = await page.$(".entry-card-toggle");
    if (toggle) {
      await toggle.click();
      await new Promise((r) => setTimeout(r, 120));
    }
    return;
  }
  if (state === "tom-select-open") {
    await page.waitForSelector(".ts-control", { timeout: 5000 });
    await page.click(".ts-control");
    await new Promise((r) => setTimeout(r, 120));
    return;
  }
  if (state === "mobile-sidebar") {
    const menuBtn = await page.$(
      "#sidebar-toggle, .mobile-menu-btn, [data-sidebar-toggle]",
    );
    if (menuBtn) {
      await menuBtn.click();
      await new Promise((r) => setTimeout(r, 150));
    }
    return;
  }
  if (state === "tooltip-popover") {
    const tag = await page.$(".tag-wrapper[data-tt-name]");
    if (tag) {
      await tag.hover();
      await new Promise((r) => setTimeout(r, 150));
    }
    return;
  }
  if (state === "custom-theme") {
    await page.evaluate(() => {
      const preview = document.querySelector("[data-tb-preview]");
      if (preview instanceof HTMLElement) {
        preview.scrollIntoView({ block: "center" });
      }
    });
  }
}

async function waitForRouteHydration(page, route) {
  if (route.includes("#builder")) {
    await page
      .waitForSelector(
        '[role="tab"][data-tab="builder"][aria-selected="true"]',
        {
          timeout: 5000,
        },
      )
      .catch(() => {});
    await page
      .waitForSelector("#tb-cam-options button", { timeout: 5000 })
      .catch(() => {});
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function injectDeterminismStyle(page) {
  await page.evaluate(() => {
    if (document.getElementById("__css_eq_determinism")) return;
    const style = document.createElement("style");
    style.id = "__css_eq_determinism";
    style.textContent = [
      "*, *::before, *::after {",
      "  animation-duration: 0s !important;",
      "  animation-delay: 0s !important;",
      "  transition-duration: 0s !important;",
      "  transition-delay: 0s !important;",
      "  caret-color: transparent !important;",
      "}",
    ].join("\n");
    document.head.appendChild(style);
  });
}

async function stabilizeForCapture(page, keepFocus) {
  await injectDeterminismStyle(page);
  await page.evaluate(async (preserveFocus) => {
    const imgs = [...document.querySelectorAll("img")];
    for (const img of imgs) {
      if (img.loading === "lazy") img.loading = "eager";
    }
    await Promise.allSettled(
      imgs.map(
        (img) =>
          new Promise((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            const done = () => resolve();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
            setTimeout(done, 2500);
          }),
      ),
    );
    await Promise.allSettled(
      imgs.map((img) =>
        typeof img.decode === "function" ? img.decode() : Promise.resolve(),
      ),
    );
    if (document.fonts?.ready) await document.fonts.ready;

    for (const anim of document.getAnimations()) {
      try {
        anim.finish();
      } catch {
        // Ignore non-finite animations
      }
    }
    if (!preserveFocus && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  }, keepFocus);
}

async function captureLandmarkStyles(page) {
  return page.evaluate(
    (selectors, props) => {
      function pick(computed) {
        const out = {};
        for (const prop of props) out[prop] = computed[prop] ?? "";
        return out;
      }
      const map = {};
      for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (!el) continue;
        map[selector] = {
          target: pick(getComputedStyle(el)),
          before: pick(getComputedStyle(el, "::before")),
          after: pick(getComputedStyle(el, "::after")),
        };
      }
      return map;
    },
    EQUIVALENCE_LANDMARK_SELECTORS,
    EQUIVALENCE_STYLE_PROPS,
  );
}

async function captureCell(browser, baseUrl, cell) {
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  try {
    await page.setViewport(EQUIVALENCE_VIEWPORTS[cell.viewport]);
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
    ]);
    await page.evaluateOnNewDocument(DETERMINISTIC_RANDOM_INIT_SCRIPT);

    await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
    await applyThemeAndPreferences(page, cell);
    await page.goto(`${baseUrl}${cell.route}`, { waitUntil: "networkidle0" });
    await waitForRouteHydration(page, cell.route);
    await injectDeterminismStyle(page);
    await runInteractiveState(page, cell.state);
    await stabilizeForCapture(page, cell.state === "tooltip-popover");

    const styles = await captureLandmarkStyles(page);
    const screenshot = await page.screenshot({ type: "png" });
    return { styles, screenshot: Buffer.from(screenshot), consoleErrors };
  } finally {
    await page.close();
  }
}

async function main() {
  const args = parseEquivalenceArgs(process.argv.slice(2));
  const cells = buildEquivalenceCells({ quick: args.quick });

  const baselineSrv = await startStaticServer(args.baseline);
  const candidateSrv =
    args.selfTest ||
    path.resolve(args.baseline) === path.resolve(args.candidate)
      ? baselineSrv
      : await startStaticServer(args.candidate);

  const browser = await puppeteer.launch({
    executablePath: findChromeExecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });

  const results = [];
  try {
    for (const cell of cells) {
      const lhs = await captureCell(browser, baselineSrv.baseUrl, cell);
      const rhs = await captureCell(browser, candidateSrv.baseUrl, cell);
      const styleDiff = compareStyleMaps(lhs.styles, rhs.styles);
      const pixelDiff = comparePngBuffers(lhs.screenshot, rhs.screenshot, {
        threshold: args.threshold,
        maxDiffPixels: args.maxDiffPixels,
      });
      const consoleErrors = [...lhs.consoleErrors, ...rhs.consoleErrors];
      const passed =
        styleDiff.passed && pixelDiff.passed && consoleErrors.length === 0;

      if (!passed) {
        await mkdir(args.outDir, { recursive: true });
        await writeFile(
          path.join(args.outDir, `${cell.id}--baseline.png`),
          lhs.screenshot,
        );
        await writeFile(
          path.join(args.outDir, `${cell.id}--candidate.png`),
          rhs.screenshot,
        );
        if (pixelDiff.diffPngBuffer) {
          await writeFile(
            path.join(args.outDir, `${cell.id}--diff.png`),
            pixelDiff.diffPngBuffer,
          );
        }
      }

      results.push({ ...cell, passed, styleDiff, pixelDiff, consoleErrors });
      const status = passed ? "PASS" : "FAIL";
      console.log(
        `[${status}] ${cell.id} (landmarks=${styleDiff.checkedLandmarks}, styleDiffs=${styleDiff.mismatches.length}, diffPixels=${pixelDiff.diffPixels}, errors=${consoleErrors.length})`,
      );
    }
  } finally {
    await browser.close();
    await baselineSrv.close();
    if (candidateSrv !== baselineSrv) await candidateSrv.close();
  }

  const summary = summarizeEquivalenceRun(results);
  if (!summary.passed) {
    await mkdir(args.outDir, { recursive: true });
    await writeFile(
      path.join(args.outDir, "report.json"),
      JSON.stringify(summary, null, 2),
    );
    console.error(
      `\nCSS equivalence FAILED: ${summary.failedCells}/${summary.totalCells} cells failed (report: ${path.join(args.outDir, "report.json")})`,
    );
    process.exit(1);
  }

  console.log(
    `\nCSS equivalence PASSED: ${summary.passedCells}/${summary.totalCells} cells matched with 0 style mismatches and 0 pixel diffs.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
