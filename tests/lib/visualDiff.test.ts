import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  comparePngBuffers,
  evaluateVisualDiffResults,
  formatVisualDiffMarkdown,
} from "../../scripts/lib/visual-diff.mjs";

function solidPng(
  width: number,
  height: number,
  rgba: [number, number, number, number],
  override?: { x: number; y: number; rgba: [number, number, number, number] },
): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      const color =
        override && override.x === x && override.y === y ? override.rgba : rgba;
      png.data[idx] = color[0];
      png.data[idx + 1] = color[1];
      png.data[idx + 2] = color[2];
      png.data[idx + 3] = color[3];
    }
  }
  return PNG.sync.write(png);
}

describe("pixel-shift visual diff gate (V97)", () => {
  it("reports zero diff for identical PNGs and exact diff counts for shifted pixels", () => {
    const base = solidPng(10, 10, [20, 30, 40, 255]);
    const same = solidPng(10, 10, [20, 30, 40, 255]);
    const shifted = solidPng(10, 10, [20, 30, 40, 255], {
      x: 4,
      y: 5,
      rgba: [250, 250, 250, 255],
    });

    const clean = comparePngBuffers(base, same);
    expect(clean.mismatchedPixels).toBe(0);
    expect(clean.diffPct).toBe(0);
    expect(clean.diffBuffer).toBeNull();

    const changed = comparePngBuffers(base, shifted);
    expect(changed.mismatchedPixels).toBe(1);
    expect(changed.diffPct).toBe(1);
    expect(changed.diffBuffer).toBeInstanceOf(Buffer);
  });

  it("flags dimension mismatches as a 100% failure", () => {
    const a = solidPng(10, 10, [0, 0, 0, 255]);
    const b = solidPng(12, 10, [0, 0, 0, 255]);
    const res = comparePngBuffers(a, b);
    expect(res.dimensionMismatch).toBe(true);
    expect(res.diffPct).toBe(100);
  });

  it("rejects unexpected pixel shifts and requires an explicit intentional reason to approve them", () => {
    const records = [
      { name: "home-desktop", mismatchedPixels: 0, diffPct: 0 },
      { name: "power-desktop", mismatchedPixels: 18, diffPct: 0.012 },
    ];

    const rejected = evaluateVisualDiffResults(records, { maxDiffPct: 0 });
    expect(rejected.passed).toBe(false);
    expect(rejected.unexpectedShifts.map((r) => r.name)).toEqual([
      "power-desktop",
    ]);

    const approvedScoped = evaluateVisualDiffResults(records, {
      maxDiffPct: 0,
      intentionalReason: "Updated sphere badge spacing",
      intentionalRoutes: ["power-desktop"],
    });
    expect(approvedScoped.passed).toBe(true);
    expect(approvedScoped.intentionalShifts.map((r) => r.name)).toEqual([
      "power-desktop",
    ]);

    const wrongScope = evaluateVisualDiffResults(records, {
      maxDiffPct: 0,
      intentionalReason: "Only home changed",
      intentionalRoutes: ["home-desktop"],
    });
    expect(wrongScope.passed).toBe(false);
  });

  it("formats a markdown pixel-shift summary table", () => {
    const md = formatVisualDiffMarkdown({
      results: [
        {
          name: "home-desktop",
          route: "/",
          width: 1440,
          height: 900,
          mismatchedPixels: 0,
          diffPct: 0,
          status: "PASS",
        },
      ],
      intentionalReason: "Verified icon optimization",
    });
    expect(md).toContain(
      "| home-desktop | `/` | 1440×900 | 0 | 0.0000% | PASS |",
    );
    expect(md).toContain("Intentional shift note: Verified icon optimization");
  });
});
