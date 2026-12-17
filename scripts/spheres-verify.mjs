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

function runShellCommand(command, cwd) {
  console.log(`\n$ ${command}`);
  const result = spawnSync(command, {
    cwd,
    shell: true,
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command}`);
  }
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
    runShellCommand(cmd, config.rootDir);
  }
}

function runContentProfile(config) {
  for (const cmd of config.contentCommands ?? []) {
    runShellCommand(cmd, config.rootDir);
  }
}

async function runDistProfile(config) {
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
  }
  for (const cmd of config.distCommands ?? []) {
    runShellCommand(cmd, config.rootDir);
  }
}

function runBrowserProfile(config) {
  for (const cmd of config.browserCommands ?? []) {
    runShellCommand(cmd, config.rootDir);
  }
}

function runEquivalenceProfile(config, baseline, candidate) {
  if (!baseline || !candidate) {
    throw new Error(
      "--equivalence requires --baseline <dir> and --candidate <dir>",
    );
  }
  runShellCommand(
    `node scripts/verify-css-equivalence.mjs --baseline "${baseline}" --candidate "${candidate}"`,
    config.rootDir,
  );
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

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
