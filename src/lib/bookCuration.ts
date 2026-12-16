import { SYSTEMS } from "../config/site";
import type { BookMeta } from "./types";

/**
 * Book curation policies shared by the home page (StoreBar), store index, and
 * preferences page: core-book slugs, publisher normalization, visibility
 * checks, deterministic publisher slugs, and newest-first ordering.
 */

export const CORE_BOOK_SLUGS = [
  ...Object.values(SYSTEMS).map((sys) => sys.coreBook),
  "spheres-of-origin",
  "legends-of-the-spheres",
];

export const DRIVETHRU_AFFILIATE_ID = "549120";

const DRIVETHRU_HOST_RE = /(^|\.)drivethru(rpg|cards|fiction|comics)\.com$/i;

export function isDriveThruStoreUrl(buyUrl: string): boolean {
  if (!URL.canParse(buyUrl)) return false;
  const parsed = new URL(buyUrl);
  return (
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    DRIVETHRU_HOST_RE.test(parsed.hostname)
  );
}

export function formatStoreBuyUrl(
  buyUrl: string,
  affiliateId: string = DRIVETHRU_AFFILIATE_ID,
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

export function bookPublisher(book: Pick<BookMeta, "publisher">): string {
  return typeof book.publisher === "string" && book.publisher.trim() !== ""
    ? book.publisher
    : "Unknown";
}

/** Displayable source-book callout: excludes internal books (`__built-in__`, `__system__`). */
export function isDisplayableSourceBook(
  book: Pick<BookMeta, "slug" | "publisher"> | undefined,
): book is BookMeta {
  if (!book) return false;
  return !book.slug.startsWith("__") && !bookPublisher(book).startsWith("__");
}

/** Visible publisher books: named, not Paizo base rules, not internal slugs. */
export function isVisiblePublisherBook(
  book: Pick<BookMeta, "publisher">,
): boolean {
  const publisher = bookPublisher(book);
  return (
    publisher !== "Unknown" &&
    publisher !== "Paizo" &&
    !publisher.startsWith("__")
  );
}

/**
 * A book the store can sell: a visible publisher book that lists a price or a
 * buy link. Non-commercial community books stay out of the store, the home
 * StoreBar, and New Arrivals, but remain visible publishers in preferences.
 */
export function isStoreBook(
  book: Pick<BookMeta, "publisher" | "buyUrl" | "price">,
): boolean {
  return (
    isVisiblePublisherBook(book) &&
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
  a: Pick<BookMeta, "publishedDate">,
  b: Pick<BookMeta, "publishedDate">,
): number {
  return (
    new Date(b.publishedDate).getTime() - new Date(a.publishedDate).getTime()
  );
}

/** Newest store books not in `excludeSlugs`, sorted newest-first and sliced to `count`. */
export function latestReleases(
  books: BookMeta[],
  count: number,
  excludeSlugs?: Set<string>,
  options?: { preferCover?: boolean },
): BookMeta[] {
  const candidates = books
    .filter((book) => isStoreBook(book) && !excludeSlugs?.has(book.slug))
    .sort(byNewestFirst);
  if (!options?.preferCover) return candidates.slice(0, count);
  const covered = candidates.filter((book) => Boolean(book.coverImage?.trim()));
  if (covered.length >= count) return covered.slice(0, count);
  const uncovered = candidates.filter((book) => !book.coverImage?.trim());
  return [...covered, ...uncovered].slice(0, count);
}

/** Core system books in canonical order (missing slugs omitted). */
export function coreBooksOf(
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): BookMeta[] {
  return CORE_BOOK_SLUGS.map((slug) => bookMetaMap.get(slug)).filter(
    (b): b is BookMeta => b !== undefined,
  );
}

/** Group books by normalized publisher, groups sorted by size (desc) then name, books newest-first. */
export function groupByPublisher(
  books: BookMeta[],
): { name: string; books: BookMeta[] }[] {
  const groups = new Map<string, BookMeta[]>();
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

type PublisherTier = "official" | "third-party" | "community";

export const PUBLISHER_TIER_LABELS: Record<PublisherTier, string> = {
  official: "Official Publishers",
  "third-party": "Third-Party Publishers",
  community: "Community Publishers",
};

const OFFICIAL_PUBLISHER_SLUGS = new Set(["drop-dead-studios"]);

export function publisherTier(name: string): PublisherTier {
  const slug = publisherSlug(name);
  if (OFFICIAL_PUBLISHER_SLUGS.has(slug)) return "official";
  if (slug.includes("community")) return "community";
  return "third-party";
}

/** Group books into Official, Third-Party, and Community tiers, preserving publisher ordering inside each tier. */
export function groupPublishersByTier(books: BookMeta[]): {
  tier: PublisherTier;
  label: string;
  publishers: { name: string; books: BookMeta[] }[];
}[] {
  const byTier = new Map<PublisherTier, BookMeta[]>();
  for (const book of books) {
    const tier = publisherTier(bookPublisher(book));
    const bucket = byTier.get(tier) ?? [];
    bucket.push(book);
    byTier.set(tier, bucket);
  }
  const order: PublisherTier[] = ["official", "third-party", "community"];
  return order
    .map((tier) => ({
      tier,
      label: PUBLISHER_TIER_LABELS[tier],
      publishers: groupByPublisher(byTier.get(tier) ?? []),
    }))
    .filter((group) => group.publishers.length > 0);
}
