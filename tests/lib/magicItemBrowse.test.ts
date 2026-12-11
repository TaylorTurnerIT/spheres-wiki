import { afterEach, describe, expect, it, vi } from "vitest";
import { BROWSE_SSR_CAP, browseSearchText } from "../../src/lib/browseRow";
import { contentEntryKey } from "../../src/lib/entryIdentity";
import { browseSearchText as featReExport } from "../../src/lib/featBrowse";
import {
  buildMagicItemBrowseRows,
  buildMagicItemSearchText,
  formatPriceAndCl,
  magicItemCategoryOptions,
  magicItemSystemOptions,
  magicItemTagOptions,
} from "../../src/lib/magicItemBrowse";
import * as resolution from "../../src/lib/resolveEntries";
import type { MagicItemEntry, TagEntry } from "../../src/lib/types";
import { GET } from "../../src/pages/magic-items/data.json";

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

function mapsFor(entries: MagicItemEntry[]) {
  const maps = resolution.buildResolvedMaps([
    { slug: "core", publishedDate: "2020-01-01", entries },
  ]);
  for (const entry of [
    tag("magic-item", "Magic Item", -10),
    tag("scaling", "Scaling", 0),
    tag("wiki-item", "Wiki Item", 5),
  ]) {
    maps.tagMap.set(entry.id, entry);
  }
  return maps;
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

  it("describes an item with badges, price, and a canonical link", () => {
    expect(torc).toMatchObject({
      category: "charm",
      categoryLabel: "Charms",
      cssKey: "power",
      metaBadges: ["Charm", "Slot: Neck"],
      detail: "900 gp · CL 3rd",
      priceValue: 900,
      summary: "A torc.",
    });
    expect(torc?.href).toContain("/power/magic-items/charm/torc/");
    expect(torc?.key).toBe(torc?.href);
  });

  it("labels slotless items and drops empty slots", () => {
    expect(rows.map((row) => row.metaBadges)).toEqual([
      ["Magic Weapon"],
      ["Marvelous Item", "Slotless"],
      ["Charm", "Slot: Neck"],
    ]);
  });

  it("adds the magic-item tag but never the category as a tag", () => {
    expect(torc?.tags).toContain("magic-item");
    expect(torc?.tags).toContain("scaling");
    expect(torc?.tags).not.toContain("charm");
  });

  it("lets the search box match badges and statblock fields", () => {
    if (!torc) throw new Error("Missing fixture row");
    const text = browseSearchText(torc, maps.tagMap);
    for (const needle of [
      "slot: neck",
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
    const maps = mapsFor([
      ...head,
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
    vi.spyOn(resolution, "resolveEntries").mockResolvedValue(maps);

    const data = await (await GET()).json();

    expect(data.cap).toBe(BROWSE_SSR_CAP);
    expect(data.total).toBe(BROWSE_SSR_CAP + 2);
    expect(data.labels["wiki-item"]).toBe("Wiki Item");
    expect(data.tail[0]).toMatchObject({
      n: "Y Priced",
      sys: "power",
      k: "power",
      cat: "wand",
      cl: "Wands",
      p: "750 gp",
      mb: ["Wand"],
      pv: 750,
    });
    expect(data.tail[1].p).toBe("Artifact");
    expect(data.tail[1]).not.toHaveProperty("pv");
  });
});
