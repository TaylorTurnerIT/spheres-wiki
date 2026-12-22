import {
  apcaContrast,
  apcaLuminance,
  CVD_MATRICES,
  type CvdType,
  deltaE2000,
  formatHex,
  hueDistance,
  linearToSrgb,
  mixSrgb,
  oklchToRgb,
  parseHex,
  type RgbTuple,
  relativeLuminance,
  rgbToLab,
  rgbToOklch,
  simulateCvd,
  srgbToLinear,
  wcagContrast,
} from "@spheres-wiki/core/lib/colorMath";
import {
  deriveTagTiers,
  passesWcagGate,
  worstPillContrast,
} from "@spheres-wiki/core/theme/colorPareto";
import {
  auditThemePalette,
  formatThemeCss,
  synthesizeNeutrals,
  synthesizeTheme,
} from "@spheres-wiki/core/theme/themeSynth";
import { describe, expect, it } from "vitest";
import {
  THEME_BY_ID,
  THEME_RECIPES,
  THEME_TOKEN_KEYS,
  THEMES,
} from "@/config/themes";
import { wikiThemeConfig } from "@/config/wiki.theme.config";
import {
  buildEvaluationContext,
  computeParetoFrontier,
  defaultObjectives,
  evaluateCandidate,
  findDominators,
  parseThemePalettes,
  rankFrontierKnees,
  sweepAccentPareto,
} from "../../scripts/lib/color-pareto-cli.mjs";
import { renderThemePreviewHtml } from "../../scripts/lib/theme-preview-html.mjs";
import { readLayeredCss } from "./readLayeredCss";

const GENERATED_THEME_CSS = [
  ...THEMES.map((theme) => {
    const body = Object.entries(theme.tokens)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join("\n");
    const prefix = theme.isDefault ? `:root {\n${body}\n}\n` : "";
    return `${prefix}:root[data-theme="${theme.id}"] {\n  color-scheme: ${theme.polarity};\n${body}\n}`;
  }),
  readLayeredCss(),
].join("\n");
const GLOBAL_CSS = GENERATED_THEME_CSS;

describe("colorMath.ts", () => {
  it("parses 3- and 6-digit hex colors and formats normalized #rrggbb", () => {
    expect(parseHex("#0f8")).toEqual([0, 255, 136]);
    expect(parseHex("#6DCBF2")).toEqual([109, 203, 242]);
    expect(formatHex([109, 203, 242])).toBe("#6dcbf2");
    expect(() => parseHex("not-a-color")).toThrow();
  });

  it("round-trips sRGB/linear transfer functions and computes WCAG 2.1 contrast", () => {
    for (const v of [0, 10, 64, 128, 200, 255]) {
      expect(linearToSrgb(srgbToLinear(v))).toBeCloseTo(v, 5);
    }
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 6);
    expect(wcagContrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(mixSrgb([100, 200, 50], 0.5, [200, 100, 150])).toEqual([
      150, 150, 100,
    ]);
  });

  it("matches Sharma et al. CIEDE2000 reference value", () => {
    const de = deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]);
    expect(de).toBeCloseTo(2.0425, 4);
    expect(deltaE2000(rgbToLab([120, 80, 200]), rgbToLab([120, 80, 200]))).toBe(
      0,
    );
  });

  it("matches APCA 0.0.98G-4g reference values", () => {
    expect(apcaLuminance([255, 255, 255])).toBeCloseTo(1, 5);
    expect(apcaLuminance([0, 0, 0])).toBeGreaterThan(0);
    expect(apcaContrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(-107.88, 2);
    expect(apcaContrast([136, 136, 136], [255, 255, 255])).toBeCloseTo(
      63.06,
      2,
    );
  });

  it("round-trips OKLCH within sRGB gamut and returns null out of gamut", () => {
    for (const hex of ["#6dcbf2", "#f0934e", "#c09bf5", "#6fd27d", "#174b93"]) {
      const rgb = parseHex(hex);
      const { L, C, H } = rgbToOklch(rgb);
      const back = oklchToRgb(L, C, H);
      expect(back).not.toBeNull();
      expect(back).toEqual(rgb);
    }
    expect(oklchToRgb(0.85, 0.4, 145)).toBeNull();
    expect(oklchToRgb(0.1, 0.35, 260)).toBeNull();
  });

  it("preserves neutral grays under Machado 2009 CVD matrices and measures hue arcs", () => {
    expect(Object.keys(CVD_MATRICES)).toEqual([
      "protanopia",
      "deuteranopia",
      "tritanopia",
    ]);
    for (const gray of [0, 64, 128, 192, 255]) {
      const rgb: RgbTuple = [gray, gray, gray];
      for (const type of Object.keys(CVD_MATRICES) as CvdType[]) {
        const sim = simulateCvd(rgb, type);
        expect(sim[0]).toBeCloseTo(gray, 2);
        expect(sim[1]).toBeCloseTo(gray, 2);
        expect(sim[2]).toBeCloseTo(gray, 2);
      }
    }
    const redSim = simulateCvd([240, 40, 40], "protanopia");
    expect(redSim[0]).toBeLessThan(180);
    expect(hueDistance(350, 10)).toBeCloseTo(20, 6);
    expect(hueDistance(10, 190)).toBeCloseTo(180, 6);
  });
});

describe("colorPareto.ts", () => {
  it("parses every theme and four tag-tier mixes from layered site CSS", () => {
    const { themes, themePolarity, isDark, tierMixes } =
      parseThemePalettes(GLOBAL_CSS);
    expect(Object.keys(themes)).toEqual(THEMES.map((t) => t.id));
    for (const theme of THEMES) {
      expect(themePolarity[theme.id]).toBe(theme.polarity);
      expect(isDark[theme.id]).toBe(theme.polarity === "dark");
    }
    expect(tierMixes).toHaveLength(4);
    expect(themes["dark-night"]["--clr-bg"]).toBe("#131a2b");
    expect(themes["dark-night"]["--clr-power"]).toBe("#19dae3");
    const tiers = deriveTagTiers(
      parseHex("#6dcbf2"),
      themes["dark-night"],
      true,
      tierMixes,
    );
    expect(
      worstPillContrast(themes["dark-night"], tiers.basic),
    ).toBeGreaterThan(4.5);
    expect(
      passesWcagGate(
        parseHex("#6dcbf2"),
        themes["dark-night"],
        true,
        tierMixes,
      ),
    ).toBe(true);
  });

  it("auto-discovers custom light and dark :root[data-theme] blocks with accurate polarity", () => {
    const syntheticCss = `
:root {
  --clr-bg: #e3ddd6;
  --clr-surface: #ede8df;
  --clr-text: #1c1c1c;
  --clr-brand: #990000;
  --clr-power: #174b93;
  --clr-might: #8f2d00;
  --clr-guile: #5a2d96;
  --clr-champ: #165a1c;
}
:root[data-theme="light-vellum"] {
  color-scheme: light;
  --clr-bg: #e5dfd6;
  --clr-surface: #f1ebe1;
  --clr-brand: #7d0419;
}
:root[data-theme="dark-forest"] {
  color-scheme: dark;
  --clr-bg: #0d1b14;
  --clr-surface: #17261f;
  --clr-text: #dde6df;
  --clr-brand: #deac27;
}
@media print {
  :root[data-theme="dark-forest"] {
    color-scheme: light;
    --clr-bg: #ffffff;
  }
}
`;
    const parsed = parseThemePalettes(syntheticCss);
    expect(Object.keys(parsed.themes)).toEqual([
      "light",
      "light-vellum",
      "dark-forest",
    ]);
    expect(parsed.themePolarity["light-vellum"]).toBe("light");
    expect(parsed.isDark["light-vellum"]).toBe(false);
    expect(parsed.themes["light-vellum"]["--clr-power"]).toBe("#174b93");
    expect(parsed.themes["light-vellum"]["--clr-brand"]).toBe("#7d0419");

    expect(parsed.themePolarity["dark-forest"]).toBe("dark");
    expect(parsed.isDark["dark-forest"]).toBe(true);
    expect(parsed.themes["dark-forest"]["--clr-bg"]).toBe("#0d1b14");

    const vellumCtx = buildEvaluationContext(syntheticCss, {
      theme: "light-vellum",
      token: "power",
    });
    const forestCtx = buildEvaluationContext(syntheticCss, {
      theme: "dark-forest",
      token: "power",
    });
    expect(vellumCtx.isDark).toBe(false);
    expect(forestCtx.isDark).toBe(true);
  });

  it("matches verified dark-night --clr-power metrics for #6dcbf2", () => {
    const context = buildEvaluationContext(GLOBAL_CSS, {
      theme: "dark-night",
      token: "power",
      complementToken: "might",
    });
    const m = evaluateCandidate("#6dcbf2", context);
    expect(m.passesWcag).toBe(true);
    expect(m.wcagBg).toBeCloseTo(9.48, 2);
    expect(m.wcagSurface).toBeCloseTo(7.91, 2);
    expect(m.apcaSurface).toBeCloseTo(64.7, 1);
    expect(m.deBrand).toBeCloseTo(15.7, 1);
    expect(m.worstCvdDe).toBeCloseTo(4.8, 1);
    expect(m.harm).toBeCloseTo(7.7, 1);
    expect(defaultObjectives(context).map((o) => o.name)).toContain("harmony");
  });

  it("computes exact Pareto frontier, knee rankings, and dominators", () => {
    const points = [
      { id: "a", x: 10, y: 2 },
      { id: "b", x: 6, y: 6 },
      { id: "c", x: 2, y: 10 },
      { id: "dom", x: 5, y: 5 },
    ];
    const objs = [
      { name: "x", get: (p: { x: number }) => p.x },
      { name: "y", get: (p: { y: number }) => p.y },
    ];
    const frontier = computeParetoFrontier(points, objs);
    expect(frontier.map((p) => p.id).sort()).toEqual(["a", "b", "c"]);

    const ranked = rankFrontierKnees(frontier, objs);
    expect(ranked.byMaxMin[0].item.id).toBe("b");
    expect(ranked.byIdealDist[0].item.id).toBe("b");
    expect(ranked.extremes.x.item.id).toBe("a");
    expect(ranked.extremes.y.item.id).toBe("c");

    const doms = findDominators(points[3], frontier, objs);
    expect(doms.map((d) => d.id)).toEqual(["b"]);
  });

  it("runs a coarse OKLCH Pareto sweep and evaluates extra hexes", () => {
    const result = sweepAccentPareto(GLOBAL_CSS, {
      theme: "dark-night",
      token: "power",
      complementToken: "might",
      hueMin: 210,
      hueMax: 245,
      chromaMin: 0.09,
      chromaMax: 0.14,
      lightnessMin: 0.72,
      lightnessMax: 0.82,
      lStep: 0.04,
      cStep: 0.025,
      hStep: 10,
      extraHexes: ["#6dcbf2", "#62c9e8"],
    });
    expect(result.counts.feasible).toBeGreaterThan(0);
    expect(result.counts.frontierSize).toBeGreaterThan(0);
    expect(result.knees.length).toBe(result.counts.frontierSize);
    expect(result.extras).toHaveLength(2);
    expect(result.extras.every((ex) => ex.passesWcag)).toBe(true);
  });
});

describe("themeSynth.ts", () => {
  const { tierMixes } = parseThemePalettes(GLOBAL_CSS);

  it("synthesizes accessible light and dark neutrals with elevation and high text contrast", () => {
    for (const polarity of ["light", "dark"] as const) {
      const neutrals = synthesizeNeutrals({
        polarity,
        surfaceHue: polarity === "light" ? 80 : 245,
        surfaceChroma: 0.014,
      });
      const bg = parseHex(neutrals["--clr-bg"]);
      const surface = parseHex(neutrals["--clr-surface"]);
      const text = parseHex(neutrals["--clr-text"]);
      const muted = parseHex(neutrals["--clr-muted"]);
      const border = parseHex(neutrals["--clr-border"]);
      const controlBorder = parseHex(neutrals["--clr-control-border"]);

      expect(
        Math.abs(rgbToOklch(surface).L - rgbToOklch(bg).L),
      ).toBeGreaterThan(0.02);
      expect(
        Math.min(wcagContrast(text, bg), wcagContrast(text, surface)),
      ).toBeGreaterThanOrEqual(10);
      expect(
        Math.min(
          Math.abs(apcaContrast(text, bg)),
          Math.abs(apcaContrast(text, surface)),
        ),
      ).toBeGreaterThanOrEqual(85);
      expect(
        Math.min(wcagContrast(muted, bg), wcagContrast(muted, surface)),
      ).toBeGreaterThanOrEqual(5);
      expect(wcagContrast(border, surface)).toBeGreaterThanOrEqual(1.4);
      expect(
        Math.min(
          wcagContrast(controlBorder, bg),
          wcagContrast(controlBorder, surface),
        ),
      ).toBeGreaterThanOrEqual(3.0);
    }
  });

  it("synthesizes every built-in starter theme recipe passing 100% WCAG, separation, and registry parity", () => {
    const accentConfig = {
      systemAccents: wikiThemeConfig.systemAccents,
      ctaToken: wikiThemeConfig.ctaToken,
    };
    expect(THEME_RECIPES.map((r) => r.id)).toEqual([
      "light-vellum",
      "light-sage",
      "light-slate",
      "light-linen",
      "light-lavender",
      "light-moss",
      "light-rose",
      "light-high-contrast",
      "light-aon",
      "dark-obsidian",
      "dark-forest",
      "dark-plum",
      "dark-high-contrast",
      "dark-aon",
      "dark-orc",
    ]);
    const themes = THEME_RECIPES.map((recipe) =>
      synthesizeTheme(recipe, tierMixes, accentConfig),
    );

    for (const theme of themes) {
      const { audit, tokens } = theme;
      expect(audit.wcagSummary.allPass).toBe(true);
      expect(audit.wcagSummary.accentMinWcag).toBeGreaterThanOrEqual(
        theme.minContrast,
      );
      expect(audit.pairwiseDe.weakestPair.deltaE).toBeGreaterThanOrEqual(15);
      expect(audit.cvd.worstOverall.deltaE).toBeGreaterThanOrEqual(2.0);

      // Registry entry must match synthesized tokens 1:1
      const registered = THEME_BY_ID[theme.id];
      expect(registered).toBeDefined();
      for (const key of THEME_TOKEN_KEYS) {
        expect(registered.tokens[key]).toBe(tokens[key]);
      }

      const reAudit = auditThemePalette(
        { ...tokens },
        theme.polarity === "dark",
        tierMixes,
        theme.minContrast,
        accentConfig,
      );
      expect(reAudit.wcagSummary.allPass).toBe(true);

      const css = formatThemeCss(theme, accentConfig);
      expect(css).toContain(`:root[data-theme="${theme.id}"]`);
      expect(css).toContain(`color-scheme: ${theme.polarity};`);
      expect(css).toContain(`--clr-brand: ${tokens["--clr-brand"]};`);
      expect(css).toContain(`--clr-power: ${tokens["--clr-power"]};`);
    }

    for (const id of ["light-high-contrast", "dark-high-contrast"]) {
      const highContrast = themes.find((t) => t.id === id);
      expect(
        highContrast?.audit.wcagSummary.accentMinWcag,
      ).toBeGreaterThanOrEqual(7.0);
    }

    const aon = themes.find((t) => t.id === "dark-aon");
    expect(aon).toBeDefined();
    expect(aon?.audit.wcagSummary.allPass).toBe(true);
    expect(aon?.audit.pairwiseDe.weakestPair.deltaE).toBeGreaterThanOrEqual(18);
    expect(aon?.audit.cvd.worstOverall.deltaE).toBeGreaterThanOrEqual(4.0);
    expect(aon?.audit.pairwiseDe.matrix.brand.might).toBeGreaterThanOrEqual(18);
    expect(
      aon?.audit.pairwiseDe.matrix.brand["tag-rules"],
    ).toBeGreaterThanOrEqual(18);

    const orc = themes.find((t) => t.id === "dark-orc");
    expect(orc).toBeDefined();
    expect(orc?.audit.wcagSummary.allPass).toBe(true);
    expect(orc?.audit.pairwiseDe.matrix.brand.champ).toBeGreaterThanOrEqual(16);

    const html = renderThemePreviewHtml(themes, accentConfig);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Ivory Vellum");
    expect(html).toContain("High-Contrast Ink");
    expect(html).toContain("Archives of Nethys");
    expect(html).toContain("Orchives");
    expect(html).toContain('data-polarity="light"');
    expect(html).toContain('data-polarity="dark"');
    expect(html).toContain('.theme-card[data-polarity="dark"] .pill-base');
    expect(html).not.toContain("--tier-base:");
    expect(html).not.toMatch(/https?:\/\//i);
  });

  it("clamps unbounded chroma, lightness, and contrast inputs without hanging", () => {
    const neutrals = synthesizeNeutrals({
      polarity: "dark",
      surfaceHue: 1e9,
      surfaceChroma: 1e9,
      bgLightness: 1e9,
      minContrast: 999,
    });
    expect(neutrals["--clr-bg"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(neutrals["--clr-text"]).toMatch(/^#[0-9a-f]{6}$/);
  });
});
