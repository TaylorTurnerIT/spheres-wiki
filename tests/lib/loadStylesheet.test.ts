// @vitest-environment happy-dom

import {
  ensureStylesheet,
  isStylesheetPending,
} from "@spheres-wiki/core/lib/loadStylesheet";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("loadStylesheet", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
  });

  afterEach(() => {
    vi.useRealTimers();
    document.head.innerHTML = "";
  });

  it("waits for load on a pending stylesheet link, deduplicates concurrent calls, and clears pending state", async () => {
    const href = `/_astro/test-lazy-${Math.random().toString(36).slice(2)}.css`;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("href", href);
    link.setAttribute("data-lazy-stylesheet", "true");
    document.head.appendChild(link);

    const p1 = ensureStylesheet(href);
    const p2 = ensureStylesheet(href);
    expect(p1).toBe(p2);
    expect(isStylesheetPending(href)).toBe(true);

    link.dispatchEvent(new Event("load"));
    expect(await p1).toBe(true);
    expect(isStylesheetPending(href)).toBe(false);

    // Subsequent calls resolve immediately without duplicating the <link>.
    expect(await ensureStylesheet(href)).toBe(true);
    expect(
      document.head.querySelectorAll(`link[rel="stylesheet"][href="${href}"]`),
    ).toHaveLength(1);
  });

  it("preserves injected lazy stylesheets into event.newDocument.head on astro:before-swap", async () => {
    const href = `/_astro/test-persist-${Math.random().toString(36).slice(2)}.css`;
    await ensureStylesheet(href);

    const injected = document.head.querySelector<HTMLLinkElement>(
      `link[rel="stylesheet"][href="${href}"]`,
    );
    expect(injected).not.toBeNull();
    expect(injected?.getAttribute("data-lazy-stylesheet")).toBe("true");
    expect(isStylesheetPending(href)).toBe(false);

    const incoming = new DOMParser().parseFromString(
      "<!doctype html><html><head></head><body></body></html>",
      "text/html",
    );
    document.dispatchEvent(
      Object.assign(new Event("astro:before-swap"), {
        newDocument: incoming,
      }),
    );

    const cloned = incoming.head.querySelector<HTMLLinkElement>(
      `link[rel="stylesheet"][href="${href}"]`,
    );
    expect(cloned).not.toBeNull();
    expect(cloned?.getAttribute("data-lazy-stylesheet")).toBe("true");
  });

  it("resolves via fallback timeout if load/error never fire", async () => {
    vi.useFakeTimers();
    const href = `/_astro/test-timeout-${Math.random().toString(36).slice(2)}.css`;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("href", href);
    document.head.appendChild(link);

    let resolved: boolean | undefined;
    const p = ensureStylesheet(href).then((loaded) => {
      resolved = loaded;
    });
    expect(isStylesheetPending(href)).toBe(true);
    await vi.advanceTimersByTimeAsync(1500);
    await p;
    expect(resolved).toBe(false);
    expect(isStylesheetPending(href)).toBe(false);
  });
});
