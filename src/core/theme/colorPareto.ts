// Generalized theme parser, 6-angle color evaluator, and exact Pareto frontier
// optimizer for Spheres Wiki accent tokens (browser- and CLI-safe).

import {
  apcaContrast,
  CVD_MATRICES,
  type CvdType,
  deltaE2000,
  formatHex,
  hueDistance,
  type LabTuple,
  mixSrgb,
  type OklchColor,
  oklchToRgb,
  parseHex,
  type RgbTuple,
  rgbToLab,
  rgbToOklch,
  simulateCvd,
  wcagContrast,
} from "@/core/lib/colorMath";

export type AuditAccent = string;

const STRUCTURAL_TOKEN_NAMES = new Set([
  "bg",
  "surface",
  "border",
  "control-border",
  "text",
  "muted",
  "brand",
  "active",
  "cta",
  "tag-rules",
]);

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

interface ParsedThemePalettes {
  themes: Record<string, CssTokenRecord>;
  themePolarity: Record<string, "light" | "dark">;
  isDark: Record<string, boolean>;
  tierMixes: TierMixSpec[];
}

interface TagTiersRgb {
  basic: RgbTuple;
  base: RgbTuple;
  adv: RgbTuple;
}

interface EvaluationOptions {
  theme?: string;
  token?: string;
  complementToken?: string | null;
  siblings?: string[];
  systemAccents?: readonly string[];
  prioritySibling?: string | null;
  minContrast?: number;
}

interface EvaluationContext {
  theme: string;
  token: string;
  tokens: CssTokenRecord;
  isDark: boolean;
  tierMixes: readonly TierMixSpec[];
  minContrast: number;
  siblings: string[];
  prioritySibling: string | null;
  cvdTargets: string[];
  bgRgb: RgbTuple;
  surfaceRgb: RgbTuple;
  refLab: Record<string, LabTuple>;
  refOklch: Record<string, OklchColor>;
  cvdRef: Record<CvdType, Record<string, LabTuple>>;
  sibL: number;
  sibC: number;
  anchorHex: string;
  anchorHue: number;
  complementToken: string | null;
  complementHue: number | null;
}

interface CandidateEvaluation {
  hex: string;
  rgb: RgbTuple;
  oklch: OklchColor;
  L: number;
  C: number;
  H: number;
  tiers: {
    basic: string;
    base: string;
    adv: string;
  };
  wcagBg: number;
  wcagSurface: number;
  pillBasic: number;
  pillBase: number;
  pillAdv: number;
  worstPill: number;
  passesWcag: boolean;
  apcaBg: number;
  apcaSurface: number;
  apcaBgSigned: number;
  apcaSurfaceSigned: number;
  deBrand: number;
  deSurface: number;
  deSiblings: Record<string, number>;
  advSiblings: Record<string, number>;
  minSiblingDe: number;
  advMinSiblingDe: number;
  advSibling: number;
  siblingSep: number;
  tierSpacing: {
    baseBasic: number;
    basicAdv: number;
    baseAdv: number;
  };
  cvd: Record<CvdType, Record<string, number> & { worst: number }>;
  worstCvdDe: number;
  dL: number;
  dC: number;
  parity: number;
  ident: number;
  harm: number | null;
  hueGaps: Record<string, number>;
}

interface ParetoObjective<T> {
  name: string;
  get: (item: T) => number;
}

interface RankedFrontierEntry<T> {
  item: T;
  minNorm: number;
  idealDist: number;
  normalized: number[];
}

interface RankedFrontierResult<T> {
  byMaxMin: RankedFrontierEntry<T>[];
  byIdealDist: RankedFrontierEntry<T>[];
  extremes: Record<string, { item: T; value: number }>;
  bounds: { lo: number[]; hi: number[] };
}

interface SweepBounds {
  hueMin: number;
  hueMax: number;
  chromaMin: number;
  chromaMax: number;
  lightnessMin: number;
  lightnessMax: number;
  lStep: number;
  cStep: number;
  hStep: number;
}

interface SweepOptions extends EvaluationOptions, Partial<SweepBounds> {
  objectives?: ParetoObjective<CandidateEvaluation>[];
  extraHexes?: string[];
}

interface ExtraCandidateStatus {
  hex: string;
  inGridFeasible: boolean;
  passesWcag: boolean;
  inFrontier: boolean;
  dominatorCount: number;
  dominators: string[];
  metrics: CandidateEvaluation;
}

interface SweepResult {
  context: {
    theme: string;
    token: string;
    anchorHex: string;
    anchorHue: number;
    complementToken: string | null;
    complementHue: number | null;
    siblings: string[];
    sibL: number;
    sibC: number;
    minContrast: number;
  };
  bounds: SweepBounds;
  objectives: string[];
  counts: {
    gridPoints: number;
    inGamut: number;
    uniqueHex: number;
    passContrast: number;
    feasible: number;
    evaluated: number;
    frontierSize: number;
  };
  frontier: CandidateEvaluation[];
  knees: RankedFrontierEntry<CandidateEvaluation>[];
  idealPicks: RankedFrontierEntry<CandidateEvaluation>[];
  extremes: Record<string, { item: CandidateEvaluation; value: number }>;
  extras: ExtraCandidateStatus[];
}

const ROOT_BLOCK_REGEX = /^[ \t]*:root \{([^}]*)\}/m;
const DATA_THEME_BLOCK_REGEX =
  /^[ \t]*:root\[data-theme="([^"]+)"\] \{([^}]*)\}/gm;

const DEFAULT_SWEEP_BOUNDS: SweepBounds = {
  hueMin: 0,
  hueMax: 360,
  chromaMin: 0,
  chromaMax: 0.32,
  lightnessMin: 0.4,
  lightnessMax: 0.9,
  lStep: 0.005,
  cStep: 0.005,
  hStep: 1,
};

function normalizeTokenName(token: string): string {
  return token.replace(/^--clr-/, "");
}

function extractHexTokensFromBlock(block: string): CssTokenRecord {
  return Object.fromEntries(
    [...block.matchAll(/(--clr-[\w-]+):\s*(#[0-9a-f]{3,6});/gi)].map((m) => [
      m[1],
      m[2].toLowerCase(),
    ]),
  );
}

function detectBlockPolarity(
  block: string,
  fallback: "light" | "dark",
): "light" | "dark" {
  const match = block.match(/color-scheme:\s*(dark|light)\b/i);
  if (!match) return fallback;
  return match[1].toLowerCase() === "dark" ? "dark" : "light";
}

function mergeThemeBlock(
  themes: Record<string, CssTokenRecord>,
  themePolarity: Record<string, "light" | "dark">,
  lightTokens: CssTokenRecord,
  id: string,
  body: string,
): void {
  const base = themes[id] ?? lightTokens;
  themes[id] = { ...base, ...extractHexTokensFromBlock(body) };
  themePolarity[id] = detectBlockPolarity(body, themePolarity[id] ?? "light");
}

function stripAtMediaPrint(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const idx = css.indexOf("@media print", i);
    if (idx === -1) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, idx);
    const openBrace = css.indexOf("{", idx);
    if (openBrace === -1) break;
    let depth = 1;
    let j = openBrace + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    i = j;
  }
  return out;
}

function parseRootThemeBlocks(css: string): {
  themes: Record<string, CssTokenRecord>;
  themePolarity: Record<string, "light" | "dark">;
  isDark: Record<string, boolean>;
} {
  const screenCss = stripAtMediaPrint(css);
  const rootBody = screenCss.match(ROOT_BLOCK_REGEX)?.[1] ?? "";
  const lightTokens = extractHexTokensFromBlock(rootBody);
  const themes: Record<string, CssTokenRecord> = { light: lightTokens };
  const themePolarity: Record<string, "light" | "dark"> = {
    light: detectBlockPolarity(rootBody, "light"),
  };
  for (const [, id, body] of screenCss.matchAll(DATA_THEME_BLOCK_REGEX)) {
    mergeThemeBlock(themes, themePolarity, lightTokens, id, body);
  }
  const isDark = Object.fromEntries(
    Object.entries(themePolarity).map(([id, pol]) => [id, pol === "dark"]),
  );
  return { themes, themePolarity, isDark };
}

function parseTierMixes(flatCss: string): TierMixSpec[] {
  const regex =
    /--clr-tag-tier-(base|adv): color-mix\(in srgb, var\(--clr-ns, var\(--clr-brand\)\) (\d+)%, (#[0-9a-f]+|var\(--clr-text\)) \d+%/gi;
  return [...flatCss.matchAll(regex)].map((m) => ({
    tier: m[1].toLowerCase() === "adv" ? "adv" : "base",
    share: Number(m[2]) / 100,
    other: m[3],
  }));
}

/**
 * Parse all top-level theme palettes, their light/dark polarity, and tag-tier
 * color-mix definitions directly from the layered site CSS (`tokens.css` +
 * `components.css`, or legacy single-file CSS).
 */
export function parseThemePalettes(cssText: string): ParsedThemePalettes {
  const css = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  const flatCss = css.replace(/\s+/g, " ").replace(/\( /g, "(");
  const { themes, themePolarity, isDark } = parseRootThemeBlocks(css);
  return { themes, themePolarity, isDark, tierMixes: parseTierMixes(flatCss) };
}

function resolveTierOtherRgb(other: string, tokens: CssTokenRecord): RgbTuple {
  return parseHex(other.startsWith("#") ? other : tokens["--clr-text"]);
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
  const offset = isDark ? 2 : 0;
  const baseSpec = tierMixes[offset];
  const advSpec = tierMixes[offset + 1];
  return {
    basic: accentRgb,
    base: mixSrgb(
      accentRgb,
      baseSpec.share,
      resolveTierOtherRgb(baseSpec.other, tokens),
    ),
    adv: mixSrgb(
      accentRgb,
      advSpec.share,
      resolveTierOtherRgb(advSpec.other, tokens),
    ),
  };
}

/**
 * Worst WCAG contrast of a tag pill (12% self-tint over --clr-bg and --clr-surface).
 */
export function worstPillContrast(
  tokens: CssTokenRecord,
  rgb: RgbTuple,
): number {
  const bgRgb = parseHex(tokens["--clr-bg"]);
  const surfaceRgb = parseHex(tokens["--clr-surface"]);
  return Math.min(
    wcagContrast(rgb, mixSrgb(rgb, 0.12, bgRgb)),
    wcagContrast(rgb, mixSrgb(rgb, 0.12, surfaceRgb)),
  );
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
  const tiers = deriveTagTiers(accentRgb, tokens, isDark, tierMixes);
  const ratios = [
    wcagContrast(accentRgb, parseHex(tokens["--clr-bg"])),
    wcagContrast(accentRgb, parseHex(tokens["--clr-surface"])),
    worstPillContrast(tokens, tiers.basic),
    worstPillContrast(tokens, tiers.base),
    worstPillContrast(tokens, tiers.adv),
  ];
  return ratios.every((ratio) => ratio >= minContrast);
}

function inferSystemAccentsFromTokens(tokens: CssTokenRecord): string[] {
  return Object.keys(tokens)
    .map(normalizeTokenName)
    .filter(
      (name) =>
        !STRUCTURAL_TOKEN_NAMES.has(name) && !name.startsWith("tag-tier-"),
    );
}

function defaultSiblingsFor(
  tokenName: string,
  tokens: CssTokenRecord,
  configuredAccents?: readonly string[],
): string[] {
  const pool = configuredAccents ?? inferSystemAccentsFromTokens(tokens);
  return pool.filter((s) => s !== tokenName);
}

function tokenRgb(tokens: CssTokenRecord, name: string): RgbTuple {
  const key = `--clr-${name}`;
  const value = tokens[key];
  if (!value) {
    throw new Error(`Token ${key} not found in theme`);
  }
  return parseHex(value);
}

function buildCvdReferenceTable(
  tokens: CssTokenRecord,
  targets: string[],
): Record<CvdType, Record<string, LabTuple>> {
  return Object.fromEntries(
    CVD_TYPES.map((type) => [
      type,
      Object.fromEntries(
        targets.map((name) => [
          name,
          rgbToLab(simulateCvd(tokenRgb(tokens, name), type)),
        ]),
      ),
    ]),
  ) as Record<CvdType, Record<string, LabTuple>>;
}

function meanOf(values: number[]): number {
  return values.reduce((sum, x) => sum + x, 0) / values.length;
}

function resolveThemeOrThrow(
  themes: Record<string, CssTokenRecord>,
  theme: string,
): CssTokenRecord {
  const tokens = themes[theme];
  if (!tokens) {
    throw new Error(`Unknown theme: ${theme}`);
  }
  return tokens;
}

function resolveComplementHue(
  tokens: CssTokenRecord,
  compName: string | null,
): number | null {
  if (!compName) return null;
  return (rgbToOklch(tokenRgb(tokens, compName)).H + 180) % 360;
}

/**
 * Precompute reference Lab, OKLCH, and Machado CVD tables for candidate evaluation.
 */
export function buildEvaluationContext(
  cssText: string,
  options: EvaluationOptions = {},
): EvaluationContext {
  const { themes, isDark, tierMixes } = parseThemePalettes(cssText);
  const {
    theme = Object.keys(themes)[0] ?? "light",
    token = "brand",
    complementToken = null,
    siblings = undefined,
    systemAccents = undefined,
    prioritySibling = null,
    minContrast = 4.5,
  } = options;
  const tokens = resolveThemeOrThrow(themes, theme);
  const tokenName = normalizeTokenName(token);
  const siblingList = (
    siblings ?? defaultSiblingsFor(tokenName, tokens, systemAccents)
  ).map(normalizeTokenName);
  const compName = complementToken ? normalizeTokenName(complementToken) : null;
  const normalizedPriority = prioritySibling
    ? normalizeTokenName(prioritySibling)
    : null;
  const refNames = [
    ...new Set(["bg", "surface", "brand", ...siblingList, tokenName]),
  ];
  const refLab = Object.fromEntries(
    refNames.map((name) => [name, rgbToLab(tokenRgb(tokens, name))]),
  );
  const refOklch = Object.fromEntries(
    refNames.map((name) => [name, rgbToOklch(tokenRgb(tokens, name))]),
  );
  const cvdTargets = [
    ...new Set(tokenName === "brand" ? siblingList : ["brand", ...siblingList]),
  ];
  const siblingStats = siblingList.map((name) => refOklch[name]);

  return {
    theme,
    token: tokenName,
    tokens,
    isDark: Boolean(isDark[theme]),
    tierMixes,
    minContrast,
    siblings: siblingList,
    prioritySibling: normalizedPriority,
    cvdTargets,
    bgRgb: tokenRgb(tokens, "bg"),
    surfaceRgb: tokenRgb(tokens, "surface"),
    refLab,
    refOklch,
    cvdRef: buildCvdReferenceTable(tokens, cvdTargets),
    sibL:
      siblingStats.length > 0
        ? meanOf(siblingStats.map((s) => s.L))
        : refOklch[tokenName].L,
    sibC:
      siblingStats.length > 0
        ? meanOf(siblingStats.map((s) => s.C))
        : refOklch[tokenName].C,
    anchorHex: tokens[`--clr-${tokenName}`],
    anchorHue: refOklch[tokenName].H,
    complementToken: compName,
    complementHue: resolveComplementHue(tokens, compName),
  };
}

function evaluateSingleCvdType(
  rgb: RgbTuple,
  type: CvdType,
  context: EvaluationContext,
): Record<string, number> & { worst: number } {
  const simLab = rgbToLab(simulateCvd(rgb, type));
  const pairs = context.cvdTargets.map(
    (target) =>
      [target, deltaE2000(simLab, context.cvdRef[type][target])] as const,
  );
  const worst = Math.min(...pairs.map(([, d]) => d));
  return { ...Object.fromEntries(pairs), worst };
}

function evaluateCvdDistances(
  rgb: RgbTuple,
  context: EvaluationContext,
): {
  cvd: Record<CvdType, Record<string, number> & { worst: number }>;
  worstCvdDe: number;
} {
  const perType = Object.fromEntries(
    CVD_TYPES.map((type) => [type, evaluateSingleCvdType(rgb, type, context)]),
  ) as Record<CvdType, Record<string, number> & { worst: number }>;
  const worstCvdDe = Math.min(...CVD_TYPES.map((type) => perType[type].worst));
  return { cvd: perType, worstCvdDe };
}

function evaluateSiblingDistances(
  lab: LabTuple,
  advLab: LabTuple,
  context: EvaluationContext,
): {
  deSiblings: Record<string, number>;
  advSiblings: Record<string, number>;
  minSiblingDe: number;
  advMinSiblingDe: number;
  advSibling: number;
  siblingSep: number;
} {
  const deSiblings = Object.fromEntries(
    context.siblings.map((sib) => [sib, deltaE2000(lab, context.refLab[sib])]),
  );
  const advSiblings = Object.fromEntries(
    context.siblings.map((sib) => [
      sib,
      deltaE2000(advLab, context.refLab[sib]),
    ]),
  );
  const deValues = Object.values(deSiblings);
  const advValues = Object.values(advSiblings);
  const minSiblingDe = deValues.length > 0 ? Math.min(...deValues) : 0;
  const advMinSiblingDe = advValues.length > 0 ? Math.min(...advValues) : 0;
  const p = context.prioritySibling;
  const advSibling =
    p && advSiblings[p] !== undefined ? advSiblings[p] : advMinSiblingDe;
  const siblingSep =
    p && deSiblings[p] !== undefined
      ? Math.min(deSiblings[p], advSiblings[p])
      : Math.min(minSiblingDe, advMinSiblingDe);
  return {
    deSiblings,
    advSiblings,
    minSiblingDe,
    advMinSiblingDe,
    advSibling,
    siblingSep,
  };
}

function evaluateHueGeometry(
  H: number,
  context: EvaluationContext,
): {
  ident: number;
  harm: number | null;
  hueGaps: Record<string, number>;
} {
  const gapTargets = [...new Set(["brand", ...context.siblings])];
  const hueGaps = Object.fromEntries(
    gapTargets.map((name) => [name, hueDistance(H, context.refOklch[name].H)]),
  );
  return {
    ident: hueDistance(H, context.anchorHue),
    harm:
      context.complementHue === null
        ? null
        : hueDistance(H, context.complementHue),
    hueGaps,
  };
}

/**
 * Evaluate a candidate hex across all 6 color-theory angles.
 */
export function evaluateCandidate(
  hex: string,
  context: EvaluationContext,
): CandidateEvaluation {
  const rgb = parseHex(hex);
  const { L, C, H } = rgbToOklch(rgb);
  const tiers = deriveTagTiers(
    rgb,
    context.tokens,
    context.isDark,
    context.tierMixes,
  );
  const lab = rgbToLab(rgb);
  const baseLab = rgbToLab(tiers.base);
  const advLab = rgbToLab(tiers.adv);

  const wcagBg = wcagContrast(rgb, context.bgRgb);
  const wcagSurface = wcagContrast(rgb, context.surfaceRgb);
  const pillBasic = worstPillContrast(context.tokens, tiers.basic);
  const pillBase = worstPillContrast(context.tokens, tiers.base);
  const pillAdv = worstPillContrast(context.tokens, tiers.adv);
  const worstPill = Math.min(pillBasic, pillBase, pillAdv);
  const passesWcag =
    Math.min(wcagBg, wcagSurface, worstPill) >= context.minContrast;

  const apcaBgSigned = apcaContrast(rgb, context.bgRgb);
  const apcaSurfaceSigned = apcaContrast(rgb, context.surfaceRgb);
  const sibMetrics = evaluateSiblingDistances(lab, advLab, context);
  const cvdMetrics = evaluateCvdDistances(rgb, context);
  const hueMetrics = evaluateHueGeometry(H, context);
  const dL = L - context.sibL;
  const dC = C - context.sibC;

  return {
    hex: formatHex(rgb),
    rgb,
    oklch: { L, C, H },
    L,
    C,
    H,
    tiers: {
      basic: formatHex(tiers.basic),
      base: formatHex(tiers.base),
      adv: formatHex(tiers.adv),
    },
    wcagBg,
    wcagSurface,
    pillBasic,
    pillBase,
    pillAdv,
    worstPill,
    passesWcag,
    apcaBg: Math.abs(apcaBgSigned),
    apcaSurface: Math.abs(apcaSurfaceSigned),
    apcaBgSigned,
    apcaSurfaceSigned,
    deBrand: deltaE2000(lab, context.refLab.brand),
    deSurface: deltaE2000(lab, context.refLab.surface),
    ...sibMetrics,
    tierSpacing: {
      baseBasic: deltaE2000(baseLab, lab),
      basicAdv: deltaE2000(lab, advLab),
      baseAdv: deltaE2000(baseLab, advLab),
    },
    ...cvdMetrics,
    dL,
    dC,
    parity: 100 * Math.hypot(dL, dC),
    ...hueMetrics,
  };
}

/**
 * Default "higher is better" Pareto objectives matching the 6-angle framework.
 */
export function defaultObjectives(
  context: EvaluationContext,
): ParetoObjective<CandidateEvaluation>[] {
  const list: ParetoObjective<CandidateEvaluation>[] = [];
  if (context.token !== "brand") {
    list.push({ name: "brandSep", get: (m) => m.deBrand });
  }
  const sepName =
    context.prioritySibling &&
    context.siblings.includes(context.prioritySibling)
      ? `${context.prioritySibling}Sep`
      : "siblingSep";
  list.push(
    { name: sepName, get: (m) => m.siblingSep },
    { name: "cvd", get: (m) => m.worstCvdDe },
    { name: "apca", get: (m) => m.apcaSurface },
    { name: "parity", get: (m) => -m.parity },
    { name: "identity", get: (m) => -m.ident },
  );
  if (context.complementHue !== null) {
    list.push({ name: "harmony", get: (m) => -(m.harm ?? 0) });
  }
  return list;
}

function objectiveBounds(
  vectors: number[][],
  count: number,
): { lo: number[]; hi: number[] } {
  const lo = Array.from({ length: count }, (_, k) =>
    Math.min(...vectors.map((vec) => vec[k])),
  );
  const hi = Array.from({ length: count }, (_, k) =>
    Math.max(...vectors.map((vec) => vec[k])),
  );
  return { lo, hi };
}

function normalizeVector(vec: number[], lo: number[], hi: number[]): number[] {
  return vec.map((value, k) => {
    const span = hi[k] - lo[k];
    return span === 0 ? 1 : (value - lo[k]) / span;
  });
}

function dominatesVector(a: number[], b: number[]): boolean {
  let strict = false;
  for (let k = 0; k < a.length; k++) {
    if (a[k] < b[k]) return false;
    if (a[k] > b[k]) strict = true;
  }
  return strict;
}

interface WrappedCandidate<T> {
  item: T;
  vec: number[];
  sum: number;
}

function extractNonDominated<T>(sortedWrapped: WrappedCandidate<T>[]): T[] {
  const frontier: WrappedCandidate<T>[] = [];
  for (const candidate of sortedWrapped) {
    const isDominated = frontier.some((f) =>
      dominatesVector(f.vec, candidate.vec),
    );
    if (!isDominated) frontier.push(candidate);
  }
  return frontier.map((entry) => entry.item);
}

/**
 * Exact Pareto non-dominated frontier using sorted normalized-sum pruning.
 */
export function computeParetoFrontier<T>(
  evaluated: T[],
  objectives: ParetoObjective<T>[],
): T[] {
  if (evaluated.length === 0) return [];
  const wrapped: WrappedCandidate<T>[] = evaluated.map((item) => ({
    item,
    vec: objectives.map((o) => o.get(item)),
    sum: 0,
  }));
  const { lo, hi } = objectiveBounds(
    wrapped.map((w) => w.vec),
    objectives.length,
  );
  for (const entry of wrapped) {
    entry.sum = normalizeVector(entry.vec, lo, hi).reduce((a, b) => a + b, 0);
  }
  wrapped.sort((a, b) => b.sum - a.sum);
  return extractNonDominated(wrapped);
}

function bestForObjective<T>(
  frontier: T[],
  obj: ParetoObjective<T>,
): { item: T; value: number } {
  return frontier.reduce(
    (best, item) => {
      const value = obj.get(item);
      return value > best.value ? { item, value } : best;
    },
    { item: frontier[0], value: obj.get(frontier[0]) },
  );
}

function findObjectiveExtremes<T>(
  frontier: T[],
  objectives: ParetoObjective<T>[],
): Record<string, { item: T; value: number }> {
  return Object.fromEntries(
    objectives.map((obj) => [obj.name, bestForObjective(frontier, obj)]),
  );
}

/**
 * Rank Pareto frontier points by max-min normalized score (knee) and Euclidean ideal distance.
 */
export function rankFrontierKnees<T>(
  frontier: T[],
  objectives: ParetoObjective<T>[],
): RankedFrontierResult<T> {
  if (frontier.length === 0) {
    return {
      byMaxMin: [],
      byIdealDist: [],
      extremes: {},
      bounds: { lo: [], hi: [] },
    };
  }
  const vectors = frontier.map((item) => objectives.map((o) => o.get(item)));
  const bounds = objectiveBounds(vectors, objectives.length);
  const scored: RankedFrontierEntry<T>[] = frontier.map((item, idx) => {
    const normalized = normalizeVector(vectors[idx], bounds.lo, bounds.hi);
    const minNorm = Math.min(...normalized);
    const idealDist = Math.hypot(...normalized.map((x) => 1 - x));
    return { item, minNorm, idealDist, normalized };
  });

  const byMaxMin = [...scored].sort(
    (a, b) => b.minNorm - a.minNorm || a.idealDist - b.idealDist,
  );
  const byIdealDist = [...scored].sort(
    (a, b) => a.idealDist - b.idealDist || b.minNorm - a.minNorm,
  );
  return {
    byMaxMin,
    byIdealDist,
    extremes: findObjectiveExtremes(frontier, objectives),
    bounds,
  };
}

/**
 * Return every point in `frontier` that strictly Pareto-dominates `candidate`.
 */
export function findDominators<T>(
  candidate: T,
  frontier: T[],
  objectives: ParetoObjective<T>[],
): T[] {
  const candVec = objectives.map((o) => o.get(candidate));
  return frontier.filter((item) =>
    dominatesVector(
      objectives.map((o) => o.get(item)),
      candVec,
    ),
  );
}

function isInHueRange(hue: number, hueMin: number, hueMax: number): boolean {
  return hueMin <= hueMax
    ? hue >= hueMin && hue <= hueMax
    : hue >= hueMin || hue <= hueMax;
}

function buildAxisValues(
  min: number,
  max: number,
  step: number,
  exclusiveEnd = false,
): number[] {
  const limit = exclusiveEnd ? max - 1e-9 : max + 1e-9;
  const count = Math.max(0, Math.floor((limit - min) / step) + 1);
  return Array.from({ length: count }, (_, i) => min + i * step).filter(
    (v) => v <= limit,
  );
}

interface GridCounters {
  gridPoints: number;
  inGamut: number;
}

function sampleHueSlice(
  L: number,
  C: number,
  hVals: number[],
  seen: Set<number>,
  counters: GridCounters,
): void {
  for (const rawH of hVals) {
    counters.gridPoints++;
    const rgb = oklchToRgb(L, C, rawH % 360);
    if (!rgb) continue;
    counters.inGamut++;
    seen.add((rgb[0] << 16) | (rgb[1] << 8) | rgb[2]);
  }
}

function sampleChromaSlice(
  L: number,
  cVals: number[],
  hVals: number[],
  seen: Set<number>,
  counters: GridCounters,
): void {
  for (const C of cVals) {
    sampleHueSlice(L, C, hVals, seen, counters);
  }
}

function sampleOklchGrid(bounds: SweepBounds): {
  seen: Set<number>;
  gridPoints: number;
  inGamut: number;
} {
  const lVals = buildAxisValues(
    bounds.lightnessMin,
    bounds.lightnessMax,
    bounds.lStep,
  );
  const cVals = buildAxisValues(
    bounds.chromaMin,
    bounds.chromaMax,
    bounds.cStep,
  );
  const fullCircle = bounds.hueMin === 0 && bounds.hueMax === 360;
  const rawHueMax =
    bounds.hueMin <= bounds.hueMax ? bounds.hueMax : bounds.hueMax + 360;
  const hVals = buildAxisValues(
    bounds.hueMin,
    rawHueMax,
    bounds.hStep,
    fullCircle,
  );

  const seen = new Set<number>();
  const counters: GridCounters = { gridPoints: 0, inGamut: 0 };
  for (const L of lVals) {
    sampleChromaSlice(L, cVals, hVals, seen, counters);
  }
  return { seen, ...counters };
}

function isWithinOklchBox(oklch: OklchColor, bounds: SweepBounds): boolean {
  const checks = [
    oklch.L >= bounds.lightnessMin,
    oklch.L <= bounds.lightnessMax,
    oklch.C >= bounds.chromaMin,
    oklch.C <= bounds.chromaMax,
    isInHueRange(oklch.H, bounds.hueMin, bounds.hueMax),
  ];
  return checks.every(Boolean);
}

function unpackRgb(packed: number): RgbTuple {
  return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255];
}

function filterFeasibleHexes(
  seen: Set<number>,
  context: EvaluationContext,
  bounds: SweepBounds,
): { passContrast: number; feasible: string[] } {
  const passing = [...seen]
    .map(unpackRgb)
    .filter((rgb) =>
      passesWcagGate(
        rgb,
        context.tokens,
        context.isDark,
        context.tierMixes,
        context.minContrast,
      ),
    );
  const feasible = passing
    .filter((rgb) => isWithinOklchBox(rgbToOklch(rgb), bounds))
    .map(formatHex);
  return { passContrast: passing.length, feasible };
}

function mergePassingExtras(
  feasible: string[],
  feasibleSet: Set<string>,
  extraHexes: string[],
  context: EvaluationContext,
): string[] {
  const added = extraHexes
    .map((rawHex) => formatHex(parseHex(rawHex)))
    .filter(
      (hex) =>
        !feasibleSet.has(hex) &&
        passesWcagGate(
          parseHex(hex),
          context.tokens,
          context.isDark,
          context.tierMixes,
          context.minContrast,
        ),
    );
  return [...feasible, ...new Set(added)];
}

function evaluateExtras(
  extraHexes: string[],
  feasibleSet: Set<string>,
  evaluatedByHex: Map<string, CandidateEvaluation>,
  frontier: CandidateEvaluation[],
  objectives: ParetoObjective<CandidateEvaluation>[],
  context: EvaluationContext,
): ExtraCandidateStatus[] {
  return extraHexes.map((rawHex) => {
    const hex = formatHex(parseHex(rawHex));
    const metrics = evaluatedByHex.get(hex) ?? evaluateCandidate(hex, context);
    const dominators = findDominators(metrics, frontier, objectives);
    return {
      hex,
      inGridFeasible: feasibleSet.has(hex),
      passesWcag: metrics.passesWcag,
      inFrontier: metrics.passesWcag && dominators.length === 0,
      dominatorCount: dominators.length,
      dominators: dominators.slice(0, 5).map((d) => d.hex),
      metrics,
    };
  });
}

function resolveSweepBounds(options: SweepOptions): SweepBounds {
  const defined = Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined),
  ) as Partial<SweepBounds>;
  return { ...DEFAULT_SWEEP_BOUNDS, ...defined };
}

/**
 * Run a configurable OKLCH grid Pareto frontier sweep for any (theme, token).
 */
export function sweepAccentPareto(
  cssText: string,
  options: SweepOptions = {},
): SweepResult {
  const bounds = resolveSweepBounds(options);
  const context = buildEvaluationContext(cssText, options);
  const objectives = options.objectives ?? defaultObjectives(context);
  const extraHexes = options.extraHexes ?? [];

  const { seen, gridPoints, inGamut } = sampleOklchGrid(bounds);
  const { passContrast, feasible } = filterFeasibleHexes(seen, context, bounds);
  const feasibleSet = new Set(feasible);
  const pool = mergePassingExtras(feasible, feasibleSet, extraHexes, context);

  const evaluated = pool.map((hex) => evaluateCandidate(hex, context));
  const evaluatedByHex = new Map(evaluated.map((m) => [m.hex, m]));
  const frontier = computeParetoFrontier(evaluated, objectives);
  const ranking = rankFrontierKnees(frontier, objectives);
  const extras = evaluateExtras(
    extraHexes,
    feasibleSet,
    evaluatedByHex,
    frontier,
    objectives,
    context,
  );

  return {
    context: {
      theme: context.theme,
      token: context.token,
      anchorHex: context.anchorHex,
      anchorHue: context.anchorHue,
      complementToken: context.complementToken,
      complementHue: context.complementHue,
      siblings: context.siblings,
      sibL: context.sibL,
      sibC: context.sibC,
      minContrast: context.minContrast,
    },
    bounds,
    objectives: objectives.map((o) => o.name),
    counts: {
      gridPoints,
      inGamut,
      uniqueHex: seen.size,
      passContrast,
      feasible: feasible.length,
      evaluated: evaluated.length,
      frontierSize: frontier.length,
    },
    frontier,
    knees: ranking.byMaxMin,
    idealPicks: ranking.byIdealDist,
    extremes: ranking.extremes,
    extras,
  };
}
