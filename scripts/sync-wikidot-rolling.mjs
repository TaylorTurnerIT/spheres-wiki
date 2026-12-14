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
  report.errors = [...missingErrors, ...missingFileErrors, ...pipeline.errors];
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
 * @param {{ archiveDir?: string, since?: string, stateFile?: string, contentDir?: string, write?: boolean, summaryOut?: string }} [rawOpts]
 */
export function runRollingSync(rawOpts = {}) {
  const { archiveDir, archiveRepo } = resolveArchiveLocations(
    rawOpts.archiveDir,
  );
  const stateFile = path.resolve(rawOpts.stateFile ?? DEFAULT_STATE_FILE);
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
  });

  try {
    executeRollingSyncCore({
      report,
      archiveDir,
      archiveRepo,
      contentDir,
      stateFile,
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
      "content-dir": { type: "string" },
      write: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "summary-out": { type: "string" },
      json: { type: "boolean", default: false },
    },
  });

  return {
    archiveDir: values["archive-dir"],
    since: values.since?.trim() || undefined,
    stateFile: values["state-file"] ?? DEFAULT_STATE_FILE,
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
