// fallow-ignore-file duplicate-export -- site-layer wrappers bind wikiSiteConfig.excludedCorePublishers onto core bookCuration helpers
// Spheres Wiki book curation policies (core book list, DriveThruRPG affiliate ID, and neutral publisher helpers).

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
} from "@spheres-wiki/core/lib/bookCuration";
import { SYSTEMS } from "@/config/site";
import { wikiSiteConfig } from "@/config/wiki.site.config";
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
