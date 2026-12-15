#!/usr/bin/env node
/** Enforce measured HTML budgets for the route classes with the largest payloads. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEMS } from "../src/config/site.ts";
import { measureSphereImages } from "./lib/image-payload.mjs";
import { runPerformanceCheck } from "./lib/performance-checker.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(scriptDir, "../dist");
const PLAYER_SYSTEMS = new Set(Object.keys(SYSTEMS));

const budgets = [
  {
    label: "search",
    max: 400_000,
    matches: (file) => file === "search/index.html",
  },
  {
    label: "feat catalog",
    max: 800_000,
    matches: (file) => file === "feats/index.html",
  },
  {
    label: "magic item catalog",
    max: 800_000,
    matches: (file) => file === "magic-items/index.html",
  },
  {
    label: "tag catalog",
    max: 800_000,
    matches: (file) => file.startsWith("tags/"),
  },
  {
    label: "archetype catalog",
    max: 650_000,
    matches: (file) => file === "archetypes/index.html",
  },
  {
    label: "pages catalog",
    max: 600_000,
    matches: (file) => file === "pages/index.html",
  },
  {
    label: "prestige classes",
    max: 200_000,
    matches: (file) => file === "prestige-classes/index.html",
  },
  {
    label: "casting builder",
    max: 1_500_000,
    matches: (file) => file === "power/casting-traditions/index.html",
  },
  {
    label: "article",
    max: 400_000,
    matches: (file) =>
      file.startsWith("articles/") ||
      (file.split("/").length > 2 &&
        PLAYER_SYSTEMS.has(file.split("/")[0]) &&
        file.split("/")[1] === "articles"),
  },
  {
    label: "class",
    max: 950_000,
    matches: (file) =>
      file.split("/").length > 2 &&
      PLAYER_SYSTEMS.has(file.split("/")[0]) &&
      file.split("/")[1] === "classes",
  },
  {
    label: "sphere",
    max: 1_250_000,
    matches: (file) => {
      const parts = file.split("/");
      return (
        parts.length === 3 &&
        PLAYER_SYSTEMS.has(parts[0]) &&
        parts[2] === "index.html"
      );
    },
  },
];

const jsonBudgets = [
  {
    label: "search data JSON",
    max: 3_200_000,
    matches: (file) => file === "search/data.json",
  },
  {
    label: "quick-search manifest JSON",
    max: 450_000,
    matches: (file) => file === "search/quick-manifest.json",
  },
  {
    label: "feats tail JSON",
    max: 1_200_000,
    matches: (file) => file === "feats/data.json",
  },
  {
    label: "feats description JSON",
    max: 1_600_000,
    matches: (file) => file === "feats/search-text.json",
  },
  {
    label: "magic-items tail JSON",
    max: 900_000,
    matches: (file) => file === "magic-items/data.json",
  },
  {
    label: "magic-items description JSON",
    max: 1_400_000,
    matches: (file) => file === "magic-items/search-text.json",
  },
  {
    label: "archetypes tail JSON",
    max: 300_000,
    matches: (file) => file === "archetypes/data.json",
  },
  {
    label: "archetypes description JSON",
    max: 300_000,
    matches: (file) => file === "archetypes/search-text.json",
  },
  {
    label: "casting builder JSON",
    max: 850_000,
    matches: (file) => file === "power/casting-traditions/builder-data.json",
  },
  {
    label: "tag tail JSON",
    max: 3_000_000,
    matches: (file) => /^tags\/[^/]+\/data\.json$/.test(file),
  },
];

const { checkedHtml, checkedJson, failures } = runPerformanceCheck({
  distDir,
  budgets,
  jsonBudgets,
  resolveImageRoutes: (files, htmlBudgets) => {
    const sphereBudget = htmlBudgets.find(
      (budget) => budget.label === "sphere",
    );
    const firstSphere = sphereBudget
      ? files.find(sphereBudget.matches)
      : undefined;
    const sphereSystemIndexes = [...PLAYER_SYSTEMS]
      .filter(
        (system) =>
          sphereBudget &&
          files.some(
            (file) =>
              file.startsWith(`${system}/`) && sphereBudget.matches(file),
          ),
      )
      .map((system) => `${system}/index.html`);
    return new Set([
      "index.html",
      ...sphereSystemIndexes,
      ...(firstSphere ? [firstSphere] : []),
    ]);
  },
  imageBudget: {
    label: "Sphere artwork",
    measure: measureSphereImages,
    maxCount: 80,
    maxTotalBytes: 700_000,
    maxPerImageBytes: 20_000,
  },
});

if (failures.length > 0) {
  throw new Error(`Performance budgets exceeded:\n${failures.join("\n")}`);
}

console.log(
  `Performance budgets passed across ${checkedHtml} HTML routes and ${checkedJson} JSON payloads.`,
);
