import { describe, expect, it } from "vitest";
import {
  checkAnchorScrollMargin,
  checkCrossTabBannerDrift,
  checkDarkModeContrast,
  checkNativeSelectAppearance,
  checkNoPillShapedControl,
  checkPaintedInkCentering,
  checkSvgUseTarget,
  checkToolbarRowHeights,
  collectUniqueWarningCounts,
  collectWarningCounts,
  compositeColor,
  contrastRatio,
  evaluateUxFuzzerBudget,
  parseCssColor,
  resolveBackgroundStack,
} from "../../scripts/lib/ux-fuzzer-checks.mjs";

function makeRgbaBuffer(
  width: number,
  height: number,
  bg: [number, number, number],
  drawPixel: (x: number, y: number) => [number, number, number] | null,
) {
  const buf = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const px = drawPixel(x, y) ?? bg;
      buf[idx] = px[0];
      buf[idx + 1] = px[1];
      buf[idx + 2] = px[2];
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe("checkNativeSelectAppearance", () => {
  it("passes skinned selects with appearance: none and exempts hidden TomSelect selects", () => {
    expect(
      checkNativeSelectAppearance({
        tagName: "select",
        classList: ["browse-sort"],
        appearance: "none",
      }).ok,
    ).toBe(true);

    expect(
      checkNativeSelectAppearance({
        tagName: "select",
        classList: ["ts-hidden-select"],
        appearance: "auto",
      }),
    ).toMatchObject({ ok: true, exempt: true });

    expect(
      checkNativeSelectAppearance({
        tagName: "select",
        classList: ["tomselected", "ts-hidden-accessible"],
        appearance: "auto",
      }),
    ).toMatchObject({ ok: true, exempt: true });
  });

  it("flags visible selects keeping browser-default appearance", () => {
    const res = checkNativeSelectAppearance({
      tagName: "select",
      classList: ["builder-select"],
      appearance: "menulist",
    });
    expect(res.ok).toBe(false);
    expect(res.exempt).toBe(false);
    expect(res.reason).toBe("native-select-arrow");
    expect(res.appearance).toBe("menulist");
  });
});

describe("checkSvgUseTarget", () => {
  const symbols = new Set(["si-chevron-up", "si-system-power"]);

  it("passes existing local symbol references and ignores external URLs", () => {
    expect(checkSvgUseTarget("#si-chevron-up", symbols)).toMatchObject({
      ok: true,
      targetId: "si-chevron-up",
    });
    expect(
      checkSvgUseTarget("https://example.com/sprite.svg#icon", symbols),
    ).toMatchObject({ ok: true, exempt: true });
  });

  it("flags missing symbol references and empty fragments", () => {
    expect(checkSvgUseTarget("#si-missing-icon", symbols)).toMatchObject({
      ok: false,
      reason: "broken-svg-use",
      targetId: "si-missing-icon",
    });
    expect(checkSvgUseTarget("#", symbols).ok).toBe(false);
    expect(checkSvgUseTarget("", symbols).ok).toBe(false);
  });
});

describe("dark-night color parsing and contrast checks", () => {
  it("parses hex, rgb/rgba, and CSS Color 4 srgb strings", () => {
    expect(parseCssColor("#131a2b")).toEqual({ r: 19, g: 26, b: 43, a: 1 });
    expect(parseCssColor("rgba(174, 187, 216, 0.75)")).toEqual({
      r: 174,
      g: 187,
      b: 216,
      a: 0.75,
    });
    expect(parseCssColor("color(srgb 1 0.5 0 / 0.5)")).toEqual({
      r: 255,
      g: 127.5,
      b: 0,
      a: 0.5,
    });
  });

  it("computes WCAG contrast ratios across stacked backgrounds and opacity", () => {
    const bg = resolveBackgroundStack(
      ["rgba(0, 0, 0, 0)", "rgb(30, 41, 66)", "rgb(19, 26, 43)"],
      "#131a2b",
    );
    expect(bg).toEqual({ r: 30, g: 41, b: 66, a: 1 });

    const blended = compositeColor({ r: 255, g: 255, b: 255, a: 1 }, bg, 1);
    expect(contrastRatio(blended, bg)).toBeGreaterThan(13);
  });

  it("flags low-contrast controls (< 3.0) and placeholders (< 2.6) while passing dark-night tokens", () => {
    const controlOk = checkDarkModeContrast(
      "rgb(174, 187, 216)",
      ["rgba(0, 0, 0, 0)", "rgb(19, 26, 43)"],
      { kind: "control" },
    );
    expect(controlOk.ok).toBe(true);
    expect(controlOk.ratio).toBeGreaterThan(3.0);

    const controlLow = checkDarkModeContrast(
      "rgb(58, 74, 110)",
      "rgb(30, 41, 66)",
      { kind: "control" },
    );
    expect(controlLow.ok).toBe(false);
    expect(controlLow.reason).toBe("low-contrast-control");
    expect(controlLow.ratio).toBeLessThan(3.0);

    const placeholderOk = checkDarkModeContrast(
      "rgb(174, 187, 216)",
      "rgb(19, 26, 43)",
      { kind: "placeholder", opacity: 0.75 },
    );
    expect(placeholderOk.ok).toBe(true);
    expect(placeholderOk.ratio).toBeGreaterThan(2.6);

    const placeholderLow = checkDarkModeContrast(
      "rgb(85, 96, 120)",
      "rgb(30, 41, 66)",
      { kind: "placeholder" },
    );
    expect(placeholderLow.ok).toBe(false);
    expect(placeholderLow.reason).toBe("low-contrast-placeholder");

    const transparentPlaceholder = checkDarkModeContrast(
      "rgba(0, 0, 0, 0)",
      "rgb(19, 26, 43)",
      { kind: "placeholder" },
    );
    expect(transparentPlaceholder).toMatchObject({ ok: true, exempt: true });
  });
});

describe("checkAnchorScrollMargin", () => {
  it("passes headings whose scroll-margin-top clears sticky header and outline", () => {
    expect(checkAnchorScrollMargin(76, 56).ok).toBe(true);
    expect(checkAnchorScrollMargin(120, 56, { extraClearancePx: 44 }).ok).toBe(
      true,
    );
  });

  it("flags headings that scroll underneath the sticky header", () => {
    const res = checkAnchorScrollMargin(24, 56);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("anchor-under-sticky-header");
    expect(res.shortfallPx).toBe(32);

    const mobileOutlineFail = checkAnchorScrollMargin(80, 56, {
      extraClearancePx: 44,
    });
    expect(mobileOutlineFail.ok).toBe(false);
    expect(mobileOutlineFail.minClearancePx).toBe(100);
  });
});

describe("checkToolbarRowHeights", () => {
  it("passes aligned sibling controls on the same row and ignores wrapped rows", () => {
    const aligned = checkToolbarRowHeights([
      { selector: "select#tb-saved", top: 100, left: 0, height: 35 },
      { selector: "button#tb-delete", top: 100, left: 220, height: 35 },
      { selector: "button#wrapped-row", top: 148, left: 0, height: 28 },
    ]);
    expect(aligned.ok).toBe(true);
    expect(aligned.rowsChecked).toBe(1);
    expect(aligned.violations).toEqual([]);
  });

  it("flags sibling controls on the same row differing by > 3px", () => {
    const mismatched = checkToolbarRowHeights([
      { selector: "select#tb-saved", top: 100, left: 0, height: 36 },
      { selector: "button#tb-delete", top: 102, left: 220, height: 28 },
    ]);
    expect(mismatched.ok).toBe(false);
    expect(mismatched.violations).toHaveLength(1);
    expect(mismatched.violations[0].diffPx).toBe(8);
  });
});

describe("checkCrossTabBannerDrift", () => {
  it("passes when breadcrumb and h1 top coordinates match within 1px", () => {
    const res = checkCrossTabBannerDrift([
      { route: "/power/", breadcrumbTop: 120.5, h1Top: 155.09 },
      { route: "/might/", breadcrumbTop: 120.5, h1Top: 155.09 },
      { route: "/guile/", breadcrumbTop: 120.5, h1Top: 155.09 },
      { route: "/champions/", breadcrumbTop: 120.5, h1Top: 155.09 },
    ]);
    expect(res.ok).toBe(true);
    expect(res.breadcrumbDriftPx).toBe(0);
    expect(res.h1DriftPx).toBe(0);
  });

  it("flags breadcrumb or h1 Y-drift exceeding 1px", () => {
    const res = checkCrossTabBannerDrift([
      { route: "/power/", breadcrumbTop: 120.5, h1Top: 155.09 },
      { route: "/champions/", breadcrumbTop: 120.5, h1Top: 144.5 },
    ]);
    expect(res.ok).toBe(false);
    expect(res.reasons).toEqual(["h1-y-drift"]);
    expect(res.h1DriftPx).toBeCloseTo(10.59, 1);
  });
});

describe("checkPaintedInkCentering", () => {
  const bg: [number, number, number] = [245, 240, 232];
  const ink: [number, number, number] = [20, 40, 80];

  it("passes centered icon ink on rectangular and circular buttons", () => {
    const rectBuf = makeRgbaBuffer(24, 24, bg, (x, y) =>
      x >= 8 && x <= 15 && y >= 8 && y <= 15 ? ink : bg,
    );
    const rectCheck = checkPaintedInkCentering(rectBuf, 24, 24, { insetPx: 2 });
    expect(rectCheck.ok).toBe(true);
    expect(rectCheck.dx).toBe(0);
    expect(rectCheck.dy).toBe(0);

    // Circular button with corner shadow outside radius — masked out when isCircle=true
    const circleBuf = makeRgbaBuffer(32, 32, bg, (x, y) => {
      if (x <= 3 && y <= 3) return [0, 0, 0];
      if (x >= 12 && x <= 19 && y >= 12 && y <= 19) return ink;
      return bg;
    });
    const circleCheck = checkPaintedInkCentering(circleBuf, 32, 32, {
      insetPx: 2,
      isCircle: true,
    });
    expect(circleCheck.ok).toBe(true);
    expect(circleCheck.dx).toBe(0);
    expect(circleCheck.dy).toBe(0);
  });

  it("flags off-center painted ink or empty buttons", () => {
    const offCenterBuf = makeRgbaBuffer(24, 24, bg, (x, y) =>
      x >= 6 && x <= 13 && y >= 4 && y <= 11 ? ink : bg,
    );
    const res = checkPaintedInkCentering(offCenterBuf, 24, 24, { insetPx: 2 });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("icon-off-center");
    expect(res.dy).toBeGreaterThan(2);

    const emptyBuf = makeRgbaBuffer(24, 24, bg, () => bg);
    expect(checkPaintedInkCentering(emptyBuf, 24, 24)).toMatchObject({
      ok: false,
      reason: "no-painted-ink",
    });
  });
});

describe("evaluateUxFuzzerBudget", () => {
  it("passes when errors are 0 and warning counts stay within budget", () => {
    const summary = {
      bySeverity: { warn: 12 },
      findings: [
        ...Array.from({ length: 10 }, () => ({
          severity: "warn",
          category: "touch-target-small",
        })),
        ...Array.from({ length: 2 }, () => ({
          severity: "warn",
          category: "missing-active",
        })),
      ],
    };
    const res = evaluateUxFuzzerBudget(summary, {
      warnings: { "missing-active": 5, "touch-target-small": 10 },
    });
    expect(res.passed).toBe(true);
    expect(res.violations).toEqual([]);
    expect(res.reductions).toEqual([
      'Warning category "missing-active" can be tightened: 2 < 5',
    ]);
    expect(collectWarningCounts(summary)).toEqual({
      "missing-active": 2,
      "touch-target-small": 10,
    });
  });

  it("fails on any error or warning category exceeding budget", () => {
    const summary = {
      bySeverity: { error: 1, warn: 12 },
      findings: [
        { severity: "error", category: "broken-svg-use" },
        ...Array.from({ length: 12 }, () => ({
          severity: "warn",
          category: "touch-target-small",
        })),
      ],
    };
    const res = evaluateUxFuzzerBudget(summary, {
      warnings: { "touch-target-small": 10 },
    });
    expect(res.passed).toBe(false);
    expect(res.violations).toEqual([
      "UX fuzzer errors must be 0 (found 1)",
      'Warning category "touch-target-small" exceeded budget: 12 > 10',
    ]);
  });
});

describe("checkNoPillShapedControl", () => {
  it("flags rectangular interactive controls with pill-like corner radii", () => {
    const pill999 = checkNoPillShapedControl({ width: 120, height: 32 }, 999, {
      tagName: "button",
    });
    expect(pill999).toMatchObject({
      ok: false,
      exempt: false,
      reason: "pill-shaped-control",
    });

    const pillObject = checkNoPillShapedControl(
      { width: 96, height: 32 },
      {
        borderTopLeftRadius: "20px",
        borderTopRightRadius: "20px",
        borderBottomRightRadius: "20px",
        borderBottomLeftRadius: "20px",
      },
      { tagName: "a" },
    );
    expect(pillObject).toMatchObject({
      ok: false,
      exempt: false,
      reason: "pill-shaped-control",
      maxCornerRadius: 20,
    });

    const ellipticalHalf = checkNoPillShapedControl(
      { width: 120, height: 32 },
      {
        borderTopLeftRadius: "60px 16px",
        borderTopRightRadius: "60px 16px",
        borderBottomRightRadius: "60px 16px",
        borderBottomLeftRadius: "60px 16px",
      },
      { tagName: "a" },
    );
    expect(ellipticalHalf).toMatchObject({
      ok: false,
      reason: "pill-shaped-control",
    });
  });

  it("passes rectangular controls with normal 4px corner radius", () => {
    const res = checkNoPillShapedControl({ width: 120, height: 32 }, 4, {
      tagName: "button",
    });
    expect(res).toMatchObject({
      ok: true,
      exempt: false,
      reason: null,
      maxCornerRadius: 4,
    });
  });

  it("exempts square/circular icon buttons and radio/checkbox inputs", () => {
    const circleBtn = checkNoPillShapedControl({ width: 40, height: 40 }, 20, {
      tagName: "button",
    });
    expect(circleBtn).toMatchObject({
      ok: true,
      exempt: true,
      reason: "square-or-circle",
    });

    const radioInput = checkNoPillShapedControl(
      { width: 32, height: 16 },
      999,
      { tagName: "input", inputType: "radio" },
    );
    expect(radioInput).toMatchObject({
      ok: true,
      exempt: true,
      reason: "checkbox-or-radio",
    });

    const checkboxInput = checkNoPillShapedControl(
      { width: 32, height: 16 },
      999,
      { tagName: "input", inputType: "checkbox" },
    );
    expect(checkboxInput).toMatchObject({
      ok: true,
      exempt: true,
      reason: "checkbox-or-radio",
    });
  });
});

describe("uniqueWarnings UX fuzzer budget mode", () => {
  it("deduplicates repeated component warnings per (viewport, route, selector)", () => {
    const findings = [
      {
        route: "/power/",
        viewport: "mobile-390",
        category: "touch-target-small",
        severity: "warn",
        selector: "a.sphere-card",
      },
      {
        route: "/power/",
        viewport: "mobile-390",
        category: "touch-target-small",
        severity: "warn",
        selector: "a.sphere-card",
      },
      {
        route: "/power/",
        viewport: "mobile-360",
        category: "touch-target-small",
        severity: "warn",
        selector: "a.sphere-card",
      },
      {
        route: "/power/",
        viewport: "mobile-390",
        category: "missing-hover",
        severity: "warn",
        selector: "button.foo",
      },
    ];

    expect(collectUniqueWarningCounts({ findings })).toEqual({
      "missing-hover": 1,
      "touch-target-small": 2,
    });

    const pass = evaluateUxFuzzerBudget(
      { bySeverity: { error: 0 }, findings },
      {
        warnings: { "missing-hover": 1 },
        uniqueWarnings: { "touch-target-small": 2 },
      },
    );
    expect(pass.passed).toBe(true);
    expect(pass.warningCounts).toEqual({ "missing-hover": 1 });
    expect(pass.uniqueWarningCounts).toEqual({ "touch-target-small": 2 });

    const failNewComponent = evaluateUxFuzzerBudget(
      {
        bySeverity: { error: 0 },
        findings: [
          ...findings,
          {
            route: "/power/",
            viewport: "mobile-390",
            category: "touch-target-small",
            severity: "warn",
            selector: "button.new-tiny",
          },
        ],
      },
      {
        warnings: { "missing-hover": 1 },
        uniqueWarnings: { "touch-target-small": 2 },
      },
    );
    expect(failNewComponent.passed).toBe(false);
    expect(failNewComponent.violations[0]).toContain("touch-target-small");
    expect(failNewComponent.violations[0]).toContain("3 > 2");
  });
});
