/**
 * CLI runner logic for `scripts/convert-wikidot.mjs`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseArchetypePage } from "../parsers/archetype.mjs";
import { parseArticlePage } from "../parsers/article.mjs";
import { parseClassPage } from "../parsers/class.mjs";
import { parseFeatsPage } from "../parsers/feats.mjs";
import { parseMagicItemsPage } from "../parsers/magicItems.mjs";
import { parseSpherePage } from "../parsers/sphere.mjs";
import { parseTraditionsPage } from "../parsers/traditions.mjs";
import { classifyArchivePage } from "./classifier.mjs";
import { loadBookLexicon } from "./lexicon.mjs";
import { buildRepoLinkResolver } from "./markup.mjs";
import { runConversionPipeline } from "./pipeline.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
export const DEFAULT_CONTENT_DIR = path.join(
  REPO_ROOT,
  "sites/spheres/src/content",
);
const DEFAULT_INVENTORY_PATH = path.join(
  REPO_ROOT,
  "docs/wikidot-inventory.json",
);
export const WIKIDOT_ARCHIVE_ENV = "WIKIDOT_ARCHIVE_DIR";
const ARCHIVE_CANDIDATES = [
  path.resolve(REPO_ROOT, "../spheresofpower-wikidot-archive/pages"),
  "/tmp/spheresofpower-wikidot-archive/pages",
];

const INVENTORY_CATEGORY_MAP = new Map([
  ["rules", "article"],
  ["guide", "article"],
  ["races", "article"],
  ["example-build", "article"],
  ["class-options", "article"],
  ["fcb", "article"],
  ["oaths", "article"],
  ["other", "article"],
  ["bestiary", "article"],
  ["templates", "article"],
  ["items", "magic-items"],
  ["class-subpage", "archetype"],
]);

const CATEGORY_PARSERS = {
  archetype: parseArchetypePage,
  article: parseArticlePage,
  class: parseClassPage,
  feats: parseFeatsPage,
  "magic-items": parseMagicItemsPage,
  "prestige-class": parseClassPage,
  sphere: parseSpherePage,
  traditions: parseTraditionsPage,
};

const SKIPPED_CATEGORIES = new Set(["meta", "out-of-scope"]);

function resolveArchiveDir(explicitDir, env = process.env) {
  const fromArg = explicitDir?.trim();
  if (fromArg) return path.resolve(fromArg);
  const fromEnv = env?.[WIKIDOT_ARCHIVE_ENV]?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return (
    ARCHIVE_CANDIDATES.find((c) => fs.existsSync(c)) ?? ARCHIVE_CANDIDATES[0]
  );
}

/**
 * Resolve archive `pages/` directory and parent git repository root.
 * Priority: explicit `explicitDir` -> `env.WIKIDOT_ARCHIVE_DIR` -> sibling/tmp candidates.
 * @param {string} [explicitDir]
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ archiveDir: string, archiveRepo: string }}
 */
export function resolveArchiveLocations(explicitDir, env = process.env) {
  const resolved = resolveArchiveDir(explicitDir, env);
  if (path.basename(resolved) === "pages") {
    return { archiveDir: resolved, archiveRepo: path.dirname(resolved) };
  }
  const nestedPages = path.join(resolved, "pages");
  if (fs.existsSync(nestedPages) && fs.statSync(nestedPages).isDirectory()) {
    return { archiveDir: nestedPages, archiveRepo: resolved };
  }
  return { archiveDir: resolved, archiveRepo: resolved };
}

function listArchiveSlugs(archiveDir) {
  if (!fs.existsSync(archiveDir)) {
    throw new Error(
      `Archive directory not found: ${archiveDir}. Pass --archive-dir <path> or set ${WIKIDOT_ARCHIVE_ENV}.`,
    );
  }
  return fs
    .readdirSync(archiveDir)
    .filter((f) => f.endsWith(".txt"))
    .map((f) => f.slice(0, -4))
    .sort();
}

function parseDiffLine(line) {
  const parts = line.split("\t");
  const status = parts[0] ?? "";
  const filePath = (parts.at(-1) ?? "").replaceAll("\\", "/");
  if (status.startsWith("D") || !/^pages\/[^/]+\.txt$/.test(filePath)) {
    return null;
  }
  return path.basename(filePath, ".txt");
}

/**
 * List sorted changed/added top-level `pages/<slug>.txt` slugs since `gitRef`.
 * @param {string} archiveDir
 * @param {string} gitRef
 * @returns {string[]}
 */
export function listChangedSlugsSince(archiveDir, gitRef) {
  const { archiveRepo } = resolveArchiveLocations(archiveDir);
  const output = execFileSync(
    "git",
    [
      "-C",
      archiveRepo,
      "diff",
      "--name-status",
      `${gitRef}..HEAD`,
      "--",
      "pages/",
    ],
    { encoding: "utf8" },
  );
  const slugs = output
    .split(/\r?\n/)
    .map((l) => parseDiffLine(l.trim()))
    .filter(Boolean);
  return [...new Set(slugs)].sort();
}

function expectedInventoryCategory(invPage) {
  if (invPage.status === "out-of-scope") return "out-of-scope";
  return INVENTORY_CATEGORY_MAP.get(invPage.category) ?? invPage.category;
}

function scoreSystemMatch(row, invPage, stats) {
  const hasExactSystem =
    invPage.system && invPage.system !== "multi" && invPage.system !== "meta";
  if (!hasExactSystem) return;
  stats.sysTotal++;
  if (row.system === invPage.system) stats.sysMatch++;
}

function scoreInventoryRow(row, invPage, stats) {
  const expectedCat = expectedInventoryCategory(invPage);
  const catOk = row.category === expectedCat;
  stats.allTotal++;
  if (catOk) stats.allCatMatch++;

  const isInScope =
    invPage.status !== "out-of-scope" && invPage.status !== "meta";
  if (isInScope) {
    stats.inScopeTotal++;
    if (catOk) stats.inScopeCatMatch++;
    scoreSystemMatch(row, invPage, stats);
  }
  if (!catOk) {
    stats.mismatches.push({
      slug: row.slug,
      expectedCat,
      actualCat: row.category,
      invCategory: invPage.category,
      invSystem: invPage.system,
      actualSystem: row.system,
    });
  }
}

export function evaluateInventoryAccuracy(
  results,
  inventoryPath = DEFAULT_INVENTORY_PATH,
) {
  if (!fs.existsSync(inventoryPath)) return null;
  const inv = JSON.parse(fs.readFileSync(inventoryPath, "utf8"));
  const invMap = new Map(inv.pages.map((p) => [p.slug, p]));
  const stats = {
    inScopeTotal: 0,
    inScopeCatMatch: 0,
    allTotal: 0,
    allCatMatch: 0,
    sysTotal: 0,
    sysMatch: 0,
    mismatches: [],
  };
  for (const row of results) {
    const invPage = invMap.get(row.slug);
    if (invPage) scoreInventoryRow(row, invPage, stats);
  }
  return stats;
}

function formatPct(num, den) {
  return den ? ((num / den) * 100).toFixed(2) : "0.00";
}

function printAccuracyReport(results) {
  const accuracy = evaluateInventoryAccuracy(results);
  if (!accuracy) return;
  const inScopePct = formatPct(accuracy.inScopeCatMatch, accuracy.inScopeTotal);
  const allPct = formatPct(accuracy.allCatMatch, accuracy.allTotal);
  const sysPct = formatPct(accuracy.sysMatch, accuracy.sysTotal);
  console.log(
    `Inventory accuracy (709 in-scope): ${accuracy.inScopeCatMatch}/${accuracy.inScopeTotal} (${inScopePct}%) | all=${accuracy.allCatMatch}/${accuracy.allTotal} (${allPct}%) | system=${accuracy.sysMatch}/${accuracy.sysTotal} (${sysPct}%)`,
  );
  if (accuracy.mismatches.length === 0) return;
  console.log(`Sample mismatches (${accuracy.mismatches.length} total):`);
  for (const m of accuracy.mismatches.slice(0, 20)) {
    console.log(
      `  ${m.slug}: expected=${m.expectedCat}(${m.invCategory}/${m.invSystem}) got=${m.actualCat}(${m.actualSystem ?? "none"})`,
    );
  }
}

/**
 * Classify a single archive page slug from disk.
 * @param {string} slug
 * @param {{ archiveDir: string, contentDir: string }} opts
 * @param {ReturnType<typeof loadBookLexicon>} [lexicon]
 */
export function classifySingleSlug(slug, opts, lexicon) {
  const filePath = path.join(opts.archiveDir, `${slug}.txt`);
  if (!fs.existsSync(filePath)) return null;
  const rawText = fs.readFileSync(filePath, "utf8");
  return {
    slug,
    ...classifyArchivePage({
      slug,
      rawText,
      lexicon,
      contentDir: opts.contentDir,
    }),
  };
}

function printClassificationOutput(results, byCategory, bySystem, opts) {
  if (opts.json) {
    console.log(
      JSON.stringify(
        { count: results.length, byCategory, bySystem, results },
        null,
        2,
      ),
    );
    return;
  }
  if (results.length <= 10) {
    for (const r of results) {
      console.log(
        `${r.slug}: category=${r.category} system=${r.system ?? "none"} edition=${r.edition ?? "none"} book=${r.defaultBook ?? "none"} (${r.signals.join(", ")})`,
      );
    }
    return;
  }
  console.log(`Classified ${results.length} archive pages.`);
  console.log(`By category: ${JSON.stringify(byCategory)}`);
  console.log(`By system:   ${JSON.stringify(bySystem)}`);
  printAccuracyReport(results);
}

function runClassifyMode(slugs, opts, lexicon) {
  const results = [];
  const byCategory = {};
  const bySystem = {};

  for (const slug of slugs) {
    const cls = classifySingleSlug(slug, opts, lexicon);
    if (!cls) {
      console.error(`Missing archive file for slug: ${slug}`);
      return 1;
    }
    results.push(cls);
    byCategory[cls.category] = (byCategory[cls.category] ?? 0) + 1;
    const sysKey = cls.system ?? "none";
    bySystem[sysKey] = (bySystem[sysKey] ?? 0) + 1;
  }
  printClassificationOutput(results, byCategory, bySystem, opts);
  return 0;
}

function summarizeBenchmark(pipelineResult, pageStats) {
  const recalls = pipelineResult.metrics.map((m) => m.recall);
  const avgRecall = recalls.length
    ? recalls.reduce((a, b) => a + b, 0) / recalls.length
    : 1;
  const minRecall = recalls.length ? Math.min(...recalls) : 1;
  const leaks = pipelineResult.planned.filter(
    (p) => p.artifacts.length > 0,
  ).length;
  const numDrifts = pipelineResult.metrics.filter(
    (m) => m.changedNumbers.length > 0,
  ).length;
  const negDrifts = pipelineResult.metrics.filter(
    (m) => m.changedNegations.length > 0,
  ).length;

  console.log(
    `Benchmark summary: pages=${pageStats.parsed} emitted=${pipelineResult.planned.length} pending=${pageStats.pending} skipped=${pageStats.skipped} quarantined=${pipelineResult.quarantined.length}`,
  );
  console.log(
    `Validation: errors=${pipelineResult.errors.length} warnings=${pipelineResult.warnings.length} markupLeaks=${leaks}`,
  );
  console.log(
    `Token conservation: avgRecall=${(avgRecall * 100).toFixed(2)}% minRecall=${(minRecall * 100).toFixed(2)}% numberDrifts=${numDrifts} negationDrifts=${negDrifts}`,
  );
  for (const err of pipelineResult.errors.slice(0, 20)) {
    console.error(`  ERROR: ${err}`);
  }
  for (const w of pipelineResult.warnings.slice(0, 15)) {
    console.log(`  WARN:  ${w}`);
  }
  for (const q of pipelineResult.quarantined.slice(0, 15)) {
    console.log(`  QUARANTINE: ${JSON.stringify(q)}`);
  }
}

function orderSlugsNonOldFirst(slugs) {
  return [...slugs].sort((a, b) => {
    const aOld = a.startsWith("old-") ? 1 : 0;
    const bOld = b.startsWith("old-") ? 1 : 0;
    return aOld - bOld || a.localeCompare(b);
  });
}

function logSmallBatchStatus(state, message) {
  if (!state.opts.quiet && state.totalSlugs <= 5) {
    console.log(message);
  }
}

function resolveCategoryParser(slug, cls, state) {
  if (SKIPPED_CATEGORIES.has(cls.category)) {
    state.pageStats.skipped++;
    logSmallBatchStatus(state, `[${slug}] skipped (${cls.category})`);
    return null;
  }
  const parser = Object.hasOwn(CATEGORY_PARSERS, cls.category)
    ? CATEGORY_PARSERS[cls.category]
    : null;
  if (!parser) {
    state.pageStats.pending++;
    logSmallBatchStatus(
      state,
      `[${slug}] parser-pending (category=${cls.category}, system=${cls.system ?? "none"}, book=${cls.defaultBook ?? "none"})`,
    );
    return null;
  }
  return parser;
}

function inferBatchCollisionType(parts) {
  const dirs = [
    "talents",
    "feats",
    "magic-items",
    "articles",
    "classes",
    "class-features",
    "class-traits",
    "archetypes",
    "archetype-features",
    "casting-traditions",
    "spheres",
  ];
  return dirs.find((dir) => parts.includes(dir)) ?? "entry";
}

function buildItemCollisionKey(item) {
  const parts = item.relPath.split("/");
  const book = parts[0] ?? "";
  const system = parts[1] ?? "";
  const entryType = inferBatchCollisionType(parts);
  const edition = item.frontmatter?.edition ?? "";
  const id = item.frontmatter?.id ?? "";
  return `${book}:${system}:${entryType}:${edition}:${id}`;
}

function disambiguateBatchTalent(item, parts, state) {
  const [book = "", sys = ""] = parts;
  const ed = item.frontmatter?.edition ?? "";
  const id = item.frontmatter?.id ?? "";
  const tKey = `${book}:${sys}:${ed}:${id}`;
  const prevSphere = state.seenTalentKeys.get(tKey);
  const sphereIdx = parts.indexOf("spheres");
  const sphereId = sphereIdx >= 0 ? parts[sphereIdx + 1] : "";
  if (prevSphere && prevSphere !== sphereId && sphereId) {
    const nextId = `${id}-${sphereId}`;
    const nextRelPath = item.relPath.replace(
      `/talents/${id}.md`,
      `/talents/${nextId}.md`,
    );
    return {
      ...item,
      relPath: nextRelPath,
      frontmatter: { ...item.frontmatter, id: nextId },
    };
  }
  state.seenTalentKeys.set(tKey, sphereId);
  return item;
}

function disambiguateCategoryCollision(prev, item) {
  const prevCat = prev.frontmatter?.category;
  const nextCat = item.frontmatter?.category;
  if (!prevCat || !nextCat || prevCat === nextCat) return false;
  const suffix = String(nextCat).replace(/-special-ability$/, "");
  const nextId = `${item.frontmatter.id}-${suffix}`;
  const dir = item.relPath.slice(0, item.relPath.lastIndexOf("/"));
  item.frontmatter.id = nextId;
  item.relPath = `${dir}/${nextId}.md`;
  return true;
}

function mergeDuplicateTags(prev, item) {
  const prevTags = prev.frontmatter?.tags;
  const nextTags = item.frontmatter?.tags;
  if (!Array.isArray(prevTags) || !Array.isArray(nextTags)) return;
  prev.frontmatter.tags = [...new Set([...prevTags, ...nextTags])].sort();
}

function mergeOrDisambiguateDuplicate(prev, item) {
  if (disambiguateCategoryCollision(prev, item)) return true;
  mergeDuplicateTags(prev, item);
  return false;
}

function acceptBatchItem(slug, rawItem, state) {
  if (slug.startsWith("old-") && state.seenPaths.has(rawItem.relPath)) return;
  const parts = rawItem.relPath.split("/");
  const item = parts.includes("talents")
    ? disambiguateBatchTalent(rawItem, parts, state)
    : rawItem;
  if (state.seenPaths.has(item.relPath)) return;
  const prev = state.seenKeys.get(buildItemCollisionKey(item));
  if (prev && !mergeOrDisambiguateDuplicate(prev, item)) return;
  const finalKey = buildItemCollisionKey(item);
  if (state.seenPaths.has(item.relPath) || state.seenKeys.has(finalKey)) return;
  state.seenPaths.add(item.relPath);
  state.seenKeys.set(finalKey, item);
  state.planned.push(item);
}

function appendParsedItems(slug, parsed, state) {
  for (const rawItem of parsed.items) {
    const itemWithSource = rawItem.sourceSlug
      ? rawItem
      : { ...rawItem, sourceSlug: slug };
    acceptBatchItem(slug, itemWithSource, state);
  }
  for (const q of parsed.quarantined) {
    state.quarantined.push(
      q && typeof q === "object" && !q.sourceSlug
        ? { ...q, sourceSlug: slug }
        : q,
    );
  }
}

function recordBatchClassItem(item, batchClasses) {
  const [book = "", sys = "", kind = ""] = item.relPath.split("/");
  const id = item.frontmatter?.id;
  if (!id) return;
  const name = item.frontmatter?.name ?? id;
  if (kind === "classes") {
    batchClasses.classes.push({ id, name, system: sys, book });
  } else if (kind === "class-features" && item.frontmatter?.className) {
    batchClasses.features.push({
      className: item.frontmatter.className,
      id,
      name,
    });
  }
}

function collectBatchClassItems(parsedItems, batchClasses) {
  for (const item of parsedItems) {
    recordBatchClassItem(item, batchClasses);
  }
}

function classifyBatchSlug(slug, state) {
  const { opts, lexicon } = state;
  const filePath = path.join(opts.archiveDir, `${slug}.txt`);
  if (!fs.existsSync(filePath)) {
    state.missingFiles.push(filePath);
    if (!opts.quiet) console.error(`Missing archive file: ${filePath}`);
    return null;
  }
  const rawText = fs.readFileSync(filePath, "utf8");
  const cls = classifyArchivePage({
    slug,
    rawText,
    lexicon,
    contentDir: opts.contentDir,
  });
  return { slug, rawText, cls };
}

function orderBatchEntries(entries) {
  return [...entries].sort((a, b) => {
    const aCls = a.cls.category === "class" ? 0 : 1;
    const bCls = b.cls.category === "class" ? 0 : 1;
    return aCls - bCls;
  });
}

function processPreparedEntry(entry, state) {
  const { slug, rawText, cls } = entry;
  const { opts, lexicon, linkResolver } = state;
  if (opts.category && cls.category !== opts.category) return;
  const parser = resolveCategoryParser(slug, cls, state);
  if (!parser) return;

  state.pageStats.parsed++;
  const parsed = parser({
    slug,
    rawText,
    classification: cls,
    lexicon,
    contentDir: opts.contentDir,
    linkResolver,
    extraClasses: state.batchClasses,
  });
  if (cls.category === "class") {
    collectBatchClassItems(parsed.items, state.batchClasses);
  }
  appendParsedItems(slug, parsed, state);
}

function printShortRunReport(pipelineResult, opts) {
  for (const item of pipelineResult.planned) {
    const recallStr = item.diff
      ? ` recall=${(item.diff.recall * 100).toFixed(1)}%`
      : "";
    console.log(
      `[${item.relPath}] ok=${item.artifacts.length === 0}${recallStr}`,
    );
  }
  console.log(
    `Done (${opts.write ? "write" : "dry-run"}): planned=${pipelineResult.planned.length} written=${pipelineResult.written} unchanged=${pipelineResult.unchanged} errors=${pipelineResult.errors.length}`,
  );
}

function snapshotPlannedContents(planned, contentDir) {
  const existing = new Map();
  for (const item of planned) {
    const targetPath = contentDir
      ? path.join(contentDir, item.relPath)
      : path.resolve(item.relPath);
    existing.set(
      item.relPath,
      fs.existsSync(targetPath) ? fs.readFileSync(targetPath, "utf8") : null,
    );
  }
  return existing;
}

function partitionPlannedChanges(planned, preExisting) {
  const createdPaths = [];
  const updatedPaths = [];
  const unchangedPaths = [];
  for (const item of planned) {
    const prev = preExisting.get(item.relPath);
    if (prev === null) createdPaths.push(item.relPath);
    else if (prev !== item.content) updatedPaths.push(item.relPath);
    else unchangedPaths.push(item.relPath);
  }
  return { createdPaths, updatedPaths, unchangedPaths };
}

/**
 * Execute classification, parsing, collision disambiguation, and pipeline
 * validation/persistence across a list of archive slugs.
 * @param {string[]} slugs
 * @param {{ archiveDir: string, contentDir: string, write?: boolean, category?: string | null, quiet?: boolean }} opts
 * @param {ReturnType<typeof loadBookLexicon>} [lexicon]
 */
export function executeConversionForSlugs(
  slugs,
  opts,
  lexicon = loadBookLexicon(opts.contentDir),
) {
  const state = {
    opts,
    lexicon,
    linkResolver: buildRepoLinkResolver(opts.contentDir),
    seenPaths: new Set(),
    seenKeys: new Map(),
    seenTalentKeys: new Map(),
    batchClasses: { classes: [], features: [] },
    planned: [],
    quarantined: [],
    missingFiles: [],
    pageStats: { parsed: 0, pending: 0, skipped: 0 },
    totalSlugs: slugs.length,
  };
  const prepared = [];
  for (const slug of orderSlugsNonOldFirst(slugs)) {
    const entry = classifyBatchSlug(slug, state);
    if (!entry) {
      return {
        missingFiles: state.missingFiles,
        pipelineResult: null,
        pageStats: state.pageStats,
        createdPaths: [],
        updatedPaths: [],
        unchangedPaths: [],
      };
    }
    prepared.push(entry);
  }
  for (const entry of orderBatchEntries(prepared)) {
    processPreparedEntry(entry, state);
  }
  const preExisting = snapshotPlannedContents(state.planned, opts.contentDir);
  const pipelineResult = runConversionPipeline(state.planned, {
    write: opts.write,
    contentDir: opts.contentDir,
    quarantined: state.quarantined,
  });
  const diffSummary = partitionPlannedChanges(
    pipelineResult.planned,
    preExisting,
  );
  return {
    missingFiles: [],
    pipelineResult,
    pageStats: state.pageStats,
    ...diffSummary,
  };
}

function runConvertMode(slugs, opts, lexicon) {
  const { missingFiles, pipelineResult, pageStats } = executeConversionForSlugs(
    slugs,
    opts,
    lexicon,
  );
  if (missingFiles.length > 0 || !pipelineResult) return 1;

  if (opts.benchmark || opts.verify || pipelineResult.planned.length > 3) {
    summarizeBenchmark(pipelineResult, pageStats);
  } else {
    printShortRunReport(pipelineResult, opts);
  }

  const passed =
    pipelineResult.ok || (!opts.strict && pipelineResult.errors.length === 0);
  return passed ? 0 : 1;
}

/** Parse CLI flags into structured converter options. */
export function parseCli(argv, env = process.env) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      page: { type: "string", multiple: true },
      category: { type: "string" },
      since: { type: "string" },
      classify: { type: "boolean", default: false },
      all: { type: "boolean", default: false },
      "archive-dir": { type: "string" },
      "content-dir": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      verify: { type: "boolean", default: false },
      benchmark: { type: "boolean", default: false },
      strict: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });

  const explicitPages = [
    ...(values.page ?? []).flatMap((p) => p.split(",").map((s) => s.trim())),
    ...positionals,
  ]
    .filter(Boolean)
    .map((s) => s.replace(/\.txt$/i, ""));

  return {
    pages: explicitPages,
    category: values.category ?? null,
    since: values.since ?? null,
    classify: values.classify,
    all: values.all,
    archiveDir: resolveArchiveLocations(values["archive-dir"], env).archiveDir,
    contentDir: path.resolve(values["content-dir"] ?? DEFAULT_CONTENT_DIR),
    write: values.write && !values["dry-run"],
    verify: values.verify,
    benchmark: values.benchmark,
    strict: values.strict,
    json: values.json,
  };
}

function selectTargetSlugs(opts) {
  if (opts.since) return listChangedSlugsSince(opts.archiveDir, opts.since);
  if (opts.all || (opts.category && opts.pages.length === 0)) {
    return listArchiveSlugs(opts.archiveDir);
  }
  return opts.pages;
}

/** Execute the CLI workflow and return a process exit code. */
export function runCli(argv) {
  const opts = parseCli(argv);
  const slugs = selectTargetSlugs(opts);
  if (slugs.length === 0) {
    console.error(
      "Usage: convert-wikidot.mjs (--page <slug> | --category <cat> | --since <ref> | --classify [<slug> | --all])",
    );
    return 1;
  }
  const lexicon = loadBookLexicon(opts.contentDir);
  return opts.classify
    ? runClassifyMode(slugs, opts, lexicon)
    : runConvertMode(slugs, opts, lexicon);
}
