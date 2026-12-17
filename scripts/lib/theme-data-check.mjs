/**
 * Portable pre-build theme data and design-doc parity verifier (Gate C5).
 *
 * Works for any `WikiThemeConfig` with N = 0, 2, 4, 8, ... system accents and
 * requires zero `dist/` output or Spheres-specific imports.
 */

import fs from "node:fs";
import { parseHex, wcagContrast } from "@spheres-wiki/core/lib/colorMath.ts";

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const CORE_REQUIRED_TOKENS = [
  "--clr-bg",
  "--clr-surface",
  "--clr-border",
  "--clr-text",
  "--clr-muted",
  "--clr-brand",
  "--clr-tag-rules",
];

function checkContrastPair(fgHex, bgHex, minRatio, label, errors) {
  const ratio = wcagContrast(parseHex(fgHex), parseHex(bgHex));
  if (ratio < minRatio) {
    errors.push(
      `${label} contrast ${ratio.toFixed(2)}:1 is below ${minRatio}:1`,
    );
  }
}

function checkThemeTokens(theme, requiredTokens, errors) {
  let allHexValid = true;
  for (const key of requiredTokens) {
    const val = theme.tokens?.[key];
    if (typeof val !== "string" || !HEX_COLOR_RE.test(val.trim())) {
      allHexValid = false;
      errors.push(
        `Theme "${theme.id}" missing or invalid hex for token ${key}: ${String(val)}`,
      );
    }
  }
  return allHexValid;
}

function checkThemeContrast(theme, accentVars, errors) {
  const tokens = theme.tokens;
  const textMin = theme.contrast === "aaa" ? 7.0 : 4.5;
  const fgChecks = [
    ["--clr-text", textMin],
    ["--clr-muted", 4.5],
    ["--clr-brand", 4.5],
    ...accentVars.map((cssVar) => [cssVar, 4.5]),
  ];
  for (const [fgKey, minRatio] of fgChecks) {
    const fg = tokens[fgKey];
    if (!fg) continue;
    checkContrastPair(
      fg,
      tokens["--clr-bg"],
      minRatio,
      `Theme "${theme.id}" ${fgKey} on --clr-bg`,
      errors,
    );
    checkContrastPair(
      fg,
      tokens["--clr-surface"],
      minRatio,
      `Theme "${theme.id}" ${fgKey} on --clr-surface`,
      errors,
    );
  }
  if (tokens["--clr-control-border"]) {
    checkContrastPair(
      tokens["--clr-control-border"],
      tokens["--clr-bg"],
      3.0,
      `Theme "${theme.id}" --clr-control-border on --clr-bg`,
      errors,
    );
    checkContrastPair(
      tokens["--clr-control-border"],
      tokens["--clr-surface"],
      3.0,
      `Theme "${theme.id}" --clr-control-border on --clr-surface`,
      errors,
    );
  }
  if (tokens["--clr-cta"] && tokens["--clr-cta-text"]) {
    checkContrastPair(
      tokens["--clr-cta-text"],
      tokens["--clr-cta"],
      4.5,
      `Theme "${theme.id}" --clr-cta-text on --clr-cta`,
      errors,
    );
  }
}

function checkThemeRegistryBasics(themeConfig, errors) {
  const byId = new Map(themeConfig.themes.map((t) => [t.id, t]));
  const lightDef = byId.get(themeConfig.defaultLightTheme);
  if (lightDef?.polarity !== "light") {
    errors.push(
      `defaultLightTheme "${themeConfig.defaultLightTheme}" must reference a light theme`,
    );
  }
  const darkDef = byId.get(themeConfig.defaultDarkTheme);
  if (darkDef?.polarity !== "dark") {
    errors.push(
      `defaultDarkTheme "${themeConfig.defaultDarkTheme}" must reference a dark theme`,
    );
  }
  for (const [id, theme] of byId) {
    if (themeConfig.themeById?.[id]?.id !== id) {
      errors.push(`themeById missing parity entry for "${id}"`);
    }
    if (theme.polarity !== "light" && theme.polarity !== "dark") {
      errors.push(`Theme "${id}" has invalid polarity "${theme.polarity}"`);
    }
  }
}

/**
 * Verify a site's `WikiThemeConfig` presets, token completeness, and WCAG contrast.
 *
 * @public
 * @param {{
 *   defaultLightTheme: string;
 *   defaultDarkTheme: string;
 *   tokenKeys: readonly string[];
 *   systemAccents: readonly { cssVar: string }[];
 *   themes: readonly { id: string; polarity: string; contrast?: string; tokens: Readonly<Record<string, string>> }[];
 *   themeById?: Readonly<Record<string, { id: string }>>;
 * }} themeConfig
 * @returns {{ passed: boolean; errors: string[]; verifiedThemes: number }}
 */
export function verifyThemeData(themeConfig) {
  const errors = [];
  if (!Array.isArray(themeConfig?.themes) || themeConfig.themes.length === 0) {
    return {
      passed: false,
      errors: ["WikiThemeConfig defines no themes"],
      verifiedThemes: 0,
    };
  }

  checkThemeRegistryBasics(themeConfig, errors);
  const accentVars = (themeConfig.systemAccents ?? []).map((a) => a.cssVar);
  const requiredTokens = [
    ...new Set([
      ...CORE_REQUIRED_TOKENS,
      ...(themeConfig.tokenKeys ?? []),
      ...accentVars,
    ]),
  ];

  let verifiedThemes = 0;
  for (const theme of themeConfig.themes) {
    const startErrs = errors.length;
    if (checkThemeTokens(theme, requiredTokens, errors)) {
      checkThemeContrast(theme, accentVars, errors);
    }
    if (errors.length === startErrs) verifiedThemes += 1;
  }

  return { passed: errors.length === 0, errors, verifiedThemes };
}

/**
 * Verify that every theme preset ID is documented in a site's design doc (`DESIGN.md`).
 *
 * @public
 * @param {readonly { id: string; label?: string }[]} themes
 * @param {string} designMdPath
 * @returns {{ passed: boolean; errors: string[]; documentedCount: number }}
 */
export function verifyDesignDocsParity(themes, designMdPath) {
  if (!fs.existsSync(designMdPath)) {
    return {
      passed: false,
      errors: [`Design doc not found at ${designMdPath}`],
      documentedCount: 0,
    };
  }
  const content = fs.readFileSync(designMdPath, "utf8");
  const errors = [];
  let documentedCount = 0;
  for (const theme of themes) {
    if (content.includes(theme.id)) {
      documentedCount += 1;
    } else {
      errors.push(
        `Theme "${theme.id}" is missing from design doc ${designMdPath}`,
      );
    }
  }
  return { passed: errors.length === 0, errors, documentedCount };
}
