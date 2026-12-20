// @vitest-environment happy-dom

import {
  replaceUrlPreservingState,
  safeDecodeURIComponent,
  syncQueryAndHash,
} from "@spheres-wiki/core/lib/urlSync";
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("urlSync", () => {
  beforeEach(() => {
    history.replaceState({ index: 7, scrollY: 42 }, "", "/feats/?a=1#old");
  });

  it("preserves history.state when replacing URLs and skips no-ops", () => {
    const spy = vi.spyOn(window.history, "replaceState");

    replaceUrlPreservingState("/feats/?a=1#old");
    expect(spy).not.toHaveBeenCalled();

    replaceUrlPreservingState("/feats/?a=2");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(window.history.state).toEqual({ index: 7, scrollY: 42 });
    expect(window.location.pathname).toBe("/feats/");
    expect(window.location.search).toBe("?a=2");
    expect(window.location.hash).toBe("");

    replaceUrlPreservingState("#ability-a");
    expect(window.location.search).toBe("?a=2");
    expect(window.location.hash).toBe("#ability-a");
    expect(window.history.state).toEqual({ index: 7, scrollY: 42 });

    spy.mockClear();
    replaceUrlPreservingState("?a=2#ability-a");
    expect(spy).not.toHaveBeenCalled();

    spy.mockImplementationOnce(() => {
      throw new DOMException("Rate limited", "SecurityError");
    });
    expect(() => replaceUrlPreservingState("?a=3")).not.toThrow();
  });

  it("updates query params and clears hash via syncQueryAndHash", () => {
    syncQueryAndHash({
      params: { q: "blast", empty: "", skipped: null },
      clearHash: true,
    });
    expect(window.location.pathname).toBe("/feats/");
    expect(window.location.search).toBe("?q=blast");
    expect(window.location.hash).toBe("");
    expect(window.history.state).toEqual({ index: 7, scrollY: 42 });

    syncQueryAndHash({ params: new URLSearchParams(), hash: "section-2" });
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#section-2");
  });

  it("decodes URI components without throwing on malformed input", () => {
    expect(safeDecodeURIComponent("hello%20world")).toBe("hello world");
    expect(safeDecodeURIComponent("%E0%A4%A")).toBe("%E0%A4%A");
  });
});
