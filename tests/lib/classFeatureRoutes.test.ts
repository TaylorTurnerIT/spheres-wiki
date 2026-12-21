import type { RawCollectionEntry } from "@spheres-wiki/core/contracts/entryPlugin";
import {
  buildArchetypeFeatureEntryLists,
  buildArchetypeFeatureMetadata,
  buildClassFeatureLookups,
  formatBaseFeatureName,
  lookupForClass,
} from "@spheres-wiki/pf1e/lib/archetypeFeatureMeta";
import {
  ACF_ROUTE_SEGMENT,
  acfClassName,
  archetypeFeatureDetailPath,
  classFeatureDetailPath,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import { describe, expect, it, vi } from "vitest";
import {
  buildArchetypeFeatureStaticPaths,
  buildClassFeatureStaticPaths,
} from "../../sites/spheres/src/spheres/lib/classFeatureRoutes";
import {
  ARCHETYPE_FEATURE_PAIRING,
  buildEditionInfo,
  CLASS_FEATURE_PAIRING,
  getEditionInfo,
} from "../../sites/spheres/src/spheres/lib/editionCounterparts";
import { getEntryUrl } from "../../sites/spheres/src/spheres/lib/entryDatabase";
import { assignSystemUniqueIds } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import { renderEntryDetailBody } from "../../sites/spheres/src/spheres/lib/renderBody";
import type {
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  TagEntry,
} from "../../sites/spheres/src/spheres/types";

const books = new Map<string, BookMeta>([
  [
    "ultimate-spheres-of-power",
    {
      slug: "ultimate-spheres-of-power",
      title: "Ultimate Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-01-01",
      edition: "ultimate",
    },
  ],
  [
    "spheres-of-power",
    {
      slug: "spheres-of-power",
      title: "Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original",
    },
  ],
  [
    "spheres-of-might",
    {
      slug: "spheres-of-might",
      title: "Spheres of Might",
      publisher: "Drop Dead Studios",
      publishedDate: "2017-10-01",
    },
  ],
  [
    "handbook-neutral",
    {
      slug: "handbook-neutral",
      title: "Neutral Handbook",
      publisher: "Drop Dead Studios",
      publishedDate: "2018-06-01",
    },
  ],
]);

describe("class-feature and archetype-feature route helpers", () => {
  it("builds canonical route paths for class features, archetype features, and ACFs", () => {
    expect(
      classFeatureDetailPath({
        system: "power",
        className: "shifter",
        id: "shifter-bestial-trait",
      }),
    ).toBe("/power/classes/shifter/features/shifter-bestial-trait/");

    expect(
      archetypeFeatureDetailPath(
        {
          system: "power",
          archetypeId: "martial-elementalist",
          id: "martial-elementalist-combat-training",
        },
        "elementalist",
      ),
    ).toBe(
      "/power/classes/elementalist/martial-elementalist/martial-elementalist-combat-training/",
    );

    expect(
      archetypeFeatureDetailPath(
        {
          system: "might",
          archetypeId: "blacksmith-alternate-class-features",
          id: "skilled-tinkerer",
          isAlternateClassFeature: true,
        },
        "blacksmith",
      ),
    ).toBe(`/might/classes/blacksmith/${ACF_ROUTE_SEGMENT}/skilled-tinkerer/`);

    expect(acfClassName("blacksmith-alternate-class-features")).toBe(
      "blacksmith",
    );
    expect(acfClassName("shifter-sop-alternate-class-features")).toBe(
      "shifter-sop",
    );
    expect(acfClassName("martial-elementalist")).toBeUndefined();
    expect(acfClassName("-alternate-class-features")).toBeUndefined();
  });

  it("formats archetype-feature metadata and clickable Replaces/Alters lists", () => {
    const spheresClass: ClassEntry = {
      type: "class",
      id: "elementalist",
      name: "Elementalist",
      system: "power",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const pf1eClass: ClassEntry = {
      type: "class",
      id: "fighter",
      name: "Fighter",
      system: "pf1e",
      sourceBook: "spheres-of-might",
      tags: [],
    };
    const features: ClassFeatureEntry[] = [
      {
        type: "class-feature",
        id: "elementalist-combat-feat",
        name: "Bonus Combat Feats",
        system: "power",
        className: "elementalist",
        level: [1, 5],
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "class-feature",
        id: "elementalist-energy-aura-su",
        name: "Energy Aura (Su)",
        system: "power",
        className: "elementalist",
        level: 3,
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
    ];

    const lookups = buildClassFeatureLookups(features);
    const elemLookup = lookupForClass(lookups, spheresClass);
    const fighterLookup = lookupForClass(lookups, pf1eClass);

    expect(
      formatBaseFeatureName(
        "elementalist-energy-aura",
        spheresClass,
        elemLookup,
      ),
    ).toBe("Energy Aura (Su)");
    expect(
      formatBaseFeatureName("pf1e-armor-training", pf1eClass, fighterLookup),
    ).toBe("Armor Training");

    const sampleFeature: ArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "martial-elementalist-combat-training",
      name: "Combat Training",
      system: "power",
      archetypeId: "martial-elementalist",
      level: 1,
      replaces: ["elementalist-combat-feat"],
      alters: ["elementalist-energy-aura"],
      classOverrides: { hitDie: "10", babProgression: "full", skillRanks: "4" },
      nonExclusiveTargets: ["elementalist-energy-aura"],
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };

    expect(
      buildArchetypeFeatureMetadata(sampleFeature, spheresClass, elemLookup, {
        includeReplacesAlters: false,
        includeClass: true,
        archetypeLabel: "Martial Elementalist",
      }),
    ).toEqual({
      Class: "Elementalist",
      Archetype: "Martial Elementalist",
      Level: "1st",
      Overrides:
        "Hit die: d10; Base attack bonus: Full; Skill ranks: 4 + Int modifier",
      Stacking: "Stackable for Energy Aura (Su)",
    });

    expect(
      buildArchetypeFeatureEntryLists(
        sampleFeature,
        spheresClass,
        elemLookup,
        (p) => p,
      ),
    ).toEqual([
      {
        label: "Replaces",
        items: [
          {
            name: "Bonus Combat Feats",
            href: "/power/classes/elementalist/features/elementalist-combat-feat/",
          },
        ],
      },
      {
        label: "Alters",
        items: [
          {
            name: "Energy Aura (Su)",
            href: "/power/classes/elementalist/features/elementalist-energy-aura-su/",
          },
        ],
      },
    ]);

    // PF1e carrier classes format target names without dead class-feature links
    expect(
      buildArchetypeFeatureEntryLists(
        { replaces: ["pf1e-armor-training"], alters: [] },
        pf1eClass,
        fighterLookup,
        (p) => p,
      ),
    ).toEqual([
      {
        label: "Replaces",
        items: [{ name: "Armor Training" }],
      },
    ]);
  });

  it("pairs Power class features and archetype features within their canonical parent scopes", () => {
    const classFeatures: ClassFeatureEntry[] = [
      {
        type: "class-feature",
        id: "shifter-bestial-trait",
        name: "Bestial Trait",
        system: "power",
        className: "shifter",
        level: 1,
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "class-feature",
        id: "shifter-bestial-trait-sop",
        canonicalId: "shifter-bestial-trait",
        name: "Bestial Trait",
        system: "power",
        className: "shifter-sop",
        canonicalClassName: "shifter",
        level: 1,
        sourceBook: "spheres-of-power",
        tags: [],
      },
      {
        type: "class-feature",
        id: "armorist-bestial-trait-sop",
        canonicalId: "shifter-bestial-trait",
        name: "Bestial Trait",
        system: "power",
        className: "armorist-sop",
        canonicalClassName: "armorist",
        level: 1,
        sourceBook: "spheres-of-power",
        tags: [],
      },
    ];
    const cfEditions = buildEditionInfo(
      classFeatures,
      books,
      CLASS_FEATURE_PAIRING,
    );
    expect(getEditionInfo(cfEditions, classFeatures[0])?.counterparts).toEqual([
      {
        edition: "original",
        label: "Original",
        href: "/power/classes/shifter-sop/features/shifter-bestial-trait-sop/",
      },
    ]);
    expect(getEditionInfo(cfEditions, classFeatures[2])?.counterparts).toEqual(
      [],
    );

    const archetypeFeatures = [
      {
        id: "apex-claws",
        system: "power",
        sourceBook: "ultimate-spheres-of-power",
        className: "shifter",
        archetypeId: "apex-shifter",
      },
      {
        id: "apex-claws-sop",
        canonicalId: "apex-claws",
        system: "power",
        sourceBook: "spheres-of-power",
        className: "shifter-sop",
        canonicalClassName: "shifter",
        archetypeId: "apex-shifter-sop",
        canonicalArchetypeId: "apex-shifter",
      },
      {
        id: "other-arc-claws-sop",
        canonicalId: "apex-claws",
        system: "power",
        sourceBook: "spheres-of-power",
        className: "shifter-sop",
        canonicalClassName: "shifter",
        archetypeId: "other-archetype",
      },
    ];
    const afEditions = buildEditionInfo(
      archetypeFeatures,
      books,
      ARCHETYPE_FEATURE_PAIRING,
    );
    expect(
      getEditionInfo(afEditions, archetypeFeatures[0])?.counterparts,
    ).toEqual([
      {
        edition: "original",
        label: "Original",
        href: "/power/classes/shifter-sop/apex-shifter-sop/apex-claws-sop/",
      },
    ]);
    expect(
      getEditionInfo(afEditions, archetypeFeatures[2])?.counterparts,
    ).toEqual([]);
  });

  it("builds static paths for class features, Spheres/PF1e archetype features, and ACFs", () => {
    const shifter: ClassEntry = {
      type: "class",
      id: "shifter",
      name: "Shifter",
      system: "power",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const fighter: ClassEntry = {
      type: "class",
      id: "fighter",
      name: "Fighter",
      system: "pf1e",
      sourceBook: "spheres-of-might",
      tags: [],
    };
    const bestialFeature: ClassFeatureEntry = {
      type: "class-feature",
      id: "shifter-bestial-trait",
      name: "Bestial Trait",
      system: "power",
      className: "shifter",
      level: [1, 3],
      isTraitContainer: true,
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const childTrait: ClassTraitEntry = {
      type: "class-trait",
      id: "shifter-aquatic",
      name: "Aquatic",
      system: "power",
      className: "shifter",
      featureId: "shifter-bestial-trait",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const apexArchetype: ArchetypeEntry = {
      type: "archetype",
      id: "apex-shifter",
      name: "Apex Shifter",
      system: "power",
      className: "shifter",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const spheresFighter: ArchetypeEntry = {
      type: "archetype",
      id: "spheres-fighter",
      name: "Spheres Fighter",
      system: "might",
      className: "fighter",
      sourceBook: "spheres-of-might",
      tags: [],
    };
    const apexFeature: ArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "apex-form",
      name: "Apex Form",
      system: "power",
      archetypeId: "apex-shifter",
      level: 1,
      replaces: ["shifter-bestial-trait"],
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const fighterFeature: ArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "spheres-fighter-combat-training",
      name: "Combat Training",
      system: "might",
      archetypeId: "spheres-fighter",
      level: 1,
      replaces: ["pf1e-bonus-feats"],
      sourceBook: "spheres-of-might",
      tags: [],
    };
    const shifterAcf: ArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "shifter-enhanced-defense",
      name: "Enhanced Defense",
      system: "power",
      archetypeId: "shifter-alternate-class-features",
      isAlternateClassFeature: true,
      level: 2,
      alters: ["shifter-bestial-trait"],
      sourceBook: "handbook-neutral",
      tags: [],
    };

    const classMap = new Map<string, ClassEntry>([
      ["class:power:shifter", shifter],
      ["class:pf1e:fighter", fighter],
    ]);
    const classFeatureMap = new Map<string, ClassFeatureEntry>([
      ["class-feature:power:shifter-bestial-trait", bestialFeature],
    ]);
    const classTraitMap = new Map<string, ClassTraitEntry>([
      ["class-trait:power:shifter-aquatic", childTrait],
    ]);
    const archetypeMap = new Map<string, ArchetypeEntry>([
      ["archetype:power:apex-shifter", apexArchetype],
      ["archetype:might:spheres-fighter", spheresFighter],
    ]);
    const archetypeFeatureMap = new Map<string, ArchetypeFeatureEntry>([
      ["archetype-feature:power:apex-form", apexFeature],
      [
        "archetype-feature:might:spheres-fighter-combat-training",
        fighterFeature,
      ],
      ["archetype-feature:power:shifter-enhanced-defense", shifterAcf],
    ]);
    const tagMap = new Map<string, TagEntry>();
    const entryPatchSourceBooks = new Map<string, string[]>();
    const allCollEntries = new Map<string, RawCollectionEntry>();

    const cfPaths = buildClassFeatureStaticPaths({
      classMap,
      classFeatureMap,
      classTraitMap,
      bookMetaMap: books,
      tagMap,
      entryPatchSourceBooks,
      allCollEntries,
      urlFn: (p) => p,
    });
    expect(cfPaths).toHaveLength(1);
    expect(cfPaths[0].params).toEqual({
      system: "power",
      class: "shifter",
      feature: "shifter-bestial-trait",
    });
    expect(cfPaths[0].props.metadata).toEqual({
      Class: { text: "Shifter", href: "/power/classes/shifter/" },
      Level: "1st, 3rd",
    });
    expect(cfPaths[0].props.childTraits).toEqual([
      {
        name: "Aquatic",
        href: "/power/classes/shifter/traits/shifter-aquatic/",
      },
    ]);

    const afPaths = buildArchetypeFeatureStaticPaths(
      {
        classMap,
        classFeatureMap,
        archetypeMap,
        archetypeFeatureMap,
        bookMetaMap: books,
        tagMap,
        entryPatchSourceBooks,
        allCollEntries,
        urlFn: (p) => p,
      },
      (sys) => (sys === "power" ? "Spheres of Power" : "Spheres of Might"),
    );
    expect(afPaths).toHaveLength(3);

    const apexPath = afPaths.find((p) => p.params.feature === "apex-form");
    expect(apexPath?.params).toEqual({
      system: "power",
      class: "shifter",
      archetype: "apex-shifter",
      feature: "apex-form",
    });
    expect(apexPath?.props.crumbs).toEqual([
      { label: "Home", href: "/" },
      { label: "Spheres of Power", href: "/power/" },
      { label: "Shifter", href: "/power/classes/shifter/" },
      { label: "Apex Shifter", href: "/power/classes/shifter/apex-shifter/" },
      { label: "Apex Form" },
    ]);
    expect(apexPath?.props.metadata).toEqual({
      Class: { text: "Shifter", href: "/power/classes/shifter/" },
      Archetype: {
        text: "Apex Shifter",
        href: "/power/classes/shifter/apex-shifter/",
      },
      Level: "1st",
    });
    expect(apexPath?.props.entryLists).toEqual([
      {
        label: "Replaces",
        items: [
          {
            name: "Bestial Trait",
            href: "/power/classes/shifter/features/shifter-bestial-trait/",
          },
        ],
      },
    ]);

    const pf1ePath = afPaths.find(
      (p) => p.params.feature === "spheres-fighter-combat-training",
    );
    expect(pf1ePath?.props.crumbs).toEqual([
      { label: "Home", href: "/" },
      { label: "Spheres of Might", href: "/might/" },
      { label: "Fighter" },
      {
        label: "Spheres Fighter",
        href: "/might/classes/fighter/spheres-fighter/",
      },
      { label: "Combat Training" },
    ]);
    expect(pf1ePath?.props.metadata).toEqual({
      Class: "Fighter",
      Archetype: {
        text: "Spheres Fighter",
        href: "/might/classes/fighter/spheres-fighter/",
      },
      Level: "1st",
    });

    const acfPath = afPaths.find(
      (p) => p.params.feature === "shifter-enhanced-defense",
    );
    expect(acfPath?.params).toEqual({
      system: "power",
      class: "shifter",
      archetype: "alternate-class-features",
      feature: "shifter-enhanced-defense",
    });
    expect(acfPath?.props.crumbs).toEqual([
      { label: "Home", href: "/" },
      { label: "Spheres of Power", href: "/power/" },
      { label: "Shifter", href: "/power/classes/shifter/" },
      { label: "Alternate Class Features" },
      { label: "Enhanced Defense" },
    ]);
    expect(acfPath?.props.metadata).toEqual({
      Class: { text: "Shifter", href: "/power/classes/shifter/" },
      Archetype: "Alternate Class Feature",
      Level: "2nd",
    });
  });

  it("records canonicalClassName on class-feature and canonicalArchetypeId on archetype-feature during identity rewrite", () => {
    const assigned = assignSystemUniqueIds([
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        edition: "ultimate",
        entry: { type: "class", id: "shifter", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 1,
        edition: "original",
        entry: { type: "class", id: "shifter", system: "power" },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 2,
        edition: "original",
        entry: {
          type: "class-feature",
          id: "shifter-casting",
          system: "power",
          className: "shifter",
        } as {
          type: string;
          id: string;
          system: string;
          className: string;
        },
      },
      {
        sourceBook: "ultimate-spheres-of-power",
        sourceBookTitle: "Ultimate Spheres of Power",
        publishedDate: "2020-01-01",
        sourceIndex: 3,
        edition: "ultimate",
        entry: {
          type: "archetype",
          id: "apex-shifter",
          system: "power",
          className: "shifter",
        } as {
          type: string;
          id: string;
          system: string;
          className: string;
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 4,
        edition: "original",
        entry: {
          type: "archetype",
          id: "apex-shifter",
          system: "power",
          className: "shifter",
        } as {
          type: string;
          id: string;
          system: string;
          className: string;
        },
      },
      {
        sourceBook: "spheres-of-power",
        sourceBookTitle: "Spheres of Power",
        publishedDate: "2014-09-01",
        sourceIndex: 5,
        edition: "original",
        entry: {
          type: "archetype-feature",
          id: "apex-form",
          system: "power",
          archetypeId: "apex-shifter",
        } as {
          type: string;
          id: string;
          system: string;
          archetypeId: string;
        },
      },
    ]);

    const origFeature = assigned.find((r) => r.entry.type === "class-feature")
      ?.entry as
      | { className?: string; canonicalClassName?: string }
      | undefined;
    expect(origFeature?.className).toBe("shifter-sop");
    expect(origFeature?.canonicalClassName).toBe("shifter");

    const origArcFeature = assigned.find(
      (r) => r.entry.type === "archetype-feature",
    )?.entry as
      | { archetypeId?: string; canonicalArchetypeId?: string }
      | undefined;
    expect(origArcFeature?.archetypeId).toBe("apex-shifter-sop");
    expect(origArcFeature?.canonicalArchetypeId).toBe("apex-shifter");
  });

  it("renders detail bodies with render() when clean and strips legacy Source lines when present", async () => {
    const fakeRender = vi.fn(async () => ({
      Content: "RenderedComponent",
      headings: [{ depth: 2, slug: "intro", text: "Intro" }],
    }));

    const clean = await renderEntryDetailBody(
      { body: "Clean rules text." },
      fakeRender,
    );
    expect(fakeRender).toHaveBeenCalledTimes(1);
    expect(clean.Content).toBe("RenderedComponent");
    expect(clean.bodyHtml).toBeUndefined();
    expect(clean.cleanBody).toBe("Clean rules text.");

    const withSource = await renderEntryDetailBody(
      {
        body: "## Notes\n\nRules text.\n\n*Source: Ultimate Spheres of Power*",
      },
      fakeRender,
      { system: "power" },
    );
    expect(fakeRender).toHaveBeenCalledTimes(1);
    expect(withSource.Content).toBeNull();
    expect(withSource.bodyHtml).toContain("Rules text.");
    expect(withSource.bodyHtml).not.toContain("Source:");
    expect(withSource.headings).toEqual([
      { depth: 2, slug: "notes", text: "Notes" },
    ]);

    const missing = await renderEntryDetailBody(null, fakeRender);
    expect(missing).toEqual({ Content: null, headings: [] });
  });

  it("resolves ACF owners against pf1e carrier classes when no system class matches", () => {
    const fighter: ClassEntry = {
      type: "class",
      id: "fighter",
      name: "Fighter",
      system: "pf1e",
      sourceBook: "spheres-of-might",
      tags: [],
    };
    const acf: ArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "martial-focus-acf",
      name: "Martial Focus",
      system: "might",
      archetypeId: "fighter-alternate-class-features",
      level: 1,
      replaces: ["bonus-feat"],
      isAlternateClassFeature: true,
      sourceBook: "spheres-of-might",
      tags: [],
    };
    const routes = buildArchetypeFeatureStaticPaths(
      {
        classMap: new Map([["pf1e:fighter", fighter]]),
        classFeatureMap: new Map(),
        archetypeMap: new Map(),
        archetypeFeatureMap: new Map([["might:martial-focus-acf", acf]]),
        bookMetaMap: books,
        tagMap: new Map<string, TagEntry>(),
        entryPatchSourceBooks: new Map(),
        allCollEntries: new Map(),
        urlFn: (p) => p,
      },
      (sys) => (sys === "might" ? "Spheres of Might" : sys),
    );
    expect(routes).toHaveLength(1);
    expect(routes[0].params).toEqual({
      system: "might",
      class: "fighter",
      archetype: ACF_ROUTE_SEGMENT,
      feature: "martial-focus-acf",
    });
    expect(routes[0].props.cls.id).toBe("fighter");
    expect(routes[0].props.metadata.Class).toBe("Fighter");
  });

  it("resolves real @class-feature and @archetype-feature URLs in entryDatabase", () => {
    expect(
      getEntryUrl("class-feature", "shifter-bestial-trait", "/", "power"),
    ).toBe("/power/classes/shifter/features/shifter-bestial-trait/");

    expect(
      getEntryUrl(
        "archetype-feature",
        "martial-elementalist-combat-training",
        "/",
        "power",
      ),
    ).toBe(
      "/power/classes/elementalist/martial-elementalist/martial-elementalist-combat-training/",
    );

    expect(
      getEntryUrl("archetype-feature", "skilled-tinkerer", "/", "might"),
    ).toBe(
      "/might/classes/blacksmith/alternate-class-features/skilled-tinkerer/",
    );
  });
});
