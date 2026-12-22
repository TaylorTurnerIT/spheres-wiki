import type {
  CoreBookMeta,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import type { EntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import {
  buildClassAttachmentIndex,
  resolveClassAttachments,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import {
  ACF_ROUTE_SEGMENT,
  acfArchetypeId,
  acfClassName,
  classifyChildProvenance,
  collectCollEntriesById,
  matchFeatureInLookup,
  normalizeFeatureAliasMap,
  resolveEntryEdition,
  stripAbilityTypeSuffix,
} from "@spheres-wiki/pf1e/lib/pf1eEntryHelpers";
import type {
  Pf1eArchetypeFeatureEntry,
  Pf1eClassEntry,
  Pf1eClassFeatureEntry,
} from "@spheres-wiki/pf1e/types";
import { describe, expect, it } from "vitest";
import { SPHERES_CROSS_EDITION_FEATURE_ALIASES } from "../../sites/spheres/src/spheres/lib/classFeatureRoutes";

const books = new Map<string, CoreBookMeta>([
  [
    "ultimate-book",
    {
      slug: "ultimate-book",
      title: "Ultimate Book",
      publisher: "DDS",
      publishedDate: "2020-01-01",
      edition: "ultimate",
    },
  ],
  [
    "neutral-book",
    {
      slug: "neutral-book",
      title: "Neutral Book",
      publisher: "DDS",
      publishedDate: "2021-01-01",
    },
  ],
]);

const policy: EntryPolicy = {
  classifyProvenance(input) {
    return input.superseded
      ? "superseded:polished"
      : (input.entryEdition ?? input.sourceBook?.edition ?? "neutral");
  },
  classifyChildProvenance(input) {
    if (input.superseded) return "superseded:polished";
    return input.entryEdition ?? input.ownerEdition ?? "child";
  },
  resolveEntryEdition(input) {
    return input.entryEdition ?? input.sourceBook?.edition;
  },
};

describe("pf1eEntryHelpers", () => {
  it("parses and builds ACF virtual archetype IDs", () => {
    expect(ACF_ROUTE_SEGMENT).toBe("alternate-class-features");
    expect(acfArchetypeId("shifter")).toBe("shifter-alternate-class-features");
    expect(acfClassName("shifter-alternate-class-features")).toBe("shifter");
    expect(acfClassName("-alternate-class-features")).toBeUndefined();
    expect(acfClassName("regular-archetype")).toBeUndefined();
  });

  it("strips ability-type suffixes and matches exact then stripped IDs", () => {
    expect(stripAbilityTypeSuffix("symbiat-danger-sense-ex")).toBe(
      "symbiat-danger-sense",
    );
    expect(stripAbilityTypeSuffix("armorist-summon-su")).toBe(
      "armorist-summon",
    );
    expect(stripAbilityTypeSuffix("wraith-form-sp")).toBe("wraith-form");
    expect(stripAbilityTypeSuffix("plain-feature")).toBe("plain-feature");

    const lookup = {
      exact: new Map([["feat-ex", "exact-hit"]]),
      stripped: new Map([["feat", "stripped-hit"]]),
    };
    expect(matchFeatureInLookup("feat-ex", lookup)).toBe("exact-hit");
    expect(matchFeatureInLookup("feat-su", lookup)).toBe("stripped-hit");
    expect(matchFeatureInLookup("unknown", lookup)).toBeUndefined();
  });

  it("normalizes feature alias maps across exact and suffix-stripped keys", () => {
    const normalized = normalizeFeatureAliasMap(
      SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    );
    expect(normalized?.get("symbiat-danger-sense-ex")).toEqual([
      "symbiat-trapsense-ex",
    ]);
    expect(normalized?.get("symbiat-danger-sense")).toEqual([
      "symbiat-trapsense-ex",
    ]);
    expect(normalizeFeatureAliasMap(undefined)).toBeUndefined();
  });

  it("resolves effective editions, child provenance, and raw collection entries", () => {
    expect(
      resolveEntryEdition(
        { sourceBook: "ultimate-book", system: "power" },
        books,
        policy,
      ),
    ).toBe("ultimate");
    expect(
      resolveEntryEdition(
        { sourceBook: "ultimate-book", edition: "original", system: "power" },
        books,
        policy,
      ),
    ).toBe("original");
    expect(
      classifyChildProvenance(
        { id: "t1", system: "power", sourceBook: "neutral-book" },
        "ultimate",
        books,
        policy,
      ),
    ).toBe("ultimate");
    expect(
      classifyChildProvenance(
        { id: "t1", system: "power", sourceBook: "neutral-book" },
        "ultimate",
        books,
        policy,
        new Set(["power:t1"]),
      ),
    ).toBe("superseded:polished");

    const rawMap = new Map<string, RawCollectionEntry>([
      [
        contentEntryKey("class-trait", "power", "t1"),
        { id: "t1", body: "Trait body", data: {} },
      ],
    ]);
    const collected = collectCollEntriesById(
      [
        { id: "t1", system: "power" },
        { id: "missing", system: "power" },
      ],
      "class-trait",
      rawMap,
    );
    expect(collected.size).toBe(1);
    expect(collected.get("t1")?.body).toBe("Trait body");
  });
});

describe("classAttachments alias resolution and pre-indexing", () => {
  it("matches suffix-stripped alias queries and keys bidirectionally when aliases are supplied", () => {
    const symbiat: Pf1eClassEntry = {
      type: "class",
      id: "symbiat",
      name: "Symbiat",
      system: "power",
      sourceBook: "ultimate-book",
      tags: [],
    };
    const trapSense: Pf1eClassFeatureEntry = {
      type: "class-feature",
      id: "symbiat-trapsense-ex",
      name: "Trap Sense (Ex)",
      system: "power",
      className: "symbiat",
      level: 3,
      sourceBook: "ultimate-book",
      tags: [],
    };
    const af: Pf1eArchetypeFeatureEntry = {
      type: "archetype-feature",
      id: "alt-sense",
      name: "Alt Sense",
      system: "power",
      archetypeId: "symbiat-alternate-class-features",
      level: 3,
      replaces: ["symbiat-danger-sense"],
      isAlternateClassFeature: true,
      sourceBook: "neutral-book",
      tags: [],
    };

    const withAliases = resolveClassAttachments(symbiat, [trapSense], {
      classTraits: [],
      archetypes: [],
      archetypeFeatures: [af],
      bookMetaMap: books,
      entryPolicy: policy,
      featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    });
    expect(withAliases.acfFeatures[0].replaces).toEqual([
      "symbiat-trapsense-ex",
    ]);

    const withoutAliases = resolveClassAttachments(symbiat, [trapSense], {
      classTraits: [],
      archetypes: [],
      archetypeFeatures: [af],
      bookMetaMap: books,
      entryPolicy: policy,
    });
    expect(withoutAliases.acfFeatures[0].replaces).toEqual([
      "symbiat-danger-sense",
    ]);

    const index = buildClassAttachmentIndex({
      classTraits: [],
      archetypes: [],
      archetypeFeatures: [af],
      featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    });
    const indexed = resolveClassAttachments(symbiat, [trapSense], {
      classTraits: [],
      archetypes: [],
      archetypeFeatures: [],
      bookMetaMap: books,
      entryPolicy: policy,
      index,
    });
    expect(indexed.acfFeatures).toEqual(withAliases.acfFeatures);
  });
});
