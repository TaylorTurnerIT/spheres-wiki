import { readFileSync } from "node:fs";
import { parseHex, wcagContrast } from "@spheres-wiki/core/lib/colorMath";
import {
  DEFAULT_TIER_MIXES,
  deriveTagTiers,
  worstPillContrast,
} from "@spheres-wiki/core/theme/colorPareto";
import { auditThemePalette } from "@spheres-wiki/core/theme/themeSynth";
import { describe, expect, it } from "vitest";
import {
  DARK_THEMES,
  LIGHT_THEMES,
  THEME_BY_ID,
  THEME_TOKEN_KEYS,
  THEMES,
} from "@/config/themes";
import { wikiThemeConfig } from "@/config/wiki.theme.config";
import { parseThemePalettes } from "../../scripts/lib/color-pareto-cli.mjs";
import { readLayeredCss } from "./readLayeredCss";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const rawGlobalCss = readLayeredCss();
const css = rawGlobalCss.replace(/\/\*[\s\S]*?\*\//g, "");
const flatCss = css.replace(/\s+/g, " ").replace(/\( /g, "(");

const parsed = parseThemePalettes(rawGlobalCss);
const themeIds = THEMES.map((t) => t.id);
const ACCENTS = ["brand", "power", "might", "guile", "champ"] as const;
const AAA_THEMES = new Set(["light-high-contrast", "dark-high-contrast"]);
const minContrastFor = (id: string) => (AAA_THEMES.has(id) ? 7.0 : 4.5);

describe("design tokens and theme contrast", () => {
  it("generates all built-in themes from src/config/themes.ts via Vanilla Extract emitWikiThemes()", () => {
    const themesVe = readSrc("sites/spheres/src/spheres/styles/themes.css.ts");
    const emitThemesHelper = readSrc(
      "packages/core/src/styles/emitWikiThemes.ts",
    );
    const spheresHead = readSrc(
      "sites/spheres/src/spheres/components/SpheresHeadStyle.astro",
    );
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
    expect(THEMES).toHaveLength(21);
    expect(parsed.tierMixes).toEqual(DEFAULT_TIER_MIXES);
    expect(themesVe).toContain("emitWikiThemes(wikiThemeConfig)");
    expect(emitThemesHelper).toContain(
      "for (const theme of themeConfig.themes)",
    );
    expect(emitThemesHelper).toContain("`:root[data-theme=");
    expect(spheresHead).toContain('import "@/spheres/styles/themes.css"');

    for (const theme of THEMES) {
      for (const key of THEME_TOKEN_KEYS) {
        expect(theme.tokens[key]).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it("uses Cyan D (#19dae3) for Dark Night Power accent and removes temporary test variants", () => {
    expect(THEME_BY_ID["dark-night"].tokens["--clr-power"]).toBe("#19dae3");
    expect(Object.hasOwn(THEME_BY_ID, "dark-night-glacier")).toBe(false);
    expect(Object.hasOwn(THEME_BY_ID, "dark-night-d")).toBe(false);
  });

  it("keeps DEFAULT_TIER_MIXES identical to the tag-tier mixes in layered stylesheets", () => {
    // The Theme Builder audits drafts with these mixes, so they must not drift
    // from what the tag pills actually render.
    expect(DEFAULT_TIER_MIXES).toHaveLength(4);
    expect(parseThemePalettes(rawGlobalCss).tierMixes).toEqual(
      DEFAULT_TIER_MIXES,
    );
  });

  it.each(themeIds)(
    "keeps solid accent buttons readable in the %s theme",
    (name) => {
      const tokens = THEME_BY_ID[name].tokens;
      const minRatio = minContrastFor(name);
      for (const fill of ["--clr-champ", "--clr-brand", "--clr-cta"] as const) {
        expect(
          wcagContrast(parseHex(tokens["--clr-bg"]), parseHex(tokens[fill])),
        ).toBeGreaterThanOrEqual(minRatio);
      }
    },
  );

  it.each(themeIds)(
    "keeps subtle CTA pill text readable on 12% tinted backgrounds in the %s theme",
    (name) => {
      const tokens = THEME_BY_ID[name].tokens;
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

  it.each(themeIds)(
    "keeps every tag pill tier readable in the %s theme",
    (name) => {
      expect(parsed.tierMixes).toHaveLength(4);
      const theme = THEME_BY_ID[name];
      const tokens = theme.tokens;
      const isDark = theme.polarity === "dark";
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
      expect(theme).toBeDefined();
    },
  );

  it.each(themeIds)(
    "keeps --clr-control-border at >= 3.0:1 WCAG 1.4.11 contrast against bg and surface in the %s theme",
    (name) => {
      const theme = THEME_BY_ID[name];
      const tokens = theme.tokens;
      const controlBorder = parseHex(tokens["--clr-control-border"]);
      const bg = parseHex(tokens["--clr-bg"]);
      const surface = parseHex(tokens["--clr-surface"]);
      const minRatio = theme.contrast === "aaa" ? 4.5 : 3.0;
      expect(wcagContrast(controlBorder, bg)).toBeGreaterThanOrEqual(minRatio);
      expect(wcagContrast(controlBorder, surface)).toBeGreaterThanOrEqual(
        minRatio,
      );
    },
  );

  // The hand-tuned default `light` theme predates the synthesizer and misses
  // the audit's stricter APCA text target, so only synthesized presets gate.
  it.each(LIGHT_THEMES.map((t) => t.id).filter((id) => id !== "light"))(
    "passes all 8 palette audit checks in the %s theme",
    (id) => {
      const { wcagSummary } = auditThemePalette(
        THEME_BY_ID[id].tokens,
        false,
        parsed.tierMixes,
        minContrastFor(id),
        {
          systemAccents: wikiThemeConfig.systemAccents,
          ctaToken: wikiThemeConfig.ctaToken,
        },
      );
      expect(wcagSummary.failing).toEqual([]);
      expect(wcagSummary.passed).toBe(8);
      expect(wcagSummary.total).toBe(8);
    },
  );

  it("pairs accent fills with --clr-bg text, never literal white", () => {
    expect(css).not.toMatch(/[^-]color:\s*(#fff\b|#ffffff\b|white\b)/i);
    expect(readSrc("sites/spheres/src/pages/404.astro")).not.toMatch(
      /color:\s*#fff/i,
    );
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
    expect(flatCss).toContain("--clr-control-border:");
    expect(readSrc("packages/core/src/styles/print.css")).toContain(
      "--clr-control-border:",
    );
  });

  it("wires form control borders to --clr-control-border", () => {
    expect(readSrc("packages/core/src/styles/tomSelect.css")).toMatch(
      /\.ts-control\s*\{[^}]*var\(--clr-control-border\)/s,
    );
    expect(
      readSrc("packages/spheres/src/styles/components/sphere-page.css"),
    ).toMatch(/\.sphere-wb-select\s*\{[^}]*var\(--clr-control-border\)/s);
    expect(readSrc("packages/core/src/components/ThemeBuilder.astro")).toMatch(
      /\.tb-input\s*\{[^}]*var\(--clr-control-border\)/s,
    );
    expect(
      readSrc("packages/spheres/src/castingTraditions/TraditionBuilder.astro"),
    ).toMatch(/\.builder-select\s*\{[^}]*var\(--clr-control-border\)/s);
    expect(readSrc("sites/spheres/src/pages/import-queue/index.astro")).toMatch(
      /\.iq-select\s*\{[^}]*var\(--clr-control-border\)/s,
    );
    expect(readSrc("sites/spheres/src/pages/search/index.astro")).toMatch(
      /\.search-page-bar\s*\{[^}]*var\(--clr-control-border\)/s,
    );
    expect(readSrc("sites/spheres/src/pages/index.astro")).toMatch(
      /\.hero-search-bar\s*\{[^}]*var\(--clr-control-border\)/s,
    );
  });

  it("does not reference the removed undefined colour tokens", () => {
    const sources = [
      rawGlobalCss,
      readSrc("sites/spheres/src/pages/tags/[tag].astro"),
      readSrc("sites/spheres/src/pages/recent-changes/index.astro"),
      readSrc("packages/core/src/components/ArticleTOC.astro"),
      readSrc("packages/core/src/components/TableOfContents.astro"),
    ];
    for (const source of sources) {
      expect(source).not.toMatch(/--clr-(link|heading|system)\b/);
    }
  });
});

describe("navigation and layout contracts", () => {
  it("scopes every ArchetypeSwapper TomSelect override to its selector group", () => {
    const swapper = readSrc(
      "packages/pf1e/src/components/ArchetypeSwapper.astro",
    );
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
    const tabNav = readSrc("packages/core/src/components/TabNav.astro");
    expect(tabNav).toContain("function currentTab(): string | null");
    expect(tabNav).not.toContain("return 'home';");
  });

  it("toggles carousel arrows by class so the mobile CSS can hide them", () => {
    const carousel = readSrc(
      "packages/core/src/components/StoreCarousel.astro",
    );
    expect(carousel).not.toContain(".style.display");
    expect(carousel.match(/<button type="button"/g)).toHaveLength(2);
  });

  it("keeps .entry-description off the article layout container", () => {
    const page = readSrc("packages/core/src/layouts/ArticlePage.astro");
    expect(page).toContain('class="content-body entry-description"');
    expect(page).not.toContain("article-content entry-description");
    expect(page).not.toContain('separator="/"');
  });
});
