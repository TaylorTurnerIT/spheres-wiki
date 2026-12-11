import {
  buildEditionInfo,
  type EditionCounterpart,
  type EditionInfo,
  editionCacheKey,
} from "./editionCounterparts";
import { contentEntryKey } from "./entryIdentity";
import { systemIdKey } from "./systems";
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

type ArticleEditionProps = {
  articleEdition?: PowerEdition;
  counterpart?: EditionCounterpart;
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
): ArticleEditionProps {
  const info = article.system
    ? editions.get(systemIdKey(article.system, article.id))
    : undefined;
  return info?.counterpart
    ? { articleEdition: info.currentEdition, counterpart: info.counterpart }
    : {};
}

function buildArticlePath(
  article: ArticleEntry,
  collEntries: Map<string, any>,
  bookMetaMap: Map<string, BookMeta>,
  editions: Map<string, EditionInfo>,
): ArticlePath {
  const collEntry = requireArticleEntry(article, collEntries);
  const editionProps = articleEditionProps(article, editions);
  return {
    params: articleParams(article),
    props: {
      article,
      collEntry,
      book: bookMetaMap.get(article.sourceBook),
      ...editionProps,
    },
    ...editionCacheKey(collEntry, editionProps.counterpart),
  };
}

/** Build every article detail path from the resolved, collision-safe ids. */
export function buildArticlePaths(
  articles: Iterable<ArticleEntry>,
  collEntries: Map<string, any>,
  bookMetaMap: Map<string, BookMeta>,
): ArticlePath[] {
  const all = Array.from(articles);
  const editions = buildArticleEditionCounterparts(all, bookMetaMap);
  return all.map((article) =>
    buildArticlePath(article, collEntries, bookMetaMap, editions),
  );
}
