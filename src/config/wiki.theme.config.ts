import { defineWikiThemeConfig } from "@/core/contracts/wikiConfig";
import {
  CUSTOM_THEME_STORAGE_KEY,
  DARK_THEMES,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  LEGACY_THEME_ALIASES,
  LIGHT_THEMES,
  THEME_BY_ID,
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
  tokenKeys: THEME_TOKEN_KEYS,
  systemAccents: [
    { id: "power", cssKey: "power", label: "Power", cssVar: "--clr-power" },
    { id: "might", cssKey: "might", label: "Might", cssVar: "--clr-might" },
    { id: "guile", cssKey: "guile", label: "Guile", cssVar: "--clr-guile" },
    {
      id: "champions",
      cssKey: "champ",
      label: "Champions",
      cssVar: "--clr-champ",
      linkedToken: "--clr-cta",
    },
  ],
  themes: THEMES,
  lightThemes: LIGHT_THEMES,
  darkThemes: DARK_THEMES,
  themeById: THEME_BY_ID,
  legacyAliases: LEGACY_THEME_ALIASES,
});
