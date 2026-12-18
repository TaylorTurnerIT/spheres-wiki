import fs from "node:fs";
import path from "node:path";
import { findArchetypeConflict } from "@spheres-wiki/pf1e/lib/archetypeSwap";
import {
  archetypeDetailPath,
  buildClassArchetypeLists,
  type ClassAttachmentSources,
  classTraitDetailPath,
  resolveClassAttachments,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { spheresEntryPolicy } from "../../sites/spheres/src/spheres/entryPolicy";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization";
import type {
  AnyEntry,
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  PowerEdition,
} from "../../sites/spheres/src/spheres/types";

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
  const bookMetaMap = new Map(books.map(({ meta }) => [meta.slug, meta]));
  const store = buildSpheresEntryStore(
    books.map(({ meta, entries }) => ({
      slug: meta.slug,
      sourceBookTitle: meta.title,
      publishedDate: meta.publishedDate,
      edition: meta.edition,
      entries,
    })),
    { bookMetaMap },
  );
  const maps = {
    classMap: store.of<ClassEntry>("class"),
    classFeatureMap: store.of<ClassFeatureEntry>("class-feature"),
    classTraitMap: store.of<ClassTraitEntry>("class-trait"),
    archetypeMap: store.of<ArchetypeEntry>("archetype"),
    archetypeFeatureMap: store.of<ArchetypeFeatureEntry>("archetype-feature"),
    bookMetaMap: store.books,
  };
  const sources: ClassAttachmentSources = {
    classTraits: [...maps.classTraitMap.values()],
    archetypes: [...maps.archetypeMap.values()],
    archetypeFeatures: [...maps.archetypeFeatureMap.values()],
    bookMetaMap,
  };
  return { maps, sources };
}

function featuresForClass(
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>,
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
      "2019-12-12",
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
      "2019-12-12",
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
      "2019-12-12",
      "ultimate",
    );
    const tw = makeBookMeta(
      "the-wraith",
      "The Wraith",
      "2018-10-02",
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
      "2019-12-12",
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

  it("remaps -(ex|su|sp) suffixed targets unambiguously in both directions while keeping exact matches first", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2019-12-12",
      "ultimate",
    );
    const sop = makeBookMeta(
      "spheres-of-power",
      "Spheres of Power",
      "2014-09-01",
      "original",
    );
    const handbook = makeBookMeta(
      "diabolists-handbook",
      "Diabolist's Handbook",
      "2018-01-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: usop,
        entries: [
          makeClass("fey-adept", "Fey Adept", usop.slug),
          makeClassFeature(
            "fey-adept-hide-in-plain-sight-su",
            "Hide in Plain Sight (Su)",
            "fey-adept",
            10,
            usop.slug,
          ),
          makeClassFeature(
            "fey-adept-truesight-sp",
            "Truesight (Sp)",
            "fey-adept",
            4,
            usop.slug,
          ),
          makeClassFeature(
            "fey-adept-master-illusionist-ex",
            "Master Illusionist (Ex)",
            "fey-adept",
            1,
            usop.slug,
          ),
          makeClassFeature(
            "fey-adept-shadow-veil-su",
            "Shadow Veil (Su)",
            "fey-adept",
            6,
            usop.slug,
            true,
          ),
        ],
      },
      {
        meta: sop,
        entries: [
          makeClass("fey-adept", "Fey Adept", sop.slug),
          makeClassFeature(
            "fey-adept-hide-in-plain-sight",
            "Hide in Plain Sight",
            "fey-adept",
            10,
            sop.slug,
          ),
          makeClassFeature(
            "fey-adept-truesight",
            "Truesight",
            "fey-adept",
            4,
            sop.slug,
          ),
          makeClassFeature(
            "fey-adept-master-illusionist",
            "Master Illusionist",
            "fey-adept",
            1,
            sop.slug,
          ),
          makeClassFeature(
            "fey-adept-shadow-veil-su",
            "Shadow Veil (Su)",
            "fey-adept",
            6,
            sop.slug,
            true,
          ),
        ],
      },
      {
        meta: handbook,
        entries: [
          makeArchetype(
            "dreamtwister",
            "Dreamtwister",
            "fey-adept",
            handbook.slug,
          ),
          makeArchetypeFeature(
            "dreamtwister-delusionist",
            "Delusionist",
            "dreamtwister",
            1,
            handbook.slug,
            {
              replaces: [
                "fey-adept-master-illusionist-ex",
                "fey-adept-truesight-sp",
                "fey-adept-hide-in-plain-sight-su",
              ],
              alters: ["fey-adept-shadow-veil"],
            },
          ),
          makeArchetypeFeature(
            "dreamtwister-alt-suffix",
            "Alternate Suffix",
            "dreamtwister",
            6,
            handbook.slug,
            { alters: ["fey-adept-shadow-veil-ex"] },
          ),
          makeTrait(
            "fey-adept-unsuffixed-target-trait",
            "Unsuffixed Target Trait",
            "fey-adept",
            "fey-adept-shadow-veil",
            handbook.slug,
          ),
        ],
      },
    ]);

    const feyAdeptSop = requireDefined(
      maps.classMap.get("power:fey-adept-sop"),
      "fey-adept-sop",
    );
    const result = resolveClassAttachments(
      feyAdeptSop,
      featuresForClass(maps.classFeatureMap, feyAdeptSop),
      sources,
    );

    const delusionist = requireDefined(
      result.archetypeFeatures.find((f) => f.id === "dreamtwister-delusionist"),
      "dreamtwister-delusionist",
    );
    expect(delusionist.replaces).toEqual([
      "fey-adept-master-illusionist",
      "fey-adept-truesight",
      "fey-adept-hide-in-plain-sight",
    ]);
    expect(delusionist.alters).toEqual(["fey-adept-shadow-veil-su-sop"]);

    const altSuffix = requireDefined(
      result.archetypeFeatures.find((f) => f.id === "dreamtwister-alt-suffix"),
      "dreamtwister-alt-suffix",
    );
    expect(altSuffix.alters).toEqual(["fey-adept-shadow-veil-su-sop"]);

    const trait = requireDefined(
      result.traits.find((t) => t.id === "fey-adept-unsuffixed-target-trait"),
      "fey-adept-unsuffixed-target-trait",
    );
    expect(trait.featureId).toBe("fey-adept-shadow-veil-su-sop");
  });

  it("leaves ambiguous and non-matching stripped keys unmapped rather than guessing", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2019-12-12",
      "ultimate",
    );
    const sop = makeBookMeta(
      "spheres-of-power",
      "Spheres of Power",
      "2014-09-01",
      "original",
    );
    const handbook = makeBookMeta(
      "test-handbook",
      "Test Handbook",
      "2018-01-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: usop,
        entries: [
          makeClass("incanter", "Incanter", usop.slug),
          makeClassFeature(
            "incanter-channel-ex",
            "Channel (Ex)",
            "incanter",
            1,
            usop.slug,
            true,
          ),
          makeClassFeature(
            "incanter-channel-su",
            "Channel (Su)",
            "incanter",
            2,
            usop.slug,
            true,
          ),
        ],
      },
      {
        meta: sop,
        entries: [
          makeClass("incanter", "Incanter", sop.slug),
          makeClassFeature(
            "incanter-channel-ex",
            "Channel (Ex)",
            "incanter",
            1,
            sop.slug,
            true,
          ),
          makeClassFeature(
            "incanter-channel-su",
            "Channel (Su)",
            "incanter",
            2,
            sop.slug,
            true,
          ),
        ],
      },
      {
        meta: handbook,
        entries: [
          makeArchetype("channeler", "Channeler", "incanter", handbook.slug),
          makeArchetypeFeature(
            "channeler-exact-and-ambiguous",
            "Exact and Ambiguous",
            "channeler",
            1,
            handbook.slug,
            {
              replaces: [
                "incanter-channel-ex",
                "incanter-channel-su",
                "incanter-channel",
                "incanter-channel-sp",
                "incanter-missing-su",
              ],
            },
          ),
          makeTrait(
            "incanter-ambiguous-trait",
            "Ambiguous Trait",
            "incanter",
            "incanter-channel",
            handbook.slug,
          ),
          makeTrait(
            "incanter-mismatched-suffix-trait",
            "Mismatched Suffix Trait",
            "incanter",
            "incanter-channel-sp",
            handbook.slug,
          ),
          makeTrait(
            "incanter-exact-trait",
            "Exact Trait",
            "incanter",
            "incanter-channel-su",
            handbook.slug,
          ),
        ],
      },
    ]);

    const incanterSop = requireDefined(
      maps.classMap.get("power:incanter-sop"),
      "incanter-sop",
    );
    const result = resolveClassAttachments(
      incanterSop,
      featuresForClass(maps.classFeatureMap, incanterSop),
      sources,
    );

    const af = requireDefined(
      result.archetypeFeatures.find(
        (f) => f.id === "channeler-exact-and-ambiguous",
      ),
      "channeler-exact-and-ambiguous",
    );
    expect(af.replaces).toEqual([
      "incanter-channel-ex-sop",
      "incanter-channel-su-sop",
      "incanter-channel",
      "incanter-channel-sp",
      "incanter-missing-su",
    ]);

    expect(result.traits.map((t) => t.id)).toEqual(["incanter-exact-trait"]);
    expect(result.traits[0].featureId).toBe("incanter-channel-su-sop");
  });

  it("resolves editionless entries targeting a suffixed class feature by its own feature.id", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2019-12-12",
      "ultimate",
    );
    const sop = makeBookMeta(
      "spheres-of-power",
      "Spheres of Power",
      "2014-09-01",
      "original",
    );
    const handbook = makeBookMeta(
      "test-handbook",
      "Test Handbook",
      "2018-01-01",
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
        ],
      },
      {
        meta: handbook,
        entries: [
          makeTrait(
            "armorist-self-id-trait",
            "Self ID Trait",
            "armorist",
            "armorist-arsenal-trick-sop",
            handbook.slug,
          ),
          makeArchetype(
            "self-id-arc",
            "Self ID Arc",
            "armorist",
            handbook.slug,
          ),
          makeArchetypeFeature(
            "self-id-arc-feature",
            "Self ID Feature",
            "self-id-arc",
            2,
            handbook.slug,
            { replaces: ["armorist-arsenal-trick-sop"] },
          ),
        ],
      },
    ]);

    const armoristSop = requireDefined(
      maps.classMap.get("power:armorist-sop"),
      "armorist-sop",
    );
    const result = resolveClassAttachments(
      armoristSop,
      featuresForClass(maps.classFeatureMap, armoristSop),
      sources,
    );

    expect(result.traits.map((t) => [t.id, t.featureId])).toEqual([
      ["armorist-self-id-trait", "armorist-arsenal-trick-sop"],
    ]);
    expect(
      result.archetypeFeatures.find((f) => f.id === "self-id-arc-feature")
        ?.replaces,
    ).toEqual(["armorist-arsenal-trick-sop"]);
  });

  it("guards shared attachment so colliding editionless Power classes never inherit editionless entries", () => {
    const bookA = makeBookMeta(
      "editionless-book-a",
      "Editionless Book A",
      "2017-01-01",
    );
    const bookB = makeBookMeta(
      "editionless-book-b",
      "Editionless Book B",
      "2018-01-01",
    );
    const bookC = makeBookMeta(
      "editionless-book-c",
      "Editionless Book C",
      "2019-01-01",
    );

    const { maps, sources } = buildTestCorpus([
      {
        meta: bookA,
        entries: [
          makeClass("mystic", "Mystic", bookA.slug),
          makeClassFeature(
            "mystic-gift",
            "Gift",
            "mystic",
            1,
            bookA.slug,
            true,
          ),
          makeTrait(
            "mystic-gift-a",
            "Gift A",
            "mystic",
            "mystic-gift",
            bookA.slug,
          ),
          makeArchetype("mystic-arc", "Mystic Arc", "mystic", bookA.slug),
          makeArchetypeFeature(
            "mystic-acf",
            "Mystic ACF",
            "mystic-alternate-class-features",
            1,
            bookA.slug,
            { replaces: ["mystic-gift"], isAlternateClassFeature: true },
          ),
        ],
      },
      {
        meta: bookB,
        entries: [
          makeClass("mystic", "Mystic", bookB.slug),
          makeClassFeature(
            "mystic-gift",
            "Gift",
            "mystic",
            1,
            bookB.slug,
            true,
          ),
        ],
      },
      {
        meta: bookC,
        entries: [
          makeClass("mystic", "Mystic", bookC.slug, "power", "original"),
          makeClassFeature(
            "mystic-gift",
            "Gift",
            "mystic",
            1,
            bookC.slug,
            true,
          ),
        ],
      },
    ]);

    const editionlessSuffixed = [...maps.classMap.values()].find(
      (c) => c.sourceBook === bookB.slug,
    );
    const editionedSuffixed = [...maps.classMap.values()].find(
      (c) => c.sourceBook === bookC.slug,
    );
    const clsB = requireDefined(
      editionlessSuffixed,
      "editionless suffixed class",
    );
    const clsC = requireDefined(editionedSuffixed, "editioned suffixed class");

    expect(clsB.canonicalId).toBe("mystic");
    expect(clsC.canonicalId).toBe("mystic");

    const resB = resolveClassAttachments(
      clsB,
      featuresForClass(maps.classFeatureMap, clsB),
      sources,
    );
    expect(resB.traits).toEqual([]);
    expect(resB.archetypes).toEqual([]);
    expect(resB.acfFeatures).toEqual([]);
    expect(resB.archetypeFeatures).toEqual([]);

    const resC = resolveClassAttachments(
      clsC,
      featuresForClass(maps.classFeatureMap, clsC),
      sources,
    );
    expect(resC.traits.map((t) => t.id)).toEqual(["mystic-gift-a"]);
    expect(resC.archetypes.map((a) => a.id)).toEqual(["mystic-arc"]);
    expect(resC.acfFeatures.map((a) => a.id)).toEqual(["mystic-acf"]);
  });
});

const REAL_CONTENT_ROOT = path.resolve(
  __dirname,
  "../../sites/spheres/src/content",
);
const POWER_CLASS_SUBDIRS = [
  "classes",
  "class-features",
  "class-traits",
  "archetypes",
  "archetype-features",
] as const;

function collectMarkdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath));
    } else if (entry.name.endsWith(".md")) {
      results.push(fullPath);
    }
  }
  return results;
}

function loadRealPowerClassCorpus() {
  const books: Array<{
    slug: string;
    publishedDate: string;
    sourceBookTitle: string;
    edition?: PowerEdition;
    entries: AnyEntry[];
  }> = [];
  const bookMetaMap = new Map<string, BookMeta>();

  for (const dir of fs.readdirSync(REAL_CONTENT_ROOT, {
    withFileTypes: true,
  })) {
    if (!dir.isDirectory()) continue;
    const bookRoot = path.join(REAL_CONTENT_ROOT, dir.name);
    const metaPath = path.join(bookRoot, "_book.yaml");
    if (!fs.existsSync(metaPath)) continue;
    const meta: BookMeta = {
      slug: dir.name,
      ...(parseYaml(fs.readFileSync(metaPath, "utf8")) as Omit<
        BookMeta,
        "slug"
      >),
    };
    bookMetaMap.set(dir.name, meta);

    const files = POWER_CLASS_SUBDIRS.flatMap((subdir) =>
      collectMarkdownFiles(path.join(bookRoot, "power", subdir)),
    );
    if (files.length === 0) continue;

    const entries: AnyEntry[] = [];
    for (const file of files) {
      const rel = path.relative(bookRoot, file).replace(/\\/g, "/");
      const raw = fs.readFileSync(file, "utf8");
      const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!match) continue;
      const normalized = normalizeEntryData(
        parseYaml(match[1]) as Record<string, unknown>,
        rel,
        meta.system,
      );
      entries.push({ ...normalized, sourceBook: dir.name } as AnyEntry);
    }
    books.push({
      slug: dir.name,
      publishedDate: meta.publishedDate,
      sourceBookTitle: meta.title,
      edition: meta.edition,
      entries,
    });
  }

  const store = buildSpheresEntryStore(books, { bookMetaMap });
  const maps = {
    classMap: store.of<ClassEntry>("class"),
    classFeatureMap: store.of<ClassFeatureEntry>("class-feature"),
    classTraitMap: store.of<ClassTraitEntry>("class-trait"),
    archetypeMap: store.of<ArchetypeEntry>("archetype"),
    archetypeFeatureMap: store.of<ArchetypeFeatureEntry>("archetype-feature"),
    bookMetaMap: store.books,
  };
  const sources: ClassAttachmentSources = {
    classTraits: [...maps.classTraitMap.values()],
    archetypes: [...maps.archetypeMap.values()],
    archetypeFeatures: [...maps.archetypeFeatureMap.values()],
    bookMetaMap: maps.bookMetaMap,
  };
  return { maps, sources };
}

describe("resolveClassAttachments real-content integration (SPEC V67)", () => {
  const { maps, sources } = loadRealPowerClassCorpus();

  it("resolves all shifter-sop traits, ACFs, and archetype targets against real content", () => {
    const shifterSop = requireDefined(
      maps.classMap.get("power:shifter-sop"),
      "shifter-sop",
    );
    const features = featuresForClass(maps.classFeatureMap, shifterSop);
    const featureIds = new Set(features.map((f) => f.id));
    const result = resolveClassAttachments(shifterSop, features, sources);

    expect(result.traits.length).toBeGreaterThan(0);
    for (const trait of result.traits) {
      expect(featureIds.has(trait.featureId)).toBe(true);
    }
    expect(result.traits.map((t) => t.id)).toContain("shifter-defensive-shift");
    expect(result.traits.map((t) => t.id)).toContain("shifter-poison-sop");
    expect(result.traits.map((t) => t.id)).not.toContain("shifter-poison");

    const enhancedDefense = requireDefined(
      result.acfFeatures.find((f) => f.id === "shifter-enhanced-defense"),
      "shifter-enhanced-defense",
    );
    expect(enhancedDefense.replaces).toEqual([
      "shifter-enhanced-attacks-su-sop",
    ]);

    for (const af of result.archetypeFeatures) {
      for (const target of [...(af.replaces ?? []), ...(af.alters ?? [])]) {
        expect(featureIds.has(target)).toBe(true);
      }
    }
  });

  it("remaps suffixed replaces/alters targets for dreamtwister, immersed, and inspired-inventor onto fey-adept-sop features", () => {
    const feyAdeptSop = requireDefined(
      maps.classMap.get("power:fey-adept-sop"),
      "fey-adept-sop",
    );
    const features = featuresForClass(maps.classFeatureMap, feyAdeptSop);
    const featureIds = new Set(features.map((f) => f.id));
    const result = resolveClassAttachments(feyAdeptSop, features, sources);

    expect(result.archetypes.map((a) => a.id)).toEqual(
      expect.arrayContaining(["dreamtwister", "immersed", "inspired-inventor"]),
    );

    const targetArchetypes = new Set([
      "dreamtwister",
      "immersed",
      "inspired-inventor",
    ]);
    const relevantFeatures = result.archetypeFeatures.filter((af) =>
      targetArchetypes.has(af.archetypeId),
    );
    const byId = new Map(relevantFeatures.map((af) => [af.id, af]));

    const expectedTargets: Array<{
      id: string;
      replaces?: string[];
      alters?: string[];
    }> = [
      {
        id: "dreamtwister-cosmic-dreamkeeper",
        replaces: ["fey-adept-hide-in-plain-sight"],
      },
      {
        id: "dreamtwister-delusionist",
        replaces: ["fey-adept-master-illusionist", "fey-adept-fey-magic-sop"],
      },
      {
        id: "dreamtwister-freudian-slip",
        replaces: ["fey-adept-truesight"],
      },
      {
        id: "dreamtwister-being-of-dreams",
        replaces: ["fey-adept-feytouched-sop"],
      },
      {
        id: "dreamtwister-unrelenting-nightmare",
        replaces: ["fey-adept-permanent-illusion-sop"],
      },
      {
        id: "immersed-extended-illusions",
        replaces: ["fey-adept-hide-in-plain-sight"],
        alters: ["fey-adept-permanent-illusion-sop"],
      },
      {
        id: "immersed-illusion-specialty",
        replaces: ["fey-adept-truesight"],
      },
      {
        id: "inspired-inventor-blended-training",
        replaces: ["fey-adept-magic-talents-sop"],
      },
      {
        id: "inspired-inventor-proficiencies",
        alters: ["fey-adept-weapon-and-armor-proficiency-sop"],
      },
      {
        id: "inspired-inventor-technical-inspiration",
        replaces: ["fey-adept-master-illusionist"],
      },
      {
        id: "inspired-inventor-unknown-energetics",
        alters: ["fey-adept-shadowstuff-sop"],
      },
      {
        id: "inspired-inventor-miraculous-builder",
        replaces: ["fey-adept-truesight"],
      },
      {
        id: "inspired-inventor-manifold-technologies",
        replaces: [
          "fey-adept-hide-in-plain-sight",
          "fey-adept-see-in-darkness",
        ],
      },
      {
        id: "inspired-inventor-of-my-own-invention",
        replaces: ["fey-adept-feytouched-sop"],
      },
    ];

    for (const expected of expectedTargets) {
      const feature = requireDefined(byId.get(expected.id), expected.id);
      if (expected.replaces) {
        expect(feature.replaces).toEqual(expected.replaces);
      }
      if (expected.alters) {
        expect(feature.alters).toEqual(expected.alters);
      }
    }

    // Multiple features of one archetype may share a base feature without conflict (SPEC V45 / B43).
    const inventorSwapFeatures = relevantFeatures
      .filter((af) => af.archetypeId === "inspired-inventor")
      .map((af) => ({
        featureId: af.id,
        name: af.name,
        archetypeId: af.archetypeId,
        level: af.level,
        replaces: af.replaces ?? [],
        alters: af.alters ?? [],
        mutuallyExclusive: af.mutuallyExclusive !== false,
        classOverrides: af.classOverrides ?? {},
      }));
    expect(findArchetypeConflict(inventorSwapFeatures)).toBeNull();

    const resolvedTargets = relevantFeatures.flatMap((af) => [
      ...(af.replaces ?? []),
      ...(af.alters ?? []),
    ]);
    expect(resolvedTargets.length).toBeGreaterThanOrEqual(9);
    for (const target of resolvedTargets) {
      expect(featureIds.has(target)).toBe(true);
    }
  });

  it("keeps editionless attachments working on -sop classes even when a Polished rework suffixes Ultimate to -usop", () => {
    const polished = makeBookMeta(
      "diamond-polished-shifter",
      "Diamond Polished Shifter",
      "2026-01-01",
      "polished",
    );
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2019-12-12",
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

    const { maps, sources } = buildTestCorpus([
      {
        meta: polished,
        entries: [
          makeClass("shifter", "Shifter", polished.slug),
          makeClassFeature(
            "shifter-bestial-trait",
            "Bestial Trait",
            "shifter",
            2,
            polished.slug,
            true,
          ),
        ],
      },
      {
        meta: usop,
        entries: [
          makeClass("shifter", "Shifter", usop.slug),
          makeClassFeature(
            "shifter-bestial-trait",
            "Bestial Trait",
            "shifter",
            2,
            usop.slug,
            true,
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
            2,
            sop.slug,
            true,
          ),
        ],
      },
      {
        meta: cots,
        entries: [
          makeTrait(
            "shifter-shared-trait",
            "Shared Trait",
            "shifter",
            "shifter-bestial-trait",
            cots.slug,
          ),
          makeArchetype(
            "martial-shifter",
            "Martial Shifter",
            "shifter",
            cots.slug,
          ),
          makeArchetypeFeature(
            "martial-shifter-trait-swap",
            "Trait Swap",
            "martial-shifter",
            2,
            cots.slug,
            { replaces: ["shifter-bestial-trait"] },
          ),
          makeArchetypeFeature(
            "shifter-shared-acf",
            "Shared ACF",
            "shifter-alternate-class-features",
            2,
            cots.slug,
            {
              replaces: ["shifter-bestial-trait"],
              isAlternateClassFeature: true,
            },
          ),
        ],
      },
    ]);

    const sopShifter = requireDefined(
      maps.classMap.get("power:shifter-sop"),
      "power:shifter-sop",
    );
    const sopFeatures = featuresForClass(maps.classFeatureMap, sopShifter);
    const resolved = resolveClassAttachments(sopShifter, sopFeatures, sources);

    expect(resolved.traits.map((t) => [t.id, t.featureId])).toEqual([
      ["shifter-shared-trait", "shifter-bestial-trait-sop"],
    ]);
    expect(resolved.archetypes.map((a) => a.id)).toEqual(["martial-shifter"]);
    expect(resolved.acfFeatures.map((a) => [a.id, a.replaces])).toEqual([
      ["shifter-shared-acf", ["shifter-bestial-trait-sop"]],
    ]);
    const swapFeature = requireDefined(
      resolved.archetypeFeatures.find(
        (f) => f.id === "martial-shifter-trait-swap",
      ),
      "martial-shifter-trait-swap",
    );
    expect(swapFeature.replaces).toEqual(["shifter-bestial-trait-sop"]);
  });

  it("builds sorted, deduplicated class archetype & ACF link lists with edition provenance", () => {
    const usop = makeBookMeta(
      "ultimate-spheres-of-power",
      "Ultimate Spheres of Power",
      "2019-12-12",
      "ultimate",
    );
    const drs: BookMeta = {
      slug: "diamond-polished-spheres-dark-sphere",
      title: "Diamond-Polished Spheres: Dark Sphere",
      publisher: "Diamond Recreational Studios",
      publishedDate: "2024-10-06",
      edition: "polished",
    };
    const origin = makeBookMeta(
      "spheres-of-origin",
      "Spheres of Origin",
      "2020-01-01",
    );
    const bookMetaMap = new Map<string, BookMeta>([
      [usop.slug, usop],
      [drs.slug, drs],
      [origin.slug, origin],
    ]);

    const warshifter = makeArchetype(
      "warshifter",
      "Warshifter",
      "shifter",
      usop.slug,
    );
    const protean = makeArchetype("protean", "Protean", "shifter", usop.slug);
    const championShifter = makeArchetype(
      "champion-shifter",
      "Champion Shifter",
      "shifter",
      drs.slug,
    );
    const acf = makeArchetypeFeature(
      "shifter-enhanced-defense",
      "Alternate Class Feature: Enhanced Defense",
      "shifter-alternate-class-features",
      1,
      origin.slug,
      { isAlternateClassFeature: true },
    );

    const lists = buildClassArchetypeLists({
      classSystem: "power",
      classId: "shifter",
      classEdition: "ultimate",
      archetypes: [warshifter, protean, warshifter, championShifter],
      acfFeatures: [acf, acf],
      bookMetaMap,
      supersededArchetypeKeys: new Set(["power:protean"]),
      entryPolicy: spheresEntryPolicy,
    });

    expect(lists.sectionLabel).toBe("Archetypes & Alternate Class Features");
    expect(lists.tocLabel).toBe("Archetypes");
    expect(lists.archetypeLinks).toEqual([
      {
        id: "champion-shifter",
        name: "Champion Shifter",
        path: "/power/classes/shifter/champion-shifter/",
        sourceBookTitle: "Diamond-Polished Spheres: Dark Sphere",
        prefSystem: "power",
        provenance: "pub:diamond-recreational-studios edition:polished",
      },
      {
        id: "protean",
        name: "Protean",
        path: "/power/classes/shifter/protean/",
        sourceBookTitle: "Ultimate Spheres of Power",
        prefSystem: "power",
        provenance: "pub:drop-dead-studios superseded:polished",
      },
      {
        id: "warshifter",
        name: "Warshifter",
        path: "/power/classes/shifter/warshifter/",
        sourceBookTitle: "Ultimate Spheres of Power",
        prefSystem: "power",
        provenance: "pub:drop-dead-studios",
      },
    ]);
    expect(lists.acfLinks).toEqual([
      {
        id: "shifter-enhanced-defense",
        name: "Enhanced Defense",
        path: "/power/classes/shifter/alternate-class-features/shifter-enhanced-defense/",
        sourceBookTitle: "Spheres of Origin",
        prefSystem: "power",
        provenance: "pub:drop-dead-studios",
      },
    ]);

    const acfOnly = buildClassArchetypeLists({
      classSystem: "power",
      classId: "shifter",
      archetypes: [],
      acfFeatures: [acf],
      bookMetaMap,
      entryPolicy: spheresEntryPolicy,
    });
    expect(acfOnly.sectionLabel).toBe("Alternate Class Features");
    expect(acfOnly.tocLabel).toBe("Alternate Class Features");
  });

  it("renders ClassArchetypesSection at the bottom of class pages alongside FavoredClassBonuses and in the TOC", () => {
    const classPageSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/pages/[system]/classes/[class].astro",
      ),
      "utf8",
    );
    const classDetailSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "packages/pf1e/src/components/ClassDetailContent.astro",
      ),
      "utf8",
    );
    const classRoutesSrc = fs.readFileSync(
      path.resolve(process.cwd(), "packages/pf1e/src/lib/classPageRoutes.ts"),
      "utf8",
    );
    expect(classPageSrc).toContain("<ClassDetailContent");
    expect(classDetailSrc).not.toContain('class="class-archetypes-links"');
    expect(classDetailSrc).toContain("<ArchetypeSwapper");
    expect(classDetailSrc).toContain("<ClassArchetypesSection");
    expect(classRoutesSrc).toContain("Class Options");

    const archetypesIdx = classDetailSrc.indexOf("<ClassArchetypesSection");
    const fcbIdx = classDetailSrc.indexOf("<FavoredClassBonuses");
    const featuresIdx = classDetailSrc.indexOf("<ClassFeatureBlock");
    expect(featuresIdx).toBeGreaterThan(-1);
    expect(archetypesIdx).toBeGreaterThan(featuresIdx);
    expect(fcbIdx).toBeGreaterThan(archetypesIdx);
  });
});
