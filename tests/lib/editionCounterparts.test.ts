import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { SYSTEMS } from "../../src/config/site";
import { buildArticleEditionCounterparts } from "../../src/lib/articleRoutes";
import {
  ARCHETYPE_PAIRING,
  buildEditionInfo,
  buildTalentEditionIndex,
  CLASS_PAIRING,
  CLASS_TRAIT_PAIRING,
  counterpartOptions,
  editionCacheKey,
  featPairing,
  getEditionInfo,
  indexPowerEditions,
  powerEntryEdition,
  preferredEditionEntry,
  SPHERE_PAIRING,
  talentEditionInfo,
  talentRouteSpheres,
} from "../../src/lib/editionCounterparts";
import { canonicalClassId } from "../../src/lib/entryIdentity";
import { normalizeEntryData } from "../../src/lib/entryNormalization";
import { buildResolvedMaps } from "../../src/lib/resolveEntries";
import { buildSystemIdIndex, editionLinks } from "../../src/lib/systems";
import type {
  ArchetypeEntry,
  ArticleEntry,
  BookMeta,
  ClassEntry,
  ClassTraitEntry,
  FeatEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "../../src/lib/types";

function book(slug: string, edition?: BookMeta["edition"]): BookMeta {
  return {
    slug,
    title: slug,
    publisher: "Drop Dead Studios",
    publishedDate: "2020-01-01",
    edition,
  };
}

const books = new Map<string, BookMeta>(
  [
    book("ultimate-spheres-of-power", "ultimate"),
    book("spheres-of-power", "original"),
    book("supplement"),
    book("spheres-of-might", undefined),
  ].map((meta) => [meta.slug, meta]),
);

const ULT = "ultimate-spheres-of-power";
const ORIG = "spheres-of-power";

const sphere = (id: string, over: Partial<SphereEntry> = {}): SphereEntry =>
  ({
    type: "sphere",
    id,
    name: id,
    system: "power",
    icon: id,
    sourceBook: ULT,
    tags: [],
    ...over,
  }) as SphereEntry;

const talent = (id: string, over: Partial<TalentEntry> = {}): TalentEntry =>
  ({
    type: "talent",
    id,
    name: id,
    system: "power",
    sphere: "fate",
    tier: "basic",
    sourceBook: ULT,
    tags: [],
    ...over,
  }) as TalentEntry;

describe("powerEntryEdition", () => {
  it("reads the book edition, then the entry override", () => {
    expect(powerEntryEdition(sphere("fate"), books)).toBe("ultimate");
    expect(powerEntryEdition(sphere("fate", { sourceBook: ORIG }), books)).toBe(
      "original",
    );
    expect(
      powerEntryEdition(
        sphere("fate", { sourceBook: "supplement", edition: "original" }),
        books,
      ),
    ).toBe("original");
  });

  it("has no edition for shared or non-Power entries", () => {
    expect(
      powerEntryEdition(sphere("fate", { sourceBook: "supplement" }), books),
    ).toBeUndefined();
    expect(
      powerEntryEdition(
        sphere("brawl", { system: "might", sourceBook: ULT }),
        books,
      ),
    ).toBeUndefined();
  });
});

describe("indexPowerEditions and preferredEditionEntry", () => {
  it("prefers the core book, then the unsuffixed id, then id order", () => {
    const supplement = (id: string, canonicalId?: string) =>
      sphere(id, {
        sourceBook: "supplement",
        edition: "ultimate",
        canonicalId,
      });
    const index = indexPowerEditions(
      [
        supplement("fate-b", "fate"),
        supplement("fate"),
        sphere("fate-u", { canonicalId: "fate" }),
      ],
      books,
    );
    // The core book wins over an unsuffixed supplement id.
    expect(index.get("ultimate:fate")?.id).toBe("fate-u");

    const noCore = indexPowerEditions(
      [
        supplement("fate-b", "fate"),
        supplement("fate"),
        supplement("fate-a", "fate"),
      ],
      books,
    );
    // Without a core entry the unsuffixed id wins, then id order.
    expect(noCore.get("ultimate:fate")?.id).toBe("fate");
    const suffixedOnly = indexPowerEditions(
      [supplement("fate-b", "fate"), supplement("fate-a", "fate")],
      books,
    );
    expect(suffixedOnly.get("ultimate:fate")?.id).toBe("fate-a");
  });

  it("keys on scope so same-id entries in different parents stay apart", () => {
    const talents = [
      talent("blast", { sphere: "fate" }),
      talent("blast", { sphere: "war" }),
    ];
    const scoped = indexPowerEditions(talents, books, (t) => t.sphere);
    expect(scoped.size).toBe(2);
    expect(indexPowerEditions(talents, books).size).toBe(1);
  });

  it("picks the preferred candidate of one edition", () => {
    const candidates = [
      sphere("a", { sourceBook: "supplement", edition: "original" }),
      sphere("b", { sourceBook: ORIG }),
      sphere("c", { sourceBook: ULT }),
    ];
    expect(preferredEditionEntry(candidates, "original", books)?.id).toBe("b");
    expect(preferredEditionEntry(candidates, "ultimate", books)?.id).toBe("c");
    expect(preferredEditionEntry([], "original", books)).toBeUndefined();
  });
});

describe("buildEditionInfo — spheres and classes", () => {
  it("pairs spheres both ways by canonical id", () => {
    const info = buildEditionInfo(
      [
        sphere("fate"),
        sphere("fate-sop", { sourceBook: ORIG, canonicalId: "fate" }),
        sphere("lonely"),
      ],
      books,
      SPHERE_PAIRING,
    );
    expect(info.get("power:fate")).toEqual({
      currentEdition: "ultimate",
      counterpart: {
        edition: "original",
        label: "Original",
        href: "/power/fate-sop/",
      },
    });
    expect(info.get("power:fate-sop")?.counterpart).toEqual({
      edition: "ultimate",
      label: "Ultimate",
      href: "/power/fate/",
    });
    expect(info.get("power:lonely")).toEqual({
      currentEdition: "ultimate",
      counterpart: undefined,
    });
  });

  it("skips non-Power and editionless entries", () => {
    const info = buildEditionInfo(
      [
        sphere("brawl", { system: "might" }),
        sphere("shared", { sourceBook: "supplement" }),
      ],
      books,
      SPHERE_PAIRING,
    );
    expect(info.size).toBe(0);
  });

  it("pairs classes at class routes", () => {
    const cls = (id: string, over: Partial<ClassEntry> = {}) =>
      ({
        type: "class",
        id,
        name: id,
        system: "power",
        sourceBook: ULT,
        tags: [],
        ...over,
      }) as ClassEntry;
    const info = buildEditionInfo(
      [
        cls("shifter"),
        cls("shifter-sop", { sourceBook: ORIG, canonicalId: "shifter" }),
      ],
      books,
      CLASS_PAIRING,
    );
    expect(
      getEditionInfo(info, { system: "power", id: "shifter" })?.counterpart
        ?.href,
    ).toBe("/power/classes/shifter-sop/");
    expect(
      getEditionInfo(info, { system: "power", id: "shifter-sop" })?.counterpart
        ?.href,
    ).toBe("/power/classes/shifter/");
  });
});

describe("buildEditionInfo — scoped by parent", () => {
  const trait = (
    id: string,
    className: string,
    over: Partial<ClassTraitEntry> = {},
  ) =>
    ({
      type: "class-trait",
      id,
      name: id,
      system: "power",
      className,
      featureId: "f",
      sourceBook: ULT,
      tags: [],
      ...over,
    }) as ClassTraitEntry;

  it("pairs class traits within the same canonical class only", () => {
    const info = buildEditionInfo(
      [
        trait("rage", "shifter"),
        trait("rage-sop", "shifter-sop", {
          sourceBook: ORIG,
          canonicalId: "rage",
          canonicalClassName: "shifter",
        }),
        // Same trait id under another class must not cross-pair.
        trait("rage-sop-2", "armorist-sop", {
          sourceBook: ORIG,
          canonicalId: "rage",
          canonicalClassName: "armorist",
        }),
      ],
      books,
      CLASS_TRAIT_PAIRING,
    );
    expect(info.get("power:rage")?.counterpart?.href).toBe(
      "/power/classes/shifter-sop/traits/rage-sop/",
    );
    expect(info.get("power:rage-sop")?.counterpart?.href).toBe(
      "/power/classes/shifter/traits/rage/",
    );
    expect(info.get("power:rage-sop-2")?.counterpart).toBeUndefined();
  });

  it("falls back to the -sop suffix when no canonical class name is recorded", () => {
    expect(canonicalClassId("shifter-sop")).toBe("shifter");
    expect(canonicalClassId("shifter-sop-2")).toBe("shifter");
    expect(canonicalClassId("shifter-x", "shifter")).toBe("shifter");
    const info = buildEditionInfo(
      [
        trait("rage", "shifter"),
        trait("rage-sop", "shifter-sop", {
          sourceBook: ORIG,
          canonicalId: "rage",
        }),
      ],
      books,
      CLASS_TRAIT_PAIRING,
    );
    expect(info.get("power:rage")?.counterpart?.href).toBe(
      "/power/classes/shifter-sop/traits/rage-sop/",
    );
  });

  it("pairs archetypes within the same canonical class", () => {
    const archetype = (
      id: string,
      className: string,
      over: Partial<ArchetypeEntry> = {},
    ) =>
      ({
        type: "archetype",
        id,
        name: id,
        system: "power",
        className,
        sourceBook: ULT,
        tags: [],
        ...over,
      }) as ArchetypeEntry;
    const info = buildEditionInfo(
      [
        archetype("spheres-fighter", "fighter"),
        archetype("spheres-fighter-sop", "fighter", {
          sourceBook: ORIG,
          canonicalId: "spheres-fighter",
        }),
        archetype("spheres-rogue", "rogue"),
      ],
      books,
      ARCHETYPE_PAIRING,
    );
    expect(info.get("power:spheres-fighter")?.counterpart?.href).toBe(
      "/power/classes/fighter/spheres-fighter-sop/",
    );
    expect(info.get("power:spheres-rogue")?.counterpart).toBeUndefined();
  });
});

describe("featPairing", () => {
  it("pairs feats by canonical id with category-derived routes", () => {
    const tagMap = new Map<string, TagEntry>();
    const feat = (id: string, over: Partial<FeatEntry> = {}) =>
      ({
        type: "feat",
        id,
        name: id,
        system: "power",
        sphere: "fate",
        sourceBook: ULT,
        tags: [],
        ...over,
      }) as FeatEntry;
    const info = buildEditionInfo(
      [
        feat("lucky"),
        feat("lucky-sop", { sourceBook: ORIG, canonicalId: "lucky" }),
      ],
      books,
      featPairing(tagMap),
    );
    const counterpart = info.get("power:lucky")?.counterpart;
    expect(counterpart?.edition).toBe("original");
    expect(counterpart?.href).toMatch(/^\/power\/feats\/[^/]+\/lucky-sop\/$/);
    expect(info.get("power:lucky-sop")?.counterpart?.href).toMatch(
      /^\/power\/feats\/[^/]+\/lucky\/$/,
    );
  });
});

describe("talentEditionInfo", () => {
  const spheres = [
    sphere("fate"),
    sphere("fate-sop", { sourceBook: ORIG, canonicalId: "fate" }),
    sphere("war"),
    sphere("war-sop", { sourceBook: ORIG, canonicalId: "war" }),
  ];
  const sphereById = new Map(spheres.map((s) => [s.id, s]));
  const talents = [
    talent("curse", { sphere: "fate" }),
    talent("curse-sop", {
      sphere: "fate-sop",
      canonicalSphere: "fate",
      canonicalId: "curse",
      sourceBook: ORIG,
    }),
    // Same id in another sphere never pairs with the Fate talent.
    talent("curse-war", { sphere: "war", canonicalId: "curse" }),
  ];
  const index = buildTalentEditionIndex(talents, spheres, books);
  const route = (id: string): SphereEntry => {
    const found = sphereById.get(id);
    if (!found) throw new Error(`Missing test sphere ${id}`);
    return found;
  };

  it("pairs a talent with its other-edition talent on the matching sphere", () => {
    expect(talentEditionInfo(talents[0], route("fate"), index)).toEqual({
      currentEdition: "ultimate",
      counterpart: {
        edition: "original",
        label: "Original",
        href: "/power/fate-sop/curse-sop/",
      },
    });
    expect(
      talentEditionInfo(talents[1], route("fate-sop"), index)?.counterpart
        ?.href,
    ).toBe("/power/fate/curse/");
  });

  it("never pairs across spheres", () => {
    expect(
      talentEditionInfo(talents[2], route("war"), index)?.counterpart,
    ).toBeUndefined();
  });

  it("keeps a dual-sphere route on the matching sphere of the counterpart", () => {
    const dualTalents = [
      talent("bridge", { sphere: "fate", dualSphere: "war" }),
      talent("bridge-sop", {
        sphere: "fate-sop",
        canonicalSphere: "fate",
        dualSphere: "war-sop",
        canonicalId: "bridge",
        sourceBook: ORIG,
      }),
    ];
    const dualIndex = buildTalentEditionIndex(dualTalents, spheres, books);
    expect(
      talentEditionInfo(dualTalents[0], route("war"), dualIndex)?.counterpart
        ?.href,
    ).toBe("/power/war-sop/bridge-sop/");
    expect(
      talentEditionInfo(dualTalents[1], route("war-sop"), dualIndex)
        ?.counterpart?.href,
    ).toBe("/power/war/bridge/");
  });

  it("keeps a dualSphere:any route on the matching sphere when the counterpart is also any", () => {
    const anyTalents = [
      talent("echo", { sphere: "fate", dualSphere: "any" }),
      talent("echo-sop", {
        sphere: "fate-sop",
        canonicalSphere: "fate",
        dualSphere: "any",
        canonicalId: "echo",
        sourceBook: ORIG,
      }),
    ];
    const anyIndex = buildTalentEditionIndex(anyTalents, spheres, books);
    expect(
      talentEditionInfo(anyTalents[0], route("war"), anyIndex)?.counterpart
        ?.href,
    ).toBe("/power/war-sop/echo-sop/");
  });

  it("falls back to the counterpart's own sphere when it does not route to the matching sphere", () => {
    const mixed = [
      talent("echo", { sphere: "fate", dualSphere: "any" }),
      talent("echo-sop", {
        sphere: "fate-sop",
        canonicalSphere: "fate",
        canonicalId: "echo",
        sourceBook: ORIG,
      }),
    ];
    const mixedIndex = buildTalentEditionIndex(mixed, spheres, books);
    expect(
      talentEditionInfo(mixed[0], route("war"), mixedIndex)?.counterpart?.href,
    ).toBe("/power/fate-sop/echo-sop/");
  });

  it("returns no counterpart when the counterpart sphere has no route", () => {
    const orphan = [
      talent("echo", { sphere: "fate" }),
      talent("echo-sop", {
        sphere: "ghost-sop",
        canonicalSphere: "fate",
        canonicalId: "echo",
        sourceBook: ORIG,
      }),
    ];
    const orphanIndex = buildTalentEditionIndex(orphan, spheres, books);
    expect(talentEditionInfo(orphan[0], route("fate"), orphanIndex)).toEqual({
      currentEdition: "ultimate",
    });
  });

  it("has no info for a talent without a Power edition", () => {
    const plain = talent("shared", { sourceBook: "supplement" });
    expect(talentEditionInfo(plain, route("fate"), index)).toBeUndefined();
  });
});

describe("buildArticleEditionCounterparts", () => {
  it("pairs built-in guide articles with their -sop counterparts", () => {
    const article = (
      id: string,
      over: Partial<ArticleEntry> = {},
    ): ArticleEntry => ({
      type: "article",
      id,
      name: id,
      system: "power",
      sourceBook: ULT,
      tags: [],
      ...over,
    });
    const info = buildArticleEditionCounterparts(
      [
        article("using-spheres-of-power"),
        article("using-spheres-of-power-sop", {
          sourceBook: ORIG,
          canonicalId: "using-spheres-of-power",
        }),
        article("how-to-build-spherecaster"),
        article("how-to-build-spherecaster-sop", {
          sourceBook: ORIG,
          canonicalId: "how-to-build-spherecaster",
        }),
        article("about", { system: undefined }),
      ],
      books,
    );
    expect(info.get("power:using-spheres-of-power")?.counterpart?.href).toBe(
      "/power/articles/using-spheres-of-power-sop/",
    );
    expect(
      info.get("power:using-spheres-of-power-sop")?.counterpart?.href,
    ).toBe("/power/using-spheres-of-power/");
    expect(info.get("power:how-to-build-spherecaster")?.counterpart?.href).toBe(
      "/power/articles/how-to-build-spherecaster-sop/",
    );
    expect(
      info.get("power:how-to-build-spherecaster-sop")?.counterpart?.href,
    ).toBe("/power/how-to-build-spherecaster/");
    expect(info.size).toBe(4);
  });
});

describe("counterpartOptions and editionCacheKey", () => {
  const counterpart = {
    edition: "original" as const,
    label: "Original",
    href: "/x/",
  };

  it("orders pills Ultimate then Original with the current one unlinked", () => {
    expect(counterpartOptions("ultimate", counterpart)).toEqual([
      { edition: "ultimate", label: "Ultimate" },
      { edition: "original", label: "Original", href: "/x/" },
    ]);
    expect(
      counterpartOptions("original", {
        edition: "ultimate",
        label: "Ultimate",
        href: "/y/",
      }),
    ).toEqual([
      { edition: "ultimate", label: "Ultimate", href: "/y/" },
      { edition: "original", label: "Original" },
    ]);
  });

  it("adds the counterpart route to the cache key", () => {
    expect(editionCacheKey({ digest: "d" }, counterpart)).toEqual({
      cacheKey: "d:/x/",
    });
    expect(editionCacheKey({ digest: "d" }, undefined)).toEqual({
      cacheKey: "d",
    });
    expect(editionCacheKey(undefined, counterpart)).toEqual({});
    expect(editionCacheKey({}, counterpart)).toEqual({});
  });
});

describe("editionLinks", () => {
  it("returns one provenance-tagged link per edition for a paired page", () => {
    expect(editionLinks({ href: "/a/" })).toEqual([{ href: "/a/" }]);
    expect(editionLinks({ href: "/a/", originalHref: "/b/" })).toEqual([
      { href: "/a/", provenance: "edition:ultimate" },
      { href: "/b/", provenance: "edition:original" },
    ]);
  });

  it("gives both Power guides an Original route", () => {
    const guides = SYSTEMS.power.guides;
    expect(
      guides.find((g) => g.title === "Using Spheres of Power")?.originalHref,
    ).toBe("/power/articles/using-spheres-of-power-sop/");
    expect(
      guides.find((g) => g.title === "How to Build a Spherecaster")
        ?.originalHref,
    ).toBe("/power/articles/how-to-build-spherecaster-sop/");
  });
});

describe("EditionSwitcher contract", () => {
  it("accepts a two-edition counterpart or an ordered options list", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "src/components/EditionSwitcher.astro"),
      "utf8",
    );
    expect(source).toContain("counterpart?: EditionCounterpart");
    expect(source).toContain("options?: EditionOption[]");
    expect(source).toContain("options ??");
  });
});

describe("talentRouteSpheres", () => {
  const spheres = [
    sphere("fate"),
    sphere("war"),
    sphere("dark"),
    sphere("brawl", { system: "might" }),
  ];
  const ids = (t: TalentEntry) =>
    talentRouteSpheres(t, spheres)
      .map((s) => s.id)
      .sort();

  it("routes a plain talent to its own sphere only", () => {
    expect(ids(talent("a", { sphere: "fate" }))).toEqual(["fate"]);
  });

  it("adds a named dual sphere", () => {
    expect(ids(talent("a", { sphere: "fate", dualSphere: "war" }))).toEqual([
      "fate",
      "war",
    ]);
  });

  it("routes a dualSphere:any talent to every sphere of its system", () => {
    expect(ids(talent("a", { sphere: "fate", dualSphere: "any" }))).toEqual([
      "dark",
      "fate",
      "war",
    ]);
  });

  it("lists a sphere once when the dual sphere repeats the own sphere", () => {
    expect(ids(talent("a", { sphere: "fate", dualSphere: "fate" }))).toEqual([
      "fate",
    ]);
  });

  it("has no route for a missing sphere", () => {
    expect(ids(talent("a", { sphere: "ghost" }))).toEqual([]);
  });
});

describe("talentRouteSpheres with a sphere index", () => {
  const spheres = [sphere("fate"), sphere("war"), sphere("dark")];
  const index = buildSystemIdIndex(spheres);
  const ids = (t: TalentEntry) =>
    talentRouteSpheres(t, spheres, index)
      .map((s) => s.id)
      .sort();

  it("matches the unindexed result for plain, dual, and missing spheres", () => {
    for (const t of [
      talent("a", { sphere: "fate" }),
      talent("b", { sphere: "fate", dualSphere: "war" }),
      talent("c", { sphere: "fate", dualSphere: "fate" }),
      talent("d", { sphere: "ghost" }),
      talent("e", { sphere: "fate", dualSphere: "ghost" }),
    ]) {
      expect(ids(t)).toEqual(
        talentRouteSpheres(t, spheres)
          .map((s) => s.id)
          .sort(),
      );
    }
  });

  it("still routes dualSphere:any to every sphere of the system", () => {
    expect(ids(talent("a", { sphere: "fate", dualSphere: "any" }))).toEqual([
      "dark",
      "fate",
      "war",
    ]);
  });
});

describe("V67 — canonicalClassName from real resolved content", () => {
  const contentRoot = path.resolve("src/content");
  const readEntry = (book: string, entryPath: string) => {
    const text = readFileSync(path.join(contentRoot, book, entryPath), "utf8");
    const [, frontmatter] = text.split(/^---\r?$/m);
    return {
      ...normalizeEntryData(parseYaml(frontmatter), entryPath),
      sourceBook: book,
    };
  };
  const bookEntries = (book: string) => {
    const meta = parseYaml(
      readFileSync(path.join(contentRoot, book, "_book.yaml"), "utf8"),
    );
    return {
      slug: book,
      publishedDate: meta.publishedDate,
      sourceBookTitle: meta.title,
      edition: meta.edition,
      entries: [
        readEntry(book, "power/classes/shifter.md"),
        readEntry(book, "power/class-traits/shifter/shifter-animal-hide.md"),
      ],
      meta,
    };
  };

  const requireTrait = (
    traits: ClassTraitEntry[],
    sourceBook: string,
  ): ClassTraitEntry => {
    const found = traits.find((t) => t.sourceBook === sourceBook);
    if (!found) throw new Error(`No resolved trait from ${sourceBook}`);
    return found;
  };
  const resolveShifterTraits = () => {
    const books = [
      bookEntries("ultimate-spheres-of-power"),
      bookEntries("spheres-of-power"),
    ];
    const maps = buildResolvedMaps(books as never);
    for (const book of books) {
      maps.bookMetaMap.set(book.slug, { ...book.meta, slug: book.slug });
    }
    const traits = [...maps.classTraitMap.values()];
    return {
      original: requireTrait(traits, "spheres-of-power"),
      ultimate: requireTrait(traits, "ultimate-spheres-of-power"),
      info: buildEditionInfo(traits, maps.bookMetaMap, CLASS_TRAIT_PAIRING),
      classInfo: buildEditionInfo(
        maps.classMap.values(),
        maps.bookMetaMap,
        CLASS_PAIRING,
      ),
    };
  };

  // Edition ranking gives the Ultimate book the bare ids; the Original
  // duplicate is suffixed and must remember the class it was authored under.
  it("records the authored class name on the suffixed Original duplicate only", () => {
    const { original, ultimate } = resolveShifterTraits();
    expect(ultimate.className).toBe("shifter");
    expect(ultimate.canonicalClassName).toBeUndefined();
    expect(original.className).toBe("shifter-sop");
    expect(original.canonicalClassName).toBe("shifter");
  });

  it("pairs the real traits across editions in both directions", () => {
    const { original, ultimate, info } = resolveShifterTraits();
    expect(info.get(`power:${ultimate.id}`)?.counterpart?.href).toContain(
      `/traits/${original.id}/`,
    );
    expect(info.get(`power:${original.id}`)?.counterpart?.href).toContain(
      `/traits/${ultimate.id}/`,
    );
  });

  it("pairs the real Shifter classes across editions in both directions", () => {
    const { classInfo } = resolveShifterTraits();
    expect(classInfo.get("power:shifter")?.counterpart?.href).toBe(
      "/power/classes/shifter-sop/",
    );
    expect(classInfo.get("power:shifter-sop")?.counterpart?.href).toBe(
      "/power/classes/shifter/",
    );
  });
});
