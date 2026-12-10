import { describe, expect, it } from "vitest";
import {
  checkControlClipping,
  checkMobileInputFontSize,
  checkReducedMotionSuppression,
  checkTouchTarget,
  checkTransitionPolicy,
  checkViewportOverflow,
  DEFAULT_DIFF_PROPS,
  diffComputedStyles,
  summarizeFindings,
} from "../../scripts/lib/ux-fuzzer-checks.mjs";

describe("diffComputedStyles", () => {
  it("detects target visual changes across interactive pseudo-states", () => {
    const before = {
      target: {
        color: "rgb(28, 28, 28)",
        backgroundColor: "rgb(237, 232, 223)",
      },
    };
    const after = {
      target: {
        color: "rgb(28, 28, 28)",
        backgroundColor: "rgb(220, 210, 195)",
      },
    };
    const result = diffComputedStyles(before, after, DEFAULT_DIFF_PROPS);
    expect(result.changed).toBe(true);
    expect(result.changes).toEqual([
      {
        scope: "target",
        prop: "backgroundColor",
        before: "rgb(237, 232, 223)",
        after: "rgb(220, 210, 195)",
      },
    ]);
  });

  it("detects changes on direct children", () => {
    const before = {
      target: { color: "rgb(0, 0, 0)" },
      children: [{ transform: "none" }],
    };
    const after = {
      target: { color: "rgb(0, 0, 0)" },
      children: [{ transform: "rotate(90deg)" }],
    };
    const diff = diffComputedStyles(before, after, ["color", "transform"]);
    expect(diff.changed).toBe(true);
    expect(diff.changes[0]).toMatchObject({
      scope: "child",
      index: 0,
      prop: "transform",
    });
  });

  it("detects changes on ::before / ::after and reports unchanged when identical", () => {
    const before = {
      target: { color: "rgb(0, 0, 0)" },
      before: { opacity: "0" },
      after: { borderColor: "rgb(0, 0, 0)" },
    };
    const after = {
      ...before,
      before: { opacity: "1" },
      after: { borderColor: "rgb(153, 0, 0)" },
    };
    const pseudoDiff = diffComputedStyles(before, after, [
      "opacity",
      "borderColor",
    ]);
    expect(pseudoDiff.changed).toBe(true);
    expect(pseudoDiff.changes.map((c) => c.scope)).toEqual([
      "::before",
      "::after",
    ]);

    const unchanged = diffComputedStyles(before, before, [
      "color",
      "opacity",
      "borderColor",
    ]);
    expect(unchanged.changed).toBe(false);
    expect(unchanged.changes).toEqual([]);
  });
});

describe("checkTransitionPolicy", () => {
  it("passes explicit non-zero property transitions", () => {
    const res = checkTransitionPolicy({
      transitionProperty: "border-color, color",
      transitionDuration: "0.15s, 150ms",
    });
    expect(res.ok).toBe(true);
    expect(res.reasons).toEqual([]);
    expect(res.maxDurationMs).toBe(150);
  });

  it("flags transition: all when duration > 0", () => {
    const res = checkTransitionPolicy({
      transitionProperty: "all",
      transitionDuration: "0.2s",
    });
    expect(res.ok).toBe(false);
    expect(res.usesTransitionAll).toBe(true);
    expect(res.reasons).toContain("transition-all");
  });

  it("treats browser default (all + 0s) or 0.01ms reduced-motion as missing transition", () => {
    for (const transitionDuration of ["0s", "1e-05s", "0.01ms"]) {
      const res = checkTransitionPolicy({
        transitionProperty: "all",
        transitionDuration,
      });
      expect(res.ok).toBe(false);
      expect(res.usesTransitionAll).toBe(false);
      expect(res.reasons).toEqual(["missing-transition"]);
    }
  });

  it("allows missing transition when expectTransition is false", () => {
    const res = checkTransitionPolicy(
      { transitionProperty: "none", transitionDuration: "0s" },
      { expectTransition: false },
    );
    expect(res.ok).toBe(true);
  });

  it("recognizes explicit transitions declared on direct children (e.g. label.sphere-seg-option > span)", () => {
    const res = checkTransitionPolicy({
      transitionProperty: "all",
      transitionDuration: "0s",
      childTransitions: [
        { transitionProperty: "all", transitionDuration: "0s" },
        {
          transitionProperty: "background-color, color",
          transitionDuration: "0.15s, 0.15s",
        },
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.hasTransition).toBe(true);
    expect(res.usesTransitionAll).toBe(false);
    expect(res.reasons).toEqual([]);
    expect(res.maxDurationMs).toBe(150);

    const childTransitionAll = checkTransitionPolicy(
      { transitionProperty: "none", transitionDuration: "0s" },
      {
        childStyles: [
          { transitionProperty: "all", transitionDuration: "0.2s" },
        ],
      },
    );
    expect(childTransitionAll.ok).toBe(false);
    expect(childTransitionAll.usesTransitionAll).toBe(true);
    expect(childTransitionAll.reasons).toEqual(["transition-all"]);
  });
});

describe("checkReducedMotionSuppression", () => {
  it("allows 0s and 0.01ms suppressed durations", () => {
    expect(
      checkReducedMotionSuppression({
        transitionProperty: "color",
        transitionDuration: "0.01ms",
        animationName: "fadeIn",
        animationDuration: "0.01ms",
      }).ok,
    ).toBe(true);
  });

  it("flags unsuppressed transitions or animations under reduced motion", () => {
    const res = checkReducedMotionSuppression({
      transitionProperty: "transform",
      transitionDuration: "0.2s",
      animationName: "pulse",
      animationDuration: "300ms",
    });
    expect(res.ok).toBe(false);
    expect(res.reasons).toEqual([
      "reduced-motion-transition",
      "reduced-motion-animation",
    ]);
  });
});

describe("checkTouchTarget", () => {
  it("passes controls meeting the 44x44 minimum", () => {
    const res = checkTouchTarget(
      { width: 44, height: 48 },
      { tagName: "button" },
    );
    expect(res.ok).toBe(true);
    expect(res.exempt).toBe(false);
  });

  it("flags undersized buttons and tabs with shortfall details", () => {
    const res = checkTouchTarget(
      { width: 32, height: 32 },
      { tagName: "button" },
    );
    expect(res.ok).toBe(false);
    expect(res.exempt).toBe(false);
    expect(res.reason).toBe("too-small");
    expect(res.shortfall).toEqual({ width: 12, height: 12 });
  });

  it("exempts inline prose links and .talent-tag badges", () => {
    const proseLink = checkTouchTarget(
      { width: 28, height: 18 },
      { tagName: "a", inProse: true, classList: [] },
    );
    expect(proseLink.ok).toBe(true);
    expect(proseLink.exempt).toBe(true);
    expect(proseLink.reason).toBe("inline-prose-link");

    const tagBadge = checkTouchTarget(
      { width: 40, height: 18 },
      { tagName: "a", classList: ["tag-wrapper", "talent-tag"] },
    );
    expect(tagBadge.ok).toBe(true);
    expect(tagBadge.exempt).toBe(true);
    expect(tagBadge.reason).toBe("tag-badge");
  });

  it("does not exempt .btn links even if inside a prose container", () => {
    const btnInProse = checkTouchTarget(
      { width: 36, height: 30 },
      { tagName: "a", inProse: true, classList: ["btn"] },
    );
    expect(btnInProse.ok).toBe(false);
    expect(btnInProse.exempt).toBe(false);
  });
});

describe("checkMobileInputFontSize", () => {
  it("flags < 16px on text inputs, selects, and textareas", () => {
    expect(checkMobileInputFontSize("input", 14, "search").ok).toBe(false);
    expect(checkMobileInputFontSize("select", 13.5).ok).toBe(false);
    expect(checkMobileInputFontSize("textarea", 15).ok).toBe(false);
  });

  it("passes >= 16px inputs and exempts checkboxes/non-inputs", () => {
    expect(checkMobileInputFontSize("input", 16, "text").ok).toBe(true);
    expect(checkMobileInputFontSize("select", 16).ok).toBe(true);
    expect(checkMobileInputFontSize("input", 12, "checkbox").exempt).toBe(true);
    expect(checkMobileInputFontSize("button", 12).exempt).toBe(true);
  });
});

describe("checkViewportOverflow", () => {
  it("detects horizontal overflow when scrollWidth exceeds clientWidth", () => {
    expect(checkViewportOverflow(390, 390)).toEqual({
      ok: true,
      overflowPx: 0,
      scrollWidth: 390,
      clientWidth: 390,
    });
    expect(checkViewportOverflow(418, 390)).toEqual({
      ok: false,
      overflowPx: 28,
      scrollWidth: 418,
      clientWidth: 390,
    });
  });
});

describe("checkControlClipping", () => {
  it("flags horizontal clipping and sticky header overlap", () => {
    const leftClip = checkControlClipping(
      { left: -6, right: 40, top: 80, bottom: 124 },
      390,
      56,
    );
    expect(leftClip.ok).toBe(false);
    expect(leftClip.reasons).toEqual(["clipped-left"]);

    const rightClip = checkControlClipping(
      { left: 350, right: 398, top: 80, bottom: 124 },
      390,
      56,
    );
    expect(rightClip.ok).toBe(false);
    expect(rightClip.reasons).toEqual(["clipped-right"]);

    const stickyOverlap = checkControlClipping(
      { left: 16, right: 120, top: 40, bottom: 84 },
      390,
      56,
    );
    expect(stickyOverlap.ok).toBe(false);
    expect(stickyOverlap.reasons).toEqual(["sticky-overlap"]);
  });

  it("allows controls inside the sticky header and clear controls below it", () => {
    expect(
      checkControlClipping(
        { left: 320, right: 364, top: 10, bottom: 54 },
        390,
        56,
        { insideStickyHeader: true },
      ).ok,
    ).toBe(true);

    expect(
      checkControlClipping(
        { left: 16, right: 140, top: 64, bottom: 108 },
        390,
        56,
      ).ok,
    ).toBe(true);
  });

  it("skips horizontal clipping checks inside intentional horizontal scroll containers while preserving sticky overlap checks", () => {
    const carouselItem = checkControlClipping(
      { left: -40, right: 440, top: 120, bottom: 260 },
      390,
      56,
      { insideHorizontalScroller: true },
    );
    expect(carouselItem.ok).toBe(true);
    expect(carouselItem.clippedLeft).toBe(false);
    expect(carouselItem.clippedRight).toBe(false);
    expect(carouselItem.reasons).toEqual([]);

    const overlappingCarouselItem = checkControlClipping(
      { left: 320, right: 440, top: 30, bottom: 90 },
      390,
      56,
      { insideHorizontalScroller: true },
    );
    expect(overlappingCarouselItem.ok).toBe(false);
    expect(overlappingCarouselItem.reasons).toEqual(["sticky-overlap"]);
  });
});

describe("summarizeFindings", () => {
  it("deterministically groups and sorts findings by route, category, and severity", () => {
    const input = [
      {
        route: "/store/",
        viewport: "mobile-390",
        category: "horizontal-overflow",
        severity: "error",
        selector: "html",
        message: "Overflow 10px",
      },
      {
        route: "/",
        viewport: "desktop",
        category: "missing-hover",
        severity: "warn",
        selector: "button#theme-cycle-btn",
        message: "No hover diff",
      },
      {
        route: "/",
        viewport: "mobile-360",
        category: "touch-target-small",
        severity: "warn",
        selector: "button#theme-cycle-btn",
        message: "32x32",
      },
    ];

    const summary = summarizeFindings(input);
    expect(summary.total).toBe(3);
    expect(summary.bySeverity).toEqual({ error: 1, warn: 2 });
    expect(summary.byCategory).toEqual({
      "horizontal-overflow": 1,
      "missing-hover": 1,
      "touch-target-small": 1,
    });
    expect(Object.keys(summary.byRoute)).toEqual(["/", "/store/"]);
    expect(summary.findings[0].route).toBe("/");
    expect(summary.text).toContain(
      "UX Fuzzer Summary: 3 finding(s) across 2 route(s)",
    );
    expect(summary.text).toContain("/store/: 1 (horizontal-overflow=1)");
  });

  it("handles empty findings cleanly", () => {
    const summary = summarizeFindings([]);
    expect(summary.total).toBe(0);
    expect(summary.text).toContain("No UX fuzzer findings.");
  });
});
