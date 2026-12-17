// Whole-theme mathematical palette synthesis, full-theme harmony auditing,
// CSS emission, and self-contained HTML preview rendering (browser- and CLI-safe).

import type {
  WikiAccentHueWindow,
  WikiSystemAccent,
} from "@/core/contracts/wikiConfig";
import {
  apcaContrast,
  type CvdType,
  deltaE2000,
  formatHex,
  hueDistance,
  type LabTuple,
  type OklchColor,
  oklchToRgb,
  parseHex,
  type RgbTuple,
  rgbToLab,
  rgbToOklch,
  simulateCvd,
  wcagContrast,
} from "@/core/lib/colorMath";
import {
  type AuditAccent,
  buildAuditAccents,
  type CssTokenRecord,
  CVD_TYPES,
  DEFAULT_TIER_MIXES,
  deriveTagTiers,
  passesWcagGate,
  SYSTEM_ACCENTS,
  type TierMixSpec,
  worstPillContrast,
} from "./colorPareto";

export type ThemePolarity = "light" | "dark";
export type NonBrandAccent = string;

/** @public Optional site accent configuration for N-accent theme synthesis & auditing. */
export interface AccentSynthesisConfig {
  readonly systemAccents?: readonly Pick<
    WikiSystemAccent,
    "cssKey" | "cssVar" | "linkedToken" | "hueWindow"
  >[];
  readonly ctaToken?: string;
  readonly tagRulesHueWindow?: WikiAccentHueWindow;
}

export interface RoleHueOverride {
  min: number;
  max: number;
  target: number;
}

export type RoleHueOverrides = Partial<Record<NonBrandAccent, RoleHueOverride>>;

export interface ThemeSpec {
  id?: string;
  name?: string;
  description?: string;
  polarity: ThemePolarity;
  surfaceHue: number;
  surfaceChroma?: number;
  bgLightness?: number;
  brandHue: number;
  minContrast?: number;
  roleHueOverrides?: RoleHueOverrides;
}

interface ThemeRecipe extends ThemeSpec {
  id: string;
  name: string;
  description: string;
  surfaceChroma: number;
  bgLightness: number;
  minContrast: number;
}

interface NeutralTokens {
  "--clr-bg": string;
  "--clr-surface": string;
  "--clr-border": string;
  "--clr-control-border": string;
  "--clr-text": string;
  "--clr-muted": string;
}

interface ThemeTokens extends NeutralTokens {
  "--clr-brand": string;
  "--clr-active": string;
  "--clr-cta": string;
  "--clr-tag-rules": string;
  [key: `--clr-${string}`]: string;
}

interface AccentAuditEntry {
  name: AuditAccent;
  hex: string;
  oklch: OklchColor;
  minWcag: number;
  minApca: number;
  passes: boolean;
}

interface PairwiseDeltaEntry {
  pair: [AuditAccent, AuditAccent];
  deltaE: number;
}

export interface ThemeAuditReport {
  minContrastTarget: number;
  wcagSummary: {
    passed: number;
    total: number;
    allPass: boolean;
    /** Names of the checks that miss: accent names, "text", or "muted". */
    failing: string[];
    accentMinWcag: number;
    accentMinApca: number;
  };
  neutrals: {
    bgSurfaceDeltaL: number;
    textMinWcag: number;
    textMinApca: number;
    mutedMinWcag: number;
    borderSurfaceWcag: number;
    controlBorderMinWcag: number;
  };
  accents: AccentAuditEntry[];
  pairwiseDe: {
    matrix: Record<AuditAccent, Record<AuditAccent, number>>;
    weakestPair: PairwiseDeltaEntry;
  };
  cvd: {
    byType: Record<CvdType, PairwiseDeltaEntry>;
    worstOverall: PairwiseDeltaEntry & { type: CvdType };
  };
  systemSpread: {
    lMin: number;
    lMax: number;
    lSpread: number;
    cMin: number;
    cMax: number;
    cSpread: number;
    meanL: number;
    meanC: number;
  };
}

interface SynthesizedTheme {
  id: string;
  name: string;
  description: string;
  polarity: ThemePolarity;
  minContrast: number;
  spec: ThemeSpec & { id: string; description: string; minContrast: number };
  tokens: ThemeTokens;
  audit: ThemeAuditReport;
}

interface RoleHueWindow {
  light: readonly [number, number];
  dark: readonly [number, number];
  target: number;
}

interface AccentBand {
  lMin: number;
  lMax: number;
  cMin: number;
  cMax: number;
}

interface AccentCandidate {
  hex: string;
  rgb: RgbTuple;
  oklch: OklchColor;
  lab: LabTuple;
  advLab: LabTuple;
  cvdLabs: Record<CvdType, LabTuple>;
  minWcag: number;
  minApca: number;
  targetHue: number;
}

const DEFAULT_TAG_RULES_HUE_WINDOW: RoleHueWindow = {
  light: [338, 14],
  dark: [342, 18],
  target: 358,
};

const DEFAULT_ROLE_HUE_WINDOWS: Record<string, RoleHueWindow> = {
  power: { light: [218, 256], dark: [214, 248], target: 232 },
  might: { light: [36, 60], dark: [42, 62], target: 50 },
  guile: { light: [286, 318], dark: [288, 318], target: 300 },
  champ: { light: [138, 166], dark: [138, 166], target: 150 },
  "tag-rules": DEFAULT_TAG_RULES_HUE_WINDOW,
};

interface ResolvedAccentPlan {
  readonly systemKeys: readonly string[];
  readonly auditRoles: readonly string[];
  readonly hueWindows: Readonly<Record<string, RoleHueWindow>>;
  readonly ctaSourceRole: string;
  readonly cssTokenOrder: readonly string[];
}

function defaultHueWindowForIndex(
  index: number,
  total: number,
  brandHue: number,
): RoleHueWindow {
  const step = 360 / Math.max(1, total + 1);
  const center = wrapHue(brandHue + step * (index + 1));
  const span = Math.min(18, Math.max(10, Math.round(step * 0.35)));
  const minH = wrapHue(center - span);
  const maxH = wrapHue(center + span);
  return { light: [minH, maxH], dark: [minH, maxH], target: center };
}

function resolveCtaSourceRole(
  systemAccents: readonly Pick<
    WikiSystemAccent,
    "cssKey" | "cssVar" | "linkedToken"
  >[],
  ctaToken?: string,
): string {
  const linked = systemAccents.find((a) => a.linkedToken === "--clr-cta");
  if (linked) return linked.cssKey;
  if (ctaToken) {
    const normalized = ctaToken.replace(/^--clr-/, "");
    if (systemAccents.some((a) => a.cssKey === normalized)) return normalized;
  }
  return "brand";
}

function resolveAccentPlan(
  config?: AccentSynthesisConfig,
  brandHue = 22,
): ResolvedAccentPlan {
  if (!config?.systemAccents) {
    const systemKeys = [...SYSTEM_ACCENTS];
    return {
      systemKeys,
      auditRoles: buildAuditAccents(systemKeys),
      hueWindows: {
        ...DEFAULT_ROLE_HUE_WINDOWS,
        "tag-rules": config?.tagRulesHueWindow ?? DEFAULT_TAG_RULES_HUE_WINDOW,
      },
      ctaSourceRole: (config?.ctaToken ?? "--clr-champ").replace(/^--clr-/, ""),
      cssTokenOrder: [
        "--clr-bg",
        "--clr-surface",
        "--clr-border",
        "--clr-control-border",
        "--clr-text",
        "--clr-muted",
        "--clr-brand",
        ...systemKeys.map((k) => `--clr-${k}`),
        "--clr-active",
        "--clr-cta",
        "--clr-tag-rules",
      ],
    };
  }

  const systemKeys = config.systemAccents.map((a) => a.cssKey);
  const hueWindows: Record<string, RoleHueWindow> = {
    "tag-rules": config.tagRulesHueWindow ?? DEFAULT_TAG_RULES_HUE_WINDOW,
  };
  config.systemAccents.forEach((accent, index) => {
    hueWindows[accent.cssKey] =
      accent.hueWindow ??
      DEFAULT_ROLE_HUE_WINDOWS[accent.cssKey] ??
      defaultHueWindowForIndex(index, config.systemAccents!.length, brandHue);
  });

  return {
    systemKeys,
    auditRoles: buildAuditAccents(systemKeys),
    hueWindows,
    ctaSourceRole: resolveCtaSourceRole(config.systemAccents, config.ctaToken),
    cssTokenOrder: [
      "--clr-bg",
      "--clr-surface",
      "--clr-border",
      "--clr-control-border",
      "--clr-text",
      "--clr-muted",
      "--clr-brand",
      ...systemKeys.map((k) => `--clr-${k}`),
      "--clr-active",
      "--clr-cta",
      "--clr-tag-rules",
    ],
  };
}

/**
 * Starter theme recipes expressed solely as mood/constraint parameters.
 * Hex tokens are solved mathematically by synthesizeTheme().
 */
export const BUILT_IN_THEME_RECIPES: readonly ThemeRecipe[] = [
  {
    id: "light-vellum",
    name: "Ivory Vellum",
    description: "Warm archival ivory paper with deep garnet brand.",
    polarity: "light",
    surfaceHue: 78,
    surfaceChroma: 0.014,
    bgLightness: 0.905,
    brandHue: 22,
    minContrast: 4.5,
  },
  {
    id: "light-sage",
    name: "Botanical Folio",
    description: "Muted sage-stone low-glare daylight paper.",
    polarity: "light",
    surfaceHue: 145,
    surfaceChroma: 0.014,
    bgLightness: 0.895,
    brandHue: 200,
    minContrast: 4.5,
  },
  {
    id: "light-slate",
    name: "Glacier Ledger",
    description:
      "Cool blue-slate archival paper with deep sapphire-indigo brand.",
    polarity: "light",
    surfaceHue: 245,
    surfaceChroma: 0.016,
    bgLightness: 0.915,
    brandHue: 268,
    minContrast: 4.5,
    roleHueOverrides: {
      power: { min: 220, max: 240, target: 230 },
      guile: { min: 308, max: 328, target: 318 },
    },
  },
  {
    id: "light-linen",
    name: "Warm Linen",
    description: "Sun-bleached linen-sandstone paper with burnt-sienna brand.",
    polarity: "light",
    surfaceHue: 68,
    surfaceChroma: 0.022,
    bgLightness: 0.915,
    brandHue: 38,
    minContrast: 4.5,
    roleHueOverrides: {
      might: { min: 66, max: 84, target: 74 },
      "tag-rules": { min: 4, max: 18, target: 10 },
    },
  },
  {
    id: "light-lavender",
    name: "Arcane Folio",
    description: "Soft lavender-stone paper with rich imperial plum brand.",
    polarity: "light",
    surfaceHue: 300,
    surfaceChroma: 0.016,
    bgLightness: 0.918,
    brandHue: 332,
    minContrast: 4.5,
    roleHueOverrides: {
      power: { min: 240, max: 256, target: 248 },
      might: { min: 50, max: 66, target: 58 },
      guile: { min: 284, max: 298, target: 292 },
    },
  },
  {
    id: "light-moss",
    name: "Herbarium",
    description:
      "Warm sage-parchment daylight paper with deep emerald-forest brand.",
    polarity: "light",
    surfaceHue: 112,
    surfaceChroma: 0.022,
    bgLightness: 0.915,
    brandHue: 164,
    minContrast: 4.5,
    roleHueOverrides: {
      might: { min: 50, max: 66, target: 58 },
      champ: { min: 116, max: 132, target: 124 },
    },
  },
  {
    id: "light-rose",
    name: "Wax & Vellum",
    description: "Dusty-rose parchment with deep burgundy-mulberry brand.",
    polarity: "light",
    surfaceHue: 18,
    surfaceChroma: 0.018,
    bgLightness: 0.915,
    brandHue: 356,
    minContrast: 4.5,
    roleHueOverrides: {
      might: { min: 52, max: 68, target: 60 },
      "tag-rules": { min: 20, max: 34, target: 28 },
    },
  },
  {
    id: "light-high-contrast",
    name: "High-Contrast Parchment",
    description:
      "Crisp off-white paper with ultramarine ink targeting WCAG AAA (>= 7.0:1).",
    polarity: "light",
    surfaceHue: 85,
    surfaceChroma: 0.008,
    bgLightness: 0.935,
    brandHue: 270,
    minContrast: 7.0,
    roleHueOverrides: {
      power: { min: 218, max: 238, target: 228 },
      guile: { min: 316, max: 332, target: 324 },
    },
  },
  {
    id: "light-aon",
    name: "Classic Reference",
    description:
      "Neutral alabaster reference sheet with classic ruby-crimson brand.",
    polarity: "light",
    surfaceHue: 250,
    surfaceChroma: 0.002,
    bgLightness: 0.93,
    brandHue: 20,
    minContrast: 4.5,
    roleHueOverrides: {
      might: { min: 56, max: 72, target: 62 },
    },
  },
  {
    id: "dark-obsidian",
    name: "Obsidian & Brass",
    description: "Neutral charcoal dark slate with warm antique brass brand.",
    polarity: "dark",
    surfaceHue: 250,
    surfaceChroma: 0.012,
    bgLightness: 0.205,
    brandHue: 86,
    minContrast: 4.5,
  },
  {
    id: "dark-forest",
    name: "Verdant Library",
    description: "Deep pine-slate study hall with warm honey-amber brand.",
    polarity: "dark",
    surfaceHue: 162,
    surfaceChroma: 0.024,
    bgLightness: 0.205,
    brandHue: 74,
    minContrast: 4.5,
  },
  {
    id: "dark-plum",
    name: "Arcane Twilight",
    description:
      "Muted aubergine-indigo dark surface with celestial aqua-silver brand.",
    polarity: "dark",
    surfaceHue: 292,
    surfaceChroma: 0.032,
    bgLightness: 0.21,
    brandHue: 186,
    minContrast: 4.5,
  },
  {
    id: "dark-high-contrast",
    name: "High-Contrast Ink",
    description:
      "Ultra-legible dark slate with bright gold brand targeting WCAG AAA (>= 7.0:1).",
    polarity: "dark",
    surfaceHue: 245,
    surfaceChroma: 0.014,
    bgLightness: 0.145,
    brandHue: 92,
    minContrast: 7.0,
  },
  {
    id: "dark-aon",
    name: "Archives of Nethys",
    description:
      "Classic AoNPRD neutral dark charcoal with luminous Nethys crimson-ruby brand.",
    polarity: "dark",
    surfaceHue: 240,
    surfaceChroma: 0.004,
    bgLightness: 0.195,
    brandHue: 18,
    minContrast: 4.5,
  },
  {
    id: "dark-orc",
    name: "Orchives",
    description:
      "Deep war-paint obsidian-green dark with vibrant Orc neon-lime brand.",
    polarity: "dark",
    surfaceHue: 142,
    surfaceChroma: 0.022,
    bgLightness: 0.155,
    brandHue: 126,
    minContrast: 4.5,
    roleHueOverrides: {
      champ: { min: 158, max: 170, target: 164 },
    },
  },
];

function wrapHue(h: number): number {
  return ((h % 360) + 360) % 360;
}

function inGamutRgb(L: number, C: number, H: number): RgbTuple {
  let chroma = C;
  while (chroma >= 0) {
    const rgb = oklchToRgb(L, chroma, wrapHue(H));
    if (rgb) return rgb;
    chroma -= 0.002;
  }
  return oklchToRgb(L, 0, 0) ?? [128, 128, 128];
}

function minSurfaceWcag(
  rgb: RgbTuple,
  bgRgb: RgbTuple,
  surfaceRgb: RgbTuple,
): number {
  return Math.min(wcagContrast(rgb, bgRgb), wcagContrast(rgb, surfaceRgb));
}

function minSurfaceApca(
  rgb: RgbTuple,
  bgRgb: RgbTuple,
  surfaceRgb: RgbTuple,
): number {
  return Math.min(
    Math.abs(apcaContrast(rgb, bgRgb)),
    Math.abs(apcaContrast(rgb, surfaceRgb)),
  );
}

function lightnessSteps(startL: number, endL: number, step: number): number[] {
  const count = Math.max(1, Math.floor(Math.abs(endL - startL) / step) + 1);
  const delta = endL >= startL ? step : -step;
  return Array.from({ length: count }, (_, i) => startL + i * delta);
}

function searchLightness(
  startL: number,
  endL: number,
  step: number,
  buildRgb: (L: number) => RgbTuple,
  predicate: (rgb: RgbTuple, L: number) => boolean,
): RgbTuple {
  const levels = lightnessSteps(startL, endL, step);
  const match = levels.find((L) => predicate(buildRgb(L), L));
  return buildRgb(match ?? levels[levels.length - 1]);
}

function solveTextRgb(
  isDark: boolean,
  hue: number,
  chroma: number,
  bgRgb: RgbTuple,
  surfaceRgb: RgbTuple,
  targetWcag: number,
): RgbTuple {
  const startL = isDark ? 0.9 : 0.24;
  const endL = isDark ? 0.99 : 0.05;
  const targetApca = targetWcag >= 12 ? 92 : 86;
  return searchLightness(
    startL,
    endL,
    0.005,
    (L) => inGamutRgb(L, chroma, hue),
    (rgb) =>
      minSurfaceWcag(rgb, bgRgb, surfaceRgb) >= targetWcag &&
      minSurfaceApca(rgb, bgRgb, surfaceRgb) >= targetApca,
  );
}

function solveMutedRgb(
  isDark: boolean,
  hue: number,
  chroma: number,
  bgRgb: RgbTuple,
  surfaceRgb: RgbTuple,
  targetWcag: number,
  textL: number,
): RgbTuple {
  const startL = isDark
    ? Math.max(0.66, textL - 0.16)
    : Math.min(0.56, textL + 0.24);
  const endL = isDark ? textL - 0.08 : textL + 0.08;
  return searchLightness(
    startL,
    endL,
    0.005,
    (L) => inGamutRgb(L, chroma, hue),
    (rgb) => minSurfaceWcag(rgb, bgRgb, surfaceRgb) >= targetWcag,
  );
}

function solveBorderRgb(
  isDark: boolean,
  hue: number,
  chroma: number,
  surfaceRgb: RgbTuple,
  surfaceL: number,
  minRatio: number,
): RgbTuple {
  const startL = isDark ? surfaceL + 0.1 : surfaceL - 0.1;
  const endL = isDark ? 0.65 : 0.45;
  return searchLightness(
    startL,
    endL,
    0.008,
    (L) => inGamutRgb(L, chroma, hue),
    (rgb) => wcagContrast(rgb, surfaceRgb) >= minRatio,
  );
}

function solveControlBorderRgb(
  isDark: boolean,
  hue: number,
  chroma: number,
  bgRgb: RgbTuple,
  surfaceRgb: RgbTuple,
  bgL: number,
  surfaceL: number,
  minRatio: number,
): RgbTuple {
  const startL = isDark ? surfaceL + 0.14 : Math.min(bgL, surfaceL) - 0.14;
  const endL = isDark ? 0.85 : 0.22;
  return searchLightness(
    startL,
    endL,
    0.004,
    (L) => inGamutRgb(L, chroma, hue),
    (rgb) => minSurfaceWcag(rgb, bgRgb, surfaceRgb) >= minRatio,
  );
}

function neutralTargets(
  isDark: boolean,
  minContrast: number,
): {
  textTargetWcag: number;
  mutedTargetWcag: number;
  borderTargetWcag: number;
  controlBorderTargetWcag: number;
  textChromaCap: number;
} {
  const isHighContrast = minContrast >= 7;
  return {
    textTargetWcag: isHighContrast ? 12.5 : 10.5,
    mutedTargetWcag: Math.max(5.2, minContrast + 0.2),
    borderTargetWcag: isHighContrast ? 2.1 : 1.55,
    controlBorderTargetWcag: isHighContrast ? 4.5 : 3.15,
    textChromaCap: isDark ? 0.022 : 0.012,
  };
}

function resolveBgAndSurfaceL(
  isDark: boolean,
  bgLightness: number | undefined,
): { bgL: number; surfaceL: number } {
  const bgL = bgLightness ?? (isDark ? 0.21 : 0.9);
  const surfaceL = isDark
    ? Math.min(0.32, bgL + 0.048)
    : Math.min(0.965, bgL + 0.036);
  return { bgL, surfaceL };
}

/**
 * Mathematically synthesize neutral surface, border, text, and muted tokens in OKLCH.
 */
export function synthesizeNeutrals(
  spec: Partial<ThemeSpec> = {},
): NeutralTokens {
  const {
    polarity = "dark",
    surfaceHue = 250,
    surfaceChroma = 0.015,
    bgLightness = undefined,
    minContrast = 4.5,
  } = spec;
  const isDark = polarity === "dark";
  const { bgL, surfaceL } = resolveBgAndSurfaceL(isDark, bgLightness);
  const targets = neutralTargets(isDark, minContrast);

  const bgRgb = inGamutRgb(bgL, surfaceChroma, surfaceHue);
  const surfaceRgb = inGamutRgb(surfaceL, surfaceChroma * 1.05, surfaceHue);
  const textRgb = solveTextRgb(
    isDark,
    surfaceHue,
    Math.min(surfaceChroma * 0.65, targets.textChromaCap),
    bgRgb,
    surfaceRgb,
    targets.textTargetWcag,
  );
  const mutedRgb = solveMutedRgb(
    isDark,
    surfaceHue,
    Math.min(surfaceChroma * 0.9, 0.028),
    bgRgb,
    surfaceRgb,
    targets.mutedTargetWcag,
    rgbToOklch(textRgb).L,
  );
  const borderChroma = Math.min(surfaceChroma * 1.2, 0.04);
  const borderRgb = solveBorderRgb(
    isDark,
    surfaceHue,
    borderChroma,
    surfaceRgb,
    surfaceL,
    targets.borderTargetWcag,
  );
  const controlBorderRgb = solveControlBorderRgb(
    isDark,
    surfaceHue,
    borderChroma,
    bgRgb,
    surfaceRgb,
    bgL,
    surfaceL,
    targets.controlBorderTargetWcag,
  );

  return {
    "--clr-bg": formatHex(bgRgb),
    "--clr-surface": formatHex(surfaceRgb),
    "--clr-border": formatHex(borderRgb),
    "--clr-control-border": formatHex(controlBorderRgb),
    "--clr-text": formatHex(textRgb),
    "--clr-muted": formatHex(mutedRgb),
  };
}

function accentBand(isDark: boolean, minContrast: number): AccentBand {
  if (isDark) {
    return minContrast >= 7
      ? { lMin: 0.78, lMax: 0.89, cMin: 0.09, cMax: 0.155 }
      : { lMin: 0.74, lMax: 0.81, cMin: 0.1, cMax: 0.15 };
  }
  return minContrast >= 7
    ? { lMin: 0.22, lMax: 0.38, cMin: 0.085, cMax: 0.17 }
    : { lMin: 0.36, lMax: 0.46, cMin: 0.1, cMax: 0.175 };
}

function expandHueSamples(
  minHue: number,
  maxHue: number,
  step: number,
): number[] {
  const end = minHue <= maxHue ? maxHue : maxHue + 360;
  const count = Math.floor((end - minHue) / step) + 1;
  return Array.from({ length: count }, (_, i) => wrapHue(minHue + i * step));
}

function hueWindowForRole(
  role: AuditAccent,
  isDark: boolean,
  brandHue: number,
  plan: ResolvedAccentPlan,
  overrides?: RoleHueOverrides,
): { hues: number[]; targetHue: number } {
  if (role === "brand") {
    return {
      hues: expandHueSamples(wrapHue(brandHue - 12), wrapHue(brandHue + 12), 4),
      targetHue: wrapHue(brandHue),
    };
  }
  const override = overrides?.[role];
  if (override) {
    return {
      hues: expandHueSamples(wrapHue(override.min), wrapHue(override.max), 4),
      targetHue: wrapHue(override.target),
    };
  }
  const spec = plan.hueWindows[role] ?? DEFAULT_TAG_RULES_HUE_WINDOW;
  const [minH, maxH] = isDark ? spec.dark : spec.light;
  return {
    hues: expandHueSamples(minH, maxH, 4),
    targetHue: spec.target,
  };
}

function buildAccentCandidate(
  rgb: RgbTuple,
  neutralTokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  targetHue: number,
): AccentCandidate {
  const bgRgb = parseHex(neutralTokens["--clr-bg"]);
  const surfaceRgb = parseHex(neutralTokens["--clr-surface"]);
  const tiers = deriveTagTiers(rgb, neutralTokens, isDark, tierMixes);
  const cvdLabs = Object.fromEntries(
    CVD_TYPES.map((type) => [type, rgbToLab(simulateCvd(rgb, type))]),
  ) as Record<CvdType, LabTuple>;
  return {
    hex: formatHex(rgb),
    rgb,
    oklch: rgbToOklch(rgb),
    lab: rgbToLab(rgb),
    advLab: rgbToLab(tiers.adv),
    cvdLabs,
    minWcag: Math.min(
      wcagContrast(rgb, bgRgb),
      wcagContrast(rgb, surfaceRgb),
      worstPillContrast(neutralTokens, tiers.basic),
      worstPillContrast(neutralTokens, tiers.base),
      worstPillContrast(neutralTokens, tiers.adv),
    ),
    minApca: minSurfaceApca(rgb, bgRgb, surfaceRgb),
    targetHue,
  };
}

function sampleBandValues(min: number, max: number, step: number): number[] {
  const count = Math.max(1, Math.floor((max - min + 1e-9) / step) + 1);
  return Array.from({ length: count }, (_, i) => min + i * step);
}

function collectHueRgbSlice(
  L: number,
  C: number,
  hues: number[],
  seen: Set<string>,
): RgbTuple[] {
  const rgbs: RgbTuple[] = [];
  for (const H of hues) {
    const rgb = oklchToRgb(L, C, H);
    if (!rgb) continue;
    const hex = formatHex(rgb);
    if (seen.has(hex)) continue;
    seen.add(hex);
    rgbs.push(rgb);
  }
  return rgbs;
}

function collectBandRgbs(band: AccentBand, hues: number[]): RgbTuple[] {
  const seen = new Set<string>();
  const lVals = sampleBandValues(band.lMin, band.lMax, 0.015);
  const cVals = sampleBandValues(band.cMin, band.cMax, 0.012);
  return lVals.flatMap((L) =>
    cVals.flatMap((C) => collectHueRgbSlice(L, C, hues, seen)),
  );
}

function sampleRoleCandidates(
  role: AuditAccent,
  neutralTokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  spec: ThemeSpec,
  band: AccentBand,
  plan: ResolvedAccentPlan,
): AccentCandidate[] {
  const { hues, targetHue } = hueWindowForRole(
    role,
    isDark,
    spec.brandHue,
    plan,
    spec.roleHueOverrides,
  );
  const minContrast = spec.minContrast ?? 4.5;
  return collectBandRgbs(band, hues)
    .filter((rgb) =>
      passesWcagGate(rgb, neutralTokens, isDark, tierMixes, minContrast),
    )
    .map((rgb) =>
      buildAccentCandidate(rgb, neutralTokens, isDark, tierMixes, targetHue),
    );
}

function buildSingleRolePool(
  role: AuditAccent,
  neutralTokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  spec: ThemeSpec,
  band: AccentBand,
  plan: ResolvedAccentPlan,
): AccentCandidate[] {
  const primary = sampleRoleCandidates(
    role,
    neutralTokens,
    isDark,
    tierMixes,
    spec,
    band,
    plan,
  );
  if (primary.length > 0) return primary;
  const fallbackBand: AccentBand = isDark
    ? { lMin: 0.66, lMax: 0.94, cMin: 0.06, cMax: 0.22 }
    : { lMin: 0.16, lMax: 0.54, cMin: 0.06, cMax: 0.24 };
  const fallback = sampleRoleCandidates(
    role,
    neutralTokens,
    isDark,
    tierMixes,
    spec,
    fallbackBand,
    plan,
  );
  if (fallback.length === 0) {
    throw new Error(`No WCAG-passing candidates found for role "${role}"`);
  }
  return fallback;
}

function buildRolePools(
  neutralTokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  spec: ThemeSpec,
  plan: ResolvedAccentPlan,
): Record<AuditAccent, AccentCandidate[]> {
  const band = accentBand(isDark, spec.minContrast ?? 4.5);
  return Object.fromEntries(
    plan.auditRoles.map((role) => [
      role,
      buildSingleRolePool(
        role,
        neutralTokens,
        isDark,
        tierMixes,
        spec,
        band,
        plan,
      ),
    ]),
  ) as Record<AuditAccent, AccentCandidate[]>;
}

function meanStat<T>(list: readonly T[], getter: (item: T) => number): number {
  if (list.length === 0) return 0;
  return list.reduce((sum, item) => sum + getter(item), 0) / list.length;
}

function pickClosestToTarget(
  pool: AccentCandidate[],
  targetL: number,
  targetC: number,
): AccentCandidate {
  const score = (cand: AccentCandidate) =>
    Math.abs(cand.oklch.L - targetL) * 2 +
    Math.abs(cand.oklch.C - targetC) * 2 +
    hueDistance(cand.oklch.H, cand.targetHue) / 90;
  return pool.reduce((best, cand) => (score(cand) < score(best) ? cand : best));
}

function initialSelection(
  pools: Record<AuditAccent, AccentCandidate[]>,
  plan: ResolvedAccentPlan,
): Record<AuditAccent, AccentCandidate> {
  const basisRoles = plan.systemKeys.length > 0 ? plan.systemKeys : ["brand"];
  const sysMeansL = basisRoles.map((r) => meanStat(pools[r], (c) => c.oklch.L));
  const sysMeansC = basisRoles.map((r) => meanStat(pools[r], (c) => c.oklch.C));
  const targetL = meanStat(sysMeansL, (x) => x);
  const targetC = meanStat(sysMeansC, (x) => x);
  return Object.fromEntries(
    plan.auditRoles.map((role) => [
      role,
      pickClosestToTarget(pools[role], targetL, targetC),
    ]),
  ) as Record<AuditAccent, AccentCandidate>;
}

function pairSeparation(cand: AccentCandidate, other: AccentCandidate): number {
  return Math.min(
    deltaE2000(cand.lab, other.lab),
    deltaE2000(cand.advLab, other.lab),
    deltaE2000(cand.lab, other.advLab),
  );
}

function pairCvdSeparation(
  cand: AccentCandidate,
  other: AccentCandidate,
): number {
  return Math.min(
    ...CVD_TYPES.map((type) =>
      deltaE2000(cand.cvdLabs[type], other.cvdLabs[type]),
    ),
  );
}

function minPairMetrics(
  cand: AccentCandidate,
  others: AccentCandidate[],
): { minDe: number; minCvd: number } {
  return {
    minDe: Math.min(...others.map((other) => pairSeparation(cand, other))),
    minCvd: Math.min(...others.map((other) => pairCvdSeparation(cand, other))),
  };
}

function scoreRoleCandidate(
  role: AuditAccent,
  cand: AccentCandidate,
  selected: Record<AuditAccent, AccentCandidate>,
  surfaceLab: LabTuple,
  plan: ResolvedAccentPlan,
): number {
  const others = plan.auditRoles
    .filter((r) => r !== role)
    .map((r) => selected[r]);
  const { minDe, minCvd } = minPairMetrics(cand, others);
  const otherSystems = plan.systemKeys
    .filter((r) => r !== role)
    .map((r) => selected[r]);
  const parityDist =
    otherSystems.length > 0
      ? 100 *
        Math.hypot(
          cand.oklch.L - meanStat(otherSystems, (c) => c.oklch.L),
          cand.oklch.C - meanStat(otherSystems, (c) => c.oklch.C),
        )
      : 0;
  const parityWeight = plan.systemKeys.includes(role) ? 1.8 : 0.45;
  const hueWeight = role === "brand" ? 0.55 : 0.16;
  const surfaceSep = Math.min(deltaE2000(cand.lab, surfaceLab), 58);

  return (
    Math.min(minDe, 26) * 1.4 +
    Math.min(minCvd, 15) * 1.7 +
    Math.min(cand.minApca, 90) * 0.18 +
    surfaceSep * 0.14 -
    parityDist * parityWeight -
    hueDistance(cand.oklch.H, cand.targetHue) * hueWeight
  );
}

function pickBestForRole(
  role: AuditAccent,
  pool: AccentCandidate[],
  selected: Record<AuditAccent, AccentCandidate>,
  surfaceLab: LabTuple,
  plan: ResolvedAccentPlan,
): AccentCandidate {
  return pool.reduce(
    (best, cand) => {
      const score = scoreRoleCandidate(role, cand, selected, surfaceLab, plan);
      return score > best.score ? { cand, score } : best;
    },
    { cand: selected[role], score: Number.NEGATIVE_INFINITY },
  ).cand;
}

function optimizeAccentSet(
  pools: Record<AuditAccent, AccentCandidate[]>,
  surfaceLab: LabTuple,
  plan: ResolvedAccentPlan,
): Record<AuditAccent, AccentCandidate> {
  const selected = initialSelection(pools, plan);
  for (let round = 0; round < 4; round++) {
    for (const role of plan.auditRoles) {
      selected[role] = pickBestForRole(
        role,
        pools[role],
        selected,
        surfaceLab,
        plan,
      );
    }
  }
  return selected;
}

function uniqueAccentPairs(
  auditRoles: readonly AuditAccent[],
): [AuditAccent, AuditAccent][] {
  const pairs: [AuditAccent, AuditAccent][] = [];
  for (let i = 0; i < auditRoles.length; i++) {
    for (let j = i + 1; j < auditRoles.length; j++) {
      pairs.push([auditRoles[i], auditRoles[j]]);
    }
  }
  return pairs;
}

function computePairwiseDe(
  tokens: CssTokenRecord,
  auditRoles: readonly AuditAccent[],
): {
  matrix: Record<AuditAccent, Record<AuditAccent, number>>;
  weakestPair: PairwiseDeltaEntry;
} {
  const labs = Object.fromEntries(
    auditRoles.map((name) => [
      name,
      rgbToLab(parseHex(tokens[`--clr-${name}`])),
    ]),
  ) as Record<AuditAccent, LabTuple>;
  const matrix = Object.fromEntries(
    auditRoles.map((a) => [
      a,
      Object.fromEntries(
        auditRoles.map((b) => [b, a === b ? 0 : deltaE2000(labs[a], labs[b])]),
      ),
    ]),
  ) as Record<AuditAccent, Record<AuditAccent, number>>;
  const weakestPair = uniqueAccentPairs(auditRoles)
    .map(
      ([a, b]): PairwiseDeltaEntry => ({ pair: [a, b], deltaE: matrix[a][b] }),
    )
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
  return { matrix, weakestPair };
}

function worstCvdPairForType(
  tokens: CssTokenRecord,
  type: CvdType,
  auditRoles: readonly AuditAccent[],
): PairwiseDeltaEntry {
  const labs = Object.fromEntries(
    auditRoles.map((name) => [
      name,
      rgbToLab(simulateCvd(parseHex(tokens[`--clr-${name}`]), type)),
    ]),
  ) as Record<AuditAccent, LabTuple>;
  return uniqueAccentPairs(auditRoles)
    .map(
      ([a, b]): PairwiseDeltaEntry => ({
        pair: [a, b],
        deltaE: deltaE2000(labs[a], labs[b]),
      }),
    )
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
}

function computeCvdWorstPairs(
  tokens: CssTokenRecord,
  auditRoles: readonly AuditAccent[],
): {
  byType: Record<CvdType, PairwiseDeltaEntry>;
  worstOverall: PairwiseDeltaEntry & { type: CvdType };
} {
  const entries = CVD_TYPES.map(
    (type) => [type, worstCvdPairForType(tokens, type, auditRoles)] as const,
  );
  const byType = Object.fromEntries(entries) as Record<
    CvdType,
    PairwiseDeltaEntry
  >;
  const worstOverall = entries
    .map(([type, info]) => ({ type, ...info }))
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
  return { byType, worstOverall };
}

function computeSystemSpread(
  tokens: CssTokenRecord,
  systemKeys: readonly string[],
): {
  lMin: number;
  lMax: number;
  lSpread: number;
  cMin: number;
  cMax: number;
  cSpread: number;
  meanL: number;
  meanC: number;
} {
  if (systemKeys.length === 0) {
    return {
      lMin: 0,
      lMax: 0,
      lSpread: 0,
      cMin: 0,
      cMax: 0,
      cSpread: 0,
      meanL: 0,
      meanC: 0,
    };
  }
  const stats = systemKeys.map((name) =>
    rgbToOklch(parseHex(tokens[`--clr-${name}`])),
  );
  const ls = stats.map((s) => s.L);
  const cs = stats.map((s) => s.C);
  const lMin = Math.min(...ls);
  const lMax = Math.max(...ls);
  const cMin = Math.min(...cs);
  const cMax = Math.max(...cs);
  return {
    lMin,
    lMax,
    lSpread: lMax - lMin,
    cMin,
    cMax,
    cSpread: cMax - cMin,
    meanL: meanStat(ls, (x) => x),
    meanC: meanStat(cs, (x) => x),
  };
}

function auditSingleAccent(
  accent: AuditAccent,
  tokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  minContrast: number,
): AccentAuditEntry {
  const bgRgb = parseHex(tokens["--clr-bg"]);
  const surfaceRgb = parseHex(tokens["--clr-surface"]);
  const rgb = parseHex(tokens[`--clr-${accent}`]);
  const tiers = deriveTagTiers(rgb, tokens, isDark, tierMixes);
  const minWcag = Math.min(
    wcagContrast(rgb, bgRgb),
    wcagContrast(rgb, surfaceRgb),
    worstPillContrast(tokens, tiers.basic),
    worstPillContrast(tokens, tiers.base),
    worstPillContrast(tokens, tiers.adv),
  );
  return {
    name: accent,
    hex: tokens[`--clr-${accent}`],
    oklch: rgbToOklch(rgb),
    minWcag,
    minApca: minSurfaceApca(rgb, bgRgb, surfaceRgb),
    passes: minWcag >= minContrast,
  };
}

function auditAccentChecks(
  tokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  minContrast: number,
  auditRoles: readonly AuditAccent[],
): { checks: AccentAuditEntry[]; minWcag: number; minApca: number } {
  const checks = auditRoles.map((accent) =>
    auditSingleAccent(accent, tokens, isDark, tierMixes, minContrast),
  );
  return {
    checks,
    minWcag: Math.min(...checks.map((c) => c.minWcag)),
    minApca: Math.min(...checks.map((c) => c.minApca)),
  };
}

/**
 * Audit a complete theme palette (live or synthesized) across WCAG, APCA,
 * pairwise CIEDE2000, Machado CVD, and system OKLCH (L, C) spread.
 */
export function auditThemePalette(
  tokens: CssTokenRecord,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
  minContrast = 4.5,
  accentConfig?: AccentSynthesisConfig,
): ThemeAuditReport {
  const plan = resolveAccentPlan(accentConfig);
  const bgRgb = parseHex(tokens["--clr-bg"]);
  const surfaceRgb = parseHex(tokens["--clr-surface"]);
  const textRgb = parseHex(tokens["--clr-text"]);
  const mutedRgb = parseHex(tokens["--clr-muted"]);
  const borderRgb = parseHex(tokens["--clr-border"]);

  const { checks, minWcag, minApca } = auditAccentChecks(
    tokens,
    isDark,
    tierMixes,
    minContrast,
    plan.auditRoles,
  );
  const textMinWcag = minSurfaceWcag(textRgb, bgRgb, surfaceRgb);
  const textMinApca = minSurfaceApca(textRgb, bgRgb, surfaceRgb);
  const mutedMinWcag = minSurfaceWcag(mutedRgb, bgRgb, surfaceRgb);
  const borderSurfaceWcag = wcagContrast(borderRgb, surfaceRgb);
  const controlBorderHex = tokens["--clr-control-border"];
  const controlBorderMinWcag = controlBorderHex
    ? minSurfaceWcag(parseHex(controlBorderHex), bgRgb, surfaceRgb)
    : borderSurfaceWcag;
  const bgSurfaceDeltaL = Math.abs(
    rgbToOklch(surfaceRgb).L - rgbToOklch(bgRgb).L,
  );

  const allChecks = [
    ...checks,
    { name: "text", passes: textMinWcag >= 10 && textMinApca >= 85 },
    { name: "muted", passes: mutedMinWcag >= Math.max(5.0, minContrast) },
  ];
  const failing = allChecks.filter((c) => !c.passes).map((c) => c.name);
  const passed = allChecks.length - failing.length;

  return {
    minContrastTarget: minContrast,
    wcagSummary: {
      passed,
      total: allChecks.length,
      allPass: failing.length === 0,
      failing,
      accentMinWcag: minWcag,
      accentMinApca: minApca,
    },
    neutrals: {
      bgSurfaceDeltaL,
      textMinWcag,
      textMinApca,
      mutedMinWcag,
      borderSurfaceWcag,
      controlBorderMinWcag,
    },
    accents: checks,
    pairwiseDe: computePairwiseDe(tokens, plan.auditRoles),
    cvd: computeCvdWorstPairs(tokens, plan.auditRoles),
    systemSpread: computeSystemSpread(tokens, plan.systemKeys),
  };
}

function assembleThemeTokens(
  neutrals: NeutralTokens,
  chosen: Record<AuditAccent, AccentCandidate>,
  plan: ResolvedAccentPlan,
): ThemeTokens {
  const systemEntries = Object.fromEntries(
    plan.systemKeys.map((key) => [`--clr-${key}`, chosen[key].hex]),
  );
  const ctaCandidate = chosen[plan.ctaSourceRole] ?? chosen.brand;
  return {
    ...neutrals,
    "--clr-brand": chosen.brand.hex,
    ...systemEntries,
    "--clr-active": chosen.brand.hex,
    "--clr-cta": ctaCandidate.hex,
    "--clr-tag-rules": chosen["tag-rules"].hex,
  };
}

/**
 * Solve the accent tokens against fixed neutrals, so hand-tuned surfaces and
 * text stay exactly as they are. Throws when no accent can meet the contrast
 * target on those surfaces.
 */
export function harmonizeAccents(
  neutrals: NeutralTokens,
  spec: ThemeSpec,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
  accentConfig?: AccentSynthesisConfig,
): ThemeTokens {
  const isDark = spec.polarity === "dark";
  const plan = resolveAccentPlan(accentConfig, spec.brandHue);
  const surfaceLab = rgbToLab(parseHex(neutrals["--clr-surface"]));
  const pools = buildRolePools({ ...neutrals }, isDark, tierMixes, spec, plan);
  return assembleThemeTokens(
    neutrals,
    optimizeAccentSet(pools, surfaceLab, plan),
    plan,
  );
}

/**
 * Mathematically synthesize a complete theme palette for any N configured system accents.
 */
export function synthesizeTheme(
  spec: ThemeSpec,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
  accentConfig?: AccentSynthesisConfig,
): SynthesizedTheme {
  const resolved = {
    id: "custom-theme",
    description: "",
    minContrast: 4.5,
    ...spec,
  };
  const isDark = resolved.polarity === "dark";
  const tokens = harmonizeAccents(
    synthesizeNeutrals(resolved),
    resolved,
    tierMixes,
    accentConfig,
  );

  return {
    id: resolved.id,
    name: resolved.name ?? resolved.id,
    description: resolved.description,
    polarity: isDark ? "dark" : "light",
    minContrast: resolved.minContrast,
    spec: resolved,
    tokens,
    audit: auditThemePalette(
      { ...tokens },
      isDark,
      tierMixes,
      resolved.minContrast,
      accentConfig,
    ),
  };
}

/**
 * Emit a ready-to-paste CSS block matching site theme conventions.
 */
export function formatThemeCss(
  theme: Pick<SynthesizedTheme, "id" | "polarity" | "tokens">,
  accentConfig?: AccentSynthesisConfig,
): string {
  const plan = resolveAccentPlan(accentConfig);
  const lines = [
    `:root[data-theme="${theme.id}"] {`,
    `  color-scheme: ${theme.polarity};`,
    ...plan.cssTokenOrder
      .filter((key) => theme.tokens[key as keyof ThemeTokens] !== undefined)
      .map((key) => `  ${key}: ${theme.tokens[key as keyof ThemeTokens]};`),
    "}",
  ];
  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderSystemRowHtml(
  systemName: string,
  theme: SynthesizedTheme,
): string {
  const hex = theme.tokens[`--clr-${systemName}`];
  const label = systemName.charAt(0).toUpperCase() + systemName.slice(1);
  return `
    <div class="sys-row" style="--clr-ns:${hex}">
      <span class="sys-name">${label}</span>
      <code class="hex-chip">${hex}</code>
      <span class="pill pill-base">Base</span>
      <span class="pill pill-basic">Basic</span>
      <span class="pill pill-adv">Advanced</span>
      <span class="pill pill-rules">Rules</span>
    </div>`;
}

function renderThemeCardHtml(
  theme: SynthesizedTheme,
  plan: ResolvedAccentPlan,
): string {
  const t = theme.tokens;
  const a = theme.audit;
  const vars = plan.cssTokenOrder
    .filter((k) => t[k as keyof ThemeTokens] !== undefined)
    .map((k) => `${k}:${t[k as keyof ThemeTokens]}`)
    .join(";");
  const rows = plan.systemKeys
    .map((s) => renderSystemRowHtml(s, theme))
    .join("");
  const weakPair = a.pairwiseDe.weakestPair;
  const worstCvd = a.cvd.worstOverall;

  return `
  <section class="theme-card" data-polarity="${theme.polarity}" style="${vars}">
    <header class="card-head">
      <div>
        <h2>${escapeHtml(theme.name)}</h2>
        <p class="subtitle"><code>${escapeHtml(theme.id)}</code> · ${escapeHtml(theme.description)}</p>
      </div>
      <div class="btn-group">
        <span class="btn-solid" style="background:var(--clr-brand)">Brand CTA</span>
        <span class="btn-solid" style="background:var(--clr-cta)">Shop CTA</span>
      </div>
    </header>
    <div class="surface-box">
      <p class="prose"><strong>Body text</strong> on raised surface (<code>${t["--clr-surface"]}</code>) over canvas (<code>${t["--clr-bg"]}</code>).</p>
      <p class="muted">Muted metadata · Border <code>${t["--clr-border"]}</code> · Brand <code>${t["--clr-brand"]}</code> · Rules <code>${t["--clr-tag-rules"]}</code></p>
      <div class="systems">${rows}</div>
    </div>
    <footer class="scorecard">
      <span>WCAG ${a.wcagSummary.passed}/${a.wcagSummary.total} (min ${a.wcagSummary.accentMinWcag.toFixed(2)}:1)</span>
      <span>APCA min ${a.wcagSummary.accentMinApca.toFixed(1)}</span>
      <span>Min ΔE₀₀ ${weakPair.deltaE.toFixed(1)} (${weakPair.pair.join("/")})</span>
      <span>Min CVD ΔE₀₀ ${worstCvd.deltaE.toFixed(1)} (${worstCvd.type.slice(0, 4)} ${worstCvd.pair.join("/")})</span>
      <span>Spread ΔL ${a.systemSpread.lSpread.toFixed(3)} · ΔC ${a.systemSpread.cSpread.toFixed(3)}</span>
    </footer>
  </section>`;
}

/**
 * Generate a self-contained HTML comparison sheet with zero external assets.
 */
export function renderThemePreviewHtml(
  themes: SynthesizedTheme[],
  accentConfig?: AccentSynthesisConfig,
  title = "Synthesized Theme Palette Comparison",
): string {
  const plan = resolveAccentPlan(accentConfig);
  const cards = themes.map((t) => renderThemeCardHtml(t, plan)).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #101319; color: #e8edf5; font-family: Georgia, "Times New Roman", serif; padding: 24px; line-height: 1.45; }
  h1 { font-size: 1.5rem; margin-bottom: 6px; letter-spacing: 0.03em; }
  .lead { color: #a7b3c9; margin-bottom: 20px; font-size: 0.95rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 20px; }
  .theme-card { background: var(--clr-bg); color: var(--clr-text); border: 1px solid var(--clr-border); border-radius: 6px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .card-head h2 { color: var(--clr-brand); font-size: 1.15rem; }
  .subtitle { color: var(--clr-muted); font-size: 0.85rem; margin-top: 2px; }
  .btn-group { display: flex; gap: 6px; flex-shrink: 0; }
  .btn-solid { color: var(--clr-bg); font-size: 0.75rem; font-weight: 700; padding: 4px 10px; border-radius: 4px; }
  .surface-box { background: var(--clr-surface); border: 1px solid var(--clr-border); border-radius: 4px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
  .prose { font-size: 0.95rem; }
  .muted { color: var(--clr-muted); font-size: 0.82rem; }
  .systems { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
  .sys-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .sys-name { color: var(--clr-ns); font-weight: 700; width: 64px; }
  .hex-chip { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; color: var(--clr-muted); }
  .pill { display: inline-flex; align-items: center; line-height: 1.3; font-size: 0.75rem; font-weight: 700; padding: 2px 8px; border-radius: 3px; color: var(--tag-clr); background: color-mix(in srgb, var(--tag-clr) 12%, transparent); border: 1px solid color-mix(in srgb, var(--tag-clr) 40%, transparent); }
  .theme-card[data-polarity="light"] .pill-base { --tag-clr: color-mix(in srgb, var(--clr-ns) 55%, #000 45%); }
  .theme-card[data-polarity="light"] .pill-adv { --tag-clr: color-mix(in srgb, var(--clr-ns) 60%, #152 40%); }
  .theme-card[data-polarity="dark"] .pill-base { --tag-clr: color-mix(in srgb, var(--clr-ns) 55%, var(--clr-text) 45%); }
  .theme-card[data-polarity="dark"] .pill-adv { --tag-clr: color-mix(in srgb, var(--clr-ns) 70%, #cfe8d8 30%); }
  .pill-basic { --tag-clr: var(--clr-ns); }
  .pill-rules { --tag-clr: var(--clr-tag-rules); }
  .scorecard { display: flex; flex-wrap: wrap; gap: 8px 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.74rem; color: var(--clr-muted); border-top: 1px solid var(--clr-border); padding-top: 8px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85em; }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="lead">Self-contained local comparison sheet generated by <code>scripts/palette-tool.mjs</code> (zero external assets).</p>
  <main class="grid">${cards}
  </main>
</body>
</html>`;
}
