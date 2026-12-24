// Strictly typed, browser-safe theme resolution, storage, validation, and DOM stamping.

import { wikiThemeConfig } from "virtual:wiki-config/theme";
import { readStoredTheme } from "../lib/preferencesUi";
import type { NonBrandAccent, ThemePolarity } from "./themeSynth";
import {
  type HexColor,
  MAX_THEME_IMPORT_BYTES,
  parseClampedChroma,
  parseClampedLightness,
  parseHexColor,
  parseValidatedContrast,
  parseValidatedHue,
  type ValidatedRoleHueOverride,
  type ValidatedRoleHueOverrides,
  type ValidatedThemeSpec,
} from "./themeTokens";

export type ThemeTokenKey = string;
export type ThemeTokenRecord = Record<string, string>;

export interface CustomThemeRecord {
  version: 1;
  name: string;
  polarity: ThemePolarity;
  tokens: ThemeTokenRecord;
  spec?: ValidatedThemeSpec;
  heroLogoVars?: Record<string, string>;
}

const HERO_LOGO_VAR_KEY_RE = /^--hero-[a-z0-9-]+$/;

type ThemeMode = "system" | "preset" | "custom";

export interface ResolvedThemeSelection {
  mode: ThemeMode;
  themeId: string;
  polarity: ThemePolarity;
}

const MAX_CUSTOM_NAME_LENGTH = 80;
const OVERRIDE_ACCENTS: readonly NonBrandAccent[] = [
  ...wikiThemeConfig.systemAccents.map(
    (accent) => accent.cssKey as NonBrandAccent,
  ),
  "tag-rules",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isThemePolarity(value: unknown): value is ThemePolarity {
  return value === "light" || value === "dark";
}

function hasOwnThemeId(id: string): boolean {
  return Object.hasOwn(wikiThemeConfig.themeById, id);
}

/**
 * Strictly validate and normalize a 6-digit hex color string (#rrggbb).
 * Rejects 3-digit hex, named colors, CSS functions, and any injection characters.
 */
export function sanitizeHex(value: unknown): HexColor | null {
  return parseHexColor(value);
}

function sanitizeRoleHueOverride(
  value: unknown,
): ValidatedRoleHueOverride | null {
  if (!isRecord(value)) return null;
  const min = parseValidatedHue(value.min);
  const max = parseValidatedHue(value.max);
  const target = parseValidatedHue(value.target);
  if (min === null || max === null || target === null) return null;
  return { min, max, target };
}

function sanitizeRoleHueOverrides(
  value: unknown,
): ValidatedRoleHueOverrides | undefined {
  if (!isRecord(value)) return undefined;
  const result: ValidatedRoleHueOverrides = {};
  for (const role of OVERRIDE_ACCENTS) {
    const clean = sanitizeRoleHueOverride(value[role]);
    if (clean) result[role] = clean;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeSpec(value: unknown): ValidatedThemeSpec | undefined {
  if (!isRecord(value)) return undefined;
  if (!isThemePolarity(value.polarity)) return undefined;
  const surfaceHue = parseValidatedHue(value.surfaceHue);
  const brandHue = parseValidatedHue(value.brandHue);
  if (surfaceHue === null || brandHue === null) return undefined;

  const spec: ValidatedThemeSpec = {
    polarity: value.polarity,
    surfaceHue,
    brandHue,
  };
  const surfaceChroma = parseClampedChroma(value.surfaceChroma);
  if (surfaceChroma !== undefined) spec.surfaceChroma = surfaceChroma;
  const bgLightness = parseClampedLightness(value.bgLightness);
  if (bgLightness !== undefined) spec.bgLightness = bgLightness;
  const minContrast = parseValidatedContrast(value.minContrast);
  if (minContrast !== undefined) spec.minContrast = minContrast;
  const overrides = sanitizeRoleHueOverrides(value.roleHueOverrides);
  if (overrides) spec.roleHueOverrides = overrides;
  return spec;
}

function sanitizeTokenMap(rawTokens: unknown): ThemeTokenRecord | null {
  if (!isRecord(rawTokens)) return null;
  const clean: ThemeTokenRecord = {};
  for (const key of wikiThemeConfig.tokenKeys) {
    const hex = sanitizeHex(rawTokens[key]);
    if (!hex) return null;
    clean[key] = hex;
  }
  return clean;
}

function parseRawObject(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  if (raw.length > MAX_THEME_IMPORT_BYTES) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sanitizeHeroLogoVars(
  raw: unknown,
): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined;
  const clean: Record<string, string> = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (!HERO_LOGO_VAR_KEY_RE.test(key)) continue;
    const hex = sanitizeHex(value);
    if (!hex) continue;
    clean[key] = hex;
    count += 1;
  }
  return count > 0 ? clean : undefined;
}

/**
 * Parse and strictly validate a custom theme JSON string or object.
 * Returns null if oversized, missing a token, or failing strict #rrggbb validation.
 */
export function parseCustomTheme(raw: unknown): CustomThemeRecord | null {
  const parsed = parseRawObject(raw);
  if (!isRecord(parsed)) return null;
  if (parsed.version !== 1) return null;
  if (typeof parsed.name !== "string") return null;
  const name = parsed.name.trim().slice(0, MAX_CUSTOM_NAME_LENGTH);
  if (!name) return null;
  if (!isThemePolarity(parsed.polarity)) return null;
  const tokens = sanitizeTokenMap(parsed.tokens);
  if (!tokens) return null;

  const record: CustomThemeRecord = {
    version: 1,
    name,
    polarity: parsed.polarity,
    tokens,
  };
  const spec = sanitizeSpec(parsed.spec);
  if (spec) {
    record.spec = spec;
  }
  const heroLogoVars = sanitizeHeroLogoVars(parsed.heroLogoVars);
  if (heroLogoVars) {
    record.heroLogoVars = heroLogoVars;
  }
  return record;
}

function systemFallback(prefersDark: boolean): ResolvedThemeSelection {
  return {
    mode: "system",
    themeId: prefersDark
      ? wikiThemeConfig.defaultDarkTheme
      : wikiThemeConfig.defaultLightTheme,
    polarity: prefersDark ? "dark" : "light",
  };
}

/**
 * Resolve stored theme preference, OS dark preference, and optional custom theme
 * into a concrete active theme ID, mode, and polarity.
 */
export function resolveThemeMode(
  storedValue: string | null | undefined,
  prefersDark: boolean,
  customRecord: CustomThemeRecord | null = null,
): ResolvedThemeSelection {
  const trimmed = typeof storedValue === "string" ? storedValue.trim() : "";
  if (!trimmed || trimmed === "system") {
    return systemFallback(prefersDark);
  }
  if (trimmed === "custom") {
    return customRecord
      ? { mode: "custom", themeId: "custom", polarity: customRecord.polarity }
      : systemFallback(prefersDark);
  }
  const normalized = Object.hasOwn(wikiThemeConfig.legacyAliases, trimmed)
    ? wikiThemeConfig.legacyAliases[trimmed]
    : trimmed;
  if (hasOwnThemeId(normalized)) {
    const preset = wikiThemeConfig.themeById[normalized];
    return {
      mode: "preset",
      themeId: preset.id,
      polarity: preset.polarity,
    };
  }
  return systemFallback(prefersDark);
}

/**
 * Read raw saved theme preference from localStorage with shared `sw_ui` cookie
 * fallback (null if unset or unavailable).
 */
export function readSavedThemePreference(): string | null {
  return readStoredTheme(wikiThemeConfig.storageKey);
}

/** Read and validate the saved custom theme record from localStorage. */
export function readSavedCustomTheme(): CustomThemeRecord | null {
  try {
    return parseCustomTheme(
      localStorage.getItem(wikiThemeConfig.customStorageKey),
    );
  } catch {
    return null;
  }
}

/** Persist a theme preference ("system" removes the storage key). */
export function saveThemePreference(value: string): void {
  const trimmed = value.trim();
  try {
    if (!trimmed || trimmed === "system") {
      localStorage.removeItem(wikiThemeConfig.storageKey);
      return;
    }
    if (trimmed === "custom" || hasOwnThemeId(trimmed)) {
      localStorage.setItem(wikiThemeConfig.storageKey, trimmed);
    }
  } catch {
    // Ignore storage access failures.
  }
}

/** Validate and persist a custom theme record to localStorage. */
export function saveCustomTheme(record: CustomThemeRecord): boolean {
  const clean = parseCustomTheme(record);
  if (!clean) return false;
  try {
    localStorage.setItem(
      wikiThemeConfig.customStorageKey,
      JSON.stringify(clean),
    );
    return true;
  } catch {
    return false;
  }
}

/** Remove any saved custom theme record from localStorage. */
export function clearCustomTheme(): void {
  try {
    localStorage.removeItem(wikiThemeConfig.customStorageKey);
  } catch {
    // Ignore storage access failures.
  }
}

function clearHeroInlineVars(root: HTMLElement): void {
  for (let i = root.style.length - 1; i >= 0; i -= 1) {
    const prop = root.style.item(i);
    if (prop.startsWith("--hero-")) {
      root.style.removeProperty(prop);
    }
  }
}

function clearInlineThemeStyles(root: HTMLElement): void {
  root.style.removeProperty("color-scheme");
  for (const key of wikiThemeConfig.tokenKeys) {
    root.style.removeProperty(key);
  }
  clearHeroInlineVars(root);
}

function applyCustomInlineTokens(
  root: HTMLElement,
  polarity: ThemePolarity,
  tokens: Readonly<Record<ThemeTokenKey, string>>,
  heroLogoVars?: Readonly<Record<string, string>>,
): void {
  root.style.colorScheme = polarity;
  for (const key of wikiThemeConfig.tokenKeys) {
    const clean = sanitizeHex(tokens[key]);
    if (clean) {
      root.style.setProperty(key, clean);
    }
  }
  clearHeroInlineVars(root);
  if (heroLogoVars) {
    for (const [key, value] of Object.entries(heroLogoVars)) {
      if (!HERO_LOGO_VAR_KEY_RE.test(key)) continue;
      const clean = sanitizeHex(value);
      if (clean) root.style.setProperty(key, clean);
    }
  }
}

function isHighContrastSelection(
  selection: ResolvedThemeSelection,
  customRecord: CustomThemeRecord | null,
): boolean {
  if (selection.themeId === "custom") {
    return (customRecord?.spec?.minContrast ?? 0) >= 7;
  }
  return wikiThemeConfig.themeById[selection.themeId]?.contrast === "aaa";
}

/**
 * Stamp data-theme, data-polarity, data-contrast (for AAA themes), and
 * (only for custom themes) validated inline --clr-* CSS properties and
 * color-scheme on the document root.
 */
export function applyThemeToDocument(
  root: HTMLElement,
  selection: ResolvedThemeSelection,
  customRecord: CustomThemeRecord | null = null,
): void {
  root.dataset.theme = selection.themeId;
  root.dataset.polarity = selection.polarity;
  root.dataset.themeIcon =
    selection.polarity === "light"
      ? "light"
      : wikiThemeConfig.themeById[selection.themeId]?.heroVariant ===
          "parchment"
        ? "parchment"
        : "night";
  if (isHighContrastSelection(selection, customRecord)) {
    root.dataset.contrast = "high";
  } else {
    delete root.dataset.contrast;
  }
  if (selection.themeId === "custom" && customRecord) {
    applyCustomInlineTokens(
      root,
      selection.polarity,
      customRecord.tokens,
      customRecord.heroLogoVars,
    );
    return;
  }
  clearInlineThemeStyles(root);
}
