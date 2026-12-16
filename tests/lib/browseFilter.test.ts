import { describe, expect, it } from "vitest";
import {
  type BrowseRowData,
  type BrowseState,
  compareLetters,
  compareNames,
  compareRowsByPrice,
  EMPTY_STATE,
  hasActiveBrowseFilters,
  letterOf,
  parseBrowseParams,
  parsePagesHash,
  pickScrubLetter,
  rowMatches,
  rowPassesFilters,
  rowPassesQuery,
  serializeBrowseParams,
} from "../../src/core/lib/browseFilter";

const row: BrowseRowData = {
  name: "counterspell ability",
  search: "counterspell power destruction",
  system: "power",
  category: "counterspell",
  tags: ["counterspell", "feat"],
  href: "/power/feats/counterspell/x/",
};

function state(overrides: Partial<BrowseState> = {}): BrowseState {
  return { ...EMPTY_STATE, ...overrides };
}

describe("parse/serialize browse params", () => {
  it("round-trips full state", () => {
    const s = state({
      q: "ability",
      system: "power",
      category: "counterspell",
      tags: ["a", "b"],
      desc: true,
    });
    const qs = serializeBrowseParams(s);
    expect(parseBrowseParams(`?${qs}`)).toEqual(s);
  });
  it("omits empty fields", () => {
    expect(serializeBrowseParams(EMPTY_STATE)).toBe("");
  });
  it("only encodes desc when enabled", () => {
    expect(serializeBrowseParams(state({ desc: false }))).toBe("");
    expect(serializeBrowseParams(state({ desc: true }))).toContain("desc=1");
  });
});

describe("rowPassesFilters", () => {
  it("passes with no filters", () => {
    expect(rowPassesFilters(row, EMPTY_STATE)).toBe(true);
  });
  it("filters by system, category, and tags (AND)", () => {
    expect(rowPassesFilters(row, state({ system: "might" }))).toBe(false);
    expect(rowPassesFilters(row, state({ category: "counterspell" }))).toBe(
      true,
    );
    expect(
      rowPassesFilters(row, state({ tags: ["counterspell", "feat"] })),
    ).toBe(true);
    expect(rowPassesFilters(row, state({ tags: ["missing"] }))).toBe(false);
  });

  it("matches multi-system rows when system is space-separated", () => {
    const multiRow: BrowseRowData = {
      ...row,
      system: "power might guile",
    };
    expect(rowPassesFilters(multiRow, state({ system: "power" }))).toBe(true);
    expect(rowPassesFilters(multiRow, state({ system: "might" }))).toBe(true);
    expect(rowPassesFilters(multiRow, state({ system: "champions" }))).toBe(
      false,
    );
    expect(
      rowPassesFilters({ ...row, system: "" }, state({ system: "power" })),
    ).toBe(false);
  });
});

describe("parsePagesHash", () => {
  it("maps legacy system, prestige-classes, and topic hashes to browse state", () => {
    expect(parsePagesHash("#power")).toEqual({ system: "power" });
    expect(parsePagesHash("#might")).toEqual({ system: "might" });
    expect(parsePagesHash("#guile")).toEqual({ system: "guile" });
    expect(parsePagesHash("#champions")).toEqual({ system: "champions" });
    expect(parsePagesHash("#prestige-classes")).toEqual({
      category: "prestige-classes",
    });
    expect(parsePagesHash("#pages-power-rules")).toEqual({
      system: "power",
      category: "rules",
    });
    expect(parsePagesHash("#pages-might-getting-started")).toEqual({
      system: "might",
      category: "getting-started",
    });
    expect(parsePagesHash("#unknown")).toEqual({});
    expect(parsePagesHash("")).toEqual({});
  });
});

describe("rowPassesQuery", () => {
  it("matches name substring case-insensitively", () => {
    expect(rowPassesQuery(row, state({ q: "Ability" }), null)).toBe(true);
  });
  it("matches secondary metadata", () => {
    expect(rowPassesQuery(row, state({ q: "destruction" }), null)).toBe(true);
  });
  it("only matches body text when desc mode is on", () => {
    const desc = { "/power/feats/counterspell/x/": "hidden body keyword" };
    expect(rowPassesQuery(row, state({ q: "keyword" }), desc)).toBe(false);
    expect(rowPassesQuery(row, state({ q: "keyword", desc: true }), desc)).toBe(
      true,
    );
  });
});

describe("rowMatches", () => {
  it("requires both filters and query to pass", () => {
    expect(
      rowMatches(row, state({ q: "ability", system: "power" }), null),
    ).toBe(true);
    expect(
      rowMatches(row, state({ q: "ability", system: "might" }), null),
    ).toBe(false);
  });
});

describe("compareLetters", () => {
  it("sorts alphabetically with # last", () => {
    expect(["#", "B", "A"].sort(compareLetters)).toEqual(["A", "B", "#"]);
  });
});

describe("compareNames", () => {
  it("sorts names ascending and descending", () => {
    const names = ["Zeta Feat", "Alpha Feat", "Beta Feat"];
    expect([...names].sort((a, b) => compareNames(a, b, "asc"))).toEqual([
      "Alpha Feat",
      "Beta Feat",
      "Zeta Feat",
    ]);
    expect([...names].sort((a, b) => compareNames(a, b, "desc"))).toEqual([
      "Zeta Feat",
      "Beta Feat",
      "Alpha Feat",
    ]);
  });
});

describe("letter groups and active filters", () => {
  it("files names under their first letter and everything else under #", () => {
    expect(letterOf("  alpha Strike")).toBe("A");
    expect(letterOf("Zephyr")).toBe("Z");
    expect(letterOf("3rd Eye")).toBe("#");
    expect(letterOf("")).toBe("#");
  });

  it("reports active filters, ignoring the description toggle alone", () => {
    expect(hasActiveBrowseFilters(state())).toBe(false);
    expect(hasActiveBrowseFilters(state({ desc: true }))).toBe(false);
    for (const active of [
      { q: "fire" },
      { system: "power" },
      { category: "general" },
      { tags: ["feat"] },
    ]) {
      expect(hasActiveBrowseFilters(state(active))).toBe(true);
    }
  });
});

describe("pickScrubLetter", () => {
  const items = [
    { letter: "A", top: 100, bottom: 120 },
    { letter: "B", top: 120, bottom: 140 },
    { letter: "C", top: 140, bottom: 160, disabled: true },
    { letter: "D", top: 160, bottom: 180 },
  ];

  it("returns the letter under the pointer", () => {
    expect(pickScrubLetter(101, items)).toBe("A");
    expect(pickScrubLetter(130, items)).toBe("B");
    expect(pickScrubLetter(179, items)).toBe("D");
  });

  it("clamps positions past either end of the rail", () => {
    expect(pickScrubLetter(-50, items)).toBe("A");
    expect(pickScrubLetter(900, items)).toBe("D");
  });

  it("resolves a disabled letter to the nearest enabled one", () => {
    expect(pickScrubLetter(143, items)).toBe("B");
    expect(pickScrubLetter(157, items)).toBe("D");
  });

  it("returns null when no letter is enabled", () => {
    expect(pickScrubLetter(130, [])).toBeNull();
    expect(
      pickScrubLetter(150, [
        { letter: "C", top: 140, bottom: 160, disabled: true },
      ]),
    ).toBeNull();
  });
});

describe("compareRowsByPrice", () => {
  const rows = [
    { name: "artifact", price: null },
    { name: "costly", price: 9000 },
    { name: "cheap b", price: 100 },
    { name: "cheap a", price: 100 },
    { name: "free", price: 0 },
    { name: "bonus", price: null },
  ];
  const order = (direction: "asc" | "desc") =>
    [...rows]
      .sort((a, b) =>
        compareRowsByPrice(a.price, b.price, a.name, b.name, direction),
      )
      .map((row) => row.name);

  it("sorts low to high, ties by name, unpriced last", () => {
    expect(order("asc")).toEqual([
      "free",
      "cheap a",
      "cheap b",
      "costly",
      "artifact",
      "bonus",
    ]);
  });

  it("sorts high to low and still keeps unpriced last", () => {
    expect(order("desc")).toEqual([
      "costly",
      "cheap a",
      "cheap b",
      "free",
      "artifact",
      "bonus",
    ]);
  });
});
