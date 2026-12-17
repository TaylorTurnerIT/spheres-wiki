import "@/styles/layers.css";
import { globalStyle } from "@vanilla-extract/css";
import { THEME_BY_ID, THEMES } from "@/config/themes";
import { wikiThemeConfig } from "@/config/wiki.theme.config";
import { tokensLayer } from "@/core/styles/layers.css";

/**
 * Build-time generated theme stylesheet for Spheres Wiki.
 *
 * Emits the default `:root` light palette, all 21 `:root[data-theme="..."]`
 * preset blocks, and the per-system `--clr-ns` / `--clr-active` scopes inside
 * `@layer tokens` from `src/config/themes.ts` + `src/config/wiki.theme.config.ts`.
 * Zero theme hexes are hand-copied in CSS anymore.
 */
const defaultLight = THEME_BY_ID[wikiThemeConfig.defaultLightTheme];
if (defaultLight) {
  globalStyle(":root", {
    "@layer": {
      [tokensLayer]: {
        colorScheme: "light",
        vars: defaultLight.tokens,
      },
    },
  });
}

for (const theme of THEMES) {
  globalStyle(`:root[data-theme="${theme.id}"]`, {
    "@layer": {
      [tokensLayer]: {
        colorScheme: theme.polarity,
        vars: theme.tokens,
      },
    },
  });
}

for (const accent of wikiThemeConfig.systemAccents) {
  globalStyle(`.${accent.cssKey}`, {
    "@layer": {
      [tokensLayer]: {
        vars: {
          "--clr-ns": `var(${accent.cssVar})`,
        },
      },
    },
  });

  globalStyle(`[data-system="${accent.id}"]`, {
    "@layer": {
      [tokensLayer]: {
        vars: {
          "--clr-active": `var(${accent.cssVar})`,
          "--clr-ns": `var(${accent.cssVar})`,
        },
      },
    },
  });
}
