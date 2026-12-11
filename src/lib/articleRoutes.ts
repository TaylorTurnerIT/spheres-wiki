import { resolveEffectivePowerEdition } from "./contentPreferences";
import { contentEntryKey } from "./entryIdentity";
import type { ArticleEntry, BookMeta, PowerEdition } from "./types";

export const CANONICAL_ARTICLE_ROUTES: Record<string, string> = {
  "power/using-spheres-of-power": "/power/using-spheres-of-power/",
  "power/how-to-build-spherecaster": "/power/how-to-build-spherecaster/",
  "power/casting-traditions": "/power/casting-traditions/",
};

export function getCanonicalArticleHref(
  system: string | undefined,
  id: string,
): string | undefined {
  if (!system) return undefined;
  return CANONICAL_ARTICLE_ROUTES[`${system}/${id}`];
}

/** The same Power article in the other edition. */
export type ArticleEditionCounterpart = {
  edition: PowerEdition;
  label: string;
  /** Root-relative route; pass through `url()` before rendering. */
  href: string;
};

type ArticleEditionProps = {
  articleEdition?: PowerEdition;
  counterpart?: ArticleEditionCounterpart;
};

export type ArticlePath = {
  params: { article: string; system?: string };
  props: ArticleEditionProps & {
    article: ArticleEntry;
    collEntry: any;
    book: BookMeta | undefined;
  };
  cacheKey?: string;
};

function requireArticleEntry(
  article: ArticleEntry,
  collEntries: Map<string, any>,
): any {
  const collEntry = collEntries.get(
    contentEntryKey("article", article.system, article.id),
  );
  if (!collEntry) {
    throw new Error(
      `Missing collection entry for article: ${article.system ?? "_"}/${article.id}`,
    );
  }
  return collEntry;
}

function articleParams(article: ArticleEntry): {
  article: string;
  system?: string;
} {
  return article.system
    ? { system: article.system, article: article.id }
    : { article: article.id };
}

/** A counterpart changes the rendered page, so it is part of the cache key. */
function articleCacheKey(
  collEntry: any,
  counterpart: ArticleEditionCounterpart | undefined,
): { cacheKey?: string } {
  if (!collEntry.digest) return {};
  const suffix = counterpart ? `:${counterpart.href}` : "";
  return { cacheKey: `${collEntry.digest}${suffix}` };
}

const EDITIONS: Record<
  PowerEdition,
  { label: string; other: PowerEdition; coreBook: string }
> = {
  ultimate: {
    label: "Ultimate",
    other: "original",
    coreBook: "ultimate-spheres-of-power",
  },
  original: {
    label: "Original",
    other: "ultimate",
    coreBook: "spheres-of-power",
  },
};

function powerArticleEdition(
  article: ArticleEntry,
  bookMetaMap: Map<string, BookMeta>,
): PowerEdition | undefined {
  if (article.system !== "power") return undefined;
  return resolveEffectivePowerEdition(
    bookMetaMap.get(article.sourceBook),
    article.edition,
    article.system,
  );
}

function editionKey(edition: PowerEdition, article: ArticleEntry): string {
  return `${edition}:${article.canonicalId ?? article.id}`;
}

/** Core book first, then the unsuffixed id, then id order. */
function compareCounterparts(
  a: ArticleEntry,
  b: ArticleEntry,
  coreBook: string,
): number {
  return (
    Number(b.sourceBook === coreBook) - Number(a.sourceBook === coreBook) ||
    Number(Boolean(a.canonicalId)) - Number(Boolean(b.canonicalId)) ||
    a.id.localeCompare(b.id)
  );
}

/** Index one preferred Power article for each (edition, canonical id). */
function indexPowerEditions(
  articles: ArticleEntry[],
  bookMetaMap: Map<string, BookMeta>,
): Map<string, ArticleEntry> {
  const index = new Map<string, ArticleEntry>();
  for (const article of articles) {
    const edition = powerArticleEdition(article, bookMetaMap);
    if (!edition) continue;
    const key = editionKey(edition, article);
    const current = index.get(key);
    const { coreBook } = EDITIONS[edition];
    if (!current || compareCounterparts(article, current, coreBook) < 0) {
      index.set(key, article);
    }
  }
  return index;
}

function articleHref(article: ArticleEntry): string {
  return (
    getCanonicalArticleHref(article.system, article.id) ??
    `/${article.system}/articles/${article.id}/`
  );
}

function articleEditionProps(
  article: ArticleEntry,
  editionIndex: Map<string, ArticleEntry>,
  bookMetaMap: Map<string, BookMeta>,
): ArticleEditionProps {
  const articleEdition = powerArticleEdition(article, bookMetaMap);
  if (!articleEdition) return {};
  const edition = EDITIONS[articleEdition].other;
  const other = editionIndex.get(editionKey(edition, article));
  if (!other) return {};
  return {
    articleEdition,
    counterpart: {
      edition,
      label: EDITIONS[edition].label,
      href: articleHref(other),
    },
  };
}

function buildArticlePath(
  article: ArticleEntry,
  collEntries: Map<string, any>,
  bookMetaMap: Map<string, BookMeta>,
  editionIndex: Map<string, ArticleEntry>,
): ArticlePath {
  const collEntry = requireArticleEntry(article, collEntries);
  const editionProps = articleEditionProps(article, editionIndex, bookMetaMap);
  return {
    params: articleParams(article),
    props: {
      article,
      collEntry,
      book: bookMetaMap.get(article.sourceBook),
      ...editionProps,
    },
    ...articleCacheKey(collEntry, editionProps.counterpart),
  };
}

/** Build every article detail path from the resolved, collision-safe ids. */
export function buildArticlePaths(
  articles: Iterable<ArticleEntry>,
  collEntries: Map<string, any>,
  bookMetaMap: Map<string, BookMeta>,
): ArticlePath[] {
  const all = Array.from(articles);
  const editionIndex = indexPowerEditions(all, bookMetaMap);
  return all.map((article) =>
    buildArticlePath(article, collEntries, bookMetaMap, editionIndex),
  );
}
