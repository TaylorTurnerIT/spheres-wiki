#!/usr/bin/env bun
/**
 * Unified portable verification CLI (`spheres-verify`) driven by `wiki.verify.config.mjs` (Gate C5).
 *
 * Profiles:
 *   --static       Theme data + design docs + idiom/CSS/lint/Fallow/Astro static checks
 *   --content      Content entry & cross-entry integrity checks
 *   --dist         Compiled theme CSS + routes + links + TOC + performance budgets
 *   --browser      View Transition smoke + UX fuzzer against served dist/
 *   --equivalence  Headless Chrome computed-style + pixel diff proof (--baseline <dir> --candidate <dir>)
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  readCompiledDistCss,
  verifyCompiledThemeCss,
} from "./lib/compiled-theme-check.mjs";
import {
  verifyDesignDocsParity,
  verifyThemeData,
} from "./lib/theme-data-check.mjs";
import { verifyTocCoverage } from "./lib/toc-coverage-check.mjs";
import {
  DEFAULT_VERIFY_CONFIG_PATH,
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const INLINE_DIST_EQUIVALENTS = new Map([
  ["check-compiled-themes.mjs", "themeConfig"],
  ["check-toc.mjs", "toc"],
]);

const SHELL_OPERATORS = new Set([";", "|", "&", "`"]);

function handleUnquotedChar(state, ch, source) {
  if (ch === "'" || ch === '"') {
    state.quote = ch;
    return;
  }
  if (/\s/.test(ch)) {
    if (state.current) state.tokens.push(state.current);
    state.current = "";
    return;
  }
  if (SHELL_OPERATORS.has(ch)) {
    throw new Error(`Unsupported shell operator "${ch}" in command: ${source}`);
  }
  state.current += ch;
}

function tokenizeCommandString(source) {
  const state = { tokens: [], current: "", quote: null };
  for (const ch of source) {
    if (!state.quote) {
      handleUnquotedChar(state, ch, source);
      continue;
    }
    if (ch === state.quote) state.quote = null;
    else state.current += ch;
  }
  if (state.quote) {
    throw new Error(`Unterminated quote in command: ${source}`);
  }
  if (state.current) state.tokens.push(state.current);
  return state.tokens;
}

/**
 * Split a simple command string into `[executable, args]` without invoking a shell.
 * Rejects unquoted shell control operators so callers cannot smuggle pipelines or substitutions.
 */
export function splitCommandArgs(command) {
  if (Array.isArray(command)) {
    if (command.length === 0 || !command[0]) {
      throw new Error("Empty command array.");
    }
    return [String(command[0]), command.slice(1).map(String)];
  }
  const source = String(command ?? "").trim();
  if (!source) {
    throw new Error("Empty command string.");
  }
  const tokens = tokenizeCommandString(source);
  return [tokens[0], tokens.slice(1)];
}

/**
 * Execute a command directly (`shell: false`) with an argv array.
 */
export function runCommand(executable, args, cwd, spawn = spawnSync) {
  const display = [executable, ...args].join(" ");
  console.log(`\n$ ${display}`);
  const result = spawn(executable, args, {
    cwd,
    shell: false,
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    throw new Error(`Command failed (${result.error.message}): ${display}`);
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${display}`);
  }
}

function runConfiguredCommand(command, cwd) {
  const [executable, args] = splitCommandArgs(command);
  runCommand(executable, args, cwd);
}

/**
 * Build the safe argv array for CSS equivalence verification (`shell: false`).
 */
export function buildEquivalenceCommand(baseline, candidate) {
  return [
    "node",
    [
      "scripts/verify-css-equivalence.mjs",
      "--baseline",
      baseline,
      "--candidate",
      candidate,
    ],
  ];
}

/**
 * Filter out `distCommands` already verified in-process so post-build checks
 * do not run twice while still honoring `--config`.
 */
export function selectDistCommands(config, completedSections) {
  return (config.distCommands ?? []).filter((command) => {
    const [, args] = splitCommandArgs(command);
    for (const [scriptName, sectionKey] of INLINE_DIST_EQUIVALENTS) {
      if (
        completedSections.has(sectionKey) &&
        args.some((arg) => path.basename(arg) === scriptName)
      ) {
        return false;
      }
    }
    return true;
  });
}

function runStaticProfile(config) {
  if (config.themeConfig) {
    const themeRes = verifyThemeData(config.themeConfig);
    if (!themeRes.passed) {
      throw new Error(
        `verifyThemeData failed:\n${themeRes.errors.map((e) => `  - ${e}`).join("\n")}`,
      );
    }
    console.log(
      `verifyThemeData passed (${themeRes.verifiedThemes}/${config.themeConfig.themes.length} themes).`,
    );
    if (config.designMdPath) {
      const docRes = verifyDesignDocsParity(
        config.themeConfig.themes,
        config.designMdPath,
      );
      if (!docRes.passed) {
        throw new Error(
          `verifyDesignDocsParity failed:\n${docRes.errors.map((e) => `  - ${e}`).join("\n")}`,
        );
      }
      console.log(
        `verifyDesignDocsParity passed (${docRes.documentedCount}/${config.themeConfig.themes.length} themes documented).`,
      );
    }
  }
  for (const cmd of config.staticCommands ?? []) {
    runConfiguredCommand(cmd, config.rootDir);
  }
}

function runContentProfile(config) {
  for (const cmd of config.contentCommands ?? []) {
    runConfiguredCommand(cmd, config.rootDir);
  }
}

async function runDistProfile(config) {
  const completedSections = new Set();
  if (config.themeConfig && config.distDir) {
    const themeConfig = await resolveConfigSection(config.themeConfig, config);
    const distCss = readCompiledDistCss(config.distDir);
    const compiled = verifyCompiledThemeCss(themeConfig, distCss);
    if (!compiled.passed) {
      throw new Error(
        `verifyCompiledThemeCss failed:\n${compiled.errors.map((e) => `  - ${e}`).join("\n")}`,
      );
    }
    console.log(
      `verifyCompiledThemeCss passed (${compiled.verifiedThemes}/${themeConfig.themes.length} themes).`,
    );
    completedSections.add("themeConfig");
  }
  if (config.toc && config.distDir) {
    const tocConfig = await resolveConfigSection(config.toc, config);
    const toc = verifyTocCoverage(config.distDir, tocConfig);
    if (!toc.passed) {
      throw new Error(
        `verifyTocCoverage failed:\n${toc.errors.map((e) => `  - ${e}`).join("\n")}`,
      );
    }
    console.log(
      `verifyTocCoverage passed (${toc.pagesChecked} hub pages checked).`,
    );
    completedSections.add("toc");
  }
  for (const cmd of selectDistCommands(config, completedSections)) {
    runConfiguredCommand(cmd, config.rootDir);
  }
}

function runBrowserProfile(config) {
  for (const cmd of config.browserCommands ?? []) {
    runConfiguredCommand(cmd, config.rootDir);
  }
}

function runEquivalenceProfile(config, baseline, candidate) {
  if (!baseline || !candidate) {
    throw new Error(
      "--equivalence requires --baseline <dir> and --candidate <dir>",
    );
  }
  const [executable, args] = buildEquivalenceCommand(baseline, candidate);
  runCommand(executable, args, config.rootDir);
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      config: { type: "string", default: DEFAULT_VERIFY_CONFIG_PATH },
      static: { type: "boolean", default: false },
      content: { type: "boolean", default: false },
      dist: { type: "boolean", default: false },
      browser: { type: "boolean", default: false },
      equivalence: { type: "boolean", default: false },
      baseline: { type: "string" },
      candidate: { type: "string" },
    },
    strict: true,
  });

  const configPath = path.resolve(process.cwd(), values.config);
  const config = await loadVerifyConfig({ configPath });

  const anySelected =
    values.static ||
    values.content ||
    values.dist ||
    values.browser ||
    values.equivalence;

  if (!anySelected) {
    console.error(
      "Usage: bun scripts/spheres-verify.mjs [--config wiki.verify.config.mjs] [--static] [--content] [--dist] [--browser] [--equivalence --baseline <dir> --candidate <dir>]",
    );
    process.exit(1);
  }

  if (values.static) runStaticProfile(config);
  if (values.content) runContentProfile(config);
  if (values.dist) await runDistProfile(config);
  if (values.browser) runBrowserProfile(config);
  if (values.equivalence) {
    runEquivalenceProfile(config, values.baseline, values.candidate);
  }
  console.log("\nspheres-verify completed successfully.");
}

const __filename = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
