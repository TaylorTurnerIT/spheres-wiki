// Whole-theme mathematical palette synthesis, full-theme harmony auditing,
// CSS emission, and self-contained HTML preview rendering.

import {
  apcaContrast,
  deltaE2000,
  formatHex,
  hueDistance,
  oklchToRgb,
  parseHex,
  rgbToLab,
  rgbToOklch,
  simulateCvd,
  wcagContrast,
} from "./color-math.mjs";
import {
  AUDIT_ACCENTS,
  CVD_TYPES,
  deriveTagTiers,
  passesWcagGate,
  SYSTEM_ACCENTS,
  worstPillContrast,
} from "./color-pareto.mjs";

const ROLE_HUE_WINDOWS = {
  power: { light: [218, 256], dark: [214, 248], target: 232 },
  might: { light: [36, 60], dark: [42, 62], target: 50 },
  guile: { light: [286, 318], dark: [288, 318], target: 300 },
  champ: { light: [138, 166], dark: [138, 166], target: 150 },
  "tag-rules": { light: [338, 14], dark: [342, 18], target: 358 },
};

const CSS_TOKEN_ORDER = [
  "--clr-bg",
  "--clr-surface",
  "--clr-border",
  "--clr-text",
  "--clr-muted",
  "--clr-brand",
  "--clr-power",
  "--clr-might",
  "--clr-guile",
  "--clr-champ",
  "--clr-active",
  "--clr-cta",
  "--clr-tag-rules",
];

/**
 * Six starter theme recipes expressed solely as mood/constraint parameters.
 * Hex tokens are solved mathematically by synthesizeTheme().
 */
export const BUILT_IN_THEME_RECIPES = [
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
];

function wrapHue(h) {
  return ((h % 360) + 360) % 360;
}

function inGamutRgb(L, C, H) {
  let chroma = C;
  while (chroma >= 0) {
    const rgb = oklchToRgb(L, chroma, wrapHue(H));
    if (rgb) return rgb;
    chroma -= 0.002;
  }
  return oklchToRgb(L, 0, 0) ?? [128, 128, 128];
}

function minSurfaceWcag(rgb, bgRgb, surfaceRgb) {
  return Math.min(wcagContrast(rgb, bgRgb), wcagContrast(rgb, surfaceRgb));
}

function minSurfaceApca(rgb, bgRgb, surfaceRgb) {
  return Math.min(
    Math.abs(apcaContrast(rgb, bgRgb)),
    Math.abs(apcaContrast(rgb, surfaceRgb)),
  );
}

function lightnessSteps(startL, endL, step) {
  const count = Math.max(1, Math.floor(Math.abs(endL - startL) / step) + 1);
  const delta = endL >= startL ? step : -step;
  return Array.from({ length: count }, (_, i) => startL + i * delta);
}

function searchLightness(startL, endL, step, buildRgb, predicate) {
  const levels = lightnessSteps(startL, endL, step);
  const match = levels.find((L) => predicate(buildRgb(L), L));
  return buildRgb(match ?? levels[levels.length - 1]);
}

function solveTextRgb(isDark, hue, chroma, bgRgb, surfaceRgb, targetWcag) {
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
  isDark,
  hue,
  chroma,
  bgRgb,
  surfaceRgb,
  targetWcag,
  textL,
) {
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

function solveBorderRgb(isDark, hue, chroma, surfaceRgb, surfaceL, minRatio) {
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

function neutralTargets(isDark, minContrast) {
  const isHighContrast = minContrast >= 7;
  return {
    textTargetWcag: isHighContrast ? 12.5 : 10.5,
    mutedTargetWcag: Math.max(5.2, minContrast + 0.2),
    borderTargetWcag: isHighContrast ? 2.1 : 1.55,
    textChromaCap: isDark ? 0.022 : 0.012,
  };
}

function resolveBgAndSurfaceL(isDark, bgLightness) {
  const bgL = bgLightness ?? (isDark ? 0.21 : 0.9);
  const surfaceL = isDark
    ? Math.min(0.32, bgL + 0.048)
    : Math.min(0.965, bgL + 0.036);
  return { bgL, surfaceL };
}

/**
 * Mathematically synthesize neutral surface, border, text, and muted tokens in OKLCH.
 */
export function synthesizeNeutrals(spec = {}) {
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
  const borderRgb = solveBorderRgb(
    isDark,
    surfaceHue,
    Math.min(surfaceChroma * 1.2, 0.04),
    surfaceRgb,
    surfaceL,
    targets.borderTargetWcag,
  );

  return {
    "--clr-bg": formatHex(bgRgb),
    "--clr-surface": formatHex(surfaceRgb),
    "--clr-border": formatHex(borderRgb),
    "--clr-text": formatHex(textRgb),
    "--clr-muted": formatHex(mutedRgb),
  };
}

function accentBand(isDark, minContrast) {
  if (isDark) {
    return minContrast >= 7
      ? { lMin: 0.78, lMax: 0.89, cMin: 0.09, cMax: 0.155 }
      : { lMin: 0.74, lMax: 0.81, cMin: 0.1, cMax: 0.15 };
  }
  return minContrast >= 7
    ? { lMin: 0.22, lMax: 0.38, cMin: 0.085, cMax: 0.17 }
    : { lMin: 0.36, lMax: 0.46, cMin: 0.1, cMax: 0.175 };
}

function expandHueSamples(minHue, maxHue, step) {
  const end = minHue <= maxHue ? maxHue : maxHue + 360;
  const count = Math.floor((end - minHue) / step) + 1;
  return Array.from({ length: count }, (_, i) => wrapHue(minHue + i * step));
}

function hueWindowForRole(role, isDark, brandHue) {
  if (role === "brand") {
    return {
      hues: expandHueSamples(wrapHue(brandHue - 12), wrapHue(brandHue + 12), 4),
      targetHue: wrapHue(brandHue),
    };
  }
  const spec = ROLE_HUE_WINDOWS[role];
  const [minH, maxH] = isDark ? spec.dark : spec.light;
  return {
    hues: expandHueSamples(minH, maxH, 4),
    targetHue: spec.target,
  };
}

function buildAccentCandidate(
  rgb,
  neutralTokens,
  isDark,
  tierMixes,
  targetHue,
) {
  const bgRgb = parseHex(neutralTokens["--clr-bg"]);
  const surfaceRgb = parseHex(neutralTokens["--clr-surface"]);
  const tiers = deriveTagTiers(rgb, neutralTokens, isDark, tierMixes);
  const cvdLabs = Object.fromEntries(
    CVD_TYPES.map((type) => [type, rgbToLab(simulateCvd(rgb, type))]),
  );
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

function sampleBandValues(min, max, step) {
  const count = Math.max(1, Math.floor((max - min + 1e-9) / step) + 1);
  return Array.from({ length: count }, (_, i) => min + i * step);
}

function collectHueRgbSlice(L, C, hues, seen) {
  const rgbs = [];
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

function collectBandRgbs(band, hues) {
  const seen = new Set();
  const lVals = sampleBandValues(band.lMin, band.lMax, 0.015);
  const cVals = sampleBandValues(band.cMin, band.cMax, 0.012);
  return lVals.flatMap((L) =>
    cVals.flatMap((C) => collectHueRgbSlice(L, C, hues, seen)),
  );
}

function sampleRoleCandidates(
  role,
  neutralTokens,
  isDark,
  tierMixes,
  spec,
  band,
) {
  const { hues, targetHue } = hueWindowForRole(role, isDark, spec.brandHue);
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
  role,
  neutralTokens,
  isDark,
  tierMixes,
  spec,
  band,
) {
  const primary = sampleRoleCandidates(
    role,
    neutralTokens,
    isDark,
    tierMixes,
    spec,
    band,
  );
  if (primary.length > 0) return primary;
  const fallbackBand = isDark
    ? { lMin: 0.66, lMax: 0.94, cMin: 0.06, cMax: 0.22 }
    : { lMin: 0.16, lMax: 0.54, cMin: 0.06, cMax: 0.24 };
  const fallback = sampleRoleCandidates(
    role,
    neutralTokens,
    isDark,
    tierMixes,
    spec,
    fallbackBand,
  );
  if (fallback.length === 0) {
    throw new Error(`No WCAG-passing candidates found for role "${role}"`);
  }
  return fallback;
}

function buildRolePools(neutralTokens, isDark, tierMixes, spec) {
  const band = accentBand(isDark, spec.minContrast ?? 4.5);
  return Object.fromEntries(
    AUDIT_ACCENTS.map((role) => [
      role,
      buildSingleRolePool(role, neutralTokens, isDark, tierMixes, spec, band),
    ]),
  );
}

function meanStat(list, getter) {
  return list.reduce((sum, item) => sum + getter(item), 0) / list.length;
}

function pickClosestToTarget(pool, targetL, targetC) {
  const score = (cand) =>
    Math.abs(cand.oklch.L - targetL) * 2 +
    Math.abs(cand.oklch.C - targetC) * 2 +
    hueDistance(cand.oklch.H, cand.targetHue) / 90;
  return pool.reduce((best, cand) => (score(cand) < score(best) ? cand : best));
}

function initialSelection(pools) {
  const sysMeansL = SYSTEM_ACCENTS.map((r) =>
    meanStat(pools[r], (c) => c.oklch.L),
  );
  const sysMeansC = SYSTEM_ACCENTS.map((r) =>
    meanStat(pools[r], (c) => c.oklch.C),
  );
  const targetL = meanStat(sysMeansL, (x) => x);
  const targetC = meanStat(sysMeansC, (x) => x);
  return Object.fromEntries(
    AUDIT_ACCENTS.map((role) => [
      role,
      pickClosestToTarget(pools[role], targetL, targetC),
    ]),
  );
}

function pairSeparation(cand, other) {
  return Math.min(
    deltaE2000(cand.lab, other.lab),
    deltaE2000(cand.advLab, other.lab),
    deltaE2000(cand.lab, other.advLab),
  );
}

function pairCvdSeparation(cand, other) {
  return Math.min(
    ...CVD_TYPES.map((type) =>
      deltaE2000(cand.cvdLabs[type], other.cvdLabs[type]),
    ),
  );
}

function minPairMetrics(cand, others) {
  return {
    minDe: Math.min(...others.map((other) => pairSeparation(cand, other))),
    minCvd: Math.min(...others.map((other) => pairCvdSeparation(cand, other))),
  };
}

function scoreRoleCandidate(role, cand, selected, surfaceLab) {
  const others = AUDIT_ACCENTS.filter((r) => r !== role).map(
    (r) => selected[r],
  );
  const { minDe, minCvd } = minPairMetrics(cand, others);
  const otherSystems = SYSTEM_ACCENTS.filter((r) => r !== role).map(
    (r) => selected[r],
  );
  const meanSysL = meanStat(otherSystems, (c) => c.oklch.L);
  const meanSysC = meanStat(otherSystems, (c) => c.oklch.C);
  const parityDist =
    100 * Math.hypot(cand.oklch.L - meanSysL, cand.oklch.C - meanSysC);
  const parityWeight = SYSTEM_ACCENTS.includes(role) ? 1.8 : 0.45;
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

function pickBestForRole(role, pool, selected, surfaceLab) {
  return pool.reduce(
    (best, cand) => {
      const score = scoreRoleCandidate(role, cand, selected, surfaceLab);
      return score > best.score ? { cand, score } : best;
    },
    { cand: selected[role], score: Number.NEGATIVE_INFINITY },
  ).cand;
}

function optimizeAccentSet(pools, surfaceLab) {
  const selected = initialSelection(pools);
  for (let round = 0; round < 4; round++) {
    for (const role of AUDIT_ACCENTS) {
      selected[role] = pickBestForRole(role, pools[role], selected, surfaceLab);
    }
  }
  return selected;
}

function uniqueAccentPairs() {
  const pairs = [];
  for (let i = 0; i < AUDIT_ACCENTS.length; i++) {
    for (let j = i + 1; j < AUDIT_ACCENTS.length; j++) {
      pairs.push([AUDIT_ACCENTS[i], AUDIT_ACCENTS[j]]);
    }
  }
  return pairs;
}

function computePairwiseDe(tokens) {
  const labs = Object.fromEntries(
    AUDIT_ACCENTS.map((name) => [
      name,
      rgbToLab(parseHex(tokens[`--clr-${name}`])),
    ]),
  );
  const matrix = Object.fromEntries(
    AUDIT_ACCENTS.map((a) => [
      a,
      Object.fromEntries(
        AUDIT_ACCENTS.map((b) => [
          b,
          a === b ? 0 : deltaE2000(labs[a], labs[b]),
        ]),
      ),
    ]),
  );
  const weakestPair = uniqueAccentPairs()
    .map(([a, b]) => ({ pair: [a, b], deltaE: matrix[a][b] }))
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
  return { matrix, weakestPair };
}

function worstCvdPairForType(tokens, type) {
  const labs = Object.fromEntries(
    AUDIT_ACCENTS.map((name) => [
      name,
      rgbToLab(simulateCvd(parseHex(tokens[`--clr-${name}`]), type)),
    ]),
  );
  return uniqueAccentPairs()
    .map(([a, b]) => ({ pair: [a, b], deltaE: deltaE2000(labs[a], labs[b]) }))
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
}

function computeCvdWorstPairs(tokens) {
  const entries = CVD_TYPES.map((type) => [
    type,
    worstCvdPairForType(tokens, type),
  ]);
  const byType = Object.fromEntries(entries);
  const worstOverall = entries
    .map(([type, info]) => ({ type, ...info }))
    .reduce((best, item) => (item.deltaE < best.deltaE ? item : best));
  return { byType, worstOverall };
}

function computeSystemSpread(tokens) {
  const stats = SYSTEM_ACCENTS.map((name) =>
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

function auditSingleAccent(accent, tokens, isDark, tierMixes, minContrast) {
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

function auditAccentChecks(tokens, isDark, tierMixes, minContrast) {
  const checks = AUDIT_ACCENTS.map((accent) =>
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
  tokens,
  isDark,
  tierMixes,
  minContrast = 4.5,
) {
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
  );
  const textMinWcag = minSurfaceWcag(textRgb, bgRgb, surfaceRgb);
  const textMinApca = minSurfaceApca(textRgb, bgRgb, surfaceRgb);
  const mutedMinWcag = minSurfaceWcag(mutedRgb, bgRgb, surfaceRgb);
  const borderSurfaceWcag = wcagContrast(borderRgb, surfaceRgb);
  const bgSurfaceDeltaL = Math.abs(
    rgbToOklch(surfaceRgb).L - rgbToOklch(bgRgb).L,
  );

  const allChecks = [
    ...checks,
    { name: "text", passes: textMinWcag >= 10 && textMinApca >= 85 },
    { name: "muted", passes: mutedMinWcag >= Math.max(5.0, minContrast) },
  ];
  const passed = allChecks.filter((c) => c.passes).length;

  return {
    minContrastTarget: minContrast,
    wcagSummary: {
      passed,
      total: allChecks.length,
      allPass: passed === allChecks.length,
      accentMinWcag: minWcag,
      accentMinApca: minApca,
    },
    neutrals: {
      bgSurfaceDeltaL,
      textMinWcag,
      textMinApca,
      mutedMinWcag,
      borderSurfaceWcag,
    },
    accents: checks,
    pairwiseDe: computePairwiseDe(tokens),
    cvd: computeCvdWorstPairs(tokens),
    systemSpread: computeSystemSpread(tokens),
  };
}

function assembleThemeTokens(neutrals, chosen) {
  return {
    ...neutrals,
    "--clr-brand": chosen.brand.hex,
    "--clr-power": chosen.power.hex,
    "--clr-might": chosen.might.hex,
    "--clr-guile": chosen.guile.hex,
    "--clr-champ": chosen.champ.hex,
    "--clr-active": chosen.brand.hex,
    "--clr-cta": chosen.champ.hex,
    "--clr-tag-rules": chosen["tag-rules"].hex,
  };
}

/**
 * Mathematically synthesize a complete 12-token (13-property) theme palette.
 */
export function synthesizeTheme(spec, tierMixes) {
  const resolved = {
    id: "custom-theme",
    description: "",
    minContrast: 4.5,
    ...spec,
  };
  const isDark = resolved.polarity === "dark";
  const neutrals = synthesizeNeutrals(resolved);
  const surfaceLab = rgbToLab(parseHex(neutrals["--clr-surface"]));
  const pools = buildRolePools(neutrals, isDark, tierMixes, resolved);
  const tokens = assembleThemeTokens(
    neutrals,
    optimizeAccentSet(pools, surfaceLab),
  );

  return {
    id: resolved.id,
    name: resolved.name ?? resolved.id,
    description: resolved.description,
    polarity: isDark ? "dark" : "light",
    minContrast: resolved.minContrast,
    spec: resolved,
    tokens,
    audit: auditThemePalette(tokens, isDark, tierMixes, resolved.minContrast),
  };
}

/**
 * Emit a ready-to-paste CSS block matching src/styles/global.css conventions.
 */
export function formatThemeCss(theme) {
  const lines = [
    `:root[data-theme="${theme.id}"] {`,
    `  color-scheme: ${theme.polarity};`,
    ...CSS_TOKEN_ORDER.map((key) => `  ${key}: ${theme.tokens[key]};`),
    "}",
  ];
  return lines.join("\n");
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderSystemRowHtml(systemName, theme) {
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

function renderThemeCardHtml(theme) {
  const t = theme.tokens;
  const a = theme.audit;
  const vars = CSS_TOKEN_ORDER.map((k) => `${k}:${t[k]}`).join(";");
  const rows = SYSTEM_ACCENTS.map((s) => renderSystemRowHtml(s, theme)).join(
    "",
  );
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
        <span class="btn-solid" style="background:var(--clr-champ)">Shop CTA</span>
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
export function renderThemePreviewHtml(themes) {
  const cards = themes.map(renderThemeCardHtml).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spheres Wiki — Synthesized Theme Comparison</title>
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
  <h1>Spheres Wiki — Synthesized Theme Palette Comparison</h1>
  <p class="lead">Self-contained local comparison sheet generated by <code>scripts/palette-tool.mjs</code> (zero external assets).</p>
  <main class="grid">${cards}
  </main>
</body>
</html>`;
}
