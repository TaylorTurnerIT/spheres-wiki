import { describe, expect, it } from "vitest";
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
import { buildDefaultPreferences } from "../../src/lib/contentPreferences";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  TraditionEntry,
} from "../../src/lib/types";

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
  it("normalizes Original sphere drawback ids and groups under canonical sphere names", () => {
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
      id: "dual-sop",
      system: "power",
      name: "Dual Alteration/War",
      sourceBook: "spheres-of-power",
      tags: [],
      drawbackKind: "dual-sphere",
      drawbackValue: 1,
      spheres: ["alteration-sop", "war-sop"],
    };

    const clientSingle = serializeDrawback(
      originalSphereDrawback,
      "<p>Original body</p>",
      bookMetaMap,
    );
    const clientDual = serializeDrawback(
      dualSphereDrawback,
      "<p>Dual body</p>",
      bookMetaMap,
    );

    expect(clientSingle.sphere).toBe("alteration");
    expect(clientSingle.provenance).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(clientDual.spheres).toEqual(["alteration", "war"]);

    const grouped = groupBySphere([clientSingle, clientDual]);
    expect([...grouped.keys()]).toEqual(["alteration", "alteration/war"]);
    expect(grouped.get("alteration")?.map((d) => d.id)).toEqual([
      "lycanthropic-sop",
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
    ],
  };

  it("enforces strict Ultimate vs Original mutual exclusion while preserving edition-neutral entries", () => {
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
    expect(filtered.traditions.map((t) => t.id)).toEqual(["vancian"]);
  });

  it("prunes selections no longer present in the filtered store without mutating input", () => {
    const selection: SelectedIds = {
      drawbacks: ["draining-casting", "shared-drawback", "april-drawback"],
      sphereDrawbacks: ["third-party-sphere"],
      boons: ["fortified-casting", "shared-boon"],
    };

    const origStore = filterBuilderStoreForPreferences(rawStore, {
      ...buildDefaultPreferences(),
      powerEdition: "original",
      hiddenPublishers: ["studio-m"],
      showAprilFools: false,
    });

    const pruned = pruneSelectionForStore(selection, origStore);
    expect(pruned).toEqual({
      drawbacks: ["shared-drawback"],
      sphereDrawbacks: [],
      boons: ["shared-boon"],
    });
    // Original selection remains unchanged
    expect(selection.drawbacks).toHaveLength(3);
    expect(selection.sphereDrawbacks).toHaveLength(1);
    expect(selection.boons).toHaveLength(2);
  });
});
