/**
 * Post-build verifier for compiled Vanilla Extract theme CSS in `dist/_astro/*.css`.
 *
 * Proves that every theme preset in `WikiThemeConfig`, every per-system accent
 * scope, and the 4 `--clr-tag-tier-*` mixes exist in the production CSS bundle
 * with zero undefined legacy color tokens.
 */

import fs from "node:fs";
import path from "node:path";

function normalizeHex(raw) {
  const s = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  return s;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractThemeBlocks(css) {
  const blocks = new Map();
  // Match :root[data-theme="id"]{...} even when LightningCSS omits quotes or whitespace
  const regex =
    /:root\[data-theme=(?:"([^"]+)"|'([^']+)'|([^\]\s]+))\]\s*\{([^}]*)\}/g;
  for (const match of css.matchAll(regex)) {
    const id = match[1] ?? match[2] ?? match[3];
    const body = match[4] ?? "";
    const existing = blocks.get(id) ?? "";
    blocks.set(id, `${existing};${body}`);
  }
  return blocks;
}

function extractVarsFromBody(body) {
  const vars = {};
  for (const m of body.matchAll(/(--clr-[\w-]+)\s*:\s*([^;}]+)/g)) {
    vars[m[1]] = normalizeHex(m[2]);
  }
  return vars;
}

/**
 * Concatenate all `.css` files emitted under `distDir/_astro`.
 *
 * @public
 * @param {string} distDir
 * @returns {string}
 */
export function readCompiledDistCss(distDir) {
  const astroDir = path.join(distDir, "_astro");
  if (!fs.existsSync(astroDir)) return "";
  const files = fs
    .readdirSync(astroDir)
    .filter((f) => f.endsWith(".css"))
    .sort();
  return files
    .map((f) => fs.readFileSync(path.join(astroDir, f), "utf8"))
    .join("\n");
}

function verifyThemeBlock(theme, blocks, errors) {
  const body = blocks.get(theme.id);
  if (!body) {
    errors.push(`Missing compiled theme block :root[data-theme="${theme.id}"]`);
    return false;
  }
  const schemeMatch = body.match(/color-scheme\s*:\s*(light|dark)\b/i);
  if (!schemeMatch || schemeMatch[1].toLowerCase() !== theme.polarity) {
    errors.push(
      `Theme "${theme.id}" color-scheme mismatch: expected "${theme.polarity}"`,
    );
  }
  const compiledVars = extractVarsFromBody(body);
  let themeOk = true;
  for (const [tokenKey, expectedVal] of Object.entries(theme.tokens)) {
    const actual = compiledVars[tokenKey];
    const expected = normalizeHex(expectedVal);
    if (actual !== expected) {
      themeOk = false;
      errors.push(
        `Theme "${theme.id}" token ${tokenKey}: expected ${expected}, got ${actual ?? "missing"}`,
      );
    }
  }
  return themeOk;
}

function verifySystemAccents(systemAccents, distCss, errors) {
  for (const accent of systemAccents) {
    const clsRe = new RegExp(
      `\\.${escapeRegExp(accent.cssKey)}\\s*\\{[^}]*--clr-ns\\s*:\\s*var\\(${escapeRegExp(accent.cssVar)}\\)`,
    );
    if (!clsRe.test(distCss)) {
      errors.push(
        `Missing compiled system class .${accent.cssKey} setting --clr-ns: var(${accent.cssVar})`,
      );
    }
    const attrRe = new RegExp(
      `\\[data-system=(?:"|')?${escapeRegExp(accent.id)}(?:"|')?\\]\\s*\\{[^}]*--clr-active\\s*:\\s*var\\(${escapeRegExp(accent.cssVar)}\\)`,
    );
    if (!attrRe.test(distCss)) {
      errors.push(
        `Missing compiled [data-system="${accent.id}"] setting --clr-active: var(${accent.cssVar})`,
      );
    }
  }
}

/**
 * Verify compiled production CSS against a site's `WikiThemeConfig`.
 *
 * @public
 * @param {{ themes: ReadonlyArray<{ id: string, polarity: string, tokens: Record<string, string> }>, systemAccents: ReadonlyArray<{ id: string, cssKey: string, cssVar: string }> }} themeConfig
 * @param {string} distCss
 * @returns {{ passed: boolean, errors: string[], verifiedThemes: number }}
 */
export function verifyCompiledThemeCss(themeConfig, distCss) {
  if (!distCss.trim()) {
    return {
      passed: false,
      errors: ["Compiled dist CSS is empty — no dist/_astro/*.css files found"],
      verifiedThemes: 0,
    };
  }

  const errors = [];
  const blocks = extractThemeBlocks(distCss);
  let verifiedThemes = 0;

  for (const theme of themeConfig.themes) {
    if (verifyThemeBlock(theme, blocks, errors)) verifiedThemes += 1;
  }

  verifySystemAccents(themeConfig.systemAccents, distCss, errors);

  const tierMixCount = [
    ...distCss.matchAll(/--clr-tag-tier-(?:base|adv)\s*:\s*color-mix\(/g),
  ].length;
  if (tierMixCount < 4) {
    errors.push(
      `Expected >= 4 compiled --clr-tag-tier-(base|adv) color-mix() definitions, found ${tierMixCount}`,
    );
  }

  if (/--clr-(?:link|heading|system)\b/.test(distCss)) {
    errors.push(
      "Compiled CSS references removed undefined token (--clr-link, --clr-heading, or --clr-system)",
    );
  }

  return { passed: errors.length === 0, errors, verifiedThemes };
}
