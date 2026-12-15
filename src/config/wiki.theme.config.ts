import { defineWikiThemeConfig } from "@/core/contracts/wikiConfig";
import {
  CUSTOM_THEME_STORAGE_KEY,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  THEME_STORAGE_KEY,
  THEME_TOKEN_KEYS,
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
});
