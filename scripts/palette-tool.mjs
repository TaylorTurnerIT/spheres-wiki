#!/usr/bin/env bun
// CLI for Spheres Wiki color-science auditing, candidate evaluation,
// OKLCH Pareto frontier sweeps, and whole-theme synthesis.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildAuditAccents } from "@spheres-wiki/core/theme/colorPareto.ts";
import {
  auditThemePalette,
  formatThemeCss,
  synthesizeTheme,
} from "@spheres-wiki/core/theme/themeSynth.ts";
import { THEMES } from "../sites/spheres/src/config/themes.ts";
import { wikiThemeConfig } from "../sites/spheres/src/config/wiki.theme.config.ts";
import {
  buildEvaluationContext,
  evaluateCandidate,
  parseThemePalettes,
  sweepAccentPareto,
} from "./lib/color-pareto-cli.mjs";
import { renderThemePreviewHtml } from "./lib/theme-preview-html.mjs";

const SYSTEM_ACCENT_KEYS = wikiThemeConfig.systemAccents.map((a) => a.cssKey);
const AUDIT_ACCENTS = buildAuditAccents(SYSTEM_ACCENT_KEYS);
const SITE_ACCENT_CONFIG = {
  systemAccents: wikiThemeConfig.systemAccents,
  ctaToken: wikiThemeConfig.ctaToken,
};
const BUILT_IN_THEME_RECIPES = wikiThemeConfig.themeRecipes ?? [];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const STYLES_INDEX_PATH = path.resolve(
  REPO_ROOT,
  "sites/spheres/src/styles/index.css",
);

const HELP_TEXT = `Spheres Wiki Palette Tool

Usage:
  bun scripts/palette-tool.mjs <command> [options]

Commands:
  audit       Audit live accent tokens in packages/core/src/styles/tokens.css
              [--theme <theme-id|all>] [--json]

  eval        Evaluate one or more candidate hexes against live theme tokens
              --theme <theme> --token <token> [--complement <token>] [--json] <hex1> [hex2 ...]

  sweep       Run an OKLCH Pareto frontier sweep for an accent token
              --theme <theme> --token <token>
              [--hue min..max] [--chroma min..max] [--lightness min..max]
              [--complement <token>] [--step-l n] [--step-c n] [--step-h n]
              [--extra hex1,hex2] [--top n] [--json] [--out path]

  synthesize  Mathematically synthesize a full 12-token theme palette
              --id <slug> --name <label> --polarity <light|dark>
              --surface-hue <deg> [--surface-chroma <n>] [--bg-l <n>]
              --brand-hue <deg> [--min-contrast <n>] [--css] [--json] [--html <path>]

  presets     Synthesize and display the built-in starter theme recipes
              [--ids <a,b,...>] [--css] [--json] [--html <path>]

Examples:
  bun run palette audit --theme dark-night
  bun run palette eval --theme dark-night --token power --complement might #6dcbf2 #7fb0f0
  bun run palette sweep --theme dark-night --token power --complement might --hue 200..260 --chroma 0.08..0.153 --lightness 0.5..0.84 --step-l 0.02 --step-c 0.01 --step-h 5 --extra #6dcbf2,#62c9e8
  bun run palette presets --html /tmp/spheres-theme-presets.html
`;

const PACKAGE_STYLE_PREFIXES = [
  ["@spheres-wiki/core/", "packages/core/src"],
  ["@spheres-wiki/pf1e/", "packages/pf1e/src"],
  ["@spheres-wiki/spheres/", "packages/spheres/src"],
];

function resolveStyleImport(spec, indexDir) {
  for (const [prefix, baseDir] of PACKAGE_STYLE_PREFIXES) {
    if (spec.startsWith(prefix)) {
      return path.resolve(REPO_ROOT, baseDir, spec.slice(prefix.length));
    }
  }
  return path.resolve(indexDir, spec);
}

function loadGlobalCss() {
  const themeBlocks = THEMES.map((theme) => {
    const body = Object.entries(theme.tokens)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join("\n");
    const rootBlock = theme.isDefault ? `:root {\n${body}\n}\n` : "";
    return `${rootBlock}:root[data-theme="${theme.id}"] {\n  color-scheme: ${theme.polarity};\n${body}\n}`;
  });
  const indexDir = path.dirname(STYLES_INDEX_PATH);
  const indexSrc = readFileSync(STYLES_INDEX_PATH, "utf8");
  const chunks = [...themeBlocks];
  for (const match of indexSrc.matchAll(/@import\s+["']([^"']+)["']\s*;/g)) {
    chunks.push(readFileSync(resolveStyleImport(match[1], indexDir), "utf8"));
  }
  return chunks.join("\n");
}

function fmt(value, digits = 2) {
  return value === null || value === undefined ? "—" : value.toFixed(digits);
}

function renderTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i]).length)),
  );
  const padRow = (cols) =>
    cols.map((col, i) => String(col).padEnd(widths[i])).join("  ");
  const rule = widths.map((w) => "-".repeat(w)).join("  ");
  return [padRow(headers), rule, ...rows.map(padRow)].join("\n");
}

function parseRange(raw, fallbackMin, fallbackMax, label) {
  if (!raw) return [fallbackMin, fallbackMax];
  const parts = raw.split("..").map(Number);
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`Invalid range for ${label}: ${raw} (expected min..max)`);
  }
  return parts;
}

function parseNum(raw, fallback, label) {
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid number for ${label}: ${raw}`);
  }
  return parsed;
}

function parseCsvList(raw) {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function requireOption(values, name) {
  const val = values[name];
  if (!val) {
    throw new Error(`Missing required option --${name}`);
  }
  return val;
}

function printOutput(data, asJson, formatText) {
  console.log(asJson ? JSON.stringify(data, null, 2) : formatText());
}

function auditSingleTheme(cssText, themeName, parsed) {
  const tokens = parsed.themes[themeName];
  if (!tokens) {
    throw new Error(`Unknown theme: ${themeName}`);
  }
  const rows = AUDIT_ACCENTS.map((accent) => {
    const context = buildEvaluationContext(cssText, {
      theme: themeName,
      token: accent,
      systemAccents: SYSTEM_ACCENT_KEYS,
      prioritySibling: "champ",
    });
    const metrics = evaluateCandidate(tokens[`--clr-${accent}`], context);
    return { token: accent, ...metrics };
  });
  return {
    theme: themeName,
    rows,
    summary: auditThemePalette(
      tokens,
      Boolean(parsed.isDark[themeName]),
      parsed.tierMixes,
      4.5,
      SITE_ACCENT_CONFIG,
    ),
  };
}

function formatAuditSection(report) {
  const headers = [
    "Token",
    "Hex",
    "L",
    "C",
    "H",
    "wBg",
    "wSurf",
    "wPill",
    "Gate",
    "APCA(s)",
    "dE(brand)",
    "dE(sib)",
    "CVD min",
  ];
  const tableRows = report.rows.map((r) => [
    r.token,
    r.hex,
    fmt(r.L, 3),
    fmt(r.C, 3),
    fmt(r.H, 1),
    fmt(r.wcagBg, 2),
    fmt(r.wcagSurface, 2),
    fmt(r.worstPill, 2),
    r.passesWcag ? "PASS" : "FAIL",
    fmt(r.apcaSurface, 1),
    fmt(r.deBrand, 1),
    fmt(r.minSiblingDe, 1),
    fmt(r.worstCvdDe, 1),
  ]);
  const weak = report.summary.pairwiseDe.weakestPair;
  const cvd = report.summary.cvd.worstOverall;
  const spread = report.summary.systemSpread;
  return [
    `\n=== Theme: ${report.theme} ===`,
    renderTable(headers, tableRows),
    `Summary: WCAG ${report.summary.wcagSummary.passed}/${report.summary.wcagSummary.total} | ` +
      `Weakest dE00: ${fmt(weak.deltaE, 1)} (${weak.pair.join("/")}) | ` +
      `Worst CVD: ${fmt(cvd.deltaE, 1)} (${cvd.type} ${cvd.pair.join("/")}) | ` +
      `System spread: dL=${fmt(spread.lSpread, 3)} dC=${fmt(spread.cSpread, 3)}`,
  ].join("\n");
}

function runAudit(args) {
  const { values } = parseArgs({
    args,
    options: {
      theme: { type: "string", default: "all" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(HELP_TEXT);
    return;
  }
  const cssText = loadGlobalCss();
  const parsed = parseThemePalettes(cssText);
  const themeNames =
    values.theme === "all" ? Object.keys(parsed.themes) : [values.theme];
  const reports = themeNames.map((name) =>
    auditSingleTheme(cssText, name, parsed),
  );
  printOutput(reports, values.json, () =>
    reports.map(formatAuditSection).join("\n"),
  );
}

function formatEvalOutput(context, results) {
  const mainHeaders = [
    "Hex",
    "Gate",
    "L",
    "C",
    "H",
    "wBg",
    "wSurf",
    "pBasic",
    "pBase",
    "pAdv",
    "APCA(b)",
    "APCA(s)",
  ];
  const mainRows = results.map((m) => [
    m.hex,
    m.passesWcag ? "PASS" : "FAIL",
    fmt(m.L, 3),
    fmt(m.C, 3),
    fmt(m.H, 1),
    fmt(m.wcagBg, 2),
    fmt(m.wcagSurface, 2),
    fmt(m.pillBasic, 2),
    fmt(m.pillBase, 2),
    fmt(m.pillAdv, 2),
    fmt(m.apcaBg, 1),
    fmt(m.apcaSurface, 1),
  ]);

  const sepHeaders = [
    "Hex",
    "dE(brand)",
    "dE(surf)",
    "dE(sib)",
    "advSib",
    "tier(b/B)",
    "tier(B/A)",
    "CVD(p)",
    "CVD(d)",
    "CVD(t)",
    "CVD min",
    "Parity",
    "Ident",
    "Harm",
  ];
  const sepRows = results.map((m) => [
    m.hex,
    fmt(m.deBrand, 1),
    fmt(m.deSurface, 1),
    fmt(m.minSiblingDe, 1),
    fmt(m.advSibling, 1),
    fmt(m.tierSpacing.baseBasic, 1),
    fmt(m.tierSpacing.basicAdv, 1),
    fmt(m.cvd.protanopia.worst, 1),
    fmt(m.cvd.deuteranopia.worst, 1),
    fmt(m.cvd.tritanopia.worst, 1),
    fmt(m.worstCvdDe, 1),
    fmt(m.parity, 2),
    fmt(m.ident, 1),
    fmt(m.harm, 1),
  ]);

  const compLabel = context.complementToken
    ? `${context.complementToken} (target ${fmt(context.complementHue, 1)}°)`
    : "none";
  return [
    `Eval: theme=${context.theme} token=--clr-${context.token} (anchor ${context.anchorHex} @ ${fmt(context.anchorHue, 1)}°) complement=${compLabel}`,
    `Sibling OKLCH mean: L=${fmt(context.sibL, 3)}, C=${fmt(context.sibC, 3)} | Siblings: ${context.siblings.join(", ")}\n`,
    "Angle 1–3: OKLCH, WCAG 2.1, APCA 0.0.98G-4g",
    renderTable(mainHeaders, mainRows),
    "\nAngle 4–6: CIEDE2000, Machado CVD, Parity & Hue Geometry",
    renderTable(sepHeaders, sepRows),
  ].join("\n");
}

function executeEval(values, positionals) {
  const theme = requireOption(values, "theme");
  const token = requireOption(values, "token");
  if (positionals.length === 0) {
    throw new Error("Provide at least one hex color to evaluate.");
  }
  const context = buildEvaluationContext(loadGlobalCss(), {
    theme,
    token,
    complementToken: values.complement ?? null,
    systemAccents: SYSTEM_ACCENT_KEYS,
    prioritySibling: "champ",
  });
  const results = positionals.map((hex) => evaluateCandidate(hex, context));
  printOutput({ context: { theme, token }, results }, values.json, () =>
    formatEvalOutput(context, results),
  );
}

function runEval(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      theme: { type: "string" },
      token: { type: "string" },
      complement: { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(HELP_TEXT);
    return;
  }
  executeEval(values, positionals);
}

function formatRankedPicks(title, entries, top) {
  const headers = [
    "#",
    "Hex",
    "minNorm",
    "idealDist",
    "L",
    "C",
    "H",
    "wSurf",
    "APCA",
    "dE(br)",
    "champSep",
    "CVD",
    "Parity",
    "Ident",
    "Harm",
  ];
  const rows = entries.slice(0, top).map((entry, idx) => {
    const m = entry.item;
    return [
      idx + 1,
      m.hex,
      fmt(entry.minNorm, 3),
      fmt(entry.idealDist, 3),
      fmt(m.L, 3),
      fmt(m.C, 3),
      fmt(m.H, 1),
      fmt(m.wcagSurface, 2),
      fmt(m.apcaSurface, 1),
      fmt(m.deBrand, 1),
      fmt(m.siblingSep, 1),
      fmt(m.worstCvdDe, 1),
      fmt(m.parity, 2),
      fmt(m.ident, 1),
      fmt(m.harm, 1),
    ];
  });
  return `\n${title}\n${renderTable(headers, rows)}`;
}

function formatExtrasSection(extras) {
  const extraRows = extras.map((ex) => [
    ex.hex,
    ex.passesWcag ? "PASS" : "FAIL",
    ex.inFrontier ? "YES" : "NO",
    ex.dominatorCount,
    ex.dominators.join(", ") || "—",
  ]);
  return `\nExtra Candidates\n${renderTable(["Hex", "WCAG", "On Frontier", "Dominators", "Sample Dominators"], extraRows)}`;
}

function formatSweepSummary(result, top) {
  const c = result.counts;
  const ctx = result.context;
  const extremeRows = Object.entries(result.extremes).map(([name, info]) => [
    name,
    info.item.hex,
    fmt(info.value, 2),
    fmt(info.item.L, 3),
    fmt(info.item.C, 3),
    fmt(info.item.H, 1),
  ]);
  const sections = [
    `Sweep: theme=${ctx.theme} token=--clr-${ctx.token} (anchor ${ctx.anchorHex}) objectives=[${result.objectives.join(", ")}]`,
    `Counts: grid=${c.gridPoints} inGamut=${c.inGamut} unique=${c.uniqueHex} passWcag=${c.passContrast} feasible=${c.feasible} evaluated=${c.evaluated} frontier=${c.frontierSize}`,
    formatRankedPicks(`Top ${top} Max-Min Knee Picks`, result.knees, top),
    formatRankedPicks(
      `Top ${top} Ideal-Distance Picks`,
      result.idealPicks,
      top,
    ),
    `\nObjective Extremes\n${renderTable(["Objective", "Hex", "Value", "L", "C", "H"], extremeRows)}`,
  ];
  if (result.extras.length > 0) {
    sections.push(formatExtrasSection(result.extras));
  }
  return sections.join("\n");
}

function buildSweepOptions(values) {
  const [hueMin, hueMax] = parseRange(values.hue, 0, 360, "--hue");
  const [chromaMin, chromaMax] = parseRange(values.chroma, 0, 0.32, "--chroma");
  const [lightnessMin, lightnessMax] = parseRange(
    values.lightness,
    0.4,
    0.9,
    "--lightness",
  );
  return {
    theme: requireOption(values, "theme"),
    token: requireOption(values, "token"),
    complementToken: values.complement ?? null,
    systemAccents: SYSTEM_ACCENT_KEYS,
    prioritySibling: "champ",
    hueMin,
    hueMax,
    chromaMin,
    chromaMax,
    lightnessMin,
    lightnessMax,
    lStep: parseNum(values["step-l"], 0.005, "--step-l"),
    cStep: parseNum(values["step-c"], 0.005, "--step-c"),
    hStep: parseNum(values["step-h"], 1, "--step-h"),
    extraHexes: parseCsvList(values.extra),
  };
}

function executeSweep(values) {
  const top = parseNum(values.top, 8, "--top");
  const result = sweepAccentPareto(loadGlobalCss(), buildSweepOptions(values));
  if (values.out) {
    writeFileSync(values.out, JSON.stringify(result, null, 2));
  }
  printOutput(result, values.json, () => formatSweepSummary(result, top));
}

function runSweep(args) {
  const { values } = parseArgs({
    args,
    options: {
      theme: { type: "string" },
      token: { type: "string" },
      complement: { type: "string" },
      hue: { type: "string" },
      chroma: { type: "string" },
      lightness: { type: "string" },
      "step-l": { type: "string" },
      "step-c": { type: "string" },
      "step-h": { type: "string" },
      extra: { type: "string" },
      top: { type: "string" },
      out: { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(HELP_TEXT);
    return;
  }
  executeSweep(values);
}

function formatSynthesizedSummary(themes) {
  const headers = [
    "ID",
    "Name",
    "Pol",
    "bg",
    "surface",
    "brand",
    "power",
    "might",
    "guile",
    "champ",
    "rules",
    "WCAG",
    "minW",
    "minAPCA",
    "minDE",
    "minCVD",
    "dL/dC",
  ];
  const rows = themes.map((th) => {
    const t = th.tokens;
    const a = th.audit;
    return [
      th.id,
      th.name,
      th.polarity,
      t["--clr-bg"],
      t["--clr-surface"],
      t["--clr-brand"],
      t["--clr-power"],
      t["--clr-might"],
      t["--clr-guile"],
      t["--clr-champ"],
      t["--clr-tag-rules"],
      `${a.wcagSummary.passed}/${a.wcagSummary.total}`,
      fmt(a.wcagSummary.accentMinWcag, 2),
      fmt(a.wcagSummary.accentMinApca, 1),
      fmt(a.pairwiseDe.weakestPair.deltaE, 1),
      fmt(a.cvd.worstOverall.deltaE, 1),
      `${fmt(a.systemSpread.lSpread, 3)}/${fmt(a.systemSpread.cSpread, 3)}`,
    ];
  });
  return renderTable(headers, rows);
}

function emitThemesOutput(themes, { css, json, html }) {
  if (html) {
    writeFileSync(html, renderThemePreviewHtml(themes, SITE_ACCENT_CONFIG));
  }
  if (json) {
    console.log(JSON.stringify(themes, null, 2));
    return;
  }
  console.log(
    css
      ? themes.map((th) => formatThemeCss(th, SITE_ACCENT_CONFIG)).join("\n\n")
      : formatSynthesizedSummary(themes),
  );
}

function parseSynthesizeSpec(values) {
  const polarity = requireOption(values, "polarity");
  if (polarity !== "light" && polarity !== "dark") {
    throw new Error(`--polarity must be "light" or "dark", got "${polarity}"`);
  }
  return {
    id: requireOption(values, "id"),
    name: requireOption(values, "name"),
    polarity,
    surfaceHue: parseNum(
      requireOption(values, "surface-hue"),
      250,
      "--surface-hue",
    ),
    surfaceChroma: parseNum(
      values["surface-chroma"],
      0.015,
      "--surface-chroma",
    ),
    bgLightness: parseNum(values["bg-l"], undefined, "--bg-l"),
    brandHue: parseNum(requireOption(values, "brand-hue"), 22, "--brand-hue"),
    minContrast: parseNum(values["min-contrast"], 4.5, "--min-contrast"),
  };
}

function runSynthesize(args) {
  const { values } = parseArgs({
    args,
    options: {
      id: { type: "string" },
      name: { type: "string" },
      polarity: { type: "string" },
      "surface-hue": { type: "string" },
      "surface-chroma": { type: "string" },
      "bg-l": { type: "string" },
      "brand-hue": { type: "string" },
      "min-contrast": { type: "string" },
      css: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      html: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(HELP_TEXT);
    return;
  }
  const { tierMixes } = parseThemePalettes(loadGlobalCss());
  emitThemesOutput(
    [
      synthesizeTheme(
        parseSynthesizeSpec(values),
        tierMixes,
        SITE_ACCENT_CONFIG,
      ),
    ],
    values,
  );
}

function selectPresetRecipes(rawIds) {
  const requested = parseCsvList(rawIds);
  if (requested.length === 0) return BUILT_IN_THEME_RECIPES;
  const matched = BUILT_IN_THEME_RECIPES.filter((r) =>
    requested.includes(r.id),
  );
  if (matched.length === 0) {
    throw new Error(`No matching preset recipes for --ids=${rawIds}`);
  }
  return matched;
}

function runPresets(args) {
  const { values } = parseArgs({
    args,
    options: {
      ids: { type: "string" },
      css: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      html: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(HELP_TEXT);
    return;
  }
  const recipes = selectPresetRecipes(values.ids);
  const { tierMixes } = parseThemePalettes(loadGlobalCss());
  const themes = recipes.map((recipe) =>
    synthesizeTheme(recipe, tierMixes, SITE_ACCENT_CONFIG),
  );
  emitThemesOutput(themes, values);
}

const COMMANDS = {
  audit: runAudit,
  eval: runEval,
  sweep: runSweep,
  synthesize: runSynthesize,
  presets: runPresets,
};

const HELP_FLAGS = new Set([undefined, "--help", "-h"]);

function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (HELP_FLAGS.has(command)) {
    console.log(HELP_TEXT);
    return;
  }
  const handler = COMMANDS[command];
  if (!handler) {
    throw new Error(`Unknown command: ${command}`);
  }
  handler(rest);
}

try {
  main();
} catch (error) {
  console.error(
    `Error: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
