/**
 * Shared edition, book-tab, and tag-discovery helpers for archive parsers.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractDtrpgIds,
  loadBookLexicon,
  normalizeBookTitle,
} from "./lexicon.mjs";
import { buildRepoLinkResolver, parseArchiveHeader } from "./markup.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(__dirname, "../../../src/content");

const VALID_POWER_EDITIONS = new Set(["polished", "ultimate", "original"]);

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

const knownTagCache = new Map();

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
