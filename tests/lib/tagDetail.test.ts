import {
  BROWSE_SSR_CAP,
  browseTailResponse,
} from "@spheres-wiki/core/lib/browseRow";
import { describe, expect, it } from "vitest";
import {
  buildTagDetailsFromMaps,
  tagDetailColumns,
  tagDetailSystemOptions,
  tagDetailTypeOptions,
} from "../../sites/spheres/src/spheres/lib/tagDetail";
import type {
  BookMeta,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "../../sites/spheres/src/spheres/types";

function makeFixtureMaps() {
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
    [
      "som",
      {
        slug: "som",
        title: "Spheres of Might",
        publisher: "Drop Dead Studios",
        publishedDate: "2017-01-01",
      },
    ],
  ]);

  const tagMap = new Map<string, TagEntry>([
    [
      "talent",
      {
        type: "tag",
        id: "talent",
        label: "Talent",
        priority: 1,
        description: "A sphere talent.",
        sourceBook: "__built-in__",
      },
    ],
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
      "combat",
      {
        type: "tag",
        id: "combat",
        label: "Combat",
        priority: 20,
        description: "Combat-focused options.",
        sourceBook: "som",
      },
    ],
    [
      "magic-item",
      {
        type: "tag",
        id: "magic-item",
        label: "Magic Item",
        priority: 3,
        description: "A magic item.",
        sourceBook: "__built-in__",
      },
    ],
    [
      "empty-tag",
      {
        type: "tag",
        id: "empty-tag",
        label: "Empty Tag",
        priority: 99,
        description: "No entries yet.",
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
        tags: ["combat"],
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
        tags: ["combat"],
      },
    ],
    [
      "might:orphan-talent",
      {
        type: "talent",
        id: "orphan-talent",
        system: "might",
        sphere: "",
        tier: "basic",
        name: "Orphan Talent",
        sourceBook: "som",
        tags: ["combat"],
      },
    ],
  ]);

  const featMap = new Map<string, FeatEntry>([
    [
      "might:extra-combat-talent",
      {
        type: "feat",
        id: "extra-combat-talent",
        system: "might",
        name: "Extra Combat Talent",
        sourceBook: "som",
        tags: ["combat"],
      },
    ],
  ]);

  const magicItemMap = new Map<string, MagicItemEntry>([
    [
      "power:ring-of-fire",
      {
        type: "magic-item",
        id: "ring-of-fire",
        system: "power",
        category: "ring",
        name: "Ring of Fire",
        sourceBook: "usop",
        tags: ["combat"],
      },
    ],
  ]);

  const classMap = new Map<string, ClassEntry>([
    [
      "might:striker",
      {
        type: "class",
        id: "striker",
        system: "might",
        name: "Striker",
        sourceBook: "som",
        tags: ["combat"],
      } as ClassEntry,
    ],
  ]);

  const drawbackMap = new Map<string, DrawbackEntry>([
    [
      "power:focused-combat",
      {
        type: "drawback",
        id: "focused-combat",
        system: "power",
        name: "Focused Combat",
        sourceBook: "usop",
        tags: ["combat"],
        drawbackKind: "general",
        drawbackValue: 1,
      },
    ],
  ]);

  return {
    talentMap,
    featMap,
    magicItemMap,
    sphereMap,
    classMap,
    drawbackMap,
    bookMetaMap,
    tagMap,
  };
}

function seedExtraTalents(
  maps: ReturnType<typeof makeFixtureMaps>,
  count: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const id = `talent-${String(i).padStart(3, "0")}`;
    maps.talentMap.set(`power:${id}`, {
      type: "talent",
      id,
      system: "power",
      sphere: "destruction",
      tier: "basic",
      name: `Talent ${String(i).padStart(3, "0")}`,
      sourceBook: "usop",
      tags: [],
    });
  }
}

describe("tagDetail browse builder", () => {
  it("builds BrowseRow[] across all entry types with separate sphere and category cells", () => {
    const maps = makeFixtureMaps();
    const details = buildTagDetailsFromMaps(maps, new Map());

    const combat = details.get("combat");
    if (!combat) throw new Error("Missing combat detail");
    expect(combat.bookTitle).toBe("Spheres of Might");
    expect(combat.rows.map((r) => r.name)).toEqual([
      "Destruction",
      "Extra Combat Talent",
      "Flame Blast",
      "Focused Combat",
      "Orphan Talent",
      "Ring of Fire",
      "Striker",
    ]);

    const byId = new Map(combat.rows.map((r) => [r.id, r]));
    expect(byId.get("destruction")).toMatchObject({
      category: "sphere",
      categoryLabel: "Sphere",
      cells: {
        type: "Sphere",
        sphere: "",
        itemCategory: "",
        sourceBook: "Ultimate Spheres of Power",
      },
    });
    expect(byId.get("flame-blast")).toMatchObject({
      category: "talent",
      categoryLabel: "Talent",
      cells: {
        type: "Talent",
        sphere: "Destruction",
        itemCategory: "",
        sourceBook: "Ultimate Spheres of Power",
      },
    });
    expect(byId.get("orphan-talent")).toMatchObject({
      category: "talent",
      categoryLabel: "Talent",
      cells: {
        type: "Talent",
        sphere: "",
        itemCategory: "",
        sourceBook: "Spheres of Might",
      },
    });
    expect(byId.get("ring-of-fire")).toMatchObject({
      category: "magic-item",
      categoryLabel: "Magic Item",
      cells: {
        type: "Magic Item",
        sphere: "",
        itemCategory: "Ring",
        sourceBook: "Ultimate Spheres of Power",
      },
    });
    expect(byId.get("striker")).toMatchObject({
      category: "class",
      categoryLabel: "Class",
      cells: {
        type: "Class",
        sphere: "",
        itemCategory: "",
        sourceBook: "Spheres of Might",
      },
    });
    expect(byId.get("focused-combat")).toMatchObject({
      category: "drawback",
      categoryLabel: "Drawback",
      cells: {
        type: "Drawback",
        sphere: "",
        itemCategory: "",
        sourceBook: "Ultimate Spheres of Power",
      },
    });

    expect(tagDetailColumns(combat.rows).map((c) => c.label)).toEqual([
      "Name",
      "Type",
      "Sphere",
      "Category",
      "Tags",
      "Source Book",
    ]);

    expect(tagDetailSystemOptions(combat.rows).map((o) => o.value)).toEqual([
      "power",
      "might",
    ]);
    expect(tagDetailTypeOptions(combat.rows).map((o) => o.value)).toEqual([
      "sphere",
      "talent",
      "feat",
      "magic-item",
      "class",
      "drawback",
    ]);

    const empty = details.get("empty-tag");
    expect(empty?.rows).toEqual([]);
  });

  it("omits redundant Type and Sphere columns on magic-item-only tags and hides category tag pill", () => {
    const maps = makeFixtureMaps();
    const magicItem = buildTagDetailsFromMaps(maps, new Map()).get(
      "magic-item",
    );
    if (!magicItem) throw new Error("Missing magic-item detail");

    expect(tagDetailColumns(magicItem.rows).map((c) => c.label)).toEqual([
      "Name",
      "Category",
      "Tags",
      "Source Book",
    ]);
    const ring = magicItem.rows[0];
    expect(ring?.cells?.itemCategory).toBe("Ring");
    expect(ring?.displayTags).not.toContain("ring");
    expect(ring?.displayTags).not.toContain("magic-item");
  });

  it("excludes self and entry-type tags from displayTags while keeping full tags for filtering", () => {
    const maps = makeFixtureMaps();
    const combat = buildTagDetailsFromMaps(maps, new Map()).get("combat");
    if (!combat) throw new Error("Missing combat detail");

    const byId = new Map(combat.rows.map((r) => [r.id, r]));
    expect(byId.get("extra-combat-talent")?.cells?.type).toBe("Feat");

    for (const row of combat.rows) {
      expect(row.tags).toContain("combat");
      expect(row.displayTags).not.toContain("combat");
      expect(row.displayTags).not.toContain(row.category);
    }
  });

  it("omits Built-in source book on system tags and serves > BROWSE_SSR_CAP tails", async () => {
    const maps = makeFixtureMaps();
    seedExtraTalents(maps, BROWSE_SSR_CAP + 5);

    const details = buildTagDetailsFromMaps(maps, new Map());
    const talentDetail = details.get("talent");
    if (!talentDetail) throw new Error("Missing talent detail");
    expect(talentDetail.bookTitle).toBe("");
    expect(tagDetailColumns(talentDetail.rows).map((c) => c.label)).toEqual([
      "Name",
      "Sphere",
      "Tags",
      "Source Book",
    ]);
    expect(talentDetail.rows.length).toBeGreaterThan(BROWSE_SSR_CAP);
    for (const row of talentDetail.rows) {
      expect(row.tags).toContain("talent");
      expect(row.displayTags).not.toContain("talent");
    }

    const res = browseTailResponse(talentDetail.rows, maps.tagMap);
    const json = (await res.json()) as {
      v: number;
      cap: number;
      total: number;
      tags?: string[];
      tail: Array<{ n: string; c?: Record<string, string>; dtg?: number[] }>;
    };
    expect(json.v).toBe(2);
    expect(json.cap).toBe(BROWSE_SSR_CAP);
    expect(json.total).toBe(talentDetail.rows.length);
    expect(json.tail).toHaveLength(talentDetail.rows.length - BROWSE_SSR_CAP);
    expect(json.tail[0]?.c?.type).toBe("Talent");
    const decodedDisplayTags = (json.tail[0]?.dtg ?? []).map(
      (idx) => json.tags?.[idx],
    );
    expect(decodedDisplayTags).not.toContain("talent");
  });

  it("resolves sphereLink for sphere-scoped tags and omits staged or missing spheres (SPEC T43)", () => {
    const maps = makeFixtureMaps();
    maps.bookMetaMap.set("staged-book", {
      slug: "staged-book",
      title: "Staged Book",
      publisher: "Drop Dead Studios",
      publishedDate: "2025-01-01",
      staged: true,
    });
    const destruction: SphereEntry = {
      type: "sphere",
      id: "destruction",
      name: "Destruction",
      system: "power",
      icon: "destruction",
      sourceBook: "usop",
      tags: [],
    };
    const stagedSphere: SphereEntry = {
      type: "sphere",
      id: "staged-sphere",
      name: "Staged Sphere",
      system: "guile",
      icon: "guile",
      sourceBook: "staged-book",
      tags: [],
    };
    maps.sphereMap.set("power:destruction", destruction);
    maps.sphereMap.set("guile:staged-sphere", stagedSphere);

    maps.tagMap.set("blast-type", {
      type: "tag",
      id: "blast-type",
      label: "Blast Type",
      priority: 0,
      description: "Blast type talent.",
      sourceBook: "usop",
      system: "power",
      sphere: "destruction",
    });
    maps.tagMap.set("staged-tag", {
      type: "tag",
      id: "staged-tag",
      label: "Staged Tag",
      priority: 0,
      description: "Staged sphere tag.",
      sourceBook: "staged-book",
      system: "guile",
      sphere: "staged-sphere",
    });
    maps.tagMap.set("missing-sphere-tag", {
      type: "tag",
      id: "missing-sphere-tag",
      label: "Missing Sphere",
      priority: 0,
      description: "Points at missing sphere.",
      sourceBook: "usop",
      system: "power",
      sphere: "does-not-exist",
    });

    const details = buildTagDetailsFromMaps(maps, new Map());
    expect(details.get("blast-type")?.sphereLink).toEqual({
      name: "Destruction",
      href: "/power/destruction/",
    });
    expect(details.get("staged-tag")?.sphereLink).toBeUndefined();
    expect(details.get("missing-sphere-tag")?.sphereLink).toBeUndefined();
    expect(details.get("combat")?.sphereLink).toBeUndefined();
  });

  it("includes sphere-specific drawbacks on sphere identity tag detail pages and links to the sphere", () => {
    const maps = makeFixtureMaps();
    maps.tagMap.set("destruction-sphere", {
      type: "tag",
      id: "destruction-sphere",
      label: "Destruction",
      priority: -7,
      description: "Associated with the Destruction sphere.",
      sourceBook: "__built-in__",
      system: "power",
      sphere: "destruction",
    });
    maps.drawbackMap.set("power:energy-focus", {
      type: "drawback",
      id: "energy-focus",
      system: "power",
      name: "Energy Focus",
      sourceBook: "usop",
      tags: [],
      drawbackKind: "sphere",
      drawbackValue: 1,
      sphere: "destruction",
    });

    const details = buildTagDetailsFromMaps(maps, new Map());
    const destructionTag = details.get("destruction-sphere");
    expect(destructionTag?.sphereLink).toEqual({
      name: "Destruction",
      href: "/power/destruction/",
    });
    expect(destructionTag?.rows.map((r) => r.id)).toEqual([
      "energy-focus",
      "flame-blast",
    ]);
  });
});
