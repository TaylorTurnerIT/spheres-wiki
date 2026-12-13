import { SYSTEMS } from "../config/site";
import { bookPublisher, isVisiblePublisherBook } from "./bookCuration";
import type { BookMeta } from "./types";

const APRIL_FOOLS_DATE_RE = /-04-01$/;
const DROP_DEAD_STUDIOS = "Drop Dead Studios";
const LEGACY_POWER_CORE_BOOK = "spheres-of-power";
const LIVE_SYSTEMS: ReadonlySet<string> = new Set(Object.keys(SYSTEMS));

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
  magicItemMap?: ReadonlyMap<string, CountableSystemEntry>;
};

export type BookSystemStats = {
  countsBySystem: Map<string, number>;
  totalLiveCount: number;
  coreEntrySystems: Set<string>;
};

function getOrCreateBookStats(
  statsByBook: Map<string, BookSystemStats>,
  sourceBook: string,
): BookSystemStats {
  const existing = statsByBook.get(sourceBook);
  if (existing) return existing;
  const created: BookSystemStats = {
    countsBySystem: new Map<string, number>(),
    totalLiveCount: 0,
    coreEntrySystems: new Set<string>(),
  };
  statsByBook.set(sourceBook, created);
  return created;
}

function claimEntryKey(
  entry: CountableSystemEntry,
  entryType: string,
  system: string,
  seenKeys: Set<string>,
): boolean {
  if (entry.id === undefined) return true;
  const key = `${entryType}:${system}:${entry.id}`;
  if (seenKeys.has(key)) return false;
  seenKeys.add(key);
  return true;
}

function recordBookEntry(
  statsByBook: Map<string, BookSystemStats>,
  sourceBook: string,
  system: string,
  entryType: string,
): void {
  const stats = getOrCreateBookStats(statsByBook, sourceBook);
  stats.countsBySystem.set(system, (stats.countsBySystem.get(system) ?? 0) + 1);
  stats.totalLiveCount += 1;
  if (entryType === "sphere" || entryType === "class") {
    stats.coreEntrySystems.add(system);
  }
}

function addEntriesFromMap(
  map: ReadonlyMap<string, CountableSystemEntry>,
  fallbackType: string,
  liveSystems: ReadonlySet<string>,
  statsByBook: Map<string, BookSystemStats>,
  seenObjects: Set<CountableSystemEntry>,
  seenKeys: Set<string>,
): void {
  for (const entry of map.values()) {
    if (!entry.system || !liveSystems.has(entry.system) || !entry.sourceBook) {
      continue;
    }
    if (seenObjects.has(entry)) continue;
    seenObjects.add(entry);

    const entryType = entry.type ?? fallbackType;
    if (!claimEntryKey(entry, entryType, entry.system, seenKeys)) continue;

    recordBookEntry(statsByBook, entry.sourceBook, entry.system, entryType);
  }
}

/**
 * Counts resolved entries across all live systems per `sourceBook` without
 * double-counting identical entry objects or typed system identities, and
 * records which systems receive a core structural entry (`sphere` or `class`).
 */
export function summarizeSystemEntriesByBook(
  entryMaps: SystemEntryCountMaps,
  liveSystems: ReadonlySet<string> = LIVE_SYSTEMS,
): Map<string, BookSystemStats> {
  const statsByBook = new Map<string, BookSystemStats>();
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
    ...(entryMaps.magicItemMap
      ? [["magic-item", entryMaps.magicItemMap] as const]
      : []),
  ];

  for (const [fallbackType, map] of mapList) {
    addEntriesFromMap(
      map,
      fallbackType,
      liveSystems,
      statsByBook,
      seenObjects,
      seenKeys,
    );
  }

  return statsByBook;
}

function isEligibleCollageBook(book: BookMeta): boolean {
  return (
    Boolean(book.coverImage?.trim()) &&
    !book.staged &&
    !APRIL_FOOLS_DATE_RE.test(book.publishedDate) &&
    isVisiblePublisherBook(book)
  );
}

function getOtherSystemCoreBooks(
  system: string,
  coreBookSlug: string,
): Set<string> {
  const excluded = new Set<string>();
  for (const [sysId, cfg] of Object.entries(SYSTEMS)) {
    if (sysId !== system && cfg.coreBook !== coreBookSlug) {
      excluded.add(cfg.coreBook);
    }
  }
  if (system !== "power" && coreBookSlug !== LEGACY_POWER_CORE_BOOK) {
    excluded.add(LEGACY_POWER_CORE_BOOK);
  }
  return excluded;
}

function meetsContributionBar(stats: BookSystemStats, system: string): boolean {
  const systemCount = stats.countsBySystem.get(system) ?? 0;
  if (systemCount <= 0) return false;
  if (stats.coreEntrySystems.has(system)) return true;
  if (systemCount < 3) return false;

  const maxSystemCount = Math.max(...stats.countsBySystem.values(), 0);
  return (
    systemCount >= maxSystemCount || systemCount * 4 >= stats.totalLiveCount
  );
}

function qualifiesForSystemCollage(
  book: BookMeta,
  system: string,
  coreBookSlug: string,
  excludedCoreBooks: ReadonlySet<string>,
  stats: BookSystemStats | undefined,
): boolean {
  if (book.slug === coreBookSlug || excludedCoreBooks.has(book.slug)) {
    return false;
  }
  if (!isEligibleCollageBook(book) || !stats) return false;
  return meetsContributionBar(stats, system);
}

function compareQualifyingBooks(
  a: BookMeta,
  b: BookMeta,
  system: string,
  statsByBook: ReadonlyMap<string, BookSystemStats>,
): number {
  const countA = statsByBook.get(a.slug)?.countsBySystem.get(system) ?? 0;
  const countB = statsByBook.get(b.slug)?.countsBySystem.get(system) ?? 0;
  if (countB !== countA) return countB - countA;

  const ddsA = bookPublisher(a).trim() === DROP_DEAD_STUDIOS;
  const ddsB = bookPublisher(b).trim() === DROP_DEAD_STUDIOS;
  if (ddsA !== ddsB) return ddsA ? -1 : 1;

  return a.slug.localeCompare(b.slug);
}

type PlacementScore = {
  used: number;
  orthogonalMatches: number;
  diagonalMatches: number;
};

function countMatches(slug: string, neighbors: ReadonlyArray<string>): number {
  let matches = 0;
  for (const neighbor of neighbors) {
    if (neighbor === slug) matches += 1;
  }
  return matches;
}

function getNeighbors(
  grid: ReadonlyArray<BookMeta>,
  slot: number,
  cols: number,
): { orthogonal: string[]; diagonal: string[] } {
  const row = Math.floor(slot / cols);
  const col = slot % cols;
  const orthogonal: string[] = [];
  const diagonal: string[] = [];

  if (col > 0) orthogonal.push(grid[slot - 1].slug);
  if (row > 0) {
    orthogonal.push(grid[(row - 1) * cols + col].slug);
    if (col > 0) diagonal.push(grid[(row - 1) * cols + (col - 1)].slug);
    if (col + 1 < cols) diagonal.push(grid[(row - 1) * cols + (col + 1)].slug);
  }

  return { orthogonal, diagonal };
}

function isBetterScore(a: PlacementScore, b: PlacementScore): boolean {
  if (a.used !== b.used) return a.used < b.used;
  if (a.orthogonalMatches !== b.orthogonalMatches) {
    return a.orthogonalMatches < b.orthogonalMatches;
  }
  return a.diagonalMatches < b.diagonalMatches;
}

/**
 * Fills `totalSlots` collage positions across a `cols`-wide grid without
 * placing identical covers orthogonally or diagonally adjacent whenever
 * enough unique books exist, falling back to least-used for tiny sets.
 */
export function fillCollageGrid(
  uniqueBooks: readonly BookMeta[],
  totalSlots = 10,
  cols = 5,
): BookMeta[] {
  if (totalSlots <= 0 || uniqueBooks.length === 0) return [];
  if (uniqueBooks.length >= totalSlots) {
    return uniqueBooks.slice(0, totalSlots);
  }
  if (uniqueBooks.length === 1) {
    return Array.from({ length: totalSlots }, () => uniqueBooks[0]);
  }

  const safeCols = Math.max(1, cols);
  const grid: BookMeta[] = [];
  const usedCounts = new Map<string, number>(
    uniqueBooks.map((book) => [book.slug, 0]),
  );

  for (let slot = 0; slot < totalSlots; slot++) {
    const { orthogonal, diagonal } = getNeighbors(grid, slot, safeCols);
    const nonNeighbors = uniqueBooks.filter(
      (book) =>
        !orthogonal.includes(book.slug) && !diagonal.includes(book.slug),
    );
    const pool = nonNeighbors.length > 0 ? nonNeighbors : uniqueBooks;

    let bestBook = pool[0];
    let bestScore: PlacementScore = {
      used: usedCounts.get(bestBook.slug) ?? 0,
      orthogonalMatches: countMatches(bestBook.slug, orthogonal),
      diagonalMatches: countMatches(bestBook.slug, diagonal),
    };

    for (let i = 1; i < pool.length; i++) {
      const candidate = pool[i];
      const score: PlacementScore = {
        used: usedCounts.get(candidate.slug) ?? 0,
        orthogonalMatches: countMatches(candidate.slug, orthogonal),
        diagonalMatches: countMatches(candidate.slug, diagonal),
      };
      if (isBetterScore(score, bestScore)) {
        bestBook = candidate;
        bestScore = score;
      }
    }

    grid.push(bestBook);
    usedCounts.set(bestBook.slug, (usedCounts.get(bestBook.slug) ?? 0) + 1);
  }

  return grid;
}

/**
 * Selects `maxCovers` collage slots for a system banner from books that
 * meaningfully contribute to `system` (never another system's core book):
 *   1. `coreBookSlug` first (if eligible).
 *   2. Qualifying books sorted by `system` entry count desc, DDS first, slug asc.
 *   3. Anti-adjacency tiling across `maxCovers` slots if fewer unique books qualify.
 */
export function selectSystemCollageBooks(
  system: string,
  coreBookSlug: string,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  statsByBook: ReadonlyMap<string, BookSystemStats>,
  maxCovers = 10,
): BookMeta[] {
  if (maxCovers <= 0) return [];

  const selected: BookMeta[] = [];
  const coreBook = bookMetaMap.get(coreBookSlug);
  if (coreBook && isEligibleCollageBook(coreBook)) {
    selected.push(coreBook);
  }

  const excludedCoreBooks = getOtherSystemCoreBooks(system, coreBookSlug);
  const qualifying: BookMeta[] = [];
  for (const book of bookMetaMap.values()) {
    if (
      qualifiesForSystemCollage(
        book,
        system,
        coreBookSlug,
        excludedCoreBooks,
        statsByBook.get(book.slug),
      )
    ) {
      qualifying.push(book);
    }
  }

  qualifying.sort((a, b) => compareQualifyingBooks(a, b, system, statsByBook));

  const uniqueSelected = [...selected, ...qualifying].slice(0, maxCovers);
  return fillCollageGrid(uniqueSelected, maxCovers);
}
