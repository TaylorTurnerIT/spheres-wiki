// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import {
  applyThemeToDocument,
  type CustomThemeRecord,
  clearCustomTheme,
  parseCustomTheme,
  readSavedCustomTheme,
  readSavedThemePreference,
  resolveThemeMode,
  sanitizeHex,
  saveCustomTheme,
  saveThemePreference,
} from "@spheres-wiki/core/theme/themeRuntime";
import {
  MAX_LIGHTNESS,
  MAX_SURFACE_CHROMA,
  MAX_THEME_IMPORT_BYTES,
  MIN_LIGHTNESS,
} from "@spheres-wiki/core/theme/themeTokens";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
} from "@/config/themes";

function makeValidCustomTheme(
  overrides: Partial<CustomThemeRecord> = {},
): CustomThemeRecord {
  return {
    version: 1,
    name: "My Test Theme",
    polarity: "dark",
    tokens: { ...THEME_BY_ID["dark-aon"].tokens },
    spec: {
      polarity: "dark",
      surfaceHue: 240,
      surfaceChroma: 0.004,
      bgLightness: 0.195,
      brandHue: 18,
      minContrast: 4.5,
    },
    ...overrides,
  };
}

describe("themeRuntime", () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = "sw_ui=; Path=/; Max-Age=0";
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.polarity;
    document.documentElement.removeAttribute("style");
  });

  afterEach(() => {
    localStorage.clear();
    document.cookie = "sw_ui=; Path=/; Max-Age=0";
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.polarity;
    document.documentElement.removeAttribute("style");
  });

  it("sanitizes strict 6-digit hex colors and rejects CSS injection payloads", () => {
    expect(sanitizeHex("#ABCDEF")).toBe("#abcdef");
    expect(sanitizeHex("  #012345  ")).toBe("#012345");
    expect(sanitizeHex("#abc")).toBeNull();
    expect(sanitizeHex("red")).toBeNull();
    expect(sanitizeHex("#123456; background: url(javascript:alert(1))")).toBe(
      null,
    );
    expect(sanitizeHex("#123456 !important")).toBeNull();
    expect(sanitizeHex("var(--clr-bg)")).toBeNull();
    expect(sanitizeHex(123456)).toBeNull();
    expect(sanitizeHex(null)).toBeNull();
  });

  it("parses valid custom themes and rejects malformed or injected records", () => {
    const valid = makeValidCustomTheme({
      name: "  Emerald Study  ",
      tokens: {
        ...THEME_BY_ID["dark-orc"].tokens,
        "--clr-brand": " #BDC84A ",
      },
    });
    const parsed = parseCustomTheme(JSON.stringify(valid));
    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe("Emerald Study");
    expect(parsed?.tokens["--clr-brand"]).toBe("#bdc84a");
    expect(parsed?.spec?.brandHue).toBe(18);

    // Reject CSS injection inside any token
    const injected = makeValidCustomTheme({
      tokens: {
        ...THEME_BY_ID["dark-aon"].tokens,
        "--clr-bg": "#111111; color: red",
      },
    });
    expect(parseCustomTheme(injected)).toBeNull();
    expect(parseCustomTheme(JSON.stringify(injected))).toBeNull();

    // Reject missing token, wrong version, bad polarity, empty name, bad JSON
    const missingToken = {
      ...makeValidCustomTheme(),
      tokens: { "--clr-bg": "#111111" },
    };
    expect(parseCustomTheme(missingToken)).toBeNull();
    expect(parseCustomTheme({ ...makeValidCustomTheme(), version: 2 })).toBe(
      null,
    );
    expect(
      parseCustomTheme({ ...makeValidCustomTheme(), polarity: "sepia" }),
    ).toBeNull();
    expect(parseCustomTheme({ ...makeValidCustomTheme(), name: "   " })).toBe(
      null,
    );
    expect(parseCustomTheme("{not-json")).toBeNull();
  });

  it("resolves system, preset, custom, and unknown theme preferences accurately", () => {
    const customLight = makeValidCustomTheme({
      polarity: "light",
      tokens: { ...THEME_BY_ID["light-vellum"].tokens },
    });

    expect(resolveThemeMode(null, false, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_LIGHT_THEME,
      polarity: "light",
    });
    expect(resolveThemeMode(null, true, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_DARK_THEME,
      polarity: "dark",
    });
    expect(resolveThemeMode("system", true, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_DARK_THEME,
      polarity: "dark",
    });
    expect(resolveThemeMode("", false, null)).toEqual({
      mode: "system",
      themeId: DEFAULT_LIGHT_THEME,
      polarity: "light",
    });

    // Valid built-in presets
    expect(resolveThemeMode("light-vellum", true, null)).toEqual({
      mode: "preset",
      themeId: "light-vellum",
      polarity: "light",
    });
    expect(resolveThemeMode("dark-aon", false, null)).toEqual({
      mode: "preset",
      themeId: "dark-aon",
      polarity: "dark",
    });
    expect(resolveThemeMode("dark-orc", false, null)).toEqual({
      mode: "preset",
      themeId: "dark-orc",
      polarity: "dark",
    });

    // Custom theme with and without valid saved record
    expect(resolveThemeMode("custom", true, customLight)).toEqual({
      mode: "custom",
      themeId: "custom",
      polarity: "light",
    });
    expect(resolveThemeMode("custom", true, null)).toEqual({
      mode: "system",
      themeId: DEFAULT_DARK_THEME,
      polarity: "dark",
    });

    // Legacy removed Dark Night variants migrate cleanly to Dark Night even in light OS mode
    expect(resolveThemeMode("dark-night-d", false, null)).toEqual({
      mode: "preset",
      themeId: "dark-night",
      polarity: "dark",
    });
    expect(resolveThemeMode("dark-night-glacier", false, null)).toEqual({
      mode: "preset",
      themeId: "dark-night",
      polarity: "dark",
    });

    // Unknown and prototype-property strings fall back cleanly
    expect(resolveThemeMode("nonexistent-theme", false, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_LIGHT_THEME,
      polarity: "light",
    });
    expect(resolveThemeMode("constructor", false, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_LIGHT_THEME,
      polarity: "light",
    });
    expect(resolveThemeMode("constructor", true, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_DARK_THEME,
      polarity: "dark",
    });
    expect(resolveThemeMode("toString", false, customLight)).toEqual({
      mode: "system",
      themeId: DEFAULT_LIGHT_THEME,
      polarity: "light",
    });
  });

  it("migrates legacy Dark Night variant preferences in Base.astro inline script", () => {
    const baseAstro = readFileSync(
      path.resolve(process.cwd(), "packages/core/src/layouts/Base.astro"),
      "utf8",
    );
    expect(baseAstro).toContain("wikiThemeConfig.legacyAliases");
    const scriptMatch = baseAstro.match(
      /const coreEarlyBootBody = String\.raw`([\s\S]*?)`;/,
    );
    expect(scriptMatch).not.toBeNull();
    const inlineScript = scriptMatch?.[1] ?? "";
    expect(inlineScript).toContain(
      "Object.prototype.hasOwnProperty.call(\n            legacyThemeAliases,\n            trimmed,\n          )",
    );

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (() => ({
      matches: false,
    })) as unknown as typeof window.matchMedia;

    try {
      const runApplyStoredTheme = (stored: string) => {
        localStorage.setItem(THEME_STORAGE_KEY, stored);
        const fn = new Function(
          "darkThemeIds",
          "lightThemeIds",
          "highContrastThemeIds",
          "legacyThemeAliases",
          "themeStorageKey",
          "customThemeStorageKey",
          "defaultLightTheme",
          "defaultDarkTheme",
          "themeTokenKeys",
          inlineScript.slice(
            0,
            inlineScript.indexOf("if (!window.__spheresThemeBootstrapRuntime)"),
          ),
        );
        fn(
          DARK_THEMES.map((t) => t.id),
          LIGHT_THEMES.map((t) => t.id),
          ["light-high-contrast", "dark-high-contrast"],
          LEGACY_THEME_ALIASES,
          THEME_STORAGE_KEY,
          CUSTOM_THEME_STORAGE_KEY,
          DEFAULT_LIGHT_THEME,
          DEFAULT_DARK_THEME,
          THEME_TOKEN_KEYS,
        );
      };

      runApplyStoredTheme("dark-night-d");
      expect(document.documentElement.dataset.theme).toBe("dark-night");
      expect(document.documentElement.dataset.polarity).toBe("dark");
      expect(document.documentElement.dataset.contrast).toBeUndefined();

      runApplyStoredTheme("light-high-contrast");
      expect(document.documentElement.dataset.theme).toBe(
        "light-high-contrast",
      );
      expect(document.documentElement.dataset.contrast).toBe("high");

      runApplyStoredTheme("dark-night-glacier");
      expect(document.documentElement.dataset.theme).toBe("dark-night");
      expect(document.documentElement.dataset.polarity).toBe("dark");
      expect(document.documentElement.dataset.contrast).toBeUndefined();

      runApplyStoredTheme("constructor");
      expect(document.documentElement.dataset.theme).toBe(DEFAULT_LIGHT_THEME);
      expect(document.documentElement.dataset.polarity).toBe("light");
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("reads, saves, and clears theme preferences and custom theme records", () => {
    expect(readSavedThemePreference()).toBeNull();
    expect(readSavedCustomTheme()).toBeNull();

    saveThemePreference("dark-aon");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark-aon");
    expect(readSavedThemePreference()).toBe("dark-aon");

    // Setting "system" removes the storage key
    saveThemePreference("system");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(readSavedThemePreference()).toBeNull();

    // Unknown and removed legacy values are ignored
    saveThemePreference("not-a-theme");
    saveThemePreference("dark-night-d");
    saveThemePreference("dark-night-glacier");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();

    // Valid custom theme persists; invalid custom theme is rejected
    const custom = makeValidCustomTheme();
    expect(saveCustomTheme(custom)).toBe(true);
    expect(localStorage.getItem(CUSTOM_THEME_STORAGE_KEY)).not.toBeNull();
    expect(readSavedCustomTheme()?.name).toBe(custom.name);

    const invalid = makeValidCustomTheme({
      tokens: { ...custom.tokens, "--clr-brand": "javascript:alert(1)" },
    });
    expect(saveCustomTheme(invalid)).toBe(false);

    clearCustomTheme();
    expect(localStorage.getItem(CUSTOM_THEME_STORAGE_KEY)).toBeNull();
    expect(readSavedCustomTheme()).toBeNull();
  });

  it("stamps data-theme/data-polarity and cleans up inline custom --clr-* styles on preset switch", () => {
    const root = document.documentElement;
    const custom = makeValidCustomTheme();

    applyThemeToDocument(
      root,
      { mode: "custom", themeId: "custom", polarity: "dark" },
      custom,
    );
    expect(root.dataset.theme).toBe("custom");
    expect(root.dataset.polarity).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    for (const key of THEME_TOKEN_KEYS) {
      expect(root.style.getPropertyValue(key)).toBe(custom.tokens[key]);
    }

    // Switching back to any built-in preset must remove color-scheme and all inline --clr-* properties
    applyThemeToDocument(
      root,
      { mode: "preset", themeId: "light-sage", polarity: "light" },
      custom,
    );
    expect(root.dataset.theme).toBe("light-sage");
    expect(root.dataset.polarity).toBe("light");
    expect(root.style.getPropertyValue("color-scheme")).toBe("");
    for (const key of THEME_TOKEN_KEYS) {
      expect(root.style.getPropertyValue(key)).toBe("");
    }
  });

  it("clamps unbounded spec numeric fields and wraps hues at the parse boundary", () => {
    const record = parseCustomTheme({
      ...makeValidCustomTheme(),
      spec: {
        polarity: "dark",
        surfaceHue: 725,
        brandHue: -30,
        surfaceChroma: 1e9,
        bgLightness: 1e9,
        minContrast: 999,
        roleHueOverrides: {
          power: { min: -10, max: 400, target: 730 },
        },
      },
    });
    expect(record?.spec).toEqual({
      polarity: "dark",
      surfaceHue: 5,
      brandHue: 330,
      surfaceChroma: MAX_SURFACE_CHROMA,
      bgLightness: MAX_LIGHTNESS,
      minContrast: 21,
      roleHueOverrides: {
        power: { min: 350, max: 40, target: 10 },
      },
    });

    const tooDark = parseCustomTheme({
      ...makeValidCustomTheme(),
      spec: {
        polarity: "dark",
        surfaceHue: 240,
        brandHue: 20,
        surfaceChroma: -5,
        bgLightness: -5,
        minContrast: 0,
      },
    });
    expect(tooDark?.spec?.surfaceChroma).toBe(0);
    expect(tooDark?.spec?.bgLightness).toBe(MIN_LIGHTNESS);
    expect(tooDark?.spec?.minContrast).toBe(1);
  });

  it("rejects oversized custom theme JSON payloads before parsing", () => {
    const oversized = JSON.stringify({
      ...makeValidCustomTheme(),
      name: "x".repeat(MAX_THEME_IMPORT_BYTES + 1),
    });
    expect(parseCustomTheme(oversized)).toBeNull();
  });

  it("falls back to the shared sw_ui cookie when localStorage is unset", () => {
    const payload = encodeURIComponent(JSON.stringify({ theme: "dark-aon" }));
    document.cookie = `sw_ui=${payload}; Path=/`;
    expect(readSavedThemePreference()).toBe("dark-aon");

    localStorage.setItem(THEME_STORAGE_KEY, "light-sage");
    expect(readSavedThemePreference()).toBe("light-sage");
  });
});
