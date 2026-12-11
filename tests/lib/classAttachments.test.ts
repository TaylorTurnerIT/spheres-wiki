import { describe, expect, it } from "vitest";
import {
  archetypeDetailPath,
  type ClassAttachmentSources,
  classTraitDetailPath,
  resolveClassAttachments,
} from "../../src/lib/classAttachments";
import { buildResolvedMaps } from "../../src/lib/resolveEntries";
import type {
  AnyEntry,
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  PowerEdition,
} from "../../src/lib/types";

function requireDefined<T>(value: T | undefined, label: string): T {
  if (value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

function makeBookMeta(
  slug: string,
  title: string,
  publishedDate: string,
  edition?: PowerEdition,
): BookMeta {
  return {
    slug,
    title,
    publisher: "Drop Dead Studios",
    publishedDate,
    ...(edition ? { edition } : {}),
  };
}

function makeClass(
  id: string,
  name: string,
  sourceBook: string,
  system = "power",
  edition?: PowerEdition,
): ClassEntry {
  return {
    type: "class",
    id,
    name,
    system,
    sourceBook,
    ...(edition ? { edition } : {}),
    tags: [],
  };
}

function makeClassFeature(
  id: string,
  name: string,
  className: string,
  level: number,
  sourceBook: string,
  isTraitContainer = false,
  system = "power",
): ClassFeatureEntry {
  return {
    type: "class-feature",
    id,
    name,
    className,
    level,
    sourceBook,
    system,
    tags: [],
    ...(isTraitContainer ? { isTraitContainer: true } : {}),
  };
}

function makeTrait(
  id: string,
  name: string,
  className: string,
  featureId: string,
  sourceBook: string,
  system = "power",
  edition?: PowerEdition,
): ClassTraitEntry {
  return {
    type: "class-trait",
    id,
    name,
    className,
    featureId,
    sourceBook,
    system,
    ...(edition ? { edition } : {}),
    tags: [],
  };
}

function makeArchetype(
  id: string,
  name: string,
  className: string,
  sourceBook: string,
  system = "power",
  edition?: PowerEdition,
): ArchetypeEntry {
  return {
    type: "archetype",
    id,
    name,
    className,
    sourceBook,
    system,
    ...(edition ? { edition } : {}),
    tags: [],
  };
}

function makeArchetypeFeature(
  id: string,
  name: string,
  archetypeId: string,
  level: number,
  sourceBook: string,
  opts: {
    replaces?: string[];
    alters?: string[];
    isAlternateClassFeature?: boolean;
    system?: string;
    edition?: PowerEdition;
  } = {},
): ArchetypeFeatureEntry {
  return {
    type: "archetype-feature",
    id,
    name,
    archetypeId,
    level,
    sourceBook,
    system: opts.system ?? "power",
    tags: [],
    ...(opts.replaces ? { replaces: opts.replaces } : {}),
    ...(opts.alters ? { alters: opts.alters } : {}),
    ...(opts.isAlternateClassFeature ? { isAlternateClassFeature: true } : {}),
    ...(opts.edition ? { edition: opts.edition } : {}),
  };
}

function buildTestCorpus(
  books: Array<{
    meta: BookMeta;
    entries: AnyEntry[];
  }>,
) {
  const maps = buildResolvedMaps(
    books.map(({ meta, entries }) => ({
      slug: meta.slug,
      sourceBookTitle: meta.title,
      publishedDate: meta.publishedDate,
      edition: meta.edition,
      entries,
    })),
  );
  const bookMetaMap = new Map(books.map(({ meta }) => [meta.slug, meta]));
  const sources: ClassAttachmentSources = {
    classTraits: [...maps.classTraitMap.values()],
    archetypes: [...maps.archetypeMap.values()],
    archetypeFeatures: [...maps.archetypeFeatureMap.values()],
    bookMetaMap,
  };
  return { maps, sources };
}

function featuresForClass(
  classFeatureMap: Map<string, ClassFeatureEntry>,
  cls: ClassEntry,
): ClassFeatureEntry[] {
  return [...classFeatureMap.values()].filter(
    (feature) => feature.system === cls.system && feature.className === cls.id,
  );
}

describe("resolveClassAttachments", () => {
  it("attaches shared editionless traits and archetypes to armorist-sop while keeping Ultimate armorist unchanged", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2020-02-01",
      "ultimate",
    );
    const sop = makeBookMeta(
      "spheres-of-power",
      "Spheres of Power",
      "2014-08-01",
      "original",
    );
    const cots = makeBookMeta(
      "champions-of-the-spheres",
      "Champions of the Spheres",
      "2018-04-01",
    );
    const eo2 = makeBookMeta(
      "expanded-options-2",
      "Expanded Options 2",
      "2016-06-01",
    );
    const gh = makeBookMeta(
      "generals-handbook",
      "General's Handbook",
      "2017-01-01",
    );
    const ah = makeBookMeta(
      "abjurers-handbook",
      "Abjurer's Handbook",
      "2016-01-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: usop,
        entries: [
          makeClass("armorist", "Armorist", usop.slug),
          makeClassFeature(
            "armorist-arsenal-trick",
            "Arsenal Trick",
            "armorist",
            2,
            usop.slug,
            true,
          ),
          makeClassFeature(
            "armorist-armor-training-ex",
            "Armor Training (Ex)",
            "armorist",
            3,
            usop.slug,
          ),
          makeClassFeature(
            "armorist-bound-equipment-su",
            "Bound Equipment (Su)",
            "armorist",
            1,
            usop.slug,
          ),
          makeClassFeature(
            "armorist-summon-equipment-su",
            "Summon Equipment (Su)",
            "armorist",
            1,
            usop.slug,
          ),
          makeClassFeature(
            "armorist-ultimate-only-feature",
            "Ultimate-Only Feature",
            "armorist",
            5,
            usop.slug,
            true,
          ),
          makeTrait(
            "armorist-ultimate-trick",
            "Ultimate Trick",
            "armorist",
            "armorist-arsenal-trick",
            usop.slug,
          ),
          makeArchetype(
            "soaring-blade",
            "Soaring Blade",
            "armorist",
            usop.slug,
          ),
          makeArchetypeFeature(
            "soaring-blade-telekinesis",
            "Telekinetic Arsenal",
            "soaring-blade",
            1,
            usop.slug,
            { replaces: ["armorist-summon-equipment-su"] },
          ),
        ],
      },
      {
        meta: sop,
        entries: [
          makeClass("armorist", "Armorist", sop.slug),
          makeClassFeature(
            "armorist-arsenal-trick",
            "Arsenal Trick",
            "armorist",
            2,
            sop.slug,
            true,
          ),
          makeClassFeature(
            "armorist-armor-training-ex",
            "Armor Training (Ex)",
            "armorist",
            3,
            sop.slug,
          ),
          makeClassFeature(
            "armorist-bound-equipment-su",
            "Bound Equipment (Su)",
            "armorist",
            1,
            sop.slug,
          ),
          makeClassFeature(
            "armorist-summon-equipment-su",
            "Summon Equipment (Su)",
            "armorist",
            1,
            sop.slug,
          ),
          makeTrait(
            "armorist-original-trick",
            "Original Trick",
            "armorist",
            "armorist-arsenal-trick",
            sop.slug,
          ),
        ],
      },
      {
        meta: cots,
        entries: [
          makeTrait(
            "armorist-champion",
            "Champion",
            "armorist",
            "armorist-arsenal-trick",
            cots.slug,
          ),
          makeTrait(
            "armorist-combat-talent",
            "Combat Talent",
            "armorist",
            "armorist-arsenal-trick",
            cots.slug,
          ),
          makeTrait(
            "armorist-unmatched-feature-trait",
            "Unmatched Feature Trait",
            "armorist",
            "armorist-ultimate-only-feature",
            cots.slug,
          ),
          makeArchetype(
            "martial-armorist",
            "Martial Armorist",
            "armorist",
            cots.slug,
          ),
          makeArchetypeFeature(
            "martial-armorist-blended-training",
            "Blended Training",
            "martial-armorist",
            1,
            cots.slug,
          ),
          makeArchetype("spirit-blade", "Spirit Blade", "armorist", cots.slug),
          makeArchetypeFeature(
            "spirit-blade-symbiotic-skill",
            "Symbiotic Skill",
            "spirit-blade",
            3,
            cots.slug,
            { replaces: ["armorist-armor-training-ex"] },
          ),
          makeArchetypeFeature(
            "spirit-blade-equip-wielder",
            "Equip Wielder",
            "spirit-blade",
            1,
            cots.slug,
            { alters: ["armorist-bound-equipment-su"] },
          ),
        ],
      },
      {
        meta: eo2,
        entries: [
          makeTrait(
            "armorist-customized-bond",
            "Customized Bond",
            "armorist",
            "armorist-arsenal-trick",
            eo2.slug,
          ),
        ],
      },
      {
        meta: gh,
        entries: [
          makeTrait(
            "armorist-share-armory",
            "Share Armory",
            "armorist",
            "armorist-arsenal-trick",
            gh.slug,
          ),
        ],
      },
      {
        meta: ah,
        entries: [
          makeArchetype("living-weapon", "Living Weapon", "armorist", ah.slug),
          makeArchetypeFeature(
            "living-weapon-weapon-training",
            "Weapon Training",
            "living-weapon",
            3,
            ah.slug,
            { replaces: ["armorist-armor-training-ex"] },
          ),
          makeArchetypeFeature(
            "living-weapon-bound-aegis",
            "Bound Aegis",
            "living-weapon",
            1,
            ah.slug,
            { alters: ["armorist-bound-equipment-su"] },
          ),
        ],
      },
    ]);

    const armoristSop = requireDefined(
      maps.classMap.get("power:armorist-sop"),
      "armorist-sop",
    );
    const armoristUlt = requireDefined(
      maps.classMap.get("power:armorist"),
      "armorist",
    );
    expect(armoristSop.canonicalId).toBe("armorist");
    expect(armoristUlt.canonicalId).toBeUndefined();

    const sopResult = resolveClassAttachments(
      armoristSop,
      featuresForClass(maps.classFeatureMap, armoristSop),
      sources,
    );

    expect(sopResult.traits.map((t) => t.id)).toEqual([
      "armorist-champion",
      "armorist-combat-talent",
      "armorist-customized-bond",
      "armorist-original-trick",
      "armorist-share-armory",
    ]);
    for (const id of [
      "armorist-champion",
      "armorist-combat-talent",
      "armorist-customized-bond",
      "armorist-share-armory",
    ]) {
      const trait = requireDefined(
        sopResult.traits.find((t) => t.id === id),
        id,
      );
      expect(trait.featureId).toBe("armorist-arsenal-trick-sop");
      expect(trait.className).toBe("armorist");
      expect(classTraitDetailPath(trait)).toBe(
        `/power/classes/armorist/traits/${id}/`,
      );
    }
    // Ultimate-only traits and traits targeting features absent on armorist-sop stay excluded.
    expect(sopResult.traits.map((t) => t.id)).not.toContain(
      "armorist-ultimate-trick",
    );
    expect(sopResult.traits.map((t) => t.id)).not.toContain(
      "armorist-unmatched-feature-trait",
    );

    expect(sopResult.archetypes.map((a) => a.id).sort()).toEqual([
      "living-weapon",
      "martial-armorist",
      "spirit-blade",
    ]);
    for (const id of ["living-weapon", "martial-armorist", "spirit-blade"]) {
      const arc = requireDefined(
        sopResult.archetypes.find((a) => a.id === id),
        id,
      );
      expect(arc.className).toBe("armorist");
      expect(archetypeDetailPath(arc)).toBe(`/power/classes/armorist/${id}/`);
    }
    expect(sopResult.archetypes.map((a) => a.id)).not.toContain(
      "soaring-blade",
    );

    const lwWeaponTraining = requireDefined(
      sopResult.archetypeFeatures.find(
        (f) => f.id === "living-weapon-weapon-training",
      ),
      "living-weapon-weapon-training",
    );
    expect(lwWeaponTraining.replaces).toEqual([
      "armorist-armor-training-ex-sop",
    ]);
    const lwBoundAegis = requireDefined(
      sopResult.archetypeFeatures.find(
        (f) => f.id === "living-weapon-bound-aegis",
      ),
      "living-weapon-bound-aegis",
    );
    expect(lwBoundAegis.alters).toEqual(["armorist-bound-equipment-su-sop"]);
    const sbSymbioticSkill = requireDefined(
      sopResult.archetypeFeatures.find(
        (f) => f.id === "spirit-blade-symbiotic-skill",
      ),
      "spirit-blade-symbiotic-skill",
    );
    expect(sbSymbioticSkill.replaces).toEqual([
      "armorist-armor-training-ex-sop",
    ]);
    const sbEquipWielder = requireDefined(
      sopResult.archetypeFeatures.find(
        (f) => f.id === "spirit-blade-equip-wielder",
      ),
      "spirit-blade-equip-wielder",
    );
    expect(sbEquipWielder.alters).toEqual(["armorist-bound-equipment-su-sop"]);

    // Ultimate armorist stays completely unchanged and unmutated.
    const ultResult = resolveClassAttachments(
      armoristUlt,
      featuresForClass(maps.classFeatureMap, armoristUlt),
      sources,
    );
    expect(ultResult.traits.map((t) => t.id)).toEqual([
      "armorist-champion",
      "armorist-combat-talent",
      "armorist-customized-bond",
      "armorist-share-armory",
      "armorist-ultimate-trick",
      "armorist-unmatched-feature-trait",
    ]);
    expect(
      ultResult.traits.find((t) => t.id === "armorist-champion")?.featureId,
    ).toBe("armorist-arsenal-trick");
    expect(ultResult.archetypes.map((a) => a.id).sort()).toEqual([
      "living-weapon",
      "martial-armorist",
      "soaring-blade",
      "spirit-blade",
    ]);
    expect(
      ultResult.archetypeFeatures.find(
        (f) => f.id === "living-weapon-weapon-training",
      )?.replaces,
    ).toEqual(["armorist-armor-training-ex"]);
  });

  it("attaches shared shifter traits and ACFs to shifter-sop while suppressing overridden spheres-of-origin traits", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2020-02-01",
      "ultimate",
    );
    const sop = makeBookMeta(
      "spheres-of-power",
      "Spheres of Power",
      "2014-08-01",
      "original",
    );
    const cots = makeBookMeta(
      "champions-of-the-spheres",
      "Champions of the Spheres",
      "2018-04-01",
    );
    const apex = makeBookMeta(
      "spheres-apocrypha-apex-shifter",
      "Spheres Apocrypha: Apex Shifter",
      "2021-03-01",
    );
    const soo = makeBookMeta(
      "spheres-of-origin",
      "Spheres of Origin",
      "2019-05-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: usop,
        entries: [
          makeClass("shifter", "Shifter", usop.slug),
          makeClassFeature(
            "shifter-bestial-trait",
            "Bestial Trait",
            "shifter",
            1,
            usop.slug,
            true,
          ),
          makeClassFeature(
            "shifter-enhanced-attacks-su",
            "Enhanced Attacks (Su)",
            "shifter",
            3,
            usop.slug,
          ),
        ],
      },
      {
        meta: sop,
        entries: [
          makeClass("shifter", "Shifter", sop.slug),
          makeClassFeature(
            "shifter-bestial-trait",
            "Bestial Trait",
            "shifter",
            1,
            sop.slug,
            true,
          ),
          makeClassFeature(
            "shifter-enhanced-attacks-su",
            "Enhanced Attacks (Su)",
            "shifter",
            3,
            sop.slug,
          ),
          makeTrait(
            "shifter-home-in-the-underground",
            "Home in the Underground",
            "shifter",
            "shifter-bestial-trait",
            sop.slug,
          ),
          makeTrait(
            "shifter-living-death",
            "Living Death",
            "shifter",
            "shifter-bestial-trait",
            sop.slug,
          ),
          makeTrait(
            "shifter-poison",
            "Poison",
            "shifter",
            "shifter-bestial-trait",
            sop.slug,
          ),
          makeTrait(
            "shifter-poison-improved",
            "Poison, Improved",
            "shifter",
            "shifter-bestial-trait",
            sop.slug,
          ),
          makeArchetypeFeature(
            "shifter-original-acf",
            "Original Defense",
            "shifter-alternate-class-features",
            3,
            sop.slug,
            {
              replaces: ["shifter-enhanced-attacks-su"],
              isAlternateClassFeature: true,
            },
          ),
        ],
      },
      {
        meta: cots,
        entries: [
          makeTrait(
            "shifter-champion",
            "Champion",
            "shifter",
            "shifter-bestial-trait",
            cots.slug,
          ),
          makeTrait(
            "shifter-combat-talent",
            "Combat Talent",
            "shifter",
            "shifter-bestial-trait",
            cots.slug,
          ),
        ],
      },
      {
        meta: apex,
        entries: [
          makeTrait(
            "shifter-accommodating-form",
            "Accommodating Form",
            "shifter",
            "shifter-bestial-trait",
            apex.slug,
          ),
          makeTrait(
            "shifter-defensive-shift",
            "Defensive Shift",
            "shifter",
            "shifter-bestial-trait",
            apex.slug,
          ),
          makeTrait(
            "shifter-feinting-shift",
            "Feinting Shift",
            "shifter",
            "shifter-bestial-trait",
            apex.slug,
          ),
          makeTrait(
            "shifter-resistant-shift",
            "Resistant Shift",
            "shifter",
            "shifter-bestial-trait",
            apex.slug,
          ),
          makeTrait(
            "shifter-shifting-style",
            "Shifting Style",
            "shifter",
            "shifter-bestial-trait",
            apex.slug,
          ),
        ],
      },
      {
        meta: soo,
        entries: [
          makeTrait(
            "shifter-home-in-the-underground",
            "Home in the Underground",
            "shifter",
            "shifter-bestial-trait",
            soo.slug,
          ),
          makeTrait(
            "shifter-living-death",
            "Living Death",
            "shifter",
            "shifter-bestial-trait",
            soo.slug,
          ),
          makeTrait(
            "shifter-poison",
            "Poison",
            "shifter",
            "shifter-bestial-trait",
            soo.slug,
          ),
          makeTrait(
            "shifter-poison-improved",
            "Poison, Improved",
            "shifter",
            "shifter-bestial-trait",
            soo.slug,
          ),
          makeTrait(
            "shifter-fortification",
            "Fortification",
            "shifter",
            "shifter-bestial-trait",
            soo.slug,
          ),
          makeArchetypeFeature(
            "shifter-enhanced-defense",
            "Enhanced Defense",
            "shifter-alternate-class-features",
            3,
            soo.slug,
            {
              replaces: ["shifter-enhanced-attacks-su"],
              isAlternateClassFeature: true,
            },
          ),
          makeArchetypeFeature(
            "shifter-original-acf",
            "Original Defense (Shared)",
            "shifter-alternate-class-features",
            3,
            soo.slug,
            {
              replaces: ["shifter-enhanced-attacks-su"],
              isAlternateClassFeature: true,
            },
          ),
        ],
      },
    ]);

    const shifterSop = requireDefined(
      maps.classMap.get("power:shifter-sop"),
      "shifter-sop",
    );
    const result = resolveClassAttachments(
      shifterSop,
      featuresForClass(maps.classFeatureMap, shifterSop),
      sources,
    );

    const traitIds = result.traits.map((t) => t.id);
    expect(traitIds).toEqual(
      expect.arrayContaining([
        "shifter-champion",
        "shifter-combat-talent",
        "shifter-accommodating-form",
        "shifter-defensive-shift",
        "shifter-feinting-shift",
        "shifter-resistant-shift",
        "shifter-shifting-style",
        "shifter-fortification",
        "shifter-home-in-the-underground-sop",
        "shifter-living-death-sop",
        "shifter-poison-sop",
        "shifter-poison-improved-sop",
      ]),
    );
    // Editionless spheres-of-origin overrides must be suppressed by shifter-sop's -sop entries.
    expect(traitIds).not.toContain("shifter-home-in-the-underground");
    expect(traitIds).not.toContain("shifter-living-death");
    expect(traitIds).not.toContain("shifter-poison");
    expect(traitIds).not.toContain("shifter-poison-improved");

    // Native traits link to shifter-sop; attached editionless traits link to shifter.
    const poisonSop = requireDefined(
      result.traits.find((t) => t.id === "shifter-poison-sop"),
      "shifter-poison-sop",
    );
    expect(classTraitDetailPath(poisonSop)).toBe(
      "/power/classes/shifter-sop/traits/shifter-poison-sop/",
    );
    const defensiveShift = requireDefined(
      result.traits.find((t) => t.id === "shifter-defensive-shift"),
      "shifter-defensive-shift",
    );
    expect(defensiveShift.featureId).toBe("shifter-bestial-trait-sop");
    expect(classTraitDetailPath(defensiveShift)).toBe(
      "/power/classes/shifter/traits/shifter-defensive-shift/",
    );

    // Editionless ACF attaches with remapped replaces; overridden ACF is suppressed.
    expect(result.acfFeatures.map((af) => af.id).sort()).toEqual([
      "shifter-enhanced-defense",
      "shifter-original-acf-sop",
    ]);
    const enhancedDefense = requireDefined(
      result.acfFeatures.find((af) => af.id === "shifter-enhanced-defense"),
      "shifter-enhanced-defense",
    );
    expect(enhancedDefense.replaces).toEqual([
      "shifter-enhanced-attacks-su-sop",
    ]);
  });

  it("attaches draugr and collective archetypes to wraith-tw with remapped feature targets and preserved hrefs", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2020-02-01",
      "ultimate",
    );
    const tw = makeBookMeta(
      "the-wraith",
      "The Wraith",
      "2016-09-01",
      "original",
    );
    const cots = makeBookMeta(
      "champions-of-the-spheres",
      "Champions of the Spheres",
      "2018-04-01",
    );
    const gh = makeBookMeta(
      "generals-handbook",
      "General's Handbook",
      "2017-01-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: usop,
        entries: [
          makeClass("wraith", "Wraith", usop.slug),
          makeClassFeature(
            "wraith-haunt-path",
            "Haunt Path",
            "wraith",
            1,
            usop.slug,
          ),
          makeClassFeature(
            "wraith-wraith-form-su",
            "Wraith Form (Su)",
            "wraith",
            1,
            usop.slug,
          ),
          makeClassFeature(
            "wraith-possession-su",
            "Possession (Su)",
            "wraith",
            2,
            usop.slug,
          ),
        ],
      },
      {
        meta: tw,
        entries: [
          makeClass("wraith", "Wraith", tw.slug),
          makeClassFeature(
            "wraith-haunt-path",
            "Haunt Path",
            "wraith",
            1,
            tw.slug,
          ),
          makeClassFeature(
            "wraith-wraith-form-su",
            "Wraith Form (Su)",
            "wraith",
            1,
            tw.slug,
          ),
          makeClassFeature(
            "wraith-possession-su",
            "Possession (Su)",
            "wraith",
            2,
            tw.slug,
          ),
        ],
      },
      {
        meta: cots,
        entries: [
          makeArchetype("draugr", "Draugr", "wraith", cots.slug),
          makeArchetypeFeature(
            "draugr-spirit-of-wrath",
            "Spirit of Wrath",
            "draugr",
            1,
            cots.slug,
            { replaces: ["wraith-haunt-path"] },
          ),
          makeArchetypeFeature("draugr-rage", "Rage", "draugr", 1, cots.slug, {
            replaces: ["wraith-wraith-form-su"],
          }),
        ],
      },
      {
        meta: gh,
        entries: [
          makeArchetype("collective", "Collective", "wraith", gh.slug),
          makeArchetypeFeature(
            "collective-impressment",
            "Collective Impressment",
            "collective",
            2,
            gh.slug,
            { alters: ["wraith-possession-su"] },
          ),
        ],
      },
    ]);

    const wraithTw = requireDefined(
      maps.classMap.get("power:wraith-tw"),
      "wraith-tw",
    );
    expect(wraithTw.canonicalId).toBe("wraith");

    const result = resolveClassAttachments(
      wraithTw,
      featuresForClass(maps.classFeatureMap, wraithTw),
      sources,
    );

    expect(result.archetypes.map((a) => a.id).sort()).toEqual([
      "collective",
      "draugr",
    ]);
    for (const arc of result.archetypes) {
      expect(arc.className).toBe("wraith");
      expect(archetypeDetailPath(arc)).toBe(`/power/classes/wraith/${arc.id}/`);
    }
    expect(
      result.archetypeFeatures.find((f) => f.id === "draugr-spirit-of-wrath")
        ?.replaces,
    ).toEqual(["wraith-haunt-path-tw"]);
    expect(
      result.archetypeFeatures.find((f) => f.id === "draugr-rage")?.replaces,
    ).toEqual(["wraith-wraith-form-su-tw"]);
    expect(
      result.archetypeFeatures.find((f) => f.id === "collective-impressment")
        ?.alters,
    ).toEqual(["wraith-possession-su-tw"]);
  });

  it("suppresses editionless archetypes when an edition-specific override exists and leaves non-Power classes unaffected", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2020-02-01",
      "ultimate",
    );
    const sop = makeBookMeta(
      "spheres-of-power",
      "Spheres of Power",
      "2014-08-01",
      "original",
    );
    const handbook = makeBookMeta(
      "test-handbook",
      "Test Handbook",
      "2017-01-01",
    );
    const som = makeBookMeta(
      "spheres-of-might",
      "Spheres of Might",
      "2017-09-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: usop,
        entries: [makeClass("hedgewitch", "Hedgewitch", usop.slug)],
      },
      {
        meta: sop,
        entries: [
          makeClass("hedgewitch", "Hedgewitch", sop.slug),
          makeArchetype(
            "martial-hedgewitch",
            "Martial Hedgewitch (Original)",
            "hedgewitch",
            sop.slug,
          ),
        ],
      },
      {
        meta: handbook,
        entries: [
          makeArchetype(
            "martial-hedgewitch",
            "Martial Hedgewitch",
            "hedgewitch",
            handbook.slug,
          ),
          makeArchetype(
            "explicit-ultimate-arc",
            "Explicit Ultimate Archetype",
            "hedgewitch",
            handbook.slug,
            "power",
            "ultimate",
          ),
        ],
      },
      {
        meta: som,
        entries: [
          makeClass("striker", "Striker", som.slug, "might"),
          makeArchetype("brawler", "Brawler", "striker", som.slug, "might"),
        ],
      },
    ]);

    const hedgewitchSop = requireDefined(
      maps.classMap.get("power:hedgewitch-sop"),
      "hedgewitch-sop",
    );
    const hedgewitchResult = resolveClassAttachments(
      hedgewitchSop,
      featuresForClass(maps.classFeatureMap, hedgewitchSop),
      sources,
    );
    expect(hedgewitchResult.archetypes.map((a) => a.id)).toEqual([
      "martial-hedgewitch-sop",
    ]);
    expect(archetypeDetailPath(hedgewitchResult.archetypes[0])).toBe(
      "/power/classes/hedgewitch-sop/martial-hedgewitch-sop/",
    );

    // Non-Power suffixed class must never inherit canonicalId attachments.
    const suffixedMightClass: ClassEntry = {
      type: "class",
      id: "striker-alt",
      canonicalId: "striker",
      name: "Striker",
      system: "might",
      sourceBook: som.slug,
      tags: [],
    };
    const mightResult = resolveClassAttachments(
      suffixedMightClass,
      [],
      sources,
    );
    expect(mightResult.archetypes).toEqual([]);
  });
});
