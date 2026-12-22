import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import yaml from "yaml";
import { SYSTEMS } from "../../sites/spheres/src/config/site";
import { inferFromPath } from "../../sites/spheres/src/spheres/lib/inferFromPath";
import {
  buildSystemIndexLinks,
  buildSystemRulesGroups,
  buildWildMagicSphereTables,
  FLAGSHIP_ARTICLE_IDS,
} from "../../sites/spheres/src/spheres/lib/systemLanding";
import type {
  ArchetypeEntry,
  ArticleEntry,
  BookMeta,
  BoonEntry,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
} from "../../sites/spheres/src/spheres/types";

const USOP_BOOK: BookMeta = {
  slug: "ultimate-spheres-of-power",
  title: "Ultimate Spheres of Power",
  publisher: "Drop Dead Studios",
  publishedDate: "2019-12-12",
  edition: "ultimate",
};

const SOP_BOOK: BookMeta = {
  slug: "spheres-of-power",
  title: "Spheres of Power",
  publisher: "Drop Dead Studios",
  publishedDate: "2014-09-01",
  edition: "original",
};

const MIGHT_BOOK: BookMeta = {
  slug: "spheres-of-might",
  title: "Spheres of Might",
  publisher: "Drop Dead Studios",
  publishedDate: "2017-10-01",
};

const GUILE_BOOK: BookMeta = {
  slug: "spheres-of-guile",
  title: "Spheres of Guile",
  publisher: "Drop Dead Studios",
  publishedDate: "2023-03-01",
};

const CHAMP_BOOK: BookMeta = {
  slug: "champions-of-the-spheres",
  title: "Champions of the Spheres",
  publisher: "Drop Dead Studios",
  publishedDate: "2018-08-01",
};

function makeBookMap(): Map<string, BookMeta> {
  return new Map([
    [USOP_BOOK.slug, USOP_BOOK],
    [SOP_BOOK.slug, SOP_BOOK],
    [MIGHT_BOOK.slug, MIGHT_BOOK],
    [GUILE_BOOK.slug, GUILE_BOOK],
    [CHAMP_BOOK.slug, CHAMP_BOOK],
  ]);
}

function makeArticle(
  id: string,
  system: string,
  name: string,
  sourceBook: string,
  extra: { edition?: PowerEdition; canonicalId?: string } = {},
): ArticleEntry {
  return {
    type: "article",
    id,
    system,
    name,
    sourceBook,
    tags: [],
    ...extra,
  };
}

function makeBaseMaps() {
  const tagMap = new Map<string, TagEntry>([
    [
      "combat",
      {
        type: "tag",
        id: "combat",
        label: "Combat",
        priority: 10,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "general",
      {
        type: "tag",
        id: "general",
        label: "General",
        priority: 20,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "drawback",
      {
        type: "tag",
        id: "drawback",
        label: "Drawback",
        priority: 30,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "metamagic",
      {
        type: "tag",
        id: "metamagic",
        label: "Metamagic",
        priority: 40,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "practitioner",
      {
        type: "tag",
        id: "practitioner",
        label: "Practitioner",
        priority: 10,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "gizmo",
      {
        type: "tag",
        id: "gizmo",
        label: "Gizmo",
        priority: 20,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "operative",
      {
        type: "tag",
        id: "operative",
        label: "Operative",
        priority: 10,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "reliance",
      {
        type: "tag",
        id: "reliance",
        label: "Reliance",
        priority: 20,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
    [
      "champion",
      {
        type: "tag",
        id: "champion",
        label: "Champion",
        priority: 10,
        description: "",
        featCategory: true,
        sourceBook: "__built-in__",
      },
    ],
  ]);

  const classMap = new Map<string, ClassEntry>([
    [
      "power:incanter",
      {
        type: "class",
        id: "incanter",
        system: "power",
        name: "Incanter",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "might:armiger",
      {
        type: "class",
        id: "armiger",
        system: "might",
        name: "Armiger",
        sourceBook: MIGHT_BOOK.slug,
        tags: [],
      },
    ],
    [
      "guile:agent",
      {
        type: "class",
        id: "agent",
        system: "guile",
        name: "Agent",
        sourceBook: GUILE_BOOK.slug,
        tags: [],
      },
    ],
    [
      "champions:prodigy",
      {
        type: "class",
        id: "prodigy",
        system: "champions",
        name: "Prodigy",
        sourceBook: CHAMP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const archetypeMap = new Map<string, ArchetypeEntry>([
    [
      "power:arc-p",
      {
        type: "archetype",
        id: "arc-p",
        system: "power",
        name: "Power Arc",
        className: "incanter",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:arc-pf",
      {
        type: "archetype",
        id: "arc-pf",
        system: "power",
        name: "PF Arc",
        className: "wizard",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "might:arc-m",
      {
        type: "archetype",
        id: "arc-m",
        system: "might",
        name: "Might Arc",
        className: "armiger",
        sourceBook: MIGHT_BOOK.slug,
        tags: [],
      },
    ],
    [
      "guile:arc-g",
      {
        type: "archetype",
        id: "arc-g",
        system: "guile",
        name: "Guile Arc",
        className: "agent",
        sourceBook: GUILE_BOOK.slug,
        tags: [],
      },
    ],
    [
      "champions:arc-c",
      {
        type: "archetype",
        id: "arc-c",
        system: "champions",
        name: "Champ Arc",
        className: "prodigy",
        sourceBook: CHAMP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const featMap = new Map<string, FeatEntry>([
    [
      "power:f1",
      {
        type: "feat",
        id: "f1",
        system: "power",
        name: "F1",
        category: "combat",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:f2",
      {
        type: "feat",
        id: "f2",
        system: "power",
        name: "F2",
        category: "combat",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:f3",
      {
        type: "feat",
        id: "f3",
        system: "power",
        name: "F3",
        category: "general",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:f4",
      {
        type: "feat",
        id: "f4",
        system: "power",
        name: "F4",
        category: "drawback",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:f5",
      {
        type: "feat",
        id: "f5",
        system: "power",
        name: "F5",
        category: "metamagic",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "might:fm1",
      {
        type: "feat",
        id: "fm1",
        system: "might",
        name: "FM1",
        category: "practitioner",
        sourceBook: MIGHT_BOOK.slug,
        tags: [],
      },
    ],
    [
      "might:fm2",
      {
        type: "feat",
        id: "fm2",
        system: "might",
        name: "FM2",
        category: "gizmo",
        sourceBook: MIGHT_BOOK.slug,
        tags: [],
      },
    ],
    [
      "guile:fg1",
      {
        type: "feat",
        id: "fg1",
        system: "guile",
        name: "FG1",
        category: "operative",
        sourceBook: GUILE_BOOK.slug,
        tags: [],
      },
    ],
    [
      "guile:fg2",
      {
        type: "feat",
        id: "fg2",
        system: "guile",
        name: "FG2",
        category: "reliance",
        sourceBook: GUILE_BOOK.slug,
        tags: [],
      },
    ],
    [
      "champions:fc1",
      {
        type: "feat",
        id: "fc1",
        system: "champions",
        name: "FC1",
        category: "champion",
        sourceBook: CHAMP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const magicItemMap = new Map<string, MagicItemEntry>([
    [
      "power:mi1",
      {
        type: "magic-item",
        id: "mi1",
        system: "power",
        name: "MI1",
        category: "compound",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:mi2",
      {
        type: "magic-item",
        id: "mi2",
        system: "power",
        name: "MI2",
        category: "marvelous-item",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "might:mim1",
      {
        type: "magic-item",
        id: "mim1",
        system: "might",
        name: "MIM1",
        category: "apparatus",
        sourceBook: MIGHT_BOOK.slug,
        tags: [],
      },
    ],
    [
      "champions:mic1",
      {
        type: "magic-item",
        id: "mic1",
        system: "champions",
        name: "MIC1",
        category: "marvelous-item",
        sourceBook: CHAMP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const drawbackMap = new Map<string, DrawbackEntry>([
    [
      "power:somatic-casting",
      {
        type: "drawback",
        id: "somatic-casting",
        system: "power",
        name: "Somatic Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const boonMap = new Map<string, BoonEntry>([
    [
      "power:overcharge",
      {
        type: "boon",
        id: "overcharge",
        system: "power",
        name: "Overcharge",
        boonCost: 1,
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const sphereMap = new Map<string, SphereEntry>([
    [
      "power:alteration",
      {
        type: "sphere",
        id: "alteration",
        system: "power",
        name: "Alteration",
        icon: "alteration",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
    [
      "power:fallen-fey",
      {
        type: "sphere",
        id: "fallen-fey",
        system: "power",
        name: "Fallen Fey",
        icon: "fallen-fey",
        sourceBook: USOP_BOOK.slug,
        tags: [],
      },
    ],
  ]);

  const articleMap = new Map<string, ArticleEntry>([
    [
      "power:using-spheres-of-power",
      makeArticle(
        "using-spheres-of-power",
        "power",
        "Using Spheres of Power",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:about-advanced-magic",
      makeArticle(
        "about-advanced-magic",
        "power",
        "About Advanced Magic",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:about-advanced-magic-sop",
      makeArticle(
        "about-advanced-magic-sop",
        "power",
        "About Advanced Magic",
        SOP_BOOK.slug,
        { edition: "original", canonicalId: "about-advanced-magic" },
      ),
    ],
    [
      "power:spellcrafting",
      makeArticle("spellcrafting", "power", "Spellcrafting", USOP_BOOK.slug),
    ],
    [
      "power:rituals",
      makeArticle("rituals", "power", "Rituals", USOP_BOOK.slug),
    ],
    [
      "power:wild-magic",
      makeArticle("wild-magic", "power", "Wild Magic", USOP_BOOK.slug),
    ],
    [
      "power:wild-magic-alteration",
      makeArticle(
        "wild-magic-alteration",
        "power",
        "Alteration Wild Magic Table",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:wild-magic-fallen-fey",
      makeArticle(
        "wild-magic-fallen-fey",
        "power",
        "Fallen Fey Wild Magic Table",
        USOP_BOOK.slug,
      ),
    ],
    ["power:wands", makeArticle("wands", "power", "Wands", USOP_BOOK.slug)],
    [
      "power:weapons",
      makeArticle("weapons", "power", "Weapons (Part 1 of 2)", USOP_BOOK.slug),
    ],
    [
      "power:weapons-part-2",
      makeArticle(
        "weapons-part-2",
        "power",
        "Weapons (Part 2 of 2)",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:marvelous-items-2",
      makeArticle(
        "marvelous-items-2",
        "power",
        "Marvelous Items (Part 2)",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:equipment",
      makeArticle("equipment", "power", "Equipment", USOP_BOOK.slug),
    ],
    [
      "power:sphere-bestiary",
      makeArticle(
        "sphere-bestiary",
        "power",
        "Sphere Bestiary (Part 1 of 2)",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:sphere-bestiary-part-2",
      makeArticle(
        "sphere-bestiary-part-2",
        "power",
        "Sphere Bestiary (Part 2 of 2)",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:sphere-bestiary-sop",
      makeArticle(
        "sphere-bestiary-sop",
        "power",
        "Sphere Bestiary",
        SOP_BOOK.slug,
        { edition: "original", canonicalId: "sphere-bestiary" },
      ),
    ],
    [
      "power:armorist-fcbs",
      makeArticle(
        "armorist-fcbs",
        "power",
        "Armorist Favored Class Options",
        USOP_BOOK.slug,
      ),
    ],
    [
      "power:cleric-domains",
      makeArticle("cleric-domains", "power", "Cleric Domains", USOP_BOOK.slug),
    ],
    [
      "power:the-classic-mage",
      makeArticle(
        "the-classic-mage",
        "power",
        "The Classic Mage",
        USOP_BOOK.slug,
      ),
    ],
    [
      "guile:using-spheres-of-guile",
      makeArticle(
        "using-spheres-of-guile",
        "guile",
        "Using Spheres of Guile",
        GUILE_BOOK.slug,
      ),
    ],
    [
      "guile:operative-gear",
      makeArticle("operative-gear", "guile", "Operative Gear", GUILE_BOOK.slug),
    ],
    [
      "guile:skill-rules",
      makeArticle("skill-rules", "guile", "Skill Rules", GUILE_BOOK.slug),
    ],
    [
      "guile:agent-fcbs",
      makeArticle(
        "agent-fcbs",
        "guile",
        "Agent Favored Class Options",
        GUILE_BOOK.slug,
      ),
    ],
    [
      "champions:mythic-spheres-2",
      makeArticle(
        "mythic-spheres-2",
        "champions",
        "Mythic Spheres Class Features (Part 1 of 3)",
        CHAMP_BOOK.slug,
      ),
    ],
    [
      "champions:mythic-spheres-2-part-2",
      makeArticle(
        "mythic-spheres-2-part-2",
        "champions",
        "Mythic Spheres Class Features (Part 2 of 3)",
        CHAMP_BOOK.slug,
      ),
    ],
    [
      "champions:mythic-spheres-2-part-3",
      makeArticle(
        "mythic-spheres-2-part-3",
        "champions",
        "Mythic Spheres Class Features (Part 3 of 3)",
        CHAMP_BOOK.slug,
      ),
    ],
  ]);

  return {
    archetypeMap,
    articleMap,
    bookMetaMap: makeBookMap(),
    boonMap,
    classMap,
    drawbackMap,
    featMap,
    magicItemMap,
    sphereMap,
    tagMap,
  };
}

function collectRealContentArticleIds(): Map<string, Set<string>> {
  const bySystem = new Map<string, Set<string>>();
  const contentRoot = path.resolve(process.cwd(), "sites/spheres/src/content");

  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.name.endsWith(".md")) out.push(full);
    }
    return out;
  };

  for (const file of walk(contentRoot)) {
    const rel = path.relative(contentRoot, file).replaceAll(path.sep, "/");
    const sub = rel.split("/").slice(1).join("/");
    const inferred = inferFromPath(sub);
    if (inferred.type !== "article") continue;
    const raw = readFileSync(file, "utf8");
    const match = raw.match(/^---\n([\s\S]*?)\n---/);
    const fm = match ? (yaml.parse(match[1]) as Record<string, unknown>) : {};
    const sys = (fm.system as string | undefined) ?? inferred.system;
    const id = fm.id as string | undefined;
    if (!sys || !id) continue;
    let set = bySystem.get(sys);
    if (!set) {
      set = new Set<string>();
      bySystem.set(sys, set);
    }
    set.add(id);
  }

  return bySystem;
}

describe("buildSystemIndexLinks", () => {
  it("builds valid catalog and hub links across all 4 systems without hardcoded counts", () => {
    const maps = makeBaseMaps();

    const powerLinks = buildSystemIndexLinks("power", maps);
    expect(powerLinks.map((l) => l.id)).toEqual([
      "archetypes",
      "feats",
      "magic-items",
      "casting-traditions",
      "all-pages",
    ]);
    expect(powerLinks[0].href).toBe("/archetypes/?system=power");
    expect(powerLinks[1].href).toBe("/feats/?system=power");
    expect(powerLinks[1].desc).toBe("Combat, drawback, general & more");
    expect(powerLinks[2].href).toBe("/magic-items/?system=power");
    expect(powerLinks[2].desc).toBe("Compounds & marvelous items");
    expect(powerLinks[3].href).toBe("/power/casting-traditions/");
    expect(powerLinks[4].href).toBe("/pages/?system=power");
    for (const link of powerLinks) {
      expect(link.desc).not.toMatch(/\d/);
    }

    const mightLinks = buildSystemIndexLinks("might", maps);
    expect(mightLinks.map((l) => l.id)).toEqual([
      "archetypes",
      "feats",
      "magic-items",
      "all-pages",
    ]);

    const guileLinks = buildSystemIndexLinks("guile", maps);
    expect(guileLinks.map((l) => l.id)).toEqual([
      "archetypes",
      "feats",
      "operative-gear",
      "all-pages",
    ]);
    expect(guileLinks[2]).toMatchObject({
      title: "Operative Gear",
      href: "/guile/articles/operative-gear/",
    });
    expect(guileLinks[1].desc).toBe("Operative & reliance feats");

    const champLinks = buildSystemIndexLinks("champions", maps);
    expect(champLinks.map((l) => l.id)).toEqual([
      "archetypes",
      "feats",
      "magic-items",
      "all-pages",
    ]);
    expect(champLinks[2].desc).toBe("Marvelous items");
  });
});

describe("buildSystemRulesGroups", () => {
  it("deduplicates guides, excludes FCBs and Power magic-item category articles, collapses series and hubs", () => {
    const maps = makeBaseMaps();
    maps.articleMap.set(
      "power:zzz-custom-rules",
      makeArticle(
        "zzz-custom-rules",
        "power",
        "Zzz Custom Rules",
        USOP_BOOK.slug,
      ),
    );
    maps.articleMap.set(
      "power:aaa-custom-rules",
      makeArticle(
        "aaa-custom-rules",
        "power",
        "Aaa Custom Rules",
        USOP_BOOK.slug,
      ),
    );

    maps.articleMap.set(
      "power:casting-traditions-sop",
      makeArticle(
        "casting-traditions-sop",
        "power",
        "Casting Traditions",
        SOP_BOOK.slug,
        {
          edition: "original",
          canonicalId: "casting-traditions",
        },
      ),
    );

    const groups = buildSystemRulesGroups("power", maps, SYSTEMS.power);

    const allItemHrefs = groups.flatMap((g) => g.items.map((i) => i.href));
    expect(allItemHrefs).not.toContain("/power/using-spheres-of-power/");
    expect(allItemHrefs).not.toContain(
      "/power/articles/casting-traditions-sop/",
    );
    expect(allItemHrefs).not.toContain("/power/articles/wands/");
    expect(allItemHrefs).not.toContain("/power/articles/weapons/");
    expect(allItemHrefs).not.toContain("/power/articles/weapons-part-2/");
    expect(allItemHrefs).not.toContain("/power/articles/marvelous-items-2/");
    expect(allItemHrefs).not.toContain("/power/articles/armorist-fcbs/");
    expect(allItemHrefs).not.toContain(
      "/power/articles/wild-magic-alteration/",
    );
    expect(allItemHrefs).toContain("/power/articles/equipment/");

    const guides = groups.find((g) => g.id === "getting-started");
    expect(guides?.href).toBe("/pages/?system=power&category=getting-started");
    expect(guides?.items.map((i) => [i.id, i.provenance])).toEqual([
      ["about-advanced-magic", "pub:drop-dead-studios edition:ultimate"],
      ["about-advanced-magic-sop", "pub:drop-dead-studios edition:original"],
    ]);

    const rules = groups.find((g) => g.id === "rules");
    expect(rules?.href).toBe("/pages/?system=power&category=rules");
    expect(rules?.items.map((i) => i.id)).toEqual([
      "spellcrafting",
      "rituals",
      "wild-magic",
      "aaa-custom-rules",
      "zzz-custom-rules",
    ]);
    const wildMagicRow = rules?.items.find((i) => i.id === "wild-magic");
    expect(wildMagicRow).toMatchObject({
      href: "/power/articles/wild-magic/",
      gloss: "rules & sphere tables",
    });

    maps.articleMap.set(
      "power:wild-magic-wm",
      makeArticle("wild-magic-wm", "power", "Wild Magic", SOP_BOOK.slug, {
        edition: "original",
        canonicalId: "wild-magic",
      }),
    );
    const rulesWithOrig = buildSystemRulesGroups(
      "power",
      maps,
      SYSTEMS.power,
    ).find((g) => g.id === "rules");
    expect(
      rulesWithOrig?.items.find((i) => i.id === "wild-magic-wm"),
    ).toMatchObject({
      href: "/power/articles/wild-magic-wm/",
      gloss: "rules & universal tables",
    });

    const bestiary = groups.find((g) => g.id === "bestiary");
    expect(bestiary?.items).toHaveLength(2);
    expect(bestiary?.items[0]).toMatchObject({
      id: "sphere-bestiary",
      label: "Sphere Bestiary",
      provenance: "pub:drop-dead-studios edition:ultimate",
    });
    expect(bestiary?.items[0].parts?.map((p) => [p.label, p.href])).toEqual([
      ["I", "/power/articles/sphere-bestiary/"],
      ["II", "/power/articles/sphere-bestiary-part-2/"],
    ]);
    expect(bestiary?.items[1]).toMatchObject({
      id: "sphere-bestiary-sop",
      provenance: "pub:drop-dead-studios edition:original",
    });

    const optionsBuilds = groups.find(
      (g) => g.id === "class-options-and-builds",
    );
    expect(optionsBuilds?.href).toBeUndefined();
    expect(optionsBuilds?.items.map((i) => i.href)).toEqual([
      "/pages/?system=power&category=class-options",
      "/pages/?system=power&category=example-builds",
    ]);
  });

  it("collapses 3-part Champions series onto one row and keeps Guile crisp without empty groups", () => {
    const maps = makeBaseMaps();

    const guileGroups = buildSystemRulesGroups("guile", maps, SYSTEMS.guile);
    expect(guileGroups.map((g) => g.id)).toEqual(["rules", "class-options"]);
    expect(guileGroups[0].items.map((i) => i.id)).toEqual(["skill-rules"]);
    expect(guileGroups[1]).toMatchObject({
      label: "Class Options",
      href: "/pages/?system=guile&category=class-options",
    });

    const champGroups = buildSystemRulesGroups(
      "champions",
      maps,
      SYSTEMS.champions,
    );
    expect(champGroups).toHaveLength(1);
    expect(champGroups[0].items[0]).toMatchObject({
      id: "mythic-spheres-2",
      label: "Mythic Spheres Class Features",
    });
    expect(
      champGroups[0].items[0].parts?.map((p) => [p.label, p.href]),
    ).toEqual([
      ["I", "/champions/articles/mythic-spheres-2/"],
      ["II", "/champions/articles/mythic-spheres-2-part-2/"],
      ["III", "/champions/articles/mythic-spheres-2-part-3/"],
    ]);
  });

  it("verifies every curated flagship article ID exists in real content", () => {
    const realIds = collectRealContentArticleIds();
    for (const [system, topics] of Object.entries(FLAGSHIP_ARTICLE_IDS)) {
      const sysIds = realIds.get(system);
      expect(sysIds, `missing system ${system} in content`).toBeDefined();
      for (const [topic, ids] of Object.entries(topics)) {
        for (const id of ids ?? []) {
          expect(
            sysIds?.has(id),
            `flagship ${system}/${topic} article "${id}" missing from src/content`,
          ).toBe(true);
        }
      }
    }
  });
});

describe("buildWildMagicSphereTables", () => {
  it("collects wild-magic-* sphere tables sorted alphabetically by sphere name", () => {
    const maps = makeBaseMaps();
    maps.articleMap.set(
      "power:wild-magic-wm",
      makeArticle("wild-magic-wm", "power", "Wild Magic", SOP_BOOK.slug, {
        edition: "original",
        canonicalId: "wild-magic",
      }),
    );

    const tables = buildWildMagicSphereTables(maps, "ultimate");
    expect(tables).toEqual([
      {
        id: "wild-magic-alteration",
        sphereName: "Alteration",
        href: "/power/articles/wild-magic-alteration/",
        provenance: "pub:drop-dead-studios",
      },
      {
        id: "wild-magic-fallen-fey",
        sphereName: "Fallen Fey",
        href: "/power/articles/wild-magic-fallen-fey/",
        provenance: "pub:drop-dead-studios",
      },
    ]);
  });

  it("preserves explicit edition provenance when a sphere wild magic table exists in multiple editions", () => {
    const maps = makeBaseMaps();
    maps.sphereMap.set("power:life", {
      type: "sphere",
      id: "life",
      system: "power",
      name: "Life",
      icon: "life",
      sourceBook: USOP_BOOK.slug,
      tags: [],
    });
    maps.articleMap.set(
      "power:wild-magic-life",
      makeArticle(
        "wild-magic-life",
        "power",
        "Life Wild Magic Table",
        USOP_BOOK.slug,
        {
          edition: "ultimate",
          canonicalId: "wild-magic-life",
        },
      ),
    );
    maps.articleMap.set(
      "power:wild-magic-life-sop",
      makeArticle(
        "wild-magic-life-sop",
        "power",
        "Life Wild Magic Table",
        SOP_BOOK.slug,
        {
          edition: "original",
          canonicalId: "wild-magic-life",
        },
      ),
    );

    const tables = buildWildMagicSphereTables(maps, "ultimate");
    expect(tables).toEqual([
      {
        id: "wild-magic-alteration",
        sphereName: "Alteration",
        href: "/power/articles/wild-magic-alteration/",
        provenance: "pub:drop-dead-studios",
      },
      {
        id: "wild-magic-fallen-fey",
        sphereName: "Fallen Fey",
        href: "/power/articles/wild-magic-fallen-fey/",
        provenance: "pub:drop-dead-studios",
      },
      {
        id: "wild-magic-life",
        sphereName: "Life",
        href: "/power/articles/wild-magic-life/",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
      {
        id: "wild-magic-life-sop",
        sphereName: "Life",
        href: "/power/articles/wild-magic-life-sop/",
        provenance: "pub:drop-dead-studios edition:original",
      },
    ]);
  });
});
