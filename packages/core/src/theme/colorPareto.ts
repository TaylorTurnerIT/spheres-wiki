// Browser- and CLI-safe runtime palette helpers for Spheres Wiki accent tokens.
// CLI-only CSS parsing and Pareto frontier sweeps live in scripts/lib/color-pareto-cli.mjs.

import {
  CVD_MATRICES,
  type CvdType,
  mixSrgb,
  parseHex,
  type RgbTuple,
  wcagContrast,
} from "../lib/colorMath";

export type AuditAccent = string;

/** Build the ordered audit-accent list (`brand`, each system key, `tag-rules`). */
export function buildAuditAccents(
  systemAccents: readonly string[],
): readonly string[] {
  return ["brand", ...systemAccents, "tag-rules"];
}

export const CVD_TYPES = Object.keys(CVD_MATRICES) as CvdType[];

export interface TierMixSpec {
  tier: "base" | "adv";
  share: number;
  other: string;
}

export const DEFAULT_TIER_MIXES: readonly TierMixSpec[] = [
  { tier: "base", share: 0.55, other: "#000" },
  { tier: "adv", share: 0.6, other: "#152" },
  { tier: "base", share: 0.55, other: "var(--clr-text)" },
  { tier: "adv", share: 0.7, other: "#cfe8d8" },
];

export type CssTokenRecord = Record<string, string>;

export interface TagTiersRgb {
  basic: RgbTuple;
  base: RgbTuple;
  adv: RgbTuple;
}

export interface SurfaceRgb {
  readonly bgRgb: RgbTuple;
  readonly surfaceRgb: RgbTuple;
  readonly textRgb: RgbTuple;
}

/** Pre-parse --clr-bg, --clr-surface, and --clr-text once per synthesis/audit pass. */
export function parseSurfaceRgb(tokens: CssTokenRecord): SurfaceRgb {
  return {
    bgRgb: parseHex(tokens["--clr-bg"]),
    surfaceRgb: parseHex(tokens["--clr-surface"]),
    textRgb: parseHex(tokens["--clr-text"]),
  };
}

function resolveTierOtherRgb(other: string, textRgb: RgbTuple): RgbTuple {
  return other.startsWith("#") ? parseHex(other) : textRgb;
}

/**
 * Derive basic, base, and advanced tag-tier RGB colors using pre-parsed text RGB.
 */
export function deriveTagTiersFromSurface(
  accentRgb: RgbTuple,
  textRgb: RgbTuple,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
): TagTiersRgb {
  const offset = isDark ? 2 : 0;
  const baseSpec = tierMixes[offset];
  const advSpec = tierMixes[offset + 1];
  return {
    basic: accentRgb,
    base: mixSrgb(
      accentRgb,
      baseSpec.share,
      resolveTierOtherRgb(baseSpec.other, textRgb),
    ),
    adv: mixSrgb(
      accentRgb,
      advSpec.share,
      resolveTierOtherRgb(advSpec.other, textRgb),
    ),
  };
}

/**
 * Derive basic, base, and advanced tag-tier RGB colors for an accent color.
 */
export function deriveTagTiers(
  accentRgb: RgbTuple,
  tokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
): TagTiersRgb {
  return deriveTagTiersFromSurface(
    accentRgb,
    parseHex(tokens["--clr-text"]),
    isDark,
    tierMixes,
  );
}

/** Worst WCAG contrast of a tag pill against pre-parsed bg/surface RGBs. */
export function worstPillContrastFromSurface(
  bgRgb: RgbTuple,
  surfaceRgb: RgbTuple,
  rgb: RgbTuple,
): number {
  return Math.min(
    wcagContrast(rgb, mixSrgb(rgb, 0.12, bgRgb)),
    wcagContrast(rgb, mixSrgb(rgb, 0.12, surfaceRgb)),
  );
}

/**
 * Worst WCAG contrast of a tag pill (12% self-tint over --clr-bg and --clr-surface).
 */
export function worstPillContrast(
  tokens: CssTokenRecord,
  rgb: RgbTuple,
): number {
  return worstPillContrastFromSurface(
    parseHex(tokens["--clr-bg"]),
    parseHex(tokens["--clr-surface"]),
    rgb,
  );
}

/**
 * Compute tag tiers and minimum WCAG ratio across bg, surface, and all 3 pills once.
 */
export function evaluateAccentWcag(
  accentRgb: RgbTuple,
  surfaces: SurfaceRgb,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
): { tiers: TagTiersRgb; minWcag: number } {
  const tiers = deriveTagTiersFromSurface(
    accentRgb,
    surfaces.textRgb,
    isDark,
    tierMixes,
  );
  const minWcag = Math.min(
    wcagContrast(accentRgb, surfaces.bgRgb),
    wcagContrast(accentRgb, surfaces.surfaceRgb),
    worstPillContrastFromSurface(
      surfaces.bgRgb,
      surfaces.surfaceRgb,
      tiers.basic,
    ),
    worstPillContrastFromSurface(
      surfaces.bgRgb,
      surfaces.surfaceRgb,
      tiers.base,
    ),
    worstPillContrastFromSurface(
      surfaces.bgRgb,
      surfaces.surfaceRgb,
      tiers.adv,
    ),
  );
  return { tiers, minWcag };
}

/**
 * Check all WCAG gates: --clr-bg, --clr-surface, and basic/base/adv pills.
 */
export function passesWcagGate(
  accentRgb: RgbTuple,
  tokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
  minContrast = 4.5,
): boolean {
  const surfaces = parseSurfaceRgb(tokens);
  return (
    evaluateAccentWcag(accentRgb, surfaces, isDark, tierMixes).minWcag >=
    minContrast
  );
}
