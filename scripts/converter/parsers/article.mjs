/**
 * Article-class Wikidot -> Markdown parser.
 *
 * Converts rules, guide, race, bestiary, template, class-options, FCB, oath,
 * and example-build pages into `{book}/{system}/articles/{id}.md` entries,
 * splitting mixed-edition tabs cleanly without merging editions.
 */
import { extractDtrpgIds, loadBookLexicon } from "../core/lexicon.mjs";
import {
  buildRepoLinkResolver,
  convertWikidotToMarkdown,
  extractEditionTabs,
  normalizeQuotes,
  parseArchiveHeader,
  slugifyId,
  stripWikidotColor,
} from "../core/markup.mjs";

const MIGHT_PF1E_BOOKS = new Set([
  "spheres-of-might",
  "diamond-spheres-expanded-tinker-and-silverminds",
]);

function cleanArticleTitle(rawTitle, slug) {
  const base = rawTitle || slug.replace(/^old-/, "").replace(/-/g, " ");
  const title = normalizeQuotes(stripWikidotColor(base))
    .trim()
    .replace(/^Old\s+/i, "")
    .replace(/\s*\[[^\]]+\]/g, "")
    .trim();
  return title || slug;
}

function resolveArticleSystemDir(classification, defaultBook) {
  const sys = classification?.system ?? null;
  if (sys === "pf1e") {
    return MIGHT_PF1E_BOOKS.has(defaultBook) ? "might" : "power";
  }
  return sys;
}

function matchTabDtrpgBook(tabRawText, lexicon) {
  return extractDtrpgIds(tabRawText)
    .map((id) => lexicon.dtrpgIdToBook.get(id))
    .find(Boolean);
}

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

function resolveSpecialTabBook(tabEdition, defaultBook, lexicon) {
  const swap = EDITION_SWAP_BOOKS[tabEdition];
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

function resolveTabBook(tabEdition, tabRawText, defaultBook, lexicon) {
  return (
    matchTabDtrpgBook(tabRawText, lexicon) ??
    resolveSpecialTabBook(tabEdition, defaultBook, lexicon)
  );
}

function resolveEditionField(edition, systemDir, bookSlug, lexicon) {
  if (!edition || systemDir !== "power" || !VALID_POWER_EDITIONS.has(edition)) {
    return undefined;
  }
  const bookEdition = lexicon.bookMeta.get(bookSlug)?.edition ?? null;
  return bookEdition === edition ? undefined : edition;
}

function buildArticleItem({
  id,
  name,
  bookSlug,
  systemDir,
  edition,
  tags,
  rawSegment,
  lexicon,
  linkResolver,
}) {
  const body = convertWikidotToMarkdown(rawSegment, { linkResolver });
  const editionField = resolveEditionField(
    edition,
    systemDir,
    bookSlug,
    lexicon,
  );
  const relPath = systemDir
    ? `${bookSlug}/${systemDir}/articles/${id}.md`
    : `${bookSlug}/articles/${id}.md`;

  return {
    relPath,
    frontmatter: {
      id,
      name,
      ...(editionField ? { edition: editionField } : {}),
      tags: tags ?? [],
    },
    body,
    sourceBlock: rawSegment,
  };
}

function parseTabbedArticle(
  tabInfo,
  { id, name, defaultBook, systemDir, activeLexicon, activeResolver },
) {
  const items = [];
  const skippedTabs = [];

  for (const tab of tabInfo.tabs) {
    if (tab.isIncludeOnly) {
      skippedTabs.push({ title: tab.title, includeTarget: tab.includeTarget });
      continue;
    }
    const tabBook = resolveTabBook(
      tab.edition,
      tab.rawText,
      defaultBook,
      activeLexicon,
    );
    const combinedRaw = [
      tabInfo.sharedPreface,
      tab.rawText,
      tabInfo.sharedSuffix,
    ]
      .filter(Boolean)
      .join("\n\n");
    items.push(
      buildArticleItem({
        id,
        name,
        bookSlug: tabBook,
        systemDir,
        edition: tab.edition,
        tags: [],
        rawSegment: combinedRaw,
        lexicon: activeLexicon,
        linkResolver: activeResolver,
      }),
    );
  }

  return { items, skippedTabs, quarantined: [] };
}

/**
 * Parse an article-class archive page into one or more planned Markdown files.
 */
export function parseArticlePage({
  slug,
  rawText,
  classification,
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
  const id = slugifyId(cleanSlug.replace(/^old-/, ""));
  const name = cleanArticleTitle(header.title, cleanSlug);
  const defaultBook = classification?.defaultBook ?? "spheres-of-power-wiki";
  const systemDir = resolveArticleSystemDir(classification, defaultBook);
  const tabInfo =
    systemDir === "power"
      ? extractEditionTabs(header.bodyText)
      : { hasEditionTabs: false, tabs: [] };

  if (tabInfo.hasEditionTabs) {
    return parseTabbedArticle(tabInfo, {
      id,
      name,
      defaultBook,
      systemDir,
      activeLexicon,
      activeResolver,
    });
  }

  return {
    items: [
      buildArticleItem({
        id,
        name,
        bookSlug: defaultBook,
        systemDir,
        edition: classification?.edition ?? null,
        tags: [],
        rawSegment: header.bodyText,
        lexicon: activeLexicon,
        linkResolver: activeResolver,
      }),
    ],
    skippedTabs: [],
    quarantined: [],
  };
}
