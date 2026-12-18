import { describe, expect, it } from "vitest";
import {
  addToEditionBucket,
  getEntryUrl,
  pickFromBucket,
} from "../../sites/spheres/src/spheres/lib/entryDatabase";
import type { PowerEdition } from "../../sites/spheres/src/spheres/types";

function bucketOf(...entries: Array<[PowerEdition | undefined, string]>) {
  const map = new Map();
  for (const [edition, name] of entries) {
    addToEditionBucket(map, "k", name, edition);
  }
  return map.get("k");
}

describe("entry database edition fallback with Polished", () => {
  it("resolves a Polished lookup to the Ultimate entry when no Polished rework exists", () => {
    const ultimate = getEntryUrl(
      "sphere",
      "alteration",
      "/",
      "power",
      "ultimate",
    );
    expect(ultimate).toBe("/power/alteration/");
    expect(getEntryUrl("sphere", "alteration", "/", "power", "polished")).toBe(
      ultimate,
    );
  });

  it("keeps an editionless lookup on the Ultimate entry", () => {
    expect(getEntryUrl("sphere", "alteration", "/", "power")).toBe(
      "/power/alteration/",
    );
  });

  it("picks Polished over Ultimate for an editionless caller", () => {
    const bucket = bucketOf(
      ["polished", "polished"],
      ["ultimate", "ultimate"],
      ["original", "original"],
    );
    expect(pickFromBucket(bucket)).toBe("polished");
    expect(getEntryUrl("sphere", "dark", "/", "power")).toBe("/power/dark/");
  });

  it("picks a shared entry over Ultimate for an editionless caller", () => {
    const bucket = bucketOf(
      ["ultimate", "ultimate"],
      [undefined, "shared"],
      ["polished", "polished"],
    );
    expect(pickFromBucket(bucket)).toBe("shared");
  });

  it("falls back for an editionless caller to Polished, Original, then first", () => {
    expect(pickFromBucket(bucketOf(["original", "o"], ["polished", "p"]))).toBe(
      "p",
    );
    expect(pickFromBucket(bucketOf(["original", "o"]))).toBe("o");
  });

  it("falls back from Polished to an Original-only entry", () => {
    const bucket = bucketOf(["original", "original"]);
    expect(pickFromBucket(bucket, "polished")).toBe("original");
    expect(pickFromBucket(bucket, "ultimate")).toBe("original");
  });

  it("prefers Ultimate over shared for a Polished caller", () => {
    const bucket = bucketOf([undefined, "shared"], ["ultimate", "ultimate"]);
    expect(pickFromBucket(bucket, "polished")).toBe("ultimate");
    expect(pickFromBucket(bucket, "original")).toBe("shared");
  });

  it("returns nothing for an unknown lookup", () => {
    expect(
      getEntryUrl("sphere", "not-a-sphere", "/", "power", "polished"),
    ).toBeNull();
    expect(pickFromBucket(undefined, "polished")).toBeUndefined();
  });

  it("never applies an edition to a non-Power system", () => {
    const base = getEntryUrl("sphere", "alchemy", "/", "might");
    expect(getEntryUrl("sphere", "alchemy", "/", "might", "polished")).toBe(
      base,
    );
  });
});

describe("explicit archetype links resolve from real content", () => {
  it("builds class-scoped URLs for Power and Might archetypes", () => {
    expect(getEntryUrl("archetype", "ebonmage", "/", "power", "polished")).toBe(
      "/power/classes/thaumaturge/ebonmage/",
    );
    expect(getEntryUrl("archetype", "darkthrone", "/", "might")).toBe(
      "/might/classes/sentinel/darkthrone/",
    );
  });

  it("ignores staged systems so other-options never shadows live articles", () => {
    expect(getEntryUrl("article", "about-skill-challenges", "/")).toBe(
      "/guile/articles/about-skill-challenges/",
    );
    expect(getEntryUrl("article", "legendary-kineticist", "/")).toBeNull();
  });
});
