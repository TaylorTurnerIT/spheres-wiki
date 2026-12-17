#!/usr/bin/env node
/** Enforce measured HTML budgets for the route classes with the largest payloads. */
import { runPerformanceCheck } from "./lib/performance-checker.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const config = await loadVerifyConfig();
const performance = await resolveConfigSection(config.performance, config);

if (!performance) {
  throw new Error(
    "Missing `performance` configuration in wiki.verify.config.mjs.",
  );
}

const { checkedHtml, checkedJson, failures } = runPerformanceCheck({
  distDir: config.distDir,
  ...performance,
});

if (failures.length > 0) {
  throw new Error(`Performance budgets exceeded:\n${failures.join("\n")}`);
}

console.log(
  `Performance budgets passed across ${checkedHtml} HTML routes and ${checkedJson} JSON payloads.`,
);
