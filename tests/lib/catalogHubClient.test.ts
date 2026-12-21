// @vitest-environment happy-dom

import { FILTER_DEBOUNCE_MS } from "@spheres-wiki/core/lib/catalogFilter";
import {
  extractCardCopyText,
  initializeSpherePage,
  matchesSphereCard,
  readStateFromUrl,
  teardownSpherePage,
} from "@spheres-wiki/core/lib/catalogHubClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function mountGenericCatalogFixture(
  cardAttr:
    | "data-catalog-card"
    | "data-sphere-catalog-card" = "data-catalog-card",
): void {
  const rootAttr =
    cardAttr === "data-catalog-card" ? "data-catalog-page" : "data-sphere-page";
  const catalogAttr =
    cardAttr === "data-catalog-card"
      ? "data-catalog-root"
      : "data-sphere-catalog";

  document.body.innerHTML = `
    <div class="catalog-page" ${rootAttr}>
      <div class="sphere-workbench">
        <input id="sphere-filter-search" type="search" value="" />
        <button id="sphere-filter-clear-search" type="button" hidden>Clear</button>
        <input type="radio" name="sphere-tier" value="all" checked />
        <input type="radio" name="sphere-tier" value="basic" />
        <input type="radio" name="sphere-tier" value="advanced" />
        <input type="radio" name="sphere-view" value="full" checked />
        <input type="radio" name="sphere-view" value="compact" />
        <select id="sphere-filter-tag">
          <option value="all">All</option>
          <option value="alpha">Alpha</option>
          <option value="beta">Beta</option>
        </select>
        <select id="sphere-filter-book">
          <option value="all">All</option>
          <option value="book-a">Book A</option>
          <option value="book-b">Book B</option>
        </select>
        <div id="sphere-filter-active-bar" hidden>
          <span id="sphere-filter-status"></span>
          <button id="sphere-filter-reset" type="button">Reset</button>
        </div>
      </div>
      <div class="catalog-body" ${catalogAttr} data-density="full">
        <div id="sphere-filter-empty" hidden>
          <p class="sphere-empty-title">No entries match those filters.</p>
          <p class="sphere-empty-hint">Try clearing your filters.</p>
          <button id="sphere-empty-reset" type="button">Clear filters</button>
        </div>
        <div class="section-group" id="group-one">
          <div class="section-block" id="block-one">
            <button type="button" class="section-heading-toggle" aria-expanded="true" data-cat-id="cat-one">One</button>
            <div class="section-entries" id="cat-one-entries" aria-hidden="false">
              <div class="entry-card-block entry-card--collapsible" id="card-alpha" data-open="true" ${cardAttr} data-entry-tier="basic" data-entry-tags="alpha" data-entry-book="book-a">
                <div class="talent-header entry-card-summary">
                  <span class="talent-name">Alpha Strike</span>
                  <span class="talent-source">Book A</span>
                  <button type="button" class="entry-card-toggle" aria-expanded="true"></button>
                </div>
                <div class="entry-card-body">
                  <div class="entry-description"><p>Blazing kinetic bolt.</p></div>
                  <button type="button" class="entry-copy-btn" data-anchor-copy="card-alpha" data-anchor-name="Alpha Strike"><svg><use href="#ui-link"></use></svg><span class="entry-copy-label">Copy link</span></button>
                  <button type="button" class="entry-copy-btn" data-text-copy="card-alpha" data-anchor-name="Alpha Strike"><svg><use href="#ui-copy"></use></svg><span class="entry-copy-label">Copy text</span></button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="section-group" id="group-two">
          <div class="section-block" id="block-two">
            <button type="button" class="section-heading-toggle" aria-expanded="false" data-cat-id="cat-two">Two</button>
            <div class="section-entries" id="cat-two-entries" aria-hidden="true">
              <div class="entry-card-block entry-card--collapsible" id="card-beta" data-open="false" ${cardAttr} data-entry-tier="advanced" data-entry-tags="beta" data-entry-book="book-b">
                <div class="talent-header entry-card-summary">
                  <span class="talent-name">Beta Shield</span>
                  <span class="talent-source">Book B</span>
                  <button type="button" class="entry-card-toggle" aria-expanded="false"></button>
                </div>
                <div class="entry-card-body" hidden="until-found">
                  <div class="entry-description"><p>Frost ward barrier.</p></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <nav class="toc">
        <div class="toc-group" id="toc-g1">
          <div class="toc-category"><a href="#card-alpha" data-toc-item="card-alpha">Alpha Strike</a></div>
        </div>
        <div class="toc-group" id="toc-g2">
          <div class="toc-category"><a href="#card-beta" data-toc-item="card-beta">Beta Shield</a></div>
        </div>
      </nav>
    </div>
  `;
}

describe("catalogHubClient", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(
      { index: 7, scrollX: 0, scrollY: 42 },
      "",
      "/catalog/",
    );
  });

  afterEach(() => {
    teardownSpherePage();
    vi.useRealTimers();
    localStorage.clear();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("filters generic [data-catalog-card] sections without hiding matching sections", () => {
    mountGenericCatalogFixture("data-catalog-card");
    initializeSpherePage();

    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    vi.useFakeTimers();
    search.value = "kinetic";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS);

    expect(document.getElementById("card-alpha")?.hidden).toBe(false);
    expect(document.getElementById("block-one")?.hidden).toBe(false);
    expect(document.getElementById("group-one")?.hidden).toBe(false);

    expect(document.getElementById("card-beta")?.hidden).toBe(true);
    expect(document.getElementById("block-two")?.hidden).toBe(true);
    expect(document.getElementById("group-two")?.hidden).toBe(true);
    expect(document.getElementById("sphere-filter-status")?.textContent).toBe(
      "1 of 2 entries match",
    );
  });

  it("filters [data-sphere-catalog-card] sections identically and expands matching collapsed sections", () => {
    mountGenericCatalogFixture("data-sphere-catalog-card");
    initializeSpherePage();

    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    vi.useFakeTimers();
    search.value = "frost";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS);

    expect(document.getElementById("card-alpha")?.hidden).toBe(true);
    expect(document.getElementById("block-one")?.hidden).toBe(true);
    expect(document.getElementById("card-beta")?.hidden).toBe(false);
    expect(document.getElementById("block-two")?.hidden).toBe(false);
    expect(
      document
        .querySelector('[data-cat-id="cat-two"]')
        ?.getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("debounces text input and flushes immediately on Enter, Escape, and clear button", () => {
    mountGenericCatalogFixture("data-catalog-card");
    initializeSpherePage();
    vi.useFakeTimers();

    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const clearBtn = document.getElementById(
      "sphere-filter-clear-search",
    ) as HTMLButtonElement;
    const status = document.getElementById(
      "sphere-filter-status",
    ) as HTMLElement;

    search.value = "blaz";
    search.dispatchEvent(new Event("input"));
    // Clear button toggles immediately, but filter pass waits for debounce.
    expect(clearBtn.hidden).toBe(false);
    expect(status.textContent).toBe("");
    expect(document.getElementById("card-beta")?.hidden).toBe(false);

    // Typing again resets the debounce timer.
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS - 20);
    search.value = "frost";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS - 20);
    expect(status.textContent).toBe("");

    // After full debounce window, only the latest query runs.
    vi.advanceTimersByTime(20);
    expect(status.textContent).toBe("1 of 2 entries match");
    expect(document.getElementById("card-beta")?.hidden).toBe(false);
    expect(document.getElementById("card-alpha")?.hidden).toBe(true);

    // Enter flushes immediately without waiting for debounce.
    search.value = "kinetic";
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(document.getElementById("card-alpha")?.hidden).toBe(false);
    expect(document.getElementById("card-beta")?.hidden).toBe(true);

    // Escape clears active query immediately.
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(search.value).toBe("");
    expect(document.getElementById("card-alpha")?.hidden).toBe(false);
    expect(document.getElementById("card-beta")?.hidden).toBe(false);
    expect(clearBtn.hidden).toBe(true);

    // Clear button flushes pending debounced input immediately.
    search.value = "frost";
    search.dispatchEvent(new Event("input"));
    clearBtn.click();
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS * 2);
    expect(search.value).toBe("");
    expect(status.textContent).toBe("");
  });

  it("handles malformed percent-encoded hashes on load and hashchange without throwing or leaking listeners", () => {
    mountGenericCatalogFixture("data-catalog-card");
    window.history.replaceState({ index: 3 }, "", "/catalog/#%E0%A4%A");

    expect(() => initializeSpherePage()).not.toThrow();

    // Triggering a malformed hashchange also does not throw.
    window.history.replaceState({ index: 3 }, "", "/catalog/#%ZZ");
    expect(() => window.dispatchEvent(new Event("hashchange"))).not.toThrow();

    // Verify cleanup was still registered despite malformed initial hash!
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const focusSpy = vi.spyOn(search, "focus");
    teardownSpherePage();

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "/", bubbles: true }),
    );
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("preserves Astro View Transitions history.state on filter URL sync and anchor copy", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const initialState = { index: 42, scrollX: 0, scrollY: 120 };
    window.history.replaceState(initialState, "", "/catalog/");
    mountGenericCatalogFixture("data-catalog-card");
    initializeSpherePage();

    const tierRadio = document.querySelector<HTMLInputElement>(
      'input[name="sphere-tier"][value="basic"]',
    ) as HTMLInputElement;
    tierRadio.checked = true;
    tierRadio.dispatchEvent(new Event("change"));

    expect(window.location.search).toBe("?tier=basic");
    expect(window.history.state).toEqual(initialState);

    const copyBtn = document.querySelector<HTMLButtonElement>(
      '[data-anchor-copy="card-alpha"]',
    ) as HTMLButtonElement;
    copyBtn.click();

    expect(window.location.hash).toBe("#card-alpha");
    expect(window.history.state).toEqual(initialState);
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("does not double-initialize on astro:page-load for the same connected root, and re-initializes after astro:before-swap", async () => {
    mountGenericCatalogFixture("data-catalog-card");
    vi.resetModules();
    await import("@spheres-wiki/core/lib/catalogHubClient");

    const addSpy = vi.spyOn(document, "addEventListener");
    // Same connected root: astro:page-load should be a no-op.
    document.dispatchEvent(new Event("astro:page-load"));
    expect(addSpy).not.toHaveBeenCalled();

    // After astro:before-swap, astro:page-load should initialize fresh listeners.
    document.dispatchEvent(new Event("astro:before-swap"));
    document.dispatchEvent(new Event("astro:page-load"));
    expect(addSpy).toHaveBeenCalled();
  });

  it("clears pending debounce timers and listeners on teardownSpherePage", () => {
    mountGenericCatalogFixture("data-catalog-card");
    initializeSpherePage();
    vi.useFakeTimers();

    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    search.value = "frost";
    search.dispatchEvent(new Event("input"));

    teardownSpherePage();
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS * 2);

    // Debounced filter must not have run after teardown.
    expect(document.getElementById("card-alpha")?.hidden).toBe(false);
    expect(window.location.search).toBe("");

    // Slash shortcut listener must be torn down.
    const focusSpy = vi.spyOn(search, "focus");
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "/", bubbles: true }),
    );
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("re-evaluates preference-hidden cards and avoids redundant localStorage reads per card", () => {
    mountGenericCatalogFixture("data-catalog-card");
    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
    initializeSpherePage();
    const callsAfterInit = getItemSpy.mock.calls.length;

    const alpha = document.getElementById("card-alpha") as HTMLElement;
    alpha.dataset.prefHidden = "true";
    document.dispatchEvent(new Event("spheres:preferences-applied"));

    expect(alpha.hidden).toBe(true);
    expect(getItemSpy.mock.calls.length).toBe(callsAfterInit);

    const beta = document.getElementById("card-beta") as HTMLElement;
    beta.dataset.prefHidden = "true";
    document.dispatchEvent(new Event("spheres:preferences-applied"));

    const empty = document.getElementById("sphere-filter-empty") as HTMLElement;
    const prefsLink = document.getElementById(
      "sphere-empty-prefs",
    ) as HTMLAnchorElement;
    expect(empty.hidden).toBe(false);
    expect(prefsLink.getAttribute("href")).toBe("/preferences/");
    expect(getItemSpy.mock.calls.length).toBe(callsAfterInit);
  });

  it("preserves public helper exports readStateFromUrl, matchesSphereCard, and extractCardCopyText", () => {
    mountGenericCatalogFixture("data-catalog-card");
    const state = readStateFromUrl(
      "?q=Alpha&tier=basic&tag=alpha&book=book-a&view=compact",
      new Set(["all", "basic"]),
      new Set(["all", "alpha"]),
      new Set(["all", "book-a"]),
    );
    const alpha = document.getElementById("card-alpha") as HTMLElement;
    expect(matchesSphereCard(alpha, state)).toBe(true);
    expect(extractCardCopyText(alpha)).toBe(
      "Alpha Strike (Book A)\n\nBlazing kinetic bolt.",
    );
  });
});
