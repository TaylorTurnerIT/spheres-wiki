import { describe, expect, it } from "vitest";
import {
  archetypeClassOptions,
  archetypeSystemOptions,
  buildArchetypeBrowseRows,
  buildArchetypeSearchText,
} from "../../sites/spheres/src/spheres/lib/archetypeBrowse";
import { contentEntryKey } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import type {
  ArchetypeEntry,
  BookMeta,
  ClassEntry,
  SphereEntry,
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

describe("archetypeBrowse", () => {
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
      },
    ],
    [
      "pf1e:fighter",
      {
        type: "class",
        id: "fighter",
        system: "pf1e",
        name: "Fighter",
        sourceBook: "core-book",
        tags: [],
      },
    ],
  ]);

  const archetypeMap = new Map<string, ArchetypeEntry>([
    [
      "might:martial-fighter",
      {
        type: "archetype",
        id: "martial-fighter",
        system: "might",
        name: "Martial Fighter",
        className: "fighter",
        sourceBook: "core-book",
        tags: [],
        spheres: ["athletics"],
      },
    ],
    [
      "power:arcane-incanter",
      {
        type: "archetype",
        id: "arcane-incanter",
        system: "power",
        name: "Arcane Incanter",
        className: "incanter-sop",
        canonicalClassName: "incanter",
        sourceBook: "core-book",
        tags: [],
      },
    ],
  ]);

  const sphereMap = new Map<string, SphereEntry>([
    [
      "might:athletics",
      {
        type: "sphere",
        id: "athletics",
        system: "might",
        name: "Athletics",
        icon: "athletics",
        sourceBook: "core-book",
        tags: [],
      },
    ],
  ]);

  const collEntriesMap = new Map<string, { body?: string }>([
    [
      contentEntryKey("archetype", "might", "martial-fighter"),
      { body: "A martial fighter gains combat talents." },
    ],
    [
      contentEntryKey("archetype", "power", "arcane-incanter"),
      { body: "Specializes in **arcane** magic." },
    ],
  ]);

  const maps = { archetypeMap, classMap, bookMetaMap: books, sphereMap };

  it("builds sorted rows distinguishing Spheres Class vs PF1e Base and deduplicating canonical classes", () => {
    const rows = buildArchetypeBrowseRows(maps, collEntriesMap);
    expect(rows.map((r) => r.name)).toEqual([
      "Arcane Incanter",
      "Martial Fighter",
    ]);

    expect(rows[0]).toMatchObject({
      system: "power",
      category: "incanter",
      categoryLabel: "Incanter",
      cells: {
        class: "Incanter",
        origin: "Spheres Class",
        sourceBook: "Core Book",
      },
      summary: "Specializes in arcane magic.",
    });

    expect(rows[1]).toMatchObject({
      system: "might",
      category: "fighter",
      categoryLabel: "Fighter",
      cells: {
        class: "Fighter",
        origin: "PF1e Base",
        sourceBook: "Core Book",
      },
      summary: "A martial fighter gains combat talents.",
      extraSearch: "Athletics Pathfinder 1e",
    });
  });

  it("builds alphabetical class options, system options, and body search text", () => {
    const rows = buildArchetypeBrowseRows(maps, collEntriesMap);
    expect(archetypeSystemOptions(rows).map((o) => o.value)).toEqual([
      "power",
      "might",
    ]);
    expect(archetypeClassOptions(rows)).toEqual([
      { value: "fighter", text: "Fighter" },
      { value: "incanter", text: "Incanter" },
    ]);

    const searchText = buildArchetypeSearchText(maps, collEntriesMap);
    expect(searchText["/might/classes/fighter/martial-fighter/"]).toBe(
      "a martial fighter gains combat talents.",
    );
  });
});
