import { describe, expect, it } from "vitest";
import {
  type BookSystemStats,
  fillCollageGrid,
  type SystemEntryCountMaps,
  selectSystemCollageBooks,
  summarizeSystemEntriesByBook,
} from "../../sites/spheres/src/spheres/lib/systemBookCovers";
import type { BookMeta } from "../../sites/spheres/src/spheres/types";

function makeBook(overrides: Partial<BookMeta> & { slug: string }): BookMeta {
  return {
    title: overrides.slug,
    publisher: "Drop Dead Studios",
    publishedDate: "2020-06-15",
    coverImage: `${overrides.slug}.webp`,
    ...overrides,
  };
}

function emptyMaps(): SystemEntryCountMaps {
  return {
    sphereMap: new Map(),
    classMap: new Map(),
    archetypeMap: new Map(),
    talentMap: new Map(),
    featMap: new Map(),
    articleMap: new Map(),
    magicItemMap: new Map(),
  };
}

function makeStats(
  counts: Record<string, number>,
  coreEntrySystems: string[] = [],
): BookSystemStats {
  const countsBySystem = new Map<string, number>();
  let totalLiveCount = 0;
  for (const [system, count] of Object.entries(counts)) {
    countsBySystem.set(system, count);
    totalLiveCount += count;
  }
  return {
    countsBySystem,
    totalLiveCount,
    coreEntrySystems: new Set(coreEntrySystems),
  };
}

function neighborIndicesFor(
  index: number,
  cols: number,
  includeDiagonals: boolean,
): number[] {
  const r = Math.floor(index / cols);
  const c = index % cols;
  const indices: number[] = [];
  if (c > 0) indices.push(index - 1);
  if (r > 0) {
    const above = (r - 1) * cols + c;
    indices.push(above);
    if (includeDiagonals && c > 0) indices.push(above - 1);
    if (includeDiagonals && c + 1 < cols) indices.push(above + 1);
  }
  return indices;
}

function assertNoAdjacentDuplicates(
  grid: ReadonlyArray<BookMeta>,
  cols = 5,
  includeDiagonals = true,
): void {
  for (let i = 0; i < grid.length; i++) {
    for (const neighborIdx of neighborIndicesFor(i, cols, includeDiagonals)) {
      expect(grid[neighborIdx].slug).not.toBe(grid[i].slug);
    }
  }
}

describe("summarizeSystemEntriesByBook", () => {
  it("counts live-system entries across all seven maps including magicItemMap and ignores non-live systems", () => {
    const maps = emptyMaps();
    (maps.sphereMap as Map<string, any>).set("power:alteration", {
      id: "alteration",
      type: "sphere",
      system: "power",
      sourceBook: "book-a",
    });
    (maps.classMap as Map<string, any>).set("power:mageknight", {
      id: "mageknight",
      type: "class",
      system: "power",
      sourceBook: "book-a",
    });
    (maps.archetypeMap as Map<string, any>).set("power:arc-1", {
      id: "arc-1",
      type: "archetype",
      system: "power",
      sourceBook: "book-b",
    });
    (maps.talentMap as Map<string, any>).set("power:tal-1", {
      id: "tal-1",
      type: "talent",
      system: "power",
      sourceBook: "book-b",
    });
    (maps.featMap as Map<string, any>).set("power:feat-1", {
      id: "feat-1",
      type: "feat",
      system: "power",
      sourceBook: "book-c",
    });
    (maps.articleMap as Map<string, any>).set("power:art-1", {
      id: "art-1",
      type: "article",
      system: "power",
      sourceBook: "book-c",
    });
    (maps.magicItemMap as Map<string, any>).set("might:item-1", {
      id: "item-1",
      type: "magic-item",
      system: "might",
      sourceBook: "book-a",
    });
    // Same id across different entry types is not a duplicate.
    (maps.articleMap as Map<string, any>).set("power:alteration", {
      id: "alteration",
      type: "article",
      system: "power",
      sourceBook: "book-a",
    });
    // Non-live systems (pf1e, staged, undefined) should be ignored.
    (maps.classMap as Map<string, any>).set("pf1e:fighter", {
      id: "fighter",
      type: "class",
      system: "pf1e",
      sourceBook: "book-a",
    });
    (maps.talentMap as Map<string, any>).set("mythic:tal-1", {
      id: "tal-1",
      type: "talent",
      system: "mythic",
      sourceBook: "book-a",
    });
    (maps.articleMap as Map<string, any>).set("systemless", {
      id: "systemless",
      type: "article",
      sourceBook: "book-a",
    });

    const stats = summarizeSystemEntriesByBook(maps);
    expect(stats.get("book-a")?.countsBySystem.get("power")).toBe(3);
    expect(stats.get("book-a")?.countsBySystem.get("might")).toBe(1);
    expect(stats.get("book-a")?.totalLiveCount).toBe(4);
    expect(stats.get("book-a")?.coreEntrySystems.has("power")).toBe(true);
    expect(stats.get("book-a")?.coreEntrySystems.has("might")).toBe(false);
    expect(stats.get("book-b")?.countsBySystem.get("power")).toBe(2);
    expect(stats.get("book-c")?.countsBySystem.get("power")).toBe(2);
  });

  it("avoids double-counting identical entry objects or typed system identities", () => {
    const maps = emptyMaps();
    const sharedObj = {
      id: "warp",
      type: "sphere",
      system: "power",
      sourceBook: "book-a",
    };
    (maps.sphereMap as Map<string, any>).set("power:warp", sharedObj);
    (maps.sphereMap as Map<string, any>).set("power:warp-alias", sharedObj);
    (maps.talentMap as Map<string, any>).set("power:blink-1", {
      id: "blink",
      type: "talent",
      system: "power",
      sourceBook: "book-a",
    });
    (maps.talentMap as Map<string, any>).set("power:blink-2", {
      id: "blink",
      type: "talent",
      system: "power",
      sourceBook: "book-a",
    });

    const stats = summarizeSystemEntriesByBook(maps);
    expect(stats.get("book-a")?.countsBySystem.get("power")).toBe(2);
    expect(stats.get("book-a")?.totalLiveCount).toBe(2);
  });
});

describe("selectSystemCollageBooks", () => {
  it("ranks coreBook first, then qualifying books by system count desc, DDS first, slug asc", () => {
    const books = new Map<string, BookMeta>([
      ["core-book", makeBook({ slug: "core-book" })],
      ["dds-low", makeBook({ slug: "dds-low" })],
      ["dds-tie-b", makeBook({ slug: "dds-tie-b" })],
      ["dds-tie-a", makeBook({ slug: "dds-tie-a" })],
      ["dds-high", makeBook({ slug: "dds-high" })],
      ["tp-high", makeBook({ slug: "tp-high", publisher: "Studio M—" })],
      [
        "tp-tie-b",
        makeBook({ slug: "tp-tie-b", publisher: "Lost Spheres Publishing" }),
      ],
      [
        "tp-tie-a",
        makeBook({ slug: "tp-tie-a", publisher: "Legendary Games" }),
      ],
      ["dds-tie-pub", makeBook({ slug: "dds-tie-pub" })],
      [
        "tp-tie-pub",
        makeBook({ slug: "tp-tie-pub", publisher: "Diamond Spheres" }),
      ],
      ["extra-1", makeBook({ slug: "extra-1" })],
    ]);

    const stats = new Map<string, BookSystemStats>([
      ["core-book", makeStats({ guile: 1 })],
      ["dds-low", makeStats({ guile: 5 })],
      ["dds-tie-b", makeStats({ guile: 12 })],
      ["dds-tie-a", makeStats({ guile: 12 })],
      ["dds-high", makeStats({ guile: 30 })],
      ["tp-high", makeStats({ guile: 99 })],
      ["tp-tie-b", makeStats({ guile: 10 })],
      ["tp-tie-a", makeStats({ guile: 10 })],
      ["dds-tie-pub", makeStats({ guile: 15 })],
      ["tp-tie-pub", makeStats({ guile: 15 })],
      ["extra-1", makeStats({ guile: 4 })],
    ]);

    const result = selectSystemCollageBooks("guile", "core-book", books, stats);
    expect(result.map((b) => b.slug)).toEqual([
      "core-book",
      "tp-high",
      "dds-high",
      "dds-tie-pub",
      "tp-tie-pub",
      "dds-tie-a",
      "dds-tie-b",
      "tp-tie-a",
      "tp-tie-b",
      "dds-low",
    ]);
  });

  it("excludes other systems' core books unconditionally, even with spheres, classes, or many entries", () => {
    const books = new Map<string, BookMeta>([
      [
        "champions-of-the-spheres",
        makeBook({ slug: "champions-of-the-spheres" }),
      ],
      [
        "ultimate-spheres-of-power",
        makeBook({ slug: "ultimate-spheres-of-power" }),
      ],
      ["spheres-of-power", makeBook({ slug: "spheres-of-power" })],
      ["spheres-of-might", makeBook({ slug: "spheres-of-might" })],
      ["spheres-of-guile", makeBook({ slug: "spheres-of-guile" })],
      ["lost-champions-reaper", makeBook({ slug: "lost-champions-reaper" })],
    ]);

    const stats = new Map<string, BookSystemStats>([
      [
        "champions-of-the-spheres",
        makeStats({ champions: 100 }, ["champions"]),
      ],
      [
        "ultimate-spheres-of-power",
        makeStats({ power: 4190, champions: 50 }, ["power", "champions"]),
      ],
      [
        "spheres-of-power",
        makeStats({ power: 500, champions: 20 }, ["champions"]),
      ],
      [
        "spheres-of-might",
        makeStats({ might: 900, champions: 25 }, ["champions"]),
      ],
      [
        "spheres-of-guile",
        makeStats({ guile: 500, champions: 15 }, ["champions"]),
      ],
      ["lost-champions-reaper", makeStats({ champions: 30 }, ["champions"])],
    ]);

    const champSlugs = new Set(
      selectSystemCollageBooks(
        "champions",
        "champions-of-the-spheres",
        books,
        stats,
      ).map((b) => b.slug),
    );
    expect(champSlugs).toEqual(
      new Set(["champions-of-the-spheres", "lost-champions-reaper"]),
    );

    const mightSlugs = new Set(
      selectSystemCollageBooks("might", "spheres-of-might", books, stats).map(
        (b) => b.slug,
      ),
    );
    expect(mightSlugs).toEqual(new Set(["spheres-of-might"]));
  });

  it("applies the contribution bar: requires sphere/class OR (>=3 entries AND top system or >=25% share)", () => {
    const books = new Map<string, BookMeta>([
      ["core-book", makeBook({ slug: "core-book" })],
      ["adds-class", makeBook({ slug: "adds-class" })],
      ["adds-sphere", makeBook({ slug: "adds-sphere" })],
      ["two-entries-only", makeBook({ slug: "two-entries-only" })],
      ["tiny-share-crossover", makeBook({ slug: "tiny-share-crossover" })],
      ["quarter-share", makeBook({ slug: "quarter-share" })],
      ["top-system-tie", makeBook({ slug: "top-system-tie" })],
    ]);

    const stats = new Map<string, BookSystemStats>([
      ["core-book", makeStats({ guile: 100 })],
      // Qualifies via core structural entry even with < 3 entries and < 25% share.
      ["adds-class", makeStats({ guile: 1, power: 40 }, ["guile"])],
      ["adds-sphere", makeStats({ guile: 2, might: 50 }, ["guile"])],
      // Excluded: < 3 entries and no sphere/class (e.g. ultimate-engineering on guile).
      ["two-entries-only", makeStats({ guile: 2, might: 79 })],
      // Excluded: >= 3 entries, but only 3/20 = 15% and not top system.
      ["tiny-share-crossover", makeStats({ guile: 3, power: 17 })],
      // Qualifies: >= 3 entries and exact 25% share (3/12).
      ["quarter-share", makeStats({ guile: 3, power: 9 })],
      // Qualifies: >= 3 entries and tied for top system.
      ["top-system-tie", makeStats({ guile: 4, power: 4, might: 3 })],
    ]);

    const uniqueSlugs = new Set(
      selectSystemCollageBooks("guile", "core-book", books, stats).map(
        (b) => b.slug,
      ),
    );
    expect(uniqueSlugs).toEqual(
      new Set([
        "core-book",
        "adds-class",
        "adds-sphere",
        "quarter-share",
        "top-system-tie",
      ]),
    );
  });

  it("excludes staged, April Fools, missing-cover, zero-count, Paizo, and internal books", () => {
    const books = new Map<string, BookMeta>([
      ["core-book", makeBook({ slug: "core-book" })],
      ["staged-book", makeBook({ slug: "staged-book", staged: true })],
      [
        "april-fools",
        makeBook({ slug: "april-fools", publishedDate: "2022-04-01" }),
      ],
      ["no-cover", makeBook({ slug: "no-cover", coverImage: undefined })],
      ["blank-cover", makeBook({ slug: "blank-cover", coverImage: "   " })],
      ["zero-count", makeBook({ slug: "zero-count" })],
      ["paizo-book", makeBook({ slug: "paizo-book", publisher: "Paizo" })],
      [
        "internal-book",
        makeBook({ slug: "internal-book", publisher: "__system__" }),
      ],
      ["unknown-pub", makeBook({ slug: "unknown-pub", publisher: "" })],
      ["valid-dds", makeBook({ slug: "valid-dds" })],
    ]);

    const stats = new Map<string, BookSystemStats>([
      ["staged-book", makeStats({ might: 50 })],
      ["april-fools", makeStats({ might: 50 })],
      ["no-cover", makeStats({ might: 50 })],
      ["blank-cover", makeStats({ might: 50 })],
      ["zero-count", makeStats({ might: 0 })],
      ["paizo-book", makeStats({ might: 50 })],
      ["internal-book", makeStats({ might: 50 })],
      ["unknown-pub", makeStats({ might: 50 })],
      ["valid-dds", makeStats({ might: 3 })],
    ]);

    const result = selectSystemCollageBooks("might", "core-book", books, stats);
    expect(result).toHaveLength(10);
    expect(new Set(result.map((b) => b.slug))).toEqual(
      new Set(["core-book", "valid-dds"]),
    );
    assertNoAdjacentDuplicates(result, 5, false);
  });

  it("caps returned covers at maxCovers (default 10) and handles 0", () => {
    const books = new Map<string, BookMeta>();
    const stats = new Map<string, BookSystemStats>();
    books.set("core", makeBook({ slug: "core" }));
    stats.set("core", makeStats({ guile: 1 }));

    for (let i = 1; i <= 14; i++) {
      const slug = `dds-${String(i).padStart(2, "0")}`;
      books.set(slug, makeBook({ slug }));
      stats.set(slug, makeStats({ guile: 20 - i }));
    }

    const defaultCap = selectSystemCollageBooks("guile", "core", books, stats);
    expect(defaultCap).toHaveLength(10);
    expect(defaultCap[0].slug).toBe("core");
    expect(defaultCap[9].slug).toBe("dds-09");

    const customCap = selectSystemCollageBooks(
      "guile",
      "core",
      books,
      stats,
      4,
    );
    expect(customCap.map((b) => b.slug)).toEqual([
      "core",
      "dds-01",
      "dds-02",
      "dds-03",
    ]);

    expect(selectSystemCollageBooks("guile", "core", books, stats, 0)).toEqual(
      [],
    );
  });

  it("skips an ineligible core book and falls back to remaining eligible books", () => {
    const books = new Map<string, BookMeta>([
      ["core", makeBook({ slug: "core", coverImage: "" })],
      ["dds-1", makeBook({ slug: "dds-1" })],
    ]);
    const stats = new Map<string, BookSystemStats>([
      ["core", makeStats({ champions: 20 })],
      ["dds-1", makeStats({ champions: 4 })],
    ]);

    const result = selectSystemCollageBooks("champions", "core", books, stats);
    expect(result).toHaveLength(10);
    expect(result.every((b) => b.slug === "dds-1")).toBe(true);
  });
});

describe("fillCollageGrid", () => {
  function makeList(count: number): BookMeta[] {
    return Array.from({ length: count }, (_, i) =>
      makeBook({ slug: `book-${i + 1}` }),
    );
  }

  it("repeats a single qualifying book across all 10 slots", () => {
    const grid = fillCollageGrid(makeList(1), 10, 5);
    expect(grid).toHaveLength(10);
    expect(grid.every((b) => b.slug === "book-1")).toBe(true);
  });

  it("avoids horizontal and vertical adjacency for 3 unique books and balances counts", () => {
    const grid = fillCollageGrid(makeList(3), 10, 5);
    expect(grid).toHaveLength(10);
    assertNoAdjacentDuplicates(grid, 5, false);
    const counts = new Map<string, number>();
    for (const book of grid) {
      counts.set(book.slug, (counts.get(book.slug) ?? 0) + 1);
    }
    expect(counts.size).toBe(3);
    expect(
      Math.max(...counts.values()) - Math.min(...counts.values()),
    ).toBeLessThanOrEqual(1);
  });

  it.each([4, 6, 9])(
    "has zero horizontal, vertical, or diagonal adjacent duplicates for %i unique books",
    (uniqueCount) => {
      const unique = makeList(uniqueCount);
      const grid = fillCollageGrid(unique, 10, 5);
      expect(grid).toHaveLength(10);
      expect(new Set(grid.map((b) => b.slug)).size).toBe(uniqueCount);
      assertNoAdjacentDuplicates(grid, 5, true);
    },
  );

  it("returns the first 10 unique books in order when 10 or more qualify", () => {
    const unique10 = makeList(10);
    expect(fillCollageGrid(unique10, 10, 5).map((b) => b.slug)).toEqual(
      unique10.map((b) => b.slug),
    );

    const unique12 = makeList(12);
    expect(fillCollageGrid(unique12, 10, 5).map((b) => b.slug)).toEqual(
      unique12.slice(0, 10).map((b) => b.slug),
    );
  });
});
