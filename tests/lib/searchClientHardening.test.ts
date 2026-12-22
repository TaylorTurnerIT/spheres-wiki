// @vitest-environment happy-dom
import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import { loadPagefind } from "@spheres-wiki/core/lib/pagefindClient";
import { LruAsyncCache } from "@spheres-wiki/core/lib/searchDataStore";
import { encodeCompactSearchManifest } from "@spheres-wiki/core/lib/searchManifest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initSpheresClientEntryPolicy } from "../../sites/spheres/src/spheres/clientEntryPolicy";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "../../sites/spheres/src/spheres/searchConfig";

vi.mock("@spheres-wiki/core/lib/pagefindClient", () => ({
  loadPagefind: vi.fn(),
}));
vi.mock("@spheres-wiki/core/lib/tomSelectInit", () => ({
  createTomSelect: () => ({ destroy: vi.fn(), setValue: vi.fn() }),
}));

let idle: IdleRequestCallback;
let intersect: IntersectionObserverCallback;
const nativeSearch = vi.fn();
const flush = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  for (let i = 0; i < 24; i++) await Promise.resolve();
};

const origDocAddListener = document.addEventListener.bind(document);
const addedDocListeners: Array<{
  type: string;
  listener: EventListenerOrEventListenerObject;
  options?: boolean | AddEventListenerOptions;
}> = [];

async function loadFreshSearchClient(): Promise<void> {
  vi.resetModules();
  const { initSpheresClientEntryPolicy: initFreshPolicy } = await import(
    "../../sites/spheres/src/spheres/clientEntryPolicy"
  );
  const { registerSearchClientConfig: registerFreshConfig } = await import(
    "@spheres-wiki/core/contracts/searchRegistry"
  );
  initFreshPolicy();
  registerFreshConfig(SPHERES_SEARCH_CLIENT_CONFIG);
  await import("@spheres-wiki/core/lib/safeHtml");
  await import("@spheres-wiki/core/lib/searchManifestDecoder");
  await import("@spheres-wiki/core/lib/searchClient");
}

function mountSearchDom(summaryShards = 1): void {
  document.body.innerHTML = `
    <input id="sp-input" />
    <button id="sp-clear" type="button" hidden>×</button>
    <div
      id="sp-data"
      data-spheres='["Dark"]'
      data-tags='[]'
      data-summary-shards="${summaryShards}"
      data-summary-base="/search/summaries/"
      data-config='${JSON.stringify(SPHERES_SEARCH_CLIENT_CONFIG)}'
    ></div>
    <p id="sp-status"></p>
    <div id="sp-results" class="sp-results talent-list"></div>
    <button id="sp-load-more" type="button" hidden>Load more results</button>
    <select id="sp-system-select"></select><select id="sp-type-select"></select>
    <select id="sp-sphere-select"></select><select id="sp-tag-select"></select>`;
}

beforeEach(() => {
  initSpheresClientEntryPolicy();
  registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  vi.spyOn(document, "addEventListener").mockImplementation(
    (type, listener, options) => {
      addedDocListeners.push({ type, listener, options });
      origDocAddListener(type, listener, options);
    },
  );
  nativeSearch.mockReset();
  vi.mocked(loadPagefind).mockResolvedValue({
    search: nativeSearch,
    options: vi.fn(),
    init: vi.fn(),
  });
  window.requestIdleCallback = vi.fn((callback) => {
    idle = callback;
    return 7;
  });
  window.cancelIdleCallback = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersect = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  history.replaceState({ astroTest: true }, "", "/search/");
  mountSearchDom();
});

afterEach(() => {
  document.dispatchEvent(new Event("astro:before-swap"));
  for (const { type, listener, options } of addedDocListeners) {
    document.removeEventListener(type, listener, options);
  }
  addedDocListeners.length = 0;
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("searchClient hardening", () => {
  it("evicts oldest entries in LruAsyncCache and refreshes recency on get", () => {
    const cache = new LruAsyncCache<string>(2);
    const p1 = Promise.resolve("a");
    const p2 = Promise.resolve("b");
    const p3 = Promise.resolve("c");

    cache.set("k1", p1);
    cache.set("k2", p2);
    expect(cache.get("k1")).toBe(p1);
    cache.set("k3", p3);
    expect(cache.size).toBe(2);
    expect(cache.get("k2")).toBeUndefined();
    expect(cache.get("k1")).toBe(p1);
    expect(cache.get("k3")).toBe(p3);

    // deleteIfSame only deletes when promise identity matches
    cache.deleteIfSame("k1", Promise.resolve("other"));
    expect(cache.get("k1")).toBe(p1);
    cache.deleteIfSame("k1", p1);
    expect(cache.get("k1")).toBeUndefined();
  });

  it("prevents concurrent browse-all loadMore from duplicating cards or DOM IDs", async () => {
    await loadFreshSearchClient();
    const entries = Array.from({ length: 65 }, (_, i) => ({
      url: `/power/dark/talent-${i}/`,
      title: `Talent ${i}`,
      system: "Spheres of Power",
      type: "talent",
      sphere: "Dark",
      provenance: "pub:drop-dead-studios edition:ultimate",
    }));
    const compactPayload = encodeCompactSearchManifest(entries);
    let resolveShard: (value: unknown) => void = () => {};
    let shardCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn((reqUrl: string) => {
        if (String(reqUrl).includes("summaries/0.json")) {
          shardCalls += 1;
          if (shardCalls === 1) {
            return Promise.resolve({ ok: true, json: async () => [] });
          }
          return new Promise((resolve) => {
            resolveShard = resolve;
          });
        }
        return Promise.resolve({ ok: true, json: async () => compactPayload });
      }),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    expect(document.querySelectorAll(".sp-result")).toHaveLength(40);
    const loadMoreBtn = document.querySelector<HTMLButtonElement>(
      "#sp-load-more",
    ) as HTMLButtonElement;
    expect(loadMoreBtn.hidden).toBe(false);

    // Trigger concurrent click + IntersectionObserver while summary shard is pending
    loadMoreBtn.click();
    intersect(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await flush();

    resolveShard({ ok: true, json: async () => entries.map((e) => e.title) });
    await flush();

    const cards = Array.from(document.querySelectorAll(".sp-result"));
    expect(cards).toHaveLength(65);
    const bodyIds = Array.from(
      document.querySelectorAll(".entry-card-body"),
    ).map((el) => el.id);
    expect(new Set(bodyIds).size).toBe(65);
  });

  it("retries failed summary shards instead of permanently caching empty arrays", async () => {
    await loadFreshSearchClient();
    const compactPayload = encodeCompactSearchManifest([
      {
        url: "/power/dark/shadow/",
        title: "Shadow",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
    ]);

    let shardAttempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((reqUrl: string) => {
        if (String(reqUrl).includes("summaries/0.json")) {
          shardAttempt += 1;
          if (shardAttempt === 1) {
            return Promise.resolve({ ok: false, status: 503 });
          }
          return Promise.resolve({
            ok: true,
            json: async () => ["Recovered shadow summary."],
          });
        }
        return Promise.resolve({ ok: true, json: async () => compactPayload });
      }),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();
    expect(shardAttempt).toBe(1);
    expect(document.querySelector(".entry-card-preview")).toBeNull();

    // Trigger re-render via preference update -> retries failed shard
    document.dispatchEvent(new Event("spheres:preferences-applied"));
    await flush();
    expect(shardAttempt).toBe(2);
    expect(document.querySelector(".entry-card-preview")?.textContent).toBe(
      "Recovered shadow summary.",
    );
  });

  it("normalizes 1-char queries consistently between URL and displayed results (Option A) and preserves history.state", async () => {
    await loadFreshSearchClient();
    const compactPayload = encodeCompactSearchManifest([
      {
        url: "/power/dark/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => compactPayload }),
    );

    history.replaceState({ keepMe: 42 }, "", "/search/?q=a");
    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    expect(nativeSearch).not.toHaveBeenCalled();
    expect(location.search).toBe("");
    expect(history.state).toEqual({ keepMe: 42 });
    const input = document.querySelector<HTMLInputElement>(
      "#sp-input",
    ) as HTMLInputElement;
    expect(input.value).toBe("");

    input.value = "b";
    input.dispatchEvent(new Event("input"));
    await flush();
    expect(location.search).toBe("");
    expect(nativeSearch).not.toHaveBeenCalled();

    nativeSearch.mockResolvedValue({ results: [] });
    input.value = "bl";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(220);
    await flush();
    expect(location.search).toBe("?q=bl");
    expect(history.state).toEqual({ keepMe: 42 });
    expect(nativeSearch).toHaveBeenCalledTimes(1);
  });

  it("sanitizes expanded card bodies, preserves semantic aside, and blocks cross-origin fetches", async () => {
    await loadFreshSearchClient();
    const compactPayload = encodeCompactSearchManifest([
      {
        url: "/power/dark/shadow-meld/",
        title: "Shadow Meld",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
      {
        url: "https://evil.example/entry/",
        title: "Evil Entry",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
    ]);

    const fetchMock = vi.fn((reqUrl: string) => {
      if (String(reqUrl) === "/power/dark/shadow-meld/") {
        return Promise.resolve({
          ok: true,
          url: `${window.location.origin}/power/dark/shadow-meld/`,
          text: async () =>
            '<div class="content-main"><div class="entry-description"><aside class="wiki-note"><p>Safe note</p></aside><script>alert(1)</script><iframe src="https://evil.example"></iframe><img src="x" onerror="alert(2)" /><a href="javascript:alert(3)" onclick="alert(4)">Bad link</a></div></div>',
        });
      }
      return Promise.resolve({ ok: true, json: async () => compactPayload });
    });
    vi.stubGlobal("fetch", fetchMock);

    mountSearchDom(0);
    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    const cards = Array.from(
      document.querySelectorAll<HTMLElement>(".entry-card--collapsible"),
    );
    cards[0].querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    await flush();

    const body = cards[0].querySelector(".entry-card-body") as HTMLElement;
    expect(body.querySelector("aside.wiki-note")?.textContent).toBe(
      "Safe note",
    );
    expect(body.querySelector("script")).toBeNull();
    expect(body.querySelector("iframe")).toBeNull();
    expect(body.querySelector("img")).toBeNull();
    expect(body.innerHTML).not.toContain("javascript:");
    expect(body.innerHTML).not.toContain("onclick");
    expect(body.innerHTML).not.toContain("onerror");

    // Cross-origin card URL is never passed to fetch()
    const evilToggle =
      cards[1].querySelector<HTMLButtonElement>(".entry-card-toggle");
    evilToggle?.click();
    await flush();
    expect(
      fetchMock.mock.calls.some(([u]) => String(u).includes("evil.example")),
    ).toBe(false);
  });

  it("handles rapid double-click on copy button without permanently locking label as Copied", async () => {
    await loadFreshSearchClient();
    const compactPayload = encodeCompactSearchManifest([
      {
        url: "/power/dark/shadow-meld/",
        title: "Shadow Meld",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn((reqUrl: string) => {
        if (String(reqUrl) === "/power/dark/shadow-meld/") {
          return Promise.resolve({
            ok: true,
            url: `${window.location.origin}/power/dark/shadow-meld/`,
            text: async () =>
              '<div class="content-main"><div class="entry-description"><p>Rules text.</p></div></div>',
          });
        }
        return Promise.resolve({ ok: true, json: async () => compactPayload });
      }),
    );

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    mountSearchDom(0);
    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    document.querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    await flush();

    const copyBtn = document.querySelector<HTMLButtonElement>(
      "[data-sp-copy-text]",
    ) as HTMLButtonElement;
    const label = copyBtn.querySelector<HTMLElement>(
      ".entry-copy-label",
    ) as HTMLElement;
    expect(label.textContent).toBe("Copy text");

    copyBtn.click();
    await flush();
    expect(label.textContent).toBe("Copied");

    // Double click while still in "Copied" state
    vi.advanceTimersByTime(500);
    copyBtn.click();
    await flush();
    expect(label.textContent).toBe("Copied");

    vi.advanceTimersByTime(1700);
    expect(label.textContent).toBe("Copy text");
    expect(copyBtn.dataset.copied).toBeUndefined();
  });
});
