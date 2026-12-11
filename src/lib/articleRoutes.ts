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
export function editionCacheKey(
  collEntry: any,
  counterpart: ArticleEditionCounterpart | undefined,
): { cacheKey?: string } {
  if (!collEntry?.digest) return {};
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

/** The entry fields that Ultimate and Original pairing reads. */
type EditionEntry = Pick<
  ArticleEntry,
  "id" | "canonicalId" | "sourceBook" | "edition" | "system"
>;

/** The Power edition of an entry; `undefined` for shared and non-Power ones. */
export function powerEntryEdition(
  entry: EditionEntry,
  bookMetaMap: Map<string, BookMeta>,
): PowerEdition | undefined {
  if (entry.system !== "power") return undefined;
  return resolveEffectivePowerEdition(
    bookMetaMap.get(entry.sourceBook),
    entry.edition,
    entry.system,
  );
}

function editionKey(edition: PowerEdition, entry: EditionEntry): string {
  return `${edition}:${entry.canonicalId ?? entry.id}`;
}

/** Core book first, then the unsuffixed id, then id order. */
function compareCounterparts(
  a: EditionEntry,
  b: EditionEntry,
  coreBook: string,
): number {
  return (
    Number(b.sourceBook === coreBook) - Number(a.sourceBook === coreBook) ||
    Number(Boolean(a.canonicalId)) - Number(Boolean(b.canonicalId)) ||
    a.id.localeCompare(b.id)
  );
}

/** Index one preferred Power entry for each (edition, canonical id). */
export function indexPowerEditions<T extends EditionEntry>(
  entries: T[],
  bookMetaMap: Map<string, BookMeta>,
): Map<string, T> {
  const index = new Map<string, T>();
  for (const entry of entries) {
    const edition = powerEntryEdition(entry, bookMetaMap);
    if (!edition) continue;
    const key = editionKey(edition, entry);
    const current = index.get(key);
    const { coreBook } = EDITIONS[edition];
    if (!current || compareCounterparts(entry, current, coreBook) < 0) {
      index.set(key, entry);
    }
  }
  return index;
}

/** The preferred candidate of one edition, with the counterpart tie-breaker. */
export function preferredEditionEntry<T extends EditionEntry>(
  candidates: T[],
  edition: PowerEdition,
  bookMetaMap: Map<string, BookMeta>,
): T | undefined {
  const { coreBook } = EDITIONS[edition];
  return candidates
    .filter((entry) => powerEntryEdition(entry, bookMetaMap) === edition)
    .sort((a, b) => compareCounterparts(a, b, coreBook))[0];
}

/** The same entry in the other edition, from an `indexPowerEditions` index. */
export function findEditionCounterpart<T extends EditionEntry>(
  entry: T,
  currentEdition: PowerEdition,
  editionIndex: Map<string, T>,
  hrefOf: (other: T) => string,
): ArticleEditionCounterpart | undefined {
  const edition = EDITIONS[currentEdition].other;
  const other = editionIndex.get(editionKey(edition, entry));
  if (!other) return undefined;
  return { edition, label: EDITIONS[edition].label, href: hrefOf(other) };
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

function articleEditionProps(
  article: ArticleEntry,
  editionIndex: Map<string, ArticleEntry>,
  bookMetaMap: Map<string, BookMeta>,
): ArticleEditionProps {
  const articleEdition = powerEntryEdition(article, bookMetaMap);
  if (!articleEdition) return {};
  const counterpart = findEditionCounterpart(
    article,
    articleEdition,
    editionIndex,
    getArticleHref,
  );
  return counterpart ? { articleEdition, counterpart } : {};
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
  const editionIndex = indexPowerEditions(all, bookMetaMap);
  return all.map((article) =>
    buildArticlePath(article, collEntries, bookMetaMap, editionIndex),
  );
}
