/**
 * LightningCSS AST conformance engine for `.css` files and `.astro` `<style>` blocks.
 *
 * Walks `StyleSheet.rules` recursively (tracking `@media print`,
 * `@media (prefers-reduced-motion: reduce)`, `@layer`, and selector context)
 * so every rule has exact source line numbers, handles `importantDeclarations`
 * directly, inspects both typed and `unparsed` (`var()`/`calc()`) declarations,
 * and avoids flat-visitor false positives on `transparent` or gradients.
 */

import fs from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";

const COLOR_FN_NAMES = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "color",
]);

const ALLOWED_RAW_Z_INDEX = new Set([-1, 0, 1, 2]);
const CSS_WIDE_KEYWORDS = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);
const MIN_FONT_SIZE_PX = 12;
const ROOT_FONT_PX = 16;

const DEFAULT_TOKEN_FILES = new Set([
  "packages/core/src/styles/tokens.css",
  "sites/spheres/src/styles/tokens.css",
  "sites/spheres/src/spheres/styles/themes.css.ts",
  "src/styles/tokens.css",
  "src/spheres/styles/themes.css.ts",
]);

const DEFAULT_GLOBAL_PIERCING_ALLOWLIST = new Set([
  "packages/core/src/components/EntryCard.astro",
  "packages/core/src/components/EntryDetailPage.astro",
  "packages/core/src/components/InfoTooltip.astro",
  "packages/core/src/components/TabbedContent.astro",
  "packages/core/src/components/TableOfContents.astro",
  "packages/core/src/components/ArticleTOC.astro",
  "packages/core/src/components/ArticleTocNode.astro",
  "packages/core/src/components/BookCard.astro",
  "packages/core/src/components/ThemeBuilder.astro",
  "packages/pf1e/src/components/ArchetypeSwapper.astro",
  "packages/pf1e/src/components/ClassFeatureBlock.astro",
  "packages/pf1e/src/components/ClassProgressionTable.astro",
  "sites/spheres/src/pages/power/casting-traditions/index.astro",
  "sites/spheres/src/pages/power/casting-traditions/share/index.astro",
  "sites/spheres/src/pages/preferences/index.astro",
  "sites/spheres/src/pages/tags/index.astro",
]);

/**
 * Extract `<style>` blocks from an `.astro` source file with 1-based line offsets.
 *
 * @public
 * @param {string} source
 * @returns {Array<{ css: string, lineOffset: number, isGlobal: boolean, isInline: boolean }>}
 */
export function extractAstroStyleBlocks(source) {
  const blocks = [];
  const regex = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;
  for (const match of source.matchAll(regex)) {
    const attrs = match[1] ?? "";
    const css = match[2] ?? "";
    const openEnd = (match.index ?? 0) + match[0].indexOf(">") + 1;
    const lineOffset = source.slice(0, openEnd).split("\n").length - 1;
    blocks.push({
      css,
      lineOffset,
      isGlobal: /\bis:global\b/.test(attrs),
      isInline: /\bis:inline\b/.test(attrs),
    });
  }
  return blocks;
}

/**
 * Find static HTML `style="..."` attributes in an `.astro` template
 * (excluding frontmatter, `<style>`, `<script>`, and HTML comments).
 *
 * @public
 * @param {string} source
 * @param {string} filePath
 * @returns {Array<{ rule: string, file: string, line: number, message: string }>}
 */
export function findStaticInlineStyles(source, filePath) {
  let masked = source;
  // Mask frontmatter while preserving line breaks
  masked = masked.replace(/^---\r?\n[\s\S]*?\r?\n---/, (m) =>
    m.replace(/[^\n]/g, " "),
  );
  // Mask <style>, <script>, and HTML comments while preserving line breaks
  masked = masked.replace(
    /<(style|script)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi,
    (m) => m.replace(/[^\n]/g, " "),
  );

  const findings = [];
  const tagRegex = /<[a-zA-Z][^>]*\bstyle\s*=\s*(?:"[^"]*"|'[^']*')[^>]*>/g;
  for (const match of masked.matchAll(tagRegex)) {
    const idx = match.index ?? 0;
    const line = masked.slice(0, idx).split("\n").length;
    findings.push({
      rule: "no-static-inline-style",
      file: filePath,
      line,
      message: `Static inline style attribute in ${filePath}:${line} — move to CSS class or dynamic custom property`,
    });
  }
  return findings;
}

function isPrintMediaQuery(query) {
  return Boolean(query?.mediaQueries?.some((mq) => mq.mediaType === "print"));
}

function isReducedMotionCondition(cond) {
  if (!cond || typeof cond !== "object") return false;
  if (
    cond.type === "feature" &&
    cond.value?.name === "prefers-reduced-motion" &&
    cond.value?.value?.value === "reduce"
  ) {
    return true;
  }
  if (cond.type === "and" || cond.type === "or") {
    return (
      Array.isArray(cond.conditions) &&
      cond.conditions.some(isReducedMotionCondition)
    );
  }
  return false;
}

function isReducedMotionMediaQuery(query) {
  return Boolean(
    query?.mediaQueries?.some((mq) => isReducedMotionCondition(mq.condition)),
  );
}

function selectorHasSrOnly(selectors) {
  if (!Array.isArray(selectors)) return false;
  return selectors.some((sel) =>
    sel.some((comp) => comp.type === "class" && comp.name === "sr-only"),
  );
}

function checkSelectorRules(selectors, file, line, options, findings) {
  if (!Array.isArray(selectors)) return;
  const allowGlobal = options.globalPiercingAllowlist.has(file);
  const isTokenFile = options.tokenFiles.has(file);
  let reportedGlobal = false;

  for (const sel of selectors) {
    for (const comp of sel) {
      if (
        !allowGlobal &&
        !reportedGlobal &&
        comp.type === "pseudo-class" &&
        comp.kind === "custom-function" &&
        comp.name === "global"
      ) {
        reportedGlobal = true;
        findings.push({
          rule: "no-global-piercing",
          file,
          line,
          message: `:global(...) selector outside allowlist at ${file}:${line}`,
        });
      }
      if (
        !isTokenFile &&
        comp.type === "attribute" &&
        comp.name === "data-theme" &&
        comp.operation?.operator === "equal" &&
        comp.operation.value !== "custom"
      ) {
        findings.push({
          rule: "no-theme-id-selector",
          file,
          line,
          message: `[data-theme="${comp.operation.value}"] selector outside token file at ${file}:${line} — use [data-polarity] or [data-contrast]`,
        });
      }
    }
  }
}

function isTransparentRgb(node) {
  return (
    node &&
    typeof node === "object" &&
    node.type === "rgb" &&
    node.r === 0 &&
    node.g === 0 &&
    node.b === 0 &&
    node.alpha === 0
  );
}

function isNonTransparentColorNode(node) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "currentcolor") return false;
  if (
    node.type === "rgb" ||
    node.type === "hsl" ||
    node.type === "hwb" ||
    node.type === "lab" ||
    node.type === "lch" ||
    node.type === "oklab" ||
    node.type === "oklch" ||
    node.type === "srgb" ||
    node.type === "srgb-linear" ||
    node.type === "display-p3" ||
    node.type === "a98-rgb" ||
    node.type === "prophoto-rgb" ||
    node.type === "rec2020" ||
    node.type === "xyz-d50" ||
    node.type === "xyz-d65"
  ) {
    return !isTransparentRgb(node);
  }
  return false;
}

function containsRawColorInTokens(tokens) {
  if (!Array.isArray(tokens)) return false;
  for (const tok of tokens) {
    if (!tok || typeof tok !== "object") continue;
    if (tok.type === "color" && isNonTransparentColorNode(tok.value)) {
      return true;
    }
    if (tok.type === "function" && tok.value) {
      const fnName = String(tok.value.name ?? "").toLowerCase();
      if (COLOR_FN_NAMES.has(fnName)) return true;
      if (containsRawColorInTokens(tok.value.arguments)) return true;
    }
  }
  return false;
}

function containsRawColorInValue(val) {
  if (!val || typeof val !== "object") return false;
  if (isNonTransparentColorNode(val)) return true;
  if (Array.isArray(val)) return val.some(containsRawColorInValue);
  for (const [k, v] of Object.entries(val)) {
    if (k === "loc" || k === "propertyId") continue;
    if (containsRawColorInValue(v)) return true;
  }
  return false;
}

function checkColorDeclaration(decl, ctx, findings) {
  if (ctx.inPrint || ctx.isTokenFile) return;
  if (decl.property === "custom") {
    if (containsRawColorInTokens(decl.value?.value)) {
      findings.push({
        rule: "no-raw-color-literal",
        file: ctx.file,
        line: ctx.line,
        message: `Raw color literal in custom property ${decl.value.name} at ${ctx.file}:${ctx.line}`,
      });
    }
    return;
  }
  if (decl.property === "unparsed") {
    if (containsRawColorInTokens(decl.value?.value)) {
      findings.push({
        rule: "no-raw-color-literal",
        file: ctx.file,
        line: ctx.line,
        message: `Raw color literal in ${decl.value.propertyId?.property ?? "unparsed"} at ${ctx.file}:${ctx.line}`,
      });
    }
    return;
  }
  if (containsRawColorInValue(decl.value)) {
    findings.push({
      rule: "no-raw-color-literal",
      file: ctx.file,
      line: ctx.line,
      message: `Raw color literal in ${decl.property} at ${ctx.file}:${ctx.line}`,
    });
  }
}

function tokensReferenceVarPrefix(tokens, prefix) {
  if (!Array.isArray(tokens)) return false;
  for (const tok of tokens) {
    if (!tok || typeof tok !== "object") continue;
    if (
      tok.type === "var" &&
      String(tok.value?.name?.ident ?? "").startsWith(prefix)
    ) {
      return true;
    }
    if (
      tok.type === "function" &&
      tokensReferenceVarPrefix(tok.value?.arguments, prefix)
    ) {
      return true;
    }
  }
  return false;
}

function isCssWideKeywordTokens(tokens) {
  if (!Array.isArray(tokens)) return false;
  const nonWs = tokens.filter(
    (t) => !(t?.type === "token" && t.value?.type === "white-space"),
  );
  return (
    nonWs.length === 1 &&
    nonWs[0]?.type === "token" &&
    nonWs[0].value?.type === "ident" &&
    CSS_WIDE_KEYWORDS.has(String(nonWs[0].value.value).toLowerCase())
  );
}

function checkZIndexDeclaration(decl, ctx, findings) {
  if (decl.property === "z-index") {
    if (
      decl.value?.type === "integer" &&
      !ALLOWED_RAW_Z_INDEX.has(decl.value.value)
    ) {
      findings.push({
        rule: "no-magic-z-index",
        file: ctx.file,
        line: ctx.line,
        message: `Magic z-index: ${decl.value.value} at ${ctx.file}:${ctx.line} — use var(--z-*) or -1..2`,
      });
    }
    return;
  }
  if (
    decl.property === "unparsed" &&
    decl.value?.propertyId?.property === "z-index" &&
    !isCssWideKeywordTokens(decl.value.value) &&
    !tokensReferenceVarPrefix(decl.value.value, "--z-")
  ) {
    findings.push({
      rule: "no-magic-z-index",
      file: ctx.file,
      line: ctx.line,
      message: `Unscaled z-index expression at ${ctx.file}:${ctx.line} — reference var(--z-*)`,
    });
  }
}

function dimensionToPx(unit, value) {
  if (unit === "px") return value;
  if (unit === "rem") return value * ROOT_FONT_PX;
  return null;
}

function collectTypedFontPxValues(node, out) {
  if (!node || typeof node !== "object") return;
  if (node.type === "dimension" && node.value) {
    const px = dimensionToPx(node.value.unit, node.value.value);
    if (px !== null) out.push(px);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectTypedFontPxValues(item, out);
    return;
  }
  for (const v of Object.values(node)) {
    if (v && typeof v === "object") collectTypedFontPxValues(v, out);
  }
}

function collectUnparsedFontPxValues(tokens, out) {
  if (!Array.isArray(tokens)) return;
  for (const tok of tokens) {
    if (!tok || typeof tok !== "object") continue;
    if (tok.type === "token" && tok.value?.type === "dimension") {
      const px = dimensionToPx(tok.value.unit, tok.value.value);
      if (px !== null) out.push(px);
    } else if (tok.type === "function") {
      collectUnparsedFontPxValues(tok.value?.arguments, out);
    }
  }
}

function isHeroClampFont(val) {
  return (
    val?.type === "length" &&
    val.value?.type === "calc" &&
    val.value.value?.type === "function" &&
    val.value.value.value?.type === "clamp"
  );
}

function hasClampToken(tokens) {
  if (!Array.isArray(tokens)) return false;
  return tokens.some(
    (t) =>
      t.type === "function" &&
      (t.value?.name === "clamp" || hasClampToken(t.value?.arguments)),
  );
}

function checkTypedFontSize(val, ctx, findings) {
  if (val?.type !== "length") return;
  const pxValues = [];
  collectTypedFontPxValues(val.value, pxValues);
  const minPx = pxValues.length ? Math.min(...pxValues) : null;
  if (minPx !== null && minPx < MIN_FONT_SIZE_PX) {
    findings.push({
      rule: "no-sub-12px-font-size",
      file: ctx.file,
      line: ctx.line,
      message: `Sub-12px font-size (${minPx}px) at ${ctx.file}:${ctx.line}`,
    });
    return;
  }
  if (isHeroClampFont(val)) return;
  if (val.value?.type === "dimension" && val.value.value?.unit === "em") {
    return;
  }
  findings.push({
    rule: "no-raw-font-size",
    file: ctx.file,
    line: ctx.line,
    message: `Raw font-size literal at ${ctx.file}:${ctx.line} — use var(--fs-*)`,
  });
}

function checkUnparsedFontSize(tokens, ctx, findings) {
  if (isCssWideKeywordTokens(tokens)) return;
  const pxValues = [];
  collectUnparsedFontPxValues(tokens, pxValues);
  const minPx = pxValues.length ? Math.min(...pxValues) : null;
  if (minPx !== null && minPx < MIN_FONT_SIZE_PX) {
    findings.push({
      rule: "no-sub-12px-font-size",
      file: ctx.file,
      line: ctx.line,
      message: `Sub-12px font-size (${minPx}px) at ${ctx.file}:${ctx.line}`,
    });
    return;
  }
  if (tokensReferenceVarPrefix(tokens, "--fs-") || hasClampToken(tokens)) {
    return;
  }
  findings.push({
    rule: "no-raw-font-size",
    file: ctx.file,
    line: ctx.line,
    message: `Raw font-size expression at ${ctx.file}:${ctx.line} — use var(--fs-*)`,
  });
}

function checkFontSizeDeclaration(decl, ctx, findings) {
  if (ctx.inPrint) return;
  if (decl.property === "font-size") {
    checkTypedFontSize(decl.value, ctx, findings);
    return;
  }
  if (
    decl.property === "unparsed" &&
    decl.value?.propertyId?.property === "font-size"
  ) {
    checkUnparsedFontSize(decl.value.value, ctx, findings);
  }
}

function checkDeclarationsBlock(declarations, ctx, findings) {
  if (!declarations) return;
  const normal = declarations.declarations ?? [];
  const important = declarations.importantDeclarations ?? [];

  if (
    important.length > 0 &&
    !ctx.inPrint &&
    !ctx.inReducedMotion &&
    !ctx.isSrOnly
  ) {
    for (const decl of important) {
      const prop =
        decl.property === "unparsed"
          ? decl.value?.propertyId?.property
          : decl.property;
      findings.push({
        rule: "no-important",
        file: ctx.file,
        line: ctx.line,
        message: `!important on ${prop ?? "property"} at ${ctx.file}:${ctx.line}`,
      });
    }
  }

  for (const decl of [...normal, ...important]) {
    checkColorDeclaration(decl, ctx, findings);
    checkZIndexDeclaration(decl, ctx, findings);
    checkFontSizeDeclaration(decl, ctx, findings);
  }
}

function walkRules(rules, ctx, options, findings) {
  if (!Array.isArray(rules)) return;
  for (const rule of rules) {
    // LightningCSS rule.value.loc.line is 0-based; convert to 1-based line numbers.
    const locLine = (rule.value?.loc?.line ?? 0) + 1;
    const line = locLine + ctx.lineOffset;

    if (rule.type === "style") {
      const styleCtx = {
        ...ctx,
        line,
        isSrOnly: ctx.isSrOnly || selectorHasSrOnly(rule.value.selectors),
      };
      checkSelectorRules(
        rule.value.selectors,
        ctx.file,
        line,
        options,
        findings,
      );
      checkDeclarationsBlock(rule.value.declarations, styleCtx, findings);
      if (rule.value.rules?.length) {
        walkRules(rule.value.rules, styleCtx, options, findings);
      }
      continue;
    }

    if (rule.type === "nested-declarations") {
      checkDeclarationsBlock(
        rule.value.declarations,
        { ...ctx, line },
        findings,
      );
      continue;
    }

    if (rule.type === "media") {
      const mediaCtx = {
        ...ctx,
        inPrint: ctx.inPrint || isPrintMediaQuery(rule.value.query),
        inReducedMotion:
          ctx.inReducedMotion || isReducedMotionMediaQuery(rule.value.query),
      };
      walkRules(rule.value.rules, mediaCtx, options, findings);
      continue;
    }

    if (rule.value?.rules) {
      walkRules(rule.value.rules, ctx, options, findings);
    }
  }
}

/**
 * Inspect a single CSS snippet using LightningCSS's `StyleSheet` AST.
 *
 * @public
 * @param {string} css
 * @param {{ file: string, lineOffset?: number, tokenFiles?: Set<string>, globalPiercingAllowlist?: Set<string> }} opts
 * @returns {{ findings: Array<{ rule: string, file: string, line: number, message: string }>, warnings: Array<unknown> }}
 */
export function auditCssSnippet(css, opts) {
  const findings = [];
  const options = {
    tokenFiles: opts.tokenFiles ?? DEFAULT_TOKEN_FILES,
    globalPiercingAllowlist:
      opts.globalPiercingAllowlist ?? DEFAULT_GLOBAL_PIERCING_ALLOWLIST,
  };
  let sheet = null;
  const result = transform({
    filename: opts.file,
    code: Buffer.from(css),
    errorRecovery: false,
    visitor: {
      StyleSheet(ss) {
        sheet = ss;
      },
    },
  });

  const warnings = (result.warnings ?? []).filter(
    (w) =>
      !(
        w.type === "SelectorError" &&
        w.value?.type === "UnsupportedPseudoClass" &&
        w.value?.value === "global"
      ),
  );

  if (sheet) {
    walkRules(
      sheet.rules,
      {
        file: opts.file,
        lineOffset: opts.lineOffset ?? 0,
        inPrint: false,
        inReducedMotion: false,
        isSrOnly: false,
        isTokenFile: options.tokenFiles.has(opts.file),
        line: 1 + (opts.lineOffset ?? 0),
      },
      options,
      findings,
    );
  }

  return { findings, warnings };
}

function collectCssTargetFiles(rootDir) {
  const results = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith(".astro") || entry.name.endsWith(".css")) {
        const rel = path.relative(rootDir, full).replaceAll(path.sep, "/");
        if (
          rel === "packages/core/src/styles/fonts.css" ||
          rel === "sites/spheres/src/styles/fonts.css" ||
          rel === "src/styles/fonts.css"
        ) {
          continue;
        }
        results.push({ full, rel });
      }
    }
  };
  walk(path.join(rootDir, "packages/core/src"));
  walk(path.join(rootDir, "packages/pf1e/src"));
  walk(path.join(rootDir, "packages/spheres/src"));
  walk(path.join(rootDir, "sites/spheres/src"));
  walk(path.join(rootDir, "src"));
  return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

/**
 * Run CSS conformance across all `.css` and `.astro` files under `src/`.
 *
 * @public
 * @param {string} rootDir
 * @param {{ tokenFiles?: Set<string>, globalPiercingAllowlist?: Set<string> }} [opts]
 * @returns {{ findings: Array<{ rule: string, file: string, line: number, message: string }>, warnings: Array<{ file: string, warning: unknown }> }}
 */
export function scanCssConformance(rootDir, opts = {}) {
  const findings = [];
  const warnings = [];
  const files = collectCssTargetFiles(rootDir);

  for (const { full, rel } of files) {
    const content = fs.readFileSync(full, "utf8");
    if (rel.endsWith(".css")) {
      const res = auditCssSnippet(content, { ...opts, file: rel });
      findings.push(...res.findings);
      for (const warning of res.warnings) warnings.push({ file: rel, warning });
      continue;
    }

    findings.push(...findStaticInlineStyles(content, rel));
    for (const block of extractAstroStyleBlocks(content)) {
      if (block.isInline) continue;
      const res = auditCssSnippet(block.css, {
        ...opts,
        file: rel,
        lineOffset: block.lineOffset,
      });
      findings.push(...res.findings);
      for (const warning of res.warnings) warnings.push({ file: rel, warning });
    }
  }

  return { findings, warnings };
}

function isStylesheetAggregateFile(file) {
  return (
    file.startsWith("sites/spheres/src/styles/") ||
    file.startsWith("src/styles/") ||
    file.startsWith("src/core/styles/") ||
    file.startsWith("packages/core/src/styles/") ||
    file.startsWith("packages/spheres/src/styles/")
  );
}

/**
 * Summarize findings into the conflict-free ratchet structure:
 * - `stylesAggregate`: per-rule total across `src/styles/` & `src/core/styles/`
 * - `astroFiles`: per-file per-rule counts for `.astro` files
 *
 * @public
 * @param {Array<{ rule: string, file: string }>} findings
 * @returns {{ stylesAggregate: Record<string, number>, astroFiles: Record<string, Record<string, number>> }}
 */
export function summarizeConformanceCounts(findings) {
  const stylesAggregate = {};
  const astroFiles = {};

  for (const f of findings) {
    if (isStylesheetAggregateFile(f.file)) {
      stylesAggregate[f.rule] = (stylesAggregate[f.rule] ?? 0) + 1;
    } else {
      astroFiles[f.file] ??= {};
      astroFiles[f.file][f.rule] = (astroFiles[f.file][f.rule] ?? 0) + 1;
    }
  }

  return {
    stylesAggregate: Object.fromEntries(
      Object.entries(stylesAggregate).sort(([a], [b]) => a.localeCompare(b)),
    ),
    astroFiles: Object.fromEntries(
      Object.entries(astroFiles)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([file, counts]) => [
          file,
          Object.fromEntries(
            Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
          ),
        ]),
    ),
  };
}

/**
 * Compare current conformance counts against a ratchet budget.
 * Fails when `current > budget` and reports reducible ceilings when `current < budget`.
 *
 * @public
 * @param {{ stylesAggregate: Record<string, number>, astroFiles: Record<string, Record<string, number>> }} current
 * @param {{ stylesAggregate?: Record<string, number>, astroFiles?: Record<string, Record<string, number>> }} budget
 * @returns {{ violations: string[], reductions: string[] }}
 */
export function evaluateConformanceRatchet(current, budget) {
  const violations = [];
  const reductions = [];
  const budgetStyles = budget.stylesAggregate ?? {};
  const budgetAstro = budget.astroFiles ?? {};

  const styleRules = new Set([
    ...Object.keys(current.stylesAggregate),
    ...Object.keys(budgetStyles),
  ]);
  for (const rule of [...styleRules].sort()) {
    const cur = current.stylesAggregate[rule] ?? 0;
    const max = budgetStyles[rule] ?? 0;
    if (cur > max) {
      violations.push(
        `stylesAggregate.${rule}: ${cur} > budget ${max} (+${cur - max})`,
      );
    } else if (cur < max) {
      reductions.push(
        `stylesAggregate.${rule}: ${cur} < budget ${max} (lower budget to ${cur})`,
      );
    }
  }

  const astroFileSet = new Set([
    ...Object.keys(current.astroFiles),
    ...Object.keys(budgetAstro),
  ]);
  for (const file of [...astroFileSet].sort()) {
    const curMap = current.astroFiles[file] ?? {};
    const maxMap = budgetAstro[file] ?? {};
    const ruleSet = new Set([...Object.keys(curMap), ...Object.keys(maxMap)]);
    for (const rule of [...ruleSet].sort()) {
      const cur = curMap[rule] ?? 0;
      const max = maxMap[rule] ?? 0;
      if (cur > max) {
        violations.push(
          `${file} [${rule}]: ${cur} > budget ${max} (+${cur - max})`,
        );
      } else if (cur < max) {
        reductions.push(
          `${file} [${rule}]: ${cur} < budget ${max} (lower budget to ${cur})`,
        );
      }
    }
  }

  return { violations, reductions };
}

/**
 * Full CSS conformance check combining scan + parser warning check + ratchet gate.
 *
 * @public
 * @param {string} rootDir
 * @param {{ budgetPath?: string, tokenFiles?: Set<string>, globalPiercingAllowlist?: Set<string> }} [opts]
 * @returns {{ passed: boolean, violations: string[], reductions: string[], findings: Array<{ rule: string, file: string, line: number, message: string }>, counts: ReturnType<typeof summarizeConformanceCounts> }}
 */
export function runCssConformanceChecks(rootDir, opts = {}) {
  const { findings, warnings } = scanCssConformance(rootDir, opts);
  const counts = summarizeConformanceCounts(findings);
  const budgetPath =
    opts.budgetPath ??
    path.join(rootDir, "scripts/css-conformance-budget.json");
  const budget = fs.existsSync(budgetPath)
    ? JSON.parse(fs.readFileSync(budgetPath, "utf8"))
    : { stylesAggregate: {}, astroFiles: {} };
  const { violations, reductions } = evaluateConformanceRatchet(counts, budget);

  for (const w of warnings) {
    violations.push(
      `LightningCSS warning in ${w.file}: ${JSON.stringify(w.warning)}`,
    );
  }

  return {
    passed: violations.length === 0,
    violations,
    reductions,
    findings,
    counts,
  };
}
