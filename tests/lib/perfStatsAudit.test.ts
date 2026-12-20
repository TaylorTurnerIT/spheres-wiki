import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  auditStaticDist,
  evaluateStaticBudgets,
  formatStaticMarkdown,
} from "../../scripts/lib/perf-static-audit.mjs";
import {
  checkCeiling,
  formatBytes,
  formatDeltaPct,
  formatMs,
  percentileR7,
  summarizeSeries,
} from "../../scripts/lib/perf-stats-math.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeRel(rootDir: string, relPath: string, content: string): number {
  const full = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
  return Buffer.byteLength(content, "utf8");
}

function gzLength(content: string): number {
  return zlib.gzipSync(Buffer.from(content, "utf8"), { level: 6 }).byteLength;
}

function buildSyntheticDist(): {
  distDir: string;
  files: Record<string, string>;
} {
  const distDir = makeTempDir("perf-static-dist-");
  const files: Record<string, string> = {
    "_astro/dep2.js": "export const leaf = 42;\n",
    "_astro/dep1.js":
      'import { leaf } from "./dep2.js";\nexport const mid = leaf + 1;\n',
    "_astro/entry.js":
      'import { mid } from "./dep1.js";\nexport const loadLazy = () => import("./lazy.js");\nconsole.log(mid);\n',
    "_astro/lazy.js": `export const big = "${"x".repeat(4000)}";\n`,
    "_astro/tokens.css": ":root { --accent: #336699; }\n",
    "_astro/main.css":
      '@import "./tokens.css";\nbody { color: var(--accent); }\n',
    "_astro/print.css": `@media print { body { margin: 0; } /* ${"p".repeat(1500)} */ }\n`,
    "index.html": [
      "<!doctype html><html><head>",
      '<link rel="stylesheet" href="/_astro/main.css">',
      '<link rel="stylesheet" media="print" href="/_astro/print.css">',
      "<style>body{margin:0}</style>",
      '<script type="module" src="/_astro/entry.js"></script>',
      "<script>window.__boot=1;</script>",
      "</head><body>",
      '<svg width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>',
      "<h1>Home</h1></body></html>",
    ].join(""),
    "power/index.html":
      '<!doctype html><html><head><link rel="stylesheet" href="/_astro/tokens.css"></head><body><h1>Power</h1></body></html>',
    "power/alteration/index.html": [
      "<!doctype html><html><head>",
      '<link rel="stylesheet" href="/_astro/main.css">',
      '<link rel="stylesheet" media="print" href="/_astro/print.css">',
      '<script type="module">import "/_astro/entry.js";</script>',
      "</head><body><h1>Alteration</h1></body></html>",
    ].join(""),
    "power/alteration/size-change/index.html":
      "<!doctype html><html><body><h1>Size Change</h1></body></html>",
    "power/classes/shifter/index.html":
      "<!doctype html><html><body><h1>Shifter</h1></body></html>",
    "power/casting-traditions/index.html":
      "<!doctype html><html><body><h1>Casting Traditions</h1></body></html>",
    "feats/index.html":
      "<!doctype html><html><body><h1>Feats</h1></body></html>",
    "tags/basic/index.html":
      "<!doctype html><html><body><h1>Basic</h1></body></html>",
    "store/index.html":
      "<!doctype html><html><body><h1>Store</h1></body></html>",
    "search/index.html": [
      "<!doctype html><html><body>",
      '<script type="application/json">{"items":["a","b","c"]}</script>',
      "<h1>Search</h1></body></html>",
    ].join(""),
    "about/index.html":
      "<!doctype html><html><body><h1>About</h1></body></html>",
    "404.html": "<!doctype html><html><body><h1>404</h1></body></html>",
    "link-index.json": JSON.stringify({ entries: ["size-change", "shifter"] }),
    "feats/search-text.json": JSON.stringify({ feats: ["power-attack"] }),
    "search/quick-manifest.json": JSON.stringify({ version: 1 }),
    "extra/custom.json": JSON.stringify({ ok: true }),
  };

  for (const [relPath, content] of Object.entries(files)) {
    writeRel(distDir, relPath, content);
  }
  return { distDir, files };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("perf-stats-math", () => {
  it("computes R-7 percentiles and series summaries accurately", () => {
    expect(percentileR7([], 50)).toBe(0);
    expect(percentileR7([42], 95)).toBe(42);
    expect(percentileR7([10, 20, 30, 40], 0)).toBe(10);
    expect(percentileR7([10, 20, 30, 40], 25)).toBe(17.5);
    expect(percentileR7([10, 20, 30, 40], 50)).toBe(25);
    expect(percentileR7([10, 20, 30, 40], 75)).toBe(32.5);
    expect(percentileR7([10, 20, 30, 40], 95)).toBeCloseTo(38.5, 6);
    expect(percentileR7([10, 20, 30, 40], 100)).toBe(40);

    expect(summarizeSeries([])).toEqual({
      count: 0,
      min: 0,
      mean: 0,
      p50: 0,
      p90: 0,
      p95: 0,
      p99: 0,
      max: 0,
      total: 0,
    });

    const summary = summarizeSeries([40, 10, 30, 20]);
    expect(summary.count).toBe(4);
    expect(summary.min).toBe(10);
    expect(summary.mean).toBe(25);
    expect(summary.p50).toBe(25);
    expect(summary.p90).toBeCloseTo(37, 6);
    expect(summary.p95).toBeCloseTo(38.5, 6);
    expect(summary.p99).toBeCloseTo(39.7, 6);
    expect(summary.max).toBe(40);
    expect(summary.total).toBe(100);
  });

  it("formats bytes, milliseconds, percentage deltas, and ceiling violations", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KiB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.50 MiB");
    expect(formatBytes(-2048)).toBe("-2.0 KiB");
    expect(formatBytes(Number.NaN)).toBe("n/a");

    expect(formatMs(0)).toBe("0.0 ms");
    expect(formatMs(12.34)).toBe("12.3 ms");
    expect(formatMs(Number.POSITIVE_INFINITY)).toBe("n/a");

    expect(formatDeltaPct(100, 125)).toBe("+25.0%");
    expect(formatDeltaPct(100, 50)).toBe("-50.0%");
    expect(formatDeltaPct(100, 100.01)).toBe("0.0%");
    expect(formatDeltaPct(0, 0)).toBe("0.0%");
    expect(formatDeltaPct(0, 10)).toBe("n/a");

    expect(checkCeiling("html.home.raw.max", 100, 100, formatBytes)).toBeNull();
    expect(checkCeiling("html.home.raw.max", 2048, 1024, formatBytes)).toEqual({
      metric: "html.home.raw.max",
      actual: 2048,
      limit: 1024,
      message: "html.home.raw.max: 2.0 KiB exceeds budget 1.0 KiB",
    });
  });
});

describe("perf-static-audit", () => {
  it("audits HTML classes, cold-load JS/CSS graphs, boilerplate, and JSON deterministically", () => {
    const { distDir, files } = buildSyntheticDist();
    const report = auditStaticDist(distDir);
    const second = auditStaticDist(distDir);

    expect(report.meta.htmlCount).toBe(12);
    expect(report.meta.jsonCount).toBe(4);
    expect(report.html.byClass.all.raw.count).toBe(12);
    expect(report.html.byClass.home.raw.count).toBe(1);
    expect(report.html.byClass.systemHub.raw.count).toBe(1);
    expect(report.html.byClass.sphere.raw.count).toBe(1);
    expect(report.html.byClass.class.raw.count).toBe(1);
    expect(report.html.byClass.entryDetail.raw.count).toBe(1);
    expect(report.html.byClass.browseCatalog.raw.count).toBe(2);
    expect(report.html.byClass.article.raw.count).toBe(1);
    expect(report.html.byClass.store.raw.count).toBe(1);
    expect(report.html.byClass.search.raw.count).toBe(1);
    expect(report.html.byClass.meta.raw.count).toBe(2);

    // Verify portable zlib level-6 gzip matches exact expected size.
    expect(report.html.byClass.home.raw.max).toBe(
      Buffer.byteLength(files["index.html"], "utf8"),
    );
    expect(report.html.byClass.home.gz.max).toBe(gzLength(files["index.html"]));

    // Cold-load JS graph: entry -> dep1 -> dep2 (depth 3, 3 modules), lazy.js excluded.
    const expectedJsRaw =
      Buffer.byteLength(files["_astro/entry.js"], "utf8") +
      Buffer.byteLength(files["_astro/dep1.js"], "utf8") +
      Buffer.byteLength(files["_astro/dep2.js"], "utf8");
    const expectedCssRaw =
      Buffer.byteLength(files["_astro/main.css"], "utf8") +
      Buffer.byteLength(files["_astro/tokens.css"], "utf8");

    const homeCold = report.coldLoad.routes["/"];
    expect(homeCold.jsModules).toBe(3);
    expect(homeCold.jsDepth).toBe(3);
    expect(homeCold.jsRaw).toBe(expectedJsRaw);
    expect(homeCold.cssFiles).toBe(2);
    expect(homeCold.cssRaw).toBe(expectedCssRaw);

    // Inline module script static import on /power/alteration/ resolves the same JS graph.
    const sphereCold = report.coldLoad.routes["/power/alteration/"];
    expect(sphereCold.jsModules).toBe(3);
    expect(sphereCold.jsDepth).toBe(3);
    expect(sphereCold.jsRaw).toBe(expectedJsRaw);
    expect(sphereCold.cssFiles).toBe(2);
    expect(sphereCold.cssRaw).toBe(expectedCssRaw);

    // Inline boilerplate bytes.
    expect(report.boilerplate.execScript.max).toBe(
      Buffer.byteLength(
        '<script type="module">import "/_astro/entry.js";</script>',
        "utf8",
      ),
    );
    expect(report.boilerplate.jsonScript.max).toBe(
      Buffer.byteLength(
        '<script type="application/json">{"items":["a","b","c"]}</script>',
        "utf8",
      ),
    );
    expect(report.boilerplate.inlineSvg.max).toBe(
      Buffer.byteLength(
        '<svg width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>',
        "utf8",
      ),
    );
    expect(report.boilerplate.inlineStyle.max).toBe(
      Buffer.byteLength("<style>body{margin:0}</style>", "utf8"),
    );

    // JSON endpoints.
    expect(report.json.allRaw.count).toBe(4);
    expect(report.json.endpoints["link-index.json"]).toEqual({
      raw: Buffer.byteLength(files["link-index.json"], "utf8"),
      gz: gzLength(files["link-index.json"]),
    });
    expect(report.json.endpoints["feats/search-text.json"]).toBeDefined();
    expect(report.json.endpoints["search/quick-manifest.json"]).toBeDefined();
    expect(report.json.endpoints["extra/custom.json"]).toBeUndefined();

    // Deterministic output across runs (ignoring elapsedMs).
    expect({ ...second, meta: { ...second.meta, elapsedMs: 0 } }).toEqual({
      ...report,
      meta: { ...report.meta, elapsedMs: 0 },
    });
  });

  it("evaluates static budgets for passing and failing ceilings", () => {
    const { distDir } = buildSyntheticDist();
    const report = auditStaticDist(distDir);

    const passingBudgets = {
      static: {
        html: {
          totalRaw: 50_000,
          totalGz: 20_000,
          byClass: {
            all: {
              raw: { p50: 5_000, p95: 5_000, max: 5_000 },
              gz: { p50: 2_000, p95: 2_000, max: 2_000 },
            },
            home: { raw: { max: 5_000 }, gz: { max: 2_000 } },
          },
        },
        coldLoad: {
          default: {
            jsRaw: 2_000,
            jsGz: 1_000,
            jsModules: 5,
            jsDepth: 4,
            cssRaw: 2_000,
            cssGz: 1_000,
            cssFiles: 4,
          },
        },
        boilerplate: {
          execScript: { max: 500 },
          jsonScript: { max: 500 },
          inlineSvg: { max: 500 },
          inlineStyle: { max: 500 },
        },
        json: {
          allRaw: { total: 5_000 },
          allGz: { total: 2_000 },
          endpoints: {
            "link-index.json": { raw: 1_000, gz: 500 },
          },
        },
      },
    };

    const passEval = evaluateStaticBudgets(report, passingBudgets);
    expect(passEval.passed).toBe(true);
    expect(passEval.failures).toEqual([]);
    expect(passEval.checkedCount).toBeGreaterThan(20);

    const failingBudgets = {
      html: {
        totalRaw: 100,
        byClass: {
          home: { raw: { max: 10 }, gz: { max: 10 } },
        },
      },
      coldLoad: {
        routes: {
          "/": { jsRaw: 10, jsModules: 1, jsDepth: 1, cssRaw: 10, cssFiles: 1 },
        },
      },
      boilerplate: {
        inlineSvg: { max: 10 },
      },
      json: {
        endpoints: {
          "link-index.json": { raw: 5 },
        },
      },
    };

    const failEval = evaluateStaticBudgets(report, failingBudgets);
    expect(failEval.passed).toBe(false);
    const failedMetrics = failEval.failures.map((item) => item.metric);
    expect(failedMetrics).toEqual(
      expect.arrayContaining([
        "html.totalRaw",
        "html.home.raw.max",
        "html.home.gz.max",
        "coldLoad[/].jsRaw",
        "coldLoad[/].jsModules",
        "coldLoad[/].jsDepth",
        "coldLoad[/].cssRaw",
        "coldLoad[/].cssFiles",
        "boilerplate.inlineSvg.max",
        "json[link-index.json].raw",
      ]),
    );
  });

  it("formats Markdown tables with and without baseline comparisons", () => {
    const { distDir } = buildSyntheticDist();
    const baseline = auditStaticDist(distDir);

    // Enlarge home HTML and link-index.json to produce clear positive deltas.
    writeRel(
      distDir,
      "index.html",
      `${fs.readFileSync(path.join(distDir, "index.html"), "utf8")}<!-- ${"a".repeat(600)} -->`,
    );
    writeRel(
      distDir,
      "link-index.json",
      JSON.stringify({ entries: ["size-change", "shifter", "extra-entry"] }),
    );
    const current = auditStaticDist(distDir);
    const evaluation = evaluateStaticBudgets(current, {
      html: { byClass: { home: { raw: { max: 10 } } } },
    });

    const plainMd = formatStaticMarkdown(current, evaluation);
    expect(plainMd).toContain("## Static Payload Distribution & Budget Report");
    expect(plainMd).toContain("### Budget Violations");
    expect(plainMd).toContain("html.home.raw.max");
    expect(plainMd).toContain("### HTML Payload Distribution by Route Class");
    expect(plainMd).toContain("### Cold-Load JS & Blocking CSS Graphs");
    expect(plainMd).toContain("### Inline HTML Boilerplate");
    expect(plainMd).toContain("### Key JSON Endpoints");
    expect(plainMd).not.toContain("(base -> cur)");

    const comparedMd = formatStaticMarkdown(current, evaluation, {
      report: baseline,
    });
    expect(comparedMd).toContain("Raw p50 (base -> cur)");
    expect(comparedMd).toContain("JS Gz (base -> cur)");
    expect(comparedMd).toContain("->");
    expect(comparedMd).toContain("%)");
  });

  it("supports CLI flags for json, markdown, compare, no-fail, and GITHUB_STEP_SUMMARY", () => {
    const { distDir } = buildSyntheticDist();
    const outDir = makeTempDir("perf-static-cli-");
    const baselineJson = path.join(outDir, "baseline.json");
    const currentJson = path.join(outDir, "current.json");
    const mdPath = path.join(outDir, "report.md");
    const summaryPath = path.join(outDir, "summary.md");
    const budgetsPath = path.join(outDir, "budgets.json");

    fs.writeFileSync(
      budgetsPath,
      JSON.stringify({
        static: { html: { byClass: { home: { raw: { max: 10 } } } } },
      }),
    );

    const scriptPath = path.resolve("scripts/check-perf-stats.mjs");
    execFileSync(
      process.execPath,
      [scriptPath, "--dist", distDir, "--json", baselineJson, "--no-fail"],
      { encoding: "utf8" },
    );
    expect(fs.existsSync(baselineJson)).toBe(true);

    execFileSync(
      process.execPath,
      [
        scriptPath,
        "--dist",
        distDir,
        "--budgets",
        budgetsPath,
        "--compare",
        baselineJson,
        "--json",
        currentJson,
        "--markdown",
        mdPath,
        "--no-fail",
      ],
      {
        encoding: "utf8",
        env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath },
      },
    );

    const saved = JSON.parse(fs.readFileSync(currentJson, "utf8"));
    expect(saved.evaluation.passed).toBe(false);
    expect(fs.readFileSync(mdPath, "utf8")).toContain("Raw p50 (base -> cur)");
    expect(fs.readFileSync(summaryPath, "utf8")).toContain(
      "## Static Payload Distribution & Budget Report",
    );
  });
});
