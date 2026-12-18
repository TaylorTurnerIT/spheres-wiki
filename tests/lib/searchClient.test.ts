// @vitest-environment happy-dom

import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import {
  loadPagefind,
  type SearchResult,
} from "@spheres-wiki/core/lib/pagefindClient";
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
let intersect: IntersectionObserverCallback;
const nativeSearch = vi.fn();
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function result(
  title: string,
  meta: Record<string, string> = {},
): SearchResult {
  return {
    url: `/${title}/`,
    meta: { title, ...meta },
    excerpt: "",
  };
}

function handles(count: number, meta: Record<string, string> = {}) {
  return Array.from({ length: count }, (_, i) => ({
    data: vi.fn().mockResolvedValue(result(`match-${i}`, meta)),
  }));
}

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

function nextPage() {
  intersect(
    [{ isIntersecting: true } as IntersectionObserverEntry],
    {} as IntersectionObserver,
  );
}

beforeAll(async () => {
  await import("@spheres-wiki/core/lib/searchClient");
});

beforeEach(() => {
  vi.useFakeTimers();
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
      constructor(callback: IntersectionObserverCallback) {
        intersect = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => [] }),
  );
  history.replaceState({}, "", "/search/");
  document.body.innerHTML = `
    <input id="sp-input" />
    <div id="sp-data" data-spheres='["Spellhacking"]' data-tags='[]' data-config='${JSON.stringify(SPHERES_SEARCH_CLIENT_CONFIG)}'></div>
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

describe("search lifecycle V88", () => {
  it("ignores a cancelled idle callback even when delivered after query results", async () => {
    nativeSearch.mockResolvedValue({
      results: [{ data: async () => result("Spell result") }],
    });
    document.dispatchEvent(new Event("astro:page-load"));
    input("spell");
    await vi.advanceTimersByTimeAsync(220);
    expect(document.querySelector("#sp-results")?.textContent).toContain(
      "Spell result",
    );
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();
    expect(window.cancelIdleCallback).toHaveBeenCalledWith(7);
    expect(fetch).not.toHaveBeenCalled();
    expect(document.querySelector("#sp-results")?.textContent).toContain(
      "Spell result",
    );
    expect(location.search).toBe("?q=spell");
  });

  it("invalidates in-flight data at input time, before the next debounce", async () => {
    let finishOld: (value: SearchResult) => void = () => {};
    const old = new Promise<SearchResult>((resolve) => {
      finishOld = resolve;
    });
    nativeSearch.mockResolvedValueOnce({ results: [{ data: () => old }] });
    nativeSearch.mockResolvedValueOnce({
      results: [{ data: async () => result("New result") }],
    });
    history.replaceState({}, "", "?q=old");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    input("new");
    finishOld(result("Old result"));
    await flush();
    expect(document.querySelector("#sp-results")?.textContent).not.toContain(
      "Old result",
    );
    await vi.advanceTimersByTimeAsync(220);
    expect(document.querySelector("#sp-results")?.textContent).toContain(
      "New result",
    );
  });

  it("does not render a response or an idle callback after a View Transition swap", async () => {
    let finish: (value: { results: ReturnType<typeof handles> }) => void =
      () => {};
    nativeSearch.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    document.dispatchEvent(new Event("astro:page-load"));
    input("spell");
    await vi.advanceTimersByTimeAsync(220);
    document.dispatchEvent(new Event("astro:before-swap"));
    document.body.innerHTML = "<main>New page</main>";
    finish({ results: handles(1) });
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();
    expect(document.body.textContent).toBe("New page");
  });
});

describe("complete bounded search V90", () => {
  it("queries native filters before paging and can reach matches beyond 500", async () => {
    const power = handles(640, { system: "Spheres of Power" });
    const guile = handles(118, { system: "Spheres of Guile" });
    nativeSearch.mockImplementation(async (_query, { filters }) => ({
      results:
        filters.system === "Spheres of Guile" ? guile : [...power, ...guile],
    }));
    history.replaceState({}, "", "?q=spell");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(document.querySelector("#sp-status")?.textContent).toBe(
      "758 results",
    );
    expect(
      power.filter((handle) => handle.data.mock.calls.length),
    ).toHaveLength(40);
    const defaultPrefFilters = {
      edition: { none: ["original"] },
      superseded: { none: ["polished"] },
    };
    changeFilter("system", "guile");
    await flush();
    expect(nativeSearch).toHaveBeenLastCalledWith("spell", {
      filters: { ...defaultPrefFilters, system: "Spheres of Guile" },
    });
    expect(document.querySelector("#sp-status")?.textContent).toBe(
      "118 results",
    );
    expect(
      guile.filter((handle) => handle.data.mock.calls.length),
    ).toHaveLength(40);
    nextPage();
    nextPage();
    await flush();
    expect(
      guile.filter((handle) => handle.data.mock.calls.length),
    ).toHaveLength(80);
    nextPage();
    await flush();
    expect(document.querySelectorAll(".sp-result")).toHaveLength(118);
    expect(document.querySelector<HTMLElement>("#sp-load-more")?.hidden).toBe(
      true,
    );
    changeFilter("system", "");
    await flush();
    expect(nativeSearch).toHaveBeenLastCalledWith("spell", {
      filters: defaultPrefFilters,
    });
    for (let page = 0; page < 13; page++) {
      nextPage();
      await flush();
    }
    expect(document.querySelectorAll(".sp-result")).toHaveLength(560);
    expect(power[559].data).toHaveBeenCalledOnce();
    expect(power[560].data).not.toHaveBeenCalled();
  });

  it("restores all URL facets and keeps their exact native filter values", async () => {
    nativeSearch.mockResolvedValue({ results: handles(1) });
    history.replaceState(
      {},
      "",
      "?q=spell&system=guile&type=talent&sphere=Spellhacking&tag=utility",
    );
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    const defaultPrefFilters = {
      edition: { none: ["original"] },
      superseded: { none: ["polished"] },
    };
    expect(nativeSearch).toHaveBeenLastCalledWith("spell", {
      filters: {
        ...defaultPrefFilters,
        system: "Spheres of Guile",
        type: "talent",
        sphere: "Spellhacking",
        tags: "utility",
      },
    });
    changeFilter("tag", "magic");
    await flush();
    expect(nativeSearch).toHaveBeenLastCalledWith("spell", {
      filters: {
        ...defaultPrefFilters,
        system: "Spheres of Guile",
        type: "talent",
        sphere: "Spellhacking",
        tags: "magic",
      },
    });
    expect(new URLSearchParams(location.search).get("tag")).toBe("magic");
  });

  it("handles non-2xx and malformed browse manifest payloads and allows retry (#23)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ invalid: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            url: "/power/alteration/",
            title: "Alteration",
            system: "Spheres of Power",
            type: "sphere",
            sphere: "",
            tags: "",
            provenance: "pub:drop-dead-studios edition:ultimate",
          },
          {
            url: "/power/alteration-sop/",
            title: "Legacy Alteration",
            system: "Spheres of Power",
            type: "sphere",
            sphere: "",
            tags: "",
            provenance: "pub:drop-dead-studios edition:original",
          },
          {
            url: "/champions/classes/sage/",
            title: "Sage",
            system: "Champions of the Spheres",
            type: "class",
            sphere: "",
            tags: "",
            provenance: "pub:drop-dead-studios",
          },
        ],
      });
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();
    expect(document.querySelector("#sp-status")?.textContent).toContain(
      "could not be loaded",
    );

    changeFilter("system", "power");
    await flush();
    expect(document.querySelector("#sp-status")?.textContent).toContain(
      "could not be loaded",
    );

    changeFilter("system", "");
    await flush();
    expect(document.querySelector("#sp-results")?.textContent).toContain(
      "Alteration",
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("filters disabled publishers and april-fools entries across Pagefind queries and counts (#90)", async () => {
    localStorage.setItem(
      "pref:hidden-publishers",
      '["studio-m","diamond-recreational-studios"]',
    );
    localStorage.setItem("pref:show-april-fools", "false");

    nativeSearch.mockResolvedValue({
      results: [
        {
          data: async () =>
            result("Official Strike", {
              system: "Spheres of Power",
              provenance: "pub:drop-dead-studios",
            }),
        },
        {
          data: async () =>
            result("Baron Talent", {
              system: "Spheres of Power",
              provenance: "pub:studio-m",
            }),
        },
        {
          data: async () =>
            result("Diamond Guile Talent", {
              system: "Spheres of Guile",
              provenance: "pub:diamond-recreational-studios",
            }),
        },
        {
          data: async () =>
            result("Catgirl Pounce", {
              system: "Spheres of Might",
              provenance: "pub:drop-dead-studios april-fools",
            }),
        },
        {
          data: async () =>
            result("Lost Spheres Might Talent", {
              system: "Spheres of Might",
              provenance: "pub:lost-spheres-publishing",
            }),
        },
      ],
    });

    history.replaceState({}, "", "?q=talent");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const text = document.querySelector("#sp-results")?.textContent ?? "";
    expect(text).toContain("Official Strike");
    expect(text).toContain("Lost Spheres Might Talent");
    expect(text).not.toContain("Baron Talent");
    expect(text).not.toContain("Diamond Guile Talent");
    expect(text).not.toContain("Catgirl Pounce");
    expect(document.querySelector("#sp-status")?.textContent).toBe("2 results");
  });

  it("enforces mutually exclusive Power editions across Pagefind queries and counts", async () => {
    const editionResults = {
      results: [
        {
          data: async () =>
            result("Ultimate Blast", {
              system: "Spheres of Power",
              provenance: "pub:drop-dead-studios edition:ultimate",
            }),
        },
        {
          data: async () =>
            result("Original Blast", {
              system: "Spheres of Power",
              provenance: "pub:drop-dead-studios edition:original",
            }),
        },
        {
          data: async () =>
            result("Champions Strike", {
              system: "Champions of the Spheres",
              provenance: "pub:drop-dead-studios",
            }),
        },
      ],
    };
    nativeSearch.mockResolvedValue(editionResults);

    // Default Ultimate mode hides edition:original and reports exact count
    history.replaceState({}, "", "?q=blast");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    let text = document.querySelector("#sp-results")?.textContent ?? "";
    expect(text).toContain("Ultimate Blast");
    expect(text).toContain("Champions Strike");
    expect(text).not.toContain("Original Blast");
    expect(document.querySelector("#sp-status")?.textContent).toBe("2 results");

    // Original mode hides edition:ultimate, reveals edition:original, keeps Champions visible
    localStorage.setItem("pref:power-edition", "original");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    text = document.querySelector("#sp-results")?.textContent ?? "";
    expect(text).toContain("Original Blast");
    expect(text).toContain("Champions Strike");
    expect(text).not.toContain("Ultimate Blast");
    expect(document.querySelector("#sp-status")?.textContent).toBe("2 results");
  });

  it("enforces mutually exclusive Power editions across browse-all results and counts", async () => {
    const renderedTitles = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>("#sp-results .talent-name"),
      ).map((el) => el.textContent);

    // Default Ultimate mode hides edition:original and excludes it from total count
    history.replaceState({}, "", "/search/");
    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    expect(renderedTitles()).toEqual(["Alteration", "Sage"]);
    expect(document.querySelector("#sp-status")?.textContent).toBe("2 results");

    // Original mode hides edition:ultimate, shows edition:original, keeps Champions visible
    localStorage.setItem("pref:power-edition", "original");
    document.dispatchEvent(new Event("astro:page-load"));
    idle({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    expect(renderedTitles()).toEqual(["Legacy Alteration", "Sage"]);
    expect(document.querySelector("#sp-status")?.textContent).toBe("2 results");
  });

  it("HTML-escapes untrusted metadata, supports active/empty reset buttons, and loads more on button click", async () => {
    document.body.innerHTML = `
      <input id="sp-input" />
      <div id="sp-data" data-spheres='["Spellhacking"]' data-tags='[]'></div>
      <div id="sp-status"></div>
      <div id="sp-active-bar" hidden><button id="sp-active-reset" type="button">Reset filters</button></div>
      <div id="sp-results"></div>
      <button id="sp-load-more" type="button" hidden>Load more results</button>
      <select id="sp-system-select"></select><select id="sp-type-select"></select>
      <select id="sp-sphere-select"></select><select id="sp-tag-select"></select>`;

    const page1 = handles(40, { system: "Spheres of Power" });
    const page2 = handles(5, { system: "Spheres of Power" });
    nativeSearch.mockResolvedValue({
      results: [
        {
          data: async () =>
            result("A <script>alert(1)</script> Talent", {
              system: "Spheres of Power",
              type: "talent",
              sphere: "Blood <Magic>",
              book: "Tome of <Shadows>",
              summary: "Deal 1d6 <evil> damage.",
              tags: "evil<tag>",
            }),
        },
        ...page1.slice(1),
        ...page2,
      ],
    });

    history.replaceState({}, "", "?q=alert");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const resultsEl = document.querySelector("#sp-results") as HTMLElement;
    expect(resultsEl.querySelector("script")).toBeNull();
    expect(resultsEl.querySelector(".talent-name")?.textContent).toBe(
      "A <script>alert(1)</script> Talent",
    );
    expect(resultsEl.querySelector(".talent-source")?.textContent).toBe(
      "Tome of <Shadows>",
    );
    expect(resultsEl.querySelector(".entry-card-preview")?.textContent).toBe(
      "Deal 1d6 <evil> damage.",
    );
    expect(resultsEl.querySelector('[data-tag="evil<tag>"]')?.textContent).toBe(
      "evil<tag>",
    );

    const activeBar = document.querySelector<HTMLElement>("#sp-active-bar");
    expect(activeBar?.hidden).toBe(false);

    const loadMoreBtn = document.querySelector<HTMLButtonElement>(
      "#sp-load-more",
    ) as HTMLButtonElement;
    expect(loadMoreBtn.hidden).toBe(false);
    loadMoreBtn.click();
    await flush();
    expect(document.querySelectorAll(".sp-result")).toHaveLength(45);
    expect(loadMoreBtn.hidden).toBe(true);

    // Empty state renders a working Reset filters button
    nativeSearch.mockResolvedValueOnce({ results: [] });
    input("zzznomatch");
    await vi.advanceTimersByTimeAsync(220);
    await flush();
    const emptyReset =
      resultsEl.querySelector<HTMLButtonElement>("[data-sp-reset]");
    expect(emptyReset).not.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            url: "/power/alteration/",
            title: "Alteration",
            system: "Spheres of Power",
            type: "sphere",
            sphere: "",
            tags: "",
            provenance: "",
          },
        ],
      }),
    );
    emptyReset?.click();
    await flush();
    expect(
      (document.querySelector("#sp-input") as HTMLInputElement).value,
    ).toBe("");
    expect(activeBar?.hidden).toBe(true);
    expect(resultsEl.textContent).toContain("Alteration");
  });

  it("clears stale results, renders a Retry button on error, and queries browseManifest for drawback/boon/tradition types", async () => {
    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 500 })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              url: "/power/casting-traditions/drawbacks/wild-magic/",
              title: "Wild Magic",
              system: "Spheres of Power",
              type: "drawback",
              sphere: "",
              tags: "drawback",
              subtitle: "General Drawback",
              provenance: "pub:drop-dead-studios",
            },
            {
              url: "/power/casting-traditions/boons/overcharge/",
              title: "Overcharge",
              system: "Spheres of Power",
              type: "boon",
              sphere: "",
              tags: "boon",
              subtitle: "Magic Boon",
              provenance: "pub:drop-dead-studios",
            },
            {
              url: "/power/casting-traditions/traditions/druidic/",
              title: "Druidic",
              system: "Spheres of Power",
              type: "tradition",
              sphere: "",
              tags: "tradition",
              subtitle: "Sample Tradition",
              provenance: "pub:drop-dead-studios",
            },
          ],
        }),
    );

    await import("@spheres-wiki/core/lib/searchClient");

    const resultsEl = document.querySelector("#sp-results") as HTMLElement;
    resultsEl.innerHTML = `<a class="sp-result">Stale SSR Card</a>`;

    history.replaceState({}, "", "/search/?q=wild&type=drawback");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    expect(resultsEl.textContent).not.toContain("Stale SSR Card");
    const retryBtn =
      resultsEl.querySelector<HTMLButtonElement>("[data-sp-retry]");
    expect(retryBtn).not.toBeNull();

    retryBtn?.click();
    await flush();

    expect(nativeSearch).not.toHaveBeenCalled();
    expect(resultsEl.textContent).toContain("Wild Magic");
    expect(resultsEl.textContent).not.toContain("Overcharge");

    changeFilter("type", "boon");
    input("over");
    await vi.advanceTimersByTimeAsync(220);
    await flush();
    expect(resultsEl.textContent).toContain("Overcharge");

    changeFilter("type", "tradition");
    input("druid");
    await vi.advanceTimersByTimeAsync(220);
    await flush();
    expect(resultsEl.textContent).toContain("Druidic");
    expect(nativeSearch).not.toHaveBeenCalled();
  });

  it("ignores Object.prototype keys like __proto__, constructor, and toString in tag templates and maps (#275)", async () => {
    nativeSearch.mockResolvedValue({
      results: [
        {
          data: vi.fn().mockResolvedValue(
            result("Prototype Edge Entry", {
              system: "constructor",
              type: "toString",
              tags: "__proto__,constructor,toString,basic",
            }),
          ),
        },
      ],
    });

    document.body.insertAdjacentHTML(
      "beforeend",
      '<span data-tag-template="basic"><span class="tag-wrapper talent-tag" data-tag="basic">Basic</span></span>',
    );
    document.dispatchEvent(new Event("astro:page-load"));
    input("proto");
    await vi.advanceTimersByTimeAsync(220);
    await flush();

    const resultsEl = document.querySelector("#sp-results") as HTMLElement;
    expect(resultsEl.textContent).toContain("Prototype Edge Entry");
    expect(resultsEl.innerHTML).not.toContain("function Object");
    expect(resultsEl.innerHTML).not.toContain("function toString");
    expect(resultsEl.innerHTML).not.toContain("[object Object]");
    expect(
      resultsEl.querySelector('[data-tag="constructor"]')?.textContent,
    ).toBe("constructor");
    expect(resultsEl.querySelector('[data-tag="__proto__"]')?.textContent).toBe(
      "__proto__",
    );
    expect(resultsEl.querySelector('[data-tag="basic"]')?.textContent).toBe(
      "Basic",
    );
  });
});
