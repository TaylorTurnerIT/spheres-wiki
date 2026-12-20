import { readFileSync } from "node:fs";
import path from "node:path";
import type {
  CoreBaseEntry,
  CoreBookMeta,
  CoreEntryStore,
  CoreTagEntry,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { DEFAULT_ENTRY_POLICY } from "@spheres-wiki/core/contracts/entryPolicy";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import { exportTraditionMarkdown } from "@spheres-wiki/spheres/castingTraditions/export";
import type { TraditionRulesConfig } from "@spheres-wiki/spheres/castingTraditions/rules";
import { buildTraditionShareUrl } from "@spheres-wiki/spheres/castingTraditions/shareLink";
import {
  buildCamDisabledTooltip,
  buildTraditionSummaryRows,
  parseTraditionRulesConfig,
} from "@spheres-wiki/spheres/castingTraditions/traditionBuilderClient";
import {
  assembleSphereOverview,
  buildRenderedSphereDrawbacksCore,
  buildSphereStaticPaths,
  buildSphereToc,
} from "@spheres-wiki/spheres/lib/spherePageRoutes";
import type {
  SphereEntryLike,
  SphereFeatLike,
  TalentEntryLike,
} from "@spheres-wiki/spheres/lib/sphereTypes";
import {
  buildTalentStaticPaths,
  resolveTalentRouteSpheres,
} from "@spheres-wiki/spheres/lib/talentPageRoutes";
import { describe, expect, it } from "vitest";

function makeStore(input: {
  books?: CoreBookMeta[];
  tags?: CoreTagEntry[];
  spheres?: SphereEntryLike[];
  talents?: TalentEntryLike[];
  feats?: SphereFeatLike[];
  drawbacks?: CoreBaseEntry[];
  rawEntries?: RawCollectionEntry[];
  patchBooks?: Record<string, string[]>;
}): CoreEntryStore {
  const books = new Map((input.books ?? []).map((b) => [b.slug, b]));
  const tags = new Map((input.tags ?? []).map((t) => [t.id, t]));
  const byType = new Map<string, Map<string, CoreBaseEntry>>([
    [
      "sphere",
      new Map(
        (input.spheres ?? []).map((e) => [systemIdKey(e.system, e.id), e]),
      ),
    ],
    [
      "talent",
      new Map(
        (input.talents ?? []).map((e) => [systemIdKey(e.system, e.id), e]),
      ),
    ],
    [
      "feat",
      new Map((input.feats ?? []).map((e) => [systemIdKey(e.system, e.id), e])),
    ],
    [
      "drawback",
      new Map(
        (input.drawbacks ?? []).map((e) => [
          systemIdKey(e.system ?? "", e.id),
          e,
        ]),
      ),
    ],
  ]);
  const rawEntries = new Map(
    (input.rawEntries ?? []).map((r) => [r.id, r] as const),
  );
  const patchMap = new Map(
    Object.entries(input.patchBooks ?? {}).map(([k, v]) => [k, v]),
  );

  return {
    books,
    tags,
    rawEntries,
    entrySourceBook: new Map(),
    entryPatchSourceBooks: patchMap,
    of<T extends CoreBaseEntry = CoreBaseEntry>(type: string) {
      return (byType.get(type) ?? new Map()) as ReadonlyMap<string, T>;
    },
    get<T extends CoreBaseEntry = CoreBaseEntry>(
      type: string,
      system: string | undefined,
      id: string,
    ) {
      return byType.get(type)?.get(systemIdKey(system ?? "", id)) as
        | T
        | undefined;
    },
    *values<T extends CoreBaseEntry = CoreBaseEntry>(type: string) {
      const m = byType.get(type);
      if (m) yield* m.values() as IterableIterator<T>;
    },
    hasType: (type: string) => byType.has(type),
    types: () => [...byType.keys()],
    sourceBookOf: () => undefined,
    patchBooksOf: (type, system, id) =>
      patchMap.get(contentEntryKey(type, system, id)) ?? [],
    rawEntryOf: (type, system, id) =>
      rawEntries.get(contentEntryKey(type, system, id)),
    urlOf: () => null,
  };
}

function mustFind<T>(items: readonly T[], pred: (item: T) => boolean): T {
  const found = items.find(pred);
  if (!found) throw new Error("Expected matching item in test fixture");
  return found;
}

describe("spherePageRoutes (ruleset-agnostic)", () => {
  const books: CoreBookMeta[] = [
    {
      slug: "spheres-5e",
      title: "Spheres of Power 5e",
      publisher: "Drop Dead Studios",
      publishedDate: "2021-01-01",
    },
  ];
  const spheres: SphereEntryLike[] = [
    {
      type: "sphere",
      id: "destruction",
      name: "Destruction",
      system: "power",
      icon: "destruction",
      sourceBook: "spheres-5e",
      tags: [],
      sectionDefinitions: [
        {
          label: "Talents",
          categories: [{ label: "Blast Type", tags: ["blast-type"] }],
        },
      ],
    },
    {
      type: "sphere",
      id: "nature",
      name: "Nature",
      system: "power",
      icon: "nature",
      sourceBook: "spheres-5e",
      tags: [],
    },
  ];
  const talents: TalentEntryLike[] = [
    {
      type: "talent",
      id: "destructive-blast",
      name: "Destructive Blast",
      system: "power",
      sphere: "destruction",
      tier: "base",
      sourceBook: "spheres-5e",
      tags: [],
    },
    {
      type: "talent",
      id: "fire-blast",
      name: "Fire Blast",
      system: "power",
      sphere: "destruction",
      tier: "basic",
      sourceBook: "spheres-5e",
      tags: ["blast-type"],
    },
    {
      type: "talent",
      id: "wild-blast",
      name: "Wild Blast",
      system: "power",
      sphere: "destruction",
      dualSphere: "nature",
      tier: "advanced",
      sourceBook: "spheres-5e",
      tags: [],
    },
  ];
  const feats: SphereFeatLike[] = [
    {
      type: "feat",
      id: "universal-blast-feat",
      name: "Universal Blast Feat",
      system: "power",
      sphere: "destruction",
      dualSphere: "any",
      sourceBook: "spheres-5e",
      tags: [],
    },
  ];
  const rawEntries: RawCollectionEntry[] = [
    {
      id: contentEntryKey("sphere", "power", "destruction"),
      body: "Overview text.",
      digest: "d-sphere",
      data: { description: "Wield raw destructive energy" },
    },
    {
      id: contentEntryKey("talent", "power", "fire-blast"),
      body: "Deals fire damage.",
      digest: "d-fire",
      data: {},
    },
  ];

  it("builds static paths with DEFAULT_ENTRY_POLICY and zero edition/archetype callbacks", () => {
    const store = makeStore({ books, spheres, talents, feats, rawEntries });
    const paths = buildSphereStaticPaths({
      store,
      systems: ["power"],
    });

    expect(paths).toHaveLength(2);
    const destruction = mustFind(
      paths,
      (p) => p.params.sphere === "destruction",
    );
    expect(destruction.props.base.map((t) => t.id)).toEqual([
      "destructive-blast",
    ]);
    expect(destruction.props.allTalents.map((t) => t.id)).toEqual([
      "destructive-blast",
      "fire-blast",
      "wild-blast",
    ]);
    expect(destruction.props.feats.map((f) => f.id)).toEqual([
      "universal-blast-feat",
    ]);
    expect(destruction.props.sections[0].categories[0].entries).toEqual([
      { id: "fire-blast", type: "talent" },
    ]);
    expect(destruction.props.dualSpheres.map((d) => d.id)).toEqual(["nature"]);
    expect(destruction.props.sphereDrawbacks).toEqual([]);
    expect(destruction.props.associatedArchetypes).toEqual([]);
    expect(destruction.props.superseded.sphere).toBe(false);
    expect(destruction.cacheKey).toBeUndefined();

    // Universal dualSphere: "any" feat also appears on Nature
    const nature = mustFind(paths, (p) => p.params.sphere === "nature");
    expect(nature.props.allTalents.map((t) => t.id)).toEqual(["wild-blast"]);
    expect(nature.props.feats.map((f) => f.id)).toEqual([
      "universal-blast-feat",
    ]);
  });

  it("applies injected editionHooks, superseded isolation on replaced spheres, drawbacks, and archetypes", () => {
    const store = makeStore({
      books,
      spheres,
      talents,
      feats,
      rawEntries,
      drawbacks: [
        {
          type: "drawback",
          id: "focused-blast",
          name: "Focused Blast",
          system: "power",
          sourceBook: "spheres-5e",
          tags: [],
        },
      ],
    });

    const paths = buildSphereStaticPaths({
      store,
      systems: ["power"],
      entryPolicy: DEFAULT_ENTRY_POLICY,
      editionHooks: {
        getEdition: (s) => ({ currentEdition: "ultimate", sphere: s.id }),
        isSphereSuperseded: (s) => s.id === "destruction",
        supersededSphereIds: new Set(["destruction"]),
        supersededTalents: new Set(["power:fire-blast"]),
        supersededFeats: new Set(["power:universal-blast-feat"]),
        supersededDrawbacks: new Set(["power:focused-blast"]),
        isEntryCompatible: (entryEdition) => entryEdition !== "original",
        cacheKeyOf: (digest) => (digest ? `ck-${digest}` : undefined),
      },
      collectDrawbacks: ({ sphere }) =>
        sphere.id === "destruction"
          ? [...store.values<CoreBaseEntry>("drawback")]
          : [],
      collectAssociatedArchetypes: ({ sphere }) =>
        sphere.id === "destruction"
          ? [
              {
                id: "blaster",
                name: "Blaster",
                href: "/power/classes/mage/blaster/",
                classId: "mage",
                className: "Mage",
                system: "power",
                systemLabel: "Power",
                systemCssKey: "power",
              },
            ]
          : [],
    });

    const destruction = mustFind(
      paths,
      (p) => p.params.sphere === "destruction",
    );
    // On own replaced sphere page, child supersession sets are cleared
    expect(destruction.props.superseded.sphere).toBe(true);
    expect(destruction.props.superseded.talents.size).toBe(0);
    expect(destruction.props.superseded.feats.size).toBe(0);
    expect(destruction.props.superseded.drawbacks.size).toBe(0);
    expect(destruction.props.sphereDrawbacks).toHaveLength(1);
    expect(destruction.props.associatedArchetypes).toHaveLength(1);
    expect(destruction.cacheKey).toBe("ck-d-sphere:d-fire");

    const nature = mustFind(paths, (p) => p.params.sphere === "nature");
    expect(nature.props.superseded.sphere).toBe(false);
    expect(nature.props.superseded.talents.has("power:fire-blast")).toBe(true);
    expect(
      nature.props.superseded.feats.has("power:universal-blast-feat"),
    ).toBe(true);
  });

  it("interleaves overview markers, deduplicates heading IDs, and appends unmarked base abilities", () => {
    const base = [
      { id: "blast", name: "Blast" },
      { id: "shape", name: "Shape" },
    ];
    const { overviewItems, overviewSub } = assembleSphereOverview({
      rawSegments: [
        { type: "markdown", text: "## Overview\n\nIntro" },
        { type: "base-ability", id: "blast" },
      ],
      markdownHtmlList: ['<h2 id="overview">Overview</h2><p>Intro</p>'],
      segmentHeadings: [[{ id: "overview", label: "Overview", depth: 2 }]],
      base,
      reservedSlugs: new Set(["overview", "blast", "shape"]),
      findBaseAbility: (list, id) => list.find((t) => t.id === id),
      buildBaseAbilityItem: (t) => ({
        kind: "base-ability",
        id: t.id,
        name: t.name,
        href: `/power/destruction/${t.id}/`,
        tagIds: ["talent", "base"],
        Content: null,
      }),
    });

    expect(overviewSub).toEqual([
      { id: "overview-2", label: "Overview" },
      { id: "blast", label: "Blast" },
      { id: "shape", label: "Shape" },
    ]);
    expect(overviewItems[0]).toEqual({
      kind: "markdown",
      html: '<h2 id="overview-2">Overview</h2><p>Intro</p>',
    });
    expect(overviewItems).toHaveLength(3);
  });

  it("builds rendered drawbacks and TOC with related groups cleanly", () => {
    const bookMap = new Map(books.map((b) => [b.slug, b]));
    const tagMap = new Map<string, CoreTagEntry>();
    const drawbacks: CoreBaseEntry[] = [
      {
        type: "drawback",
        id: "db-1",
        name: "Drawback One",
        system: "power",
        sourceBook: "spheres-5e",
        tags: [],
      },
      {
        type: "drawback",
        id: "db-explicit",
        name: "Drawback Explicit",
        system: "power",
        sourceBook: "spheres-5e",
        summary: "Explicit drawback summary.",
        tags: [],
      },
    ];
    const renderedDrawbacks = buildRenderedSphereDrawbacksCore({
      drawbacks,
      drawbackContentMap: new Map([
        ["db-1", "Comp"],
        ["db-explicit", "Comp2"],
      ]),
      drawbackBodyMap: new Map([
        ["db-1", "Short summary line."],
        ["db-explicit", "Fallback body sentence."],
      ]),
      bookMetaMap: bookMap,
      tagMap,
    });
    expect(renderedDrawbacks).toHaveLength(2);
    expect(renderedDrawbacks[0].anchorId).toBe("drawback-db-1");
    expect(renderedDrawbacks[0].href).toBe(
      "/power/casting-traditions/drawbacks/db-1/",
    );
    expect(renderedDrawbacks[0].summary).toBe("Short summary line.");
    expect(renderedDrawbacks[1].summary).toBe("Explicit drawback summary.");

    const { overview, groups } = buildSphereToc({
      overviewSub: [{ id: "blast", label: "Blast" }],
      sections: [
        {
          label: "Talents",
          id: "talents",
          categories: [
            {
              label: "Basic",
              id: "basic",
              entries: [{ id: "fire-blast", type: "talent" }],
            },
          ],
        },
      ],
      talentById: new Map([["fire-blast", { name: "Fire Blast" }]]),
      featById: new Map(),
      renderedDrawbacks,
      dualSpheres: [
        { id: "nature", name: "Nature", icon: "nature", entries: [] },
      ],
      associatedArchetypes: [
        {
          id: "arc",
          name: "Arc",
          href: "/power/classes/mage/arc/",
          classId: "mage",
          className: "Mage",
          system: "power",
          systemLabel: "Power",
          systemCssKey: "power",
        },
      ],
    });

    expect(overview.sub).toEqual([{ id: "blast", label: "Blast" }]);
    expect(groups.map((g) => g.label)).toEqual(["Talents", "Related"]);
    expect(groups[1].categories.map((c) => c.id)).toEqual([
      "sphere-drawbacks",
      "dual-spheres",
      "associated-archetypes",
    ]);
  });
});

describe("talentPageRoutes (ruleset-agnostic)", () => {
  const spheres: SphereEntryLike[] = [
    {
      type: "sphere",
      id: "alteration",
      name: "Alteration",
      system: "power",
      icon: "alteration",
      sourceBook: "b1",
      tags: [],
    },
    {
      type: "sphere",
      id: "nature",
      name: "Nature",
      system: "power",
      icon: "nature",
      sourceBook: "b1",
      tags: [],
    },
    {
      type: "sphere",
      id: "barrage",
      name: "Barrage",
      system: "might",
      icon: "barrage",
      sourceBook: "b1",
      tags: [],
    },
  ];
  const talents: TalentEntryLike[] = [
    {
      type: "talent",
      id: "animalistic-form",
      name: "Animalistic Form",
      system: "power",
      sphere: "alteration",
      dualSphere: "nature",
      tier: "basic",
      sourceBook: "b1",
      tags: [],
    },
    {
      type: "talent",
      id: "any-talent",
      name: "Any Talent",
      system: "power",
      sphere: "alteration",
      dualSphere: "any",
      tier: "advanced",
      sourceBook: "b1",
      tags: [],
    },
  ];

  it("resolves single, named-dual, and universal-dual talent routes", () => {
    const store = makeStore({
      books: [
        {
          slug: "b1",
          title: "Book 1",
          publisher: "DDS",
          publishedDate: "2020-01-01",
        },
      ],
      spheres,
      talents,
    });
    const paths = buildTalentStaticPaths({
      store,
      systems: ["power", "might"],
      getEdition: (t, s) => `${t.id}@${s.id}`,
      isSuperseded: (t) => t.id === "any-talent",
      cacheKeyOf: (_c, ed): Record<string, string> =>
        ed ? { cacheKey: String(ed) } : {},
    });

    // animalistic-form -> alteration & nature; any-talent -> alteration & nature (power only, not might)
    expect(paths).toHaveLength(4);
    const onAlteration = mustFind(
      paths,
      (p) =>
        p.params.talent === "animalistic-form" &&
        p.params.sphere === "alteration",
    );
    expect(onAlteration.props.dualSphere?.id).toBe("nature");
    expect(onAlteration.cacheKey).toBe("animalistic-form@alteration");

    const onNature = mustFind(
      paths,
      (p) =>
        p.params.talent === "animalistic-form" && p.params.sphere === "nature",
    );
    expect(onNature.props.dualSphere?.id).toBe("alteration");

    const anyOnNature = mustFind(
      paths,
      (p) => p.params.talent === "any-talent" && p.params.sphere === "nature",
    );
    expect(anyOnNature.props.dualSphere?.id).toBe("alteration");
    expect(anyOnNature.props.supersededByPolished).toBe(true);

    expect(
      resolveTalentRouteSpheres(
        talents[0],
        spheres,
        new Map(spheres.map((s) => [systemIdKey(s.system, s.id), s])),
      ).map((s) => s.id),
    ).toEqual(["alteration", "nature"]);
  });
});

describe("TraditionBuilder parameterization & ruleset isolation", () => {
  it("parses valid TraditionRulesConfig JSON and rejects invalid payloads", () => {
    expect(parseTraditionRulesConfig(undefined)).toBeUndefined();
    expect(parseTraditionRulesConfig("not-json")).toBeUndefined();
    expect(parseTraditionRulesConfig("[]")).toBeUndefined();
    expect(parseTraditionRulesConfig("{}")).toBeUndefined();

    const parsed = parseTraditionRulesConfig(
      JSON.stringify({
        defaultCamOptions: ["int", "cha", "bogus"],
        bonusSpellPointFormulas: { 1: "+1 SP", 2: "+2 SP" },
        maxBonusSpellPointTier: 2.9,
      }),
    );
    expect(parsed).toEqual({
      defaultCamOptions: ["int", "cha"],
      bonusSpellPointFormulas: { 1: "+1 SP", 2: "+2 SP" },
      maxBonusSpellPointTier: 2,
    });
  });

  it("formats CAM disabled tooltip and summary rows for PF1e and 5e configs", () => {
    expect(buildCamDisabledTooltip()).toContain(
      "Intelligence, Wisdom, or Charisma",
    );
    expect(
      buildCamDisabledTooltip({ defaultCamOptions: ["int", "wis", "cha"] }),
    ).toContain("Intelligence, Wisdom, or Charisma");
    expect(
      buildCamDisabledTooltip({ defaultCamOptions: ["int", "cha"] }),
    ).toContain("Intelligence or Charisma");
    expect(buildCamDisabledTooltip({ defaultCamOptions: ["cha"] })).toContain(
      "from Charisma.",
    );

    const rows = buildTraditionSummaryRows({
      gdv: 4,
      rawGdv: 2,
      manualGDV: 2,
      slots: 2,
      rawSlots: 1,
      manualBoonSlots: 1,
      unspent: 2,
      spBonus: "+2 SP at 1st",
      selCam: "cha",
      camOverride: true,
    });
    expect(rows).toEqual([
      "<strong>General Drawback Value:</strong> 4 (base: 2 + GM: 2)",
      "<strong>Available Boon Slots:</strong> 2 (base: 1 + GM: 1)",
      "<strong>Bonus Spell Points:</strong> +2 SP at 1st",
      "<strong>Casting Ability Modifier:</strong> CHA (GM Override)",
    ]);
  });

  it("supports custom TraditionRulesConfig in exportTraditionMarkdown and custom sharePath in buildTraditionShareUrl", () => {
    const customRules: TraditionRulesConfig = {
      bonusSpellPointFormulas: { 2: "+2 SP (5e)" },
      maxBonusSpellPointTier: 2,
    };
    const md = exportTraditionMarkdown(
      {
        name: "5e Scholar",
        cam: "int",
        drawbacks: [{ id: "verbal-casting" }],
        boons: [],
      },
      {
        drawbacks: [
          {
            type: "drawback",
            id: "verbal-casting",
            name: "Verbal Casting",
            system: "power",
            drawbackKind: "general",
            drawbackValue: 2,
            sourceBook: "5e",
            tags: [],
          },
        ],
        boons: [],
      },
      false,
      customRules,
    );
    expect(md).toContain("**Boons:** +2 SP (5e)");

    expect(
      buildTraditionShareUrl(
        "v1.abc",
        "https://5e.spheres.wiki",
        "/",
        "casting-traditions/share/",
      ),
    ).toBe("https://5e.spheres.wiki/casting-traditions/share/#v1.abc");
  });

  it("keeps extracted Spheres route shells and TraditionBuilder free of @/pf1e/, @spheres-wiki/pf1e, @/spheres/, and @/config/ imports", () => {
    const portableFiles = [
      "packages/spheres/src/lib/sphereMarkers.ts",
      "packages/spheres/src/lib/spherePageRoutes.ts",
      "packages/spheres/src/lib/spherePageViewModel.ts",
      "packages/spheres/src/lib/talentPageRoutes.ts",
      "packages/spheres/src/components/SpherePageShell.astro",
      "packages/spheres/src/castingTraditions/builderCoreHelpers.ts",
      "packages/spheres/src/castingTraditions/TraditionBuilder.astro",
      "packages/spheres/src/castingTraditions/traditionBuilderClient.ts",
    ];
    for (const rel of portableFiles) {
      const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(src, `${rel} must not import @/pf1e/`).not.toMatch(
        /from\s+["']@\/pf1e\//,
      );
      expect(src, `${rel} must not import @spheres-wiki/pf1e`).not.toMatch(
        /from\s+["']@spheres-wiki\/pf1e/,
      );
      expect(src, `${rel} must not import @/spheres/`).not.toMatch(
        /from\s+["']@\/spheres\//,
      );
      expect(src, `${rel} must not import @/config/`).not.toMatch(
        /from\s+["']@\/config\//,
      );
    }
  });
});
