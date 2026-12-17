// Generic RPG-agnostic book provenance & store curation helpers for @spheres-wiki/core.
import type { CoreBookMeta } from "@/core/contracts/entryPlugin";

const DRIVETHRU_HOST_RE = /(^|\.)drivethru(rpg|cards|fiction|comics)\.com$/i;

export function isDriveThruStoreUrl(buyUrl: string): boolean {
  if (!URL.canParse(buyUrl)) return false;
  const parsed = new URL(buyUrl);
  return (
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    DRIVETHRU_HOST_RE.test(parsed.hostname)
  );
}

export function formatAffiliateBuyUrl(
  buyUrl: string,
  affiliateId = "",
): string | undefined {
  const trimmedUrl = buyUrl.trim();
  if (!trimmedUrl || !URL.canParse(trimmedUrl)) return undefined;
  const parsed = new URL(trimmedUrl);
  if (parsed.protocol !== "https:") return undefined;
  const trimmedId = affiliateId.trim();
  if (!trimmedId || !DRIVETHRU_HOST_RE.test(parsed.hostname)) {
    return trimmedUrl;
  }
  parsed.searchParams.set("affiliate_id", trimmedId);
  return parsed.toString();
}

export function storeHost(buyUrl: string): string {
  if (!URL.canParse(buyUrl)) return "the publisher store";
  const host = new URL(buyUrl).hostname.replace(/^www\./, "");
  return host || "the publisher store";
}

export function bookPublisher(book: Pick<CoreBookMeta, "publisher">): string {
  return typeof book.publisher === "string" && book.publisher.trim() !== ""
    ? book.publisher
    : "Unknown";
}

/** Displayable source-book callout: excludes internal books (`__built-in__`, `__system__`). */
export function isDisplayableSourceBook<
  TBook extends Pick<CoreBookMeta, "slug" | "publisher">,
>(book: TBook | undefined): book is TBook {
  if (!book) return false;
  return !book.slug.startsWith("__") && !bookPublisher(book).startsWith("__");
}

/** Visible publisher books: named, not excluded base publishers, not internal slugs. */
export function isVisiblePublisherBook(
  book: Pick<CoreBookMeta, "publisher">,
  excludedPublishers: readonly string[] = [],
): boolean {
  const publisher = bookPublisher(book);
  return (
    publisher !== "Unknown" &&
    !excludedPublishers.includes(publisher) &&
    !publisher.startsWith("__")
  );
}

/**
 * A book the store can sell: a visible publisher book that lists a price or a
 * buy link. Non-commercial community books stay out of the store, the home
 * StoreBar, and New Arrivals, but remain visible publishers in preferences.
 */
export function isStoreBook(
  book: Pick<CoreBookMeta, "publisher" | "buyUrl" | "price">,
  excludedPublishers: readonly string[] = [],
): boolean {
  return (
    isVisiblePublisherBook(book, excludedPublishers) &&
    Boolean(book.buyUrl?.trim() || book.price?.trim())
  );
}

/** Deterministic kebab-case slug for a publisher name (strips em-dashes/punctuation). */
export function publisherSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function byNewestFirst(
  a: Pick<CoreBookMeta, "publishedDate">,
  b: Pick<CoreBookMeta, "publishedDate">,
): number {
  return (
    new Date(b.publishedDate).getTime() - new Date(a.publishedDate).getTime()
  );
}

/** Newest store books not in `excludeSlugs`, sorted newest-first and sliced to `count`. */
export function latestReleases<TBook extends CoreBookMeta>(
  books: readonly TBook[],
  count: number,
  excludeSlugs?: ReadonlySet<string>,
  options?: { preferCover?: boolean },
): TBook[] {
  const candidates = books
    .filter((book) => isStoreBook(book) && !excludeSlugs?.has(book.slug))
    .sort(byNewestFirst);
  if (!options?.preferCover) return candidates.slice(0, count);
  const covered = candidates.filter((book) => Boolean(book.coverImage?.trim()));
  if (covered.length >= count) return covered.slice(0, count);
  const uncovered = candidates.filter((book) => !book.coverImage?.trim());
  return [...covered, ...uncovered].slice(0, count);
}

/** Group books by normalized publisher, groups sorted by size (desc) then name, books newest-first. */
export function groupByPublisher<TBook extends CoreBookMeta>(
  books: readonly TBook[],
): { name: string; books: TBook[] }[] {
  const groups = new Map<string, TBook[]>();
  for (const book of books) {
    const publisher = bookPublisher(book);
    let group = groups.get(publisher);
    if (!group) {
      group = [];
      groups.set(publisher, group);
    }
    group.push(book);
  }
  return [...groups.entries()]
    .map(([name, group]) => ({ name, books: group.sort(byNewestFirst) }))
    .sort(
      (a, b) => b.books.length - a.books.length || a.name.localeCompare(b.name),
    );
}

/** Resolve unique human-readable titles for books that patched an entry. */
export function resolvePatchBookTitles(
  patchBooks: readonly string[] | undefined,
  bookMetaMap: ReadonlyMap<string, Pick<CoreBookMeta, "title">>,
): string[] {
  if (!patchBooks?.length) return [];
  return [
    ...new Set(
      patchBooks
        .map((slug) => bookMetaMap.get(slug)?.title ?? slug)
        .filter(Boolean),
    ),
  ];
}
