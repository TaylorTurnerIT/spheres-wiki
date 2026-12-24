import { describe, expect, it } from "vitest";
import {
  evaluateBarrierResult,
  evaluateEagerImageResult,
  evaluateFlashAudit,
  evaluateVtHopResult,
  FLASH_BARRIER_SCENARIOS,
  FLASH_EAGER_IMAGE_ROUTES,
  FLASH_VT_SCENARIOS,
  formatFlashAuditMarkdown,
} from "../../scripts/lib/flash-invariants.mjs";

describe("deterministic flash-invariant evaluator", () => {
  it("passes clean barrier, VT, and eager-image results with zero failures", () => {
    const scenario = FLASH_BARRIER_SCENARIOS[0];
    const barrierRes = {
      stateA: {
        rootOpacity: "1",
        landmarks: {
          ".hero-section": { top: 64, left: 200 },
          ".section-group-header": { top: 480, left: 200 },
          ".home-ref-grid": { top: 520, left: 200 },
        },
      },
      stateB: {
        rootOpacity: "1",
        landmarks: {
          ".hero-section": { top: 64, left: 200 },
          ".section-group-header": { top: 480, left: 200 },
          ".home-ref-grid": { top: 520, left: 200 },
        },
      },
      unfilteredCls: 0,
      maxLandmarkDeltaPx: 0,
      pixelDiffPct: 0,
      consoleErrors: 0,
      pageErrors: 0,
    };

    const vtScenario = FLASH_VT_SCENARIOS[0];
    const vtHop = {
      label: "-> /",
      to: "/",
      expectHeaderSearchHiddenAtSwap: false,
      afterSwap: {
        rootOpacity: "1",
        bodyLuminance: 220,
        headerSearchOpacity: "0",
        recentStripOpacity: "1",
        incompleteViewportImages: 0,
        landmarks: {},
      },
      postSwapCls: 0,
      maxLandmarkDeltaPx: 0,
      plusLighterAnimations: 0,
      namedTransitionNames: [],
      namedTransitionPseudoCount: 0,
    };

    const eagerEntry = {
      id: FLASH_EAGER_IMAGE_ROUTES[0].id,
      lazyViewportImages: [],
      asyncViewportImages: [],
      postSwapImageFetches: [],
    };

    const evaluation = evaluateFlashAudit({
      barrierResults: [{ scenario, result: barrierRes }],
      vtResults: [{ scenario: vtScenario, hopResults: [vtHop] }],
      eagerResults: [eagerEntry],
    });
    expect(evaluation.passed).toBe(true);
    expect(evaluation.failures).toEqual([]);

    const md = formatFlashAuditMarkdown({
      barrierResults: [{ scenario, result: barrierRes }],
      vtResults: [{ scenario: vtScenario, hopResults: [vtHop] }],
      eagerResults: [eagerEntry],
      evaluation,
    });
    expect(md).toContain("Deterministic Flash Invariant Gate — PASS");
  });

  it("fails deterministically on root blackout, landmark jumps, filtered visibility leaks, and line-wrap shifts", () => {
    const mobileRecent = FLASH_BARRIER_SCENARIOS.find(
      (s) => s.id === "home-js-returning-recent-mobile",
    );
    const failures = evaluateBarrierResult(mobileRecent, {
      stateA: {
        rootOpacity: "0",
        landmarks: { ".section-group-header": { top: 377, left: 33 } },
      },
      stateB: {
        rootOpacity: "1",
        landmarks: { ".section-group-header": { top: 488, left: 33 } },
        recentStripOpacity: "0",
      },
      unfilteredCls: 0.058125,
      consoleErrors: 0,
      pageErrors: 0,
    });
    const checks = failures.map((f) => f.check);
    expect(checks).toContain("rootOpacity");
    expect(checks).toContain("unfilteredCls");
    expect(checks).toContain("landmark:.section-group-header");
    expect(checks).toContain("recentStripVisibleAfter");
  });

  it("fails deterministically on plus-lighter VT animations, named pseudo-elements, and header fade leaks", () => {
    const scenario = FLASH_VT_SCENARIOS.find(
      (s) => s.id === "vt-returning-dark-prefs-and-detail-desktop",
    );
    const failures = evaluateVtHopResult(scenario, {
      label: "-> /",
      to: "/",
      expectHeaderSearchHiddenAtSwap: true,
      afterSwap: {
        rootOpacity: "1",
        bodyLuminance: 230,
        headerSearchOpacity: "1",
        recentStripOpacity: "0",
        incompleteViewportImages: 2,
        landmarks: {},
      },
      postSwapCls: 0.01,
      maxLandmarkDeltaPx: 39,
      plusLighterAnimations: 1,
      namedTransitionNames: ["entry-title-size-change"],
      namedTransitionPseudoCount: 1,
    });
    const checks = failures.map((f) => f.check);
    expect(checks).toContain("plusLighterBlend");
    expect(checks).toContain("namedTransitionPseudos");
    expect(checks).toContain("incompleteViewportImages");
    expect(checks).toContain("postSwapCls");
    expect(checks).toContain("swapToSettleRect");
    expect(checks).toContain("darkBgPolarity");
    expect(checks).toContain("headerSearchFadeLeak");
  });

  it("fails deterministically on lazy/async viewport images and post-swap srcset fetches", () => {
    const failures = evaluateEagerImageResult({
      id: "eager-store-desktop",
      lazyViewportImages: ["/cover-3.webp"],
      asyncViewportImages: ["/cover-3.webp"],
      postSwapImageFetches: ["http://127.0.0.1:4321/_astro/cover-184.webp"],
    });
    expect(failures.map((f) => f.check)).toEqual([
      "lazyViewportImages",
      "asyncViewportImages",
      "postSwapImageFetches",
    ]);
  });
});
