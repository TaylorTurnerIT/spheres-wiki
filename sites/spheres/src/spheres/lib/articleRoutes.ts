import { resolvePatchBookTitles } from "@spheres-wiki/core/lib/bookCuration";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import {
  buildEditionInfo,
  type EditionInfo,
  editionCacheKey,
  hasEditionUi,
  supersededByPolishedChecker,
} from "@/spheres/lib/editionCounterparts";
import { contentEntryKey } from "@/spheres/lib/entryIdentity";
import type { ArticleEntry, BookMeta } from "@/spheres/types";
import { SPHERES_CANONICAL_ARTICLE_ROUTES } from "@/spheres/wikiPlugins";

export const CANONICAL_ARTICLE_ROUTES: Readonly<Record<string, string>> =
  SPHERES_CANONICAL_ARTICLE_ROUTES;

export function getCanonicalArticleHref(
  system: string | undefined,
  id: string,
): string | undefined {
  return CANONICAL_ARTICLE_ROUTES[system ? `${system}/${id}` : id];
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
    patchBookTitles?: readonly string[];
  };
  cacheKey?: string;
};

function requireArticleEntry(
  article: ArticleEntry,
  collEntries: ReadonlyMap<string, any>,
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

/** Root-relative route of an article; pass through `url()`. */
export function getArticleHref(
  article: Pick<ArticleEntry, "id" | "system">,
): string {
  return (
    getCanonicalArticleHref(article.system, article.id) ??
    (article.system
      ? `/${article.system}/articles/${article.id}/`
      : `/articles/${article.id}/`)
  );
}

/**
 * Edition data for every Power article that has an edition, keyed "system:id".
 * Articles pair across editions by canonical id.
 */
export function buildArticleEditionCounterparts(
  articles: Iterable<ArticleEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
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
  collEntries: ReadonlyMap<string, any>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  editions: Map<string, EditionInfo>,
  isSuperseded: (article: ArticleEntry) => boolean,
  patchBooksOf?: (
    type: string,
    system: string | undefined,
    id: string,
  ) => readonly string[],
): ArticlePath {
  const collEntry = requireArticleEntry(article, collEntries);
  const editionProps = articleEditionProps(article, editions, isSuperseded);
  const patchBookTitles = resolvePatchBookTitles(
    patchBooksOf?.("article", article.system, article.id),
    bookMetaMap,
  );
  return {
    params: articleParams(article),
    props: {
      article,
      collEntry,
      book: bookMetaMap.get(article.sourceBook),
      ...editionProps,
      ...(patchBookTitles.length > 0 ? { patchBookTitles } : {}),
    },
    ...editionCacheKey(collEntry, editionProps.edition?.counterparts),
  };
}

/** Resolve edition switcher + Polished suppression props for a standalone article page. */
export function resolveArticleEditionProps(
  articleMap: ReadonlyMap<string, ArticleEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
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
  collEntries: ReadonlyMap<string, any>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  patchBooksOf?: (
    type: string,
    system: string | undefined,
    id: string,
  ) => readonly string[],
): ArticlePath[] {
  const all = Array.from(articles);
  const editions = buildArticleEditionCounterparts(all, bookMetaMap);
  const isSuperseded = supersededByPolishedChecker(all, bookMetaMap);
  return all.map((article) =>
    buildArticlePath(
      article,
      collEntries,
      bookMetaMap,
      editions,
      isSuperseded,
      patchBooksOf,
    ),
  );
}
