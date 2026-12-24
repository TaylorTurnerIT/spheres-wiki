#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/**
 * Declarative CI path-classification rules for pull request job gating.
 * Precedence: `nonContent` overrides `content`; `nonSite` skips site builds
 * only when every changed file in the PR matches `nonSite`.
 */
export const CI_CLASSIFICATION_RULES = {
  nonContent: {
    exact: [
      "scripts/lib/compiled-theme-check.mjs",
      "scripts/lib/content-routes-check.mjs",
      "scripts/lib/css-conformance.mjs",
      "scripts/lib/css-equivalence.mjs",
      "scripts/lib/idiom-checks.mjs",
      "scripts/lib/layer-boundaries.mjs",
      "scripts/lib/ogl-check.mjs",
      "scripts/lib/theme-data-check.mjs",
      "scripts/lib/toc-coverage-check.mjs",
      "scripts/lib/ux-fuzzer-checks.mjs",
      "scripts/lib/view-transition-smoke.mjs",
      "scripts/lib/perf-stats-math.mjs",
      "scripts/lib/perf-static-audit.mjs",
      "scripts/lib/perf-browser-audit.mjs",
      "scripts/lib/perf-browser-flows.mjs",
      "scripts/lib/perf-browser-server.mjs",
      "scripts/lib/flash-invariants.mjs",
      "scripts/check-compiled-themes.mjs",
      "scripts/check-flash-invariants.mjs",
      "scripts/check-perf-stats.mjs",
      "scripts/check-perf-browser.mjs",
      "scripts/css-conformance-budget.json",
      "scripts/ux-fuzzer-budget.json",
      "perf-budgets.json",
      "scripts/verify-css-equivalence.mjs",
      "scripts/spheres-verify.mjs",
    ],
  },
  content: {
    prefixes: [
      "sites/spheres/src/content/",
      "sites/spheres/src/config/expected-",
      "packages/spheres/src/assets/spheres-icons/",
      "sites/spheres/src/assets/covers/",
      "packages/core/src/content/",
      "packages/core/src/plugins/",
      "packages/pf1e/",
      "packages/spheres/",
      "sites/spheres/src/spheres/plugins/",
      "scripts/validate",
      "scripts/check-feat-category-",
      "scripts/lib/",
      ".github/workflows/",
    ],
    exact: [
      "sites/spheres/src/content.config.ts",
      "sites/spheres/src/config/site.ts",
      "sites/spheres/src/spheres/entryStore.ts",
      "sites/spheres/src/spheres/wikiPlugins.ts",
      "sites/spheres/src/spheres/lib/entryIdentity.ts",
      "sites/spheres/src/spheres/lib/entryNormalization.ts",
      "sites/spheres/src/spheres/lib/inferFromPath.ts",
      "packages/pf1e/src/lib/featCategories.ts",
      "sites/spheres/src/spheres/lib/pagesIndex.ts",
      "packages/core/src/components/CoreSvgSprite.astro",
      "packages/spheres/src/components/SpheresSvgSprite.astro",
      "scripts/run-parallel.mjs",
      "scripts/check-archetype-metadata.mjs",
      "scripts/check-cross-sphere.mjs",
      "scripts/check-identity-collisions.mjs",
      "scripts/check-base-abilities.mjs",
      "wiki.verify.config.mjs",
      "tests/lib/content-audit.test.ts",
      "tests/lib/book-yaml.test.ts",
      "package.json",
      "bun.lock",
    ],
  },
  nonSite: {
    prefixes: ["docs/", "context/", "scripts/converter/"],
    exact: [
      "README.md",
      "SPEC.md",
      "AGENTS.md",
      "DESIGN.md",
      "FALLOW_GUIDE.md",
      "CLAUDE.md",
      "GEMINI.md",
      "scripts/reconcile-wikidot-inventory.mjs",
      "scripts/validate-entries.mjs",
      "scripts/convert-wikidot.mjs",
      "scripts/pull-source.mjs",
      "scripts/repair-feat-category-membership.mjs",
      "scripts/promote-import-queue.mjs",
      "scripts/sync-wikidot-rolling.mjs",
      "scripts/palette-tool.mjs",
      "tests/lib/selfConflictsReport.test.ts",
      "tests/lib/reconcileWikidotInventory.test.ts",
      "tests/lib/entryValidation.test.ts",
      "tests/lib/inventoryEvidence.test.ts",
    ],
    patterns: [
      /^scripts\/parse-[^/]+\.mjs$/,
      /^scripts\/generate-[^/]+\.mjs$/,
      /^scripts\/lib\/entry-validation(?:-[^/]+)?\.mjs$/,
      /^scripts\/lib\/inventory-[^/]+\.mjs$/,
      /^tests\/lib\/parseOldSop[^/]*\.test\.ts$/,
    ],
  },
};

function createPathMatcher({ exact = [], prefixes = [], patterns = [] }) {
  const exactSet = new Set(exact);
  return (filePath) =>
    exactSet.has(filePath) ||
    prefixes.some((prefix) => filePath.startsWith(prefix)) ||
    patterns.some((pattern) => pattern.test(filePath));
}

const matchesNonContent = createPathMatcher(CI_CLASSIFICATION_RULES.nonContent);
const matchesContent = createPathMatcher(CI_CLASSIFICATION_RULES.content);
const matchesNonSite = createPathMatcher(CI_CLASSIFICATION_RULES.nonSite);

export const ASTRO_CACHE_INPUTS = [
  "HEAD:sites/spheres/src/content",
  "HEAD:sites/spheres/src/assets",
  "HEAD:sites/spheres/src/content.config.ts",
  "HEAD:sites/spheres/astro.config.mjs",
  "HEAD:sites/spheres/package.json",
  "HEAD:bun.lock",
  "HEAD:sites/spheres/src/config/site.ts",
  "HEAD:sites/spheres/src/config/wiki.site.config.ts",
  "HEAD:sites/spheres/src/config/wiki.theme.config.ts",
  "HEAD:packages/core/package.json",
  "HEAD:packages/core/src/astro/vanillaExtractIntegration.ts",
  "HEAD:packages/core/src/astro/wikiConfigIntegration.ts",
  "HEAD:packages/core/src/contracts/entryPlugin.ts",
  "HEAD:packages/core/src/content",
  "HEAD:packages/core/src/plugins",
  "HEAD:packages/core/src/styles",
  "HEAD:packages/pf1e/package.json",
  "HEAD:packages/pf1e/src/plugins",
  "HEAD:packages/pf1e/src/lib/featCategories.ts",
  "HEAD:packages/spheres/package.json",
  "HEAD:packages/spheres/src/astro/spheresAssetsIntegration.ts",
  "HEAD:packages/spheres/src/assets/spheres-icons",
  "HEAD:packages/spheres/src/components/SpheresSvgSprite.astro",
  "HEAD:packages/spheres/src/lib/canonicalSphereId.ts",
  "HEAD:packages/spheres/src/lib/categorize.ts",
  "HEAD:sites/spheres/src/spheres/plugins",
  "HEAD:sites/spheres/src/spheres/entryStore.ts",
  "HEAD:sites/spheres/src/spheres/wikiPlugins.ts",
  "HEAD:sites/spheres/src/spheres/lib/entryDatabase.ts",
  "HEAD:sites/spheres/src/spheres/lib/entryIdentity.ts",
  "HEAD:sites/spheres/src/spheres/lib/entryNormalization.ts",
  "HEAD:sites/spheres/src/spheres/lib/inferFromPath.ts",
  "HEAD:sites/spheres/src/spheres/lib/magicItemCategories.ts",
  "HEAD:sites/spheres/src/spheres/lib/articleRoutes.ts",
  "HEAD:packages/core/src/lib/articleToc.ts",
  "HEAD:packages/core/src/lib/pagefindMetadata.ts",
  "HEAD:packages/core/src/lib/remarkEntryLinks.ts",
  "HEAD:sites/spheres/src/spheres/lib/remarkEntryLinks.ts",
  "HEAD:packages/core/src/lib/remarkStripTocFlags.ts",
  "HEAD:packages/core/src/lib/remarkArticleHeadings.ts",
  "HEAD:packages/core/src/lib/rehypeSanitizeContent.ts",
  "HEAD:packages/core/src/lib/rehypeScopeSubentryHeadingIds.ts",
  "HEAD:packages/core/src/lib/rehypeTableScroll.ts",
];

const DEFAULT_QUEUE_REF = "origin/import-queue";
const MAX_QUEUE_COMMIT_AGE_SECONDS = 20 * 60;

function normalizeRepoPath(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//, "");
}

function isContentTrigger(filePath) {
  if (matchesNonContent(filePath)) return false;
  return matchesContent(filePath);
}

function isNonSiteFile(filePath) {
  return matchesNonSite(filePath);
}

/**
 * Classify changed files into CI job gates and Lighthouse run count.
 */
export function classifyChangedFiles(files, eventName) {
  if (eventName !== "pull_request") {
    return { content: true, site: true, lhciRuns: 2 };
  }
  if (!Array.isArray(files) || files.length === 0) {
    return { content: true, site: true, lhciRuns: 1 };
  }

  const normalized = files.map(normalizeRepoPath).filter(Boolean);
  if (normalized.length === 0) {
    return { content: true, site: true, lhciRuns: 1 };
  }

  return {
    content: normalized.some(isContentTrigger),
    site: !normalized.every(isNonSiteFile),
    lhciRuns: 1,
  };
}

function defaultGitRevParse(spec) {
  try {
    return execFileSync("git", ["rev-parse", spec], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return `missing:${spec}`;
  }
}

/**
 * Compute a deterministic short SHA-256 cache key for Astro's content/pipeline cache.
 */
export function computeAstroCacheKey(gitRevParse = defaultGitRevParse) {
  const hash = createHash("sha256");
  for (const spec of ASTRO_CACHE_INPUTS) {
    const sha = String(gitRevParse(spec) ?? "").trim();
    hash.update(`${spec}=${sha}\n`);
  }
  return hash.digest("hex").slice(0, 16);
}

/**
 * Determine whether a completed `workflow_run` of Rolling Wikidot Content Sync
 * should trigger a site rebuild & deploy (`queue_changed`).
 */
export function shouldDeployWorkflowRun({
  conclusion,
  commitEpoch,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = MAX_QUEUE_COMMIT_AGE_SECONDS,
}) {
  if (conclusion !== "success") return false;
  if (typeof commitEpoch !== "number" || !Number.isFinite(commitEpoch)) {
    return false;
  }
  return (
    commitEpoch <= nowSeconds + 60 && nowSeconds - commitEpoch <= maxAgeSeconds
  );
}

function defaultQueueCommitEpoch(queueRef = DEFAULT_QUEUE_REF) {
  try {
    const out = execFileSync("git", ["show", "-s", "--format=%ct", queueRef], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (!out) return null;
    const epoch = Number(out);
    return Number.isFinite(epoch) ? epoch : null;
  } catch {
    return null;
  }
}

function parseCliArgs(argv) {
  const defaultBase = `origin/${process.env.GITHUB_BASE_REF || "main"}`;
  const { values } = parseArgs({
    args: argv,
    options: {
      event: { type: "string" },
      base: { type: "string" },
      "workflow-conclusion": { type: "string" },
    },
    strict: false,
  });
  return {
    eventName:
      typeof values.event === "string"
        ? values.event
        : process.env.GITHUB_EVENT_NAME || "push",
    baseRef: typeof values.base === "string" ? values.base : defaultBase,
    workflowConclusion:
      typeof values["workflow-conclusion"] === "string"
        ? values["workflow-conclusion"]
        : process.env.WORKFLOW_RUN_CONCLUSION || "",
  };
}

function getChangedFiles(baseRef) {
  try {
    const out = execFileSync(
      "git",
      ["diff", "--name-only", `${baseRef}...HEAD`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function main() {
  const { eventName, baseRef, workflowConclusion } = parseCliArgs(
    process.argv.slice(2),
  );
  const files = eventName === "pull_request" ? getChangedFiles(baseRef) : [];
  const decision = classifyChangedFiles(files, eventName);
  const astroCacheKey = computeAstroCacheKey();
  const queueChanged =
    eventName === "workflow_run"
      ? shouldDeployWorkflowRun({
          conclusion: workflowConclusion,
          commitEpoch: defaultQueueCommitEpoch(),
        })
      : false;

  const lines = [
    `content=${decision.content}`,
    `site=${decision.site}`,
    `lhci_runs=${decision.lhciRuns}`,
    `astro_cache_key=${astroCacheKey}`,
    `queue_changed=${queueChanged}`,
  ];
  const output = `${lines.join("\n")}\n`;
  process.stdout.write(output);

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, output);
  }
}

const __filename = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  main();
}
