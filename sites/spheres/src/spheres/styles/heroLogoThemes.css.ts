import "@spheres-wiki/core/styles/layers.css";
import { tokensLayer } from "@spheres-wiki/core/styles/cascadeLayers.css";
import { globalStyle } from "@vanilla-extract/css";
import { THEME_BY_ID, THEMES } from "@/config/themes";
import { wikiThemeConfig } from "@/config/wiki.theme.config";
import { deriveHeroLogoVars } from "@/spheres/lib/heroLogoPalette";

/**
 * Build-time generated hero-logo color tokens for `HomeHeroArt.astro`.
 *
 * Scoped to `.hero-art` and imported only by `HomeHeroArt.astro`, so non-home
 * pages ship zero extra CSS bytes. Iterates `THEMES` directly so every future
 * theme preset automatically receives contrast-preserving hero emblem colors.
 */
const defaultLight = THEME_BY_ID[wikiThemeConfig.defaultLightTheme];
if (defaultLight) {
  globalStyle(".hero-art", {
    "@layer": {
      [tokensLayer]: {
        vars: deriveHeroLogoVars(defaultLight.tokens),
      },
    },
  });
}

for (const theme of THEMES) {
  globalStyle(`:root[data-theme="${theme.id}"] .hero-art`, {
    "@layer": {
      [tokensLayer]: {
        vars: deriveHeroLogoVars(theme.tokens),
      },
    },
  });
}
