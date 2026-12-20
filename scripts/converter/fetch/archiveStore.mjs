/**
 * Offline raw snapshot archive store for multi-source content pulls (#368).
 *
 * Layout:
 *   <archive>/<source>/<namespace>/<slug>.json
 *   <archive>/<source>/manifest.json
 *
 * Default archive directory resolves to `../pf1e-source-archive` relative to
 * the repository root so `spheres-wiki` stays lean and worktrees share one cache.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeQuotes } from "../core/markup.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, "../../..");

const SAFE_SEGMENT_RE = /^[a-z0-9][a-z0-9._-]*$/;

/**
 * Resolve the snapshot archive directory.
 * Priority: explicit `archiveDir` -> `env.SOURCE_ARCHIVE_DIR` -> `../pf1e-source-archive`.
 */
export function resolveArchiveDir({
  archiveDir,
  env = process.env,
  repoRoot = DEFAULT_REPO_ROOT,
} = {}) {
  const raw = archiveDir?.trim() || env?.SOURCE_ARCHIVE_DIR?.trim();
  if (raw) return path.resolve(raw);
  return path.resolve(repoRoot, "../pf1e-source-archive");
}

/** Convert a page title or URL path into a safe lowercase kebab-case filename slug. */
export function slugifySourceTitle(title) {
  const cleaned = normalizeQuotes(String(title ?? ""))
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "untitled";
}

/** Compute the full SHA-256 hex digest of raw snapshot content. */
export function hashRawContent(content) {
  return crypto
    .createHash("sha256")
    .update(String(content ?? ""), "utf8")
    .digest("hex");
}

function assertSafeSegment(value, label) {
  const text = String(value ?? "");
  if (!SAFE_SEGMENT_RE.test(text) || text.includes("..")) {
    throw new Error(`Invalid snapshot ${label}: "${text}"`);
  }
  return text;
}

function getSnapshotPath(archiveDir, source, namespace, slug) {
  return path.join(
    archiveDir,
    assertSafeSegment(source, "source"),
    assertSafeSegment(namespace, "namespace"),
    `${assertSafeSegment(slug, "slug")}.json`,
  );
}

function getManifestPath(archiveDir, source) {
  return path.join(
    archiveDir,
    assertSafeSegment(source, "source"),
    "manifest.json",
  );
}

function assertValidSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") {
    throw new Error("Snapshot must be an object");
  }
  for (const field of ["source", "namespace", "slug", "title", "url"]) {
    if (typeof snapshot[field] !== "string" || !snapshot[field].trim()) {
      throw new Error(`Snapshot missing required string field "${field}"`);
    }
  }
  if (snapshot.rawFormat !== "wikitext" && snapshot.rawFormat !== "html") {
    throw new Error(`Invalid snapshot rawFormat "${snapshot.rawFormat}"`);
  }
  if (typeof snapshot.rawContent !== "string") {
    throw new Error("Snapshot rawContent must be a string");
  }
}

/** Read one cached snapshot JSON file, or return `null` if it does not exist. */
export function readSnapshot({ archiveDir, source, namespace, slug }) {
  const filePath = getSnapshotPath(archiveDir, source, namespace, slug);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

/** Write a raw snapshot JSON file and return the normalized snapshot object. */
export function writeSnapshot(archiveDir, snapshot) {
  assertValidSnapshot(snapshot);
  const normalized = {
    source: snapshot.source,
    namespace: snapshot.namespace,
    slug: snapshot.slug,
    title: snapshot.title,
    url: snapshot.url,
    fetchedAt: snapshot.fetchedAt ?? new Date().toISOString(),
    ...(snapshot.revid !== undefined ? { revid: snapshot.revid } : {}),
    ...(snapshot.etag !== undefined ? { etag: snapshot.etag } : {}),
    ...(snapshot.lastModified !== undefined
      ? { lastModified: snapshot.lastModified }
      : {}),
    sha256: snapshot.sha256 ?? hashRawContent(snapshot.rawContent),
    ...(Array.isArray(snapshot.categories)
      ? { categories: snapshot.categories }
      : {}),
    rawFormat: snapshot.rawFormat,
    rawContent: snapshot.rawContent,
  };
  const filePath = getSnapshotPath(
    archiveDir,
    normalized.source,
    normalized.namespace,
    normalized.slug,
  );
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(
    filePath,
    `${JSON.stringify(normalized, null, 2)}\n`,
    "utf8",
  );
  return normalized;
}

function readSnapshotsInNamespace(sourceDir, namespace) {
  const nsDir = path.join(sourceDir, assertSafeSegment(namespace, "namespace"));
  if (!fs.existsSync(nsDir)) return [];
  const snapshots = [];
  for (const entry of fs.readdirSync(nsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const raw = fs.readFileSync(path.join(nsDir, entry.name), "utf8");
    snapshots.push(JSON.parse(raw));
  }
  return snapshots;
}

/** List all cached snapshots for a source (optionally scoped to one namespace). */
export function listSnapshots({ archiveDir, source, namespace }) {
  const sourceDir = path.join(archiveDir, assertSafeSegment(source, "source"));
  if (!fs.existsSync(sourceDir)) return [];

  const namespaces = namespace
    ? [namespace]
    : fs
        .readdirSync(sourceDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();

  const all = [];
  for (const ns of namespaces) {
    all.push(...readSnapshotsInNamespace(sourceDir, ns));
  }
  return all.sort((a, b) =>
    `${a.namespace}/${a.slug}`.localeCompare(`${b.namespace}/${b.slug}`),
  );
}

/** Read a source manifest JSON file, or return an empty manifest if absent. */
export function readManifest(archiveDir, source) {
  const filePath = getManifestPath(archiveDir, source);
  if (!fs.existsSync(filePath)) {
    return { source, updatedAt: null, entries: {} };
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  return {
    source: parsed.source ?? source,
    updatedAt: parsed.updatedAt ?? null,
    entries: parsed.entries ?? {},
  };
}

function toManifestRecord(snapshot) {
  return {
    namespace: snapshot.namespace,
    slug: snapshot.slug,
    title: snapshot.title,
    url: snapshot.url,
    fetchedAt: snapshot.fetchedAt,
    ...(snapshot.revid !== undefined ? { revid: snapshot.revid } : {}),
    ...(snapshot.etag !== undefined ? { etag: snapshot.etag } : {}),
    ...(snapshot.lastModified !== undefined
      ? { lastModified: snapshot.lastModified }
      : {}),
    sha256: snapshot.sha256 ?? hashRawContent(snapshot.rawContent),
    rawFormat: snapshot.rawFormat,
  };
}

/** Merge one or more snapshot records into `<archive>/<source>/manifest.json`. */
export function updateManifest(archiveDir, source, entryOrEntries, updatedAt) {
  const current = readManifest(archiveDir, source);
  const items = Array.isArray(entryOrEntries)
    ? entryOrEntries
    : [entryOrEntries];
  const merged = { ...current.entries };

  for (const item of items) {
    if (!item?.namespace || !item?.slug) continue;
    merged[`${item.namespace}/${item.slug}`] = toManifestRecord(item);
  }

  const sortedEntries = Object.fromEntries(
    Object.keys(merged)
      .sort()
      .map((key) => [key, merged[key]]),
  );

  const next = {
    source,
    updatedAt: updatedAt ?? new Date().toISOString(),
    entries: sortedEntries,
  };
  const filePath = getManifestPath(archiveDir, source);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}
