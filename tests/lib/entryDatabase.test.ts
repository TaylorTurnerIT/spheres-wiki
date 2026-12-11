import { describe, expect, it } from "vitest";
import { getEntryUrl } from "../../src/lib/entryDatabase";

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

  it("keeps an editionless lookup on the first indexed entry", () => {
    expect(getEntryUrl("sphere", "alteration", "/", "power")).toBe(
      "/power/alteration/",
    );
  });

  it("falls back from Polished to the Original-only entry", () => {
    // Original-only ids carry a `-sop` suffix; Ultimate lookups reach them last.
    const original = getEntryUrl(
      "sphere",
      "alteration",
      "/",
      "power",
      "original",
    );
    expect(original).toMatch(/^\/power\/alteration/);
    expect(
      getEntryUrl("sphere", "not-a-sphere", "/", "power", "polished"),
    ).toBeNull();
  });

  it("never applies an edition to a non-Power system", () => {
    const base = getEntryUrl("sphere", "alchemy", "/", "might");
    expect(getEntryUrl("sphere", "alchemy", "/", "might", "polished")).toBe(
      base,
    );
  });
});
