/**
 * Browser performance telemetry evaluation and Markdown reporting.
 *
 * Separates hard deterministic invariants (zero console/page errors, zero
 * duplicate cold-load fetches, zero lazy-load leaks, zero incomplete eager
 * images at load, DOM/wire/request/CLS ceilings, scroll stress writes & long
 * tasks) from statistical latency budgets (`ciTimingBudgets` vs tighter local
 * `strictTimingBudgets`).
 */

import {
  checkCeiling,
  formatBytes,
  formatDeltaPct,
  formatMs,
  summarizeSeries,
} from "./perf-stats-math.mjs";

export { summarizeSeries };

export const DEFAULT_FORBIDDEN_COLD_PATTERNS = [
  "themeModalClient",
  "quickSearch",
  "quick-manifest.json",
  "tomSelectInit",
  "archetype-features.json",
  "builder-bodies.json",
  "feats/data.json",
  "magic-items/data.json",
];

export const DEFAULT_BROWSER_BUDGETS = {
  invariants: {
    maxConsoleErrors: 0,
    maxPageErrors: 0,
    maxFailedRequests: 0,
    maxDuplicateColdFetches: 0,
    maxIncompleteEagerImagesAtLoad: 0,
    maxLazyLeaks: 0,
    forbiddenColdPatterns: DEFAULT_FORBIDDEN_COLD_PATTERNS,
    requireInteractiveLazyFetches: true,
    maxCls: 0.005,
    coldRouteLimits: {
      "/": { maxDomNodes: 2000, maxWireKb: 680, maxHttpRequests: 120 },
      "/power/": { maxDomNodes: 1800, maxWireKb: 580, maxHttpRequests: 80 },
      "/might/": { maxDomNodes: 1400, maxWireKb: 620, maxHttpRequests: 80 },
      "/power/alteration/": {
        maxDomNodes: 6200,
        maxWireKb: 360,
        maxHttpRequests: 60,
      },
      "/power/destruction/": {
        maxDomNodes: 8400,
        maxWireKb: 340,
        maxHttpRequests: 52,
      },
      "/power/classes/shifter/": {
        maxDomNodes: 3200,
        maxWireKb: 300,
        maxHttpRequests: 55,
      },
      "/power/casting-traditions/": {
        maxDomNodes: 1200,
        maxWireKb: 300,
        maxHttpRequests: 60,
      },
      "/feats/": { maxDomNodes: 5000, maxWireKb: 300, maxHttpRequests: 50 },
      "/magic-items/": {
        maxDomNodes: 6000,
        maxWireKb: 300,
        maxHttpRequests: 50,
      },
      "/store/": { maxDomNodes: 2600, maxWireKb: 540, maxHttpRequests: 75 },
      "/search/": { maxDomNodes: 2400, maxWireKb: 480, maxHttpRequests: 55 },
      "/power/alteration/size-change/": {
        maxDomNodes: 600,
        maxWireKb: 250,
        maxHttpRequests: 45,
      },
    },
    coldDefaultLimits: {
      maxDomNodes: 6500,
      maxWireKb: 750,
      maxHttpRequests: 130,
    },
    scrollStress: {
      maxSessionStorageWrites: 12,
      maxLongTasks: 0,
    },
  },
  ciTimingBudgets: {
    cold: {
      desktop_unthrottled: {
        default: {
          lcpP95Ms: 450,
          fcpP95Ms: 400,
          loadP95Ms: 600,
          tbtP95Ms: 100,
        },
      },
      desktop_throttled: {
        default: { lcpP95Ms: 3400, fcpP95Ms: 2600, tbtP95Ms: 150 },
        routes: {
          "/store/": { lcpP95Ms: 2400 },
        },
      },
      mobile_throttled: {
        default: { lcpP95Ms: 3200, fcpP95Ms: 2500, tbtP95Ms: 150 },
        routes: {
          "/store/": { lcpP95Ms: 1850 },
        },
      },
    },
    vt: {
      desktop_warm: {
        default: { totalP50Ms: 195, totalP95Ms: 260, tbtP95Ms: 100 },
        hops: {
          "/ -> /power/": { totalP50Ms: 120, totalP95Ms: 165, tbtP95Ms: 40 },
          "/power/ -> /power/alteration/": {
            totalP50Ms: 130,
            totalP95Ms: 185,
            tbtP95Ms: 50,
          },
          "/power/alteration/ -> /feats/": {
            totalP50Ms: 190,
            totalP95Ms: 240,
            tbtP95Ms: 95,
          },
          "/feats/ -> /power/classes/shifter/": {
            totalP50Ms: 120,
            totalP95Ms: 160,
            tbtP95Ms: 40,
          },
        },
      },
      mobile_warm_4x: {
        default: { totalP50Ms: 285, totalP95Ms: 390, tbtP95Ms: 130 },
        hops: {
          "/ -> /power/": { totalP50Ms: 230, totalP95Ms: 280, tbtP95Ms: 65 },
          "/power/ -> /power/alteration/": {
            totalP50Ms: 280,
            totalP95Ms: 390,
            tbtP95Ms: 100,
          },
          "/power/alteration/ -> /feats/": {
            totalP50Ms: 255,
            totalP95Ms: 360,
            tbtP95Ms: 120,
          },
          "/feats/ -> /power/classes/shifter/": {
            totalP50Ms: 230,
            totalP95Ms: 280,
            tbtP95Ms: 65,
          },
        },
      },
    },
    interactive: {
      desktop: {
        quicksearch: {
          totalP50Ms: 300,
          totalP95Ms: 400,
          postInputP95Ms: 120,
          tbtP95Ms: 40,
        },
        theme_switcher: { totalP50Ms: 220, totalP95Ms: 320, tbtP95Ms: 50 },
        feats_filter_tail: { totalP50Ms: 550, totalP95Ms: 680, tbtP95Ms: 65 },
        shifter_archetype_swap: {
          totalP50Ms: 250,
          totalP95Ms: 380,
          tbtP95Ms: 50,
        },
        alteration_scroll_stress: { maxFrameGapP95Ms: 45, tbtP95Ms: 50 },
      },
      mobile_4x: {
        quicksearch: {
          totalP50Ms: 420,
          totalP95Ms: 540,
          postInputP95Ms: 210,
          tbtP95Ms: 60,
        },
        theme_switcher: { totalP50Ms: 320, totalP95Ms: 450, tbtP95Ms: 80 },
        feats_filter_tail: {
          totalP50Ms: 680,
          totalP95Ms: 850,
          tbtP95Ms: 90,
        },
        shifter_archetype_swap: {
          totalP50Ms: 420,
          totalP95Ms: 580,
          tbtP95Ms: 80,
        },
        alteration_scroll_stress: { maxFrameGapP95Ms: 60, tbtP95Ms: 80 },
      },
    },
  },
  strictTimingBudgets: {
    cold: {
      desktop_unthrottled: {
        default: { lcpP95Ms: 150, fcpP95Ms: 150, loadP95Ms: 140, tbtP95Ms: 20 },
      },
      desktop_throttled: {
        default: { lcpP95Ms: 2400, fcpP95Ms: 1850, tbtP95Ms: 40 },
        routes: {
          "/store/": { lcpP95Ms: 1800 },
        },
      },
      mobile_throttled: {
        default: { lcpP95Ms: 2100, fcpP95Ms: 1750, tbtP95Ms: 40 },
        routes: {
          "/store/": { lcpP95Ms: 1300 },
        },
      },
    },
    vt: {
      desktop_warm: {
        default: { totalP50Ms: 125, totalP95Ms: 155, tbtP95Ms: 60 },
        hops: {
          "/ -> /power/": { totalP50Ms: 65, totalP95Ms: 85, tbtP95Ms: 10 },
          "/power/ -> /power/alteration/": {
            totalP50Ms: 70,
            totalP95Ms: 95,
            tbtP95Ms: 15,
          },
          "/power/alteration/ -> /feats/": {
            totalP50Ms: 125,
            totalP95Ms: 145,
            tbtP95Ms: 55,
          },
          "/feats/ -> /power/classes/shifter/": {
            totalP50Ms: 65,
            totalP95Ms: 85,
            tbtP95Ms: 10,
          },
        },
      },
      mobile_warm_4x: {
        default: { totalP50Ms: 160, totalP95Ms: 215, tbtP95Ms: 80 },
        hops: {
          "/ -> /power/": { totalP50Ms: 95, totalP95Ms: 125, tbtP95Ms: 20 },
          "/power/ -> /power/alteration/": {
            totalP50Ms: 125,
            totalP95Ms: 215,
            tbtP95Ms: 30,
          },
          "/power/alteration/ -> /feats/": {
            totalP50Ms: 160,
            totalP95Ms: 190,
            tbtP95Ms: 85,
          },
          "/feats/ -> /power/classes/shifter/": {
            totalP50Ms: 105,
            totalP95Ms: 135,
            tbtP95Ms: 25,
          },
        },
      },
    },
    interactive: {
      desktop: {
        quicksearch: {
          totalP50Ms: 165,
          totalP95Ms: 200,
          postInputP95Ms: 50,
          tbtP95Ms: 15,
        },
        theme_switcher: { totalP50Ms: 110, totalP95Ms: 140, tbtP95Ms: 15 },
        feats_filter_tail: { totalP50Ms: 365, totalP95Ms: 400, tbtP95Ms: 20 },
        shifter_archetype_swap: {
          totalP50Ms: 120,
          totalP95Ms: 150,
          tbtP95Ms: 15,
        },
        alteration_scroll_stress: { maxFrameGapP95Ms: 25, tbtP95Ms: 10 },
      },
      mobile_4x: {
        quicksearch: {
          totalP50Ms: 265,
          totalP95Ms: 300,
          postInputP95Ms: 75,
          tbtP95Ms: 20,
        },
        theme_switcher: { totalP50Ms: 180, totalP95Ms: 225, tbtP95Ms: 20 },
        feats_filter_tail: { totalP50Ms: 420, totalP95Ms: 470, tbtP95Ms: 25 },
        shifter_archetype_swap: {
          totalP50Ms: 230,
          totalP95Ms: 290,
          tbtP95Ms: 25,
        },
        alteration_scroll_stress: { maxFrameGapP95Ms: 28, tbtP95Ms: 20 },
      },
    },
  },
};

// --- Formatting helpers ---

function fmtNum(value, digits = 1) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

function fmtDeltaMs(before, after) {
  if (
    typeof before !== "number" ||
    typeof after !== "number" ||
    !Number.isFinite(before) ||
    !Number.isFinite(after)
  ) {
    return "—";
  }
  const diff = after - before;
  const sign = diff > 0 ? "+" : "";
  if (Math.abs(before) < 0.001) return `${sign}${diff.toFixed(1)}ms`;
  return `${sign}${diff.toFixed(1)}ms (${formatDeltaPct(before, after)})`;
}

// --- Ceiling evaluation helpers ---

function recordCeiling(state, category, metric, actual, limit, format) {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return;
  if (typeof actual !== "number" || !Number.isFinite(actual)) return;
  state.checkedCount += 1;
  const violation = checkCeiling(metric, actual, limit, format);
  if (violation) {
    const bucket =
      category === "invariant" ? state.invariantFailures : state.timingFailures;
    bucket.push({ category, ...violation });
  }
}

function checkErrorInvariants(state, label, inv, limits) {
  recordCeiling(
    state,
    "invariant",
    `${label} consoleErrors`,
    inv.consoleErrors ?? 0,
    limits.maxConsoleErrors,
    String,
  );
  recordCeiling(
    state,
    "invariant",
    `${label} pageErrors`,
    inv.pageErrors ?? 0,
    limits.maxPageErrors,
    String,
  );
}

function resolveColdRouteLimits(route, invariants) {
  const defaults = invariants.coldDefaultLimits ?? {};
  const specific = invariants.coldRouteLimits?.[route] ?? {};
  return {
    maxDomNodes: specific.maxDomNodes ?? defaults.maxDomNodes,
    maxWireKb: specific.maxWireKb ?? defaults.maxWireKb,
    maxHttpRequests: specific.maxHttpRequests ?? defaults.maxHttpRequests,
    maxCls: specific.maxCls ?? invariants.maxCls,
  };
}

function checkColdRouteInvariants(state, profileId, route, entry, invariants) {
  const label = `cold[${profileId}] ${route}`;
  const inv = entry.invariants ?? {};
  const summary = entry.summary ?? {};
  const routeLimits = resolveColdRouteLimits(route, invariants);
  checkErrorInvariants(state, label, inv, invariants);

  const checks = [
    [
      "failedRequests",
      inv.failedRequests ?? statVal(summary, "failedRequests", "max") ?? 0,
      invariants.maxFailedRequests,
      String,
    ],
    [
      "duplicateFetches",
      inv.maxDuplicateFetchCount ??
        statVal(summary, "duplicateFetchCount", "max") ??
        0,
      invariants.maxDuplicateColdFetches,
      String,
    ],
    [
      "incompleteEagerImages",
      inv.maxIncompleteEagerImages ??
        statVal(summary, "incompleteEagerImages", "max") ??
        0,
      invariants.maxIncompleteEagerImagesAtLoad,
      String,
    ],
    [
      "lazyLeaks",
      inv.lazyLeaks
        ? inv.lazyLeaks.length
        : (statVal(summary, "lazyLeakCount", "max") ?? 0),
      invariants.maxLazyLeaks,
      String,
    ],
    [
      "domNodes",
      statVal(summary, "domNodes", "max"),
      routeLimits.maxDomNodes,
      String,
    ],
    [
      "wireKb",
      statVal(summary, "wireKb", "max"),
      routeLimits.maxWireKb,
      (v) => formatBytes(v * 1024),
    ],
    [
      "httpRequests",
      statVal(summary, "httpRequests", "max"),
      routeLimits.maxHttpRequests,
      String,
    ],
    [
      "cls",
      statVal(summary, "cls", "max"),
      routeLimits.maxCls,
      (v) => fmtNum(v, 4),
    ],
  ];

  for (const [metric, actual, limit, format] of checks) {
    recordCeiling(
      state,
      "invariant",
      `${label} ${metric}`,
      actual,
      limit,
      format,
    );
  }
}

const COLD_TIMING_CHECKS = [
  ["fcpP50Ms", "fcp", "p50"],
  ["fcpP95Ms", "fcp", "p95"],
  ["lcpP50Ms", "lcp", "p50"],
  ["lcpP95Ms", "lcp", "p95"],
  ["loadP50Ms", "load", "p50"],
  ["loadP95Ms", "load", "p95"],
  ["tbtP95Ms", "tbtMs", "p95"],
];

function checkTimingSpec(state, label, summary, limits, spec) {
  if (!limits) return;
  for (const [limitKey, metricKey, statKey] of spec) {
    recordCeiling(
      state,
      "timing",
      `${label} ${metricKey}.${statKey}`,
      summary?.[metricKey]?.[statKey],
      limits[limitKey],
      formatMs,
    );
  }
}

function evaluateColdSuite(state, cold, invariants, timingCold) {
  const profiles = cold?.profiles ?? {};
  for (const [profileId, profile] of Object.entries(profiles)) {
    const profileTiming = timingCold?.[profileId] ?? {};
    for (const [route, entry] of Object.entries(profile.perRoute ?? {})) {
      checkColdRouteInvariants(state, profileId, route, entry, invariants);
      const routeLimits = {
        ...profileTiming.default,
        ...profileTiming.routes?.[route],
      };
      checkTimingSpec(
        state,
        `cold[${profileId}] ${route}`,
        entry.summary,
        routeLimits,
        COLD_TIMING_CHECKS,
      );
    }
  }
}

const VT_TIMING_CHECKS = [
  ["totalP50Ms", "totalMs", "p50"],
  ["totalP95Ms", "totalMs", "p95"],
  ["tbtP95Ms", "tbtMs", "p95"],
];

function evaluateVtSuite(state, vt, invariants, timingVt) {
  const profiles = vt?.profiles ?? {};
  for (const [profileId, profile] of Object.entries(profiles)) {
    const profileTiming = timingVt?.[profileId] ?? {};
    for (const [hopId, entry] of Object.entries(profile.perHop ?? {})) {
      const label = `vt[${profileId}] ${hopId}`;
      checkErrorInvariants(state, label, entry.invariants ?? {}, invariants);
      recordCeiling(
        state,
        "invariant",
        `${label} incompleteEagerImages`,
        entry.summary?.incompleteEagerImages?.max,
        invariants.maxIncompleteEagerImagesAtLoad,
        String,
      );
      recordCeiling(
        state,
        "invariant",
        `${label} cls`,
        entry.summary?.cls?.max,
        invariants.maxCls,
        (v) => v.toFixed(4),
      );
      const hopLimits = {
        ...profileTiming.default,
        ...profileTiming.hops?.[hopId],
      };
      checkTimingSpec(state, label, entry.summary, hopLimits, VT_TIMING_CHECKS);
    }
  }
}

const INTERACTIVE_TIMING_CHECKS = [
  ["totalP50Ms", "totalMs", "p50"],
  ["totalP95Ms", "totalMs", "p95"],
  ["postInputP95Ms", "postInputMs", "p95"],
  ["maxFrameGapP95Ms", "maxFrameGapMs", "p95"],
  ["tbtP95Ms", "tbtMs", "p95"],
];

function checkInteractiveFlowInvariants(
  state,
  profileId,
  flowId,
  entry,
  invariants,
) {
  const label = `interactive[${profileId}] ${flowId}`;
  const inv = entry.invariants ?? {};
  const summary = entry.summary ?? {};
  checkErrorInvariants(state, label, inv, invariants);

  if (
    invariants.requireInteractiveLazyFetches !== false &&
    typeof inv.lazyFetchVerified === "boolean"
  ) {
    state.checkedCount += 1;
    if (!inv.lazyFetchVerified) {
      state.invariantFailures.push({
        category: "invariant",
        metric: `${label} lazyFetchVerified`,
        actual: false,
        limit: true,
        message: `${label}: expected lazy-loaded asset fetch was not observed`,
      });
    }
  }

  if (flowId === "alteration_scroll_stress") {
    const scrollLimits = invariants.scrollStress ?? {};
    recordCeiling(
      state,
      "invariant",
      `${label} sessionStorageWrites`,
      summary.sessionStorageWrites?.max,
      scrollLimits.maxSessionStorageWrites,
      String,
    );
    recordCeiling(
      state,
      "invariant",
      `${label} longTasks`,
      summary.longTasks?.max,
      scrollLimits.maxLongTasks,
      String,
    );
  }
}

function evaluateInteractiveSuite(
  state,
  interactive,
  invariants,
  timingInteractive,
) {
  const profiles = interactive?.profiles ?? {};
  for (const [profileId, profile] of Object.entries(profiles)) {
    const profileTiming = timingInteractive?.[profileId] ?? {};
    for (const [flowId, entry] of Object.entries(profile.flows ?? {})) {
      checkInteractiveFlowInvariants(
        state,
        profileId,
        flowId,
        entry,
        invariants,
      );
      checkTimingSpec(
        state,
        `interactive[${profileId}] ${flowId}`,
        entry.summary,
        profileTiming[flowId],
        INTERACTIVE_TIMING_CHECKS,
      );
    }
  }
}

/**
 * Evaluate a live browser telemetry report against hard deterministic
 * invariants and statistical latency budgets.
 *
 * @public
 * @param {object} report
 * @param {object} [browserBudgets]
 * @param {{ strictTiming?: boolean }} [options]
 */
export function evaluateBrowserBudgets(
  report,
  browserBudgets = DEFAULT_BROWSER_BUDGETS,
  { strictTiming = false } = {},
) {
  const budgets = browserBudgets ?? DEFAULT_BROWSER_BUDGETS;
  const invariants = budgets.invariants ?? DEFAULT_BROWSER_BUDGETS.invariants;
  const timingBudgets = strictTiming
    ? (budgets.strictTimingBudgets ??
      DEFAULT_BROWSER_BUDGETS.strictTimingBudgets)
    : (budgets.ciTimingBudgets ?? DEFAULT_BROWSER_BUDGETS.ciTimingBudgets);

  const state = {
    checkedCount: 0,
    invariantFailures: [],
    timingFailures: [],
  };

  evaluateColdSuite(state, report?.cold, invariants, timingBudgets.cold);
  evaluateVtSuite(state, report?.vt, invariants, timingBudgets.vt);
  evaluateInteractiveSuite(
    state,
    report?.interactive,
    invariants,
    timingBudgets.interactive,
  );

  const failures = [...state.invariantFailures, ...state.timingFailures];
  return {
    passed: failures.length === 0,
    timingProfile: strictTiming ? "strict" : "ci",
    checkedCount: state.checkedCount,
    invariantFailures: state.invariantFailures,
    timingFailures: state.timingFailures,
    failures,
  };
}

// --- Markdown report formatting ---

function statVal(summary, metric, stat) {
  const series = summary ? summary[metric] : undefined;
  return series ? series[stat] : undefined;
}

function formatPairMs(summary, metric, digits = 0) {
  const p50 = fmtNum(statVal(summary, metric, "p50"), digits);
  const p95 = fmtNum(statVal(summary, metric, "p95"), digits);
  return `${p50} / ${p95} ms`;
}

function formatColdRouteRow(route, entry, baseRoutes) {
  const s = entry.summary ?? {};
  const inv = entry.invariants ?? {};
  const errCount = (inv.consoleErrors ?? 0) + (inv.pageErrors ?? 0);
  const dupCount = inv.maxDuplicateFetchCount ?? 0;
  const leakCount = inv.lazyLeaks ? inv.lazyLeaks.length : 0;
  const baseLcp = baseRoutes
    ? statVal(baseRoutes[route]?.summary, "lcp", "p95")
    : undefined;
  const deltaCell = baseRoutes
    ? ` ${fmtDeltaMs(baseLcp, statVal(s, "lcp", "p95"))} |`
    : "";
  return `| \`${route}\` | ${formatPairMs(s, "fcp", 0)} | ${formatPairMs(s, "lcp", 0)} |${deltaCell} ${fmtNum(statVal(s, "load", "p95"), 0)} ms | ${fmtNum(statVal(s, "cls", "max"), 4)} | ${fmtNum(statVal(s, "tbtMs", "p95"), 0)} ms | ${fmtNum(statVal(s, "domNodes", "p50"), 0)} | ${fmtNum(statVal(s, "wireKb", "p50"), 1)} | ${fmtNum(statVal(s, "httpRequests", "p50"), 0)} | ${dupCount} / ${leakCount} / ${errCount} |`;
}

function formatColdMarkdownSection(lines, cold, baseCold) {
  const profiles = cold?.profiles ?? {};
  if (Object.keys(profiles).length === 0) return;

  lines.push("### Cold Loads");
  for (const [profileId, profile] of Object.entries(profiles)) {
    const baseRoutes = baseCold?.profiles?.[profileId]?.perRoute ?? null;
    const hasBase = Boolean(baseRoutes);
    lines.push(
      "",
      `#### ${profile.label || profileId} (N=${profile.iterations ?? 0})`,
      hasBase
        ? "| Route | FCP p50/p95 | LCP p50/p95 | Δ LCP p95 | Load p95 | CLS max | TBT p95 | DOM | Wire KB | Reqs | Dup / Leak / Err |"
        : "| Route | FCP p50/p95 | LCP p50/p95 | Load p95 | CLS max | TBT p95 | DOM | Wire KB | Reqs | Dup / Leak / Err |",
      hasBase
        ? "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"
        : "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    );
    for (const [route, entry] of Object.entries(profile.perRoute ?? {})) {
      lines.push(formatColdRouteRow(route, entry, baseRoutes));
    }
  }
  lines.push("");
}

function formatVtHopRow(hopId, entry, baseHops) {
  const s = entry.summary ?? {};
  const baseTotal = baseHops
    ? statVal(baseHops[hopId]?.summary, "totalMs", "p95")
    : undefined;
  const deltaCell = baseHops
    ? ` ${fmtDeltaMs(baseTotal, statVal(s, "totalMs", "p95"))} |`
    : "";
  const phases = `${fmtNum(statVal(s, "prepToSwapMs", "p50"))} / ${fmtNum(statVal(s, "swapMs", "p50"))} / ${fmtNum(statVal(s, "hydrationMs", "p50"))} ms`;
  return `| \`${hopId}\` | ${formatPairMs(s, "totalMs", 1)} |${deltaCell} ${phases} | ${fmtNum(statVal(s, "tbtMs", "p95"))} ms | ${fmtNum(statVal(s, "incompleteEagerImages", "max"), 0)} | ${fmtNum(statVal(s, "wireKb", "p50"), 1)} |`;
}

function formatVtMarkdownSection(lines, vt, baseVt) {
  const profiles = vt?.profiles ?? {};
  if (Object.keys(profiles).length === 0) return;

  lines.push("### View Transitions");
  for (const [profileId, profile] of Object.entries(profiles)) {
    const baseHops = baseVt?.profiles?.[profileId]?.perHop ?? null;
    const hasBase = Boolean(baseHops);
    lines.push(
      "",
      `#### ${profile.label || profileId} (N=${profile.iterations ?? 0})`,
      hasBase
        ? "| Hop | Total p50/p95 | Δ Total p95 | Prep / Swap / Hyd p50 | TBT p95 | Inc.Img | Wire KB |"
        : "| Hop | Total p50/p95 | Prep / Swap / Hyd p50 | TBT p95 | Inc.Img | Wire KB |",
      hasBase
        ? "|---|---:|---:|---:|---:|---:|---:|"
        : "|---|---:|---:|---:|---:|---:|",
    );
    for (const [hopId, entry] of Object.entries(profile.perHop ?? {})) {
      lines.push(formatVtHopRow(hopId, entry, baseHops));
    }
  }
  lines.push("");
}

function formatInteractiveRow(flowId, entry, baseFlows, hasBase) {
  const s = entry.summary ?? {};
  const inv = entry.invariants ?? {};
  const isScroll = flowId === "alteration_scroll_stress";
  const primaryKey = isScroll ? "maxFrameGapMs" : "totalMs";
  const baseSummary = baseFlows ? baseFlows[flowId]?.summary : undefined;
  const deltaCell = hasBase
    ? ` ${fmtDeltaMs(statVal(baseSummary, primaryKey, "p95"), statVal(s, primaryKey, "p95"))} |`
    : "";
  const detail = isScroll
    ? `recalc=${fmtNum(statVal(s, "recalcCount", "p50"), 0)} layout=${fmtNum(statVal(s, "layoutCount", "p50"), 0)} ss=${fmtNum(statVal(s, "sessionStorageWrites", "max"), 0)}`
    : `${fmtNum(statVal(s, "wireKb", "p50"), 1)} KB · lazy=${inv.lazyFetchVerified ? "ok" : "miss"}`;
  return `| \`${flowId}\` | ${formatPairMs(s, primaryKey, 1)} |${deltaCell} ${fmtNum(statVal(s, "tbtMs", "p95"))} ms | ${detail} |`;
}

function formatInteractiveMarkdownSection(lines, interactive, baseInteractive) {
  const profiles = interactive?.profiles ?? {};
  if (Object.keys(profiles).length === 0) return;

  lines.push("### Interactive Flows");
  for (const [profileId, profile] of Object.entries(profiles)) {
    const baseFlows = baseInteractive?.profiles?.[profileId]?.flows ?? null;
    const hasBase = Boolean(baseFlows);
    lines.push(
      "",
      `#### ${profile.label || profileId} (N=${profile.iterations ?? 0})`,
      hasBase
        ? "| Flow | Latency p50/p95 | Δ p95 | TBT p95 | Details |"
        : "| Flow | Latency p50/p95 | TBT p95 | Details |",
      hasBase ? "|---|---:|---:|---:|---|" : "|---|---:|---:|---|",
    );
    for (const [flowId, entry] of Object.entries(profile.flows ?? {})) {
      lines.push(formatInteractiveRow(flowId, entry, baseFlows, hasBase));
    }
  }
  lines.push("");
}

function formatFailureList(lines, heading, list) {
  if (list.length === 0) return;
  lines.push(`### ${heading} (${list.length})`, "");
  for (const item of list) {
    lines.push(`- ${item.message}`);
  }
  lines.push("");
}

/**
 * Format a browser performance report and budget evaluation as GitHub-flavored
 * Markdown, optionally including baseline deltas.
 *
 * @public
 * @param {object} report
 * @param {ReturnType<typeof evaluateBrowserBudgets>} evaluation
 * @param {object | null} [baselineReport]
 */
export function formatBrowserMarkdown(
  report,
  evaluation,
  baselineReport = null,
) {
  const status = evaluation.passed ? "PASS" : "FAIL";
  const mode = report?.meta?.mode ?? "ci";
  const lines = [
    `## Browser Performance Gate — ${status}`,
    "",
    `- Mode: \`${mode}\` · Timing budgets: \`${evaluation.timingProfile}\` · Checks: \`${evaluation.checkedCount}\``,
    `- Hard invariant failures: \`${evaluation.invariantFailures.length}\` · Timing budget failures: \`${evaluation.timingFailures.length}\``,
    "",
  ];

  formatColdMarkdownSection(lines, report?.cold, baselineReport?.cold);
  formatVtMarkdownSection(lines, report?.vt, baselineReport?.vt);
  formatInteractiveMarkdownSection(
    lines,
    report?.interactive,
    baselineReport?.interactive,
  );
  formatFailureList(
    lines,
    "Hard Invariant Failures",
    evaluation.invariantFailures,
  );
  formatFailureList(
    lines,
    "Statistical Timing Budget Failures",
    evaluation.timingFailures,
  );

  return `${lines.join("\n").trimEnd()}\n`;
}
