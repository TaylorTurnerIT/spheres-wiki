import { DEFAULT_TIER_MIXES } from "@spheres-wiki/core/theme/colorPareto";
import {
  type AccentSynthesisConfig,
  auditThemePalette,
  formatThemeCss,
  synthesizeTheme,
} from "@spheres-wiki/core/theme/themeSynth";
import { describe, expect, it } from "vitest";
import { wikiThemeConfig } from "@/config/wiki.theme.config";

const KINETICIST_2_CONFIG: AccentSynthesisConfig = {
  systemAccents: [
    {
      cssKey: "fire",
      cssVar: "--clr-fire",
      hueWindow: { light: [25, 48], dark: [30, 52], target: 36 },
    },
    {
      cssKey: "water",
      cssVar: "--clr-water",
      linkedToken: "--clr-cta",
      hueWindow: { light: [215, 245], dark: [210, 240], target: 228 },
    },
  ],
};

const KINETICIST_8_CONFIG: AccentSynthesisConfig = {
  systemAccents: [
    { cssKey: "aether", cssVar: "--clr-aether" },
    { cssKey: "air", cssVar: "--clr-air" },
    { cssKey: "earth", cssVar: "--clr-earth" },
    { cssKey: "fire", cssVar: "--clr-fire" },
    { cssKey: "void", cssVar: "--clr-void" },
    { cssKey: "water", cssVar: "--clr-water" },
    { cssKey: "wood", cssVar: "--clr-wood", linkedToken: "--clr-cta" },
    { cssKey: "light", cssVar: "--clr-light" },
  ],
};

const ZERO_ACCENT_CONFIG: AccentSynthesisConfig = {
  systemAccents: [],
};

describe("N-accent theme synthesis & auditing (Gate C1)", () => {
  it("synthesizes and audits cleanly with N = 0 system accents (no NaN/Infinity)", () => {
    for (const polarity of ["light", "dark"] as const) {
      const result = synthesizeTheme(
        {
          id: `zero-${polarity}`,
          polarity,
          surfaceHue: 75,
          brandHue: 22,
          minContrast: 4.5,
        },
        DEFAULT_TIER_MIXES,
        ZERO_ACCENT_CONFIG,
      );
      expect(result.audit.wcagSummary.allPass).toBe(true);
      expect(result.audit.wcagSummary.total).toBe(4); // brand + tag-rules + text + muted
      expect(result.tokens["--clr-cta"]).toBe(result.tokens["--clr-brand"]);
      expect(Number.isFinite(result.audit.systemSpread.lSpread)).toBe(true);
      expect(Number.isFinite(result.audit.systemSpread.meanL)).toBe(true);
      expect(result.audit.systemSpread.lSpread).toBe(0);
      const css = formatThemeCss(result, ZERO_ACCENT_CONFIG);
      expect(css).not.toContain("--clr-power");
      expect(css).toContain("--clr-brand:");
    }
  });

  it("synthesizes and audits cleanly with N = 2 partner accents (fire + water)", () => {
    const result = synthesizeTheme(
      {
        id: "kineticist-dark",
        polarity: "dark",
        surfaceHue: 240,
        brandHue: 18,
        minContrast: 4.5,
      },
      DEFAULT_TIER_MIXES,
      KINETICIST_2_CONFIG,
    );
    expect(result.audit.wcagSummary.allPass).toBe(true);
    expect(result.audit.wcagSummary.total).toBe(6); // brand + fire + water + tag-rules + text + muted
    expect(result.tokens["--clr-fire"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(result.tokens["--clr-water"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(result.tokens["--clr-cta"]).toBe(result.tokens["--clr-water"]);
    expect(result.tokens["--clr-power"]).toBeUndefined();

    const standaloneAudit = auditThemePalette(
      { ...result.tokens },
      true,
      DEFAULT_TIER_MIXES,
      4.5,
      KINETICIST_2_CONFIG,
    );
    expect(standaloneAudit.wcagSummary.allPass).toBe(true);
  });

  it("synthesizes and audits cleanly with N = 4 Spheres accents via wikiThemeConfig", () => {
    const result = synthesizeTheme(
      {
        id: "spheres-light",
        polarity: "light",
        surfaceHue: 78,
        brandHue: 22,
        minContrast: 4.5,
      },
      DEFAULT_TIER_MIXES,
      {
        systemAccents: wikiThemeConfig.systemAccents,
        ctaToken: wikiThemeConfig.ctaToken,
      },
    );
    expect(result.audit.wcagSummary.allPass).toBe(true);
    expect(result.audit.wcagSummary.total).toBe(8);
    expect(result.tokens["--clr-cta"]).toBe(result.tokens["--clr-champ"]);
  });

  it("synthesizes and audits cleanly with N = 8 partner accents using auto-spaced hue windows", () => {
    const result = synthesizeTheme(
      {
        id: "kineticist-8-light",
        polarity: "light",
        surfaceHue: 70,
        brandHue: 12,
        minContrast: 4.5,
      },
      DEFAULT_TIER_MIXES,
      KINETICIST_8_CONFIG,
    );
    expect(result.audit.wcagSummary.allPass).toBe(true);
    expect(result.audit.wcagSummary.total).toBe(12); // brand + 8 elements + tag-rules + text + muted
    expect(result.tokens["--clr-cta"]).toBe(result.tokens["--clr-wood"]);
    const css = formatThemeCss(result, KINETICIST_8_CONFIG);
    for (const key of [
      "aether",
      "air",
      "earth",
      "fire",
      "void",
      "water",
      "wood",
      "light",
    ]) {
      expect(result.tokens[`--clr-${key}`]).toMatch(/^#[0-9a-f]{6}$/);
      expect(css).toContain(`--clr-${key}:`);
    }
  });
});
