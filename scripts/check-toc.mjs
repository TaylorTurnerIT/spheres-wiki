#!/usr/bin/env node
// Post-build audit: detect headings with valid id attr in page body that have
// no corresponding data-toc-item entry in the sidebar TOC (V57).
import { verifyTocCoverage } from "./lib/toc-coverage-check.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const config = await loadVerifyConfig();
const toc = await resolveConfigSection(config.toc, config);

if (!toc) {
  throw new Error("Missing `toc` configuration in wiki.verify.config.mjs.");
}

const result = verifyTocCoverage(config.distDir, toc);

if (!result.passed) {
  for (const err of result.errors) console.error(err);
  process.exit(1);
}

console.log(
  `TOC audit passed across ${result.pagesChecked} sphere pages — no orphaned items.`,
);
