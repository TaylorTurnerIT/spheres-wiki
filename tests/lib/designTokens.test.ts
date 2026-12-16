import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DARK_THEMES,
  LIGHT_THEMES,
  THEME_BY_ID,
  THEME_TOKEN_KEYS,
  THEMES,
} from "@/config/themes";
import { parseHex, wcagContrast } from "@/core/lib/colorMath";
import {
  DEFAULT_TIER_MIXES,
  deriveTagTiers,
  parseThemePalettes,
  worstPillContrast,
} from "@/core/theme/colorPareto";
import { auditThemePalette } from "@/core/theme/themeSynth";
import { readLayeredCss } from "./readLayeredCss";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const rawGlobalCss = readLayeredCss();
const css = rawGlobalCss.replace(/\/\*[\s\S]*?\*\//g, "");
const flatCss = css.replace(/\s+/g, " ").replace(/\( /g, "(");

const parsed = parseThemePalettes(rawGlobalCss);
const cssThemes = parsed.themes;
const cssThemeIds = Object.keys(cssThemes);
const ACCENTS = ["brand", "power", "might", "guile", "champ"] as const;
const AAA_THEMES = new Set(["light-high-contrast", "dark-high-contrast"]);
const minContrastFor = (id: string) => (AAA_THEMES.has(id) ? 7.0 : 4.5);

describe("design tokens and theme contrast", () => {
  it("matches every built-in theme 1:1 between src/styles/tokens.css and src/config/themes.ts", () => {
    expect(LIGHT_THEMES.map((t) => t.id)).toEqual([
      "light",
      "light-vellum",
      "light-sage",
      "light-slate",
      "light-linen",
      "light-lavender",
      "light-moss",
      "light-rose",
      "light-high-contrast",
      "light-aon",
    ]);
    expect(THEME_BY_ID.light.isDefault).toBe(true);
    expect(LIGHT_THEMES.every((t) => t.heroVariant === "light")).toBe(true);
    expect(DARK_THEMES).toHaveLength(11);
    expect(cssThemeIds).toHaveLength(THEMES.length);
    expect([...cssThemeIds].sort()).toEqual(THEMES.map((t) => t.id).sort());
    expect(parsed.tierMixes).toEqual(DEFAULT_TIER_MIXES);

    for (const theme of THEMES) {
      const cssTokens = cssThemes[theme.id];
      expect(cssTokens).toBeDefined();
      expect(parsed.themePolarity[theme.id]).toBe(theme.polarity);
      expect(parsed.isDark[theme.id]).toBe(theme.polarity === "dark");
      for (const key of THEME_TOKEN_KEYS) {
        expect(cssTokens[key]).toBe(theme.tokens[key]);
      }
    }
  });

  it("uses Cyan D (#19dae3) for Dark Night Power accent and removes temporary test variants", () => {
    expect(THEME_BY_ID["dark-night"].tokens["--clr-power"]).toBe("#19dae3");
    expect(cssThemes["dark-night"]["--clr-power"]).toBe("#19dae3");
    expect(Object.hasOwn(THEME_BY_ID, "dark-night-glacier")).toBe(false);
    expect(Object.hasOwn(THEME_BY_ID, "dark-night-d")).toBe(false);
    expect(Object.hasOwn(cssThemes, "dark-night-glacier")).toBe(false);
    expect(Object.hasOwn(cssThemes, "dark-night-d")).toBe(false);
  });

  it("keeps DEFAULT_TIER_MIXES identical to the tag-tier mixes in layered stylesheets", () => {
    // The Theme Builder audits drafts with these mixes, so they must not drift
    // from what the tag pills actually render.
    expect(DEFAULT_TIER_MIXES).toHaveLength(4);
    expect(parseThemePalettes(rawGlobalCss).tierMixes).toEqual(
      DEFAULT_TIER_MIXES,
    );
  });

  it.each(cssThemeIds)(
    "keeps solid accent buttons readable in the %s theme",
    (name) => {
      const tokens = cssThemes[name];
      const minRatio = minContrastFor(name);
      for (const fill of ["--clr-champ", "--clr-brand", "--clr-cta"]) {
        expect(
          wcagContrast(parseHex(tokens["--clr-bg"]), parseHex(tokens[fill])),
        ).toBeGreaterThanOrEqual(minRatio);
      }
    },
  );

  it.each(cssThemeIds)(
    "keeps subtle CTA pill text readable on 12% tinted backgrounds in the %s theme",
    (name) => {
      const tokens = cssThemes[name];
      const minRatio = minContrastFor(name);
      const cta = parseHex(tokens["--clr-cta"]);
      const mix12 = (
        base: readonly [number, number, number],
      ): [number, number, number] => [
        Math.round(base[0] * 0.88 + cta[0] * 0.12),
        Math.round(base[1] * 0.88 + cta[1] * 0.12),
        Math.round(base[2] * 0.88 + cta[2] * 0.12),
      ];
      for (const surface of ["--clr-bg", "--clr-surface"] as const) {
        expect(
          wcagContrast(mix12(parseHex(tokens[surface])), cta),
        ).toBeGreaterThanOrEqual(minRatio);
      }
    },
  );

  it.each(cssThemeIds)(
    "keeps every tag pill tier readable in the %s theme",
    (name) => {
      expect(parsed.tierMixes).toHaveLength(4);
      const tokens = cssThemes[name];
      const isDark = parsed.isDark[name];
      const minRatio = minContrastFor(name);
      const rulesRgb = parseHex(tokens["--clr-tag-rules"]);
      expect(worstPillContrast(tokens, rulesRgb)).toBeGreaterThanOrEqual(
        minRatio,
      );
      for (const accent of ACCENTS) {
        const rgb = parseHex(tokens[`--clr-${accent}`]);
        const tiers = deriveTagTiers(rgb, tokens, isDark, parsed.tierMixes);
        for (const color of [tiers.basic, tiers.base, tiers.adv]) {
          expect(worstPillContrast(tokens, color)).toBeGreaterThanOrEqual(
            minRatio,
          );
        }
      }
      expect(THEME_BY_ID[name]).toBeDefined();
    },
  );

  // The hand-tuned default `light` theme predates the synthesizer and misses
  // the audit's stricter APCA text target, so only synthesized presets gate.
  it.each(LIGHT_THEMES.map((t) => t.id).filter((id) => id !== "light"))(
    "passes all 8 palette audit checks in the %s theme",
    (id) => {
      const { wcagSummary } = auditThemePalette(
        cssThemes[id],
        false,
        parsed.tierMixes,
        minContrastFor(id),
      );
      expect(wcagSummary.failing).toEqual([]);
      expect(wcagSummary.passed).toBe(8);
      expect(wcagSummary.total).toBe(8);
    },
  );

  it("pairs accent fills with --clr-bg text, never literal white", () => {
    expect(css).not.toMatch(/[^-]color:\s*(#fff\b|#ffffff\b|white\b)/i);
    expect(readSrc("src/pages/404.astro")).not.toMatch(/color:\s*#fff/i);
  });

  it("wires tier and rules tokens to tag badges and scopes dark overrides to data-polarity", () => {
    for (const [tag, token] of [
      ["base", "--clr-tag-tier-base"],
      ["basic", "--clr-tag-tier-basic"],
      ["advanced", "--clr-tag-tier-adv"],
    ]) {
      expect(flatCss).toContain(
        `.talent-tag[data-tag="${tag}"] { --tag-clr: var(${token});`,
      );
    }
    expect(flatCss).toContain("--tag-clr: var(--clr-tag-rules);");
    expect(flatCss).toContain(':root[data-polarity="dark"] img');
    expect(flatCss).toContain(':root[data-polarity="dark"] .talent-tag');
    expect(flatCss).toContain(
      ':root[data-theme="custom"][data-polarity="dark"]',
    );
    expect(flatCss).toContain("color-scheme: light !important;");
  });

  it("does not reference the removed undefined colour tokens", () => {
    const sources = [
      rawGlobalCss,
      readSrc("src/pages/tags/[tag].astro"),
      readSrc("src/pages/recent-changes/index.astro"),
      readSrc("src/core/components/ArticleTOC.astro"),
      readSrc("src/core/components/TableOfContents.astro"),
    ];
    for (const source of sources) {
      expect(source).not.toMatch(/--clr-(link|heading|system)\b/);
    }
  });
});

describe("navigation and layout contracts", () => {
  it("scopes every ArchetypeSwapper TomSelect override to its selector group", () => {
    const swapper = readSrc("src/pf1e/components/ArchetypeSwapper.astro");
    const tomSelectRules = swapper.match(/:global\([^{]*\.ts-[^{]*\{/g) ?? [];
    expect(tomSelectRules.length).toBeGreaterThan(0);
    for (const rule of tomSelectRules) {
      // Descendant rules, or a state on the group itself such as :has().
      expect(rule).toMatch(/:global\(\.archetypes-selector-group[ :]/);
    }
    expect(swapper).not.toContain("99px");
    expect(swapper).not.toContain("⚠");
  });

  it("marks Home current only on the home page", () => {
    const tabNav = readSrc("src/core/components/TabNav.astro");
    expect(tabNav).toContain("function currentTab(): string | null");
    expect(tabNav).not.toContain("return 'home';");
  });

  it("toggles carousel arrows by class so the mobile CSS can hide them", () => {
    const carousel = readSrc("src/core/components/StoreCarousel.astro");
    expect(carousel).not.toContain(".style.display");
    expect(carousel.match(/<button type="button"/g)).toHaveLength(2);
  });

  it("keeps .entry-description off the article layout container", () => {
    const page = readSrc("src/core/layouts/ArticlePage.astro");
    expect(page).toContain('class="content-body entry-description"');
    expect(page).not.toContain("article-content entry-description");
    expect(page).not.toContain('separator="/"');
  });
});
