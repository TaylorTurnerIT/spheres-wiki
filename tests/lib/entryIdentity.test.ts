import { describe, expect, it } from "vitest";
import {
  assignSystemUniqueIds,
  contentEntryKey,
  sourceBookInitials,
} from "../../src/lib/entryIdentity";

describe("sourceBookInitials", () => {
  it("returns clean lowercase initials", () => {
    expect(sourceBookInitials("The Spheres: Expanded!", "fallback")).toBe(
      "tse",
    );
  });

  it("falls back to the slug when a title has no usable characters", () => {
    expect(sourceBookInitials("!!!", "book-of-options")).toBe(
      "book-of-options",
    );
  });
});

describe("assignSystemUniqueIds", () => {
  it("keeps the oldest id and suffixes later same-system entries", () => {
    const assigned = assignSystemUniqueIds([
      {
        sourceBook: "new-book",
        sourceBookTitle: "New Book",
        publishedDate: "2024-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability", system: "power" },
      },
      {
        sourceBook: "old-book",
        sourceBookTitle: "Old Book",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability", system: "power" },
      },
    ]);

    expect(assigned).toHaveLength(2);
    expect(
      assigned.find((record) => record.sourceBook === "old-book")?.entry.id,
    ).toBe("ability");
    expect(
      assigned.find((record) => record.sourceBook === "new-book")?.entry.id,
    ).toBe("ability-nb");
  });

  it("allows the same id in different systems", () => {
    const assigned = assignSystemUniqueIds([
      {
        sourceBook: "power-book",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability", system: "power" },
      },
      {
        sourceBook: "might-book",
        publishedDate: "2021-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability", system: "might" },
      },
    ]);

    expect(assigned.map((record) => record.entry.id)).toEqual([
      "ability",
      "ability",
    ]);
    expect(
      new Set(
        assigned.map((record) =>
          contentEntryKey(
            record.entry.type,
            record.entry.system,
            record.entry.id,
          ),
        ),
      ).size,
    ).toBe(2);
  });

  it("does not steal an explicit suffix id", () => {
    const assigned = assignSystemUniqueIds([
      {
        sourceBook: "old-book",
        sourceBookTitle: "Old Book",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability", system: "power" },
      },
      {
        sourceBook: "named-book",
        sourceBookTitle: "New Book",
        publishedDate: "2021-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability-nb", system: "power" },
      },
      {
        sourceBook: "new-book",
        sourceBookTitle: "New Book",
        publishedDate: "2022-01-01",
        sourceIndex: 0,
        entry: { type: "talent", id: "ability", system: "power" },
      },
    ]);

    expect(
      assigned.find((record) => record.sourceBook === "new-book")?.entry.id,
    ).toBe("ability-nb-2");
  });

  it("never lets an older 2014 original-edition book steal canonical IDs from 2019 ultimate-spheres-of-power", () => {
    const assigned = assignSystemUniqueIds([
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: { type: "talent", id: "destructive-blast", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 2,
        edition: "original",
        entry: { type: "class", id: "incanter", system: "power" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 1,
        edition: "ultimate",
        entry: { type: "talent", id: "destructive-blast", system: "power" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 2,
        edition: "ultimate",
        entry: { type: "class", id: "incanter", system: "power" },
      },
    ]);

    const idOf = (book: string, type: string) =>
      assigned.find((r) => r.sourceBook === book && r.entry.type === type)
        ?.entry.id;

    expect(idOf("ultimate-spheres-of-power", "sphere")).toBe("alteration");
    expect(idOf("ultimate-spheres-of-power", "talent")).toBe(
      "destructive-blast",
    );
    expect(idOf("ultimate-spheres-of-power", "class")).toBe("incanter");

    expect(idOf("spheres-of-power", "sphere")).toBe("alteration-sop");
    expect(idOf("spheres-of-power", "talent")).toBe("destructive-blast-sop");
    expect(idOf("spheres-of-power", "class")).toBe("incanter-sop");
  });

  it("rewrites sphere and class relationships preferring matching sourceBook or edition", () => {
    type RelEntry = {
      type: string;
      id: string;
      system?: string;
      sphere?: string;
      className?: string;
      edition?: "ultimate" | "original";
    };

    const assigned = assignSystemUniqueIds<RelEntry>([
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: {
          type: "talent",
          id: "blank-form",
          system: "power",
          sphere: "alteration",
        },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 1,
        edition: "ultimate",
        entry: {
          type: "talent",
          id: "blank-form",
          system: "power",
          sphere: "alteration",
        },
      },
      {
        sourceBook: "legacy-handbook",
        sourceBookTitle: "Legacy Handbook",
        publishedDate: "2015-05-01",
        sourceIndex: 0,
        edition: "original",
        entry: {
          type: "talent",
          id: "old-shape",
          system: "power",
          sphere: "alteration",
        },
      },
      {
        sourceBook: "shared-handbook",
        sourceBookTitle: "Shared Handbook",
        publishedDate: "2018-01-01",
        sourceIndex: 0,
        entry: {
          type: "talent",
          id: "shared-shape",
          system: "power",
          sphere: "alteration",
        },
      },
    ]);

    const sphereOf = (book: string, originalId: string) =>
      assigned.find(
        (r) =>
          r.sourceBook === book &&
          r.entry.type === "talent" &&
          r.originalId === originalId,
      )?.entry.sphere;

    expect(sphereOf("ultimate-spheres-of-power", "blank-form")).toBe(
      "alteration",
    );
    expect(sphereOf("spheres-of-power", "blank-form")).toBe("alteration-sop");
    expect(sphereOf("legacy-handbook", "old-shape")).toBe("alteration-sop");
    expect(sphereOf("shared-handbook", "shared-shape")).toBe("alteration");
  });
});
