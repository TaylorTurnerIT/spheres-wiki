// @vitest-environment happy-dom

import { getClientEntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initSpheresClientEntryPolicy } from "../../sites/spheres/src/spheres/clientEntryPolicy";

describe("clientEntryPolicy snapshot caching", () => {
  beforeEach(() => {
    localStorage.clear();
    initSpheresClientEntryPolicy();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("reads localStorage once across repeated visibility checks", () => {
    localStorage.setItem("pref:hidden-publishers", '["studio-m"]');
    initSpheresClientEntryPolicy();

    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
    const policy = getClientEntryPolicy();

    expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(false);
    const readsAfterFirst = getItemSpy.mock.calls.length;
    expect(readsAfterFirst).toBeGreaterThan(0);

    for (let i = 0; i < 50; i++) {
      expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(false);
      expect(policy.isEntryVisible("might", "pub:drop-dead-studios")).toBe(
        true,
      );
    }
    expect(policy.hasActiveContentFilters()).toBe(true);
    expect(policy.buildSearchFilters()).toMatchObject({
      publisher: { none: ["studio-m"] },
    });
    expect(getItemSpy.mock.calls.length).toBe(readsAfterFirst);
  });

  it("invalidates cache on spheres:preferences-applied and astro:page-load", () => {
    const policy = getClientEntryPolicy();
    expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(true);

    localStorage.setItem("pref:hidden-publishers", '["studio-m"]');
    // Still cached before invalidation event.
    expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(true);

    document.dispatchEvent(new CustomEvent("spheres:preferences-applied"));
    expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(false);

    localStorage.removeItem("pref:hidden-publishers");
    expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(false);

    document.dispatchEvent(new Event("astro:page-load"));
    expect(policy.isEntryVisible("power", "pub:studio-m")).toBe(true);
  });

  it("invalidates cache on storage events for pref:* or null keys only", () => {
    const policy = getClientEntryPolicy();
    expect(policy.isEntryVisible("power", "april-fools")).toBe(true);

    localStorage.setItem("pref:show-april-fools", "false");
    window.dispatchEvent(new StorageEvent("storage", { key: "other:key" }));
    expect(policy.isEntryVisible("power", "april-fools")).toBe(true);

    window.dispatchEvent(
      new StorageEvent("storage", { key: "pref:show-april-fools" }),
    );
    expect(policy.isEntryVisible("power", "april-fools")).toBe(false);

    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(policy.isEntryVisible("power", "april-fools")).toBe(true);
  });

  it("invalidates cache when initSpheresClientEntryPolicy() is re-called", () => {
    const policy = getClientEntryPolicy();
    expect(policy.isEntryVisible("power", "edition:original")).toBe(false);

    localStorage.setItem("pref:power-edition", "original");
    expect(policy.isEntryVisible("power", "edition:original")).toBe(false);

    initSpheresClientEntryPolicy();
    expect(policy.isEntryVisible("power", "edition:original")).toBe(true);
  });

  it("registers invalidation listeners idempotently across repeated init calls", () => {
    const addDocSpy = vi.spyOn(document, "addEventListener");
    initSpheresClientEntryPolicy();
    initSpheresClientEntryPolicy();
    expect(addDocSpy).not.toHaveBeenCalled();
  });
});
