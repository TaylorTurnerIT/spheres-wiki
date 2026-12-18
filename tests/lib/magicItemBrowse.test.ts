import {
  BROWSE_SSR_CAP,
  browseSearchText,
} from "@spheres-wiki/core/lib/browseRow";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../../sites/spheres/src/pages/magic-items/data.json";
import * as entryStore from "../../sites/spheres/src/spheres/entryStore";
import { contentEntryKey } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import { browseSearchText as featReExport } from "../../sites/spheres/src/spheres/lib/featBrowse";
import {
  buildMagicItemBrowseRows,
  buildMagicItemSearchText,
  formatPriceAndCl,
  magicItemCategoryOptions,
  magicItemSystemOptions,
  magicItemTagOptions,
} from "../../sites/spheres/src/spheres/lib/magicItemBrowse";
import type {
  MagicItemEntry,
  TagEntry,
} from "../../sites/spheres/src/spheres/types";

function item(
  partial: Partial<MagicItemEntry> & Pick<MagicItemEntry, "id" | "name">,
): MagicItemEntry {
  return {
    type: "magic-item",
    system: "power",
    category: "marvelous-item",
    sourceBook: "core",
    tags: [],
    ...partial,
  };
}

function tag(id: string, label: string, priority: number): TagEntry {
  return {
    type: "tag",
    id,
    label,
    priority,
    description: "",
    sourceBook: "__built-in__",
  };
}

function storeFor(entries: MagicItemEntry[]) {
  const tags = [
    tag("magic-item", "Magic Item", -10),
    tag("charm-item", "Charm", -5),
    tag("marvelous-item", "Marvelous Item", -5),
    tag("weapon", "Magic Weapon", -5),
    tag("weapon-special-ability", "Weapon Special Ability", -5),
    tag("wand", "Wand", -5),
    tag("scaling", "Scaling", 0),
    tag("wiki-item", "Wiki Item", 5),
  ];
  return entryStore.buildSpheresEntryStore(
    [{ slug: "core", publishedDate: "2020-01-01", entries }],
    { tagMap: new Map(tags.map((entry) => [entry.id, entry])) },
  );
}

function mapsFor(entries: MagicItemEntry[]) {
  const store = storeFor(entries);
  return {
    magicItemMap: store.of<MagicItemEntry>("magic-item"),
    tagMap: store.tags,
    bookMetaMap: store.books,
  };
}

describe("formatPriceAndCl", () => {
  it("joins price and caster level and adds the CL prefix once", () => {
    expect(formatPriceAndCl({ price: "2,000 gp", casterLevel: "5th" })).toBe(
      "2,000 gp · CL 5th",
    );
    expect(formatPriceAndCl({ casterLevel: "CL 9th" })).toBe("CL 9th");
    expect(formatPriceAndCl({ casterLevel: "cl 9th" })).toBe("cl 9th");
    expect(formatPriceAndCl({ price: "+1 bonus" })).toBe("+1 bonus");
    expect(formatPriceAndCl({})).toBe("");
  });
});

describe("buildMagicItemBrowseRows", () => {
  const maps = mapsFor([
    item({
      id: "torc",
      name: "Torc",
      category: "charm",
      slot: "neck",
      price: "900 gp",
      priceValue: 900,
      casterLevel: "3rd",
      aura: "faint enhancement",
      weight: "1 lb.",
      scaling: "every 4 levels",
      summary: "A torc.",
      tags: ["scaling"],
    }),
    item({ id: "box", name: "Box", slot: "slotless" }),
    item({ id: "axe", name: "Axe", category: "weapon", slot: "—" }),
    item({ id: "hidden", name: "Hidden", system: "pf1e" }),
  ]);
  const rows = buildMagicItemBrowseRows(maps);
  const torc = rows.find((row) => row.id === "torc");

  it("keeps player systems only, sorted by name", () => {
    expect(rows.map((row) => row.name)).toEqual(["Axe", "Box", "Torc"]);
  });

  it("describes an item with separate column cells, price, and a canonical link", () => {
    expect(torc).toMatchObject({
      category: "charm",
      categoryLabel: "Charms",
      cssKey: "power",
      cells: {
        category: "Charm",
        slot: "Neck",
        price: "900 gp",
        cl: "3rd",
      },
      priceValue: 900,
      summary: "A torc.",
    });
    expect(torc?.href).toContain("/power/magic-items/charm/torc/");
    expect(torc?.key).toBe(torc?.href);
  });

  it("labels slotless items and omits empty slots without duplicating category in displayTags", () => {
    expect(rows.map((row) => row.cells?.slot)).toEqual([
      "",
      "Slotless",
      "Neck",
    ]);
    expect(torc?.displayTags).toEqual(["magic-item", "scaling"]);
    expect(torc?.displayTags).not.toContain("charm-item");
  });

  it("adds magic-item and mapped category tags to full filter tags without colliding with Mind charm", () => {
    expect(torc?.tags).toEqual(["magic-item", "charm-item", "scaling"]);
    expect(torc?.tags).not.toContain("charm");
  });

  it("lets the search box match cell values and statblock fields", () => {
    if (!torc) throw new Error("Missing fixture row");
    const text = browseSearchText(torc, maps.tagMap);
    for (const needle of [
      "neck",
      "charm",
      "3rd",
      "faint enhancement",
      "900 gp",
      "every 4 levels",
      "1 lb.",
    ]) {
      expect(text).toContain(needle);
    }
    expect(featReExport(torc, maps.tagMap)).toBe(text);
  });

  it("orders filter options", () => {
    expect(magicItemSystemOptions(rows).map((o) => o.value)).toEqual(["power"]);
    expect(magicItemCategoryOptions(rows).map((o) => o.text)).toEqual([
      "Charms",
      "Marvelous Items",
      "Weapons",
    ]);
    expect(magicItemTagOptions(rows, maps.tagMap).map((o) => o.value)).toEqual([
      "magic-item",
      "charm-item",
      "weapon",
      "marvelous-item",
      "scaling",
    ]);
  });

  it("keys description text by row href", () => {
    const text = buildMagicItemSearchText(
      maps,
      new Map([
        [
          contentEntryKey("magic-item", "power", "torc"),
          { body: "**Aura** Grants [Haste](/x)." },
        ],
      ]),
    );
    expect(Object.keys(text)).toHaveLength(3);
    expect(text[torc?.href ?? ""]).toBe("aura grants haste.");
  });

  it("returns nothing for an empty catalog", () => {
    const empty = mapsFor([]);
    expect(buildMagicItemBrowseRows(empty)).toEqual([]);
    expect(buildMagicItemSearchText(empty, new Map())).toEqual({});
  });
});

describe("magic-items/data.json GET endpoint", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the rows past the cap with badges and numeric prices", async () => {
    const head = Array.from({ length: BROWSE_SSR_CAP }, (_, i) =>
      item({ id: `head-${i}`, name: `A ${String(i).padStart(3, "0")}` }),
    );
    const store = storeFor([
      ...head,
      item({
        id: "y-bonus",
        name: "Y Bonus",
        category: "weapon-special-ability",
        price: "+2 bonus",
        casterLevel: "6th",
      }),
      item({
        id: "y-priced",
        name: "Y Priced",
        category: "wand",
        price: "750 gp",
        priceValue: 750,
        tags: ["wiki-item"],
      }),
      item({ id: "z-artifact", name: "Z Artifact", price: "Artifact" }),
    ]);
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const data = await (await GET()).json();

    expect(data.cap).toBe(BROWSE_SSR_CAP);
    expect(data.total).toBe(BROWSE_SSR_CAP + 3);
    expect(data.labels["wiki-item"]).toBe("Wiki Item");
    expect(data.tooltips["bonus-weapon"]).toMatchObject({
      title: "Weapon Bonus Pricing",
      ariaLabel: "Weapon Bonus Pricing table",
    });
    expect(data.tooltips["bonus-weapon"].text).toContain("+2: 8,000 gp");
    expect(data.tail[0]).toMatchObject({
      n: "Y Bonus",
      cat: "weapon-special-ability",
      c: {
        category: "Weapon Special Ability",
        price: "+2 bonus",
        cl: "6th",
      },
      ct: { price: "bonus-weapon" },
    });
    expect(data.v).toBe(2);
    expect(data.tail[1]).toMatchObject({
      n: "Y Priced",
      sys: "power",
      cat: "wand",
      c: {
        category: "Wand",
        price: "750 gp",
      },
      pv: 750,
    });
    expect(data.tail[1]).not.toHaveProperty("k");
    expect(data.tail[1]).not.toHaveProperty("sl");
    expect(data.tail[1]).not.toHaveProperty("cl");
    expect(data.tail[1]).not.toHaveProperty("q");
    expect(data.tail[1]).not.toHaveProperty("mb");
    expect(data.tail[1]).not.toHaveProperty("ct");
    expect(data.tail[2].c).toMatchObject({ price: "Artifact" });
    expect(data.tail[2]).not.toHaveProperty("pv");
  });
});
