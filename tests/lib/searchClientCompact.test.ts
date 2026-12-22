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
  for (let i = 0; i < 12; i++) await Promise.resolve();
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
    <div id="sp-data" data-spheres='["Dark"]' data-tags='[]' data-config='${JSON.stringify(SPHERES_SEARCH_CLIENT_CONFIG)}'></div>
    <div id="sp-status"></div><div id="sp-results"></div><div id="sp-load-more" hidden></div>
    <select id="sp-system-select"></select><select id="sp-type-select"></select>
    <select id="sp-sphere-select"></select><select id="sp-tag-select"></select>`;
});

afterEach(() => {
  document.dispatchEvent(new Event("astro:before-swap"));
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("compact v2 /search/data.json client integration (#322)", () => {
  it("decodes compact payloads with exact preference filtering, facet filtering, and manifest-only queries", async () => {
    const compactPayload = encodeCompactSearchManifest([
      {
        url: "/power/dark/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        tags: "sphere",
        provenance: "pub:diamond-recreational-studios edition:polished",
      },
      {
        url: "/power/dark/clinging-darkness/",
        title: "Clinging Darkness",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        tags: "talent, basic, darkness",
        provenance: "pub:diamond-recreational-studios edition:polished",
      },
      {
        url: "/power/dark-sop/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        tags: "sphere",
        provenance: "pub:drop-dead-studios edition:original",
      },
      {
        url: "/power/casting-traditions/drawbacks/wild-magic/",
        title: "Wild Magic",
        system: "Spheres of Power",
        type: "drawback",
        tags: "drawback",
        subtitle: "General Drawback",
        provenance: "pub:drop-dead-studios",
      },
    ]);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ v: 2, invalid: true }),
      })
      .mockResolvedValue({
        ok: true,
        json: async () => compactPayload,
      });
    vi.stubGlobal("fetch", fetchMock);

    // Malformed v2 object shows error state and allows retry
    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();
    expect(document.querySelector("#sp-status")?.textContent).toContain(
      "could not be loaded",
    );

    const retryBtn =
      document.querySelector<HTMLButtonElement>("[data-sp-retry]");
    retryBtn?.click();
    await flush();

    // Default edition hides edition:original -> 3 visible results
    expect(document.querySelector("#sp-status")?.textContent).toBe("3 results");
    const resultsEl = document.querySelector("#sp-results") as HTMLElement;
    expect(resultsEl.textContent).toContain("Clinging Darkness");
    expect(resultsEl.textContent).toContain("Wild Magic");

    // Tag filter works against decoded tagCombos
    changeFilter("tag", "darkness");
    await flush();
    expect(document.querySelector("#sp-status")?.textContent).toBe(
      "1 of 3 results",
    );
    expect(resultsEl.textContent).toContain("Clinging Darkness");
    expect(resultsEl.textContent).not.toContain("Wild Magic");

    // Manifest-only query matches subtitle from sparse sub column
    changeFilter("tag", "");
    changeFilter("type", "drawback");
    input("general");
    await vi.advanceTimersByTimeAsync(220);
    await flush();
    expect(resultsEl.textContent).toContain("Wild Magic");
    expect(nativeSearch).not.toHaveBeenCalled();
  });

  it("defers TomSelect hydration on /search/ when placeholders exist until interaction or URL facet", async () => {
    document.body.innerHTML += `
      <div class="ts-wrapper single ts-placeholder-wrapper" id="sp-system-select-placeholder">
        <div class="ts-control"><input readonly /></div>
      </div>`;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => encodeCompactSearchManifest([]),
      }),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(widgets.size).toBe(0);
    expect(
      document.getElementById("sp-system-select-placeholder"),
    ).not.toBeNull();

    // Clicking the placeholder hydrates TomSelect and swaps out the placeholder.
    document.getElementById("sp-system-select-placeholder")?.click();
    await flush();
    expect(widgets.size).toBe(4);
    expect(document.getElementById("sp-system-select-placeholder")).toBeNull();

    // Deep-linked facet query param hydrates immediately on page-load.
    widgets.clear();
    document.dispatchEvent(new Event("astro:before-swap"));
    history.replaceState({}, "", "/search/?system=power");
    document.body.innerHTML += `
      <div class="ts-wrapper single ts-placeholder-wrapper" id="sp-system-select-placeholder">
        <div class="ts-control"><input readonly /></div>
      </div>`;
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(widgets.size).toBe(4);
    expect(document.getElementById("sp-system-select-placeholder")).toBeNull();
  });
});
