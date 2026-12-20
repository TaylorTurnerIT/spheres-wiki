import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_BROWSER_BUDGETS,
  evaluateBrowserBudgets,
  formatBrowserMarkdown,
  summarizeSeries,
} from "../../scripts/lib/perf-browser-audit.mjs";
import {
  resolvePerfServer,
  startPerfStaticServer,
} from "../../scripts/lib/perf-browser-server.mjs";

function makeSeries(value: number) {
  return {
    count: 3,
    min: value,
    mean: value,
    p50: value,
    p90: value,
    p95: value,
    p99: value,
    max: value,
    total: value * 3,
  };
}

function makeCleanReport() {
  return {
    meta: {
      timestamp: "2026-12-20T12:00:00.000Z",
      mode: "ci",
      suite: "all",
      origin: "http://127.0.0.1:49999",
    },
    cold: {
      profiles: {
        desktop_unthrottled: {
          label: "Desktop 1440x900 (Unthrottled)",
          iterations: 3,
          routes: ["/"],
          perRoute: {
            "/": {
              summary: {
                ttfb: makeSeries(2),
                fcp: makeSeries(70),
                lcp: makeSeries(85),
                dcl: makeSeries(50),
                load: makeSeries(95),
                cls: makeSeries(0),
                longTasks: makeSeries(0),
                tbtMs: makeSeries(0),
                domNodes: makeSeries(1500),
                wireKb: makeSeries(560),
                httpRequests: makeSeries(110),
                failedRequests: makeSeries(0),
                duplicateFetchCount: makeSeries(0),
                incompleteEagerImages: makeSeries(0),
                lazyLeakCount: makeSeries(0),
                consoleErrors: makeSeries(0),
                pageErrors: makeSeries(0),
              },
              invariants: {
                consoleErrors: 0,
                pageErrors: 0,
                failedRequests: 0,
                duplicateFetches: [],
                maxDuplicateFetchCount: 0,
                maxIncompleteEagerImages: 0,
                incompleteEagerSrcs: [],
                lazyLeaks: [],
              },
            },
          },
        },
      },
    },
    vt: {
      profiles: {
        desktop_warm: {
          label: "Desktop 1440x900 (Warm Cache, Unthrottled)",
          iterations: 4,
          hops: ["/ -> /power/"],
          perHop: {
            "/ -> /power/": {
              summary: {
                totalMs: makeSeries(35),
                prepToSwapMs: makeSeries(24),
                swapMs: makeSeries(3),
                hydrationMs: makeSeries(8),
                tbtMs: makeSeries(0),
                longTasks: makeSeries(0),
                incompleteEagerImages: makeSeries(0),
                wireKb: makeSeries(20),
              },
              invariants: {
                consoleErrors: 0,
                pageErrors: 0,
                maxIncompleteEagerImages: 0,
                incompleteEagerSrcs: [],
              },
            },
          },
        },
      },
    },
    interactive: {
      profiles: {
        desktop: {
          label: "Desktop 1440x900 (Unthrottled)",
          iterations: 3,
          flows: {
            quicksearch: {
              label: "QuickSearch open + query (shifter)",
              summary: {
                totalMs: makeSeries(115),
                postInputMs: makeSeries(14),
                tbtMs: makeSeries(0),
                wireKb: makeSeries(49),
              },
              invariants: {
                consoleErrors: 0,
                pageErrors: 0,
                lazyFetchVerified: true,
              },
            },
            alteration_scroll_stress: {
              label: "/power/alteration/ 25-step scroll stress",
              summary: {
                maxFrameGapMs: makeSeries(16.8),
                longTasks: makeSeries(0),
                tbtMs: makeSeries(0),
                recalcCount: makeSeries(60),
                layoutCount: makeSeries(38),
                sessionStorageWrites: makeSeries(7),
              },
              invariants: {
                consoleErrors: 0,
                pageErrors: 0,
              },
            },
          },
        },
      },
    },
  };
}

function httpRequest(
  origin: string,
  reqPath: string,
  headers: Record<string, string> = {},
): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}> {
  return new Promise((resolve, reject) => {
    const req = http.get(`${origin}${reqPath}`, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      res.on("end", () => {
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on("error", reject);
  });
}

describe("summarizeSeries (R-7 linear interpolation)", () => {
  it("computes exact count, min, mean, p50, p90, p95, p99, max, total", () => {
    const stats = summarizeSeries([50, 10, 40, 20, 30]);
    expect(stats).toEqual({
      count: 5,
      min: 10,
      mean: 30,
      p50: 30,
      p90: 46,
      p95: 48,
      p99: 49.6,
      max: 50,
      total: 150,
    });
  });

  it("returns zeros for empty or non-finite input", () => {
    expect(summarizeSeries([null, undefined, Number.NaN])).toEqual({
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
  });
});

describe("evaluateBrowserBudgets", () => {
  it("passes when all deterministic invariants and timing budgets are satisfied", () => {
    const report = makeCleanReport();
    const evaluation = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS);
    expect(evaluation.passed).toBe(true);
    expect(evaluation.timingProfile).toBe("ci");
    expect(evaluation.invariantFailures).toHaveLength(0);
    expect(evaluation.timingFailures).toHaveLength(0);
    expect(evaluation.checkedCount).toBeGreaterThan(10);
  });

  it("flags every hard deterministic invariant violation independently of timing budgets", () => {
    const report = makeCleanReport();
    const home = report.cold.profiles.desktop_unthrottled.perRoute["/"];
    home.invariants.consoleErrors = 1;
    home.invariants.pageErrors = 2;
    home.invariants.maxDuplicateFetchCount = 1;
    home.invariants.duplicateFetches = [
      { url: "/_astro/hero-mask.webp", count: 2 },
    ];
    home.invariants.maxIncompleteEagerImages = 1;
    home.invariants.lazyLeaks = ["/_astro/themeModalClient.abc.js"];
    home.summary.domNodes = makeSeries(2500);
    home.summary.wireKb = makeSeries(740);
    home.summary.httpRequests = makeSeries(140);
    home.summary.cls = makeSeries(0.12);

    const qs = report.interactive.profiles.desktop.flows.quicksearch;
    qs.invariants.lazyFetchVerified = false;

    const scroll =
      report.interactive.profiles.desktop.flows.alteration_scroll_stress;
    scroll.summary.sessionStorageWrites = makeSeries(25);
    scroll.summary.longTasks = makeSeries(2);

    const evaluation = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS);
    expect(evaluation.passed).toBe(false);
    expect(evaluation.timingFailures).toHaveLength(0);

    const failedMetrics = evaluation.invariantFailures.map((f) => f.metric);
    expect(failedMetrics).toEqual(
      expect.arrayContaining([
        "cold[desktop_unthrottled] / consoleErrors",
        "cold[desktop_unthrottled] / pageErrors",
        "cold[desktop_unthrottled] / duplicateFetches",
        "cold[desktop_unthrottled] / incompleteEagerImages",
        "cold[desktop_unthrottled] / lazyLeaks",
        "cold[desktop_unthrottled] / domNodes",
        "cold[desktop_unthrottled] / wireKb",
        "cold[desktop_unthrottled] / httpRequests",
        "cold[desktop_unthrottled] / cls",
        "interactive[desktop] quicksearch lazyFetchVerified",
        "interactive[desktop] alteration_scroll_stress sessionStorageWrites",
        "interactive[desktop] alteration_scroll_stress longTasks",
      ]),
    );
  });

  it("distinguishes CI runner timing budgets from tighter strict timing budgets", () => {
    const report = makeCleanReport();
    // 250ms LCP on desktop_unthrottled passes CI (450ms) but fails strict (150ms).
    report.cold.profiles.desktop_unthrottled.perRoute["/"].summary.lcp =
      makeSeries(250);
    // 220ms QuickSearch (80ms postInput) passes CI (300/400/120ms) but fails strict (165/200/50ms).
    report.interactive.profiles.desktop.flows.quicksearch.summary.totalMs =
      makeSeries(220);
    report.interactive.profiles.desktop.flows.quicksearch.summary.postInputMs =
      makeSeries(80);

    const ciEval = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS, {
      strictTiming: false,
    });
    expect(ciEval.passed).toBe(true);
    expect(ciEval.timingProfile).toBe("ci");

    const strictEval = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS, {
      strictTiming: true,
    });
    expect(strictEval.passed).toBe(false);
    expect(strictEval.timingProfile).toBe("strict");
    expect(strictEval.invariantFailures).toHaveLength(0);
    expect(strictEval.timingFailures.map((f) => f.metric)).toEqual(
      expect.arrayContaining([
        "cold[desktop_unthrottled] / lcp.p95",
        "interactive[desktop] quicksearch totalMs.p50",
        "interactive[desktop] quicksearch totalMs.p95",
        "interactive[desktop] quicksearch postInputMs.p95",
      ]),
    );
  });

  it("enforces per-hop View Transition ceilings tighter than the global VT default", () => {
    const report = makeCleanReport();
    // 95ms on fast hop "/ -> /power/" is below global strict default (155ms)
    // but exceeds the per-hop strict ceiling (65ms p50 / 85ms p95).
    report.vt.profiles.desktop_warm.perHop["/ -> /power/"].summary.totalMs =
      makeSeries(95);
    report.vt.profiles.desktop_warm.perHop["/ -> /power/"].summary.tbtMs =
      makeSeries(15);
    // Add the heavier /power/alteration/ -> /feats/ hop and exceed its per-hop TBT ceiling (55ms).
    report.vt.profiles.desktop_warm.hops.push("/power/alteration/ -> /feats/");
    report.vt.profiles.desktop_warm.perHop["/power/alteration/ -> /feats/"] = {
      summary: {
        totalMs: makeSeries(150),
        prepToSwapMs: makeSeries(20),
        swapMs: makeSeries(25),
        hydrationMs: makeSeries(105),
        tbtMs: makeSeries(58),
        longTasks: makeSeries(1),
        incompleteEagerImages: makeSeries(0),
        wireKb: makeSeries(48),
      },
      invariants: {
        consoleErrors: 0,
        pageErrors: 0,
        maxIncompleteEagerImages: 0,
        incompleteEagerSrcs: [],
      },
    };

    const ciEval = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS, {
      strictTiming: false,
    });
    expect(ciEval.passed).toBe(true);

    const strictEval = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS, {
      strictTiming: true,
    });
    expect(strictEval.passed).toBe(false);
    expect(strictEval.timingFailures.map((f) => f.metric)).toEqual(
      expect.arrayContaining([
        "vt[desktop_warm] / -> /power/ totalMs.p50",
        "vt[desktop_warm] / -> /power/ totalMs.p95",
        "vt[desktop_warm] / -> /power/ tbtMs.p95",
        "vt[desktop_warm] /power/alteration/ -> /feats/ totalMs.p50",
        "vt[desktop_warm] /power/alteration/ -> /feats/ totalMs.p95",
        "vt[desktop_warm] /power/alteration/ -> /feats/ tbtMs.p95",
      ]),
    );
  });

  it("enforces per-route cold LCP ceilings for /store/ and tightened global/per-route CLS limits", () => {
    const report = makeCleanReport();
    // 0.0062 CLS fails the tightened 0.005 global invariant.
    report.cold.profiles.desktop_unthrottled.perRoute["/"].summary.cls =
      makeSeries(0.0062);

    // Add mobile_throttled and desktop_throttled /store/ cold entries that pass global
    // defaults (2100ms / 2400ms strict) but exceed /store/ per-route LCP limits (1300ms / 1800ms).
    const makeStoreEntry = (lcpMs: number, clsVal: number) => ({
      summary: {
        ttfb: makeSeries(150),
        fcp: makeSeries(950),
        lcp: makeSeries(lcpMs),
        dcl: makeSeries(1100),
        load: makeSeries(2500),
        cls: makeSeries(clsVal),
        longTasks: makeSeries(0),
        tbtMs: makeSeries(0),
        domNodes: makeSeries(2124),
        wireKb: makeSeries(436),
        httpRequests: makeSeries(40),
        failedRequests: makeSeries(0),
        duplicateFetchCount: makeSeries(0),
        incompleteEagerImages: makeSeries(0),
        lazyLeakCount: makeSeries(0),
        consoleErrors: makeSeries(0),
        pageErrors: makeSeries(0),
      },
      invariants: {
        consoleErrors: 0,
        pageErrors: 0,
        failedRequests: 0,
        duplicateFetches: [],
        maxDuplicateFetchCount: 0,
        maxIncompleteEagerImages: 0,
        incompleteEagerSrcs: [],
        lazyLeaks: [],
      },
    });

    (report.cold.profiles as Record<string, unknown>).mobile_throttled = {
      label: "Mobile 390x844 (Fast-4G + 4x CPU)",
      iterations: 3,
      routes: ["/store/"],
      perRoute: { "/store/": makeStoreEntry(1572, 0) },
    };
    (report.cold.profiles as Record<string, unknown>).desktop_throttled = {
      label: "Desktop 1440x900 (Fast-4G + 4x CPU)",
      iterations: 3,
      routes: ["/store/"],
      perRoute: { "/store/": makeStoreEntry(1875, 0) },
    };

    const strictEval = evaluateBrowserBudgets(report, DEFAULT_BROWSER_BUDGETS, {
      strictTiming: true,
    });
    expect(strictEval.invariantFailures.map((f) => f.metric)).toEqual([
      "cold[desktop_unthrottled] / cls",
    ]);
    expect(strictEval.timingFailures.map((f) => f.metric)).toEqual(
      expect.arrayContaining([
        "cold[mobile_throttled] /store/ lcp.p95",
        "cold[desktop_throttled] /store/ lcp.p95",
      ]),
    );

    // Optional per-route maxCls override in coldRouteLimits takes precedence over global maxCls.
    const customBudgets = structuredClone(DEFAULT_BROWSER_BUDGETS);
    (
      customBudgets.invariants.coldRouteLimits["/"] as Record<string, number>
    ).maxCls = 0.01;
    const overrideEval = evaluateBrowserBudgets(report, customBudgets, {
      strictTiming: false,
    });
    expect(overrideEval.invariantFailures).toHaveLength(0);
    expect(overrideEval.timingFailures).toHaveLength(0);
  });

  it("keeps perf-budgets.json synchronized with tightened Wave 1/2 browser gates", () => {
    const parsed = JSON.parse(
      fs.readFileSync(path.resolve("perf-budgets.json"), "utf8"),
    );
    const { browser } = parsed;
    expect(browser.invariants.maxCls).toBeLessThanOrEqual(0.005);
    expect(browser.invariants.coldRouteLimits["/power/destruction/"]).toEqual(
      expect.objectContaining({
        maxDomNodes: expect.any(Number),
        maxWireKb: expect.any(Number),
        maxHttpRequests: expect.any(Number),
      }),
    );
    expect(
      browser.strictTimingBudgets.cold.mobile_throttled.routes["/store/"]
        .lcpP95Ms,
    ).toBeLessThan(1572);
    expect(
      browser.strictTimingBudgets.cold.desktop_throttled.routes["/store/"]
        .lcpP95Ms,
    ).toBeLessThan(1875);
    expect(
      browser.strictTimingBudgets.vt.desktop_warm.hops["/ -> /power/"]
        .totalP95Ms,
    ).toBeLessThanOrEqual(100);
    expect(
      browser.strictTimingBudgets.vt.desktop_warm.hops[
        "/power/alteration/ -> /feats/"
      ].tbtP95Ms,
    ).toBeLessThanOrEqual(60);
    expect(
      browser.strictTimingBudgets.interactive.desktop.quicksearch.totalP95Ms,
    ).toBeLessThan(250);
    expect(
      browser.strictTimingBudgets.interactive.desktop.feats_filter_tail
        .totalP95Ms,
    ).toBeLessThan(450);
  });
});

describe("formatBrowserMarkdown", () => {
  it("renders summary tables, failure lists, and baseline delta comparisons", () => {
    const baseline = makeCleanReport();
    const candidate = makeCleanReport();
    candidate.cold.profiles.desktop_unthrottled.perRoute["/"].summary.lcp =
      makeSeries(102);
    candidate.cold.profiles.desktop_unthrottled.perRoute[
      "/"
    ].invariants.maxDuplicateFetchCount = 1;
    candidate.vt.profiles.desktop_warm.perHop["/ -> /power/"].summary.totalMs =
      makeSeries(28);
    candidate.interactive.profiles.desktop.flows.quicksearch.summary.totalMs =
      makeSeries(126.5);

    const evaluation = evaluateBrowserBudgets(
      candidate,
      DEFAULT_BROWSER_BUDGETS,
    );
    const md = formatBrowserMarkdown(candidate, evaluation, baseline);

    expect(md).toContain("## Browser Performance Gate — FAIL");
    expect(md).toContain("Δ LCP p95");
    expect(md).toContain("+17.0ms (+20.0%)");
    expect(md).toContain("Δ Total p95");
    expect(md).toContain("-7.0ms (-20.0%)");
    expect(md).toContain("Δ p95");
    expect(md).toContain("+11.5ms (+10.0%)");
    expect(md).toContain("### Hard Invariant Failures (1)");
    expect(md).toContain("duplicateFetches");
  });
});

describe("perf-browser-server", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function createFixtureDist() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "perf-browser-srv-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "_astro"), { recursive: true });
    fs.mkdirSync(path.join(dir, "feats"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "index.html"),
      "<!doctype html><html><body>Hello Spheres Wiki</body></html>",
    );
    fs.writeFileSync(
      path.join(dir, "feats", "data.json"),
      JSON.stringify({ rows: ["vital-strike"] }),
    );
    fs.writeFileSync(
      path.join(dir, "_astro", "app.123456.js"),
      "export const ready = true;\n".repeat(20),
    );
    fs.writeFileSync(
      path.join(dir, "_astro", "hero.webp"),
      Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00]),
    );
    return dir;
  }

  it("serves gzipped HTML/JSON with no-cache and /_astro/* assets as immutable on an ephemeral port", async () => {
    const distDir = createFixtureDist();
    const srv = await startPerfStaticServer({ distDir });

    try {
      expect(srv.port).toBeGreaterThan(0);
      expect(srv.port).not.toBe(4321);

      const htmlRes = await httpRequest(srv.origin, "/", {
        "Accept-Encoding": "gzip",
      });
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.headers["content-encoding"]).toBe("gzip");
      expect(htmlRes.headers["cache-control"]).toBe("no-cache");
      expect(htmlRes.headers.vary).toBe("Accept-Encoding");
      expect(zlib.gunzipSync(htmlRes.body).toString("utf8")).toContain(
        "Hello Spheres Wiki",
      );

      const jsonRes = await httpRequest(srv.origin, "/feats/data.json", {
        "Accept-Encoding": "gzip",
      });
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.headers["content-encoding"]).toBe("gzip");
      expect(jsonRes.headers["cache-control"]).toBe("no-cache");
      expect(
        JSON.parse(zlib.gunzipSync(jsonRes.body).toString("utf8")),
      ).toEqual({ rows: ["vital-strike"] });

      const jsRes = await httpRequest(srv.origin, "/_astro/app.123456.js", {
        "Accept-Encoding": "gzip",
      });
      expect(jsRes.status).toBe(200);
      expect(jsRes.headers["content-encoding"]).toBe("gzip");
      expect(jsRes.headers["cache-control"]).toBe(
        "public, max-age=31536000, immutable",
      );

      const imgRes = await httpRequest(srv.origin, "/_astro/hero.webp", {
        "Accept-Encoding": "gzip",
      });
      expect(imgRes.status).toBe(200);
      expect(imgRes.headers["content-encoding"]).toBeUndefined();
      expect(imgRes.headers["cache-control"]).toBe(
        "public, max-age=31536000, immutable",
      );

      const missingRes = await httpRequest(srv.origin, "/does-not-exist");
      expect(missingRes.status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it("reuses an explicit baseUrl in resolvePerfServer without starting a local server", async () => {
    const reused = await resolvePerfServer({
      distDir: "does-not-need-to-exist",
      baseUrl: "http://127.0.0.1:4321/",
    });
    expect(reused.origin).toBe("http://127.0.0.1:4321");
    expect(reused.port).toBe(4321);
    expect(reused.managed).toBe(false);
    await expect(reused.close()).resolves.toBeUndefined();
  });
});
