/**
 * Auto-discovered Book & Citation Lexicon.
 *
 * Scans `src/content/<book>/_book.yaml` at startup to build deterministic
 * DriveThruRPG product-ID, normalized title, and metadata indices, paired
 * with one compact alias table for abbreviated Wikidot citation brackets.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../../../sites/spheres/src/content",
);

const SHORT_KEY_ALIASES = {
  usop: "ultimate-spheres-of-power",
  sop: "spheres-of-power",
  som: "spheres-of-might",
  sog: "spheres-of-guile",
  cots: "champions-of-the-spheres",
  cs: "champions-of-the-spheres",
  bap: "blood-and-portents",
  dbh: "diabolists-handbook",
  crimdan: "crimson-dancers-handbook",
  bth: "beast-tamers-handbook",
  "abj. hb": "abjurers-handbook",
  "abj hb": "abjurers-handbook",
  "fey hb": "fey-binders-handbook",
  "high. hb": "highlanders-handbook",
  "high hb": "highlanders-handbook",
  "conq. hb": "conquerors-handbook",
  "conq hb": "conquerors-handbook",
  "youxia hb": "youxia-handbook",
  "alienist hb": "alienists-handbook",
  "gravecaller's hb": "gravecallers-handbook",
  "gravecallers hb": "gravecallers-handbook",
  "jester's hb": "jesters-handbook",
  "jesters hb": "jesters-handbook",
  "jester hb": "jesters-handbook",
  "archmagi's hb": "archmagis-handbook",
  "archmagis hb": "archmagis-handbook",
  "cata. hb": "cataclysm-handbook",
  "cata hb": "cataclysm-handbook",
  eo: "spheres-of-power-expanded-options",
  eo2: "expanded-options-2",
  eo3: "expanded-options-3",
  "s&p": "champions-of-the-spheres-study-and-practice",
  lg: "arcforge-players-compendium",
  "acs:slb": "arcforge-campaign-setting-spheres-left-behind",
  lots: "legends-of-the-spheres",
  "catgirl hb": "catgirl-handbook",
  hmh: "high-magic-handbook",
  "mana hb": "initiates-handbook",
  origin: "spheres-of-origin",
  warden: "the-warden",
  aop2: "archetypes-of-power-2",
  "rw hb": "realmwalkers-handbook",
  sue: "ultimate-engineering",
  ts: "ultimate-spheres-of-power",
  "ts:wat": "treasures-of-the-spheres-weapons-and-tools",
  cop: "ultimate-spheres-of-power",
  mcs: "ultimate-spheres-of-power",
  wm: "wild-magic",
  wiki: "spheres-of-power-wiki",
  "inv. hb": "inventors-handbook",
  "inv hb": "inventors-handbook",
  "sb:de": "spheres-bestiary-desert-encounters",
  pgts: "players-guide-to-skybourne",
  "jester's handbook": "jesters-handbook",
  "jesters handbook": "jesters-handbook",
};

const DELEGATING_CITATION_KEYS = new Set([
  "apoc",
  "drs",
  "sm—",
  "sm-",
  "3pp",
  "lsp",
  "arcforge addendum",
]);

export const ABILITY_BRACKET_TAGS = new Set([
  "companion",
  "counterspell",
  "curse",
  "deck",
  "drawback",
  "instill",
  "mass",
  "metamagic",
  "plan",
  "utility",
  "range",
  "strike",
  "body",
  "transformation",
  "dual sphere",
  "combat",
  "support",
  "approach",
  "alternate start",
  "utility start",
  "control",
  "dual",
  "duration",
  "gather",
  "minion",
  "super",
  "shout",
  "stance",
]);

const lexiconCache = new Map();

function toAsciiQuotes(str) {
  return String(str ?? "")
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"');
}

/** Normalize a book title for deterministic dictionary matching. */
export function normalizeBookTitle(title) {
  return toAsciiQuotes(title)
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/&/g, " and ")
    .replace(/^\s*the\s+/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Extract DriveThruRPG product IDs from text or buyUrl values. */
export function extractDtrpgIds(text) {
  const ids = [];
  const re = /drivethrurpg\.com\/(?:en\/)?product\/(\d+)|\/product\/(\d+)/gi;
  for (const match of String(text ?? "").matchAll(re)) {
    const id = match[1] ?? match[2];
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function readBookMetaEntry(contentDir, slug) {
  const yamlPath = path.join(contentDir, slug, "_book.yaml");
  if (!fs.existsSync(yamlPath)) return null;
  const raw = parseYaml(fs.readFileSync(yamlPath, "utf8")) ?? {};
  const publishedDate =
    raw.publishedDate instanceof Date
      ? raw.publishedDate.toISOString().slice(0, 10)
      : (raw.publishedDate ?? null);
  return {
    slug,
    title: typeof raw.title === "string" ? raw.title : slug,
    publisher: typeof raw.publisher === "string" ? raw.publisher : null,
    publishedDate,
    edition: typeof raw.edition === "string" ? raw.edition : null,
    buyUrl: typeof raw.buyUrl === "string" ? raw.buyUrl : null,
  };
}

function indexBookEntry(meta, dtrpgIdToBook, titleToBook) {
  for (const id of extractDtrpgIds(meta.buyUrl)) {
    dtrpgIdToBook.set(id, meta.slug);
  }
  const candidates = [
    normalizeBookTitle(meta.title),
    normalizeBookTitle(meta.title.replace(/:/g, " ")),
  ];
  for (const norm of candidates) {
    if (norm && !titleToBook.has(norm)) titleToBook.set(norm, meta.slug);
  }
}

/**
 * List sorted subdirectory names inside `dirPath`.
 * @param {string} dirPath
 * @returns {string[]}
 */
export function listSubdirectories(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

/**
 * @typedef {{ dtrpgIdToBook: Map<string, string>, titleToBook: Map<string, string>, bookMeta: Map<string, { slug: string, title: string, publisher: string | null, publishedDate: string | null, edition: string | null, buyUrl: string | null }> }} BookLexicon
 */

/**
 * Scan all `src/content/*\/_book.yaml` files and build DTRPG, title, and metadata indices.
 * @param {string} [contentDir]
 * @returns {BookLexicon}
 */
export function loadBookLexicon(contentDir = DEFAULT_CONTENT_DIR) {
  const resolvedDir = path.resolve(contentDir);
  if (lexiconCache.has(resolvedDir)) return lexiconCache.get(resolvedDir);

  const bookMeta = new Map();
  const dtrpgIdToBook = new Map();
  const titleToBook = new Map();

  for (const slug of listSubdirectories(resolvedDir)) {
    const meta = readBookMetaEntry(resolvedDir, slug);
    if (!meta) continue;
    bookMeta.set(slug, meta);
    indexBookEntry(meta, dtrpgIdToBook, titleToBook);
  }

  const lexicon = { dtrpgIdToBook, titleToBook, bookMeta };
  lexiconCache.set(resolvedDir, lexicon);
  return lexicon;
}

function cleanSourceLineText(sourceLine) {
  return toAsciiQuotes(sourceLine)
    .replace(/^\s*\^\^|\^\^\s*$/g, "")
    .replace(/^\s*(?:\*{1,2})?Source:\s*(?:\*{1,2})?/i, "")
    .replace(/\[\*?https?:\/\/[^\s\]]+\s+([^\]]+)\]/gi, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*{1,2}/g, "")
    .replace(/\s*\([^)]*(?:19|20)\d{2}[^)]*\)\s*$/, "")
    .trim();
}

function isDelegatingKey(normKey) {
  return (
    DELEGATING_CITATION_KEYS.has(normKey) ||
    normKey.startsWith("sa:") ||
    normKey.startsWith("apoc:")
  );
}

/** Check whether a bracket token is an inline ability/feat tag (not a book citation).
 * @param {string} rawToken
 * @returns {boolean}
 */
export function isAbilityBracketTag(rawToken) {
  const norm = toAsciiQuotes(rawToken).trim().toLowerCase();
  return Boolean(norm && ABILITY_BRACKET_TAGS.has(norm));
}

/** Check whether a bracket token is a known citation key (fixed or delegating).
 * @param {string} rawToken
 * @returns {boolean}
 */
export function isKnownCitationToken(rawToken) {
  const norm = toAsciiQuotes(rawToken).trim().toLowerCase();
  if (!norm || ABILITY_BRACKET_TAGS.has(norm)) return false;
  return (
    norm === "core" ||
    Object.hasOwn(SHORT_KEY_ALIASES, norm) ||
    isDelegatingKey(norm)
  );
}

function makeResolved(lexicon, slug, matchedBy, warning) {
  const meta = slug ? lexicon.bookMeta.get(slug) : null;
  const result = {
    slug: slug ?? null,
    edition: meta?.edition ?? null,
    matchedBy,
  };
  if (warning) result.warning = warning;
  return result;
}

function resolveFromDtrpgIds(lexicon, ids) {
  for (const id of ids) {
    const slug = lexicon.dtrpgIdToBook.get(String(id));
    if (slug) return makeResolved(lexicon, slug, "dtrpg-id");
  }
  return null;
}

function resolveFromSourceLine(lexicon, sourceLine) {
  if (!sourceLine || !String(sourceLine).trim()) return null;
  const byId = resolveFromDtrpgIds(lexicon, extractDtrpgIds(sourceLine));
  if (byId) return { ...byId, matchedBy: "source-line" };

  const cleaned = cleanSourceLineText(sourceLine);
  const norm = normalizeBookTitle(cleaned);
  if (!norm) return null;

  const slug =
    lexicon.titleToBook.get(norm) ??
    (lexicon.bookMeta.has(cleaned.toLowerCase())
      ? cleaned.toLowerCase()
      : null);
  if (slug) return makeResolved(lexicon, slug, "source-line");
  return makeResolved(
    lexicon,
    null,
    "quarantine",
    `Unresolved source line: "${cleaned}"`,
  );
}

function resolveKnownAlias(lexicon, norm, defaultBook) {
  if (norm === "core") return defaultBook ?? "ultimate-spheres-of-power";
  if (!Object.hasOwn(SHORT_KEY_ALIASES, norm)) return null;
  const slug = SHORT_KEY_ALIASES[norm];
  return lexicon.bookMeta.size === 0 || lexicon.bookMeta.has(slug)
    ? slug
    : null;
}

function resolveBracketKey(lexicon, key, defaultBook) {
  const norm = toAsciiQuotes(key).trim().toLowerCase();
  if (!norm || ABILITY_BRACKET_TAGS.has(norm)) return null;
  const aliasSlug = resolveKnownAlias(lexicon, norm, defaultBook);
  if (aliasSlug) return makeResolved(lexicon, aliasSlug, "short-key");
  if (isDelegatingKey(norm)) return { delegating: true, key };
  const titleMatch = lexicon.titleToBook.get(normalizeBookTitle(key));
  if (titleMatch) return makeResolved(lexicon, titleMatch, "short-key");
  return makeResolved(
    lexicon,
    null,
    "quarantine",
    `Unknown citation bracket "[${key}]"`,
  );
}

function expandRawBracketKeys(rawKeys) {
  const input = Array.isArray(rawKeys) ? rawKeys : [rawKeys];
  const out = [];
  for (const rawKey of input) {
    if (!rawKey) continue;
    const normWhole = toAsciiQuotes(rawKey).trim().toLowerCase();
    if (
      normWhole &&
      (Object.hasOwn(SHORT_KEY_ALIASES, normWhole) ||
        ABILITY_BRACKET_TAGS.has(normWhole) ||
        isDelegatingKey(normWhole))
    ) {
      out.push(rawKey);
      continue;
    }
    const splitParts = String(rawKey)
      .split(/[,;/]/)
      .map((p) => p.trim())
      .filter(Boolean);
    out.push(...(splitParts.length > 0 ? splitParts : [rawKey]));
  }
  return out;
}

function scanBracketKeys(lexicon, rawKeys, defaultBook) {
  const keys = expandRawBracketKeys(rawKeys);
  let sawDelegating = null;
  let unknownWarning = null;

  for (const rawKey of keys) {
    if (!rawKey) continue;
    const hit = resolveBracketKey(lexicon, rawKey, defaultBook);
    if (!hit) continue;
    if (hit.delegating) sawDelegating = hit.key;
    else if (hit.slug) return { resolved: hit };
    else unknownWarning ??= hit.warning;
  }
  return { sawDelegating, unknownWarning };
}

/**
 * Resolve the canonical book slug and edition from bracket citations, source
 * lines, DTRPG product IDs, or a default fallback book.
 */
/**
 * Resolve a book slug and edition from DTRPG IDs, bracket keys, and/or Source line.
 * @param {{ lexicon?: ReturnType<typeof loadBookLexicon>, bracketKeys?: string[], sourceLine?: string, dtrpgIds?: Array<string | number>, defaultBook?: string | null, contentDir?: string }} [input]
 * @returns {{ slug: string | null, edition: string | null, matchedBy: string, warning?: string }}
 */
export function resolveBookFromSource({
  lexicon,
  bracketKeys = [],
  sourceLine = "",
  dtrpgIds = [],
  defaultBook = null,
  contentDir = DEFAULT_CONTENT_DIR,
} = {}) {
  const activeLexicon = lexicon ?? loadBookLexicon(contentDir);
  const combinedIds = [...dtrpgIds.map(String), ...extractDtrpgIds(sourceLine)];
  const byId = resolveFromDtrpgIds(activeLexicon, combinedIds);
  if (byId) return byId;

  const keyScan = scanBracketKeys(activeLexicon, bracketKeys, defaultBook);
  if (keyScan.resolved) return keyScan.resolved;

  const bySource = resolveFromSourceLine(activeLexicon, sourceLine);
  if (bySource) return bySource;

  if (keyScan.sawDelegating) {
    return makeResolved(
      activeLexicon,
      null,
      "quarantine",
      `Delegating citation "[${keyScan.sawDelegating}]" requires a resolvable Source line`,
    );
  }
  if (keyScan.unknownWarning) {
    return makeResolved(
      activeLexicon,
      null,
      "quarantine",
      keyScan.unknownWarning,
    );
  }
  if (defaultBook) {
    return makeResolved(activeLexicon, defaultBook, "default-book");
  }
  return makeResolved(
    activeLexicon,
    null,
    "quarantine",
    "No book source could be resolved",
  );
}
