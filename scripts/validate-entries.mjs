#!/usr/bin/env node
/**
 * Single-core per-entry validator comparing every in-scope Wikidot archive item
 * against its matched Markdown file in `src/content/` and recording per-entry
 * verification proof (`docs/entry-validation-proof.jsonl` and
 * `docs/entry-validation-report.md`).
 *
 * Usage:
 *   bun scripts/validate-entries.mjs [--dry-run | --write] [--archive-dir <dir>]
 *                                    [--page <slug>] [--system <system>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";
import {
  PRECISION_THRESHOLD,
  parseMarkdownEntry,
  RECALL_THRESHOLD,
  validateInventoryItem,
} from "./lib/entry-validation.mjs";
import {
  applyApprovedDrifts,
  formatApprovedDriftSection,
  summarizeApprovedDrifts,
} from "./lib/entry-validation-approvals.mjs";
import { parseSourcePage } from "./lib/inventory-evidence.mjs";
import { extractTabSlices } from "./lib/inventory-siblings.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const INVENTORY_PATH = path.join(REPO_ROOT, "docs/wikidot-inventory.json");
const PROOF_PATH = path.join(REPO_ROOT, "docs/entry-validation-proof.jsonl");
const REPORT_PATH = path.join(REPO_ROOT, "docs/entry-validation-report.md");

const ARCHIVE_CANDIDATES = [
  "/tmp/spheresofpower-wikidot-archive/pages",
  path.resolve(REPO_ROOT, "../spheresofpower-wikidot-archive/pages"),
];

const SKIP_PAGE_STATUS = new Set(["meta", "out-of-scope"]);
const SKIP_ITEM_STATUS = new Set(["meta", "out-of-scope"]);
const STAGED_SYSTEMS = new Set([
  "mythic",
  "strange-magic",
  "cthulhu-mythos",
  "creature-templates",
  "pact-magic",
  "gonzo",
  "other-options",
  "akashic",
  "jade-oath",
]);

function resolveArchiveDir(explicitDir) {
  if (explicitDir) {
    const resolved = path.resolve(explicitDir);
    return fs.existsSync(resolved) ? resolved : null;
  }
  for (const candidate of ARCHIVE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const NON_WIKIDOT_EDITORIAL_ARTICLES = new Set([
  "about.md",
  "legal.md",
  "privacy.md",
  "community-resources.md",
]);

function isMultiEntryRepoPath(repoPath) {
  if (/\/articles\//.test(repoPath)) return true;
  if (/\/(?:classes|archetypes)\/[^/]+\.md$/.test(repoPath)) return true;
  const sphereMatch = repoPath.match(/\/spheres\/([^/]+)\/([^/]+)\.md$/);
  return Boolean(sphereMatch && sphereMatch[1] === sphereMatch[2]);
}

function isNonWikidotLiveFile(rel) {
  if (rel.includes("/tags/") || rel.includes("/pf1e/classes/")) return true;
  if (!rel.includes("/articles/")) return false;
  return NON_WIKIDOT_EDITORIAL_ARTICLES.has(path.posix.basename(rel));
}

function recordPathUsage(
  repoPath,
  itemId,
  perPageCounts,
  distinctItems,
  sharedFiles,
) {
  if (!repoPath) return;
  const count = (perPageCounts.get(repoPath) ?? 0) + 1;
  perPageCounts.set(repoPath, count);
  if (count > 1) sharedFiles.add(repoPath);
  let ids = distinctItems.get(repoPath);
  if (!ids) {
    ids = new Set();
    distinctItems.set(repoPath, ids);
  }
  ids.add(String(itemId));
}

const ROOT_CONTAINER_KINDS = new Set([
  "archetype",
  "class",
  "prestige-class",
  "sphere",
]);

const SUBSECTION_CONTAINER_PATH_RE =
  /\/(?:articles\/|archetypes\/[^/]+\.md$|classes\/[^/]+\.md$|spheres\/(?:[^/]+\.md$|[^/]+\/(?!talents\/|feats\/)[^/]+\.md$))/;

function isContainerSubSectionItem(repoPath, page, item) {
  if (!SUBSECTION_CONTAINER_PATH_RE.test(repoPath)) {
    return false;
  }
  if (ROOT_CONTAINER_KINDS.has(item.kind)) return false;
  const baseSlug = String(page.slug ?? "").replace(/^(?:old|polished)-/, "");
  if (item.id === page.slug || item.id === baseSlug) return false;
  const sec = String(item.section ?? "")
    .trim()
    .toLowerCase();
  return !["root", "overview", "base sphere", "sphere overview"].includes(sec);
}

function recordItemAndSiblings(
  page,
  item,
  perPageCounts,
  distinctItems,
  sharedFiles,
) {
  const paths = [
    item.repo_path,
    ...(item.sibling_paths ?? []).map((sib) => sib.repo_path),
  ];
  for (const p of paths) {
    if (p && isContainerSubSectionItem(p, page, item)) sharedFiles.add(p);
    recordPathUsage(p, item.id, perPageCounts, distinctItems, sharedFiles);
  }
}

function recordPageUsage(page, distinctItems, sharedFiles, pageRepoPaths) {
  const perPageCounts = new Map();
  for (const item of page.items ?? []) {
    if (!SKIP_ITEM_STATUS.has(item.status)) {
      recordItemAndSiblings(
        page,
        item,
        perPageCounts,
        distinctItems,
        sharedFiles,
      );
    }
  }
  for (const relPath of page.repo_paths ?? []) {
    if (relPath && !isNonWikidotLiveFile(relPath)) pageRepoPaths.add(relPath);
  }
}

function analyzeFileUsage(pages) {
  const distinctItems = new Map();
  const sharedFiles = new Set();
  const pageRepoPaths = new Set();
  for (const page of pages) {
    if (SKIP_PAGE_STATUS.has(page.status)) continue;
    recordPageUsage(page, distinctItems, sharedFiles, pageRepoPaths);
  }
  for (const [repoPath, names] of distinctItems) {
    if (names.size > 1 && isMultiEntryRepoPath(repoPath)) {
      sharedFiles.add(repoPath);
    }
  }
  const referencedPaths = new Set([...distinctItems.keys(), ...pageRepoPaths]);
  return { referencedPaths, sharedFiles };
}

function countUnreferencedLiveFiles(referencedPaths, repoRoot = REPO_ROOT) {
  const siteContent = path.join(repoRoot, "sites/spheres/src/content");
  const contentDir = fs.existsSync(siteContent)
    ? siteContent
    : path.join(repoRoot, "src/content");
  if (!fs.existsSync(contentDir)) {
    return {
      liveTotal: 0,
      unreferenced: 0,
      nonWikidotTotal: 0,
      wikidotTotal: 0,
      wikidotUnreferenced: 0,
    };
  }
  const allMd = getMarkdownFilesRecursively(contentDir);
  let liveTotal = 0;
  let unreferenced = 0;
  let nonWikidotTotal = 0;
  let wikidotTotal = 0;
  let wikidotUnreferenced = 0;
  for (const fullPath of allMd) {
    const rel = path.relative(repoRoot, fullPath).replaceAll(path.sep, "/");
    const sys = rel.split("/")[3] ?? "";
    if (STAGED_SYSTEMS.has(sys)) continue;
    liveTotal++;
    const isRef = referencedPaths.has(rel);
    if (!isRef) unreferenced++;
    if (isNonWikidotLiveFile(rel)) {
      nonWikidotTotal++;
    } else {
      wikidotTotal++;
      if (!isRef) wikidotUnreferenced++;
    }
  }
  return {
    liveTotal,
    unreferenced,
    nonWikidotTotal,
    wikidotTotal,
    wikidotUnreferenced,
  };
}

function createEntryReader(rootDir) {
  const cache = new Map();
  return (relPath) => {
    if (!relPath) return null;
    if (!cache.has(relPath)) {
      const directPath = path.join(rootDir, relPath);
      const sitePath = path.join(rootDir, "sites/spheres", relPath);
      const fullPath = fs.existsSync(directPath) ? directPath : sitePath;
      const raw = fs.existsSync(fullPath)
        ? fs.readFileSync(fullPath, "utf8")
        : null;
      cache.set(relPath, raw != null ? parseMarkdownEntry(raw) : null);
    }
    return cache.get(relPath);
  };
}

function fcbConflictKey(row) {
  if (row.kind !== "fcb" || !row.repoPath) return null;
  const fcbMatch = String(row.id ?? "").match(
    /^([a-z0-9-]+)-fcb-([a-z0-9-]+)$/,
  );
  if (fcbMatch) {
    return `${row.repoPath}::fcb:${[fcbMatch[1], fcbMatch[2]].sort().join(":")}`;
  }
  const pairMatch = String(row.id ?? "").match(/^([a-z0-9-]+)-([a-z0-9-]+)$/);
  if (!pairMatch) return null;
  return `${row.repoPath}::fcb:${[pairMatch[1], pairMatch[2]].sort().join(":")}`;
}

function conflictLookupKeys(row, sharedFiles) {
  if (!row.repoPath) return [];
  const keys = [`${row.repoPath}::${row.id}`];
  const fcb = fcbConflictKey(row);
  if (fcb) keys.push(fcb);
  if (sharedFiles && !sharedFiles.has(row.repoPath)) {
    keys.push(`${row.repoPath}::*`);
  }
  return keys;
}

function buildExactPageIndex(results, sharedFiles) {
  const exactPages = new Map();
  for (const row of results) {
    if (row.verdict !== "exact" && row.verdict !== "equivalent") continue;
    for (const key of conflictLookupKeys(row, sharedFiles)) {
      const pages = exactPages.get(key) ?? [];
      if (!pages.includes(row.page)) pages.push(row.page);
      exactPages.set(key, pages);
    }
  }
  return exactPages;
}

function annotateSourceWikiConflicts(results, sharedFiles) {
  const exactPages = buildExactPageIndex(results, sharedFiles);
  for (const row of results) {
    if (row.verdict !== "mismatch" && row.verdict !== "minor-drift") continue;
    const keys = conflictLookupKeys(row, sharedFiles);
    const other =
      keys
        .flatMap((key) => exactPages.get(key) ?? [])
        .find((slug) => slug !== row.page) ??
      exactPages.get(keys[0])?.[0] ??
      null;
    if (other) row.exactOnPage = other;
  }
}
function compareCodePoint(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareRecords(a, b) {
  return (
    compareCodePoint(a.page, b.page) ||
    compareCodePoint(a.id, b.id) ||
    compareCodePoint(a.name, b.name) ||
    compareCodePoint(a.repoPath ?? "", b.repoPath ?? "")
  );
}

function createTabSourceResolver(sourceRaw, parsedSource) {
  const tabSlices = extractTabSlices(sourceRaw);
  const cache = new Map();
  return (tab) => {
    if (!tab || !tabSlices.has(tab)) return parsedSource;
    if (!cache.has(tab)) cache.set(tab, parseSourcePage(tabSlices.get(tab)));
    return cache.get(tab);
  };
}

function validateSiblingEntries({
  page,
  item,
  getSource,
  readEntry,
  sharedFiles,
  hasSiblingFiles,
  isSingleItemPage,
}) {
  const rows = [];
  for (const sib of item.sibling_paths ?? []) {
    const parsedEntry = readEntry(sib.repo_path);
    const sibName = parsedEntry?.frontmatter?.name || item.name;
    const sibItem = { ...item, name: sibName, repo_path: sib.repo_path };
    const record = validateInventoryItem({
      page,
      item: sibItem,
      parsedSource: getSource(sib.tab),
      parsedEntry,
      isSharedFile: sharedFiles.has(sib.repo_path),
      hasSiblingFiles,
      isSingleItemPage,
    });
    if (sib.tab) record.tab = sib.tab;
    rows.push(record);
  }
  return rows;
}

/**
 * Run single-core validation over all matching inventory items.
 * @param {{
 *   inventoryPath?: string,
 *   archiveDir: string,
 *   repoRoot?: string,
 *   pageFilter?: string | null,
 *   systemFilter?: string | null,
 *   approvedDriftsPath?: string | null,
 * }} options
 */
export function runValidation({
  inventoryPath = INVENTORY_PATH,
  archiveDir,
  repoRoot = REPO_ROOT,
  pageFilter = null,
  systemFilter = null,
  approvedDriftsPath = undefined,
}) {
  const startedAt = Date.now();
  const inventory = JSON.parse(fs.readFileSync(inventoryPath, "utf8"));
  const pages = (inventory.pages ?? []).filter(
    (page) =>
      !SKIP_PAGE_STATUS.has(page.status) &&
      (!pageFilter || page.slug === pageFilter) &&
      (!systemFilter || page.system === systemFilter),
  );

  const { referencedPaths, sharedFiles } = analyzeFileUsage(
    inventory.pages ?? [],
  );
  const readEntry = createEntryReader(repoRoot);
  const results = [];

  for (const page of pages) {
    const archiveFile = path.join(archiveDir, page.file);
    const sourceRaw = fs.existsSync(archiveFile)
      ? fs.readFileSync(archiveFile, "utf8")
      : "";
    const parsedSource = parseSourcePage(sourceRaw);
    const getSource = createTabSourceResolver(sourceRaw, parsedSource);
    const hasSiblingFiles = (page.repo_paths?.length ?? 0) > 1;
    const activeItems = (page.items ?? []).filter(
      (item) => !SKIP_ITEM_STATUS.has(item.status),
    );
    const isSingleItemPage = activeItems.length === 1;

    for (const item of activeItems) {
      const isSharedFile = sharedFiles.has(item.repo_path);
      const parsedEntry = readEntry(item.repo_path);
      results.push(
        validateInventoryItem({
          page,
          item,
          parsedSource: getSource(item.tab),
          parsedEntry,
          isSharedFile,
          hasSiblingFiles,
          isSingleItemPage,
        }),
        ...validateSiblingEntries({
          page,
          item,
          getSource,
          readEntry,
          sharedFiles,
          hasSiblingFiles,
          isSingleItemPage,
        }),
      );
    }
  }

  results.sort(compareRecords);
  annotateSourceWikiConflicts(results, sharedFiles);
  const defaultSiteApprovals = path.join(
    repoRoot,
    "sites/spheres/src/config/approved-entry-drifts.json",
  );
  const resolvedApprovalsPath =
    approvedDriftsPath === undefined
      ? fs.existsSync(defaultSiteApprovals)
        ? defaultSiteApprovals
        : path.join(repoRoot, "src/config/approved-entry-drifts.json")
      : approvedDriftsPath;
  const approvals = applyApprovedDrifts(results, resolvedApprovalsPath, {
    checkStale: !pageFilter && !systemFilter,
  });
  const coverage = countUnreferencedLiveFiles(referencedPaths, repoRoot);
  return {
    results,
    pagesChecked: pages.length,
    elapsedMs: Date.now() - startedAt,
    coverage,
    approvals,
  };
}

// ─── Summary & report formatting ──────────────────────────────────────────────

const VERDICTS = [
  "exact",
  "equivalent",
  "minor-drift",
  "mismatch",
  "missing",
  "unlocated",
];

function emptyBuckets() {
  return Object.fromEntries(VERDICTS.map((v) => [v, 0]));
}

function incrementBucket(map, key, verdict) {
  const bucket = map.get(key) ?? emptyBuckets();
  bucket[verdict]++;
  map.set(key, bucket);
}

function hasLowPrecision(row) {
  return (
    row.precision !== undefined &&
    row.precision < PRECISION_THRESHOLD &&
    row.extraWords >= 5
  );
}

function recordMismatchCauses(causes, row) {
  if (row.recall < RECALL_THRESHOLD) causes.lowRecall++;
  if (hasLowPrecision(row)) causes.lowPrecision++;
  if (row.changedNumbers?.length) causes.changedNumbers++;
  if (row.changedNegations?.length) causes.changedNegations++;
  if (row.leaks?.length) causes.rawMarkupLeaks++;
}

function summarizeResults(results) {
  const totals = emptyBuckets();
  const byMode = new Map();
  const bySystem = new Map();
  const byCategory = new Map();
  const byPageRepoDrift = new Map();
  const byPageWikiConflict = new Map();
  const conflicts = { mismatch: 0, minorDrift: 0 };
  const causes = {
    lowRecall: 0,
    lowPrecision: 0,
    changedNumbers: 0,
    changedNegations: 0,
    rawMarkupLeaks: 0,
  };

  for (const row of results) {
    totals[row.verdict] = (totals[row.verdict] ?? 0) + 1;
    incrementBucket(byMode, row.mode, row.verdict);
    incrementBucket(bySystem, row.system, row.verdict);
    incrementBucket(byCategory, row.category, row.verdict);
    if (row.verdict === "minor-drift" && row.exactOnPage) {
      conflicts.minorDrift++;
    }
    if (row.verdict !== "mismatch") continue;
    recordMismatchCauses(causes, row);
    const targetMap = row.exactOnPage ? byPageWikiConflict : byPageRepoDrift;
    targetMap.set(row.page, (targetMap.get(row.page) ?? 0) + 1);
    if (row.exactOnPage) conflicts.mismatch++;
  }

  return {
    totals,
    byMode,
    bySystem,
    byCategory,
    byPageRepoDrift,
    byPageWikiConflict,
    conflicts,
    causes,
  };
}

function formatBucketTable(title, map) {
  const lines = [
    `## ${title}`,
    "",
    "| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  const entries = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [key, b] of entries) {
    const total = VERDICTS.reduce((sum, v) => sum + (b[v] ?? 0), 0);
    lines.push(
      `| \`${key}\` | ${b.exact} | ${b.equivalent} | ${b["minor-drift"]} | ${b.mismatch} | ${b.missing} | ${b.unlocated} | **${total}** |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

function formatListFlag(prefix, list, limit = list?.length ?? 0) {
  return list?.length ? `${prefix}:${list.slice(0, limit).join(",")}` : null;
}

function formatMismatchFlags(row) {
  const flags = [
    row.exactOnPage ? `exact on ${row.exactOnPage}` : null,
    row.recall < RECALL_THRESHOLD ? `recall=${row.recall}` : null,
    formatListFlag("nums", row.changedNumbers, 2),
    formatListFlag("neg", row.changedNegations, 2),
    formatListFlag("leaks", row.leaks),
  ]
    .filter(Boolean)
    .join(" ");
  return `\`${row.id}\`${flags ? ` (${flags})` : ""}`;
}

function formatMismatchPageTable(title, results, pageCounts, onlyConflicts) {
  const topPages = [...pageCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 30);
  const lines = [
    `## ${title}`,
    "",
    "| Page | Mismatches | Sample Flagged Items |",
    "|---|---:|---|",
  ];
  for (const [page, count] of topPages) {
    const samples = results
      .filter(
        (r) =>
          r.page === page &&
          r.verdict === "mismatch" &&
          Boolean(r.exactOnPage) === onlyConflicts,
      )
      .slice(0, 3)
      .map(formatMismatchFlags)
      .join(", ");
    lines.push(`| \`${page}\` | ${count} | ${samples} |`);
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * Render the Markdown summary report from validation results.
 * @param {{
 *   results: any[],
 *   pagesChecked: number,
 *   coverage: any,
 *   approvals?: { approvedCount: number, staleApprovals: Array<{ page: string, id: string, status: string }> },
 * }} data
 */
export function renderValidationReport({
  results,
  pagesChecked,
  coverage,
  approvals = undefined,
}) {
  const {
    totals,
    byMode,
    bySystem,
    byCategory,
    byPageRepoDrift,
    byPageWikiConflict,
    conflicts,
    causes,
  } = summarizeResults(results);
  const { approvedCount, byCategory: approvedByCategory } =
    summarizeApprovedDrifts(results);
  const staleApprovals = approvals?.staleApprovals ?? [];
  const total = results.length;
  const validated = totals.exact + totals.equivalent + totals["minor-drift"];
  const repoDriftMismatches = totals.mismatch - conflicts.mismatch;
  const repoDriftMinor = totals["minor-drift"] - conflicts.minorDrift;
  const unreviewedMinor = repoDriftMinor - approvedCount;
  const pct = (n) =>
    total > 0 ? `${((n / total) * 100).toFixed(1)}%` : "0.0%";
  const staleNote =
    staleApprovals.length > 0
      ? ` (**${staleApprovals.length}** stale approval(s) detected)`
      : "";
  const approvedSection = formatApprovedDriftSection(
    approvedByCategory,
    staleApprovals,
  );

  return [
    "# Per-Entry Wikidot Archive Validation Report",
    "",
    "Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.",
    "",
    "## Executive Summary",
    "",
    "| Verdict | Items | Share | Meaning |",
    "|---|---:|---:|---|",
    `| **exact** | ${totals.exact} | ${pct(totals.exact)} | 100% ordered token match, zero number/negation/markup issues |`,
    `| **equivalent** | ${totals.equivalent} | ${pct(totals.equivalent)} | 100% rules match after moved frontmatter metadata or structured check |`,
    `| **minor-drift** | ${totals["minor-drift"]} | ${pct(totals["minor-drift"])} | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |`,
    `| **mismatch** | ${totals.mismatch} | ${pct(totals.mismatch)} | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |`,
    `| **missing** | ${totals.missing} | ${pct(totals.missing)} | No matched file on disk |`,
    `| **unlocated** | ${totals.unlocated} | ${pct(totals.unlocated)} | Archive source block could not be located cleanly for automated diff |`,
    `| **Total evaluated** | **${total}** | **100.0%** | Across **${pagesChecked}** in-scope Wikidot archive pages |`,
    "",
    `- **Validated without rule-altering defects (\`exact\` + \`equivalent\` + \`minor-drift\`):** **${validated}** of **${total}** (${pct(validated)}).`,
    `- **Original Wikidot self-conflicts (\`exactOnPage\` set):** **${conflicts.mismatch}** \`mismatch\` and **${conflicts.minorDrift}** \`minor-drift\` entries already match another Wikidot archive page \`exact\`/\`equivalent\`. Those entries reflect conflicting text between two pages on the original Wikidot site.`,
    `- **Approved minor-drift (reviewed & hash-pinned in \`src/config/approved-entry-drifts.json\`):** **${approvedCount}** (${pct(approvedCount)})${staleNote}.`,
    `- **Unreviewed repo/converter drift (excluding original-wiki self-conflicts & approved drifts):** **${repoDriftMismatches}** \`mismatch\` (${pct(repoDriftMismatches)}) and **${unreviewedMinor}** \`minor-drift\` (${pct(unreviewedMinor)}).`,
    `- **Coverage boundary:** \`docs/wikidot-inventory.json\` maps **${coverage.wikidotTotal - coverage.wikidotUnreferenced}** of **${coverage.wikidotTotal}** Wikidot-sourced live Markdown files (**${coverage.liveTotal}** total live files in \`src/content/\`, including **${coverage.nonWikidotTotal}** non-Wikidot files: \`*/tags/*.md\`, \`*/pf1e/classes/*.md\`, and the 4 site editorial articles). The remaining **${coverage.wikidotUnreferenced}** unreferenced Wikidot-sourced live files remain outside this per-item proof file.`,
    "",
    "## Mismatch Breakdown by Cause",
    "",
    "A single mismatch entry can trigger more than one cause.",
    "",
    "| Cause | Entries |",
    "|---|---:|",
    `| Recall below 95% (missing source words) | ${causes.lowRecall} |`,
    `| Standalone/section precision below 90% (>=5 extra words) | ${causes.lowPrecision} |`,
    `| Changed numbers, dice, levels, or signs | ${causes.changedNumbers} |`,
    `| Changed or dropped negation / polarity words | ${causes.changedNegations} |`,
    `| Raw Wikidot markup or \`*Source:*\` leaks in body | ${causes.rawMarkupLeaks} |`,
    "",
    ...(approvedSection ? [approvedSection] : []),
    formatBucketTable("Breakdown by Comparison Mode", byMode),
    formatBucketTable("Breakdown by System", bySystem),
    formatBucketTable("Breakdown by Category", byCategory),
    formatMismatchPageTable(
      "Top Pages by Repo/Converter Mismatch Count",
      results,
      byPageRepoDrift,
      false,
    ),
    formatMismatchPageTable(
      "Original Wikidot Self-Conflicts (Exact on Canonical Page)",
      results,
      byPageWikiConflict,
      true,
    ),
  ].join("\n");
}

function main() {
  const { values } = parseArgs({
    options: {
      write: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "archive-dir": { type: "string" },
      page: { type: "string" },
      system: { type: "string" },
    },
  });

  const archiveDir = resolveArchiveDir(values["archive-dir"]);
  if (!archiveDir) {
    console.error(
      "ERROR: Wikidot archive directory not found. Pass --archive-dir <path>.",
    );
    process.exit(1);
  }

  const run = runValidation({
    archiveDir,
    pageFilter: values.page ?? null,
    systemFilter: values.system ?? null,
  });
  const { totals, causes } = summarizeResults(run.results);

  console.log(
    `Validated ${run.results.length} items across ${run.pagesChecked} pages in ${(run.elapsedMs / 1000).toFixed(2)}s (single core).`,
  );
  console.log(
    `Verdicts: exact=${totals.exact} equivalent=${totals.equivalent} minor-drift=${totals["minor-drift"]} mismatch=${totals.mismatch} missing=${totals.missing} unlocated=${totals.unlocated}`,
  );
  console.log(
    `Mismatch causes: lowRecall=${causes.lowRecall} lowPrecision=${causes.lowPrecision} changedNumbers=${causes.changedNumbers} changedNegations=${causes.changedNegations} leaks=${causes.rawMarkupLeaks}`,
  );
  console.log(
    `Approved minor-drift: ${run.approvals.approvedCount} (stale=${run.approvals.staleApprovals.length})`,
  );

  if (!values.write || values["dry-run"]) return;
  if (values.page || values.system) {
    console.error(
      "ERROR: Refusing --write with --page or --system filter so full proof files stay complete.",
    );
    process.exit(1);
  }

  const jsonl = `${run.results.map((row) => JSON.stringify(row)).join("\n")}\n`;
  const report = renderValidationReport(run);
  fs.writeFileSync(PROOF_PATH, jsonl, "utf8");
  fs.writeFileSync(REPORT_PATH, report, "utf8");
  console.log(
    `Wrote ${PROOF_PATH} (${(Buffer.byteLength(jsonl) / 1024 / 1024).toFixed(2)} MB) and ${REPORT_PATH}.`,
  );
}

const isEntrypoint =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) main();
