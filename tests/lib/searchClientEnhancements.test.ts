// @vitest-environment happy-dom
import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import { loadPagefind } from "@spheres-wiki/core/lib/pagefindClient";
import { encodeCompactSearchManifest } from "@spheres-wiki/core/lib/searchManifest";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { initSpheresClientEntryPolicy } from "../../sites/spheres/src/spheres/clientEntryPolicy";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "../../sites/spheres/src/spheres/searchConfig";

initSpheresClientEntryPolicy();
registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);

const widgets = vi.hoisted(
  () => new Map<string, { onChange(value: string): void }>(),
);
vi.mock("@spheres-wiki/core/lib/pagefindClient", () => ({
  loadPagefind: vi.fn(),
}));
vi.mock("@spheres-wiki/core/lib/tomSelectInit", () => ({
  createTomSelect: (
    id: string,
    settings: { onChange(value: string): void },
  ) => {
    widgets.set(id, settings);
    return { destroy: vi.fn(), setValue: vi.fn() };
  },
}));

let idle: IdleRequestCallback;
const nativeSearch = vi.fn();
const flush = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  for (let i = 0; i < 24; i++) await Promise.resolve();
};

function input(value: string) {
  const element = document.querySelector<HTMLInputElement>("#sp-input");
  if (!element) throw new Error("Missing input fixture");
  element.value = value;
  element.dispatchEvent(new Event("input"));
}

function changeFilter(key: string, value: string) {
  const widget = widgets.get(`sp-${key}-select`);
  if (!widget) throw new Error(`Missing ${key} widget`);
  widget.onChange(value);
}

beforeAll(async () => {
  await import("@spheres-wiki/core/lib/safeHtml");
  await import("@spheres-wiki/core/lib/searchManifestDecoder");
  await import("@spheres-wiki/core/lib/searchClient");
});

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  widgets.clear();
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
      observe() {}
      disconnect() {}
    },
  );
  history.replaceState({}, "", "/search/");
  document.body.innerHTML = `
    <input id="sp-input" />
    <button id="sp-clear" type="button" hidden>×</button>
    <div
      id="sp-data"
      data-spheres='["Dark"]'
      data-tags='[{"value":"darkness","text":"Darkness"}]'
      data-summary-shards="1"
      data-summary-base="/search/summaries/"
      data-preferences-href="/preferences/"
      data-config='${JSON.stringify(SPHERES_SEARCH_CLIENT_CONFIG)}'
    ></div>
    <p id="sp-status"></p>
    <div id="sp-active-bar" hidden>
      <span id="sp-active-text"></span>
      <button id="sp-active-reset" type="button">Reset filters</button>
    </div>
    <div id="sp-results" class="sp-results talent-list"></div>
    <button id="sp-load-more" type="button" hidden>Load more results</button>
    <select id="sp-system-select"></select><select id="sp-type-select"></select>
    <select id="sp-sphere-select"></select><select id="sp-tag-select"></select>
    <select id="sp-sort-select">
      <option value="default">Grouped by type</option>
      <option value="asc">Name A–Z</option>
      <option value="desc">Name Z–A</option>
    </select>
    <div id="sp-tag-templates" hidden>
      <div data-tag-template="power"><a href="/tags/power/" class="tag-wrapper talent-tag" data-tag="power">Power</a></div>
      <div data-tag-template="talent"><a href="/tags/talent/" class="tag-wrapper talent-tag" data-tag="talent">Talent</a></div>
      <div data-tag-template="basic"><a href="/tags/basic/" class="tag-wrapper talent-tag" data-tag="basic">Basic</a></div>
      <div data-tag-template="dark-sphere"><a href="/tags/dark-sphere/" class="tag-wrapper talent-tag" data-tag="dark-sphere">Dark</a></div>
      <div data-tag-template="darkness"><a href="/tags/darkness/" class="tag-wrapper talent-tag" data-tag="darkness">Darkness</a></div>
    </div>`;
});

afterEach(() => {
  document.dispatchEvent(new Event("astro:before-swap"));
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("search page canonical EntryCards, sharded summaries, expansion, and sorting", () => {
  it("loads sharded summaries, expands cards in place with lazy HTML fetch, sorts results, and clears input", async () => {
    const compactPayload = encodeCompactSearchManifest([
      {
        url: "/power/dark/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        book: "Diamond Recreational Studios: Dark",
        tags: "sphere",
        provenance: "pub:diamond-recreational-studios edition:polished",
      },
      {
        url: "/power/dark/shadow-meld/",
        title: "Shadow Meld",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        book: "Ultimate Spheres of Power",
        tags: "talent, basic, darkness",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
      {
        url: "/power/dark/abyssal-veil/",
        title: "Abyssal Veil",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        book: "Ultimate Spheres of Power",
        tags: "talent, basic, darkness",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
    ]);

    const fetchMock = vi.fn(async (reqUrl: string) => {
      const target = String(reqUrl);
      if (target.includes("summaries/0.json")) {
        return {
          ok: true,
          json: async () => [
            "Manipulate shadow and darkness.",
            "Blend seamlessly into dim light.",
            "Wrap an area in chilling gloom.",
          ],
        };
      }
      if (target === "/power/dark/shadow-meld/") {
        return {
          ok: true,
          text: async () =>
            '<div class="content-main"><p class="entry-prerequisites-note"><strong>Prerequisites:</strong> Dark sphere.</p><div class="entry-description"><p>You become invisible in dim light.</p></div></div>',
        };
      }
      return { ok: true, json: async () => compactPayload };
    });
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    const previews = Array.from(
      document.querySelectorAll<HTMLElement>(".entry-card-preview"),
    ).map((el) => el.textContent);
    expect(previews).toEqual([
      "Manipulate shadow and darkness.",
      "Blend seamlessly into dim light.",
      "Wrap an area in chilling gloom.",
    ]);
    expect(document.querySelector(".talent-source")?.textContent).toBe(
      "Diamond Recreational Studios: Dark",
    );

    // Expanding a card lazy-fetches its full page body and renders the canonical footer
    const cards = Array.from(
      document.querySelectorAll<HTMLElement>(".entry-card--collapsible"),
    );
    const shadowCard = cards[1];
    expect(shadowCard.dataset.open).toBe("false");
    shadowCard.querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    await flush();

    expect(shadowCard.dataset.open).toBe("true");
    expect(shadowCard.querySelector(".entry-card-body")?.textContent).toContain(
      "You become invisible in dim light.",
    );
    expect(shadowCard.querySelector(".entry-card-footer")).not.toBeNull();

    // Clicking again collapses the card cleanly
    shadowCard.querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    expect(shadowCard.dataset.open).toBe("false");

    const sortSelect = document.querySelector<HTMLSelectElement>(
      "#sp-sort-select",
    ) as HTMLSelectElement;
    sortSelect.value = "asc";
    sortSelect.dispatchEvent(new Event("change"));
    await flush();

    const sortedNames = Array.from(
      document.querySelectorAll<HTMLElement>(".sp-result .talent-name"),
    ).map((el) => el.textContent);
    expect(sortedNames).toEqual(["Abyssal Veil", "Dark", "Shadow Meld"]);
    expect(new URLSearchParams(location.search).get("sort")).toBe("asc");

    changeFilter("tag", "darkness");
    await flush();
    expect(document.querySelector("#sp-active-text")?.textContent).toBe(
      "Filtered by Tag: Darkness.",
    );

    // Full-text query disables browse sort and shows Relevance
    nativeSearch.mockResolvedValue({ results: [] });
    const clearBtn = document.querySelector<HTMLButtonElement>(
      "#sp-clear",
    ) as HTMLButtonElement;
    expect(clearBtn.hidden).toBe(true);
    input("shadow");
    expect(clearBtn.hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(220);
    await flush();
    expect(sortSelect.disabled).toBe(true);
    expect(sortSelect.value).toBe("relevance");

    // Clicking clear restores browse mode and previous sort
    clearBtn.click();
    await flush();
    expect(clearBtn.hidden).toBe(true);
    expect(
      (document.querySelector("#sp-input") as HTMLInputElement).value,
    ).toBe("");
    expect(sortSelect.disabled).toBe(false);
    expect(sortSelect.value).toBe("asc");
  });
});
