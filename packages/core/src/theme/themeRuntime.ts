// Strictly typed, browser-safe theme resolution, storage, validation, and DOM stamping.

import { wikiThemeConfig } from "virtual:wiki-config/theme";
import type {
  NonBrandAccent,
  RoleHueOverride,
  RoleHueOverrides,
  ThemePolarity,
  ThemeSpec,
} from "./themeSynth";

export type ThemeTokenKey = string;
export type ThemeTokenRecord = Record<string, string>;

export interface CustomThemeRecord {
  version: 1;
  name: string;
  polarity: ThemePolarity;
  tokens: ThemeTokenRecord;
  spec?: ThemeSpec;
}

type ThemeMode = "system" | "preset" | "custom";

export interface ResolvedThemeSelection {
  mode: ThemeMode;
  themeId: string;
  polarity: ThemePolarity;
}

const STRICT_HEX_REGEX = /^#[0-9a-f]{6}$/i;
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

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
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
export function sanitizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return STRICT_HEX_REGEX.test(trimmed) ? trimmed.toLowerCase() : null;
}

function sanitizeRoleHueOverride(value: unknown): RoleHueOverride | null {
  if (!isRecord(value)) return null;
  if (
    !isFiniteNumber(value.min) ||
    !isFiniteNumber(value.max) ||
    !isFiniteNumber(value.target)
  ) {
    return null;
  }
  return { min: value.min, max: value.max, target: value.target };
}

function sanitizeRoleHueOverrides(
  value: unknown,
): RoleHueOverrides | undefined {
  if (!isRecord(value)) return undefined;
  const result: RoleHueOverrides = {};
  for (const role of OVERRIDE_ACCENTS) {
    const clean = sanitizeRoleHueOverride(value[role]);
    if (clean) result[role] = clean;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeSpec(value: unknown): ThemeSpec | undefined {
  if (!isRecord(value)) return undefined;
  if (
    !isThemePolarity(value.polarity) ||
    !isFiniteNumber(value.surfaceHue) ||
    !isFiniteNumber(value.brandHue)
  ) {
    return undefined;
  }
  const spec: ThemeSpec = {
    polarity: value.polarity,
    surfaceHue: value.surfaceHue,
    brandHue: value.brandHue,
  };
  if (isFiniteNumber(value.surfaceChroma)) {
    spec.surfaceChroma = value.surfaceChroma;
  }
  if (isFiniteNumber(value.bgLightness)) {
    spec.bgLightness = value.bgLightness;
  }
  if (isFiniteNumber(value.minContrast)) {
    spec.minContrast = value.minContrast;
  }
  const overrides = sanitizeRoleHueOverrides(value.roleHueOverrides);
  if (overrides) {
    spec.roleHueOverrides = overrides;
  }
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
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Parse and strictly validate a custom theme JSON string or object.
 * Returns null if any token is missing or fails strict #rrggbb hex validation.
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

/** Read raw saved theme preference from localStorage (null if unset or unavailable). */
export function readSavedThemePreference(): string | null {
  try {
    return localStorage.getItem(wikiThemeConfig.storageKey);
  } catch {
    return null;
  }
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

function clearInlineThemeStyles(root: HTMLElement): void {
  root.style.removeProperty("color-scheme");
  for (const key of wikiThemeConfig.tokenKeys) {
    root.style.removeProperty(key);
  }
}

function applyCustomInlineTokens(
  root: HTMLElement,
  polarity: ThemePolarity,
  tokens: Readonly<Record<ThemeTokenKey, string>>,
): void {
  root.style.colorScheme = polarity;
  for (const key of wikiThemeConfig.tokenKeys) {
    const clean = sanitizeHex(tokens[key]);
    if (clean) {
      root.style.setProperty(key, clean);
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
    applyCustomInlineTokens(root, selection.polarity, customRecord.tokens);
    return;
  }
  clearInlineThemeStyles(root);
}
