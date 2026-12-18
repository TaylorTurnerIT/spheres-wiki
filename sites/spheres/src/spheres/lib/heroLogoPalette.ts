// Deterministic OKLCH hero-emblem palette derivation for HomeHeroArt.astro.
//
// Each hero medallion is authored with a hand-tuned internal tonal ladder
// spanning dark bezel shadows (L ≈ 0.33–0.45) to luminous glow rims
// (L ≈ 0.81–0.95). Theme accent tokens (--clr-power, --clr-might, --clr-guile,
// --clr-champ) span deep ink lightnesses on light themes (L ≈ 0.33–0.45) and
// luminous pastels on dark themes (L ≈ 0.74–0.81).
//
// To tint each medallion strictly from its own system token without losing
// shading or internal contrast, this module:
//   1. Matches the emblem's base hue directly to its system token hue H,
//      preserving authored shadow/highlight temperature offsets compressed into
//      a smooth ±10° band so highlight shifts never bleed into adjacent hues.
//   2. Scales chroma smoothly from the token's gamut-relative saturation
//      (C / C_max(L, H)) so muted themes feel muted, vivid themes feel vivid,
//      and achromatic custom accents render as crisp monochrome medallions.
//   3. Applies a small, uniform, bounded lightness nudge (±0.04 OKLCH) from the
//      token's lightness so dark-theme medallions glow slightly brighter and
//      light-theme medallions read slightly deeper while preserving every
//      internal tonal step and WCAG contrast ratio.
//   4. Binary-search gamut-clamps each stop at fixed (L, H) into exact #rrggbb.

import {
  formatHex,
  oklchToRgb,
  parseHex,
  type RgbTuple,
  rgbToOklch,
} from "@spheres-wiki/core/lib/colorMath";

type HeroEmblemKey = "power" | "might" | "guile" | "champ";

interface HeroEmblemRecipe {
  readonly tokenKey: `--clr-${HeroEmblemKey}`;
  readonly anchorStop: string;
  readonly stops: Readonly<Record<string, `#${string}`>>;
}

const STRICT_HEX_RE = /^#[0-9a-f]{6}$/i;
const GAMUT_SEARCH_STEPS = 20;
const MAX_OKLCH_CHROMA = 0.4;
const REFERENCE_SATURATION = 0.85;
const MAX_CHROMA_SCALE = 1.15;
const ACHROMATIC_SATURATION_FLOOR = 0.02;
const HIGHLIGHT_DRIFT_SCALE = 12;
const HIGHLIGHT_DRIFT_CAP = 10;
const NEUTRAL_TOKEN_L = 0.55;
const LIGHTNESS_RESPONSE = 0.14;
const MIN_L_OFFSET = -0.04;
const MAX_L_OFFSET = 0.045;
const MIN_STOP_L = 0.25;
const MAX_STOP_L = 0.96;

/**
 * Authored hex stops for each hero medallion in `HomeHeroArt.astro`.
 * Every CSS variable name is `--hero-${stopKey}`.
 */
export const HERO_LOGO_RECIPES: Readonly<
  Record<HeroEmblemKey, HeroEmblemRecipe>
> = {
  power: {
    tokenKey: "--clr-power",
    anchorStop: "p-disc-65",
    stops: {
      "p-bezel": "#194d84",
      "p-bezel-edge": "#4f78a0",
      "p-disc-0": "#226cc7",
      "p-disc-65": "#1b5fb6",
      "p-disc-100": "#17447d",
      "p-glow-ring": "#86c8f8",
      "p-inner-wash": "#1d62bf",
      "p-ring-0": "#2f7fd8",
      "p-ring-50": "#5fb8fa",
      "p-ring-100": "#9fe0ff",
      "p-orb": "#4cb8f7",
    },
  },
  might: {
    tokenKey: "--clr-might",
    anchorStop: "m-disc-65",
    stops: {
      "m-bezel": "#863c0e",
      "m-bezel-edge": "#c99a78",
      "m-disc-0": "#ad5521",
      "m-disc-65": "#9a4a1a",
      "m-disc-100": "#7c380f",
      "m-glow-ring": "#f9bd92",
      "m-axe-shaft": "#f2a571",
      "m-axe-stroke": "#fcd3ad",
      "m-axe-head": "#e36b22",
      "m-axe-back": "#c9561a",
      "m-axe-edge": "#f6965a",
      "m-orb": "#f0843f",
    },
  },
  guile: {
    tokenKey: "--clr-guile",
    anchorStop: "g-disc-65",
    stops: {
      "g-bezel": "#47256a",
      "g-bezel-edge": "#a990bf",
      "g-disc-0": "#663c8c",
      "g-disc-65": "#583379",
      "g-disc-100": "#432461",
      "g-glow-ring": "#d6afee",
      "g-rays": "#b991de",
      "g-gem-base": "#8a4dcc",
      "g-gem-left": "#9d61dd",
      "g-gem-stroke": "#efdcff",
      "g-eye-fill": "#4a2a6b",
      "g-eye-stroke": "#f6e8ff",
      "g-orb": "#b576ec",
    },
  },
  champ: {
    tokenKey: "--clr-champ",
    anchorStop: "c-disc-65",
    stops: {
      "c-bezel": "#335f34",
      "c-bezel-edge": "#5f7f5a",
      "c-disc-0": "#4e8c4f",
      "c-disc-65": "#447d45",
      "c-disc-100": "#315732",
      "c-glow-ring": "#b6d9b2",
      "c-inner-wash": "#4f9452",
      "c-star-0": "#79c97c",
      "c-star-55": "#5aa95e",
      "c-star-100": "#4a9050",
      "c-star-stroke": "#cdf8c8",
      "c-orb": "#6cc870",
    },
  },
};

interface CompiledStop {
  readonly cssVar: `--hero-${string}`;
  readonly fallbackHex: string;
  readonly L: number;
  readonly C: number;
  readonly deltaH: number;
}

interface CompiledEmblem {
  readonly key: HeroEmblemKey;
  readonly tokenKey: `--clr-${HeroEmblemKey}`;
  readonly anchorH: number;
  readonly stops: readonly CompiledStop[];
}

function wrapHue(h: number): number {
  return ((h % 360) + 360) % 360;
}

function shortestHueDelta(fromH: number, toH: number): number {
  return ((toH - fromH + 540) % 360) - 180;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function maxChromaInGamut(L: number, H: number): number {
  let lo = 0;
  let hi = MAX_OKLCH_CHROMA;
  for (let i = 0; i < GAMUT_SEARCH_STEPS; i += 1) {
    const mid = (lo + hi) * 0.5;
    if (oklchToRgb(L, mid, H)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function clampToGamutRgb(L: number, C: number, H: number): RgbTuple {
  const hue = wrapHue(H);
  const clampedC = Math.max(0, C);
  const direct = oklchToRgb(L, clampedC, hue);
  if (direct) return direct;
  const maxC = maxChromaInGamut(L, hue);
  return (
    oklchToRgb(L, Math.min(clampedC, maxC), hue) ??
    oklchToRgb(L, 0, 0) ?? [128, 128, 128]
  );
}

const COMPILED_EMBLEMS: readonly CompiledEmblem[] = (
  Object.entries(HERO_LOGO_RECIPES) as [HeroEmblemKey, HeroEmblemRecipe][]
).map(([key, recipe]) => {
  const anchor = rgbToOklch(parseHex(recipe.stops[recipe.anchorStop]));
  const stops: CompiledStop[] = Object.entries(recipe.stops).map(
    ([stopKey, hex]) => {
      const { L, C, H } = rgbToOklch(parseHex(hex));
      const rawDelta = shortestHueDelta(anchor.H, H);
      const deltaH =
        Math.tanh(rawDelta / HIGHLIGHT_DRIFT_SCALE) * HIGHLIGHT_DRIFT_CAP;
      return {
        cssVar: `--hero-${stopKey}` as `--hero-${string}`,
        fallbackHex: hex,
        L,
        C,
        deltaH,
      };
    },
  );
  return {
    key,
    tokenKey: recipe.tokenKey,
    anchorH: anchor.H,
    stops,
  };
});

/** All CSS custom property names emitted for the four hero logos. */
export const HERO_LOGO_VAR_NAMES: readonly `--hero-${string}`[] =
  COMPILED_EMBLEMS.flatMap((emblem) => emblem.stops.map((stop) => stop.cssVar));

function deriveEmblemStops(
  emblem: CompiledEmblem,
  rawHex: string | undefined,
  out: Record<string, string>,
): void {
  const trimmed = typeof rawHex === "string" ? rawHex.trim() : "";
  if (!STRICT_HEX_RE.test(trimmed)) {
    for (const stop of emblem.stops) {
      out[stop.cssVar] = stop.fallbackHex;
    }
    return;
  }

  const tokenOklch = rgbToOklch(parseHex(trimmed));
  const tokenMaxC = maxChromaInGamut(tokenOklch.L, tokenOklch.H);
  const saturation = tokenMaxC > 1e-4 ? tokenOklch.C / tokenMaxC : 0;
  const isAchromatic = saturation < ACHROMATIC_SATURATION_FLOOR;
  const chromaScale = isAchromatic
    ? 0
    : clamp(saturation / REFERENCE_SATURATION, 0, MAX_CHROMA_SCALE);
  const targetH = isAchromatic ? emblem.anchorH : tokenOklch.H;
  const lightnessOffset = clamp(
    (tokenOklch.L - NEUTRAL_TOKEN_L) * LIGHTNESS_RESPONSE,
    MIN_L_OFFSET,
    MAX_L_OFFSET,
  );

  for (const stop of emblem.stops) {
    const outL = clamp(stop.L + lightnessOffset, MIN_STOP_L, MAX_STOP_L);
    const rgb = clampToGamutRgb(
      outL,
      stop.C * chromaScale,
      targetH + stop.deltaH,
    );
    out[stop.cssVar] = formatHex(rgb);
  }
}

type HeroLogoTokenInput = Readonly<
  Record<`--clr-${string}`, string | undefined>
>;

/**
 * Derive all `--hero-*` stop hex colors for a theme's token map.
 * Pure, deterministic, and invariant to any built-in or custom theme palette.
 */
export function deriveHeroLogoVars(
  tokens: HeroLogoTokenInput,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const emblem of COMPILED_EMBLEMS) {
    deriveEmblemStops(emblem, tokens[emblem.tokenKey], result);
  }
  return result;
}
