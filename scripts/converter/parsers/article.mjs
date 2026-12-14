/**
 * Article-class Wikidot -> Markdown parser.
 *
 * Converts rules, guide, race, bestiary, template, class-options, FCB, oath,
 * and example-build pages into `{book}/{system}/articles/{id}.md` entries,
 * splitting mixed-edition tabs cleanly without merging editions.
 */
import {
  prepareParserInput,
  resolveEditionField,
  resolveExistingBookOnWeakFallback,
  resolveTabBook,
} from "../core/edition.mjs";
import { extractDtrpgIds } from "../core/lexicon.mjs";
import {
  convertWikidotToMarkdown,
  extractEditionTabs,
  normalizeQuotes,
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

function resolveArticleSystemDir(classification, defaultBook, rawText) {
  const sys = classification?.system ?? null;
  if (sys === "pf1e") {
    if (
      MIGHT_PF1E_BOOKS.has(defaultBook) ||
      /\[\[include\s+(?:som|tinker)-template\]\]/i.test(rawText ?? "")
    ) {
      return "might";
    }
    return "power";
  }
  return sys;
}

function hasExplicitArticleBook(rawText, lexicon) {
  if (extractDtrpgIds(rawText).some((id) => lexicon.dtrpgIdToBook.has(id))) {
    return true;
  }
  return /^\s*(?:\^\^\s*)?(?:\*{1,2})?Source:\s*\S/im.test(rawText);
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
  {
    id,
    name,
    defaultBook,
    systemDir,
    contentDir,
    activeLexicon,
    activeResolver,
  },
) {
  const items = [];
  const skippedTabs = [];

  for (const tab of tabInfo.tabs) {
    if (tab.isIncludeOnly) {
      skippedTabs.push({ title: tab.title, includeTarget: tab.includeTarget });
      continue;
    }
    const rawTabBook = resolveTabBook(
      tab.edition,
      tab.rawText,
      defaultBook,
      activeLexicon,
      tab.title,
    );
    const tabBook = resolveExistingBookOnWeakFallback({
      contentDir,
      type: "article",
      systemDir,
      id,
      edition: tab.edition,
      bookSlug: rawTabBook,
      hasExplicitBook: hasExplicitArticleBook(tab.rawText, activeLexicon),
      lexicon: activeLexicon,
    });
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
export function parseArticlePage(input = {}) {
  const { cleanSlug, activeLexicon, activeResolver, header } =
    prepareParserInput(input);
  const { classification, contentDir } = input;
  const id = slugifyId(cleanSlug.replace(/^old-/, ""));
  const name = cleanArticleTitle(header.title, cleanSlug);
  const defaultBook = classification?.defaultBook ?? "spheres-of-power-wiki";
  const systemDir = resolveArticleSystemDir(
    classification,
    defaultBook,
    header.bodyText,
  );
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
      contentDir,
      activeLexicon,
      activeResolver,
    });
  }

  const edition = classification?.edition ?? null;
  const bookSlug = resolveExistingBookOnWeakFallback({
    contentDir,
    type: "article",
    systemDir,
    id,
    edition,
    bookSlug: defaultBook,
    hasExplicitBook: hasExplicitArticleBook(header.bodyText, activeLexicon),
    lexicon: activeLexicon,
  });

  return {
    items: [
      buildArticleItem({
        id,
        name,
        bookSlug,
        systemDir,
        edition,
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
