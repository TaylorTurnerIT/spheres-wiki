// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initTagDetailTail } from "../../src/lib/tagDetailClient";

type ObserverInstance = {
  callback: IntersectionObserverCallback;
  disconnect: ReturnType<typeof vi.fn>;
  observe: ReturnType<typeof vi.fn>;
};

const observers: ObserverInstance[] = [];

class FakeIntersectionObserver {
  disconnect = vi.fn();
  observe = vi.fn();
  callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    observers.push(this);
  }
}

function makeRows(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    g: 0,
    n: `Entry ${i}`,
    u: `/might/spheres/example/entry-${i}/`,
    s: "Example",
    sys: "might",
    b: [],
  }));
}

function triggerIntersection(observer: ObserverInstance) {
  observer.callback(
    [{ isIntersecting: true } as IntersectionObserverEntry],
    observer as unknown as IntersectionObserver,
  );
}

describe("tag detail tail", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div class="tag-entry-list"></div>
      <p data-tag-tail-status data-tag-id="talent">Loading…</p>
    `;
    observers.length = 0;
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  });

  afterEach(() => {
    document.dispatchEvent(new Event("astro:before-swap"));
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("renders escaped tail content with its system and cleans up on swap", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          groups: ["Might"],
          labels: { "danger-tag": "Danger <tag>" },
          total: 1,
          tail: [
            {
              g: 0,
              n: "A <dangerous> entry",
              u: "/might/spheres/example/entry/",
              s: "A <sphere>",
              sys: "might",
              b: ["danger-tag"],
            },
          ],
        }),
      }),
    );

    initTagDetailTail();
    expect(observers).toHaveLength(1);

    triggerIntersection(observers[0]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const row = document.querySelector<HTMLElement>(".tag-entry-row");
    expect(row?.dataset.system).toBe("might");
    expect(row?.querySelector(".tag-entry-name")?.textContent).toBe(
      "A <dangerous> entry",
    );
    expect(row?.querySelector(".tag-entry-name b")).toBeNull();
    expect(row?.querySelector(".tag-entry-sphere")?.textContent).toBe(
      "A <sphere>",
    );
    expect(row?.querySelector('[data-tag="danger-tag"]')?.textContent).toBe(
      "Danger <tag>",
    );

    document.dispatchEvent(new Event("astro:before-swap"));
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it("appends only one bounded chunk per intersection trigger (#18)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          groups: ["Might"],
          labels: {},
          total: 900,
          tail: makeRows(600),
        }),
      }),
    );

    initTagDetailTail();
    const status = document.querySelector<HTMLElement>(
      "[data-tag-tail-status]",
    );
    if (!status) throw new Error("Missing tag tail status element");

    // First intersection appends only 250 rows and keeps observing
    triggerIntersection(observers[0]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.querySelectorAll(".tag-entry-row")).toHaveLength(250);
    expect(status.dataset.state).toBe("partial");
    expect(observers[0].disconnect).not.toHaveBeenCalled();

    // Second intersection appends the next 250 rows (500 total)
    triggerIntersection(observers[0]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.querySelectorAll(".tag-entry-row")).toHaveLength(500);
    expect(observers[0].disconnect).not.toHaveBeenCalled();

    // Third intersection finishes remaining 100 rows and disconnects
    triggerIntersection(observers[0]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.querySelectorAll(".tag-entry-row")).toHaveLength(600);
    expect(status.dataset.state).toBe("done");
    expect(observers[0].disconnect).toHaveBeenCalledOnce();
  });

  it("handles non-2xx and malformed payloads without throwing and allows retry (#23)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ broken: true }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          groups: ["Might"],
          labels: {},
          total: 301,
          tail: makeRows(1),
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    initTagDetailTail();
    const status = document.querySelector<HTMLElement>(
      "[data-tag-tail-status]",
    );
    if (!status) throw new Error("Missing tag tail status element");

    // Non-2xx response sets error state without crashing
    triggerIntersection(observers[0]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(status.dataset.state).toBe("error");
    expect(status.textContent).toContain("retry");
    expect(document.querySelectorAll(".tag-entry-row")).toHaveLength(0);

    // Malformed payload stays in error state and remains retryable
    status.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(status.dataset.state).toBe("error");

    // Successful retry renders the tail
    status.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(status.dataset.state).toBe("done");
    expect(document.querySelectorAll(".tag-entry-row")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("hides disabled publisher rows across SSR and deferred tail chunks and hides status when done (#90)", async () => {
    localStorage.setItem(
      "pref:hidden-publishers",
      '["diamond-recreational-studios"]',
    );
    document.body.innerHTML = `
      <div class="section-group">
        <div class="tag-entry-list">
          <div class="tag-entry-row" data-system="guile" data-provenance="pub:diamond-recreational-studios">Diamond SSR</div>
          <div class="tag-entry-row" data-system="guile">Core SSR</div>
        </div>
      </div>
      <p data-tag-tail-status data-tag-id="talent">Loading…</p>
    `;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          groups: ["Spheres of Guile"],
          labels: {},
          total: 4,
          tail: [
            {
              g: 0,
              n: "Diamond Tail",
              u: "/guile/study/diamond-tail/",
              s: "Study",
              sys: "guile",
              b: [],
              pr: "pub:diamond-recreational-studios",
            },
            {
              g: 0,
              n: "Core Tail",
              u: "/guile/study/core-tail/",
              s: "Study",
              sys: "guile",
              b: [],
            },
          ],
        }),
      }),
    );

    initTagDetailTail();
    triggerIntersection(observers[0]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const visibleRows = Array.from(
      document.querySelectorAll<HTMLElement>(".tag-entry-row"),
    ).filter((r) => !r.hidden);
    expect(visibleRows).toHaveLength(2);
    const status = document.querySelector<HTMLElement>(
      "[data-tag-tail-status]",
    );
    expect(status?.dataset.state).toBe("done");
    expect(status?.hidden).toBe(true);
    expect(status?.textContent).toBe("");
  });

  it("enforces mutually exclusive Power edition visibility across tag detail rows", () => {
    document.body.innerHTML = `
      <div class="section-group" id="power-group">
        <div class="tag-entry-list">
          <div class="tag-entry-row" id="ult-row" data-system="power" data-provenance="pub:drop-dead-studios edition:ultimate">Ultimate Row</div>
          <div class="tag-entry-row" id="orig-row" data-system="power" data-provenance="pub:drop-dead-studios edition:original">Original Row</div>
        </div>
      </div>
      <div class="section-group" id="champ-group">
        <div class="tag-entry-list">
          <div class="tag-entry-row" id="champ-row" data-system="champions" data-provenance="pub:drop-dead-studios">Champions Row</div>
        </div>
      </div>
    `;

    // Default Ultimate mode
    initTagDetailTail();
    expect(document.getElementById("ult-row")?.hidden).toBe(false);
    expect(document.getElementById("orig-row")?.hidden).toBe(true);
    expect(document.getElementById("champ-row")?.hidden).toBe(false);

    // Original mode
    localStorage.setItem("pref:power-edition", "original");
    initTagDetailTail();
    expect(document.getElementById("ult-row")?.hidden).toBe(true);
    expect(document.getElementById("orig-row")?.hidden).toBe(false);
    expect(document.getElementById("champ-row")?.hidden).toBe(false);
  });
});
