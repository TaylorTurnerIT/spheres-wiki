import { bookPublisher, isVisiblePublisherBook } from "./bookCuration";
import type { BookMeta } from "./types";

const APRIL_FOOLS_DATE_RE = /-04-01$/;
const DROP_DEAD_STUDIOS = "Drop Dead Studios";

export type CountableSystemEntry = {
  id?: string;
  type?: string;
  system?: string;
  sourceBook: string;
};

export type SystemEntryCountMaps = {
  sphereMap: ReadonlyMap<string, CountableSystemEntry>;
  classMap: ReadonlyMap<string, CountableSystemEntry>;
  archetypeMap: ReadonlyMap<string, CountableSystemEntry>;
  talentMap: ReadonlyMap<string, CountableSystemEntry>;
  featMap: ReadonlyMap<string, CountableSystemEntry>;
  articleMap: ReadonlyMap<string, CountableSystemEntry>;
};

function addEntriesFromMap(
  map: ReadonlyMap<string, CountableSystemEntry>,
  fallbackType: string,
  system: string,
  counts: Map<string, number>,
  seenObjects: Set<CountableSystemEntry>,
  seenKeys: Set<string>,
): void {
  for (const entry of map.values()) {
    if (entry.system !== system || !entry.sourceBook) continue;
    if (seenObjects.has(entry)) continue;
    seenObjects.add(entry);

    if (entry.id !== undefined) {
      const key = `${entry.type ?? fallbackType}:${entry.system}:${entry.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
    }

    counts.set(entry.sourceBook, (counts.get(entry.sourceBook) ?? 0) + 1);
  }
}

/**
 * Counts resolved entries matching `entry.system === system` per `sourceBook`
 * across spheres, classes, archetypes, talents, feats, and articles without
 * double-counting identical entry objects or typed system identities.
 */
export function countSystemEntriesByBook(
  system: string,
  entryMaps: SystemEntryCountMaps,
): Map<string, number> {
  const counts = new Map<string, number>();
  const seenObjects = new Set<CountableSystemEntry>();
  const seenKeys = new Set<string>();

  const mapList: ReadonlyArray<
    readonly [string, ReadonlyMap<string, CountableSystemEntry>]
  > = [
    ["sphere", entryMaps.sphereMap],
    ["class", entryMaps.classMap],
    ["archetype", entryMaps.archetypeMap],
    ["talent", entryMaps.talentMap],
    ["feat", entryMaps.featMap],
    ["article", entryMaps.articleMap],
  ];

  for (const [fallbackType, map] of mapList) {
    addEntriesFromMap(map, fallbackType, system, counts, seenObjects, seenKeys);
  }

  return counts;
}

function isEligibleCollageBook(book: BookMeta): boolean {
  return (
    Boolean(book.coverImage?.trim()) &&
    !book.staged &&
    !APRIL_FOOLS_DATE_RE.test(book.publishedDate) &&
    isVisiblePublisherBook(book)
  );
}

function compareByCountThenSlug(
  a: BookMeta,
  b: BookMeta,
  counts: ReadonlyMap<string, number>,
): number {
  const countDiff = (counts.get(b.slug) ?? 0) - (counts.get(a.slug) ?? 0);
  if (countDiff !== 0) return countDiff;
  return a.slug.localeCompare(b.slug);
}

/**
 * Selects up to `maxCovers` eligible book covers for a system collage banner:
 *   1. The system's `coreBookSlug` first (if eligible).
 *   2. Drop Dead Studios books with entries in `system`, sorted by entry count desc, slug asc.
 *   3. Other visible publisher books with entries in `system`, sorted by entry count desc, slug asc.
 */
export function selectSystemCollageBooks(
  _system: string,
  coreBookSlug: string,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  systemEntryCountsByBook: ReadonlyMap<string, number>,
  maxCovers = 10,
): BookMeta[] {
  if (maxCovers <= 0) return [];

  const selected: BookMeta[] = [];
  const ddsBooks: BookMeta[] = [];
  const otherBooks: BookMeta[] = [];

  const coreBook = bookMetaMap.get(coreBookSlug);
  if (coreBook && isEligibleCollageBook(coreBook)) {
    selected.push(coreBook);
  }

  for (const book of bookMetaMap.values()) {
    if (book.slug === coreBookSlug) continue;
    if (!isEligibleCollageBook(book)) continue;
    if ((systemEntryCountsByBook.get(book.slug) ?? 0) <= 0) continue;

    if (bookPublisher(book).trim() === DROP_DEAD_STUDIOS) {
      ddsBooks.push(book);
    } else {
      otherBooks.push(book);
    }
  }

  ddsBooks.sort((a, b) =>
    compareByCountThenSlug(a, b, systemEntryCountsByBook),
  );
  otherBooks.sort((a, b) =>
    compareByCountThenSlug(a, b, systemEntryCountsByBook),
  );

  return [...selected, ...ddsBooks, ...otherBooks].slice(0, maxCovers);
}
