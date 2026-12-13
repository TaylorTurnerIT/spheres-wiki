import { describe, expect, it } from "vitest";
import {
  countSystemEntriesByBook,
  type SystemEntryCountMaps,
  selectSystemCollageBooks,
} from "../../src/lib/systemBookCovers";
import type { BookMeta } from "../../src/lib/types";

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
  };
}

describe("countSystemEntriesByBook", () => {
  it("counts matching-system entries across all six maps and ignores other systems", () => {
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
    // Same id across different entry types is not a duplicate.
    (maps.articleMap as Map<string, any>).set("power:alteration", {
      id: "alteration",
      type: "article",
      system: "power",
      sourceBook: "book-a",
    });
    // Different system should be ignored.
    (maps.talentMap as Map<string, any>).set("might:bash", {
      id: "bash",
      type: "talent",
      system: "might",
      sourceBook: "book-a",
    });

    const counts = countSystemEntriesByBook("power", maps);
    expect(counts.get("book-a")).toBe(3);
    expect(counts.get("book-b")).toBe(2);
    expect(counts.get("book-c")).toBe(2);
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

    const counts = countSystemEntriesByBook("power", maps);
    expect(counts.get("book-a")).toBe(2);
  });
});

describe("selectSystemCollageBooks", () => {
  it("puts coreBook first, then DDS books, then other visible publishers by count desc and slug asc", () => {
    const books = new Map<string, BookMeta>([
      [
        "core-book",
        makeBook({ slug: "core-book", publisher: "Drop Dead Studios" }),
      ],
      [
        "dds-low",
        makeBook({ slug: "dds-low", publisher: "Drop Dead Studios" }),
      ],
      [
        "dds-tie-b",
        makeBook({ slug: "dds-tie-b", publisher: "Drop Dead Studios" }),
      ],
      [
        "dds-tie-a",
        makeBook({ slug: "dds-tie-a", publisher: "Drop Dead Studios" }),
      ],
      [
        "dds-high",
        makeBook({ slug: "dds-high", publisher: "Drop Dead Studios" }),
      ],
      ["tp-high", makeBook({ slug: "tp-high", publisher: "Studio M—" })],
      [
        "tp-tie-b",
        makeBook({ slug: "tp-tie-b", publisher: "Lost Spheres Publishing" }),
      ],
      [
        "tp-tie-a",
        makeBook({ slug: "tp-tie-a", publisher: "Legendary Games" }),
      ],
    ]);

    const counts = new Map<string, number>([
      ["core-book", 1],
      ["dds-low", 5],
      ["dds-tie-b", 12],
      ["dds-tie-a", 12],
      ["dds-high", 30],
      ["tp-high", 99],
      ["tp-tie-b", 10],
      ["tp-tie-a", 10],
    ]);

    const result = selectSystemCollageBooks(
      "power",
      "core-book",
      books,
      counts,
    );
    expect(result.map((b) => b.slug)).toEqual([
      "core-book",
      "dds-high",
      "dds-tie-a",
      "dds-tie-b",
      "dds-low",
      "tp-high",
      "tp-tie-a",
      "tp-tie-b",
    ]);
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

    const counts = new Map<string, number>([
      ["staged-book", 50],
      ["april-fools", 50],
      ["no-cover", 50],
      ["blank-cover", 50],
      ["zero-count", 0],
      ["paizo-book", 50],
      ["internal-book", 50],
      ["unknown-pub", 50],
      ["valid-dds", 3],
    ]);

    const result = selectSystemCollageBooks(
      "might",
      "core-book",
      books,
      counts,
    );
    expect(result.map((b) => b.slug)).toEqual(["core-book", "valid-dds"]);
  });

  it("caps returned covers at maxCovers (default 10)", () => {
    const books = new Map<string, BookMeta>();
    const counts = new Map<string, number>();
    books.set("core", makeBook({ slug: "core" }));
    counts.set("core", 1);

    for (let i = 1; i <= 14; i++) {
      const slug = `dds-${String(i).padStart(2, "0")}`;
      books.set(slug, makeBook({ slug }));
      counts.set(slug, 20 - i);
    }

    const defaultCap = selectSystemCollageBooks("guile", "core", books, counts);
    expect(defaultCap).toHaveLength(10);
    expect(defaultCap[0].slug).toBe("core");
    expect(defaultCap[9].slug).toBe("dds-09");

    const customCap = selectSystemCollageBooks(
      "guile",
      "core",
      books,
      counts,
      4,
    );
    expect(customCap.map((b) => b.slug)).toEqual([
      "core",
      "dds-01",
      "dds-02",
      "dds-03",
    ]);

    expect(selectSystemCollageBooks("guile", "core", books, counts, 0)).toEqual(
      [],
    );
  });

  it("skips an ineligible core book and falls back to remaining eligible books", () => {
    const books = new Map<string, BookMeta>([
      ["core", makeBook({ slug: "core", coverImage: "" })],
      ["dds-1", makeBook({ slug: "dds-1" })],
    ]);
    const counts = new Map<string, number>([
      ["core", 20],
      ["dds-1", 4],
    ]);

    const result = selectSystemCollageBooks("champions", "core", books, counts);
    expect(result.map((b) => b.slug)).toEqual(["dds-1"]);
  });
});
