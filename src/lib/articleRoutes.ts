import {
  buildEditionInfo,
  type EditionInfo,
  editionCacheKey,
  hasEditionUi,
  supersededByPolishedChecker,
} from "./editionCounterparts";
import { contentEntryKey } from "./entryIdentity";
import { systemIdKey } from "./systems";
import type { ArticleEntry, BookMeta } from "./types";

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

/** Edition data of an article page that needs a switcher or Polished callout. */
type ArticleEditionProps = {
  edition?: EditionInfo;
  /** Set when a Polished rework replaces this article. */
  supersededByPolished?: boolean;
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

/** Root-relative route of a system article; pass through `url()`. */
export function getArticleHref(
  article: Pick<ArticleEntry, "id" | "system">,
): string {
  return (
    getCanonicalArticleHref(article.system, article.id) ??
    `/${article.system}/articles/${article.id}/`
  );
}

/**
 * Edition data for every Power article that has an edition, keyed "system:id".
 * Articles pair across editions by canonical id.
 */
export function buildArticleEditionCounterparts(
  articles: Iterable<ArticleEntry>,
  bookMetaMap: Map<string, BookMeta>,
): Map<string, EditionInfo> {
  const systemArticles = Array.from(articles).filter(
    (article): article is ArticleEntry & { system: string } =>
      article.system !== undefined,
  );
  return buildEditionInfo(systemArticles, bookMetaMap, {
    hrefOf: getArticleHref,
  });
}

function articleEditionProps(
  article: ArticleEntry,
  editions: Map<string, EditionInfo>,
  isSuperseded: (article: ArticleEntry) => boolean,
): ArticleEditionProps {
  const info = article.system
    ? editions.get(systemIdKey(article.system, article.id))
    : undefined;
  return {
    ...(info && hasEditionUi(info) ? { edition: info } : {}),
    ...(isSuperseded(article) ? { supersededByPolished: true } : {}),
  };
}

function buildArticlePath(
  article: ArticleEntry,
  collEntries: Map<string, any>,
  bookMetaMap: Map<string, BookMeta>,
  editions: Map<string, EditionInfo>,
  isSuperseded: (article: ArticleEntry) => boolean,
): ArticlePath {
  const collEntry = requireArticleEntry(article, collEntries);
  const editionProps = articleEditionProps(article, editions, isSuperseded);
  return {
    params: articleParams(article),
    props: {
      article,
      collEntry,
      book: bookMetaMap.get(article.sourceBook),
      ...editionProps,
    },
    ...editionCacheKey(collEntry, editionProps.edition?.counterparts),
  };
}

/** Resolve edition switcher + Polished suppression props for a standalone article page. */
export function resolveArticleEditionProps(
  articleMap: Map<string, ArticleEntry>,
  bookMetaMap: Map<string, BookMeta>,
  system: string | undefined,
  id: string,
): ArticleEditionProps {
  const resolved = system ? articleMap.get(systemIdKey(system, id)) : undefined;
  if (!resolved) return {};
  const editions = buildArticleEditionCounterparts(
    articleMap.values(),
    bookMetaMap,
  );
  const isSuperseded = supersededByPolishedChecker(
    articleMap.values(),
    bookMetaMap,
  );
  return articleEditionProps(resolved, editions, isSuperseded);
}

/** Build every article detail path from the resolved, collision-safe ids. */
export function buildArticlePaths(
  articles: Iterable<ArticleEntry>,
  collEntries: Map<string, any>,
  bookMetaMap: Map<string, BookMeta>,
): ArticlePath[] {
  const all = Array.from(articles);
  const editions = buildArticleEditionCounterparts(all, bookMetaMap);
  const isSuperseded = supersededByPolishedChecker(all, bookMetaMap);
  return all.map((article) =>
    buildArticlePath(article, collEntries, bookMetaMap, editions, isSuperseded),
  );
}
