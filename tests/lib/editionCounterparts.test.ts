import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildSystemIdIndex } from "@spheres-wiki/core/lib/systems";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { SYSTEMS } from "../../sites/spheres/src/config/site";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import {
  buildArticleEditionCounterparts,
  resolveArticleEditionProps,
} from "../../sites/spheres/src/spheres/lib/articleRoutes";
import {
  buildDefaultPreferences,
  classifyEntryProvenance,
  isEntryVisibleForPreferences,
} from "../../sites/spheres/src/spheres/lib/contentPreferences";
import {
  ARCHETYPE_PAIRING,
  arePowerEditionsCompatible,
  buildEditionInfo,
  buildSupersededByPolishedKeys,
  buildTalentEditionIndex,
  CLASS_PAIRING,
  CLASS_TRAIT_PAIRING,
  counterpartOptions,
  editionCacheKey,
  editionMismatchNotices,
  featPairing,
  getEditionInfo,
  indexPowerEditions,
  isNoindexPowerEdition,
  isPowerEdition,
  makeEditionInfo,
  POWER_EDITIONS,
  powerEntryEdition,
  preferredEditionEntry,
  SPHERE_PAIRING,
  supersededByPolishedChecker,
  supersededKeysByPolished,
  supersededSphereIdsByPolished,
  TALENT_SCOPE,
  talentEditionInfo,
  talentRouteSpheres,
} from "../../sites/spheres/src/spheres/lib/editionCounterparts";
import { canonicalClassId } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization";
import { editionLinks } from "../../sites/spheres/src/spheres/lib/systems";
import type {
  ArchetypeEntry,
  ArticleEntry,
  BookMeta,
  ClassEntry,
  ClassTraitEntry,
  DrawbackEntry,
  FeatEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "../../sites/spheres/src/spheres/types";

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
    book("diamond-polished-dark", "polished"),
    book("ultimate-spheres-of-power", "ultimate"),
    book("spheres-of-power", "original"),
    book("supplement"),
    book("spheres-of-might", undefined),
  ].map((meta) => [meta.slug, meta]),
);

const ULT = "ultimate-spheres-of-power";
const ORIG = "spheres-of-power";
const POL = "diamond-polished-dark";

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
    expect(info.get("power:fate")).toMatchObject({
      currentEdition: "ultimate",
      counterparts: [
        { edition: "original", label: "Original", href: "/power/fate-sop/" },
      ],
      hasPolishedCounterpart: false,
    });
    expect(info.get("power:fate-sop")?.counterparts).toEqual([
      { edition: "ultimate", label: "Ultimate", href: "/power/fate/" },
    ]);
    expect(info.get("power:lonely")).toMatchObject({
      currentEdition: "ultimate",
      counterparts: [],
      options: [{ edition: "ultimate", label: "Ultimate" }],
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
      getEditionInfo(info, { system: "power", id: "shifter" })?.counterparts[0]
        ?.href,
    ).toBe("/power/classes/shifter-sop/");
    expect(
      getEditionInfo(info, { system: "power", id: "shifter-sop" })
        ?.counterparts[0]?.href,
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
    expect(info.get("power:rage")?.counterparts[0]?.href).toBe(
      "/power/classes/shifter-sop/traits/rage-sop/",
    );
    expect(info.get("power:rage-sop")?.counterparts[0]?.href).toBe(
      "/power/classes/shifter/traits/rage/",
    );
    expect(info.get("power:rage-sop-2")?.counterparts ?? []).toEqual([]);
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
    expect(info.get("power:rage")?.counterparts[0]?.href).toBe(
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
    expect(info.get("power:spheres-fighter")?.counterparts[0]?.href).toBe(
      "/power/classes/fighter/spheres-fighter-sop/",
    );
    expect(info.get("power:spheres-rogue")?.counterparts ?? []).toEqual([]);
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
    const counterpart = info.get("power:lucky")?.counterparts[0];
    expect(counterpart?.edition).toBe("original");
    expect(counterpart?.href).toMatch(/^\/power\/feats\/[^/]+\/lucky-sop\/$/);
    expect(info.get("power:lucky-sop")?.counterparts[0]?.href).toMatch(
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
    expect(talentEditionInfo(talents[0], route("fate"), index)).toMatchObject({
      currentEdition: "ultimate",
      counterparts: [
        {
          edition: "original",
          label: "Original",
          href: "/power/fate-sop/curse-sop/",
        },
      ],
    });
    expect(
      talentEditionInfo(talents[1], route("fate-sop"), index)?.counterparts[0]
        ?.href,
    ).toBe("/power/fate/curse/");
  });

  it("never pairs across spheres", () => {
    expect(
      talentEditionInfo(talents[2], route("war"), index)?.counterparts,
    ).toEqual([]);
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
      talentEditionInfo(dualTalents[0], route("war"), dualIndex)
        ?.counterparts[0]?.href,
    ).toBe("/power/war-sop/bridge-sop/");
    expect(
      talentEditionInfo(dualTalents[1], route("war-sop"), dualIndex)
        ?.counterparts[0]?.href,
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
      talentEditionInfo(anyTalents[0], route("war"), anyIndex)?.counterparts[0]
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
      talentEditionInfo(mixed[0], route("war"), mixedIndex)?.counterparts[0]
        ?.href,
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
    expect(
      talentEditionInfo(orphan[0], route("fate"), orphanIndex),
    ).toMatchObject({ currentEdition: "ultimate", counterparts: [] });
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
    expect(
      info.get("power:using-spheres-of-power")?.counterparts[0]?.href,
    ).toBe("/power/articles/using-spheres-of-power-sop/");
    expect(
      info.get("power:using-spheres-of-power-sop")?.counterparts[0]?.href,
    ).toBe("/power/using-spheres-of-power/");
    expect(
      info.get("power:how-to-build-spherecaster")?.counterparts[0]?.href,
    ).toBe("/power/articles/how-to-build-spherecaster-sop/");
    expect(
      info.get("power:how-to-build-spherecaster-sop")?.counterparts[0]?.href,
    ).toBe("/power/how-to-build-spherecaster/");
    expect(info.size).toBe(4);
  });

  it("resolves standalone guide edition props for casting-traditions", () => {
    const ultimateGuide: ArticleEntry = {
      type: "article",
      id: "casting-traditions",
      name: "Casting Traditions",
      system: "power",
      sourceBook: ULT,
      tags: [],
    };
    const originalGuide: ArticleEntry = {
      type: "article",
      id: "casting-traditions-sop",
      canonicalId: "casting-traditions",
      name: "Casting Traditions",
      system: "power",
      sourceBook: ORIG,
      tags: [],
    };
    const articleMap = new Map<string, ArticleEntry>([
      ["power:casting-traditions", ultimateGuide],
      ["power:casting-traditions-sop", originalGuide],
    ]);
    const props = resolveArticleEditionProps(
      articleMap,
      books,
      "power",
      "casting-traditions",
    );
    expect(props.edition?.currentEdition).toBe("ultimate");
    expect(props.edition?.counterparts).toEqual([
      {
        edition: "original",
        label: "Original",
        href: "/power/articles/casting-traditions-sop/",
      },
    ]);
    expect(props.supersededByPolished).toBeUndefined();
    expect(
      resolveArticleEditionProps(articleMap, books, undefined, "about"),
    ).toEqual({});
  });
});

describe("counterpartOptions and editionCacheKey", () => {
  const original = {
    edition: "original" as const,
    label: "Original",
    href: "/x/",
  };
  const ultimateCp = {
    edition: "ultimate" as const,
    label: "Ultimate",
    href: "/y/",
  };
  const polishedCp = {
    edition: "polished" as const,
    label: "Polished",
    href: "/z/",
  };

  it("orders pills Polished, Ultimate, Original with the current one unlinked", () => {
    expect(counterpartOptions("ultimate", [original])).toEqual([
      { edition: "ultimate", label: "Ultimate" },
      { edition: "original", label: "Original", href: "/x/" },
    ]);
    expect(counterpartOptions("original", [ultimateCp])).toEqual([
      { edition: "ultimate", label: "Ultimate", href: "/y/" },
      { edition: "original", label: "Original" },
    ]);
    expect(counterpartOptions("ultimate", [original, polishedCp])).toEqual([
      { edition: "polished", label: "Polished", href: "/z/" },
      { edition: "ultimate", label: "Ultimate" },
      { edition: "original", label: "Original", href: "/x/" },
    ]);
  });

  it("lists only the editions that exist", () => {
    expect(counterpartOptions("polished", [ultimateCp])).toEqual([
      { edition: "polished", label: "Polished" },
      { edition: "ultimate", label: "Ultimate", href: "/y/" },
    ]);
    expect(counterpartOptions("polished", [])).toEqual([
      { edition: "polished", label: "Polished" },
    ]);
  });

  it("adds every counterpart route to the cache key", () => {
    expect(editionCacheKey({ digest: "d" }, [original])).toEqual({
      cacheKey: "d:/x/",
    });
    expect(editionCacheKey({ digest: "d" }, [polishedCp, original])).toEqual({
      cacheKey: "d:/z/:/x/",
    });
    expect(editionCacheKey({ digest: "d" }, undefined)).toEqual({
      cacheKey: "d",
    });
    expect(editionCacheKey(undefined, [original])).toEqual({});
    expect(editionCacheKey({}, [original])).toEqual({});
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
  const source = readFileSync(
    path.resolve(
      process.cwd(),
      "sites/spheres/src/spheres/components/EditionSwitcher.astro",
    ),
    "utf8",
  );

  it("takes one EditionInfo and renders pills from its options", () => {
    expect(source).toContain("edition: EditionInfo");
    expect(source).toContain("edition.options");
    expect(source).toContain("pills.length > 1");
  });

  it("shows the Polished callout even without a counterpart", () => {
    expect(source).toContain('current === "polished"');
    expect(source).toContain("/power/articles/using-polished-spheres/");
    expect(source).toContain("article-edition-polished");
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
  const contentRoot = path.resolve("sites/spheres/src/content");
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
    const store = buildSpheresEntryStore(books as never, {
      bookMetaMap: new Map(
        books.map((book) => [book.slug, { ...book.meta, slug: book.slug }]),
      ),
    });
    const traits = [...store.values<ClassTraitEntry>("class-trait")];
    return {
      original: requireTrait(traits, "spheres-of-power"),
      ultimate: requireTrait(traits, "ultimate-spheres-of-power"),
      info: buildEditionInfo(traits, store.books, CLASS_TRAIT_PAIRING),
      classInfo: buildEditionInfo(
        store.values<ClassEntry>("class"),
        store.books,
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
    expect(info.get(`power:${ultimate.id}`)?.counterparts[0]?.href).toContain(
      `/traits/${original.id}/`,
    );
    expect(info.get(`power:${original.id}`)?.counterparts[0]?.href).toContain(
      `/traits/${ultimate.id}/`,
    );
  });

  it("pairs the real Shifter classes across editions in both directions", () => {
    const { classInfo } = resolveShifterTraits();
    expect(classInfo.get("power:shifter")?.counterparts[0]?.href).toBe(
      "/power/classes/shifter-sop/",
    );
    expect(classInfo.get("power:shifter-sop")?.counterparts[0]?.href).toBe(
      "/power/classes/shifter/",
    );
  });
});

describe("Polished edition pairing", () => {
  const polishedDark = sphere("dark", { sourceBook: POL });
  const ultimateDark = sphere("dark-usop", {
    canonicalId: "dark",
    sourceBook: ULT,
  });
  const originalDark = sphere("dark-sop", {
    canonicalId: "dark",
    sourceBook: ORIG,
  });
  const light = sphere("light");
  const all = [polishedDark, ultimateDark, originalDark, light];

  it("pairs one sphere across all three editions in switcher order", () => {
    const info = buildEditionInfo(all, books, SPHERE_PAIRING);
    expect(info.get("power:dark")).toMatchObject({
      currentEdition: "polished",
      hasPolishedCounterpart: false,
      counterparts: [
        { edition: "ultimate", href: "/power/dark-usop/" },
        { edition: "original", href: "/power/dark-sop/" },
      ],
      options: [
        { edition: "polished", label: "Polished" },
        { edition: "ultimate", label: "Ultimate", href: "/power/dark-usop/" },
        { edition: "original", label: "Original", href: "/power/dark-sop/" },
      ],
    });
    expect(info.get("power:dark-usop")).toMatchObject({
      currentEdition: "ultimate",
      hasPolishedCounterpart: true,
      counterparts: [
        { edition: "polished", href: "/power/dark/" },
        { edition: "original", href: "/power/dark-sop/" },
      ],
    });
    expect(
      info.get("power:dark-sop")?.counterparts.map((c) => c.edition),
    ).toEqual(["polished", "ultimate"]);
  });

  it("leaves an unreworked Ultimate sphere with its old pair only", () => {
    const info = buildEditionInfo(all, books, SPHERE_PAIRING);
    expect(info.get("power:light")).toMatchObject({
      currentEdition: "ultimate",
      hasPolishedCounterpart: false,
      counterparts: [],
    });
  });

  it("marks only Ultimate entries that have a Polished rework as superseded", () => {
    const isSuperseded = supersededByPolishedChecker(all, books);
    expect(isSuperseded(ultimateDark)).toBe(true);
    expect(isSuperseded(light)).toBe(false);
    expect(isSuperseded(polishedDark)).toBe(false);
    expect(isSuperseded(originalDark)).toBe(false);
    expect([...supersededKeysByPolished(all, books)]).toEqual([
      "power:dark-usop",
    ]);
  });

  it("also supersedes an edition-neutral Power entry with a Polished rework", () => {
    const neutralDark = sphere("dark-supp", {
      canonicalId: "dark",
      sourceBook: "supplement",
    });
    const isSuperseded = supersededByPolishedChecker(
      [polishedDark, neutralDark],
      books,
    );
    expect(isSuperseded(neutralDark)).toBe(true);
    expect(isSuperseded(polishedDark)).toBe(false);
  });

  it("never supersedes a non-Power entry", () => {
    const mightDark = { ...ultimateDark, system: "might" };
    expect(
      supersededByPolishedChecker([polishedDark, mightDark], books)(mightDark),
    ).toBe(false);
  });

  it("indexes Polished pairing keys by parent scope and canonical id", () => {
    const keys = buildSupersededByPolishedKeys(all, books);
    expect([...keys]).toEqual(["dark"]);
    const scoped = buildSupersededByPolishedKeys(
      [talent("shadow-step", { sphere: "dark", sourceBook: POL })],
      books,
      TALENT_SCOPE,
    );
    expect([...scoped]).toEqual(["dark/shadow-step"]);
  });

  it("keeps superseded checks inside the parent scope", () => {
    const polishedTalent = talent("shadow-step", {
      sphere: "dark",
      sourceBook: POL,
    });
    const ultimateTalent = talent("shadow-step-usop", {
      sphere: "dark-usop",
      canonicalSphere: "dark",
      canonicalId: "shadow-step",
      sourceBook: ULT,
    });
    const otherSphere = talent("shadow-step-light", {
      sphere: "light",
      canonicalId: "shadow-step",
      sourceBook: ULT,
    });
    const isSuperseded = supersededByPolishedChecker(
      [polishedTalent, ultimateTalent, otherSphere],
      books,
      TALENT_SCOPE,
    );
    expect(isSuperseded(ultimateTalent)).toBe(true);
    expect(isSuperseded(otherSphere)).toBe(false);
  });

  it("is never superseded without a Polished entry", () => {
    expect(
      supersededKeysByPolished([ultimateDark, originalDark], books).size,
    ).toBe(0);
  });
});

describe("Polished parent-sphere cascade", () => {
  const polishedDark = sphere("dark", { sourceBook: POL });
  const ultimateDark = sphere("dark-usop", {
    canonicalId: "dark",
    sourceBook: ULT,
  });
  const originalDark = sphere("dark-sop", {
    canonicalId: "dark",
    sourceBook: ORIG,
  });
  const light = sphere("light");
  const spheres = [polishedDark, ultimateDark, originalDark, light];
  const sphereIds = supersededSphereIdsByPolished(spheres, books);

  // Ultimate Dark children have no Polished entry of the same id.
  const darkness = talent("darkness", { sphere: "dark-usop" });
  const polishedTalent = talent("cloak", { sphere: "dark", sourceBook: POL });
  const originalTalent = talent("darkness-sop", {
    sphere: "dark-sop",
    sourceBook: ORIG,
  });
  const lightTalent = talent("glow", { sphere: "light" });
  const darkFeat = {
    type: "feat",
    id: "shadow-feat",
    name: "Shadow Feat",
    system: "power",
    sphere: "dark-usop",
    sourceBook: ULT,
    tags: [],
  } as unknown as FeatEntry;
  const darkDrawback = {
    type: "drawback",
    id: "light-sensitive",
    name: "Light Sensitive",
    system: "power",
    sphere: "dark-usop",
    drawbackKind: "sphere",
    drawbackValue: 1,
    sourceBook: ULT,
    tags: [],
  } as unknown as DrawbackEntry;

  it("lists only the spheres that a Polished sphere replaces", () => {
    expect([...sphereIds]).toEqual(["dark-usop"]);
    expect(
      supersededSphereIdsByPolished([ultimateDark, light], books).size,
    ).toBe(0);
  });

  it("supersedes Ultimate talents of a replaced sphere without a same-id rework", () => {
    const all = [darkness, polishedTalent, originalTalent, lightTalent];
    const plain = supersededByPolishedChecker(all, books, TALENT_SCOPE);
    const cascaded = supersededByPolishedChecker(
      all,
      books,
      TALENT_SCOPE,
      sphereIds,
    );
    expect(plain(darkness)).toBe(false);
    expect(cascaded(darkness)).toBe(true);
    expect(cascaded(polishedTalent)).toBe(false);
    expect(cascaded(originalTalent)).toBe(false);
    expect(cascaded(lightTalent)).toBe(false);
  });

  it("supersedes feats and drawbacks of a replaced sphere", () => {
    expect(
      supersededByPolishedChecker(
        [darkFeat],
        books,
        undefined,
        sphereIds,
      )(darkFeat),
    ).toBe(true);
    expect([
      ...supersededKeysByPolished([darkDrawback], books, undefined, sphereIds),
    ]).toEqual(["power:light-sensitive"]);
    expect(supersededKeysByPolished([darkDrawback], books).size).toBe(0);
  });

  it("never cascades onto non-Power children or non-child types", () => {
    const mightTalent = { ...darkness, system: "might" };
    expect(
      supersededByPolishedChecker(
        [mightTalent],
        books,
        undefined,
        sphereIds,
      )(mightTalent),
    ).toBe(false);
    const article = {
      id: "dark-article",
      sourceBook: ULT,
      system: "power",
      type: "article",
      sphere: "dark-usop",
    };
    expect(
      supersededByPolishedChecker(
        [article],
        books,
        undefined,
        sphereIds,
      )(article),
    ).toBe(false);
  });

  it("hides cascaded entries in Polished mode, and restores them elsewhere", () => {
    const provenance = classifyEntryProvenance(
      books.get(ULT),
      undefined,
      "power",
      { supersededByPolished: true },
    );
    const visible = (
      over: Partial<ReturnType<typeof buildDefaultPreferences>>,
    ) =>
      isEntryVisibleForPreferences("power", provenance, {
        ...buildDefaultPreferences(),
        ...over,
      });
    expect(visible({ powerEdition: "polished" })).toBe(false);
    expect(visible({ powerEdition: "ultimate" })).toBe(true);
    expect(
      visible({
        powerEdition: "polished",
        hiddenPublishers: ["diamond-recreational-studios"],
      }),
    ).toBe(true);
  });
});

describe("V67 — parent-sphere supersession from real resolved content", () => {
  const contentRoot = path.resolve("sites/spheres/src/content");
  const BOOKS = [
    "ultimate-spheres-of-power",
    "spheres-of-power",
    "diamond-polished-spheres-dark-sphere",
    "tricksters-handbook",
    "nyctomancers-handbook",
  ];
  const DIRS = [
    "power/spheres",
    "power/feats/dark",
    "power/feats/illusion",
    "power/casting-traditions/drawbacks/spheres/dark",
  ];

  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return walk(full);
      return e.name.endsWith(".md") ? [full] : [];
    });

  const loadBook = (slug: string) => {
    const root = path.join(contentRoot, slug);
    const meta = parseYaml(readFileSync(path.join(root, "_book.yaml"), "utf8"));
    const entries = DIRS.flatMap((dir) =>
      existsSync(path.join(root, dir)) ? walk(path.join(root, dir)) : [],
    )
      // Sphere folders hold only Dark talents here; skip other spheres' talents.
      .filter((file) => !/spheres\/(?!dark\/)[^/]+\/talents\//.test(file))
      .flatMap((file) => {
        const rel = path.relative(root, file).replace(/\\/g, "/");
        const match = readFileSync(file, "utf8").match(
          /^---\r?\n([\s\S]*?)\r?\n---/,
        );
        if (!match) return [];
        return [
          {
            ...normalizeEntryData(parseYaml(match[1]), rel),
            sourceBook: slug,
          },
        ];
      });
    return {
      slug,
      publishedDate: meta.publishedDate,
      sourceBookTitle: meta.title,
      edition: meta.edition,
      entries,
      meta,
    };
  };

  const resolveReal = () => {
    const books = BOOKS.map(loadBook);
    const store = buildSpheresEntryStore(books as never, {
      bookMetaMap: new Map(
        books.map((book) => [book.slug, { ...book.meta, slug: book.slug }]),
      ),
    });
    return {
      sphereMap: store.of<SphereEntry>("sphere"),
      talentMap: store.of<TalentEntry>("talent"),
      featMap: store.of<FeatEntry>("feat"),
      drawbackMap: store.of<DrawbackEntry>("drawback"),
      bookMetaMap: store.books,
    };
  };

  it("marks Ultimate Dark talents, dual-sphere feats and drawbacks superseded", () => {
    const maps = resolveReal();
    const sphereIds = supersededSphereIdsByPolished(
      maps.sphereMap.values(),
      maps.bookMetaMap,
    );
    expect([...sphereIds]).toEqual(["dark-usop"]);

    const talents = supersededByPolishedChecker(
      maps.talentMap.values(),
      maps.bookMetaMap,
      TALENT_SCOPE,
      sphereIds,
    );
    const talentById = (id: string) => {
      const found = [...maps.talentMap.values()].find(
        (t) => t.id === id && t.sphere === "dark-usop",
      );
      if (!found) throw new Error(`No resolved talent ${id}`);
      return found;
    };
    expect(talents(talentById("darkness"))).toBe(true);
    expect(talents(talentById("meld"))).toBe(true);
    // The Original Dark talents and the Polished sphere's own stay visible.
    expect(
      [...maps.talentMap.values()]
        .filter((t) => t.sphere === "dark-sop" || t.sphere === "dark")
        .some(talents),
    ).toBe(false);

    const feats = supersededByPolishedChecker(
      maps.featMap.values(),
      maps.bookMetaMap,
      undefined,
      sphereIds,
    );
    const darkFeats = [...maps.featMap.values()].filter(
      (f) => f.dualSphere === "dark-usop" || f.sphere === "dark-usop",
    );
    expect(darkFeats.map((f) => f.id)).toEqual(
      expect.arrayContaining(["body-double", "shade"]),
    );
    expect(darkFeats.every(feats)).toBe(true);

    const drawbacks = supersededKeysByPolished(
      maps.drawbackMap.values(),
      maps.bookMetaMap,
      undefined,
      sphereIds,
    );
    expect(drawbacks.has("power:meld-into-dark")).toBe(true);
    expect(drawbacks.has("power:shadowed-brew-usop")).toBe(true);
    expect(drawbacks.has("power:shadowed-brew")).toBe(false);
  });
});

describe("editionMismatchNotices", () => {
  const cp = (edition: "polished" | "ultimate" | "original") => ({
    edition,
    label: edition,
    href: `/${edition}/`,
  });
  const info = (
    current: "polished" | "ultimate" | "original",
    others: Array<"polished" | "ultimate" | "original">,
  ) =>
    makeEditionInfo(
      current,
      others.map((e) => cp(e)),
    );
  const summary = (i: ReturnType<typeof info>) =>
    editionMismatchNotices(i).map((n) => `${n.mode}->${n.target.edition}`);

  it("offers every other edition from a Polished page that has all three", () => {
    expect(summary(info("polished", ["ultimate", "original"]))).toEqual([
      "ultimate->ultimate",
      "original->original",
    ]);
  });

  it("omits a mode whose edition does not exist", () => {
    expect(summary(info("polished", ["ultimate"]))).toEqual([
      "ultimate->ultimate",
    ]);
    expect(summary(info("polished", []))).toEqual([]);
  });

  it("offers Original from an Ultimate page, and Polished only when it exists", () => {
    expect(summary(info("ultimate", ["original"]))).toEqual([
      "original->original",
    ]);
    expect(summary(info("ultimate", ["polished", "original"]))).toEqual([
      "polished->polished",
      "original->original",
    ]);
  });

  it("falls back to Ultimate for Polished mode on an Original page", () => {
    expect(summary(info("original", ["ultimate"]))).toEqual([
      "polished->ultimate",
      "ultimate->ultimate",
    ]);
    expect(summary(info("original", ["polished", "ultimate"]))).toEqual([
      "polished->polished",
      "ultimate->ultimate",
    ]);
  });
});

describe("arePowerEditionsCompatible and isPowerEdition", () => {
  it("validates runtime Power edition guards", () => {
    expect(POWER_EDITIONS).toEqual(["polished", "ultimate", "original"]);
    expect(isPowerEdition("polished")).toBe(true);
    expect(isPowerEdition("ultimate")).toBe(true);
    expect(isPowerEdition("original")).toBe(true);
    expect(isPowerEdition("other")).toBe(false);
    expect(isPowerEdition(undefined)).toBe(false);
  });

  it("distinguishes symmetric pairing from layered host-page inclusion", () => {
    expect(
      arePowerEditionsCompatible("polished", "ultimate", "symmetric"),
    ).toBe(true);
    expect(
      arePowerEditionsCompatible("ultimate", "polished", "symmetric"),
    ).toBe(true);
    expect(arePowerEditionsCompatible("polished", "ultimate", "layered")).toBe(
      true,
    );
    expect(arePowerEditionsCompatible("ultimate", "polished", "layered")).toBe(
      false,
    );
    expect(
      arePowerEditionsCompatible("original", "ultimate", "symmetric"),
    ).toBe(false);
    expect(arePowerEditionsCompatible("original", "polished", "layered")).toBe(
      false,
    );
    expect(arePowerEditionsCompatible(undefined, "original", "layered")).toBe(
      true,
    );
    expect(arePowerEditionsCompatible("ultimate", undefined, "layered")).toBe(
      true,
    );
  });

  it("marks only Original Power edition pages as noindex", () => {
    expect(
      isNoindexPowerEdition({ edition: "original" }, undefined, "power"),
    ).toBe(true);
    expect(isNoindexPowerEdition(undefined, "original", "power")).toBe(true);
    expect(
      isNoindexPowerEdition({ edition: "ultimate" }, undefined, "power"),
    ).toBe(false);
    expect(
      isNoindexPowerEdition({ edition: "polished" }, undefined, "power"),
    ).toBe(false);
    expect(
      isNoindexPowerEdition({ edition: "original" }, "ultimate", "power"),
    ).toBe(false);
    expect(
      isNoindexPowerEdition({ edition: "original" }, undefined, "might"),
    ).toBe(false);
    expect(isNoindexPowerEdition(undefined, undefined, "power")).toBe(false);
  });
});
