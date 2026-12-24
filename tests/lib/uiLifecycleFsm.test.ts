// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import { runInThisContext } from "node:vm";
import { wikiThemeConfig } from "virtual:wiki-config/theme";
import {
  bindCollapseToggle,
  setCollapsibleState,
} from "@spheres-wiki/core/lib/collapseClient";
import type { attachQuickSearch as AttachQuickSearchFn } from "@spheres-wiki/core/lib/quickSearch";
import { setSidebarSemantics } from "@spheres-wiki/core/lib/sidebarSemantics";
import {
  initializeTabbedContent,
  teardownTabbedContent,
} from "@spheres-wiki/core/lib/tabbedContentClient";
import { revealActiveTab } from "@spheres-wiki/core/lib/tabNavClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initSpheresClientEntryPolicy } from "../../sites/spheres/src/spheres/clientEntryPolicy";
import { SPHERES_EARLY_BOOT_SCRIPT } from "../../sites/spheres/src/spheres/earlyBoot";
import { buildDefaultPreferences } from "../../sites/spheres/src/spheres/lib/contentPreferences";
import { applyDomPreferenceFilters } from "../../sites/spheres/src/spheres/lib/preferencesDomClient";
import {
  COLLAPSIBLE_FSM,
  DEFERRED_TAB_FSM,
  findCollapsibleAriaViolations,
  findQuickSearchAriaViolations,
  findSidebarModalAriaViolations,
  findTablistAriaViolations,
  findTabNavAriaViolations,
  VIEW_TRANSITION_FSM,
  verifyFsmCompleteness,
} from "./helpers/uiLifecycleInvariants";

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mustEl<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing test element: ${selector}`);
  return el;
}

function mountTabbedFixture(initialTab = "rules"): HTMLElement {
  document.body.innerHTML = `
    <aside id="article-sidebar"><nav class="article-toc" data-toc="${initialTab}"></nav></aside>
    <div class="article-content">
      <div class="tabbed-content" id="fsm-tabs" data-initial-tab="${initialTab}">
        <nav class="tab-nav" role="tablist">
          <button id="fsm-tabs-tab-rules" class="tab active" role="tab" aria-selected="true" tabindex="0" aria-controls="fsm-tabs-panel-rules" data-tab="rules">Rules</button>
          <button id="fsm-tabs-tab-drawbacks" class="tab" role="tab" aria-selected="false" tabindex="-1" aria-controls="fsm-tabs-panel-drawbacks" data-tab="drawbacks">Drawbacks</button>
          <button id="fsm-tabs-tab-boons" class="tab" role="tab" aria-selected="false" tabindex="-1" aria-controls="fsm-tabs-panel-boons" data-tab="boons">Boons</button>
        </nav>
        <div class="tab-panels">
          <div id="fsm-tabs-panel-rules" class="tab-panel active" role="tabpanel" aria-labelledby="fsm-tabs-tab-rules" data-tab-panel="rules">
            <template data-toc-template="rules"><nav class="article-toc" data-toc="rules"></nav></template>
            <p>Rules body</p>
          </div>
          <div id="fsm-tabs-panel-drawbacks" class="tab-panel" role="tabpanel" aria-labelledby="fsm-tabs-tab-drawbacks" hidden data-tab-panel="drawbacks">
            <template data-toc-template="drawbacks"><nav class="article-toc" data-toc="drawbacks"></nav></template>
            <template data-tab-content-src="/power/casting-traditions/tabs/drawbacks/"></template>
          </div>
          <div id="fsm-tabs-panel-boons" class="tab-panel" role="tabpanel" aria-labelledby="fsm-tabs-tab-boons" hidden data-tab-panel="boons">
            <template data-toc-template="boons"><nav class="article-toc" data-toc="boons"></nav></template>
            <template data-tab-content="boons"><div class="inline-boons">Inline boons</div></template>
          </div>
        </div>
      </div>
    </div>
  `;
  return document.getElementById("fsm-tabs") as HTMLElement;
}

describe("UI lifecycle FSM completeness (#280)", () => {
  it("verifies all declared states are reachable with valid transitions", () => {
    expect(verifyFsmCompleteness(DEFERRED_TAB_FSM)).toEqual([]);
    expect(verifyFsmCompleteness(COLLAPSIBLE_FSM)).toEqual([]);
    expect(verifyFsmCompleteness(VIEW_TRANSITION_FSM)).toEqual([]);
  });
});

describe("TabbedContent & TabNav FSM + ARIA invariants (#280)", () => {
  beforeEach(() => {
    initSpheresClientEntryPolicy();
    teardownTabbedContent();
    history.replaceState({}, "", "/power/casting-traditions/");
  });

  afterEach(() => {
    teardownTabbedContent();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("enforces ARIA consistency across idle -> loading -> error -> retry -> hydrated and ignores stale completions", async () => {
    const firstFetch = deferred<{
      ok: boolean;
      status?: number;
      text: () => Promise<string>;
    }>();
    const retryFetch = deferred<{
      ok: boolean;
      status?: number;
      text: () => Promise<string>;
    }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(firstFetch.promise)
      .mockReturnValueOnce(retryFetch.promise);
    vi.stubGlobal("fetch", fetchMock);

    const container = mountTabbedFixture("rules");
    expect(findTablistAriaViolations(container)).toEqual([]);

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();
    expect(findTablistAriaViolations(container)).toEqual([]);

    const rulesTab = mustEl<HTMLButtonElement>(container, '[data-tab="rules"]');
    const drawbacksTab = mustEl<HTMLButtonElement>(
      container,
      '[data-tab="drawbacks"]',
    );
    const boonsTab = mustEl<HTMLButtonElement>(container, '[data-tab="boons"]');

    // idle -> loading (drawbacks), then switch away to inline tab boons before drawbacks settles.
    drawbacksTab.click();
    await flush();
    expect(findTablistAriaViolations(container)).toEqual([]);

    boonsTab.click();
    await flush();
    expect(boonsTab.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector(".inline-boons")?.textContent).toBe(
      "Inline boons",
    );
    expect(findTablistAriaViolations(container)).toEqual([]);

    // Stale rejection from firstFetch must not corrupt boons active tab or show error banner on boons.
    firstFetch.resolve({ ok: false, status: 503, text: async () => "" });
    await flush();
    expect(boonsTab.getAttribute("aria-selected")).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);
    expect(container.querySelector(".tab-load-error")).toBeNull();

    // Retry drawbacks: fails -> error state -> retry -> loading -> hydrated.
    const thirdFetch = deferred<{ ok: boolean; text: () => Promise<string> }>();
    fetchMock.mockReturnValueOnce(thirdFetch.promise);
    drawbacksTab.click();
    await flush();
    retryFetch.resolve({ ok: false, status: 500, text: async () => "" });
    await flush();
    expect(drawbacksTab.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector("[data-tab-retry]")).not.toBeNull();
    expect(findTablistAriaViolations(container)).toEqual([]);

    container.querySelector<HTMLButtonElement>("[data-tab-retry]")?.click();
    await flush();
    thirdFetch.resolve({
      ok: true,
      text: async () =>
        '<div data-tab-fragment><p class="loaded">Ready</p></div>',
    });
    await flush();
    expect(drawbacksTab.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector(".loaded")?.textContent).toBe("Ready");
    expect(findTablistAriaViolations(container)).toEqual([]);

    // Keyboard wrap-around maintains single aria-selected and single tabindex=0.
    drawbacksTab.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(boonsTab.getAttribute("aria-selected")).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);

    boonsTab.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(rulesTab.getAttribute("aria-selected")).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);

    rulesTab.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(boonsTab.getAttribute("aria-selected")).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);

    boonsTab.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(rulesTab.getAttribute("aria-selected")).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);
  });

  it("ignores invalid tab targets without deselecting all tabs", async () => {
    const container = mountTabbedFixture("missing-slug");
    const link = document.createElement("a");
    link.href = "#unknown-anchor";
    link.dataset.anchorTab = "nonexistent";
    container.appendChild(link);

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    // Falls back to first valid tab ("rules") when data-initial-tab is invalid.
    expect(
      container
        .querySelector<HTMLElement>('[data-tab="rules"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);

    // Clicking an anchor pointing at an unknown tab does not clear selection.
    link.click();
    await flush();
    expect(
      container
        .querySelector<HTMLElement>('[data-tab="rules"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(findTablistAriaViolations(container)).toEqual([]);
  });

  it("leaks zero duplicate tab or TabNav listeners across N View Transition navigation cycles", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => "<div data-tab-fragment><p>Loaded</p></div>",
    });
    vi.stubGlobal("fetch", fetchMock);

    // Track window resize listeners added by tabNavClient across cycles.
    const origAddWindowListener = window.addEventListener.bind(window);
    const origRemoveWindowListener = window.removeEventListener.bind(window);
    let activeResizeListeners = 0;
    vi.spyOn(window, "addEventListener").mockImplementation(((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (type === "resize") {
        activeResizeListeners += 1;
        if (options && typeof options === "object" && options.signal) {
          options.signal.addEventListener(
            "abort",
            () => {
              activeResizeListeners -= 1;
            },
            { once: true },
          );
        }
      }
      return origAddWindowListener(type, listener, options);
    }) as typeof window.addEventListener);
    vi.spyOn(window, "removeEventListener").mockImplementation(((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ) => {
      if (type === "resize")
        activeResizeListeners = Math.max(0, activeResizeListeners - 1);
      return origRemoveWindowListener(type, listener, options);
    }) as typeof window.removeEventListener);

    for (let cycle = 0; cycle < 8; cycle++) {
      document.body.innerHTML = `
        <div class="main">
          <nav class="tab-nav" aria-label="System navigation">
            <a href="/" class="tab active" aria-current="page">Home</a>
            <a href="/power/" class="tab">Power</a>
          </nav>
        </div>
      `;
      const nav = mustEl<HTMLElement>(document, ".main > .tab-nav");
      Object.defineProperty(nav, "clientWidth", {
        value: 120,
        configurable: true,
      });
      Object.defineProperty(nav, "scrollWidth", {
        value: 300,
        configurable: true,
      });
      nav.scrollLeft = 0;

      const container = mountTabbedFixture("rules");
      if (nav.parentElement) document.body.prepend(nav.parentElement);

      // Calling page-load twice in one cycle must remain idempotent.
      document.dispatchEvent(new Event("astro:page-load"));
      document.dispatchEvent(new Event("astro:page-load"));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      await flush();

      expect(activeResizeListeners).toBe(1);
      expect(findTabNavAriaViolations(nav)).toEqual([]);
      expect(findTablistAriaViolations(container)).toEqual([]);

      // Keyboard ArrowRight must advance exactly once (not cycle+1 times).
      const rulesTab = mustEl<HTMLButtonElement>(
        container,
        '[data-tab="rules"]',
      );
      rulesTab.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        }),
      );
      await flush();
      expect(
        container
          .querySelector<HTMLElement>('[data-tab="drawbacks"]')
          ?.getAttribute("aria-selected"),
      ).toBe("true");
      expect(findTablistAriaViolations(container)).toEqual([]);

      document.dispatchEvent(new Event("astro:before-swap"));
      expect(activeResizeListeners).toBe(0);
      document.dispatchEvent(new Event("astro:after-swap"));
    }

    // One fetch per cycle (8 total), proving prior cycles' listeners never survived teardown.
    expect(fetchMock).toHaveBeenCalledTimes(8);
    revealActiveTab();
  });
});

describe("CollapseClient + PreferencesDomClient FSM & ARIA invariants (#280)", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("enforces ARIA & until-found invariants across toggle, beforematch, rebinding, rapid transitions, and preference hiding", () => {
    const controller = new AbortController();
    document.body.innerHTML = `
      <div class="trait-catalog">
        <button class="trait-catalog-toggle" aria-expanded="false" aria-controls="cat-sec">Section</button>
        <section id="cat-sec" class="trait-catalog-wrapper">
          <div class="entry-card-block" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Orig</div>
        </section>
      </div>
    `;
    const btn = mustEl<HTMLButtonElement>(document, ".trait-catalog-toggle");
    const target = mustEl<HTMLElement>(document, "#cat-sec");

    // Binding normalizes missing aria-hidden / hidden="until-found" when aria-expanded="false".
    bindCollapseToggle(btn, target, "cat-sec", controller.signal);
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    // Rebinding the same button without aborting must remain idempotent (single toggle per click).
    bindCollapseToggle(btn, target, "cat-sec", controller.signal);
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    btn.click();
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    // Rapid collapse -> expand -> collapse -> transitionend leaves clean collapsed state.
    setCollapsibleState(btn, target, false, "cat-sec");
    setCollapsibleState(btn, target, true, "cat-sec");
    setCollapsibleState(btn, target, false, "cat-sec");
    const evt = new Event("transitionend", { bubbles: true });
    Object.defineProperty(evt, "propertyName", { value: "max-height" });
    target.dispatchEvent(evt);
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    // Find-in-page beforematch expands collapsed section cleanly.
    target.dispatchEvent(new Event("beforematch"));
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    // Preference filtering hides wrapper + toggle consistently; beforematch must not unhide it.
    applyDomPreferenceFilters({
      ...buildDefaultPreferences(),
      powerEdition: "polished",
    });
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);
    target.dispatchEvent(new Event("beforematch"));
    expect(btn.hidden).toBe(true);
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    // Restoring preference edition restores expanded state cleanly.
    applyDomPreferenceFilters({
      ...buildDefaultPreferences(),
      powerEdition: "original",
    });
    expect(btn.hidden).toBe(false);
    expect(findCollapsibleAriaViolations(btn, target)).toEqual([]);

    controller.abort();
  });
});

describe("QuickSearch & Sidebar FSM + ARIA invariants (#280)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maintains combobox ARIA consistency across empty ArrowDown, loading, results, stale fetch, and N attach/abort cycles", async () => {
    const { attachQuickSearch: attachFresh } = (await import(
      "../../packages/core/src/lib/quickSearch"
    )) as { attachQuickSearch: typeof AttachQuickSearchFn };
    const { registerSearchClientConfig } = await import(
      "../../packages/core/src/contracts/searchRegistry"
    );
    const { SPHERES_SEARCH_CLIENT_CONFIG } = await import(
      "../../sites/spheres/src/spheres/searchConfig"
    );
    initSpheresClientEntryPolicy();
    registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);

    const pendingManifest = deferred<{
      ok: boolean;
      json: () => Promise<unknown>;
    }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pendingManifest.promise);
    vi.stubGlobal("fetch", fetchMock);

    document.body.innerHTML = `
      <input id="page-search" type="search" />
      <div id="search-results" role="listbox" hidden></div>
    `;
    const input = document.getElementById("page-search") as HTMLInputElement;
    const resultsDiv = document.getElementById("search-results") as HTMLElement;

    let controller = new AbortController();
    attachFresh({ input, resultsDiv, signal: controller.signal });
    expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

    // ArrowDown on empty hidden resultsDiv must not expand an empty listbox.
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(resultsDiv.hidden).toBe(true);
    expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

    // Enter loading state, then abort via View Transition before fetch resolves.
    input.value = "al";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

    controller.abort();
    expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

    pendingManifest.resolve({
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
          url: "/power/war/",
          title: "War",
          system: "Spheres of Power",
          type: "sphere",
          tags: "",
        },
      ],
    });
    await flush();
    expect(resultsDiv.hidden).toBe(true);
    expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

    // Re-attach across N cycles and verify selection + Escape + short-query reset invariants.
    for (let cycle = 0; cycle < 5; cycle++) {
      controller = new AbortController();
      attachFresh({ input, resultsDiv, signal: controller.signal });
      expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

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
              url: "/power/war/",
              title: "War",
              system: "Spheres of Power",
              type: "sphere",
              tags: "",
            },
          ],
        }),
      );

      input.value = "a";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

      input.value = "ar";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => {
        expect(
          resultsDiv.querySelectorAll(".search-panel-item").length,
        ).toBeGreaterThan(0);
      });
      expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);

      controller.abort();
      expect(findQuickSearchAriaViolations(input, resultsDiv)).toEqual([]);
    }
  });

  it("enforces sidebar modal ARIA invariants across desktop/mobile state transitions", () => {
    const sidebar = document.createElement("aside");
    const states: Array<{ mobile: boolean; open: boolean }> = [
      { mobile: false, open: false },
      { mobile: true, open: false },
      { mobile: true, open: true },
      { mobile: false, open: false },
      { mobile: true, open: false },
    ];
    for (const s of states) {
      setSidebarSemantics(sidebar, s.mobile, s.open);
      expect(findSidebarModalAriaViolations(sidebar, s)).toEqual([]);
    }
  });
});

describe("Base.astro & earlyBoot.ts View Transition bootstrap idempotency (#280)", () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-polarity");
    document.documentElement.removeAttribute("data-contrast");
    document.documentElement.removeAttribute("data-sphere-card-view");
    document.documentElement.removeAttribute("data-power-edition");
    document.documentElement.removeAttribute("data-drs-hidden");
    document.documentElement.removeAttribute("data-unverified-imports");
    document.documentElement.style.removeProperty("--content-scale");
    document.documentElement.style.removeProperty("color-scheme");
    for (const key of [
      "__spheresThemeBootstrapRuntime",
      "__spheresContentScaleRuntime",
      "__spheresSphereCardViewRuntime",
      "__spheresBootStateRuntime",
      "__spheresPowerEditionRuntime",
      "__spheresBfcacheBootSync",
      "__spheresBootReappliers",
    ]) {
      Reflect.deleteProperty(window, key);
    }
    vi.restoreAllMocks();
  });

  it("preserves exact root data-* and --content-scale across N View Transition swap cycles without duplicate listeners", () => {
    const baseSrc = readFileSync(
      path.resolve(process.cwd(), "packages/core/src/layouts/Base.astro"),
      "utf8",
    );
    const bodyMatch = baseSrc.match(
      /const coreEarlyBootBody = String\.raw`([\s\S]*?)`;/,
    );
    if (!bodyMatch)
      throw new Error("Could not extract coreEarlyBootBody from Base.astro");

    const vars = [
      `var darkThemeIds = ${JSON.stringify(wikiThemeConfig.darkThemes.map((t) => t.id))};`,
      `var lightThemeIds = ${JSON.stringify(wikiThemeConfig.lightThemes.map((t) => t.id))};`,
      `var highContrastThemeIds = ${JSON.stringify(wikiThemeConfig.themes.filter((t) => t.contrast === "aaa").map((t) => t.id))};`,
      `var legacyThemeAliases = ${JSON.stringify(wikiThemeConfig.legacyAliases)};`,
      `var themeStorageKey = ${JSON.stringify(wikiThemeConfig.storageKey)};`,
      `var customThemeStorageKey = ${JSON.stringify(wikiThemeConfig.customStorageKey)};`,
      `var defaultLightTheme = ${JSON.stringify(wikiThemeConfig.defaultLightTheme)};`,
      `var defaultDarkTheme = ${JSON.stringify(wikiThemeConfig.defaultDarkTheme)};`,
      `var themeTokenKeys = ${JSON.stringify(wikiThemeConfig.tokenKeys)};`,
    ].join("\n");

    const script = `(function(){\n${vars}\n${bodyMatch[1]}\n${SPHERES_EARLY_BOOT_SCRIPT}\n})();`;

    let beforeSwapListeners = 0;
    let afterSwapListeners = 0;
    const origAddDoc = document.addEventListener.bind(document);
    vi.spyOn(document, "addEventListener").mockImplementation(((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (type === "astro:before-swap") beforeSwapListeners += 1;
      if (type === "astro:after-swap") afterSwapListeners += 1;
      return origAddDoc(type, listener, options);
    }) as typeof document.addEventListener);

    localStorage.setItem(
      wikiThemeConfig.storageKey,
      wikiThemeConfig.darkThemes[0].id,
    );
    localStorage.setItem("pref:content-scale", "115");
    localStorage.setItem("pref:sphere-card-view", "compact");
    localStorage.setItem("pref:power-edition", "ultimate");
    localStorage.setItem(
      "pref:hidden-publishers",
      JSON.stringify(["diamond-recreational-studios"]),
    );
    localStorage.setItem("pref:show-unverified-imports", "true");

    // Execute bootstrap once, then re-execute to confirm runtime flags prevent duplicate listeners.
    runInThisContext(script);
    expect(beforeSwapListeners).toBe(5);
    expect(afterSwapListeners).toBe(5);
    runInThisContext(script);
    expect(beforeSwapListeners).toBe(5);
    expect(afterSwapListeners).toBe(5);

    const snapshotRoot = (root: HTMLElement = document.documentElement) => ({
      theme: root.dataset.theme,
      polarity: root.dataset.polarity,
      contrast: root.dataset.contrast,
      cardView: root.dataset.sphereCardView,
      powerEdition: root.dataset.powerEdition,
      drsHidden: root.dataset.drsHidden,
      unverified: root.dataset.unverifiedImports,
      scale: root.style.getPropertyValue("--content-scale"),
    });

    const baseline = snapshotRoot();
    expect(baseline).toEqual({
      theme: wikiThemeConfig.darkThemes[0].id,
      polarity: "dark",
      contrast: undefined,
      cardView: "compact",
      powerEdition: "ultimate",
      drsHidden: "true",
      unverified: "on",
      scale: "1.15",
    });

    // Simulate N View Transition cycles: astro:before-swap must stamp newDocument.documentElement
    // so swapRootAttributes preserves every root attribute before moveToLocation / fragment scroll.
    for (let i = 0; i < 10; i++) {
      const incoming = new DOMParser().parseFromString(
        '<!doctype html><html lang="en"><body></body></html>',
        "text/html",
      );
      document.dispatchEvent(
        Object.assign(new Event("astro:before-swap"), {
          newDocument: incoming,
        }),
      );
      expect(snapshotRoot(incoming.documentElement)).toEqual(baseline);

      // Simulate Astro swapRootAttributes(incoming) copying attributes from incoming root.
      for (const attr of [...document.documentElement.attributes]) {
        document.documentElement.removeAttribute(attr.name);
      }
      for (const attr of [...incoming.documentElement.attributes]) {
        document.documentElement.setAttribute(attr.name, attr.value);
      }
      expect(snapshotRoot()).toEqual(baseline);

      document.dispatchEvent(new Event("astro:after-swap"));
      expect(snapshotRoot()).toEqual(baseline);
      document.dispatchEvent(new Event("astro:page-load"));
      expect(snapshotRoot()).toEqual(baseline);
    }
  });
});
