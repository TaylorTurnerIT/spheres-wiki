#!/usr/bin/env node
/**
 * Reproducible Live Browser Telemetry & Deterministic Invariant CI Gate.
 *
 * Usage:
 *   node scripts/check-perf-browser.mjs [options]
 *
 * Options:
 *   --mode ci|full                CI subset (~45-75s) or full statistical audit (default: ci)
 *   --suite all|cold|vt|interactive  Suite to execute (default: all)
 *   --dist <dir>                  Static build directory (default: dist)
 *   --base-url <url>              Reuse an existing server (or set PERF_BROWSER_BASE_URL)
 *   --budgets <path>              Budget JSON file (default: perf-budgets.json)
 *   --json <path>                 Write full JSON telemetry report to path
 *   --markdown <path>             Write Markdown summary to path
 *   --compare <baseline.json>     Compare against a prior JSON report
 *   --strict-timing               Enforce tighter local strictTimingBudgets
 *   --no-fail                     Always exit 0 even on budget/invariant failures
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import {
  DEFAULT_BROWSER_BUDGETS,
  DEFAULT_FORBIDDEN_COLD_PATTERNS,
  evaluateBrowserBudgets,
  formatBrowserMarkdown,
} from "./lib/perf-browser-audit.mjs";
import {
  resolveChromeExecutable,
  runBrowserPerfSuite,
} from "./lib/perf-browser-flows.mjs";
import { resolvePerfServer } from "./lib/perf-browser-server.mjs";

const STRING_FLAGS = {
  "--mode": "mode",
  "--suite": "suite",
  "--dist": "distDir",
  "--base-url": "baseUrl",
  "--budgets": "budgetsPath",
  "--json": "jsonPath",
  "--markdown": "markdownPath",
  "--compare": "comparePath",
};

const BOOL_FLAGS = {
  "--strict-timing": "strictTiming",
  "--no-fail": "noFail",
};

const VALID_MODES = new Set(["ci", "full"]);
const VALID_SUITES = new Set(["all", "cold", "vt", "interactive"]);

function parseArgs(argv) {
  const opts = {
    mode: "ci",
    suite: "all",
    distDir: "dist",
    baseUrl: process.env.PERF_BROWSER_BASE_URL || "",
    budgetsPath: "perf-budgets.json",
    budgetsExplicit: false,
    jsonPath: "",
    markdownPath: "",
    comparePath: "",
    strictTiming: false,
    noFail: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg in BOOL_FLAGS) {
      opts[BOOL_FLAGS[arg]] = true;
    } else if (arg in STRING_FLAGS && i + 1 < argv.length) {
      opts[STRING_FLAGS[arg]] = argv[++i];
      if (arg === "--budgets") opts.budgetsExplicit = true;
    } else {
      throw new Error(`Unknown or incomplete CLI flag: ${arg}`);
    }
  }

  if (!VALID_MODES.has(opts.mode)) {
    throw new Error(`Invalid --mode "${opts.mode}"; expected ci or full`);
  }
  if (!VALID_SUITES.has(opts.suite)) {
    throw new Error(
      `Invalid --suite "${opts.suite}"; expected all, cold, vt, or interactive`,
    );
  }
  return opts;
}

function loadBrowserBudgets(budgetsPath, explicit) {
  const resolved = path.resolve(budgetsPath);
  if (!existsSync(resolved)) {
    if (explicit) {
      throw new Error(`Budgets file not found: ${resolved}`);
    }
    return DEFAULT_BROWSER_BUDGETS;
  }
  const parsed = JSON.parse(readFileSync(resolved, "utf8"));
  return parsed.browser ?? parsed;
}

function loadOptionalJson(filePath) {
  if (!filePath) return null;
  const resolved = path.resolve(filePath);
  if (!existsSync(resolved)) {
    throw new Error(`Baseline report not found: ${resolved}`);
  }
  return JSON.parse(readFileSync(resolved, "utf8"));
}

function writeTextFile(filePath, content) {
  if (!filePath) return;
  const resolved = path.resolve(filePath);
  mkdirSync(path.dirname(resolved), { recursive: true });
  writeFileSync(resolved, content, "utf8");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const budgets = loadBrowserBudgets(opts.budgetsPath, opts.budgetsExplicit);
  const baselineReport = loadOptionalJson(opts.comparePath);
  const chromePath = resolveChromeExecutable();
  const server = await resolvePerfServer({
    distDir: opts.distDir,
    baseUrl: opts.baseUrl,
  });

  try {
    const forbiddenColdPatterns =
      budgets?.invariants?.forbiddenColdPatterns ??
      DEFAULT_FORBIDDEN_COLD_PATTERNS;

    const report = await runBrowserPerfSuite({
      origin: server.origin,
      mode: opts.mode,
      suite: opts.suite,
      forbiddenColdPatterns,
      chromePath,
    });

    const evaluation = evaluateBrowserBudgets(report, budgets, {
      strictTiming: opts.strictTiming,
    });
    const markdown = formatBrowserMarkdown(report, evaluation, baselineReport);

    writeTextFile(
      opts.jsonPath,
      `${JSON.stringify({ ...report, evaluation }, null, 2)}\n`,
    );
    writeTextFile(opts.markdownPath, markdown);

    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `\n${markdown}\n`,
        "utf8",
      );
    }

    console.log(markdown);

    if (!evaluation.passed && !opts.noFail) {
      console.error(
        `Browser performance gate failed (${evaluation.invariantFailures.length} invariant, ${evaluation.timingFailures.length} timing).`,
      );
      process.exitCode = 1;
    }
  } finally {
    await server.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
