// Zero-dependency theme token constants, branded domain types, and strict
// boundary validators shared by browser runtime, Theme Builder, and CLI tools.
// Keep this free of virtual imports and color-math modules.

export const STRUCTURAL_BASE_TOKEN_KEYS = [
  "--clr-bg",
  "--clr-surface",
  "--clr-border",
  "--clr-control-border",
  "--clr-text",
  "--clr-muted",
  "--clr-brand",
] as const;

export const STRUCTURAL_TAIL_TOKEN_KEYS = [
  "--clr-active",
  "--clr-cta",
  "--clr-tag-rules",
] as const;

export const STRUCTURAL_COLOR_TOKEN_KEYS = [
  ...STRUCTURAL_BASE_TOKEN_KEYS,
  ...STRUCTURAL_TAIL_TOKEN_KEYS,
] as const;

export const STRUCTURAL_COLOR_TOKEN_NAMES: ReadonlySet<string> = new Set(
  STRUCTURAL_COLOR_TOKEN_KEYS.map((key) => key.slice("--clr-".length)),
);

/** Build the ordered CSS token list for a set of system accent keys. */
export function buildCssTokenOrder(
  systemKeys: readonly string[] = [],
): readonly string[] {
  return [
    ...STRUCTURAL_BASE_TOKEN_KEYS,
    ...systemKeys.map((key) => `--clr-${key}`),
    ...STRUCTURAL_TAIL_TOKEN_KEYS,
  ];
}

export const MAX_THEME_IMPORT_BYTES = 32 * 1024;
export const MAX_SURFACE_CHROMA = 0.4;
export const MIN_LIGHTNESS = 0.01;
export const MAX_LIGHTNESS = 0.99;
export const MIN_CONTRAST_RATIO = 1;
export const MAX_CONTRAST_RATIO = 21;
export const MAX_LIGHTNESS_STEPS = 512;

export type HexColor = string & { readonly __brand: "HexColor" };
export type ValidatedHue = number & { readonly __brand: "ValidatedHue" };
export type ClampedChroma = number & { readonly __brand: "ClampedChroma" };
export type ClampedLightness = number & {
  readonly __brand: "ClampedLightness";
};
export type ValidatedContrast = number & {
  readonly __brand: "ValidatedContrast";
};

export interface ValidatedRoleHueOverride {
  min: ValidatedHue;
  max: ValidatedHue;
  target: ValidatedHue;
}

export type ValidatedRoleHueOverrides = Partial<
  Record<string, ValidatedRoleHueOverride>
>;

export interface ValidatedThemeSpec {
  polarity: "light" | "dark";
  surfaceHue: ValidatedHue;
  brandHue: ValidatedHue;
  surfaceChroma?: ClampedChroma;
  bgLightness?: ClampedLightness;
  minContrast?: ValidatedContrast;
  roleHueOverrides?: ValidatedRoleHueOverrides;
}

const STRICT_HEX_REGEX = /^#[0-9a-f]{6}$/i;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Strictly validate and normalize a 6-digit hex color string (#rrggbb).
 * Rejects 3-digit hex, named colors, CSS functions, and injection characters.
 */
export function parseHexColor(value: unknown): HexColor | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return STRICT_HEX_REGEX.test(trimmed)
    ? (trimmed.toLowerCase() as HexColor)
    : null;
}

function clampFinite(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Wrap a finite hue angle into [0, 360). Returns null for non-finite input. */
export function parseValidatedHue(value: unknown): ValidatedHue | null {
  if (!isFiniteNumber(value)) return null;
  return (((value % 360) + 360) % 360) as ValidatedHue;
}

/** Wrap any numeric hue into [0, 360), falling back to `fallback` if non-finite. */
export function wrapValidatedHue(value: number, fallback = 0): ValidatedHue {
  return parseValidatedHue(value) ?? (fallback as ValidatedHue);
}

/** Clamp a finite chroma value into [0, MAX_SURFACE_CHROMA]. */
export function clampChroma(value: number, fallback = 0.015): ClampedChroma {
  return clampFinite(value, 0, MAX_SURFACE_CHROMA, fallback) as ClampedChroma;
}

/** Parse and clamp a chroma boundary value; returns undefined if non-finite. */
export function parseClampedChroma(value: unknown): ClampedChroma | undefined {
  if (!isFiniteNumber(value)) return undefined;
  return clampChroma(value);
}

/** Clamp a finite lightness value into [MIN_LIGHTNESS, MAX_LIGHTNESS]. */
export function clampLightness(
  value: number,
  fallback = 0.5,
): ClampedLightness {
  return clampFinite(
    value,
    MIN_LIGHTNESS,
    MAX_LIGHTNESS,
    fallback,
  ) as ClampedLightness;
}

/** Parse and clamp a lightness boundary value; returns undefined if non-finite. */
export function parseClampedLightness(
  value: unknown,
): ClampedLightness | undefined {
  if (!isFiniteNumber(value)) return undefined;
  return clampLightness(value);
}

/** Clamp a finite WCAG contrast target into [MIN_CONTRAST_RATIO, MAX_CONTRAST_RATIO]. */
export function clampContrast(
  value: number,
  fallback = 4.5,
): ValidatedContrast {
  return clampFinite(
    value,
    MIN_CONTRAST_RATIO,
    MAX_CONTRAST_RATIO,
    fallback,
  ) as ValidatedContrast;
}

/** Parse and clamp a contrast target boundary value; returns undefined if non-finite. */
export function parseValidatedContrast(
  value: unknown,
): ValidatedContrast | undefined {
  if (!isFiniteNumber(value)) return undefined;
  return clampContrast(value);
}
