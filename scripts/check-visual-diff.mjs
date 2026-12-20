#!/usr/bin/env node
/**
 * Deterministic pixel-shift regression gate (V97).
 *
 * Captures deterministic headless-Chrome screenshots across key desktop and
 * mobile routes and compares candidate builds against a baseline using
 * `pixelmatch`. Fails on any unexpected pixel shift unless explicitly
 * validated with `--intentional "<reason>"`.
 *
 * Usage:
 *   node scripts/check-visual-diff.mjs --capture <dir> [--dist dist]
 *   node scripts/check-visual-diff.mjs --baseline <dir> [--dist dist] [--out test-results/visual-diff] [--max-diff-pct 0] [--intentional "<reason>"]
 *   node scripts/check-visual-diff.mjs --base-dist <old-dist> --dist <new-dist> [--out test-results/visual-diff] [--max-diff-pct 0] [--intentional "<reason>"]
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";
import {
  comparePngBuffers,
  DEFAULT_VISUAL_DIFF_ROUTES,
  evaluateVisualDiffResults,
  formatVisualDiffMarkdown,
} from "./lib/visual-diff.mjs";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
};

const STRING_FLAGS = {
  "--capture": "captureDir",
  "--baseline": "baselineDir",
  "--base-dist": "baseDistDir",
  "--dist": "distDir",
  "--out": "outDir",
  "--intentional": "intentionalReason",
};

const NUMBER_FLAGS = {
  "--max-diff-pct": "maxDiffPct",
  "--threshold": "threshold",
};

function parseArgs(argv) {
  const opts = {
    captureDir: "",
    baselineDir: "",
    baseDistDir: "",
    distDir: "dist",
    outDir: "test-results/visual-diff",
    maxDiffPct: 0,
    threshold: 0.1,
    intentionalReason: "",
    intentionalRoutes: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (!next) continue;
    if (arg in STRING_FLAGS) {
      opts[STRING_FLAGS[arg]] = next;
      i++;
    } else if (arg in NUMBER_FLAGS) {
      opts[NUMBER_FLAGS[arg]] = Number(next);
      i++;
    } else if (arg === "--intentional-routes") {
      opts.intentionalRoutes = next
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      i++;
    }
  }
  return opts;
}

function resolveChromePath() {
  const explicit =
    process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (explicit && existsSync(explicit)) return explicit;
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      "Chrome executable not found; set CHROME_PATH before running check-visual-diff",
    );
  }
  return found;
}

function startStaticServer(rootDir) {
  const resolved = path.resolve(rootDir);
  if (!existsSync(resolved)) {
    throw new Error(`Static dist directory does not exist: ${resolved}`);
  }
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      let filePath = path.join(resolved, urlPath);
      if (existsSync(filePath) && !path.extname(filePath)) {
        const indexPath = path.join(filePath, "index.html");
        if (existsSync(indexPath)) filePath = indexPath;
      }
      if (!existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      });
      res.end(readFileSync(filePath));
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function captureRoutes(browser, distDir, outDir, routes) {
  mkdirSync(outDir, { recursive: true });
  const { server, baseUrl } = await startStaticServer(distDir);
  try {
    for (const shot of routes) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => {
        let state = 42;
        Math.random = () => {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          return state / 0x100000000;
        };
      });
      await page.setViewport({
        width: shot.width,
        height: shot.height,
        deviceScaleFactor: 1,
      });
      await page.goto(`${baseUrl}${shot.route}`, { waitUntil: "networkidle0" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        const visibleImgs = [...document.querySelectorAll("img")].filter(
          (img) => {
            const rect = img.getBoundingClientRect();
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              rect.bottom > 0 &&
              rect.top < window.innerHeight
            );
          },
        );
        await Promise.all(
          visibleImgs.map((img) =>
            typeof img.decode === "function"
              ? img.decode().catch(() => {})
              : Promise.resolve(),
          ),
        );
      });
      await page.screenshot({
        path: path.join(outDir, `${shot.name}.png`),
        fullPage: false,
      });
      await page.close();
    }
  } finally {
    server.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.captureDir && !opts.baselineDir && !opts.baseDistDir) {
    console.error(
      "Specify --capture <dir>, --baseline <dir>, or --base-dist <dir>.",
    );
    process.exit(1);
  }

  const chromePath = resolveChromePath();
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: chromePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    if (opts.captureDir) {
      await captureRoutes(
        browser,
        opts.distDir,
        path.resolve(opts.captureDir),
        DEFAULT_VISUAL_DIFF_ROUTES,
      );
      console.log(
        `Captured ${DEFAULT_VISUAL_DIFF_ROUTES.length} visual baseline screenshot(s) in ${opts.captureDir}.`,
      );
      return;
    }

    const outDir = path.resolve(opts.outDir);
    const afterDir = path.join(outDir, "after");
    const diffDir = path.join(outDir, "diff");
    const baselineDir = opts.baseDistDir
      ? path.join(outDir, "before")
      : path.resolve(opts.baselineDir);

    mkdirSync(diffDir, { recursive: true });
    if (opts.baseDistDir) {
      await captureRoutes(
        browser,
        opts.baseDistDir,
        baselineDir,
        DEFAULT_VISUAL_DIFF_ROUTES,
      );
    }
    await captureRoutes(
      browser,
      opts.distDir,
      afterDir,
      DEFAULT_VISUAL_DIFF_ROUTES,
    );

    const rawResults = [];
    for (const shot of DEFAULT_VISUAL_DIFF_ROUTES) {
      const beforePath = path.join(baselineDir, `${shot.name}.png`);
      const afterPath = path.join(afterDir, `${shot.name}.png`);
      if (!existsSync(beforePath)) {
        throw new Error(`Missing baseline screenshot: ${beforePath}`);
      }
      const comparison = comparePngBuffers(
        readFileSync(beforePath),
        readFileSync(afterPath),
        { threshold: opts.threshold },
      );
      let diffPath = null;
      if (comparison.diffBuffer) {
        diffPath = path.join(diffDir, `${shot.name}.png`);
        writeFileSync(diffPath, comparison.diffBuffer);
      }
      rawResults.push({
        name: shot.name,
        route: shot.route,
        width: comparison.width,
        height: comparison.height,
        mismatchedPixels: comparison.mismatchedPixels,
        diffPct: comparison.diffPct,
        dimensionMismatch: comparison.dimensionMismatch,
        beforePath,
        afterPath,
        diffPath,
      });
    }

    const evaluation = evaluateVisualDiffResults(rawResults, {
      maxDiffPct: opts.maxDiffPct,
      intentionalReason: opts.intentionalReason,
      intentionalRoutes: opts.intentionalRoutes,
    });
    const unexpectedNames = new Set(
      evaluation.unexpectedShifts.map((item) => item.name),
    );
    const intentionalNames = new Set(
      evaluation.intentionalShifts.map((item) => item.name),
    );
    const resultsWithStatus = rawResults.map((item) => ({
      ...item,
      status: unexpectedNames.has(item.name)
        ? "UNEXPECTED SHIFT"
        : intentionalNames.has(item.name)
          ? "INTENTIONAL SHIFT"
          : "PASS",
    }));

    const report = {
      passed: evaluation.passed,
      maxDiffPct: evaluation.maxDiffPct,
      intentionalReason: evaluation.intentionalReason,
      results: resultsWithStatus,
    };
    writeFileSync(
      path.join(outDir, "report.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );

    console.log(formatVisualDiffMarkdown(report));
    if (!evaluation.passed) {
      console.error(
        `\nPixel-shift check failed: ${evaluation.unexpectedShifts.length} route(s) shifted beyond ${opts.maxDiffPct}%. Inspect diffs in ${diffDir} or re-run with --intentional "<reason>" after verifying the shift is expected.`,
      );
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
