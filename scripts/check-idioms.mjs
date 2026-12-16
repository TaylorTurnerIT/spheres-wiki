#!/usr/bin/env node
// Build guard: shared-idiom greps (V72), modularization layer boundaries,
// partner-wiki brand isolation, and LightningCSS AST CSS conformance (Gate C3).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCssConformanceChecks } from "./lib/css-conformance.mjs";
import { runCoreIdiomChecks } from "./lib/idiom-checks.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const idiomResult = runCoreIdiomChecks(rootDir);
const cssResult = runCssConformanceChecks(rootDir);

const failures = [
  ...idiomResult.failures,
  ...(cssResult.violations.length > 0
    ? ["Gate C3 CSS conformance ratchet exceeded:", ...cssResult.violations]
    : []),
];

if (failures.length > 0) {
  console.error("Idiom & CSS conformance guard failed:\n");
  for (const line of failures) console.error(`  ${line}`);
  process.exit(1);
}

if (cssResult.reductions.length > 0) {
  console.log(
    "CSS conformance budget can be tightened (lower scripts/css-conformance-budget.json):",
  );
  for (const line of cssResult.reductions) console.log(`  ${line}`);
}

console.log(
  `Idiom & CSS conformance guard passed — shared idioms intact (${cssResult.findings.length} ratcheted legacy CSS findings).`,
);
