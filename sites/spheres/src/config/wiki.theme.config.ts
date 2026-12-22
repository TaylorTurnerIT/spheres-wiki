import { defineWikiThemeConfig } from "@spheres-wiki/core/contracts/wikiConfig";
import {
  CUSTOM_THEME_STORAGE_KEY,
  DARK_THEMES,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  LEGACY_THEME_ALIASES,
  LIGHT_THEMES,
  THEME_BY_ID,
  THEME_RECIPES,
  THEME_STORAGE_KEY,
  THEME_TOKEN_KEYS,
  THEMES,
} from "./themes";

export const wikiThemeConfig = defineWikiThemeConfig({
  storageKey: THEME_STORAGE_KEY,
  customStorageKey: CUSTOM_THEME_STORAGE_KEY,
  defaultLightTheme: DEFAULT_LIGHT_THEME,
  defaultDarkTheme: DEFAULT_DARK_THEME,
  builderHref: "/preferences/#theme-builder",
  sharedCookieDomain: "spheres.wiki",
  storagePrefix: "spheres-wiki",
  ctaToken: "--clr-champ",
  tokenKeys: THEME_TOKEN_KEYS,
  systemAccents: [
    {
      id: "power",
      cssKey: "power",
      label: "Power",
      cssVar: "--clr-power",
      hueWindow: { light: [218, 256], dark: [214, 248], target: 232 },
    },
    {
      id: "might",
      cssKey: "might",
      label: "Might",
      cssVar: "--clr-might",
      hueWindow: { light: [36, 60], dark: [42, 62], target: 50 },
    },
    {
      id: "guile",
      cssKey: "guile",
      label: "Guile",
      cssVar: "--clr-guile",
      hueWindow: { light: [286, 318], dark: [288, 318], target: 300 },
    },
    {
      id: "champions",
      cssKey: "champ",
      label: "Champions",
      cssVar: "--clr-champ",
      linkedToken: "--clr-cta",
      hueWindow: { light: [138, 166], dark: [138, 166], target: 150 },
    },
  ],
  themes: THEMES,
  lightThemes: LIGHT_THEMES,
  darkThemes: DARK_THEMES,
  themeById: THEME_BY_ID,
  legacyAliases: LEGACY_THEME_ALIASES,
});

export const wikiThemeRecipes = THEME_RECIPES;
