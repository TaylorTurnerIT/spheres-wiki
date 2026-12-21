// Whole-theme mathematical palette synthesis, full-theme harmony auditing,
// CSS emission, and self-contained HTML preview rendering (browser- and CLI-safe).

import type {
  WikiAccentHueWindow,
  WikiSystemAccent,
} from "../contracts/wikiConfig";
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
} from "../lib/colorMath";
import {
  type AuditAccent,
  buildAuditAccents,
  type CssTokenRecord,
  CVD_TYPES,
  DEFAULT_TIER_MIXES,
  evaluateAccentWcag,
  parseSurfaceRgb,
  type SurfaceRgb,
  type TierMixSpec,
} from "./colorPareto";
import {
  buildCssTokenOrder,
  clampChroma,
  clampContrast,
  clampLightness,
  MAX_LIGHTNESS_STEPS,
  wrapValidatedHue,
} from "./themeTokens";

/** Neutral-text audit floors shared by theme auditing and the Theme Builder scorecard. */
export const NEUTRAL_AUDIT_FLOORS = {
  textMinWcag: 10,
  textMinApca: 85,
  mutedMinWcag: 5,
} as const;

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
    return {
      systemKeys: [],
      auditRoles: buildAuditAccents([]),
      hueWindows: {
        ...DEFAULT_ROLE_HUE_WINDOWS,
        "tag-rules": config?.tagRulesHueWindow ?? DEFAULT_TAG_RULES_HUE_WINDOW,
      },
      ctaSourceRole: "brand",
      cssTokenOrder: buildCssTokenOrder(),
    };
  }

  const systemAccents = config.systemAccents;
  const systemKeys = systemAccents.map((a) => a.cssKey);
  const hueWindows: Record<string, RoleHueWindow> = {
    "tag-rules": config.tagRulesHueWindow ?? DEFAULT_TAG_RULES_HUE_WINDOW,
  };
  systemAccents.forEach((accent, index) => {
    hueWindows[accent.cssKey] =
      accent.hueWindow ??
      DEFAULT_ROLE_HUE_WINDOWS[accent.cssKey] ??
      defaultHueWindowForIndex(index, systemAccents.length, brandHue);
  });

  return {
    systemKeys,
    auditRoles: buildAuditAccents(systemKeys),
    hueWindows,
    ctaSourceRole: resolveCtaSourceRole(config.systemAccents, config.ctaToken),
    cssTokenOrder: buildCssTokenOrder(systemKeys),
  };
}

function wrapHue(h: number): number {
  return wrapValidatedHue(h);
}

function inGamutRgb(L: number, C: number, H: number): RgbTuple {
  const safeL = clampLightness(L);
  const safeH = wrapHue(H);
  let chroma: number = clampChroma(C, 0);
  while (chroma >= 0) {
    const rgb = oklchToRgb(safeL, chroma, safeH);
    if (rgb) return rgb;
    chroma -= 0.002;
  }
  return oklchToRgb(safeL, 0, 0) ?? [128, 128, 128];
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
  const safeStart = Number.isFinite(startL)
    ? Math.min(1, Math.max(0, startL))
    : 0.5;
  const safeEnd = Number.isFinite(endL)
    ? Math.min(1, Math.max(0, endL))
    : safeStart;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0.005;
  const rawCount = Math.floor(Math.abs(safeEnd - safeStart) / safeStep) + 1;
  const count = Math.min(MAX_LIGHTNESS_STEPS, Math.max(1, rawCount));
  const delta = safeEnd >= safeStart ? safeStep : -safeStep;
  return Array.from({ length: count }, (_, i) => safeStart + i * delta);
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
  const bgL =
    bgLightness !== undefined
      ? clampLightness(bgLightness)
      : isDark
        ? 0.21
        : 0.9;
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
    surfaceHue: rawSurfaceHue = 250,
    surfaceChroma: rawSurfaceChroma = 0.015,
    bgLightness = undefined,
    minContrast: rawMinContrast = 4.5,
  } = spec;
  const surfaceHue = wrapHue(rawSurfaceHue);
  const surfaceChroma = clampChroma(rawSurfaceChroma);
  const minContrast = clampContrast(rawMinContrast);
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
  surfaces: SurfaceRgb,
  tiers: { adv: RgbTuple },
  minWcag: number,
  targetHue: number,
): AccentCandidate {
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
    minWcag,
    minApca: minSurfaceApca(rgb, surfaces.bgRgb, surfaces.surfaceRgb),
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
  surfaces: SurfaceRgb,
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
  const minContrast = clampContrast(spec.minContrast ?? 4.5);
  const candidates: AccentCandidate[] = [];
  for (const rgb of collectBandRgbs(band, hues)) {
    const { tiers, minWcag } = evaluateAccentWcag(
      rgb,
      surfaces,
      isDark,
      tierMixes,
    );
    if (minWcag < minContrast) continue;
    candidates.push(
      buildAccentCandidate(rgb, surfaces, tiers, minWcag, targetHue),
    );
  }
  return candidates;
}

function buildSingleRolePool(
  role: AuditAccent,
  surfaces: SurfaceRgb,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  spec: ThemeSpec,
  band: AccentBand,
  plan: ResolvedAccentPlan,
): AccentCandidate[] {
  const primary = sampleRoleCandidates(
    role,
    surfaces,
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
    surfaces,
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
  surfaces: SurfaceRgb,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  spec: ThemeSpec,
  plan: ResolvedAccentPlan,
): Record<AuditAccent, AccentCandidate[]> {
  const band = accentBand(isDark, clampContrast(spec.minContrast ?? 4.5));
  return Object.fromEntries(
    plan.auditRoles.map((role) => [
      role,
      buildSingleRolePool(role, surfaces, isDark, tierMixes, spec, band, plan),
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

function computePairwiseDeFromLabs(
  labs: Record<AuditAccent, LabTuple>,
  auditRoles: readonly AuditAccent[],
): {
  matrix: Record<AuditAccent, Record<AuditAccent, number>>;
  weakestPair: PairwiseDeltaEntry;
} {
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

function worstCvdPairFromLabs(
  labs: Record<AuditAccent, LabTuple>,
  auditRoles: readonly AuditAccent[],
): PairwiseDeltaEntry {
  return uniqueAccentPairs(auditRoles)
    .map(
      ([a, b]): PairwiseDeltaEntry => ({
        pair: [a, b],
        deltaE: deltaE2000(labs[a], labs[b]),
      }),
    )
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
}

function computeCvdWorstPairsFromLabs(
  getLabs: (type: CvdType) => Record<AuditAccent, LabTuple>,
  auditRoles: readonly AuditAccent[],
): {
  byType: Record<CvdType, PairwiseDeltaEntry>;
  worstOverall: PairwiseDeltaEntry & { type: CvdType };
} {
  const entries = CVD_TYPES.map(
    (type) => [type, worstCvdPairFromLabs(getLabs(type), auditRoles)] as const,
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

function computeSystemSpreadFromOklch(
  stats: readonly OklchColor[],
): ThemeAuditReport["systemSpread"] {
  if (stats.length === 0) {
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
  surfaces: SurfaceRgb,
  isDark: boolean,
  tierMixes: readonly TierMixSpec[],
  minContrast: number,
): AccentAuditEntry {
  const hex = tokens[`--clr-${accent}`];
  const rgb = parseHex(hex);
  const { minWcag } = evaluateAccentWcag(rgb, surfaces, isDark, tierMixes);
  return {
    name: accent,
    hex,
    oklch: rgbToOklch(rgb),
    minWcag,
    minApca: minSurfaceApca(rgb, surfaces.bgRgb, surfaces.surfaceRgb),
    passes: minWcag >= minContrast,
  };
}

function buildAuditReport(
  tokens: CssTokenRecord,
  surfaces: SurfaceRgb,
  minContrast: number,
  checks: AccentAuditEntry[],
  pairwiseDe: ThemeAuditReport["pairwiseDe"],
  cvd: ThemeAuditReport["cvd"],
  systemSpread: ThemeAuditReport["systemSpread"],
): ThemeAuditReport {
  const textRgb = surfaces.textRgb;
  const mutedRgb = parseHex(tokens["--clr-muted"]);
  const borderRgb = parseHex(tokens["--clr-border"]);
  const textMinWcag = minSurfaceWcag(
    textRgb,
    surfaces.bgRgb,
    surfaces.surfaceRgb,
  );
  const textMinApca = minSurfaceApca(
    textRgb,
    surfaces.bgRgb,
    surfaces.surfaceRgb,
  );
  const mutedMinWcag = minSurfaceWcag(
    mutedRgb,
    surfaces.bgRgb,
    surfaces.surfaceRgb,
  );
  const borderSurfaceWcag = wcagContrast(borderRgb, surfaces.surfaceRgb);
  const controlBorderHex = tokens["--clr-control-border"];
  const controlBorderMinWcag = controlBorderHex
    ? minSurfaceWcag(
        parseHex(controlBorderHex),
        surfaces.bgRgb,
        surfaces.surfaceRgb,
      )
    : borderSurfaceWcag;
  const bgSurfaceDeltaL = Math.abs(
    rgbToOklch(surfaces.surfaceRgb).L - rgbToOklch(surfaces.bgRgb).L,
  );

  const allChecks = [
    ...checks,
    {
      name: "text",
      passes:
        textMinWcag >= NEUTRAL_AUDIT_FLOORS.textMinWcag &&
        textMinApca >= NEUTRAL_AUDIT_FLOORS.textMinApca,
    },
    {
      name: "muted",
      passes:
        mutedMinWcag >=
        Math.max(NEUTRAL_AUDIT_FLOORS.mutedMinWcag, minContrast),
    },
  ];
  const failing = allChecks.filter((c) => !c.passes).map((c) => c.name);

  return {
    minContrastTarget: minContrast,
    wcagSummary: {
      passed: allChecks.length - failing.length,
      total: allChecks.length,
      allPass: failing.length === 0,
      failing,
      accentMinWcag: Math.min(...checks.map((c) => c.minWcag)),
      accentMinApca: Math.min(...checks.map((c) => c.minApca)),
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
    pairwiseDe,
    cvd,
    systemSpread,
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
  const safeContrast = clampContrast(minContrast);
  const plan = resolveAccentPlan(accentConfig);
  const surfaces = parseSurfaceRgb(tokens);
  const checks = plan.auditRoles.map((accent) =>
    auditSingleAccent(
      accent,
      tokens,
      surfaces,
      isDark,
      tierMixes,
      safeContrast,
    ),
  );
  const accentLabs = Object.fromEntries(
    plan.auditRoles.map((name) => [
      name,
      rgbToLab(parseHex(tokens[`--clr-${name}`])),
    ]),
  ) as Record<AuditAccent, LabTuple>;
  const pairwiseDe = computePairwiseDeFromLabs(accentLabs, plan.auditRoles);
  const cvd = computeCvdWorstPairsFromLabs(
    (type) =>
      Object.fromEntries(
        plan.auditRoles.map((name) => [
          name,
          rgbToLab(simulateCvd(parseHex(tokens[`--clr-${name}`]), type)),
        ]),
      ) as Record<AuditAccent, LabTuple>,
    plan.auditRoles,
  );
  const systemSpread = computeSystemSpreadFromOklch(
    plan.systemKeys.map((name) =>
      rgbToOklch(parseHex(tokens[`--clr-${name}`])),
    ),
  );
  return buildAuditReport(
    tokens,
    surfaces,
    safeContrast,
    checks,
    pairwiseDe,
    cvd,
    systemSpread,
  );
}

function auditFromChosenCandidates(
  tokens: CssTokenRecord,
  surfaces: SurfaceRgb,
  chosen: Record<AuditAccent, AccentCandidate>,
  plan: ResolvedAccentPlan,
  minContrast: number,
): ThemeAuditReport {
  const checks: AccentAuditEntry[] = plan.auditRoles.map((name) => {
    const cand = chosen[name];
    return {
      name,
      hex: cand.hex,
      oklch: cand.oklch,
      minWcag: cand.minWcag,
      minApca: cand.minApca,
      passes: cand.minWcag >= minContrast,
    };
  });
  const accentLabs = Object.fromEntries(
    plan.auditRoles.map((name) => [name, chosen[name].lab]),
  ) as Record<AuditAccent, LabTuple>;
  const pairwiseDe = computePairwiseDeFromLabs(accentLabs, plan.auditRoles);
  const cvd = computeCvdWorstPairsFromLabs(
    (type) =>
      Object.fromEntries(
        plan.auditRoles.map((name) => [name, chosen[name].cvdLabs[type]]),
      ) as Record<AuditAccent, LabTuple>,
    plan.auditRoles,
  );
  const systemSpread = computeSystemSpreadFromOklch(
    plan.systemKeys.map((name) => chosen[name].oklch),
  );
  return buildAuditReport(
    tokens,
    surfaces,
    minContrast,
    checks,
    pairwiseDe,
    cvd,
    systemSpread,
  );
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

function harmonizeAccentSet(
  neutrals: NeutralTokens,
  spec: ThemeSpec,
  tierMixes: readonly TierMixSpec[],
  accentConfig?: AccentSynthesisConfig,
): {
  tokens: ThemeTokens;
  chosen: Record<AuditAccent, AccentCandidate>;
  surfaces: SurfaceRgb;
  plan: ResolvedAccentPlan;
} {
  const isDark = spec.polarity === "dark";
  const plan = resolveAccentPlan(accentConfig, wrapHue(spec.brandHue));
  const surfaces = parseSurfaceRgb({ ...neutrals });
  const surfaceLab = rgbToLab(surfaces.surfaceRgb);
  const pools = buildRolePools(surfaces, isDark, tierMixes, spec, plan);
  const chosen = optimizeAccentSet(pools, surfaceLab, plan);
  return {
    tokens: assembleThemeTokens(neutrals, chosen, plan),
    chosen,
    surfaces,
    plan,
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
  return harmonizeAccentSet(neutrals, spec, tierMixes, accentConfig).tokens;
}

/**
 * Mathematically synthesize a complete theme palette for any N configured system accents.
 */
export function synthesizeTheme(
  spec: ThemeSpec,
  tierMixes: readonly TierMixSpec[] = DEFAULT_TIER_MIXES,
  accentConfig?: AccentSynthesisConfig,
): SynthesizedTheme {
  const minContrast = clampContrast(spec.minContrast ?? 4.5);
  const resolved = {
    id: "custom-theme",
    description: "",
    ...spec,
    surfaceHue: wrapHue(spec.surfaceHue),
    brandHue: wrapHue(spec.brandHue),
    surfaceChroma:
      spec.surfaceChroma !== undefined
        ? clampChroma(spec.surfaceChroma)
        : undefined,
    bgLightness:
      spec.bgLightness !== undefined
        ? clampLightness(spec.bgLightness)
        : undefined,
    minContrast,
  };
  const isDark = resolved.polarity === "dark";
  const neutrals = synthesizeNeutrals(resolved);
  const { tokens, chosen, surfaces, plan } = harmonizeAccentSet(
    neutrals,
    resolved,
    tierMixes,
    accentConfig,
  );

  return {
    id: resolved.id,
    name: resolved.name ?? resolved.id,
    description: resolved.description,
    polarity: isDark ? "dark" : "light",
    minContrast,
    spec: resolved,
    tokens,
    audit: auditFromChosenCandidates(
      { ...tokens },
      surfaces,
      chosen,
      plan,
      minContrast,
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
