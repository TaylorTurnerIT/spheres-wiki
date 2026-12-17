#!/usr/bin/env bun
// Post-build guard: verifies compiled Vanilla Extract themes and system tokens
// in dist/_astro/*.css match the configured WikiThemeConfig 1:1 (Gate C4).

import {
  readCompiledDistCss,
  verifyCompiledThemeCss,
} from "./lib/compiled-theme-check.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const config = await loadVerifyConfig();
const themeConfig = await resolveConfigSection(config.themeConfig, config);

if (!themeConfig) {
  throw new Error(
    "Missing `themeConfig` configuration in wiki.verify.config.mjs.",
  );
}

const distCss = readCompiledDistCss(config.distDir);
const result = verifyCompiledThemeCss(themeConfig, distCss);

if (!result.passed) {
  console.error("Compiled theme CSS verification failed:\n");
  for (const err of result.errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `Compiled theme CSS verified: ${result.verifiedThemes}/${themeConfig.themes.length} themes and ${themeConfig.systemAccents.length} system accents match 1:1 in dist/_astro/*.css.`,
);
