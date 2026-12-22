/**
 * Shared edition, book-tab, and tag-discovery helpers for archive parsers.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  extractDtrpgIds,
  listSubdirectories,
  loadBookLexicon,
  normalizeBookTitle,
} from "./lexicon.mjs";
import { buildRepoLinkResolver, parseArchiveHeader } from "./markup.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../../../sites/spheres/src/content",
);

export const VALID_POWER_EDITIONS = new Set([
  "polished",
  "ultimate",
  "original",
]);

const EDITION_SWAP_BOOKS = {
  original: {
    replace: "ultimate-spheres-of-power",
    fallback: "spheres-of-power",
  },
  ultimate: {
    replace: "spheres-of-power",
    fallback: "ultimate-spheres-of-power",
  },
};

const FIXED_TAB_BOOKS = {
  "gleam-of-eternity": "arcforge-campaign-setting-gleam-of-eternity",
};

const WEAK_FALLBACK_BOOKS = new Set([
  "spheres-of-power",
  "ultimate-spheres-of-power",
  "spheres-of-power-wiki",
]);

const knownTagCache = new Map();
const existingEntryBookCache = new Map();
const existingFeatCategoryCache = new Map();

/**
 * Scan `src/content` for all defined tag IDs (cached per resolved contentDir).
 * @param {string} [contentDir]
 * @returns {Set<string>}
 */
export function loadKnownTagIds(contentDir = DEFAULT_CONTENT_DIR) {
  const resolved = path.resolve(contentDir);
  if (knownTagCache.has(resolved)) return knownTagCache.get(resolved);
  const ids = new Set();
  if (fs.existsSync(resolved)) {
    const visit = (dir, depth) => {
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!item.isDirectory()) continue;
        const child = path.join(dir, item.name);
        if (item.name === "tags") {
          for (const f of fs.readdirSync(child)) {
            if (f.endsWith(".md")) ids.add(f.slice(0, -3));
          }
        } else if (depth < 2) {
          visit(child, depth + 1);
        }
      }
    };
    visit(resolved, 0);
  }
  knownTagCache.set(resolved, ids);
  return ids;
}

/**
 * Resolve the book slug for a `[[tab ...]]` block using DTRPG product IDs,
 * tab title matches, or edition-swap fallbacks.
 * @param {string | null} tabEdition
 * @param {string} tabRawText
 * @param {string | null} defaultBook
 * @param {import("./lexicon.mjs").BookLexicon} lexicon
 * @param {string} [tabTitle]
 * @returns {string}
 */
export function resolveTabBook(
  tabEdition,
  tabRawText,
  defaultBook,
  lexicon,
  tabTitle = "",
) {
  const dtrpgSlug = extractDtrpgIds(tabRawText)
    .map((id) => lexicon.dtrpgIdToBook.get(id))
    .find(Boolean);
  if (dtrpgSlug) return dtrpgSlug;

  if (tabTitle) {
    const normTitle = normalizeBookTitle(tabTitle);
    const exact = lexicon.titleToBook.get(normTitle);
    if (exact) return exact;
  }

  const swap = tabEdition ? EDITION_SWAP_BOOKS[tabEdition] : null;
  if (swap) {
    return !defaultBook || defaultBook === swap.replace
      ? swap.fallback
      : defaultBook;
  }
  if (tabEdition === "polished") {
    return lexicon.bookMeta.get(defaultBook)?.edition === "polished"
      ? defaultBook
      : "diamond-polished-spheres-dark-sphere";
  }
  return FIXED_TAB_BOOKS[tabEdition] ?? defaultBook ?? "spheres-of-power-wiki";
}

/**
 * Emit `edition` frontmatter ONLY for Power entries whose edition differs from
 * the owning book's `_book.yaml` `edition`.
 * @param {string | null | undefined} edition
 * @param {string | null | undefined} systemDir
 * @param {string} bookSlug
 * @param {import("./lexicon.mjs").BookLexicon} lexicon
 * @returns {string | undefined}
 */
export function resolveEditionField(edition, systemDir, bookSlug, lexicon) {
  if (!edition || systemDir !== "power" || !VALID_POWER_EDITIONS.has(edition)) {
    return undefined;
  }
  const bookEdition = lexicon.bookMeta.get(bookSlug)?.edition ?? null;
  return bookEdition === edition ? undefined : edition;
}

/**
 * Normalize common archive parser inputs (slug, lexicon, linkResolver, and header).
 * @param {{ slug?: string, rawText?: string, lexicon?: ReturnType<typeof loadBookLexicon>, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} [input]
 */
export function prepareParserInput({
  slug,
  rawText,
  lexicon,
  contentDir,
  linkResolver,
} = {}) {
  const cleanSlug = String(slug ?? "")
    .replace(/\.txt$/i, "")
    .toLowerCase();
  const activeLexicon = lexicon ?? loadBookLexicon(contentDir);
  const activeResolver =
    linkResolver ?? (contentDir ? buildRepoLinkResolver(contentDir) : null);
  const header = parseArchiveHeader(rawText);
  return { cleanSlug, activeLexicon, activeResolver, header };
}

function readEntryEditionQuick(filePath, bookEdition) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 2048);
  const fmMatch = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return { skip: false, edition: bookEdition };
  try {
    const fm = parseYaml(fmMatch[1]) ?? {};
    if (fm.modifies) return { skip: true, edition: null };
    const ed = typeof fm.edition === "string" ? fm.edition : bookEdition;
    return { skip: false, edition: ed ?? null };
  } catch {
    return { skip: false, edition: bookEdition };
  }
}

function recordExistingEntry(index, key, book, edition) {
  const list = index.get(key) ?? [];
  list.push({ book, edition });
  index.set(key, list);
}

function scanFlatDirEntries(dirPath, type, book, sys, bookEdition, index) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const fp = path.join(dirPath, entry.name);
    const meta = readEntryEditionQuick(
      fp,
      sys === "power" ? bookEdition : null,
    );
    if (meta.skip) continue;
    const id = entry.name.slice(0, -3);
    recordExistingEntry(index, `${type}:${sys}:${id}`, book, meta.edition);
  }
}

function scanNestedDirEntries(dirPath, type, book, sys, bookEdition, index) {
  if (!fs.existsSync(dirPath)) return;
  for (const sub of listSubdirectories(dirPath)) {
    scanFlatDirEntries(
      path.join(dirPath, sub),
      type,
      book,
      sys,
      bookEdition,
      index,
    );
  }
}

function scanExistingEntryBooks(contentDir, lexicon) {
  const resolved = path.resolve(contentDir);
  if (existingEntryBookCache.has(resolved)) {
    return existingEntryBookCache.get(resolved);
  }
  const index = new Map();
  for (const book of listSubdirectories(resolved)) {
    const bookEdition = lexicon?.bookMeta.get(book)?.edition ?? null;
    const bookDir = path.join(resolved, book);
    for (const sys of listSubdirectories(bookDir)) {
      const sysDir = path.join(bookDir, sys);
      scanFlatDirEntries(
        path.join(sysDir, "archetypes"),
        "archetype",
        book,
        sys,
        bookEdition,
        index,
      );
      scanFlatDirEntries(
        path.join(sysDir, "articles"),
        "article",
        book,
        sys,
        bookEdition,
        index,
      );
      scanFlatDirEntries(
        path.join(sysDir, "classes"),
        "class",
        book,
        sys,
        bookEdition,
        index,
      );
      scanNestedDirEntries(
        path.join(sysDir, "magic-items"),
        "magic-item",
        book,
        sys,
        bookEdition,
        index,
      );
    }
  }
  existingEntryBookCache.set(resolved, index);
  return index;
}

/**
 * When a page fell back to a generic core/wiki book without an explicit DTRPG
 * or Source book, reuse an existing more-specific book holding the same
 * `(type, system, id)` and compatible edition instead of creating duplicates.
 * @param {{ contentDir?: string | null, type: string, systemDir: string | null | undefined, id: string, edition?: string | null, bookSlug: string, hasExplicitBook?: boolean, lexicon?: import("./lexicon.mjs").BookLexicon }} input
 * @returns {string}
 */
export function resolveExistingBookOnWeakFallback({
  contentDir,
  type,
  systemDir,
  id,
  edition,
  bookSlug,
  hasExplicitBook = false,
  lexicon,
}) {
  if (
    hasExplicitBook ||
    !contentDir ||
    !systemDir ||
    !WEAK_FALLBACK_BOOKS.has(bookSlug)
  ) {
    return bookSlug;
  }
  const index = scanExistingEntryBooks(contentDir, lexicon);
  const candidates = index.get(`${type}:${systemDir}:${id}`) ?? [];
  const candidateEd =
    systemDir === "power"
      ? (edition ?? lexicon?.bookMeta.get(bookSlug)?.edition ?? null)
      : null;
  const match = candidates.find(
    (c) =>
      !WEAK_FALLBACK_BOOKS.has(c.book) &&
      (systemDir !== "power" || c.edition === candidateEd),
  );
  return match ? match.book : bookSlug;
}

/**
 * Find the sole existing book owning `relativeSubpath` under `contentDir`.
 * Returns `null` when zero or multiple books match so new or ambiguous
 * entries still quarantine safely.
 * @param {string | null | undefined} contentDir
 * @param {string | null | undefined} relativeSubpath
 * @returns {string | null}
 */
export function resolveUniqueExistingBook(contentDir, relativeSubpath) {
  if (!contentDir || !relativeSubpath) return null;
  const resolved = path.resolve(contentDir);
  if (!fs.existsSync(resolved)) return null;
  let foundBook = null;
  for (const book of listSubdirectories(resolved)) {
    if (!fs.existsSync(path.join(resolved, book, relativeSubpath))) continue;
    if (foundBook) return null;
    foundBook = book;
  }
  return foundBook;
}

function scanCatFeatFiles(catDir, book, sys, cat, map) {
  for (const f of fs.readdirSync(catDir, { withFileTypes: true })) {
    if (f.isFile() && f.name.endsWith(".md")) {
      map.set(`${book}:${sys}:${f.name.slice(0, -3)}`, cat);
    }
  }
}

function scanBookFeatCategories(resolved, book, map) {
  const bookDir = path.join(resolved, book);
  for (const sys of listSubdirectories(bookDir)) {
    const featsDir = path.join(bookDir, sys, "feats");
    for (const cat of listSubdirectories(featsDir)) {
      scanCatFeatFiles(path.join(featsDir, cat), book, sys, cat, map);
    }
  }
}

/**
 * Index existing feat category subdirectories by `${book}:${system}:${id}`
 * so parsers update feats in place instead of emitting duplicate IDs under
 * another category directory.
 * @param {string | null | undefined} contentDir
 * @returns {Map<string, string>}
 */
export function scanExistingFeatCategories(contentDir) {
  if (!contentDir) return new Map();
  const resolved = path.resolve(contentDir);
  if (existingFeatCategoryCache.has(resolved)) {
    return existingFeatCategoryCache.get(resolved);
  }
  const map = new Map();
  for (const book of listSubdirectories(resolved)) {
    scanBookFeatCategories(resolved, book, map);
  }
  existingFeatCategoryCache.set(resolved, map);
  return map;
}

/**
 * Reuse an existing feat's category directory when the same `(book, system, id)`
 * already exists on disk, while disambiguating mythic counterparts with `-mythic`.
 * @param {{ existingFeatCategories?: Map<string, string>, bookSlug: string, systemDir: string, featId: string, isMythic?: boolean, fallbackCategory: string }} input
 * @returns {{ category: string, featId: string }}
 */
export function resolveExistingFeatIdentity({
  existingFeatCategories,
  bookSlug,
  systemDir,
  featId,
  isMythic = false,
  fallbackCategory,
}) {
  const existing = existingFeatCategories?.get(
    `${bookSlug}:${systemDir}:${featId}`,
  );
  if (isMythic && existing && existing !== "mythic") {
    const mythicId = featId.endsWith("-mythic") ? featId : `${featId}-mythic`;
    return { category: "mythic", featId: mythicId };
  }
  if (existing && (isMythic ? existing === "mythic" : existing !== "mythic")) {
    return { category: existing, featId };
  }
  return { category: fallbackCategory, featId };
}

/**
 * Read existing frontmatter `tags` from an on-disk Markdown entry, returning
 * an empty array when the file does not exist or has no array `tags` field.
 * @param {string | null | undefined} contentDir
 * @param {string | null | undefined} relPath
 * @returns {string[]}
 */
export function readExistingEntryTags(contentDir, relPath) {
  if (!contentDir || !relPath) return [];
  const filePath = path.join(path.resolve(contentDir), relPath);
  if (!fs.existsSync(filePath)) return [];
  const head = fs.readFileSync(filePath, "utf8").slice(0, 2048);
  const fmMatch = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return [];
  try {
    const fm = parseYaml(fmMatch[1]) ?? {};
    return Array.isArray(fm.tags)
      ? fm.tags.filter((tag) => typeof tag === "string" && tag.trim())
      : [];
  } catch {
    return [];
  }
}
