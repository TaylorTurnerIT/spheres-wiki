/**
 * Shared zero-config helpers for entry-splitting Wikidot parsers
 * (`feats`, `magicItems`, `traditions`, and `article`).
 */
import {
  extractDtrpgIds,
  isAbilityBracketTag,
  loadBookLexicon,
  resolveBookFromSource,
} from "./lexicon.mjs";
import {
  buildRepoLinkResolver,
  convertWikidotToMarkdown,
  extractEditionTabs,
  normalizeQuotes,
  parseArchiveHeader,
  slugifyId,
  stripWikidotColor,
} from "./markup.mjs";

const SYSTEM_CORE_BOOKS = {
  power: "ultimate-spheres-of-power",
  might: "spheres-of-might",
  guile: "spheres-of-guile",
  champions: "champions-of-the-spheres",
};

const VALID_POWER_EDITIONS = new Set(["polished", "ultimate", "original"]);
const ABILITY_PARENS = new Set(["ex", "su", "sp"]);
const MIGHT_PF1E_BOOKS = new Set([
  "spheres-of-might",
  "diamond-spheres-expanded-tinker-and-silverminds",
]);

const CONTINUATION_TAB_MAP = new Map([
  ["ultimate", "ultimate"],
  ["original", "original"],
  ["polished", "polished"],
  ["polished dark", "polished"],
  ["diamond-polished", "polished"],
  ["diamond polished", "polished"],
  ["gleam of eternity", "gleam-of-eternity"],
]);

const CONTINUATION_HEADING_RE =
  /^([\s\S]*?)\[\[\/tab\]\]\s*(\[\[tab\s+[\s\S]*)$/i;
const POWER_WIKI_SLUGS = new Set([
  "drs-feats",
  "wands",
  "wiki-weapons",
  "old-apparatuses",
  "summoning-orbs",
  "old-summoning-orbs",
]);

function resolvePf1eSystem(sys, defaultBook) {
  if (sys === "pf1e") {
    return MIGHT_PF1E_BOOKS.has(defaultBook ?? "") ? "might" : "power";
  }
  return sys ?? "power";
}

function resolveSystemDir(classification, defaultBook, slug) {
  const cleanSlug = String(slug ?? "").toLowerCase();
  if (cleanSlug.startsWith("casting-traditions")) return "power";
  if (POWER_WIKI_SLUGS.has(cleanSlug)) return "power";
  return resolvePf1eSystem(classification?.system ?? null, defaultBook);
}

function extractSideboxDtrpgIds(rawText) {
  const ids = [];
  const divRe =
    /\[\[div\s+(?:class\s*=\s*"[^"]*noselect|style\s*=\s*"[^"]*float\s*:\s*right)[^\]]*\]\]([\s\S]*?)\[\[\/div\]\]/gi;
  for (const match of String(rawText ?? "").matchAll(divRe)) {
    for (const id of extractDtrpgIds(match[1])) {
      if (!ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

function pickBookFromDtrpgIds(ids, systemDir, lexicon) {
  const books = ids
    .map((id) => lexicon.dtrpgIdToBook.get(String(id)))
    .filter(Boolean);
  if (books.length === 0) return null;
  const core = SYSTEM_CORE_BOOKS[systemDir];
  return core && books.includes(core) ? core : books[0];
}

function nonWikiFallbackBook(clsBook, fallback) {
  return clsBook && clsBook !== "spheres-of-power-wiki" ? clsBook : fallback;
}

function fallbackCoreBook(systemDir, edition, slug, clsBook) {
  if (slug.startsWith("wiki-")) return "spheres-of-power-wiki";
  if (edition === "polished") {
    return clsBook ?? "diamond-polished-spheres-dark-sphere";
  }
  if (edition === "original" || slug.startsWith("old-")) {
    return nonWikiFallbackBook(clsBook, "spheres-of-power");
  }
  if (edition === "ultimate") return "ultimate-spheres-of-power";
  return SYSTEM_CORE_BOOKS[systemDir] ?? "spheres-of-power-wiki";
}

function resolvePowerEditionBook(effEdition, cleanSlug, clsBook) {
  if (effEdition === "ultimate") return "ultimate-spheres-of-power";
  if (effEdition === "original" || cleanSlug.startsWith("old-")) {
    return nonWikiFallbackBook(clsBook, "spheres-of-power");
  }
  return null;
}

function resolveFallbackPageBook(
  rawText,
  clsBook,
  systemDir,
  effEdition,
  cleanSlug,
  lexicon,
) {
  const powerBook =
    systemDir === "power"
      ? resolvePowerEditionBook(effEdition, cleanSlug, clsBook)
      : null;
  if (powerBook) return powerBook;
  if (clsBook && !hasOnlyInlineSourceMatch(rawText, clsBook, lexicon)) {
    return clsBook;
  }
  return fallbackCoreBook(systemDir, effEdition, cleanSlug, clsBook);
}

function resolvePageDefaultBook({
  slug,
  rawText,
  tabRawText,
  tabEdition,
  systemDir,
  classification,
  lexicon,
}) {
  const sideboxBook = pickBookFromDtrpgIds(
    extractSideboxDtrpgIds(tabRawText || rawText),
    systemDir,
    lexicon,
  );
  if (sideboxBook) return sideboxBook;

  return resolveFallbackPageBook(
    rawText,
    classification?.defaultBook ?? null,
    systemDir,
    tabEdition ?? classification?.edition ?? null,
    slug.toLowerCase(),
    lexicon,
  );
}

function hasOnlyInlineSourceMatch(rawText, bookSlug, lexicon) {
  const strippedInline = String(rawText ?? "").replace(
    /^\s*\^\^\s*(?:\*{1,2})?Source:[^\n]*$/gim,
    "",
  );
  if (bookSlug === "spheres-of-power-wiki") {
    return !/\[\[div[^\]]*\]\][\s\S]*?spheresofpower\.wikidot\.com/i.test(
      strippedInline,
    );
  }
  const nonInlineBook = pickBookFromDtrpgIds(
    extractDtrpgIds(strippedInline),
    "power",
    lexicon,
  );
  return nonInlineBook === null;
}

function extractUnclosedTabSegment(normalized, classification) {
  const unclosed = normalized.match(
    /\[\[tabview\]\]\s*\[\[tab\s+([^\]]+)\]\]/i,
  );
  if (!unclosed) return null;
  const tabName = normalizeQuotes(unclosed[1]).trim().toLowerCase();
  const mappedEd =
    CONTINUATION_TAB_MAP.get(tabName) ?? classification?.edition ?? null;
  const cleaned = normalized
    .replace(/\[\[tabview\]\]\s*/gi, "")
    .replace(/\[\[\/?tab(?:\s+[^\]]+)?\]\]/gi, "")
    .replace(/\[\[\/tabview\]\]/gi, "");
  return [{ edition: mappedEd, title: unclosed[1].trim(), rawText: cleaned }];
}

function splitEditionSegments(bodyText, classification) {
  const normalized = String(bodyText ?? "").replace(/\r\n?/g, "\n");
  const tabInfo = extractEditionTabs(normalized);
  if (tabInfo.hasEditionTabs) {
    return tabInfo.tabs
      .filter((t) => !t.isIncludeOnly)
      .map((t) => ({
        edition: t.edition,
        title: t.title,
        rawText: [tabInfo.sharedPreface, t.rawText, tabInfo.sharedSuffix]
          .filter(Boolean)
          .join("\n\n"),
      }));
  }

  const contMatch = normalized.match(CONTINUATION_HEADING_RE);
  if (contMatch) {
    return parseContinuationTabs(contMatch[1], contMatch[2], classification);
  }
  return (
    extractUnclosedTabSegment(normalized, classification) ?? [
      {
        edition: classification?.edition ?? null,
        title: "",
        rawText: normalized,
      },
    ]
  );
}

function parseContinuationTabs(leadingRaw, trailingRaw, classification) {
  const segments = [];
  if (leadingRaw.trim()) {
    segments.push({
      edition: classification?.edition ?? "ultimate",
      title: "Ultimate",
      rawText: leadingRaw.trim(),
    });
  }
  const wrapped = `[[tabview]]\n${trailingRaw.replace(/\[\[\/tabview\]\][\s\S]*$/i, "")}\n[[/tabview]]`;
  const trailingInfo = extractEditionTabs(wrapped);
  for (const tab of trailingInfo.tabs) {
    if (!tab.isIncludeOnly) {
      segments.push({
        edition: tab.edition,
        title: tab.title,
        rawText: tab.rawText,
      });
    }
  }
  return segments;
}

/**
 * Extract the leading `^^**Source:** ...^^` line of an entry block, stopping
 * before any `//Addendum//` or secondary prose sections.
 * @param {string[]} lines
 * @returns {string}
 */
export function extractLeadingSourceLine(lines) {
  let nonEmptySeen = 0;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^\s*(?:\/\/|\*\*)?Addendum\b/i.test(trimmed)) break;
    if (/^\^\^\s*(?:\*{1,2})?Source:/i.test(trimmed)) return trimmed;
    nonEmptySeen++;
    if (nonEmptySeen >= 8) break;
  }
  return "";
}

function splitBracketPieces(rawInner) {
  return rawInner
    .split(/[,;]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function routeBracketGroup(inner, options, buckets) {
  const pieces = splitBracketPieces(inner);
  if (pieces.every((p) => isAbilityBracketTag(p))) {
    for (const p of pieces) buckets.tagTokens.push(slugifyId(p));
    return;
  }
  const ignored = options.ignoredBrackets;
  if (ignored && pieces.every((p) => ignored.has(p.toLowerCase()))) {
    for (const p of pieces) buckets.extraBrackets.push(p.toLowerCase());
    return;
  }
  buckets.citationBrackets.push(inner.trim());
}

function classifyBracketGroups(cleaned, options) {
  const buckets = {
    citationBrackets: [],
    tagTokens: [],
    extraBrackets: [],
  };
  const titleWithoutBrackets = cleaned
    .replace(/\s*\[([^\]]+)\]/g, (_full, inner) => {
      routeBracketGroup(inner, options, buckets);
      return "";
    })
    .trim();
  return { titleWithoutBrackets, ...buckets };
}

function parseReplacesOrUpdated(inner) {
  const rep = inner.match(/^replaces\s+(.+)$/i);
  if (rep) return { kind: "replaces", value: `Replaces ${rep[1].trim()}` };
  if (/^updated$/i.test(inner)) return { kind: "updated", value: "updated" };
  return null;
}

function collectAllowedParenTokens(token, options, state) {
  const pieces = token
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const allowed = options.allowedParens ?? null;
  const isAllowed =
    allowed === null
      ? options.keepParenTags === true
      : pieces.every(
          (p) =>
            ABILITY_PARENS.has(p.toLowerCase()) || allowed.has(p.toLowerCase()),
        );
  if (!isAllowed) return false;
  for (const p of pieces) {
    if (!ABILITY_PARENS.has(p.toLowerCase())) {
      state.parenTokens.push(p);
      state.tagTokens.push(slugifyId(p));
    }
  }
  return true;
}

/**
 * Parse a Wikidot entry heading into cleaned display name, kebab id, citation
 * brackets, parenthetical tags, and `(replaces ...)` metadata.
 * @param {string} rawTitle
 * @param {{ allowedParens?: Set<string> | null, ignoredBrackets?: Set<string> | null, keepParenTags?: boolean }} [options]
 * @returns {{ name: string, id: string, citationBrackets: string[], tagTokens: string[], parenTokens: string[], extraBrackets: string[], replaces: string | null }}
 */
export function parseHeadingMetadata(rawTitle, options = {}) {
  const cleaned = normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/[\u00a0\u202f\u2060]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const { titleWithoutBrackets, citationBrackets, tagTokens, extraBrackets } =
    classifyBracketGroups(cleaned, options);

  const state = { parenTokens: [], tagTokens, replaces: null };
  const name = titleWithoutBrackets
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      const token = inner.trim();
      if (ABILITY_PARENS.has(token.toLowerCase())) return "";
      const special = parseReplacesOrUpdated(token);
      if (special) {
        if (special.kind === "replaces" && !state.replaces) {
          state.replaces = special.value;
        }
        return "";
      }
      return collectAllowedParenTokens(token, options, state) ? "" : full;
    })
    .replace(/\s+/g, " ")
    .trim();

  return {
    name,
    id: slugifyId(name),
    citationBrackets,
    tagTokens: [...new Set(state.tagTokens)],
    parenTokens: state.parenTokens,
    extraBrackets,
    replaces: state.replaces,
  };
}

/**
 * Determine optional `edition` frontmatter field for Power entries when the
 * entry's edition differs from its target book's `_book.yaml` edition.
 * @param {string | null | undefined} edition
 * @param {string} systemDir
 * @param {string} bookSlug
 * @param {ReturnType<typeof loadBookLexicon>} lexicon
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
 * Reconstruct raw Wikidot lines for a `HeadingTreeNode` and all descendant
 * subheadings so child prose/notes stay intact inside the parent entry.
 * @param {{ level: number, rawTitle: string, lines: string[], children: any[] }} node
 * @param {boolean} [includeSelfHeading]
 * @returns {string[]}
 */
export function collectSubtreeLines(node, includeSelfHeading = false) {
  const out = [];
  if (includeSelfHeading && node.level > 0) {
    out.push(`${"+".repeat(node.level)} ${node.rawTitle}`);
  }
  out.push(...node.lines);
  for (const child of node.children ?? []) {
    out.push(...collectSubtreeLines(child, true));
  }
  return out;
}

function resolveParserContext(lexicon, contentDir, linkResolver) {
  return {
    activeLexicon: lexicon ?? loadBookLexicon(contentDir),
    activeResolver:
      linkResolver ?? (contentDir ? buildRepoLinkResolver(contentDir) : null),
  };
}

/**
 * Resolve book routing for a parsed entry and return either `{ bookSlug }`
 * or `{ quarantine }` when the source cannot be resolved.
 * @param {{ citationBrackets: string[], sourceLine: string, defaultBook: string, lexicon: ReturnType<typeof loadBookLexicon>, slug: string, entryName: string }} input
 * @returns {{ bookSlug: string, quarantine: null } | { bookSlug: null, quarantine: { slug: string, name: string, reason: string } }}
 */
export function resolveEntryBook({
  citationBrackets,
  sourceLine,
  defaultBook,
  lexicon,
  slug,
  entryName,
}) {
  const res = resolveBookFromSource({
    lexicon,
    bracketKeys: citationBrackets,
    sourceLine,
    defaultBook,
  });
  if (res.slug) return { bookSlug: res.slug, quarantine: null };
  return {
    bookSlug: null,
    quarantine: {
      slug,
      name: entryName,
      reason: res.warning ?? "Unresolved source",
    },
  };
}

/**
 * Build a converted Markdown article item from remaining raw Wikidot prose.
 * @param {string} rawArticle
 * @param {{ articleId: string, articleName: string, defaultBook: string, systemDir: string, edition: string | null, lexicon: ReturnType<typeof loadBookLexicon>, linkResolver: ((target: string) => string | null) | null }} context
 * @returns {{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, tags: string[], [key: string]: unknown }, body: string, sourceBlock: string } | null}
 */
export function buildArticleFromRaw(rawArticle, context) {
  const trimmed = String(rawArticle ?? "").trim();
  if (!trimmed) return null;
  const body = convertWikidotToMarkdown(trimmed, {
    linkResolver: context.linkResolver,
  });
  if (!body.trim()) return null;

  const editionField = resolveEditionField(
    context.edition,
    context.systemDir,
    context.defaultBook,
    context.lexicon,
  );
  return {
    relPath: `${context.defaultBook}/${context.systemDir}/articles/${context.articleId}.md`,
    frontmatter: {
      id: context.articleId,
      name: context.articleName,
      ...(editionField ? { edition: editionField } : {}),
      tags: [],
    },
    body,
    sourceBlock: trimmed,
  };
}

/**
 * Shared outer driver for edition-segmented page parsers (`feats`, `magicItems`,
 * `traditions`).
 * @template T
 * @param {{ slug?: string, rawText?: string, classification?: { system?: string | null, edition?: string | null, defaultBook?: string | null } | null, lexicon?: ReturnType<typeof loadBookLexicon>, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} input
 * @param {(seg: { edition: string | null, rawText: string, title: string }, baseContext: { slug: string, articleId: string, articleName: string, systemDir: string, edition: string | null, defaultBook: string, contentDir?: string, lexicon: ReturnType<typeof loadBookLexicon>, linkResolver: ((target: string) => string | null) | null }) => { items: T[], quarantined: Array<{ slug: string, name: string, reason: string }> }} parseSegment
 * @returns {{ items: T[], quarantined: Array<{ slug: string, name: string, reason: string }> }}
 */
export function runSegmentedPageParser(
  { slug, rawText, classification, lexicon, contentDir, linkResolver } = {},
  parseSegment,
) {
  const cleanSlug = String(slug ?? "")
    .replace(/\.txt$/i, "")
    .toLowerCase();
  const { activeLexicon, activeResolver } = resolveParserContext(
    lexicon,
    contentDir,
    linkResolver,
  );
  const header = parseArchiveHeader(rawText);
  const systemDir = resolveSystemDir(
    classification,
    classification?.defaultBook,
    cleanSlug,
  );
  const articleId = slugifyId(cleanSlug.replace(/^old-/, ""));
  const articleName =
    normalizeQuotes(stripWikidotColor(header.title))
      .replace(/^Old\s+/i, "")
      .trim() || articleId;
  const segments = splitEditionSegments(header.bodyText, classification);

  const items = [];
  const quarantined = [];
  for (const seg of segments) {
    const defaultBook = resolvePageDefaultBook({
      slug: cleanSlug,
      rawText: header.bodyText,
      tabRawText: seg.rawText,
      tabEdition: seg.edition,
      systemDir,
      classification,
      lexicon: activeLexicon,
    });
    const res = parseSegment(seg, {
      slug: cleanSlug,
      articleId,
      articleName,
      systemDir,
      edition: seg.edition,
      defaultBook,
      contentDir,
      lexicon: activeLexicon,
      linkResolver: activeResolver,
    });
    items.push(...res.items);
    quarantined.push(...res.quarantined);
  }
  return { items, quarantined };
}
