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

  it("enforces edition precedence in mixed-edition books so opposite-edition same-book never beats same-edition", () => {
    type RelEntry = {
      type: string;
      id: string;
      system?: string;
      sphere?: string;
      edition?: "ultimate" | "original";
    };

    const assigned = assignSystemUniqueIds<RelEntry>([
      // Mixed-edition book abjurers-handbook has an Ultimate sphere AND an Original talent
      {
        sourceBook: "abjurers-handbook",
        sourceBookTitle: "Abjurer's Handbook",
        publishedDate: "2016-01-01",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "sphere", id: "protection", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: { type: "sphere", id: "protection", system: "power" },
      },
      {
        sourceBook: "abjurers-handbook",
        sourceBookTitle: "Abjurer's Handbook",
        publishedDate: "2016-01-01",
        sourceIndex: 1,
        edition: "original",
        entry: {
          type: "talent",
          id: "old-ward",
          system: "power",
          sphere: "protection",
        },
      },
      // Mixed-edition book arcforge-players-compendium has an Original sphere AND an edition-neutral sphere elsewhere
      {
        sourceBook: "arcforge-players-compendium",
        sourceBookTitle: "Arcforge Player's Compendium",
        publishedDate: "2018-01-01",
        sourceIndex: 0,
        edition: "original",
        entry: { type: "sphere", id: "technomancy", system: "power" },
      },
      {
        sourceBook: "shared-book",
        sourceBookTitle: "Shared Book",
        publishedDate: "2019-01-01",
        sourceIndex: 0,
        entry: { type: "sphere", id: "technomancy", system: "power" },
      },
      {
        sourceBook: "arcforge-players-compendium",
        sourceBookTitle: "Arcforge Player's Compendium",
        publishedDate: "2018-01-01",
        sourceIndex: 1,
        edition: "ultimate",
        entry: {
          type: "talent",
          id: "cyber-link",
          system: "power",
          sphere: "technomancy",
        },
      },
      // Editionless caller prefers same-book, then editionless, then candidates[0]
      {
        sourceBook: "shared-book",
        sourceBookTitle: "Shared Book",
        publishedDate: "2019-01-01",
        sourceIndex: 1,
        entry: {
          type: "talent",
          id: "neutral-link",
          system: "power",
          sphere: "technomancy",
        },
      },
      {
        sourceBook: "other-neutral-book",
        sourceBookTitle: "Other Neutral Book",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        entry: {
          type: "talent",
          id: "neutral-other",
          system: "power",
          sphere: "technomancy",
        },
      },
    ]);

    const sphereOf = (id: string) =>
      assigned.find((r) => r.entry.type === "talent" && r.originalId === id)
        ?.entry.sphere;

    // Original talent in abjurers-handbook must pick spheres-of-power's Original protection-sop,
    // NOT abjurers-handbook's Ultimate protection.
    expect(sphereOf("old-ward")).toBe("protection-sop");

    // Ultimate talent in arcforge-players-compendium has no Ultimate technomancy, so it prefers
    // edition-neutral shared-book ("technomancy") over same-book Original ("technomancy-apc").
    expect(sphereOf("cyber-link")).toBe("technomancy");

    // Editionless callers prefer same-book or editionless over Original.
    expect(sphereOf("neutral-link")).toBe("technomancy");
    expect(sphereOf("neutral-other")).toBe("technomancy");
  });

  it("rewrites tradition, drawback, and boon relationships to matching edition ids", () => {
    type CtEntry = {
      type: string;
      id: string;
      system?: string;
      sphere?: string;
      canonicalSphere?: string;
      spheres?: string[];
      incompatible?: string[];
      requires?: unknown;
      drawbacks?: Array<{ id: string; count?: number }>;
      sphereDrawbacks?: Array<{ id: string; sphere?: string }>;
      boons?: Array<{ id: string }>;
      edition?: "ultimate" | "original";
    };

    const assigned = assignSystemUniqueIds<CtEntry>([
      // Spheres
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      // Drawbacks (both editions)
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 1,
        edition: "ultimate",
        entry: {
          type: "drawback",
          id: "draining-casting",
          system: "power",
          incompatible: ["focus-casting", "overcharge"],
          requires: {
            all: [
              { drawback: "focus-casting" },
              { not: { boon: "overcharge" } },
              { choice: "pick-one" },
            ],
          },
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: {
          type: "drawback",
          id: "draining-casting",
          system: "power",
          incompatible: ["focus-casting", "overcharge"],
          requires: {
            all: [
              { drawback: "focus-casting" },
              { not: { boon: "overcharge" } },
              { choice: "pick-one" },
            ],
          },
        },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 2,
        edition: "ultimate",
        entry: { type: "drawback", id: "focus-casting", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 2,
        edition: "original",
        entry: { type: "drawback", id: "focus-casting", system: "power" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 3,
        edition: "ultimate",
        entry: {
          type: "drawback",
          id: "lycanthropic",
          system: "power",
          sphere: "alteration",
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 3,
        edition: "original",
        entry: {
          type: "drawback",
          id: "lycanthropic",
          system: "power",
          sphere: "alteration",
        },
      },
      // Boons (both editions)
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 4,
        edition: "ultimate",
        entry: {
          type: "boon",
          id: "overcharge",
          system: "power",
          incompatible: ["focus-casting"],
          requires: { any: [{ drawback: "draining-casting" }] },
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 4,
        edition: "original",
        entry: {
          type: "boon",
          id: "overcharge",
          system: "power",
          incompatible: ["focus-casting"],
          requires: { any: [{ drawback: "draining-casting" }] },
        },
      },
      // Traditions (both editions)
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 5,
        edition: "ultimate",
        entry: {
          type: "tradition",
          id: "vancian",
          system: "power",
          drawbacks: [{ id: "draining-casting", count: 1 }],
          sphereDrawbacks: [{ id: "lycanthropic", sphere: "alteration" }],
          boons: [{ id: "overcharge" }],
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 5,
        edition: "original",
        entry: {
          type: "tradition",
          id: "vancian",
          system: "power",
          drawbacks: [{ id: "draining-casting", count: 1 }],
          sphereDrawbacks: [{ id: "lycanthropic", sphere: "alteration" }],
          boons: [{ id: "overcharge" }],
        },
      },
    ]);

    const requireEntry = (book: string, type: string, originalId: string) => {
      const found = assigned.find(
        (r) =>
          r.sourceBook === book &&
          r.entry.type === type &&
          r.originalId === originalId,
      );
      if (!found) throw new Error(`Missing ${book}:${type}:${originalId}`);
      return found.entry;
    };

    const origDraining = requireEntry(
      "spheres-of-power",
      "drawback",
      "draining-casting",
    );
    expect(origDraining.id).toBe("draining-casting-sop");
    expect(origDraining.incompatible).toEqual([
      "focus-casting-sop",
      "overcharge-sop",
    ]);
    expect(origDraining.requires).toEqual({
      all: [
        { drawback: "focus-casting-sop" },
        { not: { boon: "overcharge-sop" } },
        { choice: "pick-one" },
      ],
    });

    const ultDraining = requireEntry(
      "ultimate-spheres-of-power",
      "drawback",
      "draining-casting",
    );
    expect(ultDraining.incompatible).toEqual(["focus-casting", "overcharge"]);
    expect(ultDraining.requires).toEqual({
      all: [
        { drawback: "focus-casting" },
        { not: { boon: "overcharge" } },
        { choice: "pick-one" },
      ],
    });

    const origBoon = requireEntry("spheres-of-power", "boon", "overcharge");
    expect(origBoon.id).toBe("overcharge-sop");
    expect(origBoon.incompatible).toEqual(["focus-casting-sop"]);
    expect(origBoon.requires).toEqual({
      any: [{ drawback: "draining-casting-sop" }],
    });

    const origTradition = requireEntry(
      "spheres-of-power",
      "tradition",
      "vancian",
    );
    expect(origTradition.id).toBe("vancian-sop");
    expect(origTradition.drawbacks).toEqual([
      { id: "draining-casting-sop", count: 1 },
    ]);
    expect(origTradition.sphereDrawbacks).toEqual([
      { id: "lycanthropic-sop", sphere: "alteration" },
    ]);
    expect(origTradition.boons).toEqual([{ id: "overcharge-sop" }]);

    const ultTradition = requireEntry(
      "ultimate-spheres-of-power",
      "tradition",
      "vancian",
    );
    expect(ultTradition.drawbacks).toEqual([
      { id: "draining-casting", count: 1 },
    ]);
    expect(ultTradition.sphereDrawbacks).toEqual([
      { id: "lycanthropic", sphere: "alteration" },
    ]);
    expect(ultTradition.boons).toEqual([{ id: "overcharge" }]);
  });

  it("rewrites rules[].when, choices[].options[].{grants,requires}, and ref.sourceBook hints immutably", () => {
    type RichEntry = {
      type: string;
      id: string;
      system?: string;
      edition?: "ultimate" | "original";
      drawbacks?: Array<{ id: string; sourceBook?: string }>;
      rules?: Array<{ op: string; value?: number; when?: unknown }>;
      choices?: Array<{
        id: string;
        label: string;
        selector?: string;
        options: Array<{
          id: string;
          label: string;
          grants?: Array<{ id: string; kind?: string; sourceBook?: string }>;
          requires?: unknown;
        }>;
      }>;
    };

    const originalRules = [
      {
        op: "add-drawback-value",
        value: 1,
        when: {
          all: [{ drawback: "draining-casting" }, { choice: "keep-leaf" }],
        },
      },
      { op: "export-note" },
    ];
    const originalChoices = [
      {
        id: "boon-pick",
        label: "Pick a boon",
        selector: "boon",
        options: [
          {
            id: "opt-overcharge",
            label: "Overcharge",
            grants: [{ id: "overcharge", kind: "boon" }],
            requires: { drawback: "draining-casting" },
          },
          { id: "opt-plain", label: "Plain" },
        ],
      },
    ];

    const assigned = assignSystemUniqueIds<RichEntry>([
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "drawback", id: "draining-casting", system: "power" },
      },
      {
        sourceBook: "spheres-of-akasha",
        sourceBookTitle: "Spheres of Akasha",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        entry: { type: "drawback", id: "draining-casting", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: {
          type: "drawback",
          id: "draining-casting",
          system: "power",
          rules: originalRules,
          choices: originalChoices,
        },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 1,
        edition: "ultimate",
        entry: { type: "boon", id: "overcharge", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: {
          type: "boon",
          id: "overcharge",
          system: "power",
          rules: [
            {
              op: "export-note",
              when: { boon: "overcharge" },
            },
          ],
          choices: [
            {
              id: "drawback-grant",
              label: "Grant drawback",
              options: [
                {
                  id: "opt-akasha",
                  label: "Akasha Draining",
                  grants: [
                    {
                      id: "draining-casting",
                      kind: "drawback",
                      sourceBook: "spheres-of-akasha",
                    },
                  ],
                  requires: { boon: "overcharge" },
                },
              ],
            },
          ],
        },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 2,
        edition: "ultimate",
        entry: {
          type: "tradition",
          id: "akasha-caster",
          system: "power",
          drawbacks: [
            { id: "draining-casting", sourceBook: "spheres-of-akasha" },
          ],
        },
      },
    ]);

    const findEntry = (book: string, type: string, originalId: string) => {
      const found = assigned.find(
        (r) =>
          r.sourceBook === book &&
          r.entry.type === type &&
          r.originalId === originalId,
      );
      if (!found) throw new Error(`Missing ${book}:${type}:${originalId}`);
      return found.entry;
    };

    const origDrawback = findEntry(
      "spheres-of-power",
      "drawback",
      "draining-casting",
    );
    expect(origDrawback.rules).toEqual([
      {
        op: "add-drawback-value",
        value: 1,
        when: {
          all: [{ drawback: "draining-casting-sop" }, { choice: "keep-leaf" }],
        },
      },
      { op: "export-note" },
    ]);
    expect(origDrawback.choices).toEqual([
      {
        id: "boon-pick",
        label: "Pick a boon",
        selector: "boon",
        options: [
          {
            id: "opt-overcharge",
            label: "Overcharge",
            grants: [{ id: "overcharge-sop", kind: "boon" }],
            requires: { drawback: "draining-casting-sop" },
          },
          { id: "opt-plain", label: "Plain" },
        ],
      },
    ]);
    // Input objects remain unmutated
    expect(originalRules[0].when).toEqual({
      all: [{ drawback: "draining-casting" }, { choice: "keep-leaf" }],
    });
    expect(originalChoices[0].options[0].grants).toEqual([
      { id: "overcharge", kind: "boon" },
    ]);

    const origBoon = findEntry("spheres-of-power", "boon", "overcharge");
    expect(origBoon.rules).toEqual([
      { op: "export-note", when: { boon: "overcharge-sop" } },
    ]);
    expect(origBoon.choices?.[0].options[0]).toEqual({
      id: "opt-akasha",
      label: "Akasha Draining",
      grants: [
        {
          id: "draining-casting-soa",
          kind: "drawback",
          sourceBook: "spheres-of-akasha",
        },
      ],
      requires: { boon: "overcharge-sop" },
    });

    const akashaTradition = findEntry(
      "ultimate-spheres-of-power",
      "tradition",
      "akasha-caster",
    );
    expect(akashaTradition.drawbacks).toEqual([
      { id: "draining-casting-soa", sourceBook: "spheres-of-akasha" },
    ]);
  });

  it("rewrites class, class-feature, class-trait, archetype, and archetype-feature relationships by edition immutably", () => {
    type ClassArchEntry = {
      type: string;
      id: string;
      canonicalId?: string;
      system?: string;
      edition?: "ultimate" | "original";
      className?: string;
      featureId?: string;
      spheres?: string[];
      archetypeId?: string;
      replaces?: string[];
      alters?: string[];
      isAlternateClassFeature?: boolean;
    };

    const origArchSpheres = ["alteration", "nature"];
    const origReplaces = ["shifter-bestial-trait"];
    const origAlters = ["shifter-shapeshift"];
    const origAcfReplaces = ["shifter-bestial-trait"];

    const assigned = assignSystemUniqueIds<ClassArchEntry>([
      // Spheres (both editions + edition-neutral)
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: { type: "sphere", id: "alteration", system: "power" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 1,
        edition: "ultimate",
        entry: { type: "sphere", id: "nature", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: { type: "sphere", id: "nature", system: "power" },
      },
      // Classes
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 2,
        edition: "ultimate",
        entry: { type: "class", id: "shifter", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 2,
        edition: "original",
        entry: { type: "class", id: "shifter", system: "power" },
      },
      // Class features
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 3,
        edition: "ultimate",
        entry: {
          type: "class-feature",
          id: "shifter-bestial-trait",
          system: "power",
          className: "shifter",
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 3,
        edition: "original",
        entry: {
          type: "class-feature",
          id: "shifter-bestial-trait",
          system: "power",
          className: "shifter",
        },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 4,
        edition: "ultimate",
        entry: {
          type: "class-feature",
          id: "shifter-shapeshift",
          system: "power",
          className: "shifter",
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 4,
        edition: "original",
        entry: {
          type: "class-feature",
          id: "shifter-shapeshift",
          system: "power",
          className: "shifter",
        },
      },
      // Class traits
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 5,
        edition: "ultimate",
        entry: {
          type: "class-trait",
          id: "shifter-accommodating-form",
          system: "power",
          className: "shifter",
          featureId: "shifter-bestial-trait",
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 5,
        edition: "original",
        entry: {
          type: "class-trait",
          id: "shifter-accommodating-form",
          system: "power",
          className: "shifter",
          featureId: "shifter-bestial-trait",
        },
      },
      // Archetypes
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 6,
        edition: "ultimate",
        entry: {
          type: "archetype",
          id: "protean",
          system: "power",
          className: "shifter",
          spheres: ["alteration", "nature"],
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 6,
        edition: "original",
        entry: {
          type: "archetype",
          id: "protean",
          system: "power",
          className: "shifter",
          spheres: origArchSpheres,
        },
      },
      // Archetype features
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 7,
        edition: "ultimate",
        entry: {
          type: "archetype-feature",
          id: "protean-breadth-of-form",
          system: "power",
          archetypeId: "protean",
          replaces: ["shifter-bestial-trait"],
          alters: ["shifter-shapeshift"],
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 7,
        edition: "original",
        entry: {
          type: "archetype-feature",
          id: "protean-breadth-of-form",
          system: "power",
          archetypeId: "protean",
          replaces: origReplaces,
          alters: origAlters,
        },
      },
      // Alternate Class Features (virtual <class>-alternate-class-features archetypeId)
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 8,
        edition: "ultimate",
        entry: {
          type: "archetype-feature",
          id: "shifter-feral-shift",
          system: "power",
          archetypeId: "shifter-alternate-class-features",
          isAlternateClassFeature: true,
          replaces: ["shifter-bestial-trait"],
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 8,
        edition: "original",
        entry: {
          type: "archetype-feature",
          id: "shifter-feral-shift",
          system: "power",
          archetypeId: "shifter-alternate-class-features",
          isAlternateClassFeature: true,
          replaces: origAcfReplaces,
        },
      },
    ]);

    const findEntry = (book: string, type: string, originalId: string) => {
      const found = assigned.find(
        (r) =>
          r.sourceBook === book &&
          r.entry.type === type &&
          r.originalId === originalId,
      );
      if (!found) throw new Error(`Missing ${book}:${type}:${originalId}`);
      return found.entry;
    };

    const ultFeature = findEntry(
      "ultimate-spheres-of-power",
      "class-feature",
      "shifter-bestial-trait",
    );
    expect(ultFeature.id).toBe("shifter-bestial-trait");
    expect(ultFeature.className).toBe("shifter");

    const origFeature = findEntry(
      "spheres-of-power",
      "class-feature",
      "shifter-bestial-trait",
    );
    expect(origFeature.id).toBe("shifter-bestial-trait-sop");
    expect(origFeature.className).toBe("shifter-sop");

    const origTrait = findEntry(
      "spheres-of-power",
      "class-trait",
      "shifter-accommodating-form",
    );
    expect(origTrait.id).toBe("shifter-accommodating-form-sop");
    expect(origTrait.canonicalId).toBe("shifter-accommodating-form");
    expect(origTrait.className).toBe("shifter-sop");
    expect(origTrait.featureId).toBe("shifter-bestial-trait-sop");

    const ultArch = findEntry(
      "ultimate-spheres-of-power",
      "archetype",
      "protean",
    );
    expect(ultArch.id).toBe("protean");
    expect(ultArch.canonicalId).toBeUndefined();
    expect(ultArch.className).toBe("shifter");
    expect(ultArch.spheres).toEqual(["alteration", "nature"]);

    const origArch = findEntry("spheres-of-power", "archetype", "protean");
    expect(origArch.id).toBe("protean-sop");
    expect(origArch.canonicalId).toBe("protean");
    expect(origArch.className).toBe("shifter-sop");
    expect(origArch.spheres).toEqual(["alteration-sop", "nature-sop"]);

    const ultArchFeature = findEntry(
      "ultimate-spheres-of-power",
      "archetype-feature",
      "protean-breadth-of-form",
    );
    expect(ultArchFeature.archetypeId).toBe("protean");
    expect(ultArchFeature.replaces).toEqual(["shifter-bestial-trait"]);
    expect(ultArchFeature.alters).toEqual(["shifter-shapeshift"]);

    const origArchFeature = findEntry(
      "spheres-of-power",
      "archetype-feature",
      "protean-breadth-of-form",
    );
    expect(origArchFeature.id).toBe("protean-breadth-of-form-sop");
    expect(origArchFeature.archetypeId).toBe("protean-sop");
    expect(origArchFeature.replaces).toEqual(["shifter-bestial-trait-sop"]);
    expect(origArchFeature.alters).toEqual(["shifter-shapeshift-sop"]);

    const ultAcf = findEntry(
      "ultimate-spheres-of-power",
      "archetype-feature",
      "shifter-feral-shift",
    );
    expect(ultAcf.archetypeId).toBe("shifter-alternate-class-features");
    expect(ultAcf.replaces).toEqual(["shifter-bestial-trait"]);

    const origAcf = findEntry(
      "spheres-of-power",
      "archetype-feature",
      "shifter-feral-shift",
    );
    expect(origAcf.id).toBe("shifter-feral-shift-sop");
    expect(origAcf.archetypeId).toBe("shifter-sop-alternate-class-features");
    expect(origAcf.replaces).toEqual(["shifter-bestial-trait-sop"]);

    // Input arrays remain unmutated
    expect(origArchSpheres).toEqual(["alteration", "nature"]);
    expect(origReplaces).toEqual(["shifter-bestial-trait"]);
    expect(origAlters).toEqual(["shifter-shapeshift"]);
    expect(origAcfReplaces).toEqual(["shifter-bestial-trait"]);
  });

  it("preserves PF1e base-class archetype replaces/alters unchanged when targets are not power class-features", () => {
    type Pf1eArchEntry = {
      type: string;
      id: string;
      system?: string;
      edition?: "ultimate" | "original";
      className?: string;
      archetypeId?: string;
      replaces?: string[];
      alters?: string[];
    };

    const assigned = assignSystemUniqueIds<Pf1eArchEntry>([
      {
        sourceBook: "pf1e-core",
        sourceBookTitle: "PF1e Core",
        publishedDate: "2009-08-01",
        sourceIndex: 0,
        entry: { type: "class", id: "wizard", system: "pf1e" },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2019-12-12",
        sourceIndex: 0,
        edition: "ultimate",
        entry: {
          type: "archetype",
          id: "spheres-wizard",
          system: "power",
          className: "wizard",
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 0,
        edition: "original",
        entry: {
          type: "archetype",
          id: "spheres-wizard",
          system: "power",
          className: "wizard",
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: {
          type: "archetype-feature",
          id: "spheres-wizard-casting",
          system: "power",
          archetypeId: "spheres-wizard",
          replaces: ["spells", "cantrips"],
          alters: ["arcane-school"],
        },
      },
    ]);

    const origArch = assigned.find(
      (r) =>
        r.sourceBook === "spheres-of-power" && r.entry.type === "archetype",
    )?.entry;
    expect(origArch?.id).toBe("spheres-wizard-sop");
    expect(origArch?.className).toBe("wizard");

    const origFeature = assigned.find(
      (r) =>
        r.sourceBook === "spheres-of-power" &&
        r.entry.type === "archetype-feature",
    )?.entry;
    expect(origFeature?.archetypeId).toBe("spheres-wizard-sop");
    expect(origFeature?.replaces).toEqual(["spells", "cantrips"]);
    expect(origFeature?.alters).toEqual(["arcane-school"]);
  });
});
