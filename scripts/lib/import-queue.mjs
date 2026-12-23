/**
 * Shared ledger management helpers for the Unverified Imports queue (`docs/import-queue.json`).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SPHERES_CANONICAL_ARTICLE_ROUTES,
  SPHERES_ROUTABLE_SYSTEMS,
} from "../../sites/spheres/src/spheres/wikiPlugins.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export const DEFAULT_QUEUE_FILE = path.join(
  REPO_ROOT,
  "docs/import-queue.json",
);
const VALID_QUEUE_STATUSES = ["pending", "needs-review", "validated"];

const VALID_STATUS_SET = new Set(VALID_QUEUE_STATUSES);
const LIVE_SYSTEMS = SPHERES_ROUTABLE_SYSTEMS;
const CANONICAL_ARTICLE_ROUTES = new Map(
  Object.entries(SPHERES_CANONICAL_ARTICLE_ROUTES),
);

/**
 * @typedef {"pending" | "needs-review" | "validated"} QueueItemStatus
 * @typedef {"new" | "updated"} QueueChangeType
 *
 * @typedef {object} QueueItemMetrics
 * @property {number} recall
 * @property {string[]} changedNumbers
 * @property {string[]} changedNegations
 * @property {string[]} warnings
 * @property {number} quarantinedCount
 *
 * @typedef {object} ImportQueueItem
 * @property {string} slug
 * @property {string} title
 * @property {string} category
 * @property {string | null} system
 * @property {string | null} edition
 * @property {string | null} bookSlug
 * @property {QueueChangeType} changeType
 * @property {QueueItemStatus} status
 * @property {string} queuedAt
 * @property {string} archiveSha
 * @property {string} wikidotUrl
 * @property {string[]} files
 * @property {string[]} [missingSummaries]
 * @property {Record<string, string>} [summaries]
 * @property {string | null} liveHref
 * @property {QueueItemMetrics} metrics
 * @property {string | null} reviewNotes
 * @property {string | null} reviewedAt
 *
 * @typedef {object} ImportQueueLedger
 * @property {number} schemaVersion
 * @property {string | null} updatedAt
 * @property {string | null} archiveHead
 * @property {ImportQueueItem[]} items
 */

/**
 * Build an empty import queue ledger object.
 * @param {string | null} [archiveHead]
 * @returns {ImportQueueLedger}
 */
export function createEmptyQueue(archiveHead = null) {
  return {
    schemaVersion: 1,
    updatedAt: null,
    archiveHead: archiveHead ?? null,
    items: [],
  };
}

/**
 * Read and normalize an import queue ledger JSON file from disk.
 * @param {string} [queueFile]
 * @returns {ImportQueueLedger}
 */
export function readImportQueue(queueFile = DEFAULT_QUEUE_FILE) {
  if (!fs.existsSync(queueFile)) {
    return createEmptyQueue();
  }
  const raw = JSON.parse(fs.readFileSync(queueFile, "utf8"));
  return {
    schemaVersion:
      typeof raw?.schemaVersion === "number" ? raw.schemaVersion : 1,
    updatedAt: raw?.updatedAt ?? null,
    archiveHead: raw?.archiveHead ?? null,
    items: Array.isArray(raw?.items) ? raw.items : [],
  };
}

/**
 * Persist an import queue ledger JSON file cleanly to disk.
 * @param {string} queueFile
 * @param {ImportQueueLedger} queue
 */
export function writeImportQueue(queueFile, queue) {
  fs.mkdirSync(path.dirname(queueFile), { recursive: true });
  fs.writeFileSync(queueFile, `${JSON.stringify(queue, null, 2)}\n`, "utf8");
}

function stripContentPrefix(relPath) {
  const normalized = String(relPath ?? "").replaceAll("\\", "/");
  if (normalized.startsWith("sites/spheres/src/content/")) {
    return normalized.slice("sites/spheres/src/content/".length);
  }
  return normalized.startsWith("src/content/")
    ? normalized.slice("src/content/".length)
    : normalized;
}

function inferLiveSystem(system, files) {
  if (system && LIVE_SYSTEMS.has(system)) return system;
  for (const relPath of files ?? []) {
    const parts = stripContentPrefix(relPath).split("/");
    if (parts.length >= 3 && LIVE_SYSTEMS.has(parts[1])) {
      return parts[1];
    }
  }
  return null;
}

function extractSegmentId(files, dirName) {
  const marker = `/${dirName}/`;
  for (const relPath of files ?? []) {
    const clean = stripContentPrefix(relPath);
    const idx = clean.indexOf(marker);
    if (idx === -1) continue;
    const rest = clean.slice(idx + marker.length);
    const first = rest.split("/")[0] ?? "";
    const id = first.replace(/\.md$/i, "");
    if (id) return id;
  }
  return null;
}

function resolveArticleLiveHref(effSystem, rawSystem, cleanSlug, files) {
  const articleId = extractSegmentId(files, "articles") ?? cleanSlug;
  if (effSystem) {
    return (
      CANONICAL_ARTICLE_ROUTES.get(`${effSystem}/${articleId}`) ??
      `/${effSystem}/articles/${articleId}/`
    );
  }
  return rawSystem ? null : `/articles/${articleId}/`;
}

function resolveArchetypeLiveHref(effSystem, cleanSlug, files, className) {
  if (!effSystem) return null;
  const archetypeId = extractSegmentId(files, "archetypes") ?? cleanSlug;
  return className
    ? `/${effSystem}/classes/${className}/${archetypeId}/`
    : "/archetypes/";
}

function resolveTraditionsLiveHref(effSystem, cleanSlug, files) {
  if (
    cleanSlug.startsWith("casting-traditions") ||
    (files ?? []).some((f) => f.includes("/casting-traditions/"))
  ) {
    return "/power/casting-traditions/";
  }
  const articleId = extractSegmentId(files, "articles");
  if (effSystem && articleId) {
    return `/${effSystem}/articles/${articleId}/`;
  }
  return null;
}

function resolveMagicItemsLiveHref(effSystem, files) {
  const normalized = (files ?? []).map(stripContentPrefix);
  const onlyArticles =
    normalized.length > 0 && normalized.every((f) => f.includes("/articles/"));
  if (onlyArticles && effSystem) {
    const articleId = extractSegmentId(normalized, "articles");
    return articleId ? `/${effSystem}/articles/${articleId}/` : "/magic-items/";
  }
  return "/magic-items/";
}

/**
 * Derive the live `spheres.wiki` route for a converted archive page.
 * Returns `null` for staged/non-public systems, unknown categories, or multi-entry
 * pages without a live target route. For archetypes, uses `/{system}/classes/{className}/{id}/`
 * when `className` is supplied or `/archetypes/` otherwise.
 * @param {{ category: string, system?: string | null, slug: string, files?: string[], className?: string | null }} input
 * @returns {string | null}
 */
export function computeLiveHref({
  category,
  system = null,
  slug,
  files = [],
  className = null,
}) {
  const cleanSlug = String(slug ?? "").replace(/^old-/, "");
  if (system && !LIVE_SYSTEMS.has(system) && system !== "pf1e") {
    return null;
  }
  const effSystem = inferLiveSystem(system, files);
  if (system === "pf1e" && !effSystem) {
    return null;
  }

  switch (category) {
    case "sphere": {
      if (!effSystem) return null;
      const sphereId = extractSegmentId(files, "spheres") ?? cleanSlug;
      return `/${effSystem}/${sphereId}/`;
    }
    case "class":
    case "prestige-class": {
      if (!effSystem) return null;
      const classId = extractSegmentId(files, "classes") ?? cleanSlug;
      return `/${effSystem}/classes/${classId}/`;
    }
    case "archetype":
      return resolveArchetypeLiveHref(effSystem, cleanSlug, files, className);
    case "article":
      return resolveArticleLiveHref(effSystem, system, cleanSlug, files);
    case "traditions":
      return resolveTraditionsLiveHref(effSystem, cleanSlug, files);
    case "feats":
      return "/feats/";
    case "magic-items":
      return resolveMagicItemsLiveHref(effSystem, files);
    default:
      return null;
  }
}

function sortQueueItems(items) {
  return [...items].sort((a, b) => {
    const dateCmp = String(b.queuedAt ?? "").localeCompare(
      String(a.queuedAt ?? ""),
    );
    return dateCmp !== 0 ? dateCmp : a.slug.localeCompare(b.slug);
  });
}

function normalizeMetrics(metrics) {
  const m = metrics ?? {};
  return {
    recall: m.recall ?? 1,
    changedNumbers: [...(m.changedNumbers ?? [])],
    changedNegations: [...(m.changedNegations ?? [])],
    warnings: [...(m.warnings ?? [])],
    quarantinedCount: m.quarantinedCount ?? 0,
  };
}

function resolveReviewFields(prev, archiveSha) {
  if (!prev || prev.archiveSha !== archiveSha) {
    return { reviewNotes: null, reviewedAt: null };
  }
  return {
    reviewNotes: prev.reviewNotes ?? null,
    reviewedAt: prev.reviewedAt ?? null,
    ...(prev.summaries && Object.keys(prev.summaries).length > 0
      ? { summaries: { ...prev.summaries } }
      : {}),
  };
}

function resolveOptionalString(value, fallback = null) {
  return value ?? fallback;
}

function normalizeQueueEntry(entry, prev, defaultUpdatedAt) {
  const files = [...new Set(entry.files ?? [])].sort();
  const missingSummaries = [...new Set(entry.missingSummaries ?? [])].sort();
  return {
    slug: entry.slug,
    title: resolveOptionalString(entry.title, entry.slug),
    category: entry.category,
    system: resolveOptionalString(entry.system),
    edition: resolveOptionalString(entry.edition),
    bookSlug: resolveOptionalString(entry.bookSlug),
    changeType: entry.changeType === "updated" ? "updated" : "new",
    status: "pending",
    queuedAt: resolveOptionalString(entry.queuedAt, defaultUpdatedAt),
    archiveSha: entry.archiveSha,
    wikidotUrl: resolveOptionalString(
      entry.wikidotUrl,
      `https://spheresofpower.wikidot.com/${entry.slug}`,
    ),
    files,
    ...(missingSummaries.length > 0 ? { missingSummaries } : {}),
    liveHref: resolveOptionalString(entry.liveHref),
    metrics: normalizeMetrics(entry.metrics),
    ...resolveReviewFields(prev, entry.archiveSha),
  };
}

/**
 * Merge new/updated entries into the queue ledger by `slug`.
 * Resets status to `"pending"` and clears stale review fields on new `archiveSha`.
 * @param {ImportQueueLedger} queue
 * @param {Array<Partial<ImportQueueItem> & { slug: string, category: string, archiveSha: string }>} entries
 * @param {{ archiveHead?: string | null, updatedAt?: string }} [options]
 * @returns {ImportQueueLedger}
 */
export function upsertQueueEntries(
  queue,
  entries,
  { archiveHead = queue?.archiveHead ?? null, updatedAt } = {},
) {
  const timestamp = updatedAt ?? new Date().toISOString();
  const bySlug = new Map((queue?.items ?? []).map((item) => [item.slug, item]));

  for (const entry of entries) {
    const prev = bySlug.get(entry.slug);
    bySlug.set(entry.slug, normalizeQueueEntry(entry, prev, timestamp));
  }

  return {
    schemaVersion: queue?.schemaVersion ?? 1,
    updatedAt: timestamp,
    archiveHead,
    items: sortQueueItems(bySlug.values()),
  };
}

/**
 * Update status and optional review metadata for a queued slug.
 * @param {ImportQueueLedger} queue
 * @param {string} slug
 * @param {{ status: QueueItemStatus, reviewNotes?: string | null, reviewedAt?: string, summaries?: Record<string, string>, missingSummaries?: string[] }} update
 * @returns {ImportQueueLedger}
 */
export function updateQueueEntryStatus(
  queue,
  slug,
  { status, reviewNotes, reviewedAt, summaries, missingSummaries },
) {
  if (!VALID_STATUS_SET.has(status)) {
    throw new Error(
      `Invalid queue status "${status}". Expected one of: ${VALID_QUEUE_STATUSES.join(", ")}`,
    );
  }
  const items = queue?.items ?? [];
  const targetIndex = items.findIndex((item) => item.slug === slug);
  if (targetIndex === -1) {
    throw new Error(`Queue item not found for slug "${slug}".`);
  }

  const timestamp = reviewedAt ?? new Date().toISOString();
  const nextItems = items.map((item, idx) => {
    if (idx !== targetIndex) return item;
    const next = {
      ...item,
      status,
      reviewNotes:
        reviewNotes !== undefined ? reviewNotes : (item.reviewNotes ?? null),
      reviewedAt: timestamp,
    };
    if (summaries !== undefined) {
      if (Object.keys(summaries).length > 0) next.summaries = summaries;
      else delete next.summaries;
    }
    if (missingSummaries !== undefined) {
      if (missingSummaries.length > 0) {
        next.missingSummaries = [...new Set(missingSummaries)].sort();
      } else {
        delete next.missingSummaries;
      }
    }
    return next;
  });

  return {
    schemaVersion: queue?.schemaVersion ?? 1,
    updatedAt: timestamp,
    archiveHead: queue?.archiveHead ?? null,
    items: nextItems,
  };
}

/**
 * Remove promoted slugs from the queue ledger cleanly.
 * @param {ImportQueueLedger} queue
 * @param {string[]} slugs
 * @param {{ updatedAt?: string }} [options]
 * @returns {ImportQueueLedger}
 */
export function removeQueueEntries(queue, slugs, { updatedAt } = {}) {
  const removeSet = new Set(slugs);
  const timestamp = updatedAt ?? new Date().toISOString();
  return {
    schemaVersion: queue?.schemaVersion ?? 1,
    updatedAt: timestamp,
    archiveHead: queue?.archiveHead ?? null,
    items: (queue?.items ?? []).filter((item) => !removeSet.has(item.slug)),
  };
}
