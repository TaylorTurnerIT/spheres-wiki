#!/usr/bin/env node
/**
 * Review and promotion CLI for the Unverified Imports queue (`docs/import-queue.json`).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  createEmptyQueue,
  DEFAULT_QUEUE_FILE,
  readImportQueue,
  removeQueueEntries,
  updateQueueEntryStatus,
  writeImportQueue,
} from "./lib/import-queue.mjs";
import {
  assertCleanReviewNotes,
  assertSafePromotedEntryPath,
  parseVerificationVerdict,
  upsertMarkdownFrontmatterSummary,
  validatePromotedBookYaml,
  validatePromotedMarkdown,
} from "./lib/import-queue-guards.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_CONTENT_DIR = path.join(REPO_ROOT, "sites/spheres/src/content");
const DEFAULT_STATE_FILE = path.join(REPO_ROOT, "docs/wikidot-sync-state.json");
const DEFAULT_ARCHIVE_REPO = "TaylorTurnerIT/spheresofpower-wikidot-archive";

function assertGitRef(repoDir, ref) {
  try {
    execFileSync(
      "git",
      ["-C", repoDir, "rev-parse", "--verify", `${ref}^{commit}`],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
  } catch {
    throw new Error(`Invalid git ref "${ref}" in repo "${repoDir}".`);
  }
}

const SAFE_BOOK_SLUG_RE = /^[a-z0-9_][a-z0-9_-]*$/;

function assertSafeBookSlug(bookSlug) {
  if (!bookSlug || !SAFE_BOOK_SLUG_RE.test(bookSlug)) {
    throw new Error(`Unsafe book slug "${bookSlug}".`);
  }
}

function resolveSafeContentDest(contentDir, contentRel, label) {
  const cleanRel = String(contentRel ?? "").replaceAll("\\", "/");
  if (
    !cleanRel ||
    cleanRel.startsWith("/") ||
    path.isAbsolute(cleanRel) ||
    cleanRel.split("/").some((seg) => seg === "" || seg === "." || seg === "..")
  ) {
    throw new Error(`Unsafe ${label} path "${contentRel}".`);
  }
  const resolvedBase = path.resolve(contentDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanRel);
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(
      `Refusing to access ${label} outside content directory: "${contentRel}".`,
    );
  }
  return resolvedTarget;
}

function gitShow(repoDir, ref, relPath) {
  try {
    return execFileSync("git", ["-C", repoDir, "show", `${ref}:${relPath}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return null;
  }
}

function splitSlugList(values) {
  return (values ?? [])
    .flatMap((v) => String(v).split(","))
    .map((s) => s.trim())
    .filter(Boolean);
}

function summarizeCounts(items) {
  let pending = 0;
  let needsReview = 0;
  let validated = 0;
  for (const item of items) {
    if (item.status === "pending") pending++;
    else if (item.status === "needs-review") needsReview++;
    else if (item.status === "validated") validated++;
  }
  return { pending, needsReview, validated, total: items.length };
}

function resolveRepoRelPath(repoDir, filePath) {
  const rel = path
    .relative(repoDir, path.resolve(filePath))
    .replaceAll("\\", "/");
  return rel.startsWith("..") ? null : rel;
}

function parseQueueJson(raw) {
  const parsed = JSON.parse(raw);
  return {
    schemaVersion:
      typeof parsed?.schemaVersion === "number" ? parsed.schemaVersion : 1,
    updatedAt: parsed?.updatedAt ?? null,
    archiveHead: parsed?.archiveHead ?? null,
    items: Array.isArray(parsed?.items) ? parsed.items : [],
  };
}

function loadQueueFromRefOrFile({ repoDir, queueRef, queueFile }) {
  if (queueRef) {
    const relQueuePath =
      resolveRepoRelPath(repoDir, queueFile) ?? "docs/import-queue.json";
    const raw = gitShow(repoDir, queueRef, relQueuePath);
    if (raw !== null) return parseQueueJson(raw);
  }
  return fs.existsSync(queueFile)
    ? readImportQueue(queueFile)
    : createEmptyQueue();
}

const CONTENT_PREFIX = "sites/spheres/src/content/";

function toGitAndContentPaths(relPath) {
  const normalized = String(relPath ?? "").replaceAll("\\", "/");
  if (normalized.startsWith(CONTENT_PREFIX)) {
    return {
      contentRel: normalized.slice(CONTENT_PREFIX.length),
      gitPath: normalized,
    };
  }
  const contentRel = normalized.startsWith("src/content/")
    ? normalized.slice("src/content/".length)
    : normalized;
  const gitPath = normalized.startsWith("src/content/")
    ? normalized
    : `${CONTENT_PREFIX}${contentRel}`;
  return { contentRel, gitPath };
}

function maybeCopyBookYaml({
  repoDir,
  queueRef,
  contentDir,
  bookSlug,
  checkedBooks,
  copiedBookYamls,
  dryRun,
}) {
  assertSafeBookSlug(bookSlug);
  if (checkedBooks.has(bookSlug)) return;
  checkedBooks.add(bookSlug);

  const localPath = resolveSafeContentDest(
    contentDir,
    `${bookSlug}/_book.yaml`,
    "_book.yaml",
  );
  if (fs.existsSync(localPath)) return;

  const gitBookPath = `${CONTENT_PREFIX}${bookSlug}/_book.yaml`;
  const rawYaml =
    gitShow(repoDir, queueRef, gitBookPath) ??
    gitShow(repoDir, queueRef, `src/content/${bookSlug}/_book.yaml`);
  if (rawYaml === null) return;
  validatePromotedBookYaml(rawYaml, gitBookPath);

  if (!dryRun) {
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, rawYaml, "utf8");
  }
  copiedBookYamls.push(gitBookPath);
}

function updateStateWatermark(stateFile, targetSha, dryRun) {
  if (!targetSha || dryRun) return false;
  const prev = fs.existsSync(stateFile)
    ? JSON.parse(fs.readFileSync(stateFile, "utf8"))
    : {};
  const next = {
    archiveRepo: prev?.archiveRepo ?? DEFAULT_ARCHIVE_REPO,
    lastSyncedSha: targetSha,
    lastSyncedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return true;
}

function handleListMode(opts) {
  const queue = loadQueueFromRefOrFile({
    repoDir: opts.repoDir,
    queueRef: opts.queueRefExplicit ? opts.queueRef : null,
    queueFile: opts.queueFile,
  });
  const counts = summarizeCounts(queue.items);
  return {
    mode: "list",
    archiveHead: queue.archiveHead,
    updatedAt: queue.updatedAt,
    counts,
    items: queue.items,
  };
}

function handleMarkStatusMode(opts, status, slugs, reviewNotes) {
  if (slugs.length === 0) {
    throw new Error(`No slugs specified for status "${status}".`);
  }
  const cleanNotes =
    reviewNotes !== undefined ? assertCleanReviewNotes(reviewNotes) : undefined;
  let queue = readImportQueue(opts.queueFile);
  for (const slug of slugs) {
    queue = updateQueueEntryStatus(queue, slug, {
      status,
      ...(cleanNotes !== undefined ? { reviewNotes: cleanNotes } : {}),
    });
  }
  if (!opts.dryRun) {
    writeImportQueue(opts.queueFile, queue);
  }
  return {
    mode: status === "needs-review" ? "mark-needs-review" : "mark-validated",
    dryRun: opts.dryRun,
    updatedSlugs: slugs,
    counts: summarizeCounts(queue.items),
  };
}

function mapSummaryKeysToQueueFiles(rawSummaries, existingFiles, slug) {
  const byContentRel = new Map();
  for (const file of existingFiles ?? []) {
    const { contentRel } = toGitAndContentPaths(file);
    byContentRel.set(contentRel, file);
  }
  const resolved = {};
  for (const [rawPath, summary] of Object.entries(rawSummaries ?? {})) {
    const { contentRel } = assertSafePromotedEntryPath(rawPath);
    const canonical = byContentRel.get(contentRel);
    if (!canonical) {
      throw new Error(
        `Verification verdict summary path "${rawPath}" is not in queued files for "${slug}".`,
      );
    }
    resolved[canonical] = summary;
  }
  return resolved;
}

function findEntrySummary(entry, contentRel, gitPath) {
  const map = entry.summaries;
  if (!map || typeof map !== "object") return null;
  if (typeof map[gitPath] === "string") return map[gitPath];
  for (const [key, value] of Object.entries(map)) {
    if (typeof value !== "string") continue;
    if (toGitAndContentPaths(key).contentRel === contentRel) return value;
  }
  return null;
}

function applyVerdictSummariesToDisk(summaries, contentDir, dryRun) {
  let written = 0;
  for (const [relPath, summary] of Object.entries(summaries)) {
    const { contentRel, gitPath } = assertSafePromotedEntryPath(relPath);
    const destPath = resolveSafeContentDest(
      contentDir,
      contentRel,
      "entry file",
    );
    if (!fs.existsSync(destPath)) continue;
    const raw = fs.readFileSync(destPath, "utf8");
    const updated = upsertMarkdownFrontmatterSummary(raw, summary, gitPath);
    if (!dryRun && updated !== raw) {
      fs.writeFileSync(destPath, updated, "utf8");
      written++;
    }
  }
  return written;
}

function handleApplyVerdictMode(opts) {
  const rawJson = fs.readFileSync(opts.applyVerdict, "utf8");
  const verdict = parseVerificationVerdict(rawJson);
  const slug = opts.verdictSlug ?? verdict.slug;
  if (!slug) {
    throw new Error(
      "--apply-verdict requires a slug in the verdict JSON or via --slug <slug>.",
    );
  }
  const queue = readImportQueue(opts.queueFile);
  const existing = queue.items.find((item) => item.slug === slug);
  if (!existing) {
    throw new Error(`Queue item not found for slug "${slug}".`);
  }
  if (verdict.archiveSha && verdict.archiveSha !== existing.archiveSha) {
    throw new Error(
      `Stale verification verdict for "${slug}": expected archiveSha "${existing.archiveSha}", got "${verdict.archiveSha}".`,
    );
  }
  const mappedSummaries = mapSummaryKeysToQueueFiles(
    verdict.summaries,
    existing.files,
    slug,
  );
  const mergedSummaries = {
    ...(existing.summaries ?? {}),
    ...mappedSummaries,
  };
  const coveredContentRels = new Set(
    Object.keys(mergedSummaries).map((p) => toGitAndContentPaths(p).contentRel),
  );
  const remainingMissingSummaries = (existing.missingSummaries ?? []).filter(
    (p) => !coveredContentRels.has(toGitAndContentPaths(p).contentRel),
  );
  if (verdict.verdict === "validated" && remainingMissingSummaries.length > 0) {
    throw new Error(
      `Cannot mark "${slug}" as validated while required summaries are missing: ${remainingMissingSummaries.join(", ")}. Include them in verdict.summaries.`,
    );
  }
  applyVerdictSummariesToDisk(mappedSummaries, opts.contentDir, opts.dryRun);
  const nextQueue = updateQueueEntryStatus(queue, slug, {
    status: verdict.verdict,
    reviewNotes: verdict.notes || null,
    summaries: mergedSummaries,
    missingSummaries: remainingMissingSummaries,
  });
  if (!opts.dryRun) {
    writeImportQueue(opts.queueFile, nextQueue);
  }
  return {
    mode: "apply-verdict",
    dryRun: opts.dryRun,
    updatedSlugs: [slug],
    verdict: verdict.verdict,
    summariesApplied: Object.keys(mappedSummaries).length,
    counts: summarizeCounts(nextQueue.items),
  };
}

function promoteEntryFiles(entry, ctx) {
  const {
    repoDir,
    queueRef,
    contentDir,
    checkedBooks,
    copiedBookYamls,
    promotedFiles,
    dryRun,
  } = ctx;

  for (const rawRel of entry.files ?? []) {
    const { contentRel, gitPath } = assertSafePromotedEntryPath(rawRel);
    const destPath = resolveSafeContentDest(
      contentDir,
      contentRel,
      "entry file",
    );
    const bookSlug = contentRel.split("/")[0] ?? "";
    maybeCopyBookYaml({
      repoDir,
      queueRef,
      contentDir,
      bookSlug,
      checkedBooks,
      copiedBookYamls,
      dryRun,
    });

    let content = gitShow(repoDir, queueRef, gitPath);
    if (content === null) {
      throw new Error(
        `Missing file "${gitPath}" on ref "${queueRef}" for slug "${entry.slug}".`,
      );
    }
    const verdictSummary = findEntrySummary(entry, contentRel, gitPath);
    if (verdictSummary !== null) {
      content = upsertMarkdownFrontmatterSummary(
        content,
        verdictSummary,
        gitPath,
      );
    }
    validatePromotedMarkdown(content, gitPath);
    if (!dryRun) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, content, "utf8");
    }
    promotedFiles.push(gitPath);
  }
}

function resolvePromoteTargets(queue, opts) {
  if (opts.allValidated) {
    return queue.items.filter((item) => item.status === "validated");
  }
  const bySlug = new Map(queue.items.map((item) => [item.slug, item]));
  return opts.promoteSlugs.map((slug) => {
    const entry = bySlug.get(slug);
    if (!entry) {
      throw new Error(
        `Cannot promote unknown slug "${slug}" (not present in queue).`,
      );
    }
    return entry;
  });
}

function maybePruneQueue(queue, promotedSlugs, opts) {
  if (!opts.pruneQueue || promotedSlugs.length === 0 || opts.dryRun) {
    return false;
  }
  writeImportQueue(opts.queueFile, removeQueueEntries(queue, promotedSlugs));
  return true;
}

function resolveTargetStateSha(queue, promotedSlugs, remainingCount, opts) {
  if (opts.advanceStateSha) return opts.advanceStateSha;
  return promotedSlugs.length > 0 && remainingCount === 0
    ? queue.archiveHead
    : null;
}

function mergeLocalQueueSummaries(queue, queueFile) {
  if (!fs.existsSync(queueFile)) return queue;
  const localQueue = readImportQueue(queueFile);
  if (localQueue.items.length === 0) return queue;
  const localBySlug = new Map(
    localQueue.items.map((item) => [item.slug, item]),
  );
  return {
    ...queue,
    items: queue.items.map((item) => {
      const local = localBySlug.get(item.slug);
      if (!local?.summaries || Object.keys(local.summaries).length === 0) {
        return item;
      }
      if (
        item.archiveSha &&
        local.archiveSha &&
        local.archiveSha !== item.archiveSha
      ) {
        return item;
      }
      return {
        ...item,
        summaries: { ...(item.summaries ?? {}), ...local.summaries },
      };
    }),
  };
}

function handlePromoteMode(opts) {
  const queue = mergeLocalQueueSummaries(
    loadQueueFromRefOrFile({
      repoDir: opts.repoDir,
      queueRef: opts.queueRef,
      queueFile: opts.queueFile,
    }),
    opts.queueFile,
  );
  const targets = resolvePromoteTargets(queue, opts);
  const promotedSlugs = targets.map((t) => t.slug);
  const promotedSet = new Set(promotedSlugs);
  const checkedBooks = new Set();
  const copiedBookYamls = [];
  const promotedFiles = [];

  for (const entry of targets) {
    promoteEntryFiles(entry, {
      repoDir: opts.repoDir,
      queueRef: opts.queueRef,
      contentDir: opts.contentDir,
      checkedBooks,
      copiedBookYamls,
      promotedFiles,
      dryRun: opts.dryRun,
    });
  }

  const queuePruned = maybePruneQueue(queue, promotedSlugs, opts);
  const remainingCount = queue.items.filter(
    (item) => !promotedSet.has(item.slug),
  ).length;
  const targetStateSha = resolveTargetStateSha(
    queue,
    promotedSlugs,
    remainingCount,
    opts,
  );
  const canWriteState = opts.stateFileExplicit || fs.existsSync(opts.stateFile);
  const stateUpdated = canWriteState
    ? updateStateWatermark(opts.stateFile, targetStateSha, opts.dryRun)
    : false;

  return {
    mode: "promote",
    dryRun: opts.dryRun,
    queueRef: opts.queueRef,
    promotedSlugs,
    promotedFiles,
    copiedBookYamls,
    queuePruned,
    stateUpdated,
    advancedStateSha: stateUpdated ? targetStateSha : null,
    remainingCount,
  };
}

function isItemSyncedWithRef(item, { repoDir, reconcileRef, contentDir }) {
  const files = item.files ?? [];
  if (files.length === 0) return false;
  let matchedExisting = 0;
  for (const rawRel of files) {
    const { contentRel, gitPath } = toGitAndContentPaths(rawRel);
    const localPath = resolveSafeContentDest(
      contentDir,
      contentRel,
      "entry file",
    );
    const localContent = fs.existsSync(localPath)
      ? fs.readFileSync(localPath, "utf8")
      : null;
    const refContent = gitShow(repoDir, reconcileRef, gitPath);
    if (localContent !== refContent) return false;
    if (refContent !== null) matchedExisting++;
  }
  return matchedExisting > 0;
}

function handleReconcileMainMode(opts) {
  assertGitRef(opts.repoDir, opts.reconcileMain);
  const queue = readImportQueue(opts.queueFile);
  const prunedSlugs = queue.items
    .filter((item) =>
      isItemSyncedWithRef(item, {
        repoDir: opts.repoDir,
        reconcileRef: opts.reconcileMain,
        contentDir: opts.contentDir,
      }),
    )
    .map((item) => item.slug);
  const nextQueue =
    prunedSlugs.length > 0 ? removeQueueEntries(queue, prunedSlugs) : queue;
  const queueUpdated = prunedSlugs.length > 0 && !opts.dryRun;
  if (queueUpdated) {
    writeImportQueue(opts.queueFile, nextQueue);
  }
  return {
    mode: "reconcile-main",
    dryRun: opts.dryRun,
    reconcileRef: opts.reconcileMain,
    prunedSlugs,
    remainingCount: nextQueue.items.length,
    queueUpdated,
  };
}

/**
 * @typedef {{ mode: "list", archiveHead: string | null, updatedAt: string | null, counts: { pending: number, needsReview: number, validated: number, total: number }, items: import("./lib/import-queue.mjs").ImportQueueItem[] }} PromoteListResult
 * @typedef {{ mode: "mark-needs-review" | "mark-validated", dryRun: boolean, updatedSlugs: string[], counts: { pending: number, needsReview: number, validated: number, total: number } }} PromoteMarkResult
 * @typedef {{ mode: "apply-verdict", dryRun: boolean, updatedSlugs: string[], verdict: "validated" | "needs-review", summariesApplied: number, counts: { pending: number, needsReview: number, validated: number, total: number } }} PromoteVerdictResult
 * @typedef {{ mode: "promote", dryRun: boolean, queueRef: string, promotedSlugs: string[], promotedFiles: string[], copiedBookYamls: string[], queuePruned: boolean, stateUpdated: boolean, advancedStateSha: string | null, remainingCount: number }} PromoteRunResult
 * @typedef {{ mode: "reconcile-main", dryRun: boolean, reconcileRef: string, prunedSlugs: string[], remainingCount: number, queueUpdated: boolean }} PromoteReconcileResult
 */

/**
 * Execute a queue management / promotion action.
 * @param {ReturnType<typeof parsePromoteCli>} opts
 * @returns {PromoteListResult | PromoteMarkResult | PromoteVerdictResult | PromoteRunResult | PromoteReconcileResult}
 */
export function runPromoteCli(opts) {
  if (opts.list) return handleListMode(opts);
  if (opts.reconcileMain) return handleReconcileMainMode(opts);
  if (opts.applyVerdict) {
    return handleApplyVerdictMode(opts);
  }
  if (opts.markNeedsReview) {
    if (opts.notes === undefined) {
      throw new Error("--mark-needs-review requires --notes <text>.");
    }
    return handleMarkStatusMode(
      opts,
      "needs-review",
      [opts.markNeedsReview],
      opts.notes,
    );
  }
  if (opts.markValidated.length > 0) {
    return handleMarkStatusMode(opts, "validated", opts.markValidated);
  }
  if (opts.allValidated || opts.promoteSlugs.length > 0) {
    return handlePromoteMode(opts);
  }
  throw new Error(
    "Usage: promote-import-queue.mjs (--list | --reconcile-main <ref> | --apply-verdict <json-file> [--slug <slug>] | --mark-needs-review <slug> --notes <text> | --mark-validated <slugs> | --promote <slugs> | --all-validated)",
  );
}

/** Parse CLI flags for `promote-import-queue.mjs`. */
export function parsePromoteCli(argv) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      list: { type: "boolean", default: false },
      "reconcile-main": { type: "string" },
      "apply-verdict": { type: "string" },
      slug: { type: "string" },
      "mark-needs-review": { type: "string" },
      "mark-validated": { type: "string", multiple: true },
      notes: { type: "string" },
      promote: { type: "string", multiple: true },
      "all-validated": { type: "boolean", default: false },
      "queue-file": { type: "string" },
      "queue-ref": { type: "string" },
      "content-dir": { type: "string" },
      "state-file": { type: "string" },
      "prune-queue": { type: "boolean", default: false },
      "advance-state-sha": { type: "string" },
      "repo-dir": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });

  const repoDir = path.resolve(values["repo-dir"] ?? REPO_ROOT);
  return {
    list: Boolean(values.list),
    reconcileMain: values["reconcile-main"]?.trim() || null,
    applyVerdict: values["apply-verdict"]
      ? path.resolve(values["apply-verdict"])
      : null,
    verdictSlug: values.slug?.trim() || null,
    markNeedsReview: values["mark-needs-review"]?.trim() || null,
    markValidated: splitSlugList(values["mark-validated"]),
    notes: values.notes,
    promoteSlugs: splitSlugList(values.promote),
    allValidated: Boolean(values["all-validated"]),
    queueFile: path.resolve(values["queue-file"] ?? DEFAULT_QUEUE_FILE),
    queueRef: values["queue-ref"] ?? "origin/import-queue",
    queueRefExplicit: Boolean(values["queue-ref"]),
    contentDir: path.resolve(values["content-dir"] ?? DEFAULT_CONTENT_DIR),
    stateFile: path.resolve(values["state-file"] ?? DEFAULT_STATE_FILE),
    stateFileExplicit: Boolean(values["state-file"]),
    pruneQueue: Boolean(values["prune-queue"]),
    advanceStateSha: values["advance-state-sha"]?.trim() || null,
    repoDir,
    dryRun: Boolean(values["dry-run"]),
    json: Boolean(values.json),
  };
}

function formatTextResult(result) {
  if (result.mode === "list") {
    const { counts, items } = result;
    const lines = [
      `Import queue: ${counts.total} total (${counts.pending} pending, ${counts.needsReview} needs-review, ${counts.validated} validated)`,
    ];
    for (const item of items) {
      const missingCount = item.missingSummaries?.length ?? 0;
      const summaryNote =
        missingCount > 0
          ? `, ${missingCount} missing ${missingCount === 1 ? "summary" : "summaries"}`
          : "";
      lines.push(
        `- ${item.slug} [${item.status}] (${item.category}/${item.system ?? "none"}, ${item.files?.length ?? 0} files${summaryNote})`,
      );
    }
    return `${lines.join("\n")}\n`;
  }
  if (result.mode === "reconcile-main") {
    return `Reconciled against ${result.reconcileRef}: pruned ${result.prunedSlugs.length} slug(s), ${result.remainingCount} remaining.\n`;
  }
  if (result.mode === "promote") {
    return `Promoted ${result.promotedSlugs.length} slug(s), ${result.promotedFiles.length} file(s), ${result.copiedBookYamls.length} _book.yaml(s).\n`;
  }
  return `Updated ${result.updatedSlugs.length} slug(s) (${result.mode}).\n`;
}

function main() {
  const opts = parsePromoteCli(process.argv.slice(2));
  const result = runPromoteCli(opts);
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    process.stdout.write(formatTextResult(result));
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
