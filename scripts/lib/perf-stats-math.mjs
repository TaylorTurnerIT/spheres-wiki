// Pure statistical summary, formatting, and ceiling-check helpers for perf gates.

const KIB = 1024;
const MIB = KIB * 1024;
const GIB = MIB * 1024;

/**
 * Compute linear-interpolation percentile (R-7 / PERCENTILE.INC) on an
 * ascending-sorted numeric array or TypedArray.
 *
 * @param {ArrayLike<number>} sortedValues
 * @param {number} p Percentile in [0, 100]
 * @returns {number}
 */
export function percentileR7(sortedValues, p) {
  const n = sortedValues?.length ?? 0;
  if (n === 0) return 0;
  if (n === 1) return sortedValues[0];
  const clamped = Math.min(100, Math.max(0, p));
  const idx = (clamped / 100) * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedValues[lo];
  return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * (idx - lo);
}

/**
 * Summarize a numeric series with count, min, mean, R-7 percentiles, max, and total.
 *
 * @param {Iterable<number>} values
 * @returns {{
 *   count: number;
 *   min: number;
 *   mean: number;
 *   p50: number;
 *   p90: number;
 *   p95: number;
 *   p99: number;
 *   max: number;
 *   total: number;
 * }}
 */
export function summarizeSeries(values) {
  const finite = [];
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      finite.push(value);
    }
  }
  const sorted = Float64Array.from(finite).sort();
  const count = sorted.length;
  if (count === 0) {
    return {
      count: 0,
      min: 0,
      mean: 0,
      p50: 0,
      p90: 0,
      p95: 0,
      p99: 0,
      max: 0,
      total: 0,
    };
  }
  let total = 0;
  for (let i = 0; i < count; i++) {
    total += sorted[i];
  }
  return {
    count,
    min: sorted[0],
    mean: total / count,
    p50: percentileR7(sorted, 50),
    p90: percentileR7(sorted, 90),
    p95: percentileR7(sorted, 95),
    p99: percentileR7(sorted, 99),
    max: sorted[count - 1],
    total,
  };
}

/**
 * Format a byte count into human-readable binary units (B / KiB / MiB / GiB).
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "n/a";
  const sign = bytes < 0 ? "-" : "";
  const abs = Math.abs(bytes);
  if (abs < KIB) return `${sign}${Math.round(abs)} B`;
  if (abs < MIB) return `${sign}${(abs / KIB).toFixed(1)} KiB`;
  if (abs < GIB) return `${sign}${(abs / MIB).toFixed(2)} MiB`;
  return `${sign}${(abs / GIB).toFixed(2)} GiB`;
}

/**
 * Format a duration in milliseconds.
 *
 * @param {number} ms
 * @returns {string}
 */
export function formatMs(ms) {
  if (!Number.isFinite(ms)) return "n/a";
  return `${ms.toFixed(1)} ms`;
}

/**
 * Format percentage change from `before` to `after` (e.g. "+4.2%", "-12.5%", "0.0%").
 *
 * @param {number} before
 * @param {number} after
 * @returns {string}
 */
export function formatDeltaPct(before, after) {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return "n/a";
  if (before === 0) return after === 0 ? "0.0%" : "n/a";
  const pct = ((after - before) / before) * 100;
  if (Math.abs(pct) < 0.05) return "0.0%";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

/**
 * Check an upper-bound budget ceiling and return a structured violation object
 * when `actual > max`, or `null` when within budget.
 *
 * @param {string} label
 * @param {number} actual
 * @param {number | undefined | null} max
 * @param {(value: number) => string} [formatter]
 * @returns {{ metric: string; actual: number; limit: number; message: string } | null}
 */
export function checkCeiling(label, actual, max, formatter = String) {
  if (typeof max !== "number" || !Number.isFinite(max)) return null;
  if (typeof actual !== "number" || !Number.isFinite(actual)) return null;
  if (actual <= max) return null;
  return {
    metric: label,
    actual,
    limit: max,
    message: `${label}: ${formatter(actual)} exceeds budget ${formatter(max)}`,
  };
}
