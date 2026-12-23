#!/usr/bin/env node
/**
 * Incremental rolling sync from `spheresofpower-wikidot-archive` into `src/content/`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  classifySingleSlug,
  DEFAULT_CONTENT_DIR,
  executeConversionForSlugs,
  listChangedSlugsSince,
  resolveArchiveLocations,
} from "./converter/core/cli.mjs";
import { loadBookLexicon } from "./converter/core/lexicon.mjs";
import {
  parseArchiveHeader,
  stripWikidotColor,
} from "./converter/core/markup.mjs";
import {
  computeLiveHref,
  DEFAULT_QUEUE_FILE,
  readImportQueue,
  upsertQueueEntries,
  writeImportQueue,
} from "./lib/import-queue.mjs";
import { requiresEntrySummary } from "./lib/import-queue-guards.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_STATE_FILE = path.join(REPO_ROOT, "docs/wikidot-sync-state.json");
const DEFAULT_ARCHIVE_REPO_NAME =
  "TaylorTurnerIT/spheresofpower-wikidot-archive";
const COLLAPSIBLE_LIST_THRESHOLD = 15;

function shortSha(sha) {
  return sha ? String(sha).slice(0, 7) : "unknown";
}

function escapeCell(value) {
  return String(value ?? "-")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

function runGit(archiveRepo, args) {
  return execFileSync("git", ["-C", archiveRepo, ...args], {
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}

function readArchiveGitState(archiveRepo) {
  if (!fs.existsSync(archiveRepo)) {
    throw new Error(`Archive repository not found: ${archiveRepo}`);
  }
  const archiveHead = runGit(archiveRepo, ["rev-parse", "HEAD"]);
  const archiveHeadDate = runGit(archiveRepo, [
    "show",
    "-s",
    "--format=%cI",
    "HEAD",
  ]);
  return { archiveHead, archiveHeadDate };
}

function resolveCommitSha(archiveRepo, ref) {
  try {
    return runGit(archiveRepo, ["rev-parse", "--verify", `${ref}^{commit}`]);
  } catch {
    throw new Error(
      `Unknown archive --since revision "${ref}" in ${archiveRepo} (missing commit or shallow clone).`,
    );
  }
}

function readSyncState(stateFile) {
  if (!fs.existsSync(stateFile)) return null;
  return JSON.parse(fs.readFileSync(stateFile, "utf8"));
}

function writeSyncState(stateFile, nextState) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(
    stateFile,
    `${JSON.stringify(nextState, null, 2)}\n`,
    "utf8",
  );
}

function classifyChangedPages(slugs, archiveDir, contentDir, lexicon) {
  const inScope = [];
  const skippedMeta = [];
  const skippedOutOfScope = [];
  const missingErrors = [];

  for (const slug of slugs) {
    const cls = classifySingleSlug(slug, { archiveDir, contentDir }, lexicon);
    if (!cls) {
      missingErrors.push(`Missing archive file for changed slug: ${slug}`);
    } else if (cls.category === "meta") {
      skippedMeta.push(cls);
    } else if (cls.category === "out-of-scope") {
      skippedOutOfScope.push(cls);
    } else {
      inScope.push(cls);
    }
  }
  return { inScope, skippedMeta, skippedOutOfScope, missingErrors };
}

function formatCollapsibleList(heading, lines, label) {
  if (lines.length === 0) return [];
  const out = [`### ${heading} (${lines.length})`, ""];
  if (lines.length <= COLLAPSIBLE_LIST_THRESHOLD) {
    out.push(...lines, "");
    return out;
  }
  out.push(
    "<details>",
    `<summary>Show ${lines.length} ${label}</summary>`,
    "",
    ...lines,
    "",
    "</details>",
    "",
  );
  return out;
}

function pickField(entry, keys, fallback = "-") {
  return keys.map((key) => entry[key]).find((val) => val != null) ?? fallback;
}

function formatQuarantineRows(quarantined) {
  if (quarantined.length === 0) return [];
  const rows = [
    `### Quarantined Entries (${quarantined.length})`,
    "",
    "| Slug | Name / Title | Reason |",
    "| --- | --- | --- |",
  ];
  for (const q of quarantined) {
    const slug = pickField(q, ["slug", "classId", "featureId"]);
    const name = pickField(q, ["name", "title", "rawTitle", "kind"]);
    const reason = pickField(q, ["reason", "warning"], "Unresolved source");
    rows.push(
      `| ${escapeCell(slug)} | ${escapeCell(name)} | ${escapeCell(reason)} |`,
    );
  }
  rows.push("");
  return rows;
}

function formatErrorRows(errors) {
  if (errors.length === 0) return [];
  const rows = [
    `### Errors (${errors.length})`,
    "",
    "| # | Error |",
    "| --- | --- |",
  ];
  errors.forEach((err, index) => {
    rows.push(`| ${index + 1} | ${escapeCell(err)} |`);
  });
  rows.push("");
  return rows;
}

function formatStatusLine(report) {
  if (report.errors.length > 0) return "Failed";
  if (report.upToDate) {
    return `Already up to date at \`${shortSha(report.archiveHead)}\``;
  }
  return "Succeeded";
}

function formatRollingSummary(report) {
  const range = `\`${shortSha(report.sinceSha)}..${shortSha(report.archiveHead)}\``;
  const mode = report.write ? "write" : "dry-run";
  const lines = [
    "## Rolling Wikidot Content Sync",
    "",
    `- **Status:** ${formatStatusLine(report)}`,
    `- **Archive range:** ${range}`,
    `- **Mode:** \`${mode}\``,
    `- **Watermark updated:** ${report.stateUpdated ? "yes" : "no"}`,
    ...(report.queueEnabled
      ? [
          `- **Import queue updated:** ${report.queueUpdated ? `yes (${report.queuedSlugs.length} queued)` : "no"}`,
        ]
      : []),
    `- **Changed archive pages:** ${report.changedPages} (${report.inScope.length} in-scope, ${report.skippedOutOfScope.length} out-of-scope, ${report.skippedMeta.length} meta)`,
  ];

  if (!report.upToDate) {
    lines.push(
      `- **Files:** ${report.createdPaths.length} created, ${report.updatedPaths.length} updated, ${report.unchanged} unchanged (${report.written} written to disk)`,
    );
  }
  lines.push("");

  const writtenOrPlanned = [...report.createdPaths, ...report.updatedPaths].map(
    (relPath) => `- \`${relPath}\``,
  );
  lines.push(
    ...formatCollapsibleList(
      report.write ? "Written Files" : "Planned File Changes",
      writtenOrPlanned,
      "files",
    ),
  );

  lines.push(
    ...formatCollapsibleList(
      "Queued Pages",
      report.queuedSlugs.map((slug) => `- \`${slug}\``),
      "pages",
    ),
  );
  lines.push(
    ...formatCollapsibleList(
      "Missing LLM Summaries",
      (report.missingSummaries ?? []).map((relPath) => `- \`${relPath}\``),
      "files",
    ),
  );
  const skippedLines = [
    ...report.skippedOutOfScope.map((p) => `- \`${p.slug}\` (out-of-scope)`),
    ...report.skippedMeta.map((p) => `- \`${p.slug}\` (meta)`),
  ];
  lines.push(...formatCollapsibleList("Skipped Pages", skippedLines, "pages"));
  lines.push(...formatQuarantineRows(report.quarantined));
  lines.push(...formatErrorRows(report.errors));
  return `${lines.join("\n").trimEnd()}\n`;
}

function writeSummaryIfRequested(summaryOut, summaryMarkdown) {
  if (!summaryOut) return;
  fs.mkdirSync(path.dirname(summaryOut), { recursive: true });
  fs.writeFileSync(summaryOut, summaryMarkdown, "utf8");
}

function buildEmptyReport(base) {
  return {
    ...base,
    ok: false,
    exitCode: 1,
    upToDate: false,
    sinceSha: base.requestedSince ?? "",
    archiveHead: "",
    archiveHeadDate: "",
    stateUpdated: false,
    queueEnabled: Boolean(base.queueEnabled),
    queueUpdated: false,
    queuedSlugs: [],
    missingSummaries: [],
    changedPages: 0,
    inScope: [],
    skippedMeta: [],
    skippedOutOfScope: [],
    plannedCount: 0,
    createdPaths: [],
    updatedPaths: [],
    unchanged: 0,
    written: 0,
    warnings: [],
    quarantined: [],
    errors: [],
    summaryMarkdown: "",
  };
}

function finalizeReport(report, summaryOut) {
  report.ok = report.errors.length === 0;
  report.exitCode = report.ok ? 0 : 1;
  report.summaryMarkdown = formatRollingSummary(report);
  writeSummaryIfRequested(summaryOut, report.summaryMarkdown);
  return report;
}

function findMissingSummaryPaths(items, changedPaths) {
  const changedSet = new Set(changedPaths);
  return [
    ...new Set(
      items
        .filter((item) => {
          if (!changedSet.has(item.relPath)) return false;
          const contentPath = toContentRelPath(item.relPath);
          const summary = item.frontmatter?.summary;
          return (
            requiresEntrySummary(contentPath) &&
            !(typeof summary === "string" && summary.trim())
          );
        })
        .map((item) => toContentRelPath(item.relPath)),
    ),
  ].sort();
}

function applyConversionOutcome(report, conversion, missingErrors) {
  const missingFileErrors = conversion.missingFiles.map(
    (f) => `Missing archive file: ${f}`,
  );
  const pipeline = conversion.pipelineResult ?? {
    planned: [],
    written: 0,
    warnings: [],
    quarantined: [],
    errors: [],
  };
  report.plannedCount = pipeline.planned.length;
  report.createdPaths = conversion.createdPaths;
  report.updatedPaths = conversion.updatedPaths;
  report.unchanged = conversion.unchangedPaths.length;
  report.written = pipeline.written;
  report.warnings = pipeline.warnings;
  report.quarantined = pipeline.quarantined;
  report.missingSummaries = findMissingSummaryPaths(pipeline.planned, [
    ...conversion.createdPaths,
    ...conversion.updatedPaths,
  ]);
  report.errors = [...missingErrors, ...missingFileErrors, ...pipeline.errors];
}

function toContentRelPath(relPath) {
  const clean = String(relPath ?? "").replaceAll("\\", "/");
  if (clean.startsWith("sites/spheres/src/content/")) return clean;
  if (clean.startsWith("src/content/")) {
    return `sites/spheres/${clean}`;
  }
  return `sites/spheres/src/content/${clean}`;
}

function readArchiveTitle(archiveDir, slug, fallbackName) {
  const filePath = path.join(archiveDir, `${slug}.txt`);
  if (!fs.existsSync(filePath)) return fallbackName || slug;
  const header = parseArchiveHeader(fs.readFileSync(filePath, "utf8"));
  const cleaned = stripWikidotColor(header.title ?? "").trim();
  return cleaned || fallbackName || slug;
}

function extractWarningRelPath(warning) {
  const match = String(warning ?? "").match(/^\[([^\]]+)\]/);
  return match ? match[1] : null;
}

function buildPageMetrics(pageItems, warnings, quarantined, slug) {
  const diffs = pageItems.map((item) => item.diff).filter(Boolean);
  const recall =
    diffs.length > 0 ? Math.min(...diffs.map((diff) => diff.recall)) : 1;
  const changedNumbers = [
    ...new Set(diffs.flatMap((diff) => diff.changedNumbers ?? [])),
  ];
  const changedNegations = [
    ...new Set(diffs.flatMap((diff) => diff.changedNegations ?? [])),
  ];
  const relSet = new Set(pageItems.map((item) => item.relPath));
  const pageWarnings = warnings.filter((warning) =>
    relSet.has(extractWarningRelPath(warning)),
  );
  const quarantinedCount = quarantined.filter(
    (entry) => entry && (entry.sourceSlug === slug || entry.slug === slug),
  ).length;
  return {
    recall,
    changedNumbers,
    changedNegations,
    warnings: pageWarnings,
    quarantinedCount,
  };
}

function groupPlannedBySlug(planned) {
  const bySlug = new Map();
  for (const item of planned) {
    const key = item.sourceSlug;
    if (!key) continue;
    const list = bySlug.get(key);
    if (list) list.push(item);
    else bySlug.set(key, [item]);
  }
  return bySlug;
}

function resolvePageArchetypeClass(pageItems) {
  for (const item of pageItems) {
    const clsName = item.frontmatter?.className;
    if (clsName) return clsName;
  }
  return null;
}

function resolvePageMetadata(cls, pageItems, files) {
  const firstFm = pageItems[0]?.frontmatter ?? {};
  const firstFile = files[0] ?? "";
  return {
    bookSlug: cls.defaultBook ?? (firstFile.split("/")[2] || null),
    edition: cls.edition ?? firstFm.edition ?? null,
    fallbackName: firstFm.name,
    className: resolvePageArchetypeClass(pageItems),
  };
}

function buildQueueEntryForPage(cls, pageItems, ctx) {
  const { conversion, archiveDir, archiveHead, archiveHeadDate } = ctx;
  const changedSet = new Set([
    ...conversion.createdPaths,
    ...conversion.updatedPaths,
  ]);
  const changedPageItems = pageItems.filter((item) =>
    changedSet.has(item.relPath),
  );
  if (changedPageItems.length === 0) {
    return null;
  }

  const existedSet = new Set([
    ...conversion.updatedPaths,
    ...conversion.unchangedPaths,
  ]);
  const changeType = pageItems.some((item) => existedSet.has(item.relPath))
    ? "updated"
    : "new";
  const files = [
    ...new Set(changedPageItems.map((item) => toContentRelPath(item.relPath))),
  ].sort();
  const missingSummaries = findMissingSummaryPaths(
    changedPageItems,
    changedSet,
  );
  const meta = resolvePageMetadata(cls, pageItems, files);
  const pipeline = conversion.pipelineResult ?? {
    warnings: [],
    quarantined: [],
  };

  return {
    slug: cls.slug,
    title: readArchiveTitle(archiveDir, cls.slug, meta.fallbackName),
    category: cls.category,
    system: cls.system ?? null,
    edition: meta.edition,
    bookSlug: meta.bookSlug,
    changeType,
    status: "pending",
    queuedAt: archiveHeadDate || new Date().toISOString(),
    archiveSha: archiveHead,
    wikidotUrl: `https://spheresofpower.wikidot.com/${cls.slug}`,
    files,
    ...(missingSummaries.length > 0 ? { missingSummaries } : {}),
    liveHref: computeLiveHref({
      category: cls.category,
      system: cls.system,
      slug: cls.slug,
      files,
      className: meta.className,
    }),
    metrics: buildPageMetrics(
      changedPageItems,
      pipeline.warnings,
      pipeline.quarantined,
      cls.slug,
    ),
  };
}

function updateImportQueueIfRequested(ctx, classified, conversion) {
  const { queueFile, report, archiveDir, archiveHead, archiveHeadDate } = ctx;
  if (!queueFile) return;

  const bySlug = groupPlannedBySlug(conversion.pipelineResult?.planned ?? []);
  const entries = [];
  for (const cls of classified.inScope) {
    const pageItems = bySlug.get(cls.slug) ?? [];
    const entry = buildQueueEntryForPage(cls, pageItems, {
      conversion,
      archiveDir,
      archiveHead,
      archiveHeadDate,
    });
    if (entry) entries.push(entry);
  }
  if (entries.length === 0) return;

  const currentQueue = readImportQueue(queueFile);
  const nextQueue = upsertQueueEntries(currentQueue, entries, {
    archiveHead,
    updatedAt: archiveHeadDate || new Date().toISOString(),
  });
  writeImportQueue(queueFile, nextQueue);
  report.queueUpdated = true;
  report.queuedSlugs = entries.map((entry) => entry.slug);
  report.missingSummaries = [
    ...new Set(entries.flatMap((entry) => entry.missingSummaries ?? [])),
  ].sort();
}

function executeRollingSyncCore(ctx) {
  const { report, archiveDir, archiveRepo, contentDir, stateFile, write } = ctx;
  const { archiveHead, archiveHeadDate } = readArchiveGitState(archiveRepo);
  report.archiveHead = archiveHead;
  report.archiveHeadDate = archiveHeadDate;

  if (!ctx.requestedSince) {
    throw new Error(
      `Missing --since SHA and no lastSyncedSha found in ${stateFile}.`,
    );
  }
  const sinceSha = resolveCommitSha(archiveRepo, ctx.requestedSince);
  report.sinceSha = sinceSha;

  if (sinceSha === archiveHead) {
    report.upToDate = true;
    return;
  }

  const changedSlugs = listChangedSlugsSince(archiveDir, sinceSha);
  report.changedPages = changedSlugs.length;

  const lexicon = loadBookLexicon(contentDir);
  const classified = classifyChangedPages(
    changedSlugs,
    archiveDir,
    contentDir,
    lexicon,
  );
  report.inScope = classified.inScope;
  report.skippedMeta = classified.skippedMeta;
  report.skippedOutOfScope = classified.skippedOutOfScope;

  const conversion = executeConversionForSlugs(
    classified.inScope.map((item) => item.slug),
    { archiveDir, contentDir, write, quiet: true },
    lexicon,
  );
  applyConversionOutcome(report, conversion, classified.missingErrors);

  if (report.errors.length === 0 && write) {
    updateImportQueueIfRequested(
      { ...ctx, archiveHead, archiveHeadDate },
      classified,
      conversion,
    );
    writeSyncState(stateFile, {
      archiveRepo: ctx.state?.archiveRepo ?? DEFAULT_ARCHIVE_REPO_NAME,
      lastSyncedSha: archiveHead,
      lastSyncedAt: archiveHeadDate,
    });
    report.stateUpdated = true;
  }
}

/**
 * Run incremental Wikidot archive sync and optional state/summary persistence.
 * @param {{ archiveDir?: string, since?: string, stateFile?: string, queueFile?: string, queue?: boolean, contentDir?: string, write?: boolean, summaryOut?: string }} [rawOpts]
 */
export function runRollingSync(rawOpts = {}) {
  const { archiveDir, archiveRepo } = resolveArchiveLocations(
    rawOpts.archiveDir,
  );
  const stateFile = path.resolve(rawOpts.stateFile ?? DEFAULT_STATE_FILE);
  const queueFile = rawOpts.queueFile
    ? path.resolve(rawOpts.queueFile)
    : rawOpts.queue
      ? DEFAULT_QUEUE_FILE
      : null;
  const contentDir = path.resolve(rawOpts.contentDir ?? DEFAULT_CONTENT_DIR);
  const write = Boolean(rawOpts.write);
  const summaryOut = rawOpts.summaryOut
    ? path.resolve(rawOpts.summaryOut)
    : null;
  const state = readSyncState(stateFile);
  const requestedSince = rawOpts.since
    ? String(rawOpts.since).trim()
    : state?.lastSyncedSha;

  const report = buildEmptyReport({
    write,
    archiveRepo,
    archiveDir,
    requestedSince,
    queueEnabled: Boolean(queueFile),
  });

  try {
    executeRollingSyncCore({
      report,
      archiveDir,
      archiveRepo,
      contentDir,
      stateFile,
      queueFile,
      state,
      requestedSince,
      write,
    });
  } catch (err) {
    report.errors.push(err instanceof Error ? err.message : String(err));
  }

  return finalizeReport(report, summaryOut);
}

/** Parse CLI arguments for `sync-wikidot-rolling.mjs`. */
export function parseSyncCli(argv) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      "archive-dir": { type: "string" },
      since: { type: "string" },
      "state-file": { type: "string" },
      "queue-file": { type: "string" },
      queue: { type: "boolean", default: false },
      "content-dir": { type: "string" },
      write: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "summary-out": { type: "string" },
      json: { type: "boolean", default: false },
    },
  });

  const queueFile =
    values["queue-file"] ?? (values.queue ? DEFAULT_QUEUE_FILE : undefined);

  return {
    archiveDir: values["archive-dir"],
    since: values.since?.trim() || undefined,
    stateFile: values["state-file"] ?? DEFAULT_STATE_FILE,
    queueFile,
    contentDir: values["content-dir"] ?? DEFAULT_CONTENT_DIR,
    write: Boolean(values.write) && !values["dry-run"],
    summaryOut: values["summary-out"],
    json: Boolean(values.json),
  };
}

function main() {
  const opts = parseSyncCli(process.argv.slice(2));
  const report = runRollingSync(opts);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    process.stdout.write(report.summaryMarkdown);
  }
  process.exit(report.exitCode);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
