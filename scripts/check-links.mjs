#!/usr/bin/env node
// Post-build route and anchor audit. Every internal anchor must use the
// configured base path and resolve to generated output.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runLinkCheck } from "./lib/link-checker.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");
const basePath = process.env.WIKI_BASE_PATH ?? "/";
const origin = process.env.WIKI_ORIGIN ?? "https://spheres.wiki";

let result;
try {
  result = runLinkCheck({ distDir, basePath, origin });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

if (result.errors.length > 0) {
  console.error(
    `Route/link/HTML audit failed: ${result.errors.length} issue(s).`,
  );
  for (const error of result.errors.slice(0, 200)) console.error(`- ${error}`);
  if (result.errors.length > 200) {
    console.error(`- ... ${result.errors.length - 200} more`);
  }
  process.exit(1);
}

console.log(
  `Route/link audit passed across ${result.htmlFileCount} HTML files.`,
);
