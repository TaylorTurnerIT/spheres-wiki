import { entryCardRecipe } from "@spheres-wiki/core/styles/entryCard.recipes.css";
import {
  coreColorVars,
  themeVars,
} from "@spheres-wiki/core/styles/themeContract.css";
import { describe, expect, it } from "vitest";
import { wikiThemeConfig } from "@/config/wiki.theme.config";
import { verifyCompiledThemeCss } from "../../scripts/lib/compiled-theme-check.mjs";

function synthesizeCompiledCss(): string {
  const themeRules = wikiThemeConfig.themes.map((t) => {
    const vars = Object.entries(t.tokens)
      .map(([k, v]) => `${k}:${v}`)
      .join(";");
    return `:root[data-theme="${t.id}"]{color-scheme:${t.polarity};${vars}}`;
  });
  const systemRules = wikiThemeConfig.systemAccents.flatMap((a) => [
    `.${a.cssKey}{--clr-ns:var(${a.cssVar})}`,
    `[data-system="${a.id}"]{--clr-active:var(${a.cssVar});--clr-ns:var(${a.cssVar})}`,
  ]);
  const tierRules = [
    ".talent-tag{--clr-tag-tier-base:color-mix(in srgb,var(--clr-ns) 55%,#000 45%);--clr-tag-tier-adv:color-mix(in srgb,var(--clr-ns) 60%,#152 40%)}",
    ':root[data-polarity="dark"] .talent-tag{--clr-tag-tier-base:color-mix(in srgb,var(--clr-ns) 55%,var(--clr-text) 45%);--clr-tag-tier-adv:color-mix(in srgb,var(--clr-ns) 70%,#cfe8d8 30%)}',
  ];
  return [...themeRules, ...systemRules, ...tierRules].join("\n");
}

describe("Vanilla Extract token contract and post-build compiled theme verifier (Gate C4)", () => {
  it("maps coreColorVars and themeVars 1:1 to exact unhashed CSS custom properties", () => {
    expect(coreColorVars.bg).toBe("var(--clr-bg)");
    expect(coreColorVars.surface).toBe("var(--clr-surface)");
    expect(coreColorVars.controlBorder).toBe("var(--clr-control-border)");
    expect(coreColorVars.tagRules).toBe("var(--clr-tag-rules)");
    expect(themeVars.color.controlBorder).toBe("var(--clr-control-border)");
    expect(themeVars.color.active).toBe("var(--clr-active)");
    expect(themeVars.font.display).toBe("var(--font-display)");
    expect(themeVars.fontSize["3xs"]).toBe("var(--fs-3xs)");
    expect(themeVars.space[4]).toBe("var(--sp-4)");
    expect(themeVars.radius.default).toBe("var(--radius)");
    expect(themeVars.radius.pill).toBe("var(--radius-pill)");
    expect(themeVars.z.header).toBe("var(--z-header)");
    expect(themeVars.shadow.floating).toBe("var(--shadow-floating)");
  });

  it("evaluates SSR-only entryCardRecipe variants cleanly in Vitest", () => {
    const defaultClass = entryCardRecipe();
    const collapsibleClass = entryCardRecipe({ collapsible: true });
    expect(typeof defaultClass).toBe("string");
    expect(defaultClass.length).toBeGreaterThan(0);
    expect(typeof collapsibleClass).toBe("string");
    expect(collapsibleClass.length).toBeGreaterThan(0);
  });

  it("passes verifyCompiledThemeCss when all 21 themes, system accents, and tier mixes are present", () => {
    const res = verifyCompiledThemeCss(
      wikiThemeConfig,
      synthesizeCompiledCss(),
    );
    expect(res.passed).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.verifiedThemes).toBe(wikiThemeConfig.themes.length);
  });

  it("fails verifyCompiledThemeCss on missing themes, drifted hexes, or undefined legacy color tokens", () => {
    const broken = synthesizeCompiledCss()
      .replace("#19dae3", "#000000")
      .concat("\n.bad{color:var(--clr-link)}");
    const res = verifyCompiledThemeCss(wikiThemeConfig, broken);
    expect(res.passed).toBe(false);
    expect(res.errors.some((e) => e.includes("dark-night"))).toBe(true);
    expect(res.errors.some((e) => e.includes("--clr-link"))).toBe(true);
  });
});
