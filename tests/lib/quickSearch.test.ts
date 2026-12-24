// @vitest-environment happy-dom

import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import {
  attachGlobalSearchShortcut,
  attachHomeTypeToSearch,
  attachQuickSearch,
} from "@spheres-wiki/core/lib/quickSearch";
import {
  RECENT_PAGES_STORAGE_KEY,
  readRecentPages,
  recordVisitInStorage,
} from "@spheres-wiki/core/lib/recentPages";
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

beforeAll(() => {
  initSpheresClientEntryPolicy();
  registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);
});

function mountHomeSearchDom(): {
  heroInput: HTMLInputElement;
  headerInput: HTMLInputElement;
  headerAnchor: HTMLElement;
} {
  document.body.innerHTML = `
    <header>
      <div class="header-search-anchor header-search--fade">
        <input id="page-search" type="search" />
      </div>
    </header>
    <main>
      <input id="hero-search-input" type="search" />
    </main>
  `;

  return {
    heroInput: document.getElementById("hero-search-input") as HTMLInputElement,
    headerInput: document.getElementById("page-search") as HTMLInputElement,
    headerAnchor: document.querySelector(
      ".header-search-anchor",
    ) as HTMLElement,
  };
}

describe("quickSearch home type-to-search and global / shortcut", () => {
  let controller: AbortController;

  beforeEach(() => {
    controller = new AbortController();
  });

  afterEach(() => {
    controller.abort();
    document.body.innerHTML = "";
    localStorage.clear();
    delete (
      window as typeof window & {
        __spheresQuickManifestPromise?: Promise<unknown> | null;
      }
    ).__spheresQuickManifestPromise;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not focus the hero input on attachment and focuses + inserts typed printable letters", () => {
    const { heroInput } = mountHomeSearchDom();
    attachHomeTypeToSearch(controller.signal);

    expect(document.activeElement).not.toBe(heroInput);
    expect(heroInput.hasAttribute("autofocus")).toBe(false);

    const inputSpy = vi.fn();
    heroInput.addEventListener("input", inputSpy);

    const event = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);
    expect(heroInput.value).toBe("a");
    expect(inputSpy).toHaveBeenCalledTimes(1);
  });

  it("routes home typing to #page-search when header search is scrolled in", () => {
    const { heroInput, headerInput, headerAnchor } = mountHomeSearchDom();
    headerAnchor.classList.add("is-scrolled-in");
    attachHomeTypeToSearch(controller.signal);

    const headerInputSpy = vi.fn();
    headerInput.addEventListener("input", headerInputSpy);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "m",
        bubbles: true,
        cancelable: true,
      }),
    );

    expect(document.activeElement).toBe(headerInput);
    expect(headerInput.value).toBe("m");
    expect(heroInput.value).toBe("");
    expect(headerInputSpy).toHaveBeenCalledTimes(1);
  });

  it("ignores non-printable, modifier, composing, defaultPrevented, editable, and modal keydowns", () => {
    const { heroInput } = mountHomeSearchDom();
    attachHomeTypeToSearch(controller.signal);

    const ignoredEvents = [
      new KeyboardEvent("keydown", { key: "Tab", cancelable: true }),
      new KeyboardEvent("keydown", { key: "Enter", cancelable: true }),
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
      new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }),
      new KeyboardEvent("keydown", { key: "Backspace", cancelable: true }),
      new KeyboardEvent("keydown", { key: " ", cancelable: true }),
      new KeyboardEvent("keydown", { key: "/", cancelable: true }),
      new KeyboardEvent("keydown", {
        key: "a",
        ctrlKey: true,
        cancelable: true,
      }),
      new KeyboardEvent("keydown", {
        key: "a",
        metaKey: true,
        cancelable: true,
      }),
      new KeyboardEvent("keydown", {
        key: "a",
        altKey: true,
        cancelable: true,
      }),
      new KeyboardEvent("keydown", {
        key: "a",
        isComposing: true,
        cancelable: true,
      }),
    ];

    for (const ev of ignoredEvents) {
      window.dispatchEvent(ev);
      expect(document.activeElement).not.toBe(heroInput);
      expect(heroInput.value).toBe("");
    }

    const prevented = new KeyboardEvent("keydown", {
      key: "a",
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(document.activeElement).not.toBe(heroInput);
    expect(heroInput.value).toBe("");

    // Editable targets: input, textarea, select, contenteditable
    const extraInput = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const contentEditable = document.createElement("div");
    contentEditable.setAttribute("contenteditable", "true");
    document.body.append(extraInput, textarea, select, contentEditable);

    for (const el of [extraInput, textarea, select, contentEditable]) {
      el.focus();
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "x",
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(heroInput.value).toBe("");
    }

    // Blur back to body and mount an open modal
    extraInput.blur();
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "z",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).not.toBe(heroInput);
    expect(heroInput.value).toBe("");
  });

  it("ignores subsequent printable keydowns once #hero-search-input is focused", () => {
    const { heroInput } = mountHomeSearchDom();
    attachHomeTypeToSearch(controller.signal);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "f",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(heroInput);
    expect(heroInput.value).toBe("f");

    const secondEvent = new KeyboardEvent("keydown", {
      key: "i",
      bubbles: true,
      cancelable: true,
    });
    heroInput.dispatchEvent(secondEvent);

    expect(secondEvent.defaultPrevented).toBe(false);
    expect(heroInput.value).toBe("f");
  });

  it("handles attachGlobalSearchShortcut on / and ignores defaultPrevented or focused editable controls", () => {
    const { heroInput } = mountHomeSearchDom();
    attachGlobalSearchShortcut(controller.signal);

    const select = document.createElement("select");
    const otherInput = document.createElement("input");
    document.body.append(select, otherInput);

    // Ignored when select is focused
    select.focus();
    select.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "/",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(select);

    // Ignored when input is focused
    otherInput.focus();
    otherInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "/",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(otherInput);

    // Ignored when defaultPrevented
    otherInput.blur();
    const prevented = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(document.activeElement).not.toBe(heroInput);

    // Focuses active search input on /
    const slashEvent = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(slashEvent);
    expect(slashEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);
  });

  it("ignores / when an aria-modal dialog or drawer is open", () => {
    const { heroInput } = mountHomeSearchDom();
    attachGlobalSearchShortcut(controller.signal);

    const modal = document.createElement("aside");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);

    const slashEvent = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(slashEvent);

    expect(slashEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(heroInput);
  });

  it("does not swallow keys into hidden #page-search when scrolled in at <= 768px", () => {
    const { heroInput, headerInput, headerAnchor } = mountHomeSearchDom();
    headerAnchor.classList.add("is-scrolled-in");
    headerAnchor.style.display = "none";
    Object.defineProperty(headerInput, "offsetParent", {
      configurable: true,
      value: null,
    });

    attachHomeTypeToSearch(controller.signal);
    attachGlobalSearchShortcut(controller.signal);

    // Falls back to visible hero input instead of hidden header search
    const typeEvent = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(typeEvent);
    expect(typeEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);
    expect(heroInput.value).toBe("a");
    expect(headerInput.value).toBe("");

    // When no visible search input exists at all, returns without preventing default
    heroInput.blur();
    heroInput.style.display = "none";
    Object.defineProperty(heroInput, "offsetParent", {
      configurable: true,
      value: null,
    });

    const hiddenTypeEvent = new KeyboardEvent("keydown", {
      key: "b",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(hiddenTypeEvent);
    expect(hiddenTypeEvent.defaultPrevented).toBe(false);
    expect(headerInput.value).toBe("");

    const hiddenSlashEvent = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(hiddenSlashEvent);
    expect(hiddenSlashEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(headerInput);
  });

  it.each([
    {
      label: "/search/ (#sp-input)",
      markup: '<input id="sp-input" type="search" />',
      expectedId: "sp-input",
    },
    {
      label: "/feats/ (#browse-search)",
      markup:
        '<input id="browse-search" class="browse-search-input" type="search" />',
      expectedId: "browse-search",
    },
    {
      label: "generic browse (.browse-search-input)",
      markup: '<input class="browse-search-input" type="search" />',
      expectedId: "generic-browse",
      withId: true,
    },
  ])(
    "focuses the visible dedicated page search input on $label instead of #page-search",
    ({ markup, expectedId, withId }) => {
      const rendered = withId
        ? '<input id="generic-browse" class="browse-search-input" type="search" />'
        : markup;
      document.body.innerHTML = `
        <header>
          <div class="header-search-anchor">
            <input id="page-search" type="search" />
          </div>
        </header>
        <main>${rendered}</main>
      `;
      attachGlobalSearchShortcut(controller.signal);

      const expected = document.getElementById(expectedId) as HTMLInputElement;
      const slashEvent = new KeyboardEvent("keydown", {
        key: "/",
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(slashEvent);

      expect(slashEvent.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(expected);
    },
  );

  it("filters quick-search results by active content preferences", async () => {
    const manifest = [
      {
        url: "/power/alteration/core-talent/",
        title: "Alpha Core Talent",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
        tags: "talent, basic",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
      {
        url: "/power/alteration/studio-m-talent/",
        title: "Alpha Studio M Talent",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
        tags: "talent, basic",
        provenance: "pub:studio-m",
      },
      {
        url: "/might/athletics/april-fools-talent/",
        title: "Alpha April Fools Talent",
        system: "Spheres of Might",
        type: "talent",
        sphere: "Athletics",
        tags: "talent, basic",
        provenance: "pub:drop-dead-studios april-fools",
      },
      {
        url: "/power/alteration/original-edition-talent/",
        title: "Alpha Original Talent",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
        tags: "talent, basic",
        provenance: "pub:drop-dead-studios edition:original",
      },
      {
        url: "/champions/classes/sage/",
        title: "Alpha Champions Sage",
        system: "Champions of the Spheres",
        type: "class",
        tags: "class",
        provenance: "pub:drop-dead-studios",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => manifest,
      }),
    );

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachQuickSearch({ input, resultsDiv, signal: controller.signal });

    const runQuery = async (q: string) => {
      resultsDiv.innerHTML = "";
      input.value = q;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return vi.waitFor(() => {
        const titles = [
          ...resultsDiv.querySelectorAll<HTMLAnchorElement>(
            ".search-panel-item",
          ),
        ].map((el) => el.textContent ?? "");
        expect(titles.length).toBeGreaterThan(0);
        return titles;
      });
    };

    // Hide Studio M and April Fools (default Ultimate Power also hides edition:original)
    localStorage.setItem("pref:hidden-publishers", '["studio-m"]');
    localStorage.setItem("pref:show-april-fools", "false");
    document.dispatchEvent(new Event("spheres:preferences-applied"));

    const filteredTitles = await runQuery("alpha");
    expect(filteredTitles).toHaveLength(2);
    expect(filteredTitles.some((t) => t.includes("Alpha Core Talent"))).toBe(
      true,
    );
    expect(filteredTitles.some((t) => t.includes("Alpha Champions Sage"))).toBe(
      true,
    );
    expect(
      filteredTitles.some((t) => t.includes("Alpha Original Talent")),
    ).toBe(false);

    // Switching to Original Power edition hides edition:ultimate, reveals edition:original,
    // and keeps Champions visible
    localStorage.setItem("pref:power-edition", "original");
    document.dispatchEvent(new Event("spheres:preferences-applied"));
    const originalTitles = await runQuery("alpha");
    expect(originalTitles).toHaveLength(2);
    expect(
      originalTitles.some((t) => t.includes("Alpha Original Talent")),
    ).toBe(true);
    expect(originalTitles.some((t) => t.includes("Alpha Champions Sage"))).toBe(
      true,
    );
    expect(originalTitles.some((t) => t.includes("Alpha Core Talent"))).toBe(
      false,
    );
  });

  it("shows a Searching… row while the search manifest is still fetching", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );
    let resolveManifest: (v: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveManifest = resolve;
        }),
      ),
    );

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });
    // Narrow-viewport rules live in search-dropdown.css (persisted across View Transitions)
    // rather than an injected <style> node that Astro swapHeadElements would evict.
    expect(document.getElementById("quick-search-narrow-styles")).toBeNull();

    input.value = "al";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(resultsDiv.hidden).toBe(false);
    expect(resultsDiv.textContent).toContain("Searching…");

    resolveManifest({
      ok: true,
      json: async () => [
        {
          url: "/power/alteration/",
          title: "Alteration",
          system: "Spheres of Power",
          type: "sphere",
          tags: "",
        },
      ],
    });
    await vi.waitFor(() => {
      expect(resultsDiv.textContent).toContain("Alteration");
    });
  });

  it("syncs aria-activedescendant, clears selection on close/focusout, and reports unavailable errors", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    );

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
      <button id="outside-btn" type="button">Outside</button>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;
    const outsideBtn = document.getElementById("outside-btn") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });

    input.value = "alter";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      expect(resultsDiv.textContent).toContain("Search index unavailable");
    });
    expect(resultsDiv.textContent).not.toContain("No results found");

    // Next query recovers with cached manifest data and sets unique option ID + aria-activedescendant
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
            tags: "",
          },
          {
            url: "/power/alteration/animal-mind/",
            title: "Animal Mind (Alteration)",
            system: "Spheres of Power",
            type: "talent",
            sphere: "Alteration",
            tags: "basic",
          },
        ],
      }),
    );

    input.value = "al";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      expect(resultsDiv.querySelectorAll(".search-panel-item")).toHaveLength(2);
    });
    expect(input.getAttribute("aria-activedescendant")).toBe(
      "search-results-option-0",
    );

    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }),
    );
    expect(input.getAttribute("aria-activedescendant")).toBe(
      "search-results-option-1",
    );

    input.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: outsideBtn }),
    );
    expect(resultsDiv.hidden).toBe(true);
    expect(input.hasAttribute("aria-activedescendant")).toBe(false);
    expect(
      resultsDiv.querySelector(".search-panel-item.is-selected"),
    ).toBeNull();
  });

  it("fetches quick-manifest.json and lazily renders sphere icons and class thumbnails without DOM icon templates", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        entries: [
          {
            url: "/power/alteration/",
            title: "Alteration",
            system: "Spheres of Power",
            type: "sphere",
            icon: "alteration",
            tags: "",
          },
          {
            url: "/power/classes/shifter/",
            title: "Shifter",
            system: "Spheres of Power",
            type: "class",
            subtitle: "Alteration specialist",
            tags: "class",
          },
        ],
        sphereIcons: {
          alteration: { src: "/_astro/alteration.webp", inset: true },
        },
        vectorIcons: ["fallback-sphere"],
        classImages: {
          shifter: "/_astro/shifter.png",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });

    input.value = "alter";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.waitFor(() => {
      expect(resultsDiv.querySelectorAll(".search-panel-item")).toHaveLength(2);
    });

    expect(fetchMock).toHaveBeenCalledWith("/search/quick-manifest.json");
    const sphereImg = resultsDiv.querySelector<HTMLImageElement>(
      'img[src="/_astro/alteration.webp"]',
    );
    expect(sphereImg).not.toBeNull();
    expect(sphereImg?.classList.contains("sphere-icon-img--inset")).toBe(true);
    expect(sphereImg?.getAttribute("loading")).toBe("lazy");

    const classImg = resultsDiv.querySelector<HTMLImageElement>(
      'img[src="/_astro/shifter.png"]',
    );
    expect(classImg).not.toBeNull();
    expect(classImg?.classList.contains("search-panel-class-img")).toBe(true);
  });

  it("focuses active search input on Cmd+K / Ctrl+K unless a modal is open", () => {
    const { heroInput } = mountHomeSearchDom();
    attachGlobalSearchShortcut(controller.signal);

    const cmdK = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(cmdK);
    expect(cmdK.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);

    heroInput.blur();
    const ctrlK = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ctrlK);
    expect(ctrlK.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);

    // Respect open modal
    heroInput.blur();
    const modal = document.createElement("aside");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    const blockedCmdK = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(blockedCmdK);
    expect(blockedCmdK.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(heroInput);
  });

  it("shows Pinned & Recent on empty-query focus/shortcut only when >= 1 item exists, supports pin/clear and keyboard navigation, and does not interfere with typing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          entries: [
            {
              url: "/power/alteration/",
              title: "Alteration",
              system: "Spheres of Power",
              type: "sphere",
              icon: "alteration",
              tags: "",
            },
          ],
          sphereIcons: {},
          vectorIcons: [],
          classImages: {},
        }),
      }),
    );

    document.body.innerHTML = `
      <header>
        <div class="header-search-anchor">
          <input id="page-search" type="search" />
          <div id="search-results" role="listbox" hidden></div>
        </div>
      </header>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachQuickSearch({ input, resultsDiv, signal: controller.signal });
    attachGlobalSearchShortcut(controller.signal);

    // With 0 items, empty focus keeps dropdown hidden
    input.focus();
    expect(resultsDiv.hidden).toBe(true);

    // Add 2 recent visits
    recordVisitInStorage({
      path: "/power/alteration/",
      title: "Alteration",
      system: "power",
      cssKey: "power",
      kind: "sphere",
      visitedAt: 1000,
    });
    recordVisitInStorage({
      path: "/might/athletics/",
      title: "Athletics",
      system: "might",
      cssKey: "might",
      kind: "sphere",
      visitedAt: 2000,
    });

    // Trigger Cmd+K -> opens Pinned & Recent with Athletics first (most recent)
    input.blur();
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "k",
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(resultsDiv.hidden).toBe(false);
    expect(resultsDiv.textContent).toContain("Pinned & Recent");
    const items =
      resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("Athletics");
    expect(items[1].textContent).toContain("Alteration");

    // Keyboard arrow navigation works on empty-query Pinned & Recent items
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }),
    );
    expect(input.getAttribute("aria-activedescendant")).toBe(
      "search-results-recent-0",
    );
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }),
    );
    expect(input.getAttribute("aria-activedescendant")).toBe(
      "search-results-recent-1",
    );
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", cancelable: true }),
    );
    expect(input.getAttribute("aria-activedescendant")).toBe(
      "search-results-recent-0",
    );

    // Clicking pin button on Alteration pins it and moves it first while keeping dropdown open
    const pinAlterationBtn = resultsDiv.querySelector<HTMLButtonElement>(
      '[data-recent-pin="/power/alteration/"]',
    );
    expect(pinAlterationBtn).not.toBeNull();
    pinAlterationBtn?.click();

    expect(readRecentPages()[0].path).toBe("/power/alteration/");
    expect(readRecentPages()[0].pinned).toBe(true);
    expect(resultsDiv.hidden).toBe(false);
    const reorderedItems =
      resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item");
    expect(reorderedItems[0].textContent).toContain("Alteration");
    expect(resultsDiv.textContent).toContain("Pinned");

    // Typing a query replaces Pinned & Recent with search results (zero interference)
    input.value = "al";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      expect(resultsDiv.textContent).not.toContain("Pinned & Recent");
      expect(resultsDiv.textContent).toContain("Alteration");
    });

    // Clearing the query back to empty restores Pinned & Recent when focused
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(resultsDiv.hidden).toBe(false);
    expect(resultsDiv.textContent).toContain("Pinned & Recent");

    // Clicking Clear removes storage key and closes dropdown
    const clearBtn = resultsDiv.querySelector<HTMLButtonElement>(
      "[data-recent-clear]",
    );
    expect(clearBtn).not.toBeNull();
    clearBtn?.click();
    expect(localStorage.getItem(RECENT_PAGES_STORAGE_KEY)).toBeNull();
    expect(resultsDiv.hidden).toBe(true);
  });

  it("decodes v2 tuple quick-manifest payloads and lazy-injects fallback sprites when missing", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          v: 2,
          s: [
            "/power/",
            "power",
            "sphere",
            "alteration",
            "pub:drop-dead-studios",
            "Magic sphere",
          ],
          entries: [
            ["Alteration", 0, 0, 1, 2, 3, 4, 5],
            [
              "Using Spheres of Power",
              "/power/using-spheres-of-power/",
              -1,
              1,
              2,
            ],
          ],
        }),
      }),
    );

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;
    const localController = new AbortController();
    attachFreshQuickSearch({
      input,
      resultsDiv,
      signal: localController.signal,
    });

    input.value = "alt";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => {
      const link =
        resultsDiv.querySelector<HTMLAnchorElement>(".search-panel-item");
      expect(link?.getAttribute("href")).toBe("/power/alteration/");
      expect(link?.textContent).toContain("Alteration");
    });
    expect(
      document.getElementById("quick-search-fallback-sprite"),
    ).not.toBeNull();
    expect(document.getElementById("si-system-wiki")).not.toBeNull();
    expect(document.getElementById("ui-pin")).not.toBeNull();
    localController.abort();
  });

  it("renders local quick-manifest matches immediately (0 ms debounce) while keeping Pagefind debounced", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          url: "/power/classes/shifter/",
          title: "Shifter",
          system: "Spheres of Power",
          type: "class",
          tags: "class",
        },
      ],
    });
    vi.stubGlobal("fetch", fetchMock);

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });

    // First query: manifest resolves asynchronously without waiting for 180ms debounce.
    input.value = "shifter";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);

    expect(resultsDiv.hidden).toBe(false);
    expect(resultsDiv.textContent).toContain("Shifter");
    expect(resultsDiv.querySelectorAll(".search-panel-item")).toHaveLength(1);

    // Subsequent query with manifest already in memory renders synchronously (0 ms).
    resultsDiv.innerHTML = "";
    input.value = "shif";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(resultsDiv.hidden).toBe(false);
    expect(resultsDiv.textContent).toContain("Shifter");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reuses a pre-warmed window.__spheresQuickManifestPromise with zero duplicate fetches", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const warmedPayload = [
      {
        url: "/power/alteration/",
        title: "Alteration",
        system: "Spheres of Power",
        type: "sphere",
        tags: "",
      },
    ];
    (
      window as typeof window & {
        __spheresQuickManifestPromise?: Promise<unknown> | null;
      }
    ).__spheresQuickManifestPromise = Promise.resolve(warmedPayload);

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });
    await vi.waitFor(() => {
      input.value = "alt";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(resultsDiv.textContent).toContain("Alteration");
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("warms quickSearch and quick-manifest.json in parallel on first user intent in SiteHeader and Home hero stubs", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const siteHeader = fs.readFileSync(
      path.resolve("sites/spheres/src/spheres/components/SiteHeader.astro"),
      "utf8",
    );
    const homePage = fs.readFileSync(
      path.resolve("sites/spheres/src/pages/index.astro"),
      "utf8",
    );

    for (const src of [siteHeader, homePage]) {
      expect(src).toContain("__spheresQuickSearchModulePromise");
      expect(src).toContain("__spheresQuickManifestPromise");
      expect(src).toContain("search/quick-manifest.json");
      expect(src).toContain("pointerenter");
    }
  });

  it("keeps searchSerial scoped per quickSearch instance so #hero-search-input does not cancel #page-search", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );
    const { initSpheresClientEntryPolicy: initFreshPolicy } = await import(
      "../../sites/spheres/src/spheres/clientEntryPolicy"
    );
    initFreshPolicy();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          entries: [
            {
              url: "/power/alteration/",
              title: "Alteration",
              system: "Spheres of Power",
              type: "sphere",
            },
            {
              url: "/might/athletics/",
              title: "Athletics",
              system: "Spheres of Might",
              type: "sphere",
            },
          ],
        }),
      }),
    );

    document.body.innerHTML = `
      <input id="hero-search-input" type="search" />
      <div id="hero-results" role="listbox" hidden></div>
      <input id="page-search" type="search" />
      <div id="header-results" role="listbox" hidden></div>
    `;
    const heroInput = document.getElementById(
      "hero-search-input",
    ) as HTMLInputElement;
    const heroResults = document.getElementById("hero-results") as HTMLElement;
    const headerInput = document.getElementById(
      "page-search",
    ) as HTMLInputElement;
    const headerResults = document.getElementById(
      "header-results",
    ) as HTMLElement;

    attachFreshQuickSearch({
      input: heroInput,
      resultsDiv: heroResults,
      signal: controller.signal,
    });
    attachFreshQuickSearch({
      input: headerInput,
      resultsDiv: headerResults,
      signal: controller.signal,
    });

    headerInput.value = "athletics";
    headerInput.dispatchEvent(new Event("input", { bubbles: true }));
    heroInput.value = "alter";
    heroInput.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.waitFor(() => {
      expect(headerResults.textContent).toContain("Athletics");
      expect(heroResults.textContent).toContain("Alteration");
    });
  });

  it("clears pointerInResults on pointercancel so focusout closes the dropdown", () => {
    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox"></div>
      <button id="outside-btn" type="button">Outside</button>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;
    const outsideBtn = document.getElementById("outside-btn") as HTMLElement;

    attachQuickSearch({ input, resultsDiv, signal: controller.signal });
    resultsDiv.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    window.dispatchEvent(new Event("pointercancel"));
    input.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: outsideBtn }),
    );
    expect(resultsDiv.hidden).toBe(true);
  });

  it("does not read localStorage per row when filtering quick-search manifests", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );
    const { initSpheresClientEntryPolicy: initFreshPolicy } = await import(
      "../../sites/spheres/src/spheres/clientEntryPolicy"
    );
    initFreshPolicy();

    const entries = Array.from({ length: 60 }, (_, i) => ({
      url: `/power/alteration/talent-${i}/`,
      title: `Alpha Talent ${i}`,
      system: "Spheres of Power",
      type: "talent",
      sphere: "Alteration",
      provenance: "pub:drop-dead-studios edition:ultimate",
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ entries }) }),
    );

    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });
    input.value = "alpha";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.waitFor(() => {
      expect(resultsDiv.textContent).toContain("Alpha Talent 0");
    });
    // Cached snapshot reads each pref key at most once, never ~60x.
    expect(getItemSpy.mock.calls.length).toBeLessThan(15);
  });

  it("blocks unsafe icon URLs and invalid vector icon names in quick-manifest payloads", async () => {
    vi.resetModules();
    const { attachQuickSearch: attachFreshQuickSearch } = await import(
      "../../packages/core/src/lib/quickSearch"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          entries: [
            {
              url: "/power/evil/",
              title: "Evil Sphere",
              system: "Spheres of Power",
              type: "sphere",
              icon: "evil",
            },
            {
              url: "/power/classes/rogue/",
              title: "Rogue",
              system: "Spheres of Power",
              type: "class",
            },
            {
              url: "/power/good/",
              title: "Good Sphere",
              system: "Spheres of Power",
              type: "sphere",
              icon: "good-icon",
            },
          ],
          sphereIcons: {
            evil: { src: "javascript:alert(1)" },
          },
          vectorIcons: ['bad" onclick="alert(1)', "good-icon"],
          classImages: {
            rogue: "javascript:alert(2)",
          },
        }),
      }),
    );

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    attachFreshQuickSearch({ input, resultsDiv, signal: controller.signal });
    input.value = "sphere";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.waitFor(() => {
      expect(resultsDiv.textContent).toContain("Evil Sphere");
      expect(resultsDiv.textContent).toContain("Good Sphere");
    });
    expect(resultsDiv.innerHTML).not.toContain("javascript:");
    expect(resultsDiv.innerHTML).not.toContain("onclick=");
    expect(resultsDiv.innerHTML).toContain('href="#si-good-icon"');
  });
});
