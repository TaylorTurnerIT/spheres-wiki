import { readFileSync } from "node:fs";
import {
  formatHex,
  oklchToRgb,
  parseHex,
  rgbToOklch,
  wcagContrast,
} from "@spheres-wiki/core/lib/colorMath";
import { synthesizeTheme } from "@spheres-wiki/core/theme/themeSynth";
import { describe, expect, it } from "vitest";
import { THEME_BY_ID, THEMES } from "@/config/themes";
import {
  deriveHeroLogoVars,
  HERO_LOGO_RECIPES,
  HERO_LOGO_VAR_NAMES,
} from "@/spheres/lib/heroLogoPalette";

const STRICT_HEX_RE = /^#[0-9a-f]{6}$/;

const CONTRAST_PAIRS: readonly (readonly [string, string])[] = [
  ["--hero-p-disc-65", "--hero-p-glow-ring"],
  ["--hero-p-disc-65", "--hero-p-orb"],
  ["--hero-p-disc-65", "--hero-p-ring-100"],
  ["--hero-p-bezel", "--hero-p-glow-ring"],
  ["--hero-m-disc-65", "--hero-m-glow-ring"],
  ["--hero-m-disc-65", "--hero-m-axe-stroke"],
  ["--hero-m-disc-65", "--hero-m-axe-shaft"],
  ["--hero-m-disc-65", "--hero-m-orb"],
  ["--hero-g-disc-65", "--hero-g-glow-ring"],
  ["--hero-g-disc-65", "--hero-g-gem-stroke"],
  ["--hero-g-eye-fill", "--hero-g-eye-stroke"],
  ["--hero-g-eye-fill", "--hero-g-orb"],
  ["--hero-c-disc-65", "--hero-c-glow-ring"],
  ["--hero-c-disc-65", "--hero-c-star-stroke"],
  ["--hero-c-disc-65", "--hero-c-star-0"],
  ["--hero-c-disc-65", "--hero-c-orb"],
];

const AUTHORED_VARS: Record<string, string> = Object.fromEntries(
  Object.values(HERO_LOGO_RECIPES).flatMap((recipe) =>
    Object.entries(recipe.stops).map(([stopKey, hex]) => [
      `--hero-${stopKey}`,
      hex,
    ]),
  ),
);

function assertShadingAndContrastPreserved(
  derived: Record<string, string>,
): void {
  for (const varName of HERO_LOGO_VAR_NAMES) {
    const hex = derived[varName];
    expect(hex, `${varName} must be strict hex`).toMatch(STRICT_HEX_RE);
    const authoredL = rgbToOklch(parseHex(AUTHORED_VARS[varName])).L;
    const derivedL = rgbToOklch(parseHex(hex)).L;
    expect(
      Math.abs(derivedL - authoredL),
      `${varName} OKLCH lightness drift`,
    ).toBeLessThanOrEqual(0.055);
  }

  // Internal tonal spacing (light - dark) must stay tightly preserved even with
  // the gentle polarity lightness lift/deepening.
  for (const [darkVar, lightVar] of CONTRAST_PAIRS) {
    const authoredSpan =
      rgbToOklch(parseHex(AUTHORED_VARS[lightVar])).L -
      rgbToOklch(parseHex(AUTHORED_VARS[darkVar])).L;
    const derivedSpan =
      rgbToOklch(parseHex(derived[lightVar])).L -
      rgbToOklch(parseHex(derived[darkVar])).L;
    expect(
      Math.abs(derivedSpan - authoredSpan),
      `internal OKLCH lightness span drift for ${darkVar} vs ${lightVar}`,
    ).toBeLessThanOrEqual(0.035);

    const authoredRatio = wcagContrast(
      parseHex(AUTHORED_VARS[darkVar]),
      parseHex(AUTHORED_VARS[lightVar]),
    );
    const derivedRatio = wcagContrast(
      parseHex(derived[darkVar]),
      parseHex(derived[lightVar]),
    );
    const relativeDrift =
      Math.abs(derivedRatio - authoredRatio) / authoredRatio;
    expect(
      relativeDrift,
      `contrast drift for ${darkVar} vs ${lightVar}`,
    ).toBeLessThanOrEqual(0.2);
  }
}

function sampleInGamutHex(L: number, C: number, H: number): string {
  let chroma = C;
  while (chroma >= 0) {
    const rgb = oklchToRgb(L, chroma, H);
    if (rgb) return formatHex(rgb);
    chroma -= 0.004;
  }
  return formatHex(oklchToRgb(L, 0, 0) ?? [128, 128, 128]);
}

describe("hero logo palette derivation", () => {
  it("matches every --hero-(p|m|g|c)-* token in HomeHeroArt.astro 1:1", () => {
    const heroArt = readFileSync(
      new URL(
        "../../sites/spheres/src/spheres/components/HomeHeroArt.astro",
        import.meta.url,
      ),
      "utf8",
    );
    const referenced = new Set(
      [...heroArt.matchAll(/--hero-[pmgc]-[a-z0-9-]+/g)].map((m) => m[0]),
    );
    expect([...referenced].sort()).toEqual([...HERO_LOGO_VAR_NAMES].sort());

    const heroThemeCss = readFileSync(
      new URL(
        "../../sites/spheres/src/spheres/styles/heroLogoThemes.css.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(heroThemeCss).toContain("for (const theme of THEMES)");
  });

  it("is deterministic and falls back safely on missing or invalid hex tokens", () => {
    const lightTokens = THEME_BY_ID.light.tokens;
    expect(deriveHeroLogoVars(lightTokens)).toEqual(
      deriveHeroLogoVars(lightTokens),
    );
    expect(deriveHeroLogoVars({})).toEqual(AUTHORED_VARS);
    expect(
      deriveHeroLogoVars({
        "--clr-power": "not-a-hex",
        "--clr-might": "#123",
        "--clr-guile": "rgb(1, 2, 3)",
        "--clr-champ": "",
      }),
    ).toEqual(AUTHORED_VARS);
  });

  it.each(THEMES.map((theme) => theme.id))(
    "preserves shading lightness and internal WCAG contrast in %s",
    (themeId) => {
      const derived = deriveHeroLogoVars(THEME_BY_ID[themeId].tokens);
      assertShadingAndContrastPreserved(derived);
    },
  );

  it("tracks Dark Night and Archives of Nethys Power hues directly without pullback or green drift", () => {
    const darkNight = deriveHeroLogoVars(THEME_BY_ID["dark-night"].tokens);
    const dnDiscH = rgbToOklch(parseHex(darkNight["--hero-p-disc-65"])).H;
    const dnOrbH = rgbToOklch(parseHex(darkNight["--hero-p-orb"])).H;
    const dnRing100H = rgbToOklch(parseHex(darkNight["--hero-p-ring-100"])).H;
    expect(Math.abs(dnDiscH - 200.2)).toBeLessThanOrEqual(2);
    expect(dnOrbH).toBeGreaterThanOrEqual(188);
    expect(dnOrbH).toBeLessThanOrEqual(202);
    expect(dnRing100H).toBeGreaterThanOrEqual(186);

    const aon = deriveHeroLogoVars(THEME_BY_ID["dark-aon"].tokens);
    const aonDiscH = rgbToOklch(parseHex(aon["--hero-p-disc-65"])).H;
    expect(Math.abs(aonDiscH - 218)).toBeLessThanOrEqual(3);
  });

  it("is invariant across a full 360-degree sweep of unseen light and dark hues", () => {
    for (const tokenL of [0.38, 0.78]) {
      for (let hue = 0; hue < 360; hue += 15) {
        const hex = sampleInGamutHex(tokenL, 0.14, hue);
        const derived = deriveHeroLogoVars({
          "--clr-power": hex,
          "--clr-might": hex,
          "--clr-guile": hex,
          "--clr-champ": hex,
        });
        assertShadingAndContrastPreserved(derived);
      }
    }
  });

  it("is invariant across newly synthesized future themes (light/dark, AA/AAA)", () => {
    const specs = [
      {
        polarity: "light" as const,
        surfaceHue: 25,
        brandHue: 210,
        minContrast: 4.5,
      },
      {
        polarity: "dark" as const,
        surfaceHue: 185,
        brandHue: 45,
        minContrast: 4.5,
      },
      {
        polarity: "light" as const,
        surfaceHue: 310,
        brandHue: 120,
        minContrast: 7.0,
      },
      {
        polarity: "dark" as const,
        surfaceHue: 60,
        brandHue: 300,
        minContrast: 7.0,
      },
    ];
    for (const spec of specs) {
      const theme = synthesizeTheme(spec);
      const derived = deriveHeroLogoVars(theme.tokens);
      assertShadingAndContrastPreserved(derived);
    }
  });

  it("handles achromatic and extreme-lightness custom accents without losing shading", () => {
    for (const neutralHex of ["#777777", "#000000", "#ffffff"]) {
      const derived = deriveHeroLogoVars({
        "--clr-power": neutralHex,
        "--clr-might": neutralHex,
        "--clr-guile": neutralHex,
        "--clr-champ": neutralHex,
      });
      assertShadingAndContrastPreserved(derived);
      for (const varName of HERO_LOGO_VAR_NAMES) {
        expect(rgbToOklch(parseHex(derived[varName])).C).toBeLessThan(0.005);
      }
    }
  });
});
