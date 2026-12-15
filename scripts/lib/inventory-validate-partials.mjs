/**
 * Re-check coarse chunk-matcher `partial` items with the exact token validator
 * (`entry-validation.mjs`) so verified entries and proven canonical-page
 * Wikidot self-conflicts are promoted to `ported` while real rule drops stay
 * `partial`.
 */
import fs from "node:fs";
import path from "node:path";
import {
  parseMarkdownEntry,
  validateInventoryItem,
} from "./entry-validation.mjs";
import { parseSourcePage } from "./inventory-evidence.mjs";

const SKIP_PAGE_STATUS = new Set(["meta", "out-of-scope"]);
const VALIDATED_VERDICTS = new Set(["exact", "equivalent", "minor-drift"]);
const CANONICAL_VERDICTS = new Set(["exact", "equivalent"]);

function isMultiEntryPath(repoPath) {
  const parts = String(repoPath ?? "").split("/");
  return (
    parts.includes("articles") ||
    parts.includes("spheres") ||
    parts.includes("classes") ||
    parts.includes("archetypes")
  );
}

function collectPartialTargets(pages) {
  const targets = [];
  for (const page of pages) {
    if (SKIP_PAGE_STATUS.has(page.status) || !page.file) continue;
    for (const item of page.items ?? []) {
      if (
        item.status === "partial" &&
        item.evidence === "source-text" &&
        item.repo_path
      ) {
        targets.push({ page, item });
      }
    }
  }
  return targets;
}

function addTargetRef(refsByPath, targetPaths, page, item) {
  if (!item.repo_path || !targetPaths.has(item.repo_path)) return;
  const list = refsByPath.get(item.repo_path) ?? [];
  list.push({ page, item });
  refsByPath.set(item.repo_path, list);
}

function recordFileName(namesByPath, repoPath, item) {
  const names = namesByPath.get(repoPath) ?? new Set();
  names.add(String(item.name ?? item.id).toLowerCase());
  namesByPath.set(repoPath, names);
}

function indexPageReferences(page, targetPaths, namesByPath, refsByPath) {
  for (const item of page.items ?? []) {
    if (!item.repo_path) continue;
    recordFileName(namesByPath, item.repo_path, item);
    addTargetRef(refsByPath, targetPaths, page, item);
  }
}

function collectSharedFiles(namesByPath) {
  const sharedFiles = new Set();
  for (const [repoPath, names] of namesByPath) {
    if (names.size > 1 && isMultiEntryPath(repoPath)) sharedFiles.add(repoPath);
  }
  return sharedFiles;
}

function indexTargetReferences(pages, targetPaths) {
  const namesByPath = new Map();
  const refsByPath = new Map();
  for (const page of pages) {
    if (SKIP_PAGE_STATUS.has(page.status) || !page.file) continue;
    indexPageReferences(page, targetPaths, namesByPath, refsByPath);
  }
  return { sharedFiles: collectSharedFiles(namesByPath), refsByPath };
}

function createValidationCaches(context) {
  const parsedSources = new Map();
  const parsedEntries = new Map();
  return {
    getSource(file) {
      if (!parsedSources.has(file)) {
        parsedSources.set(file, parseSourcePage(context.readSource(file)));
      }
      return parsedSources.get(file);
    },
    getEntry(relPath) {
      if (!parsedEntries.has(relPath)) {
        const full = path.join(context.repoRoot, relPath);
        const raw = fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
        parsedEntries.set(
          relPath,
          raw != null ? parseMarkdownEntry(raw) : null,
        );
      }
      return parsedEntries.get(relPath);
    },
  };
}

function validateRef(page, item, sharedFiles, caches) {
  const parsedEntry = caches.getEntry(item.repo_path);
  if (!parsedEntry) return null;
  const items = page.items ?? [];
  const distinctFiles = new Set(
    items.map((it) => it.repo_path).filter(Boolean),
  );
  return validateInventoryItem({
    page,
    item,
    parsedSource: caches.getSource(page.file),
    parsedEntry,
    isSharedFile: sharedFiles.has(item.repo_path),
    hasSiblingFiles: distinctFiles.size > 1,
    isSingleItemPage: items.length === 1,
  });
}

function hasCanonicalPageMatch(item, refsByPath, sharedFiles, caches) {
  for (const ref of refsByPath.get(item.repo_path) ?? []) {
    if (ref.item === item) continue;
    const other = validateRef(ref.page, ref.item, sharedFiles, caches);
    if (other && CANONICAL_VERDICTS.has(other.verdict)) return true;
  }
  return false;
}

/**
 * Promote `source-text` partial items proven clean by token validation (or
 * matched `exact`/`equivalent` on their canonical Wikidot page) to `ported`.
 * Returns the set of pages whose item statuses changed.
 */
export function resolveValidatedPartials(pages, context) {
  const targets = collectPartialTargets(pages);
  if (targets.length === 0) return new Set();
  const targetPaths = new Set(targets.map((t) => t.item.repo_path));
  const { sharedFiles, refsByPath } = indexTargetReferences(pages, targetPaths);
  const caches = createValidationCaches(context);
  const refreshed = new Set();

  for (const { page, item } of targets) {
    const res = validateRef(page, item, sharedFiles, caches);
    if (res && VALIDATED_VERDICTS.has(res.verdict)) {
      item.status = "ported";
      item.evidence = "validated-text";
      refreshed.add(page);
    } else if (hasCanonicalPageMatch(item, refsByPath, sharedFiles, caches)) {
      item.status = "ported";
      item.evidence = "canonical-page";
      refreshed.add(page);
    }
  }
  return refreshed;
}
