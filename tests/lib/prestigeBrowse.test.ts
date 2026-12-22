import {
  buildPrestigeBrowseRows,
  prestigeBabOptions,
  prestigeSystemOptions,
} from "@spheres-wiki/pf1e/lib/prestigeBrowse";
import { describe, expect, it } from "vitest";
import { contentEntryKey } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import type {
  BookMeta,
  ClassEntry,
} from "../../sites/spheres/src/spheres/types";

const books = new Map<string, BookMeta>([
  [
    "core-book",
    {
      slug: "core-book",
      title: "Core Book",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-01-01",
    },
  ],
]);

describe("prestigeBrowse", () => {
  const classMap = new Map<string, ClassEntry>([
    [
      "power:incanter",
      {
        type: "class",
        id: "incanter",
        system: "power",
        name: "Incanter",
        sourceBook: "core-book",
        tags: [],
        isPrestige: false,
      },
    ],
    [
      "might:aeronaut-captain",
      {
        type: "class",
        id: "aeronaut-captain",
        system: "might",
        name: "Aeronaut Captain",
        subtitle: "Airship crew leadership prestige class",
        hitDie: 10,
        babProgression: "full",
        casterTier: "none",
        sourceBook: "core-book",
        tags: ["prestige"],
        isPrestige: true,
      },
    ],
    [
      "guile:kingking",
      {
        type: "class",
        id: "kingking",
        system: "guile",
        name: "Kingking",
        subtitle: "Royal court prestige class",
        hitDie: 8,
        babProgression: "3/4",
        casterTier: "none",
        sourceBook: "core-book",
        tags: ["prestige"],
        isPrestige: true,
      },
    ],
    [
      "power:bokor",
      {
        type: "class",
        id: "bokor",
        system: "power",
        name: "Bokor",
        hitDie: 6,
        babProgression: "half",
        casterTier: "none",
        sourceBook: "core-book",
        tags: ["prestige"],
        isPrestige: true,
      },
    ],
  ]);

  const collEntriesMap = new Map<string, { body?: string }>([
    [
      contentEntryKey("class", "power", "bokor"),
      { body: "Blends vancian spellcasting and sphere magic." },
    ],
  ]);

  it("includes only live prestige classes with separate HD/BAB/Caster cells, omitting none", () => {
    const rows = buildPrestigeBrowseRows(
      { classMap, bookMetaMap: books },
      collEntriesMap,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "Aeronaut Captain",
      "Bokor",
      "Kingking",
    ]);
    expect(rows[0]).toMatchObject({
      system: "might",
      category: "full",
      categoryLabel: "Full BAB",
      cells: {
        hitDie: "d10",
        bab: "Full BAB",
        caster: "",
        sourceBook: "Core Book",
      },
      summary: "Airship crew leadership prestige class",
    });
    expect(rows[1]).toMatchObject({
      system: "power",
      category: "half",
      categoryLabel: "1/2 BAB",
      cells: {
        hitDie: "d6",
        bab: "1/2 BAB",
        caster: "",
        sourceBook: "Core Book",
      },
      summary: "Blends vancian spellcasting and sphere magic.",
    });
    expect(rows[2]).toMatchObject({
      system: "guile",
      category: "3/4",
      categoryLabel: "3/4 BAB",
      cells: {
        hitDie: "d8",
        bab: "3/4 BAB",
        caster: "",
        sourceBook: "Core Book",
      },
    });
  });

  it("includes an explicit High/Mid/Low Caster cell only when casterTier is not none", () => {
    const customMap = new Map<string, ClassEntry>([
      [
        "power:high-prestige",
        {
          type: "class",
          id: "high-prestige",
          system: "power",
          name: "High Prestige",
          hitDie: 6,
          babProgression: "half",
          casterTier: "high",
          sourceBook: "core-book",
          tags: ["prestige"],
          isPrestige: true,
        },
      ],
    ]);
    const rows = buildPrestigeBrowseRows(
      { classMap: customMap, bookMetaMap: books },
      new Map(),
    );
    expect(rows[0]?.cells).toEqual({
      hitDie: "d6",
      bab: "1/2 BAB",
      caster: "High Caster",
      sourceBook: "Core Book",
    });
  });

  it("orders BAB options from Full to 1/2 and collects system options", () => {
    const rows = buildPrestigeBrowseRows(
      { classMap, bookMetaMap: books },
      collEntriesMap,
    );
    expect(prestigeBabOptions(rows)).toEqual([
      { value: "full", text: "Full BAB" },
      { value: "3/4", text: "3/4 BAB" },
      { value: "half", text: "1/2 BAB" },
    ]);
    expect(prestigeSystemOptions(rows).map((o) => o.value)).toEqual([
      "power",
      "might",
      "guile",
    ]);
  });
});
