// DOM-free Theme Builder state and operations. Imported by /preferences/ only:
// it pulls in the color-math engine.

import {
  THEME_BY_ID,
  type ThemeTokenKey,
  type ThemeTokenRecord,
} from "@/config/themes";
import { parseHex, rgbToOklch } from "@/lib/colorMath";
import { DEFAULT_TIER_MIXES } from "@/lib/colorPareto";
import { type CustomThemeRecord, sanitizeHex } from "@/lib/themeRuntime";
import {
  auditThemePalette,
  BUILT_IN_THEME_RECIPES,
  formatThemeCss,
  harmonizeAccents,
  synthesizeTheme,
  type ThemeAuditReport,
  type ThemePolarity,
  type ThemeSpec,
} from "@/lib/themeSynth";

export const DEFAULT_THEME_NAME = "My Custom Theme";
const DEFAULT_CONTRAST = 4.5;
const MAX_SURFACE_TINT = 0.04;

export const CANVAS_DEPTH: Record<
  ThemePolarity,
  { min: number; max: number; initial: number }
> = {
  dark: { min: 0.13, max: 0.25, initial: 0.205 },
  light: { min: 0.86, max: 0.94, initial: 0.9 },
};

export type SliderKey =
  | "surfaceHue"
  | "surfaceChroma"
  | "bgLightness"
  | "brandHue";

export type BuilderSpec = ThemeSpec &
  Required<Pick<ThemeSpec, SliderKey | "minContrast">>;

export interface BuilderDraft {
  name: string;
  spec: BuilderSpec;
  tokens: ThemeTokenRecord;
}

/** The hand-editable tokens. --clr-active and --clr-cta follow brand and champ. */
export const EDITABLE_TOKENS: readonly {
  key: ThemeTokenKey;
  label: string;
}[] = [
  { key: "--clr-bg", label: "Canvas" },
  { key: "--clr-surface", label: "Surface" },
  { key: "--clr-border", label: "Border" },
  { key: "--clr-text", label: "Text" },
  { key: "--clr-muted", label: "Muted text" },
  { key: "--clr-brand", label: "Brand" },
  { key: "--clr-power", label: "Power" },
  { key: "--clr-might", label: "Might" },
  { key: "--clr-guile", label: "Guile" },
  { key: "--clr-champ", label: "Champions" },
  { key: "--clr-tag-rules", label: "Rules tags" },
];

const LINKED_TOKENS: Partial<Record<ThemeTokenKey, ThemeTokenKey>> = {
  "--clr-brand": "--clr-active",
  "--clr-champ": "--clr-cta",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Estimate generator settings that describe an existing palette. */
function specFromTokens(
  polarity: ThemePolarity,
  tokens: Readonly<ThemeTokenRecord>,
): BuilderSpec {
  const canvas = rgbToOklch(parseHex(tokens["--clr-bg"]));
  const brand = rgbToOklch(parseHex(tokens["--clr-brand"]));
  const depth = CANVAS_DEPTH[polarity];
  return {
    polarity,
    surfaceHue: Math.round(canvas.H),
    surfaceChroma: round3(clamp(canvas.C, 0, MAX_SURFACE_TINT)),
    bgLightness: round3(clamp(canvas.L, depth.min, depth.max)),
    brandHue: Math.round(brand.H),
    minContrast: DEFAULT_CONTRAST,
  };
}

export function draftFromPreset(
  id: string,
  name = DEFAULT_THEME_NAME,
): BuilderDraft {
  const preset = THEME_BY_ID[id] ?? THEME_BY_ID.light;
  const recipe = BUILT_IN_THEME_RECIPES.find((item) => item.id === preset.id);
  return {
    name,
    spec: { ...specFromTokens(preset.polarity, preset.tokens), ...recipe },
    tokens: { ...preset.tokens },
  };
}

export function draftFromRecord(record: CustomThemeRecord): BuilderDraft {
  return {
    name: record.name,
    spec: {
      ...specFromTokens(record.polarity, record.tokens),
      ...record.spec,
      polarity: record.polarity,
    },
    tokens: { ...record.tokens },
  };
}

/** Set one color. Returns null when the value is not a #rrggbb hex. */
export function setDraftToken(
  draft: BuilderDraft,
  key: ThemeTokenKey,
  value: string,
): BuilderDraft | null {
  const hex = sanitizeHex(value);
  if (!hex) return null;
  const tokens = { ...draft.tokens, [key]: hex };
  const linked = LINKED_TOKENS[key];
  if (linked) tokens[linked] = hex;
  return { ...draft, tokens };
}

export function synthesizeDraft(draft: BuilderDraft): BuilderDraft {
  const { tokens } = synthesizeTheme(draft.spec, DEFAULT_TIER_MIXES);
  return { ...draft, tokens };
}

/** Re-solve the accents while keeping the current neutrals. */
export function harmonizeDraft(draft: BuilderDraft): BuilderDraft {
  return {
    ...draft,
    tokens: harmonizeAccents(draft.tokens, draft.spec, DEFAULT_TIER_MIXES),
  };
}

/** A polarity flip invalidates every neutral, so it needs a new palette. */
export function flipDraftPolarity(
  draft: BuilderDraft,
  polarity: ThemePolarity,
): BuilderDraft {
  return synthesizeDraft({
    ...draft,
    spec: {
      ...draft.spec,
      polarity,
      bgLightness: CANVAS_DEPTH[polarity].initial,
    },
  });
}

export function draftToRecord(draft: BuilderDraft): CustomThemeRecord {
  return {
    version: 1,
    name: draft.name.trim() || DEFAULT_THEME_NAME,
    polarity: draft.spec.polarity,
    tokens: draft.tokens,
    spec: draft.spec,
  };
}

export function themeSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "custom-theme";
}

export function draftCss(draft: BuilderDraft): string {
  return formatThemeCss({
    id: themeSlug(draft.name),
    polarity: draft.spec.polarity,
    tokens: draft.tokens,
  });
}

export function auditDraft(draft: BuilderDraft): ThemeAuditReport {
  return auditThemePalette(
    { ...draft.tokens },
    draft.spec.polarity === "dark",
    DEFAULT_TIER_MIXES,
    draft.spec.minContrast,
  );
}

export interface ScoreRow {
  id: "wcag" | "ratio" | "apca" | "pair" | "cvd" | "spread";
  value: string;
  tone: "pass" | "warn" | "info";
}

function contrastRating(ratio: number, target: number): string {
  if (ratio < target) {
    return `⚠ below ${target >= 7 ? "AAA 7.0" : "AA 4.5"} target`;
  }
  return ratio >= 7 ? "AAA" : "AA";
}

function checkCount({
  passed,
  total,
  failing,
}: ThemeAuditReport["wcagSummary"]) {
  const count = `${passed}/${total}`;
  return failing.length ? `${count} · check ${failing.join(", ")}` : count;
}

export function scoreRows(report: ThemeAuditReport): ScoreRow[] {
  const { wcagSummary, neutrals, pairwiseDe, cvd, systemSpread } = report;
  const ratio = Math.min(
    wcagSummary.accentMinWcag,
    neutrals.textMinWcag,
    neutrals.mutedMinWcag,
  );
  const apca = Math.min(wcagSummary.accentMinApca, neutrals.textMinApca);
  const weakest = pairwiseDe.weakestPair;
  const worst = cvd.worstOverall;
  return [
    {
      id: "wcag",
      value: checkCount(wcagSummary),
      tone: wcagSummary.allPass ? "pass" : "warn",
    },
    {
      id: "ratio",
      value: `${ratio.toFixed(2)}:1 · ${contrastRating(ratio, report.minContrastTarget)}`,
      tone: ratio >= report.minContrastTarget ? "pass" : "warn",
    },
    { id: "apca", value: `Lc ${apca.toFixed(1)}`, tone: "info" },
    {
      id: "pair",
      value: `${weakest.deltaE.toFixed(1)} (${weakest.pair.join(" / ")})`,
      tone: "info",
    },
    {
      id: "cvd",
      value: `${worst.deltaE.toFixed(1)} (${worst.type}, ${worst.pair.join(" / ")})`,
      tone: "info",
    },
    {
      id: "spread",
      value: `ΔL ${systemSpread.lSpread.toFixed(3)} · ΔC ${systemSpread.cSpread.toFixed(3)}`,
      tone: "info",
    },
  ];
}
