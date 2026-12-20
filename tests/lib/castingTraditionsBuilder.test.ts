import fs from "node:fs";
import path from "node:path";
import {
  addDrawbackIdToSelection,
  type BuilderStore,
  groupBySphere,
  isSafeFix,
  parseValidCam,
  pruneSelectionForStore,
  type SelectedIds,
  sanitizeSavedTraditionRecord,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import { filterBuilderStoreForPreferences } from "../../sites/spheres/src/spheres/castingTraditions/builderFilter";
import {
  serializeBoon,
  serializeDrawback,
  serializeTradition,
} from "../../sites/spheres/src/spheres/castingTraditions/builderSerialization";
import { buildCastingTraditionBuilderStoreFromContent } from "../../sites/spheres/src/spheres/castingTraditions/pageData";
import * as entryStore from "../../sites/spheres/src/spheres/entryStore";
import { buildDefaultPreferences } from "../../sites/spheres/src/spheres/lib/contentPreferences";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization";
import type {
  AnyEntry,
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  PowerEdition,
  SphereEntry,
  TraditionEntry,
} from "../../sites/spheres/src/spheres/types";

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
    expect(clientSingle.snippet).toBe("Original body");
    expect(clientSingle.bodyHtml).toBeUndefined();
    expect(clientSingle.bodyPlain).toBeUndefined();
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

  it("omits bodyPlain, nulls, and empty arrays while preserving tradition rules", () => {
    const drawback: DrawbackEntry = {
      type: "drawback",
      id: "minimal-drawback",
      system: "power",
      name: "Minimal Drawback",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
      drawbackKind: "general",
      drawbackValue: 1,
    };
    const boon: BoonEntry = {
      type: "boon",
      id: "minimal-boon",
      system: "power",
      name: "Minimal Boon",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
      boonCost: 1,
    };
    const traditionWithRules: TraditionEntry = {
      type: "tradition",
      id: "rule-tradition",
      system: "power",
      name: "Rule Tradition",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
      traditionKind: "custom",
      cam: { mode: "choose-one", abilities: ["int", "wis"] },
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
      rules: [{ op: "allow-cam", ability: "con", mode: "always" }],
    };

    const sDrawback = serializeDrawback(
      drawback,
      "<p>Body</p>",
      bookMetaMap,
    ) as Record<string, unknown>;
    expect("bodyPlain" in sDrawback).toBe(false);
    expect("sphere" in sDrawback).toBe(false);
    expect("spheres" in sDrawback).toBe(false);
    expect("tags" in sDrawback).toBe(false);
    expect(Object.values(sDrawback).every((value) => value !== null)).toBe(
      true,
    );

    const sBoon = serializeBoon(boon, "<p>Boon</p>", bookMetaMap) as Record<
      string,
      unknown
    >;
    expect("bodyPlain" in sBoon).toBe(false);
    expect("tags" in sBoon).toBe(false);
    expect("choices" in sBoon).toBe(false);
    expect(Object.values(sBoon).every((value) => value !== null)).toBe(true);

    const sTradition = serializeTradition(traditionWithRules, bookMetaMap);
    expect(sTradition.rules).toEqual([
      { op: "allow-cam", ability: "con", mode: "always" },
    ]);
    expect("sphereDrawbacks" in sTradition).toBe(false);
    expect("choices" in sTradition).toBe(false);
    expect("choiceSelections" in sTradition).toBe(false);
  });
});

describe("superseded:polished on serialized builder entries", () => {
  const base = {
    system: "power" as const,
    sourceBook: "ultimate-spheres-of-power",
    tags: [],
  };
  const drawback: DrawbackEntry = {
    ...base,
    type: "drawback",
    id: "frail",
    name: "Frail",
    drawbackKind: "general",
    drawbackValue: 1,
  };
  const boon: BoonEntry = {
    ...base,
    type: "boon",
    id: "sturdy",
    name: "Sturdy",
    boonCost: 1,
  };
  const tradition: TraditionEntry = {
    ...base,
    type: "tradition",
    id: "mystic",
    name: "Mystic",
    traditionKind: "standard",
    cam: { mode: "choose-one", abilities: ["int", "wis", "cha"] },
    drawbacks: [],
    sphereDrawbacks: [],
    boons: [],
  };
  const ULTIMATE = "pub:drop-dead-studios edition:ultimate";
  const SUPERSEDED = `${ULTIMATE} superseded:polished`;

  it("emits the token when a Polished rework replaces the entry", () => {
    expect(
      serializeDrawback(drawback, "", bookMetaMap, undefined, true).provenance,
    ).toBe(SUPERSEDED);
    expect(serializeBoon(boon, "", bookMetaMap, true).provenance).toBe(
      SUPERSEDED,
    );
    expect(serializeTradition(tradition, bookMetaMap, true).provenance).toBe(
      SUPERSEDED,
    );
  });

  it("omits the token by default or when the flag is false", () => {
    expect(serializeDrawback(drawback, "", bookMetaMap).provenance).toBe(
      ULTIMATE,
    );
    expect(serializeBoon(boon, "", bookMetaMap, false).provenance).toBe(
      ULTIMATE,
    );
    expect(serializeTradition(tradition, bookMetaMap).provenance).toBe(
      ULTIMATE,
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

  it("keeps traditions with dangling refs absent from rawStore while hiding traditions referencing preference-hidden entries", () => {
    const storeWithDangling: BuilderStore = {
      ...rawStore,
      traditions: [
        ...rawStore.traditions,
        {
          id: "dangling-ok",
          name: "Dangling Ok",
          traditionKind: "custom",
          provenance: "pub:drop-dead-studios",
          cam: { mode: "choose-one", abilities: ["int", "wis"] },
          drawbacks: [
            { id: "shared-drawback" },
            { id: "skilled-casting-craft" },
          ],
          sphereDrawbacks: [{ id: "focused-weather" }],
          boons: [{ id: "shared-boon" }, { id: "forge" }],
        },
        {
          id: "uses-third-party-sphere",
          name: "Uses Third Party Sphere",
          traditionKind: "custom",
          provenance: "pub:drop-dead-studios",
          cam: { mode: "choose-one", abilities: ["int"] },
          drawbacks: [{ id: "shared-drawback" }],
          sphereDrawbacks: [{ id: "third-party-sphere" }],
          boons: [],
        },
      ],
    };

    const ultStore = filterBuilderStoreForPreferences(storeWithDangling, {
      ...buildDefaultPreferences(),
      powerEdition: "ultimate",
    });
    expect(ultStore.traditions.map((t) => t.id)).toContain("dangling-ok");
    expect(ultStore.traditions.map((t) => t.id)).toContain(
      "uses-third-party-sphere",
    );

    const origStore = filterBuilderStoreForPreferences(storeWithDangling, {
      ...buildDefaultPreferences(),
      powerEdition: "original",
    });
    expect(origStore.traditions.map((t) => t.id)).toContain("dangling-ok");
    expect(origStore.traditions.map((t) => t.id)).not.toContain(
      "neutral-using-ultimate",
    );

    const noStudioMStore = filterBuilderStoreForPreferences(storeWithDangling, {
      ...buildDefaultPreferences(),
      hiddenPublishers: ["studio-m"],
    });
    expect(noStudioMStore.traditions.map((t) => t.id)).toContain("dangling-ok");
    expect(noStudioMStore.traditions.map((t) => t.id)).not.toContain(
      "uses-third-party-sphere",
    );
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
  const contentRoot = path.resolve("sites/spheres/src/content");
  const books: Array<{
    slug: string;
    publishedDate: string;
    sourceBookTitle?: string;
    edition?: PowerEdition;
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
      // Sphere index files: `spheres/<id>.md` or `spheres/<id>/<id>.md`.
      ...collectMarkdownFiles(path.join(bookRoot, "power/spheres")).filter(
        (file) =>
          path.dirname(file) === path.join(bookRoot, "power/spheres") ||
          path.basename(path.dirname(file)) === path.basename(file, ".md"),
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
  it("preserves all non-Original presets in Ultimate mode and hides traditions with filtered-out refs in Original mode", async () => {
    const books = loadRealPowerTraditionBooks();
    const store = entryStore.buildSpheresEntryStore(books, {
      bookMetaMap: new Map(books.map((book) => [book.slug, book.meta])),
    });

    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const rawStore = await buildCastingTraditionBuilderStoreFromContent();
    expect(rawStore.drawbacks.length).toBeGreaterThan(0);
    expect(rawStore.boons.length).toBeGreaterThan(0);
    expect(rawStore.traditions.length).toBeGreaterThan(0);

    const rawDrawbackIds = new Set(rawStore.drawbacks.map((d) => d.id));
    const rawBoonIds = new Set(rawStore.boons.map((b) => b.id));
    const expectedUltCount = rawStore.traditions.filter(
      (t) => !(t.provenance ?? "").split(/\s+/).includes("edition:original"),
    ).length;

    const ultStore = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      powerEdition: "ultimate",
    });
    expect(ultStore.traditions).toHaveLength(expectedUltCount);
    const ultTraditionIds = new Set(ultStore.traditions.map((t) => t.id));
    expect(ultTraditionIds.has("gadgeteer")).toBe(true);
    expect(ultTraditionIds.has("flame-blooded")).toBe(true);
    expect(ultTraditionIds.has("song-wielder")).toBe(true);

    for (const edition of ["ultimate", "original"] as const) {
      const filtered = filterBuilderStoreForPreferences(rawStore, {
        ...buildDefaultPreferences(),
        powerEdition: edition,
      });
      const visibleDrawbackIds = new Set(filtered.drawbacks.map((d) => d.id));
      const visibleBoonIds = new Set(filtered.boons.map((b) => b.id));

      for (const tradition of filtered.traditions) {
        const hiddenDrawbacks = [
          ...tradition.drawbacks,
          ...(tradition.sphereDrawbacks ?? []),
        ].filter(
          (ref) =>
            rawDrawbackIds.has(ref.id) && !visibleDrawbackIds.has(ref.id),
        );
        const hiddenBoons = tradition.boons.filter(
          (ref) => rawBoonIds.has(ref.id) && !visibleBoonIds.has(ref.id),
        );
        expect(hiddenDrawbacks).toEqual([]);
        expect(hiddenBoons).toEqual([]);
      }
    }
  });
  const loadRealRawStore = async () => {
    const books = loadRealPowerTraditionBooks();
    const store = entryStore.buildSpheresEntryStore(books, {
      bookMetaMap: new Map(books.map((book) => [book.slug, book.meta])),
    });
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);
    return buildCastingTraditionBuilderStoreFromContent();
  };
  const sphereRefIds = (store: BuilderStore, id: string): string[] =>
    store.traditions
      .find((t) => t.id === id)
      ?.sphereDrawbacks?.map((ref) => ref.id) ?? [];

  it("marks the Ultimate Dark drawbacks of real traditions superseded", async () => {
    const rawStore = await loadRealRawStore();
    expect(sphereRefIds(rawStore, "alchemist")).toEqual(
      expect.arrayContaining(["shadowed-brew-usop", "meld-into-dark"]),
    );
    for (const id of ["meld-into-dark", "shadowed-brew-usop"]) {
      const drawback = rawStore.drawbacks.find((d) => d.id === id);
      expect(drawback?.provenance, id).toContain("superseded:polished");
    }
  });

  it("keeps traditions with superseded Dark sphere drawbacks, remapping them to Polished", async () => {
    const rawStore = await loadRealRawStore();
    const polished = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      powerEdition: "polished",
    });
    const visibleIds = new Set(polished.drawbacks.map((d) => d.id));
    for (const id of ["alchemist", "monastic", "chi-tracer"]) {
      const refs = sphereRefIds(polished, id);
      expect(
        polished.traditions.some((t) => t.id === id),
        id,
      ).toBe(true);
      expect(
        refs.every((ref) => visibleIds.has(ref)),
        id,
      ).toBe(true);
      expect(refs, id).not.toContain("meld-into-dark");
      expect(new Set(refs).size, id).toBe(refs.length);
    }
    const alchemist = sphereRefIds(polished, "alchemist");
    expect(alchemist).toContain("shadowed-brew");
    expect(alchemist).not.toContain("shadowed-brew-usop");
  });
});

describe("Casting Tradition Builder XSS sanitization & accessibility contracts", () => {
  it("accepts only canonical 6 ability codes in parseValidCam", () => {
    for (const cam of ["str", "dex", "con", "int", "wis", "cha"]) {
      expect(parseValidCam(cam)).toBe(cam);
      expect(parseValidCam(` ${cam.toUpperCase()} `)).toBe(cam);
    }
    expect(parseValidCam("<img src=x onerror=alert(1)>")).toBeUndefined();
    expect(parseValidCam("&#99;&#111;&#110;")).toBeUndefined();
    expect(parseValidCam(null)).toBeUndefined();
  });

  it("sanitizes imported and saved tradition JSON records safely", () => {
    const store: BuilderStore = {
      drawbacks: [
        {
          id: "verbal-casting",
          name: "Verbal Casting",
          drawbackKind: "general",
          drawbackValue: 1,
          sourceBookTitle: "USoP",
          tags: [],
          bodyHtml: "",
          bodyPlain: "",
        },
      ],
      boons: [],
      traditions: [],
    };
    expect(sanitizeSavedTraditionRecord(null, store)).toBeNull();
    expect(sanitizeSavedTraditionRecord({ name: "No ID" }, store)).toBeNull();

    const sanitized = sanitizeSavedTraditionRecord(
      {
        id: "id-1",
        name: "  <script>alert(1)</script>  ",
        ts: "bad",
        cam: "<img src=x onerror=alert(1)>",
        camOverride: "yes",
        manualGDV: -5,
        manualBoonSlots: 2.8,
        drawbacks: ["verbal-casting", 42, "evil-id"],
        sphereDrawbacks: "bad",
        boons: [],
      },
      store,
    );

    expect(sanitized).not.toBeNull();
    expect(sanitized?.cam).toBeUndefined();
    expect(sanitized?.camOverride).toBe(false);
    expect(sanitized?.manualGDV).toBe(0);
    expect(sanitized?.manualBoonSlots).toBe(2);
    expect(sanitized?.drawbacks).toEqual(["verbal-casting"]);
    expect(sanitized?.sphereDrawbacks).toEqual([]);
  });

  it("sanitizes saved traditionId/choices and routes sphere drawbacks in safe fixes", () => {
    const store: BuilderStore = {
      drawbacks: [
        {
          id: "verbal-casting",
          name: "Verbal Casting",
          drawbackKind: "general",
          drawbackValue: 2,
          sourceBookTitle: "USoP",
          tags: [],
          bodyHtml: "",
          bodyPlain: "",
        },
        {
          id: "limited-teleport",
          name: "Limited Teleport",
          drawbackKind: "sphere",
          drawbackValue: 0,
          sphere: "Warp",
          sourceBookTitle: "USoP",
          tags: [],
          bodyHtml: "",
          bodyPlain: "",
        },
      ],
      boons: [
        {
          id: "need-warp-db",
          name: "Need Warp Drawback",
          boonCost: 1,
          sourceBookTitle: "USoP",
          tags: [],
          bodyHtml: "",
          bodyPlain: "",
          requires: { drawback: "limited-teleport" },
        },
      ],
      traditions: [
        {
          id: "valid-tradition",
          name: "Valid Tradition",
          traditionKind: "custom",
          cam: { mode: "fixed", abilities: ["int"] },
          drawbacks: [],
          sphereDrawbacks: [],
          boons: [],
        },
      ],
    };

    const ids: SelectedIds = {
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
    };
    addDrawbackIdToSelection(ids, store.drawbacks[0]);
    addDrawbackIdToSelection(ids, store.drawbacks[1]);
    addDrawbackIdToSelection(ids, store.drawbacks[1]);
    expect(ids).toEqual({
      drawbacks: ["verbal-casting"],
      sphereDrawbacks: ["limited-teleport"],
      boons: [],
    });
    expect(
      isSafeFix(
        {
          severity: "error",
          code: "missing-prerequisite",
          message: "Requires Limited Teleport",
          sourceIds: ["need-warp-db"],
        },
        store,
        {
          drawbacks: ["verbal-casting"],
          sphereDrawbacks: [],
          boons: ["need-warp-db"],
        },
      ),
    ).toBe(true);

    const withValidTradition = sanitizeSavedTraditionRecord(
      {
        id: "id-2",
        name: "Loaded",
        traditionId: "valid-tradition",
        choices: { pick: ["one", 42], empty: [] },
        drawbacks: [],
        sphereDrawbacks: [],
        boons: [],
      },
      store,
    );
    expect(withValidTradition?.traditionId).toBe("valid-tradition");
    expect(withValidTradition?.choices).toEqual({ pick: ["one"] });

    const withUnknownTradition = sanitizeSavedTraditionRecord(
      {
        id: "id-3",
        name: "Unknown Preset",
        traditionId: "missing-tradition",
        drawbacks: [],
        sphereDrawbacks: [],
        boons: [],
      },
      store,
    );
    expect(withUnknownTradition?.traditionId).toBeUndefined();
  });

  it("handles TraditionSelection with empty drawbacks and EntryRef boons in isSafeFix", () => {
    const store: BuilderStore = {
      drawbacks: [
        {
          id: "req-d",
          name: "Required Drawback",
          drawbackKind: "general",
          drawbackValue: 2,
          sourceBookTitle: "USoP",
        },
      ],
      boons: [
        {
          id: "b-needs-d",
          name: "Boon Needs D",
          boonCost: 1,
          sourceBookTitle: "USoP",
          requires: { drawback: "req-d" },
        },
      ],
      traditions: [],
    };
    const safe = isSafeFix(
      {
        severity: "error",
        code: "missing-prerequisite",
        message: "Requires Required Drawback",
        sourceIds: ["b-needs-d"],
      },
      store,
      {
        drawbacks: [],
        sphereDrawbacks: [],
        boons: [{ id: "b-needs-d" }],
      },
    );
    expect(safe).toBe(true);
  });

  it("keeps Builder component accessibility contracts intact", () => {
    const componentSrc = fs.readFileSync(
      path.resolve(
        "packages/spheres/src/castingTraditions/TraditionBuilder.astro",
      ),
      "utf8",
    );
    expect(componentSrc).toContain('aria-label="Filter general drawbacks"');
    expect(componentSrc).toContain(
      'aria-label="Decrease GM drawback adjustment"',
    );
    expect(componentSrc).toContain(
      'aria-label="Delete selected saved tradition"',
    );
    expect(componentSrc).not.toMatch(
      /<label class="builder-check-item"[\s\S]*?<a href="#/,
    );
  });

  it("lazy-loads shareLink and export modules on demand instead of statically bundling them on cold load", () => {
    const clientSrc = fs.readFileSync(
      path.resolve(
        "packages/spheres/src/castingTraditions/traditionBuilderClient.ts",
      ),
      "utf8",
    );
    expect(clientSrc).not.toMatch(
      /^import\s+\{[^}]*\}\s+from\s+["']\.\/shareLink["'];/m,
    );
    expect(clientSrc).not.toMatch(
      /^import\s+\{[^}]*\}\s+from\s+["']\.\/export["'];/m,
    );
    expect(clientSrc).toContain(
      'import type { SharedTraditionPayload } from "./shareLink";',
    );
    expect(clientSrc).toContain('import("./shareLink")');
    expect(clientSrc).toContain('import("./export")');
    expect(clientSrc).toContain("hasShareTokenInLocation");
  });
});
