import { describe, expect, it } from "vitest";
import {
  buildEquivalenceCells,
  comparePngBuffers,
  compareStyleMaps,
  createSolidPngBuffer,
  EQUIVALENCE_ROUTES,
  parseEquivalenceArgs,
  summarizeEquivalenceRun,
} from "../../scripts/lib/css-equivalence.mjs";

describe("css-equivalence harness core (Gate C1)", () => {
  it("builds the full verified route, theme, viewport, and interactive state matrix", () => {
    const cells = buildEquivalenceCells();
    const routes = new Set(cells.map((c) => c.route));
    for (const expected of EQUIVALENCE_ROUTES) {
      expect(routes.has(expected)).toBe(true);
    }
    const states = new Set(cells.map((c) => c.state));
    expect(states.has("theme-modal")).toBe(true);
    expect(states.has("entry-card-toggle")).toBe(true);
    expect(states.has("tom-select-open")).toBe(true);
    expect(states.has("mobile-sidebar")).toBe(true);
    expect(states.has("tooltip-popover")).toBe(true);
    expect(states.has("edition-ultimate")).toBe(true);
    expect(states.has("print-media")).toBe(true);
    expect(states.has("custom-theme")).toBe(true);

    const quickCells = buildEquivalenceCells({ quick: true });
    expect(quickCells.length).toBeLessThan(cells.length);
  });

  it("detects identical and mismatched computed styles including ::before and ::after", () => {
    const snap = {
      header: {
        target: { color: "rgb(28, 28, 28)", zIndex: "50" },
        before: { content: "none" },
        after: { content: '""', opacity: "1" },
      },
    };
    const same = compareStyleMaps(snap, structuredClone(snap), [
      "color",
      "zIndex",
      "content",
      "opacity",
    ]);
    expect(same.passed).toBe(true);
    expect(same.mismatches).toEqual([]);

    const mutated = structuredClone(snap);
    mutated.header.after.opacity = "0";
    const diff = compareStyleMaps(snap, mutated, [
      "color",
      "zIndex",
      "content",
      "opacity",
    ]);
    expect(diff.passed).toBe(false);
    expect(diff.mismatches).toHaveLength(1);
    expect(diff.mismatches[0].changes[0]).toMatchObject({
      scope: "::after",
      prop: "opacity",
      before: "1",
      after: "0",
    });

    const missing = compareStyleMaps(snap, {}, ["color"]);
    expect(missing.passed).toBe(false);
    expect(missing.mismatches[0].reason).toBe("missing-in-candidate");
  });

  it("compares PNG buffers for exact equality, pixel diffs, and dimension mismatches", () => {
    const a = createSolidPngBuffer(8, 8, [230, 220, 210, 255]);
    const b = createSolidPngBuffer(8, 8, [230, 220, 210, 255]);
    const c = createSolidPngBuffer(8, 8, [20, 30, 40, 255]);
    const d = createSolidPngBuffer(10, 8, [230, 220, 210, 255]);

    const exact = comparePngBuffers(a, b);
    expect(exact.passed).toBe(true);
    expect(exact.diffPixels).toBe(0);
    expect(exact.diffPngBuffer).toBeNull();

    const changed = comparePngBuffers(a, c);
    expect(changed.passed).toBe(false);
    expect(changed.diffPixels).toBe(64);
    expect(changed.diffPngBuffer).toBeInstanceOf(Buffer);

    const resized = comparePngBuffers(a, d);
    expect(resized.passed).toBe(false);
    expect(resized.reason).toBe("dimension-mismatch");
  });

  it("parses CLI arguments and summarizes equivalence runs", () => {
    const args = parseEquivalenceArgs([
      "--baseline",
      "dist-a",
      "--candidate",
      "dist-b",
      "--quick",
      "--max-diff-pixels",
      "2",
    ]);
    expect(args).toMatchObject({
      baseline: "dist-a",
      candidate: "dist-b",
      quick: true,
      maxDiffPixels: 2,
    });

    const summary = summarizeEquivalenceRun([
      {
        id: "ok",
        route: "/",
        viewport: "desktop",
        theme: "light",
        state: "default",
        passed: true,
        styleDiff: { mismatches: [] },
        pixelDiff: { diffPixels: 0 },
        consoleErrors: [],
      },
      {
        id: "bad",
        route: "/feats/",
        viewport: "desktop",
        theme: "dark-night",
        state: "tom-select-open",
        passed: false,
        styleDiff: { mismatches: [{ selector: ".ts-control" }] },
        pixelDiff: { diffPixels: 12 },
        consoleErrors: [],
      },
    ]);
    expect(summary.passed).toBe(false);
    expect(summary.passedCells).toBe(1);
    expect(summary.failedCells).toBe(1);
    expect(summary.totalStyleMismatches).toBe(1);
    expect(summary.totalPixelDiffs).toBe(12);
  });
});
