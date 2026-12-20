import type {
  CoreBookMeta,
  CoreTagEntry,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import type { EntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import type { CoreArticleEntry } from "@spheres-wiki/core/types";
import type { ClassProgressionProvider } from "@spheres-wiki/pf1e/contracts/classProgression";
import {
  buildPf1eArchetypeStaticPaths,
  preparePf1eArchetypeRenderData,
} from "@spheres-wiki/pf1e/lib/archetypePageRoutes";
import {
  buildPf1eClassStaticPaths,
  preparePf1eClassRenderData,
} from "@spheres-wiki/pf1e/lib/classPageRoutes";
import {
  buildPf1eClassTraitStaticPaths,
  buildPf1eFeatStaticPaths,
  buildPf1eMagicItemStaticPaths,
} from "@spheres-wiki/pf1e/lib/entryDetailRoutes";
import type {
  Pf1eArchetypeEntry,
  Pf1eArchetypeFeatureEntry,
  Pf1eClassEntry,
  Pf1eClassFeatureEntry,
  Pf1eClassTraitEntry,
  Pf1eFeatEntry,
  Pf1eMagicItemEntry,
} from "@spheres-wiki/pf1e/types";
import { describe, expect, it, vi } from "vitest";

const books = new Map<string, CoreBookMeta>([
  [
    "core-book",
    {
      slug: "core-book",
      title: "Core Rulebook",
      publisher: "Partner Press",
      publishedDate: "2024-01-01",
      edition: "ultimate",
    },
  ],
  [
    "might-book",
    {
      slug: "might-book",
      title: "Might Handbook",
      publisher: "Partner Press",
      publishedDate: "2024-03-01",
    },
  ],
]);

const tags = new Map<string, CoreTagEntry>([
  [
    "combat",
    {
      type: "tag",
      id: "combat",
      label: "Combat",
      description: "Combat feats",
      sourceBook: "might-book",
      priority: 10,
      featCategory: true,
    },
  ],
  [
    "class-trait",
    {
      type: "tag",
      id: "class-trait",
      label: "Class Trait",
      description: "Class trait",
      sourceBook: "core-book",
      priority: 5,
    },
  ],
  [
    "feat",
    {
      type: "tag",
      id: "feat",
      label: "Feat",
      description: "Feat",
      sourceBook: "might-book",
      priority: 1,
    },
  ],
]);

const testPolicy: EntryPolicy = {
  classifyProvenance(input) {
    return input.superseded ? "superseded" : (input.entryEdition ?? "");
  },
  classifyChildProvenance(input) {
    return input.superseded ? "superseded" : (input.entryEdition ?? "");
  },
  resolveEntryEdition(input) {
    return input.entryEdition ?? input.sourceBook?.edition;
  },
};

describe("PF1e route shell helpers", () => {
  it("builds static paths and render data for routable PF1e/Spheres class pages", async () => {
    const incanter: Pf1eClassEntry = {
      type: "class",
      id: "incanter",
      name: "Incanter",
      subtitle: "Master of Magic",
      system: "power",
      sourceBook: "core-book",
      tags: [],
      maxLevel: 2,
      hitDie: 6,
      babProgression: "half",
      fortSaveProgression: "poor",
      refSaveProgression: "poor",
      willSaveProgression: "good",
      casterTier: "high",
    };
    const fighter: Pf1eClassEntry = {
      type: "class",
      id: "fighter",
      name: "Fighter",
      system: "pf1e",
      sourceBook: "might-book",
      tags: [],
    };
    const feature: Pf1eClassFeatureEntry = {
      type: "class-feature",
      id: "incanter-specialization",
      name: "Sphere Specialization",
      system: "power",
      className: "incanter",
      level: 1,
      sourceBook: "core-book",
      tags: [],
    };
    const trait: Pf1eClassTraitEntry = {
      type: "class-trait",
      id: "alteration-spec",
      name: "Alteration Specialist",
      system: "power",
      className: "incanter",
      featureId: "incanter-specialization",
      requires: "1st level",
      sourceBook: "core-book",
      tags: [],
    };
    const archetype: Pf1eArchetypeEntry = {
      type: "archetype",
      id: "wild-incanter",
      name: "Wild Incanter",
      system: "power",
      className: "incanter",
      sourceBook: "core-book",
      tags: [],
    };
    const archetypeFeature: Pf1eArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "wild-surge",
      name: "Wild Surge",
      system: "power",
      archetypeId: "wild-incanter",
      level: 1,
      replaces: ["incanter-specialization"],
      sourceBook: "core-book",
      tags: [],
    };
    const acfFeature: Pf1eArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "focused-casting",
      name: "Focused Casting",
      system: "power",
      archetypeId: "incanter-alternate-class-features",
      level: 1,
      replaces: ["incanter-specialization"],
      isAlternateClassFeature: true,
      sourceBook: "core-book",
      tags: [],
    };
    const fcbArticle: CoreArticleEntry = {
      type: "article",
      id: "incanter-fcbs",
      name: "Incanter FCBs",
      system: "power",
      sourceBook: "core-book",
      tags: [],
    };

    const rawEntries = new Map<string, RawCollectionEntry>([
      [
        contentEntryKey("class", "power", "incanter"),
        {
          id: "incanter",
          digest: "cls-digest",
          body: "Class overview.",
          data: {},
        },
      ],
      [
        contentEntryKey("class-feature", "power", "incanter-specialization"),
        {
          id: "incanter-specialization",
          digest: "feat-digest",
          body: "Choose a sphere.",
          data: {},
        },
      ],
      [
        contentEntryKey("class-trait", "power", "alteration-spec"),
        {
          id: "alteration-spec",
          digest: "trait-digest",
          body: "Gain +1 CL.",
          data: {},
        },
      ],
      [
        contentEntryKey("archetype", "power", "wild-incanter"),
        {
          id: "wild-incanter",
          digest: "arc-digest",
          body: "Wild magic archetype.",
          data: {},
        },
      ],
      [
        contentEntryKey("archetype-feature", "power", "wild-surge"),
        { id: "wild-surge", digest: "af-digest", body: "Surge.", data: {} },
      ],
      [
        contentEntryKey("archetype-feature", "power", "focused-casting"),
        {
          id: "focused-casting",
          digest: "acf-digest",
          body: "Focused body.",
          data: {},
        },
      ],
      [
        contentEntryKey("article", "power", "incanter-fcbs"),
        {
          id: "incanter-fcbs",
          digest: "fcb-digest",
          body: "**Human:** +1/6 talent.",
          data: {},
        },
      ],
    ]);

    const paths = buildPf1eClassStaticPaths({
      classMap: new Map([
        [systemIdKey("power", "incanter"), incanter],
        [systemIdKey("pf1e", "fighter"), fighter],
      ]),
      classFeatureMap: new Map([
        [systemIdKey("power", "incanter-specialization"), feature],
      ]),
      classTraitMap: new Map([
        [systemIdKey("power", "alteration-spec"), trait],
      ]),
      archetypeMap: new Map([
        [systemIdKey("power", "wild-incanter"), archetype],
      ]),
      archetypeFeatureMap: new Map([
        [systemIdKey("power", "wild-surge"), archetypeFeature],
        [systemIdKey("power", "focused-casting"), acfFeature],
      ]),
      articleMap: new Map([
        [systemIdKey("power", "incanter-fcbs"), fcbArticle],
      ]),
      bookMetaMap: books,
      tagMap: tags,
      entryPatchSourceBooks: new Map([
        [contentEntryKey("class", "power", "incanter"), ["might-book"]],
      ]),
      allCollEntries: rawEntries,
      entryPolicy: testPolicy,
      editionHooks: {
        buildClassEdition: () => ({
          getEdition: () => ({ currentEdition: "ultimate" }),
          isSuperseded: () => false,
        }),
        getSupersededTraitIds: () => new Set(),
        getSupersededArchetypeIds: () => new Set(),
        cacheKey: (collEntry) => ({
          cacheKey: `${collEntry?.digest}:custom`,
        }),
      },
    });

    // Carrier system `pf1e` is skipped; only routable `power` class emits a path.
    expect(paths).toHaveLength(1);
    const route = paths[0];
    expect(route.params).toEqual({ system: "power", class: "incanter" });
    expect((route as { cacheKey?: string }).cacheKey).toContain("cls-digest");
    expect(route.props.patchBooks).toEqual(["might-book"]);
    expect(route.props.favoredClassBonuses).toHaveLength(1);
    expect(route.props.archetypes).toHaveLength(2);
    expect(route.props.archetypes[0].kind).toBe("archetype");
    const acfOption = route.props.archetypes[1];
    expect(acfOption.kind).toBe("acf");
    if (acfOption.kind === "acf") {
      expect(acfOption.description).toBe("Replaces: Sphere Specialization");
    }

    const progressionProvider: ClassProgressionProvider = {
      getProgression: () => ({
        headers: ["Caster Level"],
        tooltips: [{ id: "cl-tip", text: "Caster level" }],
        cellsAtLevel: (lvl) => [`${lvl}`],
      }),
    };
    const StubContent = () => null;
    const renderData = await preparePf1eClassRenderData(
      { ...route.props, system: "power" },
      {
        renderEntryContent: vi.fn().mockResolvedValue(StubContent),
        renderEmbeddedBody: vi.fn().mockResolvedValue({ Content: StubContent }),
        progressionProvider,
        entryPolicy: testPolicy,
        articleHrefOf: (a) => `/power/articles/${a.id}/`,
        urlFn: (p) => `/base${p}`,
      },
    );

    expect(renderData.pageTitle).toBe("Incanter — Spheres of Power Wiki");
    expect(renderData.pageDescription).toContain("Master of Magic");
    expect(renderData.crumbs).toEqual([
      { label: "Home", href: "/base/" },
      { label: "Spheres of Power", href: "/base/power/" },
      { label: "Incanter" },
    ]);
    expect(renderData.allHeaders).toContain("Caster Level");
    expect(renderData.tableRows).toHaveLength(2);
    expect(renderData.tableRows[0].cells.at(-1)).toBe("1");
    expect(renderData.hasArchetypes).toBe(true);
    expect(renderData.hasFcb).toBe(true);
    expect(renderData.archetypeOptions.map((o) => o.id)).toEqual([
      "wild-incanter",
      "focused-casting",
    ]);
    expect(renderData.archetypeFeatureHrefs.get("focused-casting")).toBe(
      "/base/power/classes/incanter/alternate-class-features/focused-casting/",
    );
    expect(
      renderData.renderedArchetypeFeatures.map((r) => r.feature.id),
    ).toEqual(["focused-casting", "wild-surge"]);
    expect(renderData.tocGroups.map((g) => g.label)).toEqual([
      "Progression",
      "Class Features",
      "Class Options",
    ]);
  });

  it("escapes customSaveRows and extraRowData HTML while keeping provider HTML and accepts pre-parsed classTable objects", async () => {
    const cls: Pf1eClassEntry = {
      type: "class",
      id: "hacker",
      name: "Hacker",
      system: "might",
      sourceBook: "might-book",
      tags: [],
      maxLevel: 1,
      babProgression: "3/4",
      classTable: {
        extraHeaders: ["Notes"],
        specialSource: {},
        extraRowData: { 1: ['<img src=x onerror="alert(1)">'] },
        customSaveHeaders: ["Good", "Poor"],
        customSaveRows: { 1: ["<b>+2</b>", "+0 & <1>"] },
      },
    };
    const renderData = await preparePf1eClassRenderData(
      {
        system: "might",
        cls,
        classCollEntry: undefined,
        featureEntries: [],
        featureCollEntries: new Map(),
        traitEntries: [],
        traitCollEntries: new Map(),
        sourceBook: books.get("might-book"),
        archetypes: [],
        archetypeFeatures: [],
        archetypeFeatureCollEntries: new Map(),
        archetypeCollEntries: new Map(),
        tagMap: tags,
        bookMetaMap: books,
        patchBooks: [],
        superseded: { cls: false, traits: new Set(), archetypes: new Set() },
        favoredClassBonuses: [],
      },
      {
        renderEntryContent: vi.fn().mockResolvedValue(null),
        renderEmbeddedBody: vi.fn().mockResolvedValue({ Content: null }),
        progressionProvider: {
          getProgression: () => ({
            headers: ["Custom"],
            tooltips: [],
            cellsAtLevel: () => ['<span class="tt">ok</span>'],
          }),
        },
        entryPolicy: testPolicy,
        urlFn: (p) => p,
      },
    );

    expect(renderData.allHeaders).toEqual([
      "Level",
      "Base Attack Bonus",
      "Good",
      "Poor",
      "Special",
      "Custom",
      "Notes",
    ]);
    expect(renderData.tableRows[0].cells[2]).toBe("&lt;b&gt;+2&lt;/b&gt;");
    expect(renderData.tableRows[0].cells[3]).toBe("+0 &amp; &lt;1&gt;");
    expect(renderData.tableRows[0].cells[5]).toBe('<span class="tt">ok</span>');
    expect(renderData.tableRows[0].cells[6]).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    );
  });

  it("builds static paths and render data for archetype pages including pf1e carrier classes", async () => {
    const fighter: Pf1eClassEntry = {
      type: "class",
      id: "fighter",
      name: "Fighter",
      system: "pf1e",
      sourceBook: "might-book",
      tags: [],
    };
    const archetype: Pf1eArchetypeEntry = {
      type: "archetype",
      id: "runic-fighter",
      name: "Runic Fighter",
      system: "might",
      className: "fighter",
      compatibleWith: ["shield-fighter"],
      associatedTraits: ["runic-stance"],
      associatedFeats: ["runic-strike"],
      sourceBook: "might-book",
      tags: [],
    };
    const partner: Pf1eArchetypeEntry = {
      type: "archetype",
      id: "shield-fighter",
      name: "Shield Fighter",
      system: "might",
      className: "fighter",
      sourceBook: "might-book",
      tags: [],
    };
    const arcFeature: Pf1eArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "rune-mastery",
      name: "Rune Mastery",
      system: "might",
      archetypeId: "runic-fighter",
      level: 2,
      replaces: ["armor-training"],
      sourceBook: "might-book",
      tags: [],
    };
    const trait: Pf1eClassTraitEntry = {
      type: "class-trait",
      id: "runic-stance",
      name: "Runic Stance",
      system: "might",
      className: "fighter",
      featureId: "fighter-talents",
      requires: "Fighter 2",
      sourceBook: "might-book",
      tags: [],
    };
    const feat: Pf1eFeatEntry = {
      type: "feat",
      id: "runic-strike",
      name: "Runic Strike",
      system: "might",
      category: "combat",
      sourceBook: "might-book",
      tags: ["combat"],
    };

    const rawEntries = new Map<string, RawCollectionEntry>([
      [
        contentEntryKey("archetype", "might", "runic-fighter"),
        { id: "runic-fighter", digest: "arc1", body: "Runic.", data: {} },
      ],
      [
        contentEntryKey("archetype", "might", "shield-fighter"),
        { id: "shield-fighter", digest: "arc2", body: "Shield.", data: {} },
      ],
      [
        contentEntryKey("archetype-feature", "might", "rune-mastery"),
        { id: "rune-mastery", digest: "af1", body: "Gain runes.", data: {} },
      ],
      [
        contentEntryKey("class-trait", "might", "runic-stance"),
        { id: "runic-stance", digest: "t1", body: "Stance.", data: {} },
      ],
      [
        contentEntryKey("feat", "might", "runic-strike"),
        { id: "runic-strike", digest: "f1", body: "Strike.", data: {} },
      ],
    ]);

    const paths = buildPf1eArchetypeStaticPaths({
      classMap: new Map([[systemIdKey("pf1e", "fighter"), fighter]]),
      classFeatureMap: new Map(),
      archetypeMap: new Map([
        [systemIdKey("might", "runic-fighter"), archetype],
        [systemIdKey("might", "shield-fighter"), partner],
      ]),
      archetypeFeatureMap: new Map([
        [systemIdKey("might", "rune-mastery"), arcFeature],
      ]),
      classTraitMap: new Map([[systemIdKey("might", "runic-stance"), trait]]),
      featMap: new Map([[systemIdKey("might", "runic-strike"), feat]]),
      bookMetaMap: books,
      tagMap: tags,
      entryPatchSourceBooks: new Map(),
      allCollEntries: rawEntries,
      urlFn: (p) => p,
      entryPolicy: testPolicy,
    });

    expect(paths).toHaveLength(2);
    const runicRoute = paths.find(
      (p) => p.params.archetype === "runic-fighter",
    );
    if (!runicRoute) throw new Error("Expected runic-fighter route");
    expect(runicRoute.params).toEqual({
      system: "might",
      class: "fighter",
      archetype: "runic-fighter",
    });
    expect(runicRoute.props.compatiblePartners).toEqual([
      {
        id: "shield-fighter",
        name: "Shield Fighter",
        href: "/might/classes/fighter/shield-fighter/",
      },
    ]);
    expect(runicRoute.props.associatedTraits.map((t) => t.id)).toEqual([
      "runic-stance",
    ]);
    expect(runicRoute.props.associatedFeats.map((f) => f.id)).toEqual([
      "runic-strike",
    ]);

    const renderData = await preparePf1eArchetypeRenderData(
      { ...runicRoute.props, system: "might" },
      {
        renderEntryContent: vi.fn().mockResolvedValue(null),
        renderEmbeddedBody: vi.fn().mockResolvedValue({
          Content: null,
          bodyHtml: "<p>Body</p>",
        }),
        entryPolicy: testPolicy,
        urlFn: (p) => `/w${p}`,
      },
    );

    expect(renderData.browseClassArchetypesHref).toBe(
      "/w/archetypes/?category=fighter",
    );
    expect(renderData.crumbs).toEqual([
      { label: "Home", href: "/w/" },
      { label: "Spheres of Might", href: "/w/might/" },
      { label: "Fighter" },
      { label: "Runic Fighter" },
    ]);
    expect(renderData.featureCards).toHaveLength(1);
    expect(renderData.traitCards[0].metadata).toEqual({
      Prerequisites: "Fighter 2",
    });
    expect(renderData.featCards[0].href).toBe(
      "/w/might/feats/combat/runic-strike/",
    );
    expect(renderData.hasOutline).toBe(true);
    expect(renderData.associatedTraitsLabel).toBe("Associated Traits");
    expect(renderData.tocGroups.map((g) => g.label)).toEqual([
      "Archetype Features",
      "Associated Traits",
      "Associated Feats",
    ]);

    const customLabelData = await preparePf1eArchetypeRenderData(
      { ...runicRoute.props, system: "might" },
      {
        renderEntryContent: vi.fn().mockResolvedValue(null),
        renderEmbeddedBody: vi.fn().mockResolvedValue({
          Content: null,
          bodyHtml: "<p>Body</p>",
        }),
        entryPolicy: testPolicy,
        associatedTraitsLabel: "Associated Bestial Traits",
        urlFn: (p) => `/w${p}`,
      },
    );
    expect(customLabelData.associatedTraitsLabel).toBe(
      "Associated Bestial Traits",
    );
    expect(customLabelData.tocGroups[1].label).toBe(
      "Associated Bestial Traits",
    );
  });

  it("builds static paths for class traits, feats, and magic items via entryDetailRoutes", () => {
    const cls: Pf1eClassEntry = {
      type: "class",
      id: "shifter",
      name: "Shifter",
      system: "power",
      sourceBook: "core-book",
      tags: [],
    };
    const clsFeature: Pf1eClassFeatureEntry = {
      type: "class-feature",
      id: "shifter-bestial-trait",
      name: "Bestial Trait",
      system: "power",
      className: "shifter",
      level: 1,
      sourceBook: "core-book",
      tags: [],
    };
    const trait: Pf1eClassTraitEntry = {
      type: "class-trait",
      id: "shifter-claws",
      name: "Claws",
      system: "power",
      className: "shifter",
      featureId: "shifter-bestial-trait",
      sourceBook: "core-book",
      tags: [],
    };
    const feat: Pf1eFeatEntry = {
      type: "feat",
      id: "power-attack-sphere",
      name: "Sphere Power Attack",
      system: "might",
      tags: ["combat"],
      sourceBook: "might-book",
    };
    const validItem: Pf1eMagicItemEntry = {
      type: "magic-item",
      id: "staff-of-light",
      name: "Staff of Light",
      system: "power",
      category: "implement",
      sourceBook: "core-book",
      tags: [],
    };
    const unknownSysItem: Pf1eMagicItemEntry = {
      type: "magic-item",
      id: "ignored-item",
      name: "Ignored Item",
      system: "unknown-sys",
      category: "implement",
      sourceBook: "core-book",
      tags: [],
    };

    const rawEntries = new Map<string, RawCollectionEntry>([
      [
        contentEntryKey("class-trait", "power", "shifter-claws"),
        { id: "shifter-claws", digest: "td", data: {} },
      ],
      [
        contentEntryKey("feat", "might", "power-attack-sphere"),
        { id: "power-attack-sphere", digest: "fd", data: {} },
      ],
      [
        contentEntryKey("magic-item", "power", "staff-of-light"),
        { id: "staff-of-light", digest: "md", data: {} },
      ],
    ]);

    const traitPaths = buildPf1eClassTraitStaticPaths({
      classTraitMap: new Map([[systemIdKey("power", "shifter-claws"), trait]]),
      classFeatureMap: new Map([
        [systemIdKey("power", "shifter-bestial-trait"), clsFeature],
      ]),
      classMap: new Map([[systemIdKey("power", "shifter"), cls]]),
      bookMetaMap: books,
      tagMap: tags,
      entryPatchSourceBooks: new Map(),
      allCollEntries: rawEntries,
    });
    expect(traitPaths).toHaveLength(1);
    expect(traitPaths[0].params).toEqual({
      system: "power",
      class: "shifter",
      trait: "shifter-claws",
    });
    expect(traitPaths[0].props.featureId).toBe("shifter-bestial-trait");
    expect(traitPaths[0].props.featureName).toBe("Bestial Trait");

    const featPaths = buildPf1eFeatStaticPaths({
      featMap: new Map([[systemIdKey("might", "power-attack-sphere"), feat]]),
      bookMetaMap: books,
      tagMap: tags,
      entryPatchSourceBooks: new Map(),
      allCollEntries: rawEntries,
      resolveGroup: () => ({ id: "combat", name: "Combat" }),
    });
    expect(featPaths).toHaveLength(1);
    expect(featPaths[0].params).toEqual({
      system: "might",
      category: "combat",
      feat: "power-attack-sphere",
    });
    expect(featPaths[0].props.group).toEqual({ id: "combat", name: "Combat" });

    const itemPaths = buildPf1eMagicItemStaticPaths({
      magicItemMap: new Map([
        [systemIdKey("power", "staff-of-light"), validItem],
        [systemIdKey("unknown-sys", "ignored-item"), unknownSysItem],
      ]),
      bookMetaMap: books,
      tagMap: tags,
      entryPatchSourceBooks: new Map(),
      allCollEntries: rawEntries,
      getCategory: (item) => item.category,
      resolveRulesHref: () => "/power/articles/implements/",
    });
    expect(itemPaths).toHaveLength(1);
    expect(itemPaths[0].params).toEqual({
      system: "power",
      category: "implement",
      item: "staff-of-light",
    });
    expect(itemPaths[0].props.rulesHref).toBe("/power/articles/implements/");
  });
});
