import { describe, expect, it } from "vitest";
import { SYSTEMS } from "../../sites/spheres/src/config/site";
import {
  buildPagesIndex,
  classifyArticleTopic,
} from "../../sites/spheres/src/spheres/lib/pagesIndex";
import type {
  ArticleEntry,
  BookMeta,
  ClassEntry,
} from "../../sites/spheres/src/spheres/types";

function makeArticle(
  id: string,
  system: string | undefined,
  name: string,
  sourceBook = "core-book",
): ArticleEntry {
  return {
    type: "article",
    id,
    system,
    name,
    sourceBook,
    tags: [],
  };
}

function makeClass(
  id: string,
  system: string,
  name: string,
  isPrestige = false,
  sourceBook = "core-book",
): ClassEntry {
  return {
    type: "class",
    id,
    system,
    name,
    sourceBook,
    tags: [],
    isPrestige,
  };
}

describe("classifyArticleTopic", () => {
  it("maps each article pattern into its expected topic bucket", () => {
    expect(
      classifyArticleTopic("wild-magic-alteration", "Alteration Wild Magic"),
    ).toBe("wild-magic");
    expect(
      classifyArticleTopic("using-spheres-of-power", "Using Spheres of Power"),
    ).toBe("getting-started");
    expect(
      classifyArticleTopic("using-tinker-sphere", "Using the Tinker Sphere"),
    ).toBe("getting-started");
    expect(classifyArticleTopic("tinker-traditions", "Tinker Traditions")).toBe(
      "getting-started",
    );
    expect(
      classifyArticleTopic("casting-traditions-sop", "Casting Traditions"),
    ).toBe("getting-started");
    expect(classifyArticleTopic("weapons-part-2", "Weapons (Part 2)")).toBe(
      "equipment",
    );
    expect(classifyArticleTopic("sphere-bestiary", "Sphere Bestiary")).toBe(
      "bestiary",
    );
    expect(classifyArticleTopic("cleric-domains", "Cleric Domains")).toBe(
      "class-options",
    );
    expect(classifyArticleTopic("spellcrafting", "Spellcrafting")).toBe(
      "rules",
    );
    expect(
      classifyArticleTopic(
        "bb-code-profile-template",
        "BB Code Profile Template",
      ),
    ).toBe("other");
  });

  it("classifies reclassified Champions subsystems, bestiary, class-options, and tech/reliance articles", () => {
    for (const id of [
      "oaths",
      "virtues",
      "techniques",
      "accrual",
      "aristeia",
      "organizations",
      "strain",
      "mythic-rules",
      "mythic-spheres",
      "mythic-spheres-2",
      "origins",
      "origins-part-2",
      "spheres-of-origin",
      "developing-fantastic-nations",
      "optional-rules-for-obedience-feats",
      "variant-rules",
      "reliance",
      "running-the-tech-sphere",
      "tech-sphere-drones",
      "tech-technological-options",
    ]) {
      expect(classifyArticleTopic(id)).toBe("rules");
    }

    for (const id of [
      "using-champions-of-the-spheres",
      "how-to-build-a-champion",
      "unified-traditions",
      "character-roles",
      "tricks-and-strategies",
    ]) {
      expect(classifyArticleTopic(id)).toBe("getting-started");
    }

    expect(classifyArticleTopic("half-aberration")).toBe("bestiary");
    expect(classifyArticleTopic("warpriest-blessings")).toBe("class-options");
    expect(classifyArticleTopic("mountebank-skill-unlocks")).toBe(
      "class-options",
    );
    expect(classifyArticleTopic("spell-engines")).toBe("equipment");
  });

  it("classifies all 22 community example-build articles under example-builds", () => {
    const exampleBuildIds = [
      "assassin-sample-character",
      "the-bear-caller",
      "the-blaster",
      "the-classic-mage",
      "the-culinary-specialist",
      "the-edgewitch",
      "the-green-witch",
      "the-ice-knight",
      "the-macgyver",
      "the-master-of-illusions",
      "the-master-of-many-forms",
      "the-master-thief",
      "the-merry-rider",
      "the-mind-mage",
      "the-mountain",
      "the-shy-librarian",
      "the-sniper",
      "the-unbreakable",
      "the-veterinarian",
      "the-walking-hill",
      "the-wandering-sage",
      "the-waterlord",
    ];
    for (const id of exampleBuildIds) {
      expect(classifyArticleTopic(id)).toBe("example-builds");
    }
  });
});

describe("buildPagesIndex", () => {
  it("resolves canonical overrides, excludes internal/non-live articles, and separates prestige classes", () => {
    const bookMetaMap = new Map<string, BookMeta>([
      [
        "core-book",
        {
          slug: "core-book",
          title: "Core Book",
          publisher: "Drop Dead Studios",
          publishedDate: "2020-01-01",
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
        ),
      ],
      [
        "power:how-to-build-spherecaster",
        makeArticle(
          "how-to-build-spherecaster",
          "power",
          "How to Build a Spherecaster",
        ),
      ],
      [
        "power:casting-traditions",
        makeArticle("casting-traditions", "power", "Casting Traditions"),
      ],
      [
        "power:spellcrafting",
        makeArticle("spellcrafting", "power", "Spellcrafting"),
      ],
      [
        "power:rules",
        makeArticle("rules", "power", "Casting Traditions Rules"),
      ],
      [
        "power:standard-traditions",
        makeArticle("standard-traditions", "power", "Standard Traditions"),
      ],
      [
        "power:custom-traditions",
        makeArticle("custom-traditions", "power", "Custom Traditions"),
      ],
      [
        "power:general-drawbacks",
        makeArticle("general-drawbacks", "power", "General Drawbacks"),
      ],
      [
        "power:sphere-drawbacks",
        makeArticle("sphere-drawbacks", "power", "Sphere-Specific Drawbacks"),
      ],
      ["power:boons", makeArticle("boons", "power", "Boons")],
      [
        "might:adventuring-gear",
        makeArticle("adventuring-gear", "might", "Adventuring Gear"),
      ],
      ["guile:skill-rules", makeArticle("skill-rules", "guile", "Skill Rules")],
      ["champions:oaths", makeArticle("oaths", "champions", "Oaths")],
      [
        "champions:bb-code-profile-template",
        makeArticle(
          "bb-code-profile-template",
          "champions",
          "BB Code Profile Template",
        ),
      ],
      [":about", makeArticle("about", undefined, "About")],
      [
        "akashic:veilweaving-rules",
        makeArticle("veilweaving-rules", "akashic", "Veilweaving Rules"),
      ],
    ]);

    const classMap = new Map<string, ClassEntry>([
      ["power:incanter", makeClass("incanter", "power", "Incanter", false)],
      ["power:bokor", makeClass("bokor", "power", "Bokor", true)],
      [
        "might:aeronaut-captain",
        makeClass("aeronaut-captain", "might", "Aeronaut Captain", true),
      ],
      ["pf1e:wizard", makeClass("wizard", "pf1e", "Wizard", true)],
    ]);

    const result = buildPagesIndex({ articleMap, classMap, bookMetaMap });

    expect(result.entries).toHaveLength(9);
    expect(
      result.entries.filter((entry) => entry.kind === "article"),
    ).toHaveLength(7);
    expect(
      result.entries.filter((entry) => entry.kind === "prestige-class"),
    ).toHaveLength(2);

    const byId = new Map(
      result.entries.map((entry) => [`${entry.system}/${entry.id}`, entry]),
    );
    expect(byId.get("champions/oaths")?.topicId).toBe("rules");
    expect(byId.get("power/using-spheres-of-power")?.href).toBe(
      "/power/using-spheres-of-power/",
    );
    expect(byId.get("power/how-to-build-spherecaster")?.href).toBe(
      "/power/how-to-build-spherecaster/",
    );
    expect(byId.get("power/casting-traditions")?.href).toBe(
      "/power/casting-traditions/",
    );
    expect(byId.get("power/spellcrafting")?.href).toBe(
      "/power/articles/spellcrafting/",
    );
    expect(byId.get("power/bokor")?.href).toBe("/power/classes/bokor/");
    expect(byId.get("power/bokor")?.kind).toBe("prestige-class");

    for (const excluded of [
      "power/rules",
      "power/standard-traditions",
      "power/custom-traditions",
      "power/general-drawbacks",
      "power/sphere-drawbacks",
      "power/boons",
      "champions/bb-code-profile-template",
      "undefined/about",
      "akashic/veilweaving-rules",
      "power/incanter",
      "pf1e/wizard",
    ]) {
      expect(byId.has(excluded)).toBe(false);
    }

    expect(result.sections.map((section) => section.id)).toEqual([
      ...Object.keys(SYSTEMS),
      "prestige-classes",
    ]);

    const prestigeSection = result.sections.find(
      (s) => s.id === "prestige-classes",
    );
    expect(prestigeSection?.topics[0]?.entries.map((e) => e.name)).toEqual([
      "Aeronaut Captain",
      "Bokor",
    ]);

    const names = result.entries.map((entry) => entry.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("omits source-book titles for internal __built-in__ and __system__ books", () => {
    const bookMetaMap = new Map<string, BookMeta>([
      [
        "__built-in__",
        {
          slug: "__built-in__",
          title: "Built-in System Tags",
          publisher: "__system__",
          publishedDate: "2000-01-01",
        },
      ],
      [
        "internal-guide",
        {
          slug: "internal-guide",
          title: "Internal Guide",
          publisher: "__system__",
          publishedDate: "2000-01-01",
        },
      ],
    ]);

    const articleMap = new Map<string, ArticleEntry>([
      [
        "power:built-in-article",
        makeArticle(
          "built-in-article",
          "power",
          "Built-in Article",
          "__built-in__",
        ),
      ],
      [
        "power:system-article",
        makeArticle(
          "system-article",
          "power",
          "System Article",
          "internal-guide",
        ),
      ],
    ]);

    const result = buildPagesIndex({
      articleMap,
      classMap: new Map(),
      bookMetaMap,
    });

    for (const entry of result.entries) {
      expect(entry.bookTitle).toBe("");
    }
  });

  it("groups example builds under Example Builds per system with community publisher provenance", () => {
    const bookMetaMap = new Map<string, BookMeta>([
      [
        "spheres-of-power-wiki",
        {
          slug: "spheres-of-power-wiki",
          title: "Spheres of Power Wiki",
          publisher: "Spheres of Power Wiki (Community)",
          publishedDate: "1970-01-01",
        },
      ],
    ]);

    const articleMap = new Map<string, ArticleEntry>([
      [
        "power:the-classic-mage",
        makeArticle(
          "the-classic-mage",
          "power",
          "The Classic Mage",
          "spheres-of-power-wiki",
        ),
      ],
      [
        "might:the-sniper",
        makeArticle(
          "the-sniper",
          "might",
          "The Sniper",
          "spheres-of-power-wiki",
        ),
      ],
      [
        "champions:assassin-sample-character",
        makeArticle(
          "assassin-sample-character",
          "champions",
          "The Assassin (Sample Character)",
          "spheres-of-power-wiki",
        ),
      ],
    ]);

    const result = buildPagesIndex({
      articleMap,
      classMap: new Map(),
      bookMetaMap,
    });

    expect(result.activeTopics).toEqual([
      { id: "example-builds", label: "Example Builds" },
    ]);

    for (const system of ["power", "might", "champions"]) {
      const section = result.sections.find((s) => s.id === system);
      const group = section?.topics.find((t) => t.topicId === "example-builds");
      expect(group?.label).toBe("Example Builds");
      expect(group?.entries).toHaveLength(1);
      expect(group?.entries[0]?.provenance).toBe(
        "pub:spheres-of-power-wiki-community",
      );
    }
  });

  it("rejects prototype-collision system ids and handles missing/non-displayable books cleanly", () => {
    const bookMetaMap = new Map<string, BookMeta>([
      [
        "hidden-system-book",
        {
          slug: "hidden-system-book",
          title: "Hidden System Book",
          publisher: "__system__",
          publishedDate: "2020-01-01",
        },
      ],
    ]);

    const articleMap = new Map<string, ArticleEntry>([
      [
        "constructor:sneaky",
        makeArticle("sneaky", "constructor", "Sneaky Constructor", "raw-slug"),
      ],
      [
        "toString:sneaky",
        makeArticle("sneaky", "toString", "Sneaky ToString", "raw-slug"),
      ],
      [
        "__proto__:sneaky",
        makeArticle("sneaky", "__proto__", "Sneaky Proto", "raw-slug"),
      ],
      [
        "power:missing-book-art",
        makeArticle(
          "missing-book-art",
          "power",
          "Missing Book Art",
          "raw-slug",
        ),
      ],
      [
        "might:rules",
        makeArticle("rules", "might", "Might Rules", "hidden-system-book"),
      ],
    ]);

    const classMap = new Map<string, ClassEntry>([
      [
        "constructor:prestige",
        makeClass(
          "prestige",
          "constructor",
          "Proto Prestige",
          true,
          "raw-slug",
        ),
      ],
    ]);

    const result = buildPagesIndex({ articleMap, classMap, bookMetaMap });
    expect(result.entries.map((e) => `${e.system}/${e.id}`)).toEqual([
      "might/rules",
      "power/missing-book-art",
    ]);

    const missing = result.entries.find((e) => e.id === "missing-book-art");
    expect(missing?.bookTitle).toBe("raw-slug");
    expect(missing?.href).toBe("/power/articles/missing-book-art/");

    const mightRules = result.entries.find((e) => e.id === "rules");
    expect(mightRules?.bookTitle).toBe("");
    expect(mightRules?.topicId).toBe("rules");
  });

  it("handles empty maps and preserves topic ordering priority", () => {
    const empty = buildPagesIndex({
      articleMap: new Map(),
      classMap: new Map(),
      bookMetaMap: new Map(),
    });
    expect(empty.entries).toEqual([]);
    expect(empty.activeTopics).toEqual([]);
    expect(empty.sections.every((s) => s.topics.length === 0)).toBe(true);

    // Wild magic takes precedence over rules; getting-started over rules.
    expect(classifyArticleTopic("wild-magic-rules")).toBe("wild-magic");
    expect(classifyArticleTopic("using-tinker-sphere")).toBe("getting-started");
  });
});
