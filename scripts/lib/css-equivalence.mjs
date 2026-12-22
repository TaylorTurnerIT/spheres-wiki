/**
 * Pure, testable core for `scripts/verify-css-equivalence.mjs`.
 *
 * Defines the canonical Route × Viewport × Theme × State verification matrix,
 * compares computed styles (including `::before`/`::after` and `@container`
 * landmarks) via `diffComputedStyles`, and compares deterministic PNG buffers
 * via `pngjs` + `pixelmatch`.
 */

import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { DEFAULT_DIFF_PROPS, diffComputedStyles } from "./ux-fuzzer-checks.mjs";

export const EQUIVALENCE_STYLE_PROPS = [
  ...DEFAULT_DIFF_PROPS,
  "display",
  "position",
  "zIndex",
  "visibility",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "marginTop",
  "marginBottom",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderTopLeftRadius",
  "borderBottomRightRadius",
  "gap",
  "content",
];

export const EQUIVALENCE_LANDMARK_SELECTORS = [
  "header",
  "nav",
  "aside",
  "main",
  "h1",
  ".entry-card-block",
  ".talent-header",
  ".talent-tag",
  ".browse-table",
  ".ref-card",
  ".class-roster",
  ".store-card",
  ".site-footer",
  ".ts-control",
  ".theme-modal",
  "#global-tag-tooltip",
];

export const EQUIVALENCE_VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  mobile: { width: 390, height: 844 },
};

export const EQUIVALENCE_ROUTES = [
  "/",
  "/power/",
  "/power/alteration/",
  "/power/alteration/size-change/",
  "/power/classes/shifter/",
  "/power/classes/shifter/?archetypes=fey-adept",
  "/power/casting-traditions/",
  "/power/casting-traditions/#builder",
  "/feats/",
  "/magic-items/",
  "/search/",
  "/preferences/",
  "/store/",
];

const EQUIVALENCE_INTERACTIVE_CELLS = [
  {
    id: "state-theme-modal",
    route: "/",
    viewport: "desktop",
    theme: "light",
    state: "theme-modal",
  },
  {
    id: "state-entry-card-toggle",
    route: "/power/alteration/",
    viewport: "desktop",
    theme: "light",
    state: "entry-card-toggle",
  },
  {
    id: "state-tom-select-feats",
    route: "/feats/",
    viewport: "desktop",
    theme: "dark-night",
    state: "tom-select-open",
  },
  {
    id: "state-tom-select-shifter",
    route: "/power/classes/shifter/",
    viewport: "desktop",
    theme: "light",
    state: "tom-select-open",
  },
  {
    id: "state-mobile-sidebar",
    route: "/power/",
    viewport: "mobile",
    theme: "dark-night",
    state: "mobile-sidebar",
  },
  {
    id: "state-tooltip-popover",
    route: "/power/alteration/",
    viewport: "desktop",
    theme: "light",
    state: "tooltip-popover",
  },
  {
    id: "state-edition-ultimate",
    route: "/power/",
    viewport: "desktop",
    theme: "light",
    state: "edition-ultimate",
  },
  {
    id: "state-print-detail",
    route: "/power/alteration/size-change/",
    viewport: "desktop",
    theme: "dark-night",
    state: "print-media",
  },
  {
    id: "state-custom-theme-preview",
    route: "/preferences/",
    viewport: "desktop",
    theme: "custom-preview",
    state: "custom-theme",
  },
];

function slugifyRoute(route) {
  return (
    route
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-+|-+$/g, "") || "home"
  );
}

/**
 * Build the verification cell list.
 * Default matrix covers all 13 routes across desktop/mobile + themes + all 9
 * interactive/media states. `--quick` checks a 4-route smoke subset + states.
 */
export function buildEquivalenceCells(options = {}) {
  const routes = options.quick
    ? ["/", "/power/alteration/", "/feats/", "/power/classes/shifter/"]
    : (options.routes ?? EQUIVALENCE_ROUTES);
  const cells = [];

  for (const route of routes) {
    const slug = slugifyRoute(route);
    cells.push({
      id: `${slug}--desktop--light`,
      route,
      viewport: "desktop",
      theme: "light",
      state: "default",
    });
    cells.push({
      id: `${slug}--desktop--dark-night`,
      route,
      viewport: "desktop",
      theme: "dark-night",
      state: "default",
    });
    cells.push({
      id: `${slug}--mobile--light`,
      route,
      viewport: "mobile",
      theme: "light",
      state: "default",
    });
  }

  for (const theme of ["light-high-contrast", "dark-high-contrast"]) {
    cells.push({
      id: `home--desktop--${theme}`,
      route: "/",
      viewport: "desktop",
      theme,
      state: "default",
    });
  }

  cells.push(...EQUIVALENCE_INTERACTIVE_CELLS);
  return cells;
}

/**
 * Compare two landmark computed-style maps (`selector -> { target, before, after }`).
 */
export function compareStyleMaps(
  baselineMap,
  candidateMap,
  props = EQUIVALENCE_STYLE_PROPS,
) {
  const selectors = new Set([
    ...Object.keys(baselineMap ?? {}),
    ...Object.keys(candidateMap ?? {}),
  ]);
  const mismatches = [];

  for (const selector of selectors) {
    const lhs = baselineMap?.[selector];
    const rhs = candidateMap?.[selector];
    if (!lhs || !rhs) {
      mismatches.push({
        selector,
        reason: !lhs ? "added-in-candidate" : "missing-in-candidate",
        changes: [],
      });
      continue;
    }
    const result = diffComputedStyles(lhs, rhs, props);
    if (result.changed) {
      mismatches.push({
        selector,
        reason: "style-diff",
        changes: result.changes,
      });
    }
  }

  return {
    passed: mismatches.length === 0,
    checkedLandmarks: selectors.size,
    mismatches,
  };
}

/**
 * Compare two PNG buffers pixel-by-pixel via `pngjs` + `pixelmatch`.
 */
export function comparePngBuffers(baselineBuf, candidateBuf, options = {}) {
  const threshold = options.threshold ?? 0.02;
  const maxDiffPixels = options.maxDiffPixels ?? 0;

  const imgA = PNG.sync.read(baselineBuf);
  const imgB = PNG.sync.read(candidateBuf);
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    return {
      passed: false,
      reason: "dimension-mismatch",
      baselineSize: { width: imgA.width, height: imgA.height },
      candidateSize: { width: imgB.width, height: imgB.height },
      diffPixels: Number.POSITIVE_INFINITY,
      diffRatio: 1,
      diffPngBuffer: null,
    };
  }

  const diffImg = new PNG({ width: imgA.width, height: imgA.height });
  const diffPixels = pixelmatch(
    imgA.data,
    imgB.data,
    diffImg.data,
    imgA.width,
    imgA.height,
    { threshold, includeAA: false },
  );
  const totalPixels = Math.max(1, imgA.width * imgA.height);
  const passed = diffPixels <= maxDiffPixels;

  return {
    passed,
    reason: passed ? "ok" : "pixel-diff",
    width: imgA.width,
    height: imgA.height,
    diffPixels,
    diffRatio: diffPixels / totalPixels,
    diffPngBuffer: passed ? null : PNG.sync.write(diffImg),
  };
}

/** Summarize an array of per-cell equivalence check outcomes. */
export function summarizeEquivalenceRun(cellResults) {
  const failed = cellResults.filter((cell) => !cell.passed);
  const totalStyleMismatches = cellResults.reduce(
    (sum, cell) => sum + (cell.styleDiff?.mismatches?.length ?? 0),
    0,
  );
  const totalPixelDiffs = cellResults.reduce(
    (sum, cell) =>
      sum +
      (Number.isFinite(cell.pixelDiff?.diffPixels)
        ? cell.pixelDiff.diffPixels
        : 0),
    0,
  );

  return {
    passed: failed.length === 0,
    totalCells: cellResults.length,
    passedCells: cellResults.length - failed.length,
    failedCells: failed.length,
    totalStyleMismatches,
    totalPixelDiffs,
    failures: failed.map((cell) => ({
      id: cell.id,
      route: cell.route,
      viewport: cell.viewport,
      theme: cell.theme,
      state: cell.state,
      styleMismatches: cell.styleDiff?.mismatches?.length ?? 0,
      diffPixels: cell.pixelDiff?.diffPixels ?? 0,
      consoleErrors: cell.consoleErrors ?? [],
    })),
  };
}

/** Parse CLI flags for `scripts/verify-css-equivalence.mjs`. */
export function parseEquivalenceArgs(argv) {
  const args = {
    baseline: "dist",
    candidate: "dist",
    outDir: "test-results/css-equivalence",
    selfTest: false,
    quick: false,
    threshold: 0.02,
    maxDiffPixels: 0,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--self-test") args.selfTest = true;
    else if (token === "--quick") args.quick = true;
    else if (token === "--baseline" && argv[i + 1]) args.baseline = argv[++i];
    else if (token === "--candidate" && argv[i + 1]) args.candidate = argv[++i];
    else if (token === "--out" && argv[i + 1]) args.outDir = argv[++i];
    else if (token === "--pixel-threshold" && argv[i + 1]) {
      args.threshold = Number.parseFloat(argv[++i]);
    } else if (token === "--max-diff-pixels" && argv[i + 1]) {
      args.maxDiffPixels = Number.parseInt(argv[++i], 10);
    }
  }

  return args;
}

/** Create a solid RGBA PNG buffer (used by equivalence harness tests). */
export function createSolidPngBuffer(width, height, rgba) {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    png.data[idx] = rgba[0];
    png.data[idx + 1] = rgba[1];
    png.data[idx + 2] = rgba[2];
    png.data[idx + 3] = rgba[3];
  }
  return PNG.sync.write(png);
}

/** Deterministic mulberry32 PRNG script injected via `evaluateOnNewDocument`. */
export const DETERMINISTIC_RANDOM_INIT_SCRIPT = `
(() => {
  let seed = 0x5f3759df;
  Math.random = function deterministicRandom() {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
`;
