import { describe, expect, it } from "vitest";
import {
  buildTagBrowseRows,
  tagCategoryOptions,
  tagSystemOptions,
} from "../../sites/spheres/src/spheres/lib/tagBrowse";
import type {
  BookMeta,
  ClassEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "../../sites/spheres/src/spheres/types";

describe("tagBrowse", () => {
  const bookMetaMap = new Map<string, BookMeta>([
    [
      "__built-in__",
      {
        slug: "__built-in__",
        title: "Built-in System Tags",
        publisher: "__system__",
        publishedDate: "2020-01-01",
      },
    ],
    [
      "usop",
      {
        slug: "usop",
        title: "Ultimate Spheres of Power",
        publisher: "Drop Dead Studios",
        publishedDate: "2020-01-01",
      },
    ],
  ]);

  const tagMap = new Map<string, TagEntry>([
    [
      "basic",
      {
        type: "tag",
        id: "basic",
        label: "Basic",
        priority: 2,
        description: "A basic talent.",
        sourceBook: "__built-in__",
      },
    ],
    [
      "fire",
      {
        type: "tag",
        id: "fire",
        label: "Fire",
        priority: 100,
        description: "See [Destruction](/power/destruction/).",
        sourceBook: "usop",
        system: "power",
        sphere: "destruction",
      },
    ],
    [
      "utility",
      {
        type: "tag",
        id: "utility",
        label: "Utility",
        priority: 100,
        description: "Non-combat utility.",
        sourceBook: "usop",
      },
    ],
  ]);

  const sphereMap = new Map<string, SphereEntry>([
    [
      "power:destruction",
      {
        type: "sphere",
        id: "destruction",
        system: "power",
        name: "Destruction",
        icon: "destruction",
        sourceBook: "usop",
        tags: [],
      },
    ],
  ]);

  const talentMap = new Map<string, TalentEntry>([
    [
      "power:flame-blast",
      {
        type: "talent",
        id: "flame-blast",
        system: "power",
        sphere: "destruction",
        tier: "basic",
        name: "Flame Blast",
        sourceBook: "usop",
        tags: ["fire"],
      },
    ],
    [
      "might:leap",
      {
        type: "talent",
        id: "leap",
        system: "might",
        sphere: "athletics",
        tier: "basic",
        name: "Leap",
        sourceBook: "usop",
        tags: ["utility"],
      },
    ],
  ]);

  const maps = {
    tagMap,
    bookMetaMap,
    talentMap,
    featMap: new Map<string, FeatEntry>(),
    magicItemMap: new Map<string, MagicItemEntry>(),
    sphereMap,
    classMap: new Map<string, ClassEntry>(),
  };

  it("builds multi-system rows with TagBadge ids, HTML descriptions, and separate group/book cells", () => {
    const rows = buildTagBrowseRows(maps);
    expect(rows.map((r) => r.name)).toEqual(["Basic", "Fire", "Utility"]);

    const basic = rows[0];
    expect(basic).toMatchObject({
      nameTagId: "basic",
      systems: ["power", "might"],
      category: "system-tags",
      categoryLabel: "System Tags",
      cells: {
        group: "System Tag",
        sourceBook: "",
      },
      provenance: "",
    });

    const fire = rows[1];
    expect(fire).toMatchObject({
      nameTagId: "fire",
      systems: ["power"],
      category: "power:destruction",
      categoryLabel: "Destruction",
      cells: {
        group: "Destruction",
        sourceBook: "Ultimate Spheres of Power",
      },
      summary: "See Destruction.",
    });
    expect(fire?.summaryHtml).toContain('<a href="/power/destruction/"');

    const utility = rows[2];
    expect(utility).toMatchObject({
      systems: ["might"],
      category: "general",
      categoryLabel: "General",
      cells: {
        group: "General",
        sourceBook: "Ultimate Spheres of Power",
      },
    });
  });

  it("orders group options with System Tags first, General second, then spheres alphabetically", () => {
    const rows = buildTagBrowseRows(maps);
    expect(tagCategoryOptions(rows)).toEqual([
      { value: "system-tags", text: "System Tags" },
      { value: "general", text: "General" },
      { value: "power:destruction", text: "Destruction" },
    ]);
    expect(tagSystemOptions(rows).map((o) => o.value)).toEqual([
      "power",
      "might",
    ]);
  });

  it("resolves owning systems for sphere identity tags from single-sphere entries", () => {
    const withSphereTag = new Map(tagMap);
    withSphereTag.set("destruction-sphere", {
      type: "tag",
      id: "destruction-sphere",
      label: "Destruction",
      priority: -7,
      description: "Associated with the Destruction sphere.",
      sourceBook: "__built-in__",
      system: "power",
      sphere: "destruction",
    });
    const rows = buildTagBrowseRows({ ...maps, tagMap: withSphereTag });
    const destructionRow = rows.find((r) => r.id === "destruction-sphere");
    expect(destructionRow).toMatchObject({
      nameTagId: "destruction-sphere",
      systems: ["power"],
      category: "system-tags",
      cells: { group: "System Tag" },
    });
  });
});
