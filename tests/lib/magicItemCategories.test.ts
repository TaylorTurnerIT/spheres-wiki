import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import {
  supersededEntryKey,
  supersededKeysByPolished,
} from "../../sites/spheres/src/spheres/lib/editionCounterparts";
import {
  groupMagicItemsForCatalog,
  MAGIC_ITEM_CATALOG_HEADING,
} from "../../sites/spheres/src/spheres/lib/magicItemCatalog";
import {
  buildArticleMagicItemsIndex,
  buildMagicItemEditionCounterparts,
  buildMagicItemRulesArticleIndex,
  editionsMatch,
  getCanonicalMagicItemCategory,
  getMagicItemCategoryBrowseUrl,
  getMagicItemCategoryLabel,
  getMagicItemCategoryPriority,
  getMagicItemCategoryTagId,
  getMagicItemRulesArticleHref,
  getMagicItemsForArticle,
  getMagicItemUrl,
  MAGIC_ITEM_CATEGORIES,
} from "../../sites/spheres/src/spheres/lib/magicItemCategories";
import type {
  ArticleEntry,
  BookMeta,
  MagicItemEntry,
} from "../../sites/spheres/src/spheres/types";

function item(
  partial: Partial<MagicItemEntry> & Pick<MagicItemEntry, "id">,
): MagicItemEntry {
  return {
    type: "magic-item",
    name: partial.id,
    system: "power",
    category: "apparatus",
    sourceBook: "ultimate",
    tags: [],
    ...partial,
  };
}

function article(
  partial: Partial<ArticleEntry> & Pick<ArticleEntry, "id">,
): ArticleEntry {
  return {
    type: "article",
    name: partial.id,
    system: "power",
    sourceBook: "ultimate",
    tags: [],
    ...partial,
  } as ArticleEntry;
}

function book(slug: string, edition?: BookMeta["edition"]): BookMeta {
  return {
    slug,
    title: slug,
    publisher: "Drop Dead Studios",
    publishedDate: "2020-01-01",
    edition,
  };
}

const bookMetaMap = new Map<string, BookMeta>(
  [
    book("ultimate-spheres-of-power", "ultimate"),
    book("ultimate", "ultimate"),
    book("spheres-of-power", "original"),
    book("diamond-polished-dark", "polished"),
    book("supplement"),
  ].map((meta) => [meta.slug, meta]),
);

const byId = <T extends { id: string }>(entries: T[]) =>
  new Map(entries.map((entry) => [entry.id, entry]));

describe("magic item category registry", () => {
  it("lists the canonical categories in display order", () => {
    expect(MAGIC_ITEM_CATEGORIES.map((c) => c.slug)).toEqual([
      "apparatus",
      "charm",
      "compound",
      "implement",
      "implement-special-ability",
      "marvelous-item",
      "armor",
      "armor-special-ability",
      "weapon",
      "weapon-special-ability",
      "wand",
      "scroll",
      "spell-engine",
      "summoning-orb",
      "stimulant",
      "card-sleeve",
    ]);
  });

  it("gives singular and plural labels, with a readable fallback", () => {
    expect(getMagicItemCategoryLabel("apparatus")).toBe("Apparatus");
    expect(getMagicItemCategoryLabel("apparatus", true)).toBe("Apparatuses");
    expect(getMagicItemCategoryLabel("weapon")).toBe("Magic Weapon");
    expect(getMagicItemCategoryLabel("weapon", true)).toBe("Weapons");
    expect(getMagicItemCategoryLabel("odd-new-thing", true)).toBe(
      "Odd New Thing",
    );
  });

  it("orders by registry position and puts unknown categories last", () => {
    expect(getMagicItemCategoryPriority("apparatus")).toBe(0);
    expect(getMagicItemCategoryPriority("card-sleeve")).toBe(15);
    expect(getMagicItemCategoryPriority("odd-new-thing")).toBe(999);
  });

  it("builds detail and browse routes", () => {
    expect(getMagicItemUrl(item({ id: "carpet" }))).toBe(
      "/power/magic-items/apparatus/carpet/",
    );
    expect(getCanonicalMagicItemCategory({ category: "" })).toBe(
      "marvelous-item",
    );
    expect(getMagicItemCategoryBrowseUrl("wand")).toBe(
      "/magic-items/?category=wand",
    );
  });

  it("maps each category to a built-in tag id, avoiding the Mind charm collision", () => {
    expect(getMagicItemCategoryTagId("charm")).toBe("charm-item");
    for (const entry of MAGIC_ITEM_CATEGORIES) {
      if (entry.slug !== "charm") {
        expect(getMagicItemCategoryTagId(entry.slug)).toBe(entry.slug);
      }
      const tagPath = fileURLToPath(
        new URL(
          `../../sites/spheres/src/content/__built-in__/tags/${entry.tagId}.md`,
          import.meta.url,
        ),
      );
      expect(
        existsSync(tagPath),
        `Missing built-in tag ${entry.tagId}.md`,
      ).toBe(true);
    }
    expect(getMagicItemCategoryTagId("odd-new-thing")).toBe("odd-new-thing");
  });

  it("points every category at a rules article that exists in content", () => {
    const content = fileURLToPath(
      new URL("../../sites/spheres/src/content", import.meta.url),
    );
    const files = readdirSync(content, { recursive: true, encoding: "utf8" });
    const missing = MAGIC_ITEM_CATEGORIES.filter(
      (category) =>
        !files.some((file) =>
          file.endsWith(`/articles/${category.defaultArticle}.md`),
        ),
    );
    expect(missing).toEqual([]);
  });
});

describe("buildMagicItemEditionCounterparts", () => {
  const store = buildSpheresEntryStore([
    {
      slug: "ultimate-spheres-of-power",
      publishedDate: "2017-01-01",
      edition: "ultimate",
      entries: [
        item({ id: "carpet", sourceBook: "ultimate-spheres-of-power" }),
        item({
          id: "only-ultimate",
          sourceBook: "ultimate-spheres-of-power",
        }),
      ],
    },
    {
      slug: "spheres-of-power",
      publishedDate: "2014-01-01",
      edition: "original",
      entries: [item({ id: "carpet", sourceBook: "spheres-of-power" })],
    },
    {
      slug: "supplement",
      publishedDate: "2019-01-01",
      entries: [
        item({
          id: "shared-orb",
          category: "summoning-orb",
          sourceBook: "supplement",
        }),
      ],
    },
  ]);
  const editions = buildMagicItemEditionCounterparts(
    store.values<MagicItemEntry>("magic-item"),
    bookMetaMap,
  );

  it("pairs the suffixed Original twin with its Ultimate item, both ways", () => {
    expect(editions.get("power:carpet")).toMatchObject({
      currentEdition: "ultimate",
      counterparts: [
        {
          edition: "original",
          label: "Original",
          href: "/power/magic-items/apparatus/carpet-sop/",
        },
      ],
    });
    expect(editions.get("power:carpet-sop")?.counterparts[0]?.href).toBe(
      "/power/magic-items/apparatus/carpet/",
    );
  });

  it("gives no counterpart to a single item and no entry to a shared one", () => {
    expect(editions.get("power:only-ultimate")).toMatchObject({
      currentEdition: "ultimate",
      counterparts: [],
    });
    expect(editions.has("power:shared-orb")).toBe(false);
  });

  it("prefers the core book when two items claim one edition", () => {
    const twins = [
      item({ id: "carpet-x", canonicalId: "carpet" }),
      item({ id: "carpet", sourceBook: "ultimate-spheres-of-power" }),
      item({
        id: "carpet-sop",
        canonicalId: "carpet",
        sourceBook: "spheres-of-power",
      }),
    ];
    expect(
      buildMagicItemEditionCounterparts(twins, bookMetaMap).get(
        "power:carpet-sop",
      )?.counterparts[0]?.href,
    ).toBe("/power/magic-items/apparatus/carpet/");
  });
});

describe("getMagicItemRulesArticleHref", () => {
  const articles = byId([
    article({ id: "apparatuses", sourceBook: "ultimate-spheres-of-power" }),
    article({
      id: "apparatuses-sop",
      canonicalId: "apparatuses",
      sourceBook: "spheres-of-power",
    }),
    article({ id: "summoning-orbs", sourceBook: "supplement" }),
    article({ id: "marvelous-items-2" }),
  ]);
  const index = buildMagicItemRulesArticleIndex(articles.values(), bookMetaMap);
  const href = (entry: MagicItemEntry) =>
    getMagicItemRulesArticleHref(entry, index);

  it("follows the item's edition", () => {
    expect(href(item({ id: "a" }))).toBe("/power/articles/apparatuses/");
    expect(href(item({ id: "a", sourceBook: "spheres-of-power" }))).toBe(
      "/power/articles/apparatuses-sop/",
    );
  });

  it("falls back to a shared article, and to the unsuffixed one", () => {
    expect(href(item({ id: "orb", category: "summoning-orb" }))).toBe(
      "/power/articles/summoning-orbs/",
    );
    expect(href(item({ id: "a", sourceBook: "supplement" }))).toBe(
      "/power/articles/apparatuses/",
    );
  });

  it("never links an item to the other edition's article", () => {
    const wands = buildMagicItemRulesArticleIndex(
      [article({ id: "wands", sourceBook: "ultimate-spheres-of-power" })],
      bookMetaMap,
    );
    const wand = (sourceBook: string) =>
      getMagicItemRulesArticleHref(
        item({ id: "a", category: "wand", sourceBook }),
        wands,
      );

    expect(wand("spheres-of-power")).toBeUndefined();
    expect(wand("ultimate-spheres-of-power")).toBe("/power/articles/wands/");
    expect(wand("supplement")).toBe("/power/articles/wands/");
  });

  it("does not cross editions through an explicit sourceArticle", () => {
    expect(
      href(
        item({
          id: "a",
          sourceArticle: "apparatuses-sop",
          sourceBook: "ultimate-spheres-of-power",
        }),
      ),
    ).toBeUndefined();
  });

  it("prefers an explicit sourceArticle", () => {
    expect(href(item({ id: "a", sourceArticle: "marvelous-items-2" }))).toBe(
      "/power/articles/marvelous-items-2/",
    );
  });

  it("returns nothing when no article matches", () => {
    expect(href(item({ id: "a", category: "wand" }))).toBeUndefined();
    expect(href(item({ id: "a", category: "odd-new-thing" }))).toBeUndefined();
    expect(href(item({ id: "a", system: "might" }))).toBeUndefined();
  });
});

describe("getMagicItemsForArticle", () => {
  const items = byId([
    item({ id: "zeppelin" }),
    item({ id: "anchor" }),
    item({
      id: "anchor-sop",
      canonicalId: "anchor",
      sourceBook: "spheres-of-power",
    }),
    item({ id: "shared", sourceBook: "supplement" }),
    item({ id: "ring", category: "marvelous-item" }),
    item({
      id: "cloak",
      category: "marvelous-item",
      sourceArticle: "marvelous-items-2",
    }),
    item({
      id: "orb",
      category: "summoning-orb",
      sourceBook: "supplement",
    }),
    item({
      id: "whetstone",
      system: "might",
      category: "marvelous-item",
      sourceArticle: "practitioner-magic-items",
      sourceBook: "supplement",
    }),
  ]);
  const index = buildArticleMagicItemsIndex(items.values(), bookMetaMap);
  const ids = (entry: ArticleEntry) =>
    getMagicItemsForArticle(entry, index).map((m) => m.id);

  it("splits editions and shows shared items on both", () => {
    expect(
      ids(
        article({ id: "apparatuses", sourceBook: "ultimate-spheres-of-power" }),
      ),
    ).toEqual(["anchor", "shared", "zeppelin"]);
    expect(
      ids(
        article({
          id: "apparatuses-sop",
          canonicalId: "apparatuses",
          sourceBook: "spheres-of-power",
        }),
      ),
    ).toEqual(["anchor-sop", "shared"]);
  });

  it("keeps two articles of one category apart by sourceArticle", () => {
    expect(ids(article({ id: "marvelous-items" }))).toEqual(["ring"]);
    expect(ids(article({ id: "marvelous-items-2" }))).toEqual(["cloak"]);
  });

  it("lists items on a shared article and respects the system", () => {
    expect(
      ids(article({ id: "summoning-orbs", sourceBook: "supplement" })),
    ).toEqual(["orb"]);
    expect(
      ids(
        article({
          id: "practitioner-magic-items",
          system: "might",
          sourceBook: "supplement",
        }),
      ),
    ).toEqual(["whetstone"]);
    expect(ids(article({ id: "practitioner-magic-items" }))).toEqual([]);
    expect(ids(article({ id: "wild-magic" }))).toEqual([]);
  });

  it("groups by category order, then by name", () => {
    const mixed = byId([
      item({
        id: "z-ability",
        category: "implement-special-ability",
      }),
      item({ id: "b-implement", category: "implement" }),
      item({ id: "a-implement", category: "implement" }),
    ]);
    expect(
      getMagicItemsForArticle(
        article({ id: "implements" }),
        buildArticleMagicItemsIndex(mixed.values(), bookMetaMap),
      ).map((m) => m.id),
    ).toEqual(["a-implement", "b-implement", "z-ability"]);
  });
});

describe("groupMagicItemsForCatalog", () => {
  it("groups rows with links, price text, and canonical anchors", () => {
    const [group] = groupMagicItemsForCatalog([
      item({
        id: "carpet-sop",
        canonicalId: "carpet",
        price: "500 gp",
        casterLevel: "3rd",
        summary: "Flies.",
      }),
    ]);
    expect(group.label).toBe("Apparatuses");
    expect(group.browseHref).toBe("/magic-items/?category=apparatus");
    expect(group.rows[0]).toMatchObject({
      anchor: "carpet",
      href: "/power/magic-items/apparatus/carpet-sop/",
      meta: "500 gp · CL 3rd",
      summary: "Flies.",
    });
  });

  it("never repeats an anchor or takes a heading id", () => {
    const groups = groupMagicItemsForCatalog(
      [
        item({ id: "carpet-x", canonicalId: "carpet" }),
        item({ id: "carpet" }),
        item({ id: "lamp", category: "charm" }),
      ],
      ["lamp"],
    );
    expect(groups.map((g) => g.rows.map((r) => r.anchor))).toEqual([
      ["carpet-x", "carpet"],
      [undefined],
    ]);
  });

  it("truncates long summaries and names its own heading", () => {
    const [group] = groupMagicItemsForCatalog([
      item({ id: "long", summary: "word ".repeat(60).trim() }),
    ]);
    expect(group.rows[0].summary.length).toBeLessThanOrEqual(110);
    expect(group.rows[0].summary.endsWith("…")).toBe(true);
    expect(MAGIC_ITEM_CATALOG_HEADING.slug).toBe("magic-item-catalog");
  });
});

describe("editionsMatch", () => {
  it("treats Polished and Ultimate as compatible", () => {
    expect(editionsMatch("polished", "ultimate")).toBe(true);
    expect(editionsMatch("ultimate", "polished")).toBe(true);
  });

  it("matches shared entries and identical editions", () => {
    expect(editionsMatch(undefined, "original")).toBe(true);
    expect(editionsMatch("polished", undefined)).toBe(true);
    expect(editionsMatch("original", "original")).toBe(true);
  });

  it("keeps Original apart from Polished and Ultimate", () => {
    expect(editionsMatch("original", "polished")).toBe(false);
    expect(editionsMatch("ultimate", "original")).toBe(false);
  });
});

describe("magic items superseded by a Polished rework", () => {
  const polished = item({
    id: "shadow-cloak",
    sourceBook: "diamond-polished-dark",
  });
  const ultimate = item({
    id: "shadow-cloak-usop",
    canonicalId: "shadow-cloak",
    sourceBook: "ultimate-spheres-of-power",
  });
  const unrelated = item({ id: "plain-ring" });
  const mightTwin = item({
    id: "shadow-cloak-usop",
    system: "might",
    canonicalId: "shadow-cloak",
  });

  it("keys the Ultimate item, not the Polished item or an unrelated one", () => {
    const keys = supersededKeysByPolished(
      [polished, ultimate, unrelated, mightTwin],
      bookMetaMap,
    );
    expect([...keys]).toEqual([supersededEntryKey(ultimate)]);
    expect(keys.has(supersededEntryKey(mightTwin))).toBe(false);
  });

  it("pairs a Polished item with an Ultimate rules article", () => {
    expect(editionsMatch("polished", "ultimate")).toBe(true);
  });
});
