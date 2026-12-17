#!/usr/bin/env node
// Post-build audit: detect headings with valid id attr in page body that have
// no corresponding data-toc-item entry in the sidebar TOC (V57).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEMS } from "../src/config/site.ts";
import { verifyTocCoverage } from "./lib/toc-coverage-check.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");
const SPHERE_TYPES = new Set(Object.keys(SYSTEMS));

const result = verifyTocCoverage(distDir, {
  hubRouteMatcher: (relPath) => {
    const parts = relPath.split("/");
    return (
      parts.length === 3 &&
      SPHERE_TYPES.has(parts[0]) &&
      parts[2] === "index.html"
    );
  },
});

if (!result.passed) {
  for (const err of result.errors) console.error(err);
  process.exit(1);
}

console.log(
  `TOC audit passed across ${result.pagesChecked} sphere pages — no orphaned items.`,
);
