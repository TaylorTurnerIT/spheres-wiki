import { describe, expect, it } from "vitest";
import { contentEntryKey } from "../../src/lib/entryIdentity";
import {
  buildPrestigeBrowseRows,
  prestigeCasterTierOptions,
  prestigeSystemOptions,
} from "../../src/lib/prestigeBrowse";
import type { BookMeta, ClassEntry } from "../../src/lib/types";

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
      "power:spheres-archwizard",
      {
        type: "class",
        id: "spheres-archwizard",
        system: "power",
        name: "Spheres Archwizard",
        hitDie: 6,
        babProgression: "half",
        casterTier: "high",
        sourceBook: "core-book",
        tags: ["prestige"],
        isPrestige: true,
      },
    ],
  ]);

  const collEntriesMap = new Map<string, { body?: string }>([
    [
      contentEntryKey("class", "power", "spheres-archwizard"),
      { body: "Masters the highest mysteries of sphere magic." },
    ],
  ]);

  it("includes only live prestige classes with profile badges and fallback summaries", () => {
    const rows = buildPrestigeBrowseRows(
      { classMap, bookMetaMap: books },
      collEntriesMap,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "Aeronaut Captain",
      "Spheres Archwizard",
    ]);
    expect(rows[0]).toMatchObject({
      system: "might",
      category: "none",
      categoryLabel: "Non-Caster",
      metaBadges: ["d10", "Full BAB", "Non-Caster"],
      detail: "Core Book",
      summary: "Airship crew leadership prestige class",
    });
    expect(rows[1]).toMatchObject({
      system: "power",
      category: "high",
      categoryLabel: "High Caster",
      metaBadges: ["d6", "1/2 BAB", "High Caster"],
      summary: "Masters the highest mysteries of sphere magic.",
    });
  });

  it("orders caster tier options from High to Non-Caster and collects system options", () => {
    const rows = buildPrestigeBrowseRows(
      { classMap, bookMetaMap: books },
      collEntriesMap,
    );
    expect(prestigeCasterTierOptions(rows)).toEqual([
      { value: "high", text: "High Caster" },
      { value: "none", text: "Non-Caster" },
    ]);
    expect(prestigeSystemOptions(rows).map((o) => o.value)).toEqual([
      "power",
      "might",
    ]);
  });
});
