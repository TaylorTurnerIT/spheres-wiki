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
  storagePrefix: "akashic-wiki",
  ctaToken: "--clr-essence",
  tokenKeys: THEME_TOKEN_KEYS,
  systemAccents: [
    {
      id: "veils",
      cssKey: "veils",
      label: "Veils",
      cssVar: "--clr-veils",
      hueWindow: { light: [192, 214], dark: [190, 212], target: 200 },
    },
    {
      id: "classes",
      cssKey: "classes",
      label: "Classes",
      cssVar: "--clr-classes",
      hueWindow: { light: [48, 68], dark: [52, 72], target: 58 },
    },
    {
      id: "astral",
      cssKey: "astral",
      label: "Astral",
      cssVar: "--clr-astral",
      hueWindow: { light: [292, 318], dark: [294, 320], target: 304 },
    },
    {
      id: "essence",
      cssKey: "essence",
      label: "Feats & Martial",
      cssVar: "--clr-essence",
      linkedToken: "--clr-cta",
      hueWindow: { light: [140, 166], dark: [140, 166], target: 152 },
    },
  ],
  themes: THEMES,
  lightThemes: LIGHT_THEMES,
  darkThemes: DARK_THEMES,
  themeById: THEME_BY_ID,
  legacyAliases: LEGACY_THEME_ALIASES,
  themeRecipes: THEME_RECIPES,
});

export const wikiThemeRecipes = THEME_RECIPES;
