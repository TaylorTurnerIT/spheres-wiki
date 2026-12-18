import { SYSTEMS } from "../../sites/spheres/src/config/site.ts";
import { measureSphereImages } from "./image-payload.mjs";
import { measureJsPayload } from "./js-payload.mjs";

const PLAYER_SYSTEMS = new Set(Object.keys(SYSTEMS));
const NON_SPHERE_SUBDIRS = new Set([
  "articles",
  "casting-traditions",
  "classes",
  "feats",
  "magic-items",
]);

function isEntryDetailRoute(file) {
  const parts = file.split("/");
  if (!PLAYER_SYSTEMS.has(parts[0]) || parts.at(-1) !== "index.html") {
    return false;
  }
  if (parts.length === 4 && !NON_SPHERE_SUBDIRS.has(parts[1])) {
    return true;
  }
  return (
    parts.length === 5 && (parts[1] === "feats" || parts[1] === "magic-items")
  );
}

const SPHERES_HTML_BUDGETS = [
  {
    label: "home",
    max: 210_000,
    matches: (file) => file === "index.html",
  },
  {
    label: "system landing",
    max: 190_000,
    matches: (file) => {
      const parts = file.split("/");
      return (
        parts.length === 2 &&
        PLAYER_SYSTEMS.has(parts[0]) &&
        parts[1] === "index.html"
      );
    },
  },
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
  {
    label: "entry detail",
    max: 115_000,
    maxMedian: 85_000,
    summaryOnly: true,
    matches: isEntryDetailRoute,
  },
];

const SPHERES_JSON_BUDGETS = [
  {
    label: "search data JSON",
    max: 620_000,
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

export function createSpheresPerformanceConfig() {
  return {
    budgets: SPHERES_HTML_BUDGETS,
    jsonBudgets: SPHERES_JSON_BUDGETS,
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
      maxTotalBytes: 320_000,
      maxPerImageBytes: 16_000,
    },
    resolveJsRoutes: (files) => {
      const firstDetail = files.find(isEntryDetailRoute);
      const firstSystem = [...PLAYER_SYSTEMS]
        .map((system) => `${system}/index.html`)
        .find((route) => files.includes(route));
      return new Set([
        "index.html",
        ...(firstSystem ? [firstSystem] : []),
        ...(firstDetail ? [firstDetail] : []),
      ]);
    },
    jsBudget: {
      label: "Cold-load JS",
      measure: measureJsPayload,
      maxTotalBytes: 150_000,
      maxModuleCount: 32,
    },
  };
}
