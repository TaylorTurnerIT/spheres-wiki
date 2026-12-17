import type { CoreBookMeta } from "@/core/contracts/entryPlugin";

const DEFAULT_CC_BY_LICENSE_URL =
  "https://creativecommons.org/licenses/by/4.0/";

interface CcByAttributionNotice {
  slug: string;
  title: string;
  attribution: string;
  licenseUrl: string;
}

interface CcByAttributionGroup {
  publisher: string;
  slug: string;
  notices: CcByAttributionNotice[];
}

interface CcByOptions {
  readonly publisherOrder?: readonly string[];
}

/** @public Build an anchor-safe slug for a publisher heading on `/legal/`. */
export function publisherAnchorSlug(prefix: string, publisher: string): string {
  const normalized = publisher
    .toLowerCase()
    .replace(/\u2014/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${prefix}-${normalized || "publisher"}`;
}

/** @public Sort publishers using configured order first, then alphabetically. */
export function comparePublishers(
  a: string,
  b: string,
  publisherOrder: readonly string[] = [],
): number {
  const ia = publisherOrder.indexOf(a);
  const ib = publisherOrder.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b);
}

/**
 * Return true for live, non-staged books licensed under `cc-by-4.0` (including
 * community books).
 *
 * @public
 */
export function isCcByBook(book: CoreBookMeta, hasEntries: boolean): boolean {
  if (!hasEntries) return false;
  if (book.staged === true) return false;
  if (book.slug === "__built-in__") return false;
  return book.license === "cc-by-4.0";
}

/**
 * Group live CC-BY-4.0 attribution notices by publisher for `/legal/`.
 *
 * @public
 */
export function buildCcByAttributionGroups(
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
  liveSlugs: ReadonlySet<string>,
  options?: CcByOptions,
): CcByAttributionGroup[] {
  const byPublisher = new Map<string, CcByAttributionNotice[]>();

  for (const book of bookMetaMap.values()) {
    if (!isCcByBook(book, liveSlugs.has(book.slug))) continue;
    const attribution = book.attribution?.trim();
    if (!attribution) continue;

    const list = byPublisher.get(book.publisher) ?? [];
    list.push({
      slug: book.slug,
      title: book.title,
      attribution,
      licenseUrl: book.licenseUrl?.trim() || DEFAULT_CC_BY_LICENSE_URL,
    });
    byPublisher.set(book.publisher, list);
  }

  return [...byPublisher.entries()]
    .sort(([pubA], [pubB]) =>
      comparePublishers(pubA, pubB, options?.publisherOrder),
    )
    .map(([publisher, notices]) => ({
      publisher,
      slug: publisherAnchorSlug("cc-by", publisher),
      notices: notices.sort((a, b) => a.title.localeCompare(b.title)),
    }));
}

/**
 * Find live, non-staged `cc-by-4.0` books missing a non-empty `attribution`.
 *
 * @public
 */
export function findMissingCcByBooks(
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
  liveSlugs: ReadonlySet<string>,
): CoreBookMeta[] {
  const missing: CoreBookMeta[] = [];

  for (const book of bookMetaMap.values()) {
    if (!isCcByBook(book, liveSlugs.has(book.slug))) continue;
    if (book.attribution?.trim()) continue;
    missing.push(book);
  }

  return missing.sort((a, b) => a.slug.localeCompare(b.slug));
}
