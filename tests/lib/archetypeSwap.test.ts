import fs from "node:fs";
import path from "node:path";
import {
  boundLevels,
  describeConflict,
  findArchetypeConflict,
  isArchetypeCompatible,
  pickReplacers,
  planArchetypeSwap,
  type SwapFeature,
} from "@spheres-wiki/pf1e/lib/archetypeSwap";
import { resolveClassAttachments } from "@spheres-wiki/pf1e/lib/classAttachments";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import { SPHERES_CROSS_EDITION_FEATURE_ALIASES } from "../../sites/spheres/src/spheres/lib/classFeatureRoutes";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization";
import type {
  AnyEntry,
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
} from "../../sites/spheres/src/spheres/types";

function feature(
  featureId: string,
  archetypeId: string,
  extra: Partial<SwapFeature> = {},
): SwapFeature {
  return {
    featureId,
    name: featureId,
    archetypeId,
    level: 1,
    replaces: [],
    alters: [],
    mutuallyExclusive: true,
    classOverrides: {},
    ...extra,
  };
}

const upper = (id: string) => id.toUpperCase();

describe("archetype conflicts", () => {
  it("never conflicts between the features of one archetype", () => {
    const own = [
      feature("a", "one", { replaces: ["bond"] }),
      feature("b", "one", { replaces: ["bond"] }),
      feature("c", "one", { alters: ["bond"] }),
      feature("d", "one", { alters: ["bond"] }),
      feature("e", "one", { classOverrides: { "hit-die": "d8" } }),
      feature("f", "one", { classOverrides: { "hit-die": "d6" } }),
    ];
    expect(findArchetypeConflict(own)).toBeNull();
  });

  it.each([
    [
      { replaces: ["bond"] },
      { replaces: ["bond"] },
      "Archetypes ONE and TWO both attempt to replace the same feature (Bond).",
    ],
    [
      { alters: ["bond"] },
      { replaces: ["bond"] },
      "Archetype TWO replaces and ONE alters the same feature (Bond).",
    ],
    [
      { alters: ["bond"] },
      { alters: ["bond"] },
      "Archetypes ONE and TWO both attempt to alter the same feature (Bond).",
    ],
    [
      { classOverrides: { hitDie: "8" } },
      { classOverrides: { hitDie: "6" } },
      "Archetypes ONE and TWO both attempt to override the same class property (hit die).",
    ],
    [
      { classOverrides: { classSkills: "Diplomacy" } },
      { classOverrides: { classSkills: "Stealth" } },
      "Archetypes ONE and TWO both attempt to override the same class property (class skills).",
    ],
  ])("describes a conflict between two archetypes (%#)", (a, b, message) => {
    const conflict = findArchetypeConflict([
      feature("a", "one", a),
      feature("b", "two", b),
    ]);
    expect(conflict).not.toBeNull();
    if (!conflict) return;
    expect(describeConflict(conflict, upper, () => "Bond")).toBe(message);
  });

  it("lets a non-exclusive feature stack with a standard exclusive archetype", () => {
    expect(
      findArchetypeConflict([
        feature("a", "one", { alters: ["bond"], mutuallyExclusive: false }),
        feature("b", "two", { replaces: ["bond"], mutuallyExclusive: true }),
      ]),
    ).toBeNull();
  });

  it("scopes nonExclusiveTargets to listed targets while keeping other targets exclusive", () => {
    const mixed = feature("a", "apex", {
      replaces: ["lingering"],
      alters: ["extended"],
      mutuallyExclusive: true,
      nonExclusiveTargets: ["extended"],
    });
    expect(
      findArchetypeConflict([
        mixed,
        feature("b", "protean", { replaces: ["extended"] }),
      ]),
    ).toBeNull();
    expect(
      findArchetypeConflict([
        mixed,
        feature("c", "other", { replaces: ["lingering"] }),
      ]),
    ).toMatchObject({ kind: "replace", target: "lingering" });
  });

  it("treats mutuallyExclusive: false as non-exclusive for all targets even when nonExclusiveTargets is set", () => {
    const nonExclusive = feature("a", "one", {
      replaces: ["lingering"],
      alters: ["extended"],
      mutuallyExclusive: false,
      nonExclusiveTargets: ["extended"],
    });
    expect(
      findArchetypeConflict([
        nonExclusive,
        feature("b", "two", { replaces: ["lingering"] }),
      ]),
    ).toBeNull();
    expect(
      findArchetypeConflict([
        nonExclusive,
        feature("c", "two", { replaces: ["extended"] }),
      ]),
    ).toBeNull();
    expect(
      isArchetypeCompatible(
        "two",
        ["one"],
        [nonExclusive, feature("b", "two", { replaces: ["lingering"] })],
      ),
    ).toBe(true);
  });

  it("allows two archetypes replacing disjoint bound levels of one base feature", () => {
    const baseNames = new Map([["inventions", "Inventions"]]);
    const a = feature("moldable", "innovator", {
      level: 1,
      replaces: ["inventions"],
      html: "<p>This replaces the invention gained at 1st level.</p>",
    });
    const b = feature("experiment", "mythbreaker", {
      level: 3,
      replaces: ["inventions"],
      html: "<p>This replaces the invention gained at 3rd level.</p>",
    });
    const overlap = feature("clash", "other", {
      level: 1,
      replaces: ["inventions"],
      html: "<p>This replaces the invention gained at 1st level.</p>",
    });
    expect(findArchetypeConflict([a, b], baseNames)).toBeNull();
    expect(
      isArchetypeCompatible("mythbreaker", ["innovator"], [a, b], baseNames),
    ).toBe(true);
    expect(findArchetypeConflict([a, overlap], baseNames)).toMatchObject({
      kind: "replace",
      target: "inventions",
    });
  });

  it("checks a candidate against the selected archetypes only", () => {
    const features = [
      feature("a", "one", { replaces: ["bond"] }),
      feature("b", "one", { replaces: ["bond"] }),
      feature("c", "two", { alters: ["bond"] }),
    ];
    expect(isArchetypeCompatible("one", [], features)).toBe(true);
    expect(isArchetypeCompatible("one", ["one"], features)).toBe(true);
    expect(isArchetypeCompatible("two", ["one"], features)).toBe(false);
  });

  it("reports symmetric conflict detection without duplicating unordered pairs", () => {
    const features = [
      feature("a", "one", { replaces: ["bond"], alters: ["training"] }),
      feature("b", "two", { alters: ["bond"], replaces: ["training"] }),
    ];
    expect(findArchetypeConflict(features)).toEqual({
      kind: "replace-alter",
      target: "bond",
      first: "one",
      second: "two",
    });
    expect(isArchetypeCompatible("two", ["one"], features)).toBe(false);
    expect(isArchetypeCompatible("one", ["two"], features)).toBe(false);
  });
});

describe("planArchetypeSwap", () => {
  const baseIds = new Set(["bond", "training", "trick"]);

  it("gives every replacement its own card", () => {
    const plan = planArchetypeSwap(baseIds, [
      feature("late", "one", { level: 9, replaces: ["bond"] }),
      feature("early", "one", { level: 1, replaces: ["bond"] }),
    ]);
    expect(plan.cards.map((c) => [c.feature.featureId, c.slot])).toEqual([
      ["early", "bond"],
      ["late", null],
    ]);
    expect(plan.hidden).toEqual([]);
  });

  it("uses the next free base card and hides the rest", () => {
    const plan = planArchetypeSwap(baseIds, [
      feature("impaler", "one", { level: 2, replaces: ["trick"] }),
      feature("shroud", "one", { level: 3, replaces: ["training", "trick"] }),
      feature("vajra", "one", { replaces: ["bond", "missing"] }),
    ]);
    expect(plan.cards.map((c) => [c.feature.featureId, c.slot])).toEqual([
      ["vajra", "bond"],
      ["impaler", "trick"],
      ["shroud", "training"],
    ]);
    expect(plan.hidden).toEqual([]);

    const both = planArchetypeSwap(baseIds, [
      feature("merge", "one", { replaces: ["bond", "trick"] }),
    ]);
    expect(both.hidden).toEqual(["trick"]);
  });

  it("moves an alteration of a replaced feature to the replacement", () => {
    const plan = planArchetypeSwap(baseIds, [
      feature("blade", "one", { replaces: ["bond"], alters: ["training"] }),
      feature("tweak", "one", { level: 2, alters: ["bond"] }),
    ]);
    expect(
      plan.alterations.map((a) => [
        a.feature.featureId,
        a.targetId,
        a.hostId,
        a.reference,
      ]),
    ).toEqual([
      ["blade", "training", "training", true],
      ["tweak", "bond", "blade", false],
    ]);
  });

  it("gives a feature its own card when it touches no base card", () => {
    const plan = planArchetypeSwap(baseIds, [
      feature("new", "one"),
      feature("lost", "one", { alters: ["missing"] }),
    ]);
    expect(plan.cards.map((c) => c.slot)).toEqual([null, null]);
    expect(plan.alterations).toEqual([]);
  });
});

describe("pickReplacers", () => {
  const replacers = [
    feature("second", "one", { level: 2 }),
    feature("third", "one", { level: 3 }),
  ];
  const ids = (level: number) =>
    pickReplacers(replacers, level).map((f) => f.featureId);

  it("names the replacement gained at or before the level", () => {
    expect(ids(2)).toEqual(["second"]);
    expect(ids(4)).toEqual(["third"]);
    expect(ids(1)).toEqual(["second"]);
  });

  it("uses the latest array level at or before the target level", () => {
    const multi = [
      feature("scaling", "one", { level: [1, 7] }),
      feature("mid", "one", { level: 3 }),
    ];
    expect(pickReplacers(multi, 8).map((f) => f.featureId)).toEqual([
      "scaling",
    ]);
    expect(pickReplacers(multi, 4).map((f) => f.featureId)).toEqual(["mid"]);
  });
});

// ── Real content ────────────────────────────────────────────────────────────

const contentRoot = path.resolve("sites/spheres/src/content");

function loadClassArchetypes() {
  const bookMetaMap = new Map<string, BookMeta>();
  const books: Parameters<typeof buildSpheresEntryStore>[0][number][] = [];
  for (const slug of fs.readdirSync(contentRoot)) {
    const bookFile = path.join(contentRoot, slug, "_book.yaml");
    if (!fs.existsSync(bookFile)) continue;
    const meta = parseYaml(fs.readFileSync(bookFile, "utf8"));
    bookMetaMap.set(slug, { slug, ...meta });
    const files = fs.globSync(
      "*/{classes,class-features,archetypes,archetype-features}/**/*.md",
      { cwd: path.join(contentRoot, slug) },
    );
    const entries = files.sort().map((file) => {
      const text = fs.readFileSync(path.join(contentRoot, slug, file), "utf8");
      const [, frontmatter] = text.split(/^---\r?$/m);
      return {
        ...normalizeEntryData(parseYaml(frontmatter), file),
        sourceBook: slug,
      } as AnyEntry;
    });
    books.push({ ...meta, slug, sourceBookTitle: meta.title, entries });
  }
  const store = buildSpheresEntryStore(books);
  const sources = {
    classTraits: [],
    archetypes: [...store.values<ArchetypeEntry>("archetype")],
    archetypeFeatures: [
      ...store.values<ArchetypeFeatureEntry>("archetype-feature"),
    ],
    bookMetaMap,
    featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
  };
  const systems = new Set(["power", "might", "guile", "champions"]);
  const allClassFeatures = [
    ...store.values<ClassFeatureEntry>("class-feature"),
  ];
  return [...store.values<ClassEntry>("class")]
    .filter((cls) => systems.has(cls.system))
    .flatMap((cls) => {
      const classFeatures = allClassFeatures.filter(
        (f) => f.system === cls.system && f.className === cls.id,
      );
      const attached = resolveClassAttachments(cls, classFeatures, sources);
      const features = attached.archetypeFeatures.map(toSwapFeature);
      const baseIds = new Set(classFeatures.map((f) => f.id));
      return [...Map.groupBy(features, (f) => f.archetypeId)].map(
        ([archetypeId, own]) => ({
          key: `${cls.system}/${cls.id}/${archetypeId}`,
          baseIds,
          features: own,
        }),
      );
    });
}

function toSwapFeature(entry: ArchetypeFeatureEntry): SwapFeature {
  return feature(
    entry.id,
    entry.isAlternateClassFeature ? entry.id : entry.archetypeId,
    {
      level: entry.level,
      replaces: entry.replaces ?? [],
      alters: entry.alters ?? [],
      mutuallyExclusive: entry.mutuallyExclusive !== false,
      classOverrides: entry.classOverrides ?? {},
    },
  );
}

describe("archetypes of real class pages", () => {
  const archetypes = loadClassArchetypes();

  it("has archetypes whose features share a base feature", () => {
    const sharing = archetypes.filter(({ features }) => {
      const touched = features.flatMap((f) => [...f.replaces, ...f.alters]);
      return new Set(touched).size < touched.length;
    });
    expect(sharing.map((a) => a.key)).toContain(
      "champions/dragoon/mech-dragoon",
    );
  });

  it("selects every archetype without a conflict", () => {
    const conflicting = archetypes
      .filter(({ features }) => findArchetypeConflict(features))
      .map((a) => a.key);
    expect(conflicting).toEqual([]);
  });

  it("shows every feature of every archetype on a card", () => {
    const missing = archetypes.flatMap(({ key, baseIds, features }) => {
      const plan = planArchetypeSwap(baseIds, features);
      const shown = new Set(
        [...plan.cards, ...plan.alterations].map((c) => c.feature.featureId),
      );
      return features
        .filter((f) => !shown.has(f.featureId))
        .map((f) => `${key}: ${f.featureId}`);
    });
    expect(missing).toEqual([]);
  });

  it("shows every alteration on the altered card or its replacement", () => {
    const missing = archetypes.flatMap(({ key, baseIds, features }) => {
      const plan = planArchetypeSwap(baseIds, features);
      return features.flatMap((f) => {
        const hosts = new Set([
          f.featureId,
          ...plan.alterations
            .filter((a) => a.feature === f)
            .map((a) => a.hostId),
        ]);
        return f.alters
          .filter((id) => baseIds.has(id))
          .filter(
            (id) => !hosts.has(plan.replaced.get(id)?.[0].featureId ?? id),
          )
          .map((id) => `${key}: ${f.featureId} -> ${id}`);
      });
    });
    expect(missing).toEqual([]);
  });

  it("blocks incompatible Bravo archetype stacks while keeping Dynamo + Eclectic compatible", () => {
    const bravoById = new Map(
      archetypes
        .filter(({ key }) => key.startsWith("guile/bravo/"))
        .map(({ key, features }) => [key.split("/")[2], features]),
    );
    const pairFeatures = (a: string, b: string) => [
      ...(bravoById.get(a) ?? []),
      ...(bravoById.get(b) ?? []),
    ];
    expect(
      findArchetypeConflict(pairFeatures("allusionist", "eclectic")),
    ).toEqual({
      kind: "replace-alter",
      target: "bravo-spontaneous-technique",
      first: "eclectic",
      second: "allusionist",
    });
    expect(
      findArchetypeConflict(pairFeatures("allusionist", "quicksilver")),
    ).not.toBeNull();
    expect(
      findArchetypeConflict(pairFeatures("quicksilver", "smasher")),
    ).not.toBeNull();
    expect(
      findArchetypeConflict(pairFeatures("serendipitist", "daredevil")),
    ).not.toBeNull();
    expect(
      findArchetypeConflict(pairFeatures("dynamo", "eclectic")),
    ).toBeNull();
  });
});

describe("boundLevels", () => {
  it.each([
    ["Bonus Feat", "This replaces the bonus feat gained at 8th level.", [8]],
    [
      "Bonus Feats",
      "This replaces the bonus feats gained by the raveler at 5th, 11th, and 17th levels.",
      [5, 11, 17],
    ],
    [
      "Material Imposition",
      "This replaces the scholar’s knack gained at 2nd level and the material imposition gained at 3rd level.",
      [3],
    ],
    [
      "Tension Boost",
      "This ability replaces the 2nd level tension boost and uncanny dodge.",
      [2],
    ],
    [
      "Uncanny Dodge (Ex)",
      "This ability replaces the 2nd level tension boost and uncanny dodge.",
      [],
    ],
    [
      "Prowess",
      "This replaces the prowess normally gained at 2nd level; she gains her first prowess at 5th level.",
      [2],
    ],
    [
      "Mystic Combat (Su)",
      "This replaces the mystic combat ability gained at 2nd level.",
      [2],
    ],
    [
      "Combat Feat",
      "This replaces the mystic combat at 2nd level, and the bonus combat feats at 4th and 8th levels.",
      [4, 8],
    ],
    [
      "Metaweaving",
      "This replaces the raveler's metaweaving class feature and their bonus feat gained at 5th level.",
      [],
    ],
    [
      "Bonus Feats",
      "This ability replaces the thaumaturge bonus feat at level 4.",
      [4],
    ],
    [
      "Bonus Talents",
      "This replaces the raveler's bonus talents gained at levels 2, 8, 14, and 20.",
      [2, 8, 14, 20],
    ],
    [
      "Bonus Feats",
      "This replaces the bonus feat at level 4 and grants 2 bonus skills.",
      [4],
    ],
    ["Dragon Bond (Su)", "This ability replaces dragon bond.", []],
    [
      "Combat Feat",
      "This replaces the bonus feat normally gained at 2nd level.",
      [2],
    ],
    [
      "Magic Talents",
      "This replaces the talent gained at first level and the mystic combat gained at 2nd level.",
      [1],
    ],
    [
      "Magic Talents",
      "This replaces the bonus talent gained at 1st level.",
      [1],
    ],
    [
      "Reaper Cult",
      "This ability replaces the cult ability gained at 1st level.",
      [1],
    ],
    [
      "Bonus Feats",
      "This replaces the bonus feat gained at 4th level and the bonus feat gained at 8th level.",
      [4, 8],
    ],
    [
      "Bonus Feats",
      "This replaces the 4th- and 8th-level bonus feats.",
      [4, 8],
    ],
    [
      "Invocations",
      "This replaces the invocations class feature gained at 1st level - the eldritch cultist gains access to invocations at 3rd level.",
      [1],
    ],
    [
      "Bestial Trait",
      "This replaces the bestial talent gained at 8th level.",
      [8],
    ],
    [
      "Scholar's Knack (Ex)",
      "This replaces the scholar's knack chosen at 6th level and mastered imposition.",
      [6],
    ],
    [
      "Material Imposition",
      "This replaces the material impositions at 3rd, 9th, and 15th levels as well as mastered imposition.",
      [3, 9, 15],
    ],
  ])("reads the levels of %s", (baseName, rules, levels) => {
    expect(boundLevels(`<p>${rules}</p>`, baseName)).toEqual(levels);
  });

  it("returns identical results across repeated memoized calls for the same baseName", () => {
    const html =
      "<p>This replaces the bonus feat gained at 4th and 8th levels.</p>";
    expect(boundLevels(html, "Bonus Feats")).toEqual([4, 8]);
    expect(boundLevels(html, "Bonus Feats")).toEqual([4, 8]);
    expect(
      boundLevels(
        "<p>This replaces the bonus feat gained at 2nd level.</p>",
        "Bonus Feats",
      ),
    ).toEqual([2]);
  });

  it("allows explicitly compatible archetype pairs while blocking unrelated conflicts", () => {
    const features = [
      feature("card-weaving", "Cardweaving", {
        archetypeId: "card-caster",
        alters: ["raveler-magicweaving"],
        compatibleWith: ["casting-raveler"],
      }),
      feature("focused-magicweaving", "Focused Magicweaving", {
        archetypeId: "casting-raveler",
        alters: ["raveler-magicweaving"],
      }),
      feature("martial-ravels", "Martial Ravels", {
        archetypeId: "martial-raveler",
        replaces: ["raveler-magicweaving"],
      }),
    ];
    expect(findArchetypeConflict([features[0], features[1]])).toBeNull();
    expect(findArchetypeConflict([features[0], features[2]])).toEqual({
      kind: "replace-alter",
      target: "raveler-magicweaving",
      first: "martial-raveler",
      second: "card-caster",
    });
  });
});
