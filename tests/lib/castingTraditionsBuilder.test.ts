import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  type BuilderStore,
  filterBuilderStoreForPreferences,
  groupBySphere,
  pruneSelectionForStore,
  type SelectedIds,
  serializeBoon,
  serializeDrawback,
  serializeTradition,
} from "../../src/lib/castingTraditions/builderHelpers";
import { buildCastingTraditionBuilderStoreFromContent } from "../../src/lib/castingTraditions/pageData";
import { buildDefaultPreferences } from "../../src/lib/contentPreferences";
import { normalizeEntryData } from "../../src/lib/entryNormalization";
import * as resolution from "../../src/lib/resolveEntries";
import type {
  AnyEntry,
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  SphereEntry,
  TraditionEntry,
} from "../../src/lib/types";

vi.mock("astro:content", () => ({
  render: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

const bookMetaMap = new Map<string, BookMeta>([
  [
    "ultimate-spheres-of-power",
    {
      slug: "ultimate-spheres-of-power",
      title: "Ultimate Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2019-12-12",
      edition: "ultimate",
    },
  ],
  [
    "spheres-of-power",
    {
      slug: "spheres-of-power",
      title: "Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original",
    },
  ],
  [
    "expanded-options-3",
    {
      slug: "expanded-options-3",
      title: "Expanded Options 3",
      publisher: "Drop Dead Studios",
      publishedDate: "2016-05-01",
    },
  ],
  [
    "third-party-book",
    {
      slug: "third-party-book",
      title: "Third Party Book",
      publisher: "Studio M",
      publishedDate: "2020-02-01",
    },
  ],
  [
    "april-fools-book",
    {
      slug: "april-fools-book",
      title: "April Fools Book",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-04-01",
    },
  ],
  [
    "__built-in__",
    {
      slug: "__built-in__",
      title: "Built-in",
      publisher: "__system__",
      publishedDate: "2020-01-01",
    },
  ],
]);

describe("serializeDrawback / serializeBoon / serializeTradition", () => {
  it("normalizes Original and non--sop suffixed sphere ids via sphereById", () => {
    const sphereById = new Map<string, Pick<SphereEntry, "id" | "canonicalId">>(
      [
        ["alteration-sop", { id: "alteration-sop", canonicalId: "alteration" }],
        [
          "technomancy-acssoi",
          { id: "technomancy-acssoi", canonicalId: "technomancy" },
        ],
      ],
    );
    const originalSphereDrawback: DrawbackEntry = {
      type: "drawback",
      id: "lycanthropic-sop",
      system: "power",
      name: "Lycanthropic",
      sourceBook: "spheres-of-power",
      tags: [],
      drawbackKind: "sphere",
      drawbackValue: 1,
      sphere: "alteration-sop",
      canonicalSphere: "alteration",
    };
    const dualSphereDrawback: DrawbackEntry = {
      type: "drawback",
      id: "dual-tech",
      system: "power",
      name: "Dual Alteration/Technomancy",
      sourceBook: "spheres-of-power",
      tags: [],
      drawbackKind: "dual-sphere",
      drawbackValue: 1,
      spheres: ["alteration-sop", "technomancy-acssoi"],
    };

    const clientSingle = serializeDrawback(
      originalSphereDrawback,
      "<p>Original body</p>",
      bookMetaMap,
      sphereById,
    );
    const clientDual = serializeDrawback(
      dualSphereDrawback,
      "<p>Dual body</p>",
      bookMetaMap,
      sphereById,
    );

    expect(clientSingle.sphere).toBe("alteration");
    expect(clientSingle.provenance).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(clientDual.spheres).toEqual(["alteration", "technomancy"]);

    const grouped = groupBySphere([clientSingle, clientDual]);
    expect([...grouped.keys()]).toEqual([
      "alteration",
      "alteration/technomancy",
    ]);
  });

  it("serializes provenance on boons and traditions and omits core provenance", () => {
    const ultBoon: BoonEntry = {
      type: "boon",
      id: "fortified-casting",
      system: "power",
      name: "Fortified Casting",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
      boonCost: 1,
    };
    const origOverrideBoon: BoonEntry = {
      type: "boon",
      id: "mixed-original-boon",
      system: "power",
      name: "Mixed Original Boon",
      sourceBook: "expanded-options-3",
      edition: "original",
      tags: [],
      boonCost: 1,
    };
    const coreTradition: TraditionEntry = {
      type: "tradition",
      id: "core-tradition",
      system: "power",
      name: "Core Tradition",
      sourceBook: "__built-in__",
      tags: [],
      traditionKind: "custom",
      cam: { mode: "choose-one", abilities: ["int", "wis", "cha"] },
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
    };
    const origTradition: TraditionEntry = {
      ...coreTradition,
      id: "vancian-sop",
      name: "Vancian",
      sourceBook: "spheres-of-power",
      traditionKind: "standard",
    };

    expect(serializeBoon(ultBoon, "", bookMetaMap).provenance).toBe(
      "pub:drop-dead-studios edition:ultimate",
    );
    expect(serializeBoon(origOverrideBoon, "", bookMetaMap).provenance).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(serializeTradition(coreTradition, bookMetaMap).provenance).toBe(
      undefined,
    );
    expect(serializeTradition(origTradition, bookMetaMap).provenance).toBe(
      "pub:drop-dead-studios edition:original",
    );
  });
});

describe("filterBuilderStoreForPreferences & pruneSelectionForStore", () => {
  const rawStore: BuilderStore = {
    drawbacks: [
      {
        id: "draining-casting",
        name: "Draining Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        provenance: "pub:drop-dead-studios edition:ultimate",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
      {
        id: "draining-casting-sop",
        name: "Draining Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Spheres of Power",
        provenance: "pub:drop-dead-studios edition:original",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
      {
        id: "shared-drawback",
        name: "Shared Drawback",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Expanded Options 3",
        provenance: "pub:drop-dead-studios",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
      {
        id: "third-party-sphere",
        name: "Third Party Sphere Drawback",
        drawbackKind: "sphere",
        drawbackValue: 1,
        sphere: "alteration",
        sourceBookTitle: "Third Party Book",
        provenance: "pub:studio-m",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
      {
        id: "april-drawback",
        name: "April Drawback",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "April Fools Book",
        provenance: "pub:drop-dead-studios april-fools",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
    ],
    boons: [
      {
        id: "fortified-casting",
        name: "Fortified Casting",
        boonCost: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        provenance: "pub:drop-dead-studios edition:ultimate",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
      {
        id: "fortified-casting-sop",
        name: "Fortified Casting",
        boonCost: 1,
        sourceBookTitle: "Spheres of Power",
        provenance: "pub:drop-dead-studios edition:original",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
      {
        id: "shared-boon",
        name: "Shared Boon",
        boonCost: 1,
        sourceBookTitle: "Expanded Options 3",
        provenance: "pub:drop-dead-studios",
        tags: [],
        bodyHtml: "",
        bodyPlain: "",
      },
    ],
    traditions: [
      {
        id: "vancian",
        name: "Vancian",
        traditionKind: "standard",
        provenance: "pub:drop-dead-studios edition:ultimate",
        cam: { mode: "fixed", abilities: ["int"] },
        drawbacks: [{ id: "draining-casting" }],
        sphereDrawbacks: [],
        boons: [{ id: "fortified-casting" }],
      },
      {
        id: "vancian-sop",
        name: "Vancian",
        traditionKind: "standard",
        provenance: "pub:drop-dead-studios edition:original",
        cam: { mode: "fixed", abilities: ["int"] },
        drawbacks: [{ id: "draining-casting-sop" }],
        sphereDrawbacks: [],
        boons: [{ id: "fortified-casting-sop" }],
      },
      {
        id: "neutral-tradition",
        name: "Neutral Tradition",
        traditionKind: "custom",
        provenance: "pub:studio-m",
        cam: { mode: "choose-one", abilities: ["int", "wis"] },
        drawbacks: [{ id: "shared-drawback" }],
        sphereDrawbacks: [],
        boons: [{ id: "shared-boon" }],
      },
      {
        id: "neutral-using-ultimate",
        name: "Neutral Using Ultimate",
        traditionKind: "custom",
        provenance: "pub:drop-dead-studios",
        cam: { mode: "choose-one", abilities: ["int", "wis"] },
        drawbacks: [{ id: "draining-casting" }],
        sphereDrawbacks: [],
        boons: [{ id: "shared-boon" }],
      },
    ],
  };

  it("enforces strict Ultimate vs Original mutual exclusion and hides traditions with filtered-out dependencies", () => {
    const ultStore = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      powerEdition: "ultimate",
    });
    expect(ultStore.drawbacks.map((d) => d.id)).toEqual([
      "draining-casting",
      "shared-drawback",
      "third-party-sphere",
      "april-drawback",
    ]);
    expect(ultStore.boons.map((b) => b.id)).toEqual([
      "fortified-casting",
      "shared-boon",
    ]);
    expect(ultStore.traditions.map((t) => t.id)).toEqual([
      "vancian",
      "neutral-tradition",
      "neutral-using-ultimate",
    ]);

    const origStore = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      powerEdition: "original",
    });
    expect(origStore.drawbacks.map((d) => d.id)).toEqual([
      "draining-casting-sop",
      "shared-drawback",
      "third-party-sphere",
      "april-drawback",
    ]);
    expect(origStore.boons.map((b) => b.id)).toEqual([
      "fortified-casting-sop",
      "shared-boon",
    ]);
    // neutral-using-ultimate must be hidden in Original mode because draining-casting is Ultimate-only
    expect(origStore.traditions.map((t) => t.id)).toEqual([
      "vancian-sop",
      "neutral-tradition",
    ]);
  });

  it("honors hidden publishers and April Fools preferences", () => {
    const filtered = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      hiddenPublishers: ["studio-m"],
      showAprilFools: false,
    });
    expect(filtered.drawbacks.map((d) => d.id)).toEqual([
      "draining-casting",
      "shared-drawback",
    ]);
    expect(filtered.traditions.map((t) => t.id)).toEqual([
      "vancian",
      "neutral-using-ultimate",
    ]);
  });

  it("prunes preset, saved, and imported selections against the active store without mutating input", () => {
    const origStore = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      powerEdition: "original",
      hiddenPublishers: ["studio-m"],
      showAprilFools: false,
    });

    const presetSelection: SelectedIds = {
      drawbacks: ["draining-casting", "shared-drawback"],
      sphereDrawbacks: ["third-party-sphere"],
      boons: ["fortified-casting", "shared-boon"],
    };
    const savedSelection: SelectedIds = {
      drawbacks: ["draining-casting", "april-drawback", "shared-drawback"],
      sphereDrawbacks: ["third-party-sphere"],
      boons: ["fortified-casting"],
    };
    const importedSelection: SelectedIds = {
      drawbacks: ["nonexistent-id", "draining-casting-sop"],
      sphereDrawbacks: ["missing-sphere"],
      boons: ["fortified-casting", "fortified-casting-sop"],
    };

    expect(pruneSelectionForStore(presetSelection, origStore)).toEqual({
      drawbacks: ["shared-drawback"],
      sphereDrawbacks: [],
      boons: ["shared-boon"],
    });
    expect(pruneSelectionForStore(savedSelection, origStore)).toEqual({
      drawbacks: ["shared-drawback"],
      sphereDrawbacks: [],
      boons: [],
    });
    expect(pruneSelectionForStore(importedSelection, origStore)).toEqual({
      drawbacks: ["draining-casting-sop"],
      sphereDrawbacks: [],
      boons: ["fortified-casting-sop"],
    });
    expect(presetSelection.drawbacks).toHaveLength(2);
  });
});

function collectMarkdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectMarkdownFiles(full));
    else if (entry.name.endsWith(".md")) results.push(full);
  }
  return results;
}

function loadRealPowerTraditionBooks() {
  const contentRoot = path.resolve("src/content");
  const books: Array<{
    slug: string;
    publishedDate: string;
    sourceBookTitle?: string;
    edition?: "ultimate" | "original";
    meta: BookMeta;
    entries: AnyEntry[];
  }> = [];

  for (const dir of fs.readdirSync(contentRoot, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const bookRoot = path.join(contentRoot, dir.name);
    const metaPath = path.join(bookRoot, "_book.yaml");
    if (!fs.existsSync(metaPath)) continue;
    const meta = {
      slug: dir.name,
      ...(parseYaml(fs.readFileSync(metaPath, "utf8")) as Omit<
        BookMeta,
        "slug"
      >),
    };
    const files = [
      ...collectMarkdownFiles(path.join(bookRoot, "power/casting-traditions")),
      ...collectMarkdownFiles(path.join(bookRoot, "power/spheres")).filter(
        (file) => path.dirname(file) === path.join(bookRoot, "power/spheres"),
      ),
    ];
    if (files.length === 0) continue;

    const entries: AnyEntry[] = [];
    for (const file of files) {
      const rel = path.relative(bookRoot, file).replace(/\\/g, "/");
      const raw = fs.readFileSync(file, "utf8");
      const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!match) continue;
      const normalized = normalizeEntryData(
        parseYaml(match[1]) as Record<string, unknown>,
        rel,
        meta.system,
      );
      entries.push({ ...normalized, sourceBook: dir.name } as AnyEntry);
    }
    books.push({
      slug: dir.name,
      publishedDate: meta.publishedDate,
      sourceBookTitle: meta.title,
      edition: meta.edition,
      meta,
      entries,
    });
  }
  return books;
}

describe("real content builder store filtering", () => {
  it("ensures zero visible traditions reference missing drawbacks or boons in Ultimate and Original modes", async () => {
    const books = loadRealPowerTraditionBooks();
    const maps = resolution.buildResolvedMaps(books);
    for (const book of books) {
      maps.bookMetaMap.set(book.slug, book.meta);
    }

    vi.spyOn(resolution, "resolveEntries").mockResolvedValue(maps);
    vi.spyOn(resolution, "getCollEntriesMap").mockResolvedValue(new Map());

    const rawStore = await buildCastingTraditionBuilderStoreFromContent();
    expect(rawStore.drawbacks.length).toBeGreaterThan(0);
    expect(rawStore.boons.length).toBeGreaterThan(0);
    expect(rawStore.traditions.length).toBeGreaterThan(0);

    for (const edition of ["ultimate", "original"] as const) {
      const filtered = filterBuilderStoreForPreferences(rawStore, {
        ...buildDefaultPreferences(),
        powerEdition: edition,
      });
      const drawbackIds = new Set(filtered.drawbacks.map((d) => d.id));
      const boonIds = new Set(filtered.boons.map((b) => b.id));

      for (const tradition of filtered.traditions) {
        const missingDrawbacks = [
          ...tradition.drawbacks,
          ...tradition.sphereDrawbacks,
        ].filter((ref) => !drawbackIds.has(ref.id));
        const missingBoons = tradition.boons.filter(
          (ref) => !boonIds.has(ref.id),
        );
        expect(missingDrawbacks).toEqual([]);
        expect(missingBoons).toEqual([]);
      }
    }
  });
});
