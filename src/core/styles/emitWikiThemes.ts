import { globalStyle } from "@vanilla-extract/css";
import type { WikiThemeConfig } from "@/core/contracts/wikiConfig";
import { tokensLayer } from "@/core/styles/layers.css";

/**
 * Emit `:root` default light palette, `:root[data-theme="..."]` presets,
 * and per-system `.cssKey` / `[data-system="..."]` accent scopes inside
 * `@layer tokens` from a site's `WikiThemeConfig`.
 */
export function emitWikiThemes(
  themeConfig: Pick<
    WikiThemeConfig,
    "defaultLightTheme" | "themeById" | "themes" | "systemAccents"
  >,
): void {
  const defaultLight = themeConfig.themeById[themeConfig.defaultLightTheme];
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

  for (const theme of themeConfig.themes) {
    globalStyle(`:root[data-theme="${theme.id}"]`, {
      "@layer": {
        [tokensLayer]: {
          colorScheme: theme.polarity,
          vars: theme.tokens,
        },
      },
    });
  }

  for (const accent of themeConfig.systemAccents) {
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
}
