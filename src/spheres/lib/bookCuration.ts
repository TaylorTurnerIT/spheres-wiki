// fallow-ignore-file duplicate-export -- site-layer wrappers bind wikiSiteConfig.excludedCorePublishers onto core bookCuration helpers
// Spheres Wiki book curation policies (core book list, Drop Dead Studios affiliate ID & official tier).
import { SYSTEMS } from "@/config/site";
import { wikiSiteConfig } from "@/config/wiki.site.config";
import {
  bookPublisher,
  byNewestFirst,
  latestReleases as coreLatestReleases,
  formatAffiliateBuyUrl,
  groupByPublisher,
  isStoreBook as isCoreStoreBook,
  isVisiblePublisherBook as isCoreVisiblePublisherBook,
  isDisplayableSourceBook,
  isDriveThruStoreUrl,
  publisherSlug,
  storeHost,
} from "@/core/lib/bookCuration";
import type { BookMeta } from "@/spheres/types";

const EXCLUDED_CORE_PUBLISHERS = wikiSiteConfig.excludedCorePublishers ?? [];

export function isVisiblePublisherBook(
  book: Pick<BookMeta, "publisher">,
): boolean {
  return isCoreVisiblePublisherBook(book, EXCLUDED_CORE_PUBLISHERS);
}

export function isStoreBook(
  book: Pick<BookMeta, "publisher" | "buyUrl" | "price">,
): boolean {
  return isCoreStoreBook(book, EXCLUDED_CORE_PUBLISHERS);
}

export function latestReleases<TBook extends BookMeta>(
  books: readonly TBook[],
  count: number,
  excludeSlugs?: ReadonlySet<string>,
  options?: { preferCover?: boolean },
): TBook[] {
  return coreLatestReleases(
    books.filter((b) => isVisiblePublisherBook(b)),
    count,
    excludeSlugs,
    options,
  );
}

export {
  bookPublisher,
  byNewestFirst,
  groupByPublisher,
  isDisplayableSourceBook,
  isDriveThruStoreUrl,
  publisherSlug,
  storeHost,
};

export const CORE_BOOK_SLUGS = [
  ...Object.values(SYSTEMS).map((sys) => sys.coreBook),
  "spheres-of-origin",
  "legends-of-the-spheres",
];

export const DRIVETHRU_AFFILIATE_ID = "549120";

export function formatStoreBuyUrl(
  buyUrl: string,
  affiliateId: string = DRIVETHRU_AFFILIATE_ID,
): string | undefined {
  return formatAffiliateBuyUrl(buyUrl, affiliateId);
}

/** Core system books in canonical order (missing slugs omitted). */
export function coreBooksOf(
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): BookMeta[] {
  return CORE_BOOK_SLUGS.map((slug) => bookMetaMap.get(slug)).filter(
    (b): b is BookMeta => b !== undefined,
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
