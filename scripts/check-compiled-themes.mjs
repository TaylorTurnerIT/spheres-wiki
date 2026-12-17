#!/usr/bin/env bun
// Post-build guard: verifies compiled Vanilla Extract themes and system tokens
// in dist/_astro/*.css match src/config/wiki.theme.config.ts 1:1 (Gate C4).

import path from "node:path";
import { fileURLToPath } from "node:url";
import { wikiThemeConfig } from "../src/config/wiki.theme.config.ts";
import {
  readCompiledDistCss,
  verifyCompiledThemeCss,
} from "./lib/compiled-theme-check.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");

const distCss = readCompiledDistCss(distDir);
const result = verifyCompiledThemeCss(wikiThemeConfig, distCss);

if (!result.passed) {
  console.error("Compiled theme CSS verification failed:\n");
  for (const err of result.errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `Compiled theme CSS verified: ${result.verifiedThemes}/${wikiThemeConfig.themes.length} themes and ${wikiThemeConfig.systemAccents.length} system accents match 1:1 in dist/_astro/*.css.`,
);
