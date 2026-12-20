/**
 * Deterministic pixel-shift comparison helpers for `scripts/check-visual-diff.mjs`.
 *
 * Uses `pixelmatch` and `pngjs` to verify whether visual output shifted between
 * baseline and candidate builds and enforces explicit validation of intentional
 * visual changes.
 */

import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export const DEFAULT_VISUAL_DIFF_ROUTES = [
  { name: "home-desktop", route: "/", width: 1440, height: 900 },
  { name: "power-desktop", route: "/power/", width: 1440, height: 900 },
  { name: "might-desktop", route: "/might/", width: 1440, height: 900 },
  { name: "guile-desktop", route: "/guile/", width: 1440, height: 900 },
  { name: "champions-desktop", route: "/champions/", width: 1440, height: 900 },
  { name: "home-mobile", route: "/", width: 390, height: 844 },
  { name: "power-mobile", route: "/power/", width: 390, height: 844 },
];

/**
 * Compare two PNG buffers pixel-by-pixel with `pixelmatch`.
 *
 * @public
 * @param {Buffer} beforeBuf
 * @param {Buffer} afterBuf
 * @param {{ threshold?: number }} [options]
 */
export function comparePngBuffers(beforeBuf, afterBuf, options = {}) {
  const threshold = options.threshold ?? 0.1;
  const imgA = PNG.sync.read(beforeBuf);
  const imgB = PNG.sync.read(afterBuf);

  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    const totalPixels = Math.max(
      imgA.width * imgA.height,
      imgB.width * imgB.height,
    );
    return {
      width: imgB.width,
      height: imgB.height,
      baselineWidth: imgA.width,
      baselineHeight: imgA.height,
      totalPixels,
      mismatchedPixels: totalPixels,
      diffPct: 100,
      dimensionMismatch: true,
      diffBuffer: null,
    };
  }

  const totalPixels = imgA.width * imgA.height;
  const diff = new PNG({ width: imgA.width, height: imgA.height });
  const mismatchedPixels = pixelmatch(
    imgA.data,
    imgB.data,
    diff.data,
    imgA.width,
    imgA.height,
    { threshold },
  );
  const diffPct = totalPixels > 0 ? (mismatchedPixels / totalPixels) * 100 : 0;

  return {
    width: imgA.width,
    height: imgA.height,
    baselineWidth: imgA.width,
    baselineHeight: imgA.height,
    totalPixels,
    mismatchedPixels,
    diffPct: Number(diffPct.toFixed(4)),
    dimensionMismatch: false,
    diffBuffer: mismatchedPixels > 0 ? PNG.sync.write(diff) : null,
  };
}

/**
 * Evaluate route diff records against `maxDiffPct` and intentional-change sign-off.
 *
 * @public
 * @param {Array<{ name: string; diffPct: number; mismatchedPixels: number; dimensionMismatch?: boolean }>} results
 * @param {{ maxDiffPct?: number; intentionalReason?: string; intentionalRoutes?: Iterable<string> | null }} [options]
 */
export function evaluateVisualDiffResults(results, options = {}) {
  const maxDiffPct = options.maxDiffPct ?? 0;
  const reason = options.intentionalReason?.trim() ?? "";
  const allowedRoutes =
    options.intentionalRoutes != null
      ? new Set(options.intentionalRoutes)
      : null;

  const unexpectedShifts = [];
  const intentionalShifts = [];
  const cleanRoutes = [];

  for (const item of results) {
    const shifted =
      Boolean(item.dimensionMismatch) ||
      item.diffPct > maxDiffPct ||
      (maxDiffPct === 0 && item.mismatchedPixels > 0);
    if (!shifted) {
      cleanRoutes.push(item);
      continue;
    }
    const routeAuthorized =
      reason.length > 0 &&
      (allowedRoutes === null || allowedRoutes.has(item.name));
    if (routeAuthorized) {
      intentionalShifts.push(item);
    } else {
      unexpectedShifts.push(item);
    }
  }

  return {
    passed: unexpectedShifts.length === 0,
    maxDiffPct,
    intentionalReason: reason || null,
    unexpectedShifts,
    intentionalShifts,
    cleanRoutes,
  };
}

/**
 * Format a pixel-shift report as a concise Markdown table.
 *
 * @public
 * @param {{
 *   results: Array<{ name: string; route: string; width: number; height: number; mismatchedPixels: number; diffPct: number; status: string }>;
 *   intentionalReason?: string | null;
 * }} report
 */
export function formatVisualDiffMarkdown(report) {
  const lines = [
    "| Shot | Route | Viewport | Mismatched px | Diff % | Status |",
    "|---|---|---:|---:|---:|---|",
  ];
  for (const row of report.results) {
    lines.push(
      `| ${row.name} | \`${row.route}\` | ${row.width}×${row.height} | ${row.mismatchedPixels} | ${row.diffPct.toFixed(4)}% | ${row.status} |`,
    );
  }
  if (report.intentionalReason) {
    lines.push("", `Intentional shift note: ${report.intentionalReason}`);
  }
  return lines.join("\n");
}
