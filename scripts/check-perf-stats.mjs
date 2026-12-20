#!/usr/bin/env node
// Static payload distribution & budget gate CLI for built dist/ output.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  auditStaticDist,
  evaluateStaticBudgets,
  formatStaticMarkdown,
} from "./lib/perf-static-audit.mjs";

const CLI_OPTIONS = {
  dist: { type: "string", default: "dist" },
  budgets: { type: "string" },
  json: { type: "string" },
  markdown: { type: "string" },
  compare: { type: "string" },
  "no-fail": { type: "boolean", default: false },
};

function readJsonFile(filePath, label) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`${label} file not found: ${resolved}`);
  }
  return JSON.parse(fs.readFileSync(resolved, "utf8"));
}

function loadBudgets(budgetsFlag) {
  const target = budgetsFlag ?? "perf-budgets.json";
  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) {
    if (budgetsFlag !== undefined) {
      throw new Error(`Budgets file not found: ${resolved}`);
    }
    return null;
  }
  return JSON.parse(fs.readFileSync(resolved, "utf8"));
}

function writeTextFile(filePath, content) {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, "utf8");
}

function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: CLI_OPTIONS,
    strict: true,
  });

  const report = auditStaticDist(values.dist);
  const budgets = loadBudgets(values.budgets);
  const evaluation = evaluateStaticBudgets(report, budgets);
  const baseline = values.compare
    ? readJsonFile(values.compare, "Baseline report")
    : null;
  const markdown = formatStaticMarkdown(report, evaluation, baseline);

  if (values.json) {
    writeTextFile(
      values.json,
      `${JSON.stringify({ report, evaluation }, null, 2)}\n`,
    );
  }
  if (values.markdown) {
    writeTextFile(values.markdown, `${markdown}\n`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`, "utf8");
  }

  console.log(markdown);

  if (!evaluation.passed && !values["no-fail"]) {
    process.exitCode = 1;
  }
}

main();
