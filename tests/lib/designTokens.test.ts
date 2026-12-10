import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const css = readSrc("src/styles/global.css").replace(/\/\*[\s\S]*?\*\//g, "");
const flatCss = css.replace(/\s+/g, " ").replace(/\( /g, "(");

type Rgb = number[];
type Tokens = Record<string, string>;

function hexToRgb(hex: string): Rgb {
  const raw = hex.slice(1);
  const full = raw.length === 3 ? raw.replace(/./g, "$&$&") : raw;
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const mix = (a: Rgb, share: number, b: Rgb): Rgb =>
  a.map((v, i) => v * share + b[i] * (1 - share));

function hexTokens(selector: RegExp): Tokens {
  const block = css.match(selector)?.[1] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/(--clr-[\w-]+):\s*(#[0-9a-f]{3,6});/gi)].map((m) => [
      m[1],
      m[2],
    ]),
  );
}

const light = hexTokens(/^:root \{([^}]*)\}/m);
const themes: Record<string, Tokens> = {
  light,
  "dark-parchment": {
    ...light,
    ...hexTokens(/^:root\[data-theme="dark-parchment"\] \{([^}]*)\}/m),
  },
  "dark-night": {
    ...light,
    ...hexTokens(/^:root\[data-theme="dark-night"\] \{([^}]*)\}/m),
  },
};
const ACCENTS = ["brand", "power", "might", "guile", "champ"];

// Declaration order in global.css: light base, light adv, dark base, dark adv.
const tierMixes = [
  ...flatCss.matchAll(
    /--clr-tag-tier-(?:base|adv): color-mix\(in srgb, var\(--clr-ns, var\(--clr-brand\)\) (\d+)%, (#[0-9a-f]+|var\(--clr-text\)) \d+%/gi,
  ),
].map((m) => ({ share: Number(m[1]) / 100, other: m[2] }));

function tagColors(tokens: Tokens, accent: Rgb, dark: boolean): Rgb[] {
  const tiers = tierMixes.slice(dark ? 2 : 0, dark ? 4 : 2).map((tier) => {
    const other = tier.other.startsWith("#")
      ? tier.other
      : tokens["--clr-text"];
    return mix(accent, tier.share, hexToRgb(other));
  });
  return [accent, hexToRgb(tokens["--clr-tag-rules"]), ...tiers];
}

// A tag pill is its own colour at 12% over the surface behind it.
function worstPillContrast(tokens: Tokens, color: Rgb): number {
  return Math.min(
    ...["--clr-bg", "--clr-surface"].map((surface) =>
      contrast(color, mix(color, 0.12, hexToRgb(tokens[surface]))),
    ),
  );
}

describe("design tokens and theme contrast", () => {
  it.each(Object.keys(themes))(
    "keeps solid accent buttons readable in the %s theme",
    (name) => {
      const tokens = themes[name];
      for (const fill of ["--clr-champ", "--clr-brand"]) {
        expect(
          contrast(hexToRgb(tokens["--clr-bg"]), hexToRgb(tokens[fill])),
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(Object.keys(themes))(
    "keeps every tag pill tier readable in the %s theme",
    (name) => {
      expect(tierMixes).toHaveLength(4);
      const tokens = themes[name];
      for (const accent of ACCENTS) {
        const rgb = hexToRgb(tokens[`--clr-${accent}`]);
        for (const color of tagColors(tokens, rgb, name !== "light")) {
          expect(worstPillContrast(tokens, color)).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it("pairs accent fills with --clr-bg text, never literal white", () => {
    expect(css).not.toMatch(/[^-]color:\s*(#fff\b|#ffffff\b|white\b)/i);
    expect(readSrc("src/pages/404.astro")).not.toMatch(/color:\s*#fff/i);
  });

  it("wires tier and rules tokens to tag badges", () => {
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
  });

  it("does not reference the removed undefined colour tokens", () => {
    const sources = [
      "src/styles/global.css",
      "src/pages/tags/[tag].astro",
      "src/pages/recent-changes/index.astro",
      "src/components/ArticleTOC.astro",
      "src/components/TableOfContents.astro",
    ].map(readSrc);
    for (const source of sources) {
      expect(source).not.toMatch(/--clr-(link|heading|system)\b/);
    }
  });
});

describe("navigation and layout contracts", () => {
  it("scopes every ArchetypeSwapper TomSelect override to its selector group", () => {
    const swapper = readSrc("src/components/ArchetypeSwapper.astro");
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
    const tabNav = readSrc("src/components/TabNav.astro");
    expect(tabNav).toContain("function currentTab(): string | null");
    expect(tabNav).not.toContain("return 'home';");
  });

  it("toggles carousel arrows by class so the mobile CSS can hide them", () => {
    const carousel = readSrc("src/components/StoreCarousel.astro");
    expect(carousel).not.toContain(".style.display");
    expect(carousel.match(/<button type="button"/g)).toHaveLength(2);
  });

  it("keeps .entry-description off the article layout container", () => {
    const page = readSrc("src/layouts/ArticlePage.astro");
    expect(page).toContain('class="content-body entry-description"');
    expect(page).not.toContain("article-content entry-description");
    expect(page).not.toContain('separator="/"');
  });
});
