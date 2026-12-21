import {
  buildCoreTagMap,
  fetchBookCollections,
} from "@spheres-wiki/core/content/entryStore";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { systemIdKey } from "@spheres-wiki/core/lib/systems";
import { describe, expect, it } from "vitest";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import { injectSphereTags } from "../../sites/spheres/src/spheres/plugins/spheresPlugin";
import type {
  AnyEntry,
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  ArticleEntry,
  BoonEntry,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  DrawbackEntry,
  FeatEntry,
  SphereEntry,
  TalentEntry,
  TraditionEntry,
} from "../../sites/spheres/src/spheres/types";

type BookInput = { slug: string; publishedDate: string; entries: AnyEntry[] };

const baseBook: BookInput = {
  slug: "spheres-of-power-core",
  publishedDate: "2017-01-01",
  entries: [
    {
      type: "sphere",
      id: "alteration",
      system: "power",
      name: "Alteration",
      icon: "alteration",
      sourceBook: "spheres-of-power-core",
      tags: [],
    },
    {
      type: "talent",
      id: "alter-shape",
      sphere: "alteration",
      system: "power",
      tier: "basic",
      name: "Alter Shape",
      sourceBook: "spheres-of-power-core",
      tags: [],
    },
    {
      type: "class",
      id: "shifter",
      system: "power",
      name: "Shifter",
      sourceBook: "spheres-of-power-core",
      tags: [],
      hitDie: 8,
      alignment: "Any non-lawful",
      startingWealth: "3d6 × 10 gp",
      skillRanks: 4,
      classSkills: ["Acrobatics", "Bluff"],
      babProgression: "3/4",
      fortSaveProgression: "good",
      refSaveProgression: "good",
      willSaveProgression: "poor",
    },
  ],
};

const errataBook: BookInput = {
  slug: "errata-2024-01",
  publishedDate: "2024-01-15",
  entries: [
    {
      type: "talent",
      id: "alter-shape",
      sphere: "alteration",
      system: "power",
      tier: "basic",
      name: "Alter Shape (Corrected)",
      sourceBook: "errata-2024-01",
      tags: [],
      modifies: "alter-shape",
    },
  ],
};

describe("buildSpheresEntryStore", () => {
  it("adds sphere entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([baseBook]);
    const key = systemIdKey("power", "alteration");
    expect(store.of<SphereEntry>("sphere").has(key)).toBe(true);
    expect(store.of<SphereEntry>("sphere").get(key)?.name).toBe("Alteration");
  });

  it("adds talent entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([baseBook]);
    const key = systemIdKey("power", "alter-shape");
    expect(store.of<TalentEntry>("talent").has(key)).toBe(true);
    expect(store.of<TalentEntry>("talent").get(key)?.name).toBe("Alter Shape");
  });

  it("adds class entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([baseBook]);
    const key = systemIdKey("power", "shifter");
    expect(store.of<ClassEntry>("class").has(key)).toBe(true);
    expect(store.of<ClassEntry>("class").get(key)?.name).toBe("Shifter");
  });

  it("records the source book for each entry", () => {
    const store = buildSpheresEntryStore([baseBook]);
    expect(
      store.entrySourceBook.get(
        contentEntryKey("talent", "power", "alter-shape"),
      ),
    ).toBe("spheres-of-power-core");
  });

  it("applies errata patch: later book replaces name", () => {
    const store = buildSpheresEntryStore([baseBook, errataBook]);
    expect(
      store.of<TalentEntry>("talent").get(systemIdKey("power", "alter-shape"))
        ?.name,
    ).toBe("Alter Shape (Corrected)");
  });

  it("errata does not change the source book attribution", () => {
    const store = buildSpheresEntryStore([baseBook, errataBook]);
    expect(
      store.entrySourceBook.get(
        contentEntryKey("talent", "power", "alter-shape"),
      ),
    ).toBe("spheres-of-power-core");
  });

  it("retains errata provenance separately from the resolved source", () => {
    const store = buildSpheresEntryStore([baseBook, errataBook]);

    expect(
      store.entryPatchSourceBooks.get(
        contentEntryKey("talent", "power", "alter-shape"),
      ),
    ).toEqual(["errata-2024-01"]);
  });

  it("errata applied in publishedDate order regardless of array order", () => {
    const store = buildSpheresEntryStore([errataBook, baseBook]);
    expect(
      store.of<TalentEntry>("talent").get(systemIdKey("power", "alter-shape"))
        ?.name,
    ).toBe("Alter Shape (Corrected)");
  });

  it("applies errata patches strictly in chronological publishedDate order even across editions (SPEC V21)", () => {
    const olderOriginalPatch = {
      slug: "errata-original-2016",
      publishedDate: "2016-01-01",
      edition: "original" as const,
      entries: [
        {
          type: "talent" as const,
          id: "alter-shape",
          sphere: "alteration",
          system: "power",
          tier: "basic" as const,
          name: "Alter Shape (2016 Original Errata)",
          sourceBook: "errata-original-2016",
          tags: [],
          modifies: "alter-shape",
        },
      ],
    };
    const newerUltimatePatch = {
      slug: "errata-ultimate-2020",
      publishedDate: "2020-01-01",
      edition: "ultimate" as const,
      entries: [
        {
          type: "talent" as const,
          id: "alter-shape",
          sphere: "alteration",
          system: "power",
          tier: "basic" as const,
          name: "Alter Shape (2020 Ultimate Errata)",
          sourceBook: "errata-ultimate-2020",
          tags: [],
          modifies: "alter-shape",
        },
      ],
    };

    const store = buildSpheresEntryStore([
      newerUltimatePatch,
      baseBook,
      olderOriginalPatch,
    ]);
    expect(
      store.of<TalentEntry>("talent").get(systemIdKey("power", "alter-shape"))
        ?.name,
    ).toBe("Alter Shape (2020 Ultimate Errata)");
    expect(
      store.entryPatchSourceBooks.get(
        contentEntryKey("talent", "power", "alter-shape"),
      ),
    ).toEqual(["errata-original-2016", "errata-ultimate-2020"]);
  });

  it("errata patch does not leak modifies field onto resolved entry", () => {
    const store = buildSpheresEntryStore([baseBook, errataBook]);
    const resolved = store
      .of<TalentEntry>("talent")
      .get(systemIdKey("power", "alter-shape"));
    expect(resolved).toBeDefined();
    expect(
      (resolved as Record<string, unknown> | undefined)?.modifies,
    ).toBeUndefined();
    expect(resolved?.id).toBe("alter-shape");
  });

  it("rejects an errata patch when base entry does not exist", () => {
    const orphanErrata: BookInput = {
      slug: "orphan-errata",
      publishedDate: "2024-06-01",
      entries: [
        {
          type: "talent",
          id: "nonexistent",
          sphere: "alteration",
          system: "power",
          tier: "basic",
          name: "Ghost Talent",
          sourceBook: "orphan-errata",
          tags: [],
          modifies: "nonexistent",
        },
      ],
    };
    expect(() => buildSpheresEntryStore([orphanErrata])).toThrow(
      "Patch target not found",
    );
  });

  it("does not cross-contaminate types: talent:alter-shape != sphere:alter-shape", () => {
    const bookWithCollision: BookInput = {
      ...baseBook,
      entries: [
        ...baseBook.entries,
        {
          type: "sphere",
          id: "alter-shape",
          system: "power",
          name: "Should Not Patch",
          icon: "alteration",
          sourceBook: "spheres-of-power-core",
          tags: [],
        },
      ],
    };
    const store = buildSpheresEntryStore([bookWithCollision]);
    expect(
      store.of<TalentEntry>("talent").get(systemIdKey("power", "alter-shape"))
        ?.name,
    ).toBe("Alter Shape");
    expect(
      store.of<SphereEntry>("sphere").get(systemIdKey("power", "alter-shape"))
        ?.name,
    ).toBe("Should Not Patch");
  });

  it("uses the slug as a deterministic tie-breaker for equal book dates", () => {
    const entry = (name: string, sourceBook: string) => ({
      type: "talent" as const,
      id: "same-name",
      sphere: "alteration",
      system: "power",
      tier: "basic" as const,
      name,
      sourceBook,
      tags: [],
    });
    const store = buildSpheresEntryStore([
      {
        slug: "book-z",
        publishedDate: "1970-01-01",
        entries: [entry("Later by slug", "book-z")],
      },
      {
        slug: "book-a",
        publishedDate: "1970-01-01",
        entries: [entry("Earlier by slug", "book-a")],
      },
    ]);

    expect(
      store.of<TalentEntry>("talent").get(systemIdKey("power", "same-name"))
        ?.name,
    ).toBe("Earlier by slug");
    expect(
      store.of<TalentEntry>("talent").get(systemIdKey("power", "same-name-bz"))
        ?.name,
    ).toBe("Later by slug");
  });

  it("excludes staged sibling-system entries from live resolved maps", () => {
    const stagedBook: BookInput = {
      slug: "mythic-rules-archive",
      publishedDate: "1970-01-01",
      entries: [
        {
          type: "article",
          id: "archmage",
          system: "mythic",
          name: "Archmage",
          sourceBook: "mythic-rules-archive",
          tags: [],
        },
        {
          type: "feat",
          id: "mythic-power-attack",
          system: "mythic",
          name: "Power Attack (Mythic)",
          sourceBook: "mythic-rules-archive",
          tags: [],
        },
      ],
    };

    const store = buildSpheresEntryStore([baseBook, stagedBook]);
    expect(
      store.of<ArticleEntry>("article").has(systemIdKey("mythic", "archmage")),
    ).toBe(false);
    expect(
      store
        .of<FeatEntry>("feat")
        .has(systemIdKey("mythic", "mythic-power-attack")),
    ).toBe(false);
    expect(
      store.of<SphereEntry>("sphere").has(systemIdKey("power", "alteration")),
    ).toBe(true);
  });
});

describe("class-feature and class-trait resolution", () => {
  const featureEntry: ClassFeatureEntry = {
    type: "class-feature",
    id: "shifter-bestial-trait",
    system: "power",
    name: "Bestial Trait",
    sourceBook: "spheres-of-power-core",
    tags: [],
    className: "shifter",
    level: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20],
  };

  const traitEntry: ClassTraitEntry = {
    type: "class-trait",
    id: "shifter-adaptation",
    system: "power",
    name: "Adaptation (Ex)",
    sourceBook: "spheres-of-power-core",
    tags: [],
    className: "shifter",
    featureId: "shifter-bestial-trait",
  };

  const bookWithFeatures: BookInput = {
    slug: "spheres-of-power-core",
    publishedDate: "2017-01-01",
    entries: [...baseBook.entries, featureEntry, traitEntry],
  };

  it("adds class-feature entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithFeatures]);
    const classFeatureMap = store.of<ClassFeatureEntry>("class-feature");
    expect(
      classFeatureMap.has(systemIdKey("power", "shifter-bestial-trait")),
    ).toBe(true);
    expect(
      classFeatureMap.get(systemIdKey("power", "shifter-bestial-trait"))
        ?.className,
    ).toBe("shifter");
  });

  it("stores level as array when provided as array", () => {
    const store = buildSpheresEntryStore([bookWithFeatures]);
    const feature = store
      .of<ClassFeatureEntry>("class-feature")
      .get(systemIdKey("power", "shifter-bestial-trait"));
    const level = feature?.level;
    expect(Array.isArray(level)).toBe(true);
    expect((level as number[])[0]).toBe(2);
  });

  it("adds class-trait entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithFeatures]);
    const classTraitMap = store.of<ClassTraitEntry>("class-trait");
    expect(classTraitMap.has(systemIdKey("power", "shifter-adaptation"))).toBe(
      true,
    );
    expect(
      classTraitMap.get(systemIdKey("power", "shifter-adaptation"))?.featureId,
    ).toBe("shifter-bestial-trait");
  });

  it("class-feature and class-trait recorded in entrySourceBook", () => {
    const store = buildSpheresEntryStore([bookWithFeatures]);
    expect(
      store.entrySourceBook.get(
        contentEntryKey("class-feature", "power", "shifter-bestial-trait"),
      ),
    ).toBe("spheres-of-power-core");
    expect(
      store.entrySourceBook.get(
        contentEntryKey("class-trait", "power", "shifter-adaptation"),
      ),
    ).toBe("spheres-of-power-core");
  });
});

describe("buildCoreTagMap", () => {
  it("stores a tag by its id", () => {
    const result = buildCoreTagMap([
      {
        slug: "spheres-of-power-core",
        rawTagEntries: [
          {
            id: "combat",
            label: "Combat",
            priority: 1,
            description: "Combat stuff.",
          },
        ],
      },
    ]);
    expect(result.has("combat")).toBe(true);
    expect(result.get("combat")?.label).toBe("Combat");
    expect(result.get("combat")?.priority).toBe(1);
  });

  it("injects sourceBook from book slug, overriding any value in the raw entry", () => {
    const result = buildCoreTagMap([
      {
        slug: "spheres-of-power-core",
        rawTagEntries: [
          {
            id: "combat",
            label: "Combat",
            priority: 1,
            description: "Combat.",
          },
        ],
      },
    ]);
    expect(result.get("combat")?.sourceBook).toBe("spheres-of-power-core");
  });

  it('sets type to "tag" on the stored entry', () => {
    const result = buildCoreTagMap([
      {
        slug: "book-a",
        rawTagEntries: [
          {
            id: "utility",
            label: "Utility",
            priority: 5,
            description: "Utility.",
          },
        ],
      },
    ]);
    expect(result.get("utility")?.type).toBe("tag");
  });

  it("throws on duplicate tag id across books", () => {
    expect(() =>
      buildCoreTagMap([
        {
          slug: "book-a",
          rawTagEntries: [
            { id: "combat", label: "Combat", priority: 1, description: "A." },
          ],
        },
        {
          slug: "book-b",
          rawTagEntries: [
            { id: "combat", label: "Combat", priority: 1, description: "B." },
          ],
        },
      ]),
    ).toThrow('Duplicate tag "combat"');
  });

  it("error message names both books", () => {
    expect(() =>
      buildCoreTagMap([
        {
          slug: "book-a",
          rawTagEntries: [
            { id: "x", label: "X", priority: 1, description: "X." },
          ],
        },
        {
          slug: "book-b",
          rawTagEntries: [
            { id: "x", label: "X", priority: 1, description: "X." },
          ],
        },
      ]),
    ).toThrow(/book-a.*book-b|book-b.*book-a/);
  });

  it("returns empty map when no tag entries", () => {
    const result = buildCoreTagMap([{ slug: "book-a", rawTagEntries: [] }]);
    expect(result.size).toBe(0);
  });

  it("collects tags from multiple books without conflict", () => {
    const result = buildCoreTagMap([
      {
        slug: "book-a",
        rawTagEntries: [
          { id: "combat", label: "Combat", priority: 1, description: "A." },
        ],
      },
      {
        slug: "book-b",
        rawTagEntries: [
          { id: "utility", label: "Utility", priority: 5, description: "B." },
        ],
      },
    ]);
    expect(result.size).toBe(2);
    expect(result.get("utility")?.sourceBook).toBe("book-b");
  });

  it("throws with clear message on duplicate tag id within the same book", () => {
    expect(() =>
      buildCoreTagMap([
        {
          slug: "book-a",
          rawTagEntries: [
            { id: "combat", label: "Combat", priority: 1, description: "A." },
            {
              id: "combat",
              label: "Combat Alt",
              priority: 2,
              description: "B.",
            },
          ],
        },
      ]),
    ).toThrow(/defined twice in "book-a"/);
  });
});

describe("archetype and archetype-feature resolution", () => {
  const archetypeEntry = {
    type: "archetype",
    id: "apex-shifter",
    system: "power",
    name: "Apex Shifter",
    sourceBook: "spheres-of-power-core",
    tags: [],
    className: "shifter",
  } as any;

  const featureEntry = {
    type: "archetype-feature",
    id: "apex-shifter-knowledge",
    system: "power",
    name: "Knowledge of Many Shapes",
    sourceBook: "spheres-of-power-core",
    tags: [],
    archetypeId: "apex-shifter",
    level: 3,
    replaces: ["shifter-endurance"],
    mutuallyExclusive: true,
  } as any;

  const bookWithArchetypes = {
    slug: "spheres-of-power-core",
    publishedDate: "2017-01-01",
    entries: [archetypeEntry, featureEntry],
  };

  it("adds archetype entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithArchetypes]);
    const archetypeMap = store.of<ArchetypeEntry>("archetype");
    expect(archetypeMap.has(systemIdKey("power", "apex-shifter"))).toBe(true);
    expect(
      archetypeMap.get(systemIdKey("power", "apex-shifter"))?.className,
    ).toBe("shifter");
  });

  it("adds archetype-feature entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithArchetypes]);
    const archetypeFeatureMap =
      store.of<ArchetypeFeatureEntry>("archetype-feature");
    expect(
      archetypeFeatureMap.has(systemIdKey("power", "apex-shifter-knowledge")),
    ).toBe(true);
    expect(
      archetypeFeatureMap.get(systemIdKey("power", "apex-shifter-knowledge"))
        ?.replaces,
    ).toContain("shifter-endurance");
  });
});

describe("casting tradition resolution", () => {
  const drainingCasting: DrawbackEntry = {
    type: "drawback",
    id: "draining-casting",
    system: "power",
    name: "Draining Casting",
    sourceBook: "ultimate-spheres-of-power",
    tags: [],
    drawbackKind: "general",
    drawbackValue: 1,
  };

  const lycanthropic: DrawbackEntry = {
    type: "drawback",
    id: "lycanthropic",
    system: "power",
    name: "Lycanthropic",
    sourceBook: "ultimate-spheres-of-power",
    tags: [],
    drawbackKind: "sphere",
    drawbackValue: 1,
    sphere: "alteration",
    incompatible: ["fleshwarper", "rebound"],
  };

  const fortifiedCasting: BoonEntry = {
    type: "boon",
    id: "fortified-casting",
    system: "power",
    name: "Fortified Casting",
    sourceBook: "ultimate-spheres-of-power",
    tags: [],
    boonCost: 1,
    requires: { all: [{ drawback: "draining-casting" }] },
    rules: [
      {
        op: "allow-cam",
        ability: "con",
        mode: "if-higher-than-base",
      },
    ],
  };

  const bloodMagic: TraditionEntry = {
    type: "tradition",
    id: "blood-magic",
    system: "power",
    name: "Blood Magic",
    sourceBook: "ultimate-spheres-of-power",
    tags: [],
    traditionKind: "custom",
    magicType: "arcane",
    cam: { mode: "fixed", abilities: ["con"] },
    drawbacks: [
      { id: "draining-casting" },
      { id: "extended-casting" },
      { id: "somatic-casting", count: 2 },
      { id: "verbal-casting" },
    ],
    boons: [
      { id: "deathful-magic" },
      { id: "fortified-casting" },
      { id: "overcharge" },
    ],
  };

  const bookWithTraditions: BookInput = {
    slug: "ultimate-spheres-of-power",
    publishedDate: "2017-01-01",
    entries: [drainingCasting, lycanthropic, fortifiedCasting, bloodMagic],
  };

  it("adds drawback entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithTraditions]);
    const drawbackMap = store.of<DrawbackEntry>("drawback");
    expect(drawbackMap.has(systemIdKey("power", "draining-casting"))).toBe(
      true,
    );
    expect(drawbackMap.get(systemIdKey("power", "lycanthropic"))?.sphere).toBe(
      "alteration",
    );
  });

  it("adds boon entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithTraditions]);
    const boonMap = store.of<BoonEntry>("boon");
    expect(boonMap.has(systemIdKey("power", "fortified-casting"))).toBe(true);
    expect(
      boonMap.get(systemIdKey("power", "fortified-casting"))?.rules?.[0],
    ).toEqual({
      op: "allow-cam",
      ability: "con",
      mode: "if-higher-than-base",
    });
  });

  it("adds tradition entries under a system-scoped key", () => {
    const store = buildSpheresEntryStore([bookWithTraditions]);
    const traditionMap = store.of<TraditionEntry>("tradition");
    expect(traditionMap.has(systemIdKey("power", "blood-magic"))).toBe(true);
    expect(traditionMap.get(systemIdKey("power", "blood-magic"))?.cam).toEqual({
      mode: "fixed",
      abilities: ["con"],
    });
  });

  it("records casting tradition entries in entrySourceBook", () => {
    const store = buildSpheresEntryStore([bookWithTraditions]);
    expect(
      store.entrySourceBook.get(
        contentEntryKey("drawback", "power", "draining-casting"),
      ),
    ).toBe("ultimate-spheres-of-power");
    expect(
      store.entrySourceBook.get(
        contentEntryKey("boon", "power", "fortified-casting"),
      ),
    ).toBe("ultimate-spheres-of-power");
    expect(
      store.entrySourceBook.get(
        contentEntryKey("tradition", "power", "blood-magic"),
      ),
    ).toBe("ultimate-spheres-of-power");
  });
});

describe("buildCoreTagMap — negative priorities", () => {
  it("accepts tags with negative priority values", () => {
    const map = buildCoreTagMap([
      {
        slug: "__built-in__",
        rawTagEntries: [
          {
            id: "talent",
            label: "Talent",
            priority: -10,
            description: "A magical ability.",
          },
        ],
      },
    ]);
    expect(map.get("talent")?.priority).toBe(-10);
  });

  it("omits (Sphere) on non-colliding sphere tags and keeps it only on label collisions", () => {
    const tagMap = buildCoreTagMap([
      {
        slug: "ultimate-spheres-of-power",
        rawTagEntries: [
          {
            id: "light",
            label: "Light",
            priority: 15,
            description: "Light descriptor tag.",
          },
        ],
      },
    ]);
    const sphereMap = new Map([
      [
        systemIdKey("power", "alteration"),
        {
          type: "sphere" as const,
          id: "alteration",
          system: "power",
          name: "Alteration",
          icon: "alteration",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
        },
      ],
      [
        systemIdKey("power", "light"),
        {
          type: "sphere" as const,
          id: "light",
          system: "power",
          name: "Light",
          icon: "light",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
        },
      ],
    ]);

    injectSphereTags(sphereMap, tagMap);

    expect(tagMap.get("alteration-sphere")?.label).toBe("Alteration");
    expect(tagMap.get("alteration-sphere")?.priority).toBe(-7);
    expect(tagMap.get("alteration-sphere")?.system).toBe("power");
    expect(tagMap.get("alteration-sphere")?.sphere).toBe("alteration");
    expect(tagMap.get("light-sphere")?.label).toBe("Light (Sphere)");
    expect(tagMap.get("light-sphere")?.sphere).toBe("light");
  });

  it("maps suffixed Original spheres to canonical sphere tags without creating duplicate -sop-sphere tags", () => {
    const store = buildSpheresEntryStore([
      {
        slug: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        edition: "original",
        entries: [
          {
            type: "sphere",
            id: "alteration",
            system: "power",
            name: "Alteration",
            icon: "alteration",
            sourceBook: "spheres-of-power",
            tags: [],
          },
          {
            type: "talent",
            id: "size-change",
            sphere: "alteration",
            system: "power",
            tier: "basic",
            name: "Size Change",
            sourceBook: "spheres-of-power",
            tags: [],
          },
        ],
      },
      {
        slug: "bloodbinders-handbook",
        sourceBookTitle: "The Bloodbinder's Handbook",
        publishedDate: "2017-01-01",
        edition: "original",
        entries: [
          {
            type: "sphere",
            id: "blood",
            system: "power",
            name: "Blood",
            icon: "blood",
            sourceBook: "bloodbinders-handbook",
            tags: [],
          },
        ],
      },
      {
        slug: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2020-01-01",
        edition: "ultimate",
        entries: [
          {
            type: "sphere",
            id: "alteration",
            system: "power",
            name: "Alteration",
            icon: "alteration",
            sourceBook: "ultimate-spheres-of-power",
            tags: [],
          },
          {
            type: "sphere",
            id: "blood",
            system: "power",
            name: "Blood",
            icon: "blood",
            sourceBook: "ultimate-spheres-of-power",
            tags: [],
          },
        ],
      },
    ]);

    const sphereMap = store.of<SphereEntry>("sphere");
    const talentMap = store.of<TalentEntry>("talent");
    const origAlteration = sphereMap.get(
      systemIdKey("power", "alteration-sop"),
    );
    const origBlood = sphereMap.get(systemIdKey("power", "blood-tbsh"));
    const origTalent = talentMap.get(systemIdKey("power", "size-change"));

    expect(origAlteration?.canonicalId).toBe("alteration");
    expect(origBlood?.canonicalId).toBe("blood");
    expect(origTalent?.sphere).toBe("alteration-sop");
    expect(origTalent?.canonicalSphere).toBe("alteration");

    const tagMap = new Map();
    injectSphereTags(sphereMap, tagMap);
    expect([...tagMap.keys()].sort()).toEqual([
      "alteration-sphere",
      "blood-sphere",
    ]);
    expect(tagMap.has("alteration-sop-sphere")).toBe(false);
    expect(tagMap.has("blood-tbsh-sphere")).toBe(false);
  });
});

describe("fetchBookCollections", () => {
  it("preserves the failing book slug when a collection loader rejects", async () => {
    await expect(
      fetchBookCollections(["healthy-book", "broken-book"], async (slug) => {
        if (slug === "broken-book") throw new Error("invalid frontmatter");
        return [];
      }),
    ).rejects.toThrow(
      'Failed to load content collection "broken-book": invalid frontmatter',
    );
  });
});
