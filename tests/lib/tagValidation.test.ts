import { describe, expect, it } from "vitest";
import {
  ABILITY_TYPE_TAGS,
  BANNED_TAG_IDS,
  FEAT_ONLY_TAGS,
  validateEntryTags,
  validateTagDefinition,
  validateUnusedTags,
} from "../../scripts/lib/tag-validation.mjs";

const relPath = "book/power/tags/example.md";

describe("validateTagDefinition", () => {
  it("accepts a plain tag", () => {
    expect(
      validateTagDefinition({ id: "aegis", label: "Aegis", relPath }),
    ).toEqual([]);
  });

  it.each([...BANNED_TAG_IDS])("rejects banned tag id %s", (id) => {
    const errors = validateTagDefinition({ id, label: "Label", relPath });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(`"${id}"`);
  });

  it("rejects leading and trailing hyphens in ids", () => {
    expect(
      validateTagDefinition({ id: "-bad", label: "Bad", relPath }),
    ).toHaveLength(1);
    expect(
      validateTagDefinition({ id: "bad-", label: "Bad", relPath }),
    ).toHaveLength(1);
  });

  it("rejects em-dashes, brackets, and trailing hyphens in labels", () => {
    for (const label of ["SM—", "[Apoc]", "Apoc]", "Dash-", "Dash- "]) {
      expect(
        validateTagDefinition({ id: "fine", label, relPath }),
        label,
      ).toHaveLength(1);
    }
  });

  it("allows interior hyphens and spaces", () => {
    expect(
      validateTagDefinition({ id: "spell-like", label: "Spell-Like", relPath }),
    ).toEqual([]);
  });

  it("tolerates a missing label", () => {
    expect(
      validateTagDefinition({ id: "fine", label: undefined, relPath }),
    ).toEqual([]);
  });
});

describe("validateEntryTags", () => {
  const power = (tags: unknown, entryType = "talent") =>
    validateEntryTags({
      entryType,
      effectiveSystem: "power",
      tags,
      relPath,
    });

  it("accepts ordinary Power talent tags", () => {
    expect(power(["fire", "utility"])).toEqual([]);
  });

  it("ignores missing or non-array tags and non-string members", () => {
    expect(power(undefined)).toEqual([]);
    expect(power([1, null, "fire"])).toEqual([]);
  });

  it.each([...BANNED_TAG_IDS])("rejects banned tag %s on any entry", (tag) => {
    for (const [entryType, effectiveSystem] of [
      ["talent", "power"],
      ["feat", "might"],
      ["class-trait", "guile"],
      ["magic-item", undefined],
    ] as const) {
      expect(
        validateEntryTags({
          entryType,
          effectiveSystem,
          tags: [tag],
          relPath,
        }),
      ).toHaveLength(1);
    }
  });

  it.each([...ABILITY_TYPE_TAGS])(
    "rejects ability-type tag %s on Power talents",
    (tag) => {
      const errors = power(["fire", tag]);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(`"${tag}"`);
    },
  );

  it.each([...FEAT_ONLY_TAGS])(
    "rejects feat-only tag %s on Power talents",
    (tag) => {
      expect(power([tag])).toHaveLength(1);
    },
  );

  it("reports every offending tag", () => {
    expect(power(["extraordinary", "combat", "sm"])).toHaveLength(3);
  });

  it("allows feat-only and ability tags on Power feats", () => {
    expect(power(["combat", "mythic", "extraordinary"], "feat")).toEqual([]);
  });

  it("allows ability-type tags on Guile talents", () => {
    expect(
      validateEntryTags({
        entryType: "talent",
        effectiveSystem: "guile",
        tags: ["supernatural", "extraordinary", "spell-like"],
        relPath,
      }),
    ).toEqual([]);
  });

  it("allows extraordinary on class traits", () => {
    expect(
      validateEntryTags({
        entryType: "class-trait",
        effectiveSystem: "power",
        tags: ["extraordinary"],
        relPath,
      }),
    ).toEqual([]);
  });

  it("allows mythic on magic items", () => {
    expect(
      validateEntryTags({
        entryType: "magic-item",
        effectiveSystem: "power",
        tags: ["mythic"],
        relPath,
      }),
    ).toEqual([]);
  });
});

describe("validateUnusedTags", () => {
  const meta = (bookSlug: string, name: string) => ({
    bookSlug,
    relPath: `${bookSlug}/power/tags/${name}.md`,
  });

  it("reports a defined tag with no references", () => {
    const defined = new Map([["orphan", meta("some-book", "orphan")]]);
    const errors = validateUnusedTags(defined, new Map());
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"orphan"');
    expect(errors[0]).toContain("some-book/power/tags/orphan.md");
  });

  it("accepts a referenced tag", () => {
    const defined = new Map([["fire", meta("some-book", "fire")]]);
    const referenced = new Map([["fire", ["a.md"]]]);
    expect(validateUnusedTags(defined, referenced)).toEqual([]);
  });

  it("exempts __built-in__ tags with zero references", () => {
    const defined = new Map([["talent", meta("__built-in__", "talent")]]);
    expect(validateUnusedTags(defined, new Map())).toEqual([]);
  });
});
