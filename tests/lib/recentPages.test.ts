// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import { UI_PREF_KEYS } from "@spheres-wiki/core/lib/preferencesUi";
import {
  attachRecentJumpStrip,
  syncRecentJumpStrip,
} from "@spheres-wiki/core/lib/recentJumpStrip";
import {
  addVisit,
  clearRecent,
  clearRecentInStorage,
  extractPageVisitMetadata,
  getMaxVisibleRecentPages,
  getVisibleRecentPages,
  isTrackableRecentPath,
  MAX_RECENT_PAGES,
  normalizeRecentPath,
  RECENT_PAGES_CHANGED_EVENT,
  RECENT_PAGES_STORAGE_KEY,
  type RecentPageItem,
  readRecentPages,
  recordCurrentPageVisit,
  recordVisitInStorage,
  togglePin,
  togglePinInStorage,
  writeRecentPages,
} from "@spheres-wiki/core/lib/recentPages";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "../../sites/spheres/src/spheres/searchConfig";

describe("recentPages persistence and slicing", () => {
  beforeEach(() => {
    registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);
    localStorage.clear();
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("normalizes paths and filters non-trackable routes", () => {
    expect(normalizeRecentPath("/power/alteration")).toBe("/power/alteration/");
    expect(normalizeRecentPath("might//athletics/?q=1#top")).toBe(
      "/might/athletics/",
    );
    expect(normalizeRecentPath("/404.html")).toBe("/404.html");

    expect(isTrackableRecentPath("/")).toBe(false);
    expect(isTrackableRecentPath("/search/")).toBe(false);
    expect(isTrackableRecentPath("/search")).toBe(false);
    expect(isTrackableRecentPath("/404.html")).toBe(false);
    expect(isTrackableRecentPath("/import-queue/")).toBe(false);
    expect(
      isTrackableRecentPath("/power/casting-traditions/tabs/drawbacks/"),
    ).toBe(false);

    expect(isTrackableRecentPath("/power/")).toBe(true);
    expect(isTrackableRecentPath("/power/alteration/")).toBe(true);
    expect(isTrackableRecentPath("/feats/")).toBe(true);
    expect(isTrackableRecentPath("/wiki/search/", "/wiki/")).toBe(false);
    expect(isTrackableRecentPath("/wiki/power/alteration/", "/wiki/")).toBe(
      true,
    );
  });

  it("deduplicates visits, preserves pin status, sorts pinned first, and caps at 12", () => {
    let items: RecentPageItem[] = [];
    for (let i = 1; i <= 14; i += 1) {
      items = addVisit(items, {
        path: `/power/sphere-${i}/`,
        title: `Sphere ${i}`,
        system: "power",
        cssKey: "power",
        kind: "sphere",
        visitedAt: i * 1000,
      });
    }

    expect(items).toHaveLength(MAX_RECENT_PAGES);
    expect(items[0].path).toBe("/power/sphere-14/");
    expect(items[MAX_RECENT_PAGES - 1].path).toBe("/power/sphere-3/");

    // Pin sphere-3 (the oldest surviving item) and verify it moves first and survives newer visits
    items = togglePin(items, "/power/sphere-3/");
    expect(items[0].path).toBe("/power/sphere-3/");
    expect(items[0].pinned).toBe(true);

    items = addVisit(items, {
      path: "/might/athletics/",
      title: "Athletics",
      system: "might",
      cssKey: "might",
      kind: "sphere",
      visitedAt: 20_000,
    });
    expect(items).toHaveLength(MAX_RECENT_PAGES);
    expect(items[0].path).toBe("/power/sphere-3/");
    expect(items[1].path).toBe("/might/athletics/");

    // Revisiting a pinned item refreshes metadata and preserves pinned: true
    items = addVisit(items, {
      path: "/power/sphere-3",
      title: "Sphere 3 Updated",
      system: "power",
      cssKey: "power",
      kind: "sphere",
      visitedAt: 25_000,
    });
    expect(items[0].pinned).toBe(true);
    expect(items[0].title).toBe("Sphere 3 Updated");
    expect(items.filter((i) => i.path === "/power/sphere-3/")).toHaveLength(1);
  });

  it("toggles pins and clears history", () => {
    let items: RecentPageItem[] = [
      {
        path: "/power/alteration/",
        title: "Alteration",
        pinned: false,
        visitedAt: 200,
      },
      {
        path: "/champions/classes/sage/",
        title: "Sage",
        system: "champions",
        cssKey: "champ",
        kind: "class",
        pinned: false,
        visitedAt: 100,
      },
    ];

    items = togglePin(items, "/champions/classes/sage/");
    expect(items[0].path).toBe("/champions/classes/sage/");
    expect(items[0].pinned).toBe(true);

    expect(clearRecent(items, { keepPinned: true })).toHaveLength(1);
    expect(clearRecent(items)).toEqual([]);
  });

  it("slices visible items by viewport width and handles 0 or m < N items", () => {
    expect(getMaxVisibleRecentPages(1440)).toBe(6);
    expect(getMaxVisibleRecentPages(1024)).toBe(6);
    expect(getMaxVisibleRecentPages(768)).toBe(4);
    expect(getMaxVisibleRecentPages(640)).toBe(4);
    expect(getMaxVisibleRecentPages(390)).toBe(2);
    expect(getMaxVisibleRecentPages(360)).toBe(2);

    // 0 visited pages -> empty
    expect(getVisibleRecentPages([], 1280)).toEqual([]);

    // 2 visited pages (m < N on desktop/tablet) -> renders m items
    const twoItems: RecentPageItem[] = [
      {
        path: "/power/alteration/",
        title: "Alteration",
        pinned: false,
        visitedAt: 200,
      },
      {
        path: "/might/berserker/",
        title: "Berserker",
        pinned: false,
        visitedAt: 100,
      },
    ];
    expect(getVisibleRecentPages(twoItems, 1280)).toHaveLength(2);
    expect(getVisibleRecentPages(twoItems, 768)).toHaveLength(2);
    expect(getVisibleRecentPages(twoItems, 390)).toHaveLength(2);

    // 8 visited pages -> 6 desktop, 4 tablet, 2 mobile
    const eightItems = Array.from({ length: 8 }, (_, idx) => ({
      path: `/power/item-${idx}/`,
      title: `Item ${idx}`,
      pinned: idx === 7,
      visitedAt: idx * 100,
    }));
    const desktopVisible = getVisibleRecentPages(eightItems, 1280);
    expect(desktopVisible).toHaveLength(6);
    expect(desktopVisible[0].path).toBe("/power/item-7/");
    expect(getVisibleRecentPages(eightItems, 800)).toHaveLength(4);
    expect(getVisibleRecentPages(eightItems, 390)).toHaveLength(2);
  });

  it("reads/writes localStorage safely, removes key on clear, and dispatches change events", () => {
    const changeListener = vi.fn();
    document.addEventListener(RECENT_PAGES_CHANGED_EVENT, changeListener);

    localStorage.setItem(RECENT_PAGES_STORAGE_KEY, "{not valid json");
    expect(readRecentPages()).toEqual([]);

    recordVisitInStorage({
      path: "/power/alteration/",
      title: "Alteration",
      system: "power",
      cssKey: "power",
      kind: "sphere",
      visitedAt: 1000,
    });
    expect(readRecentPages()).toHaveLength(1);
    expect(changeListener).toHaveBeenCalledTimes(1);

    togglePinInStorage("/power/alteration/");
    expect(readRecentPages()[0].pinned).toBe(true);

    clearRecentInStorage();
    expect(localStorage.getItem(RECENT_PAGES_STORAGE_KEY)).toBeNull();
    expect(readRecentPages()).toEqual([]);

    writeRecentPages([]);
    expect(localStorage.getItem(RECENT_PAGES_STORAGE_KEY)).toBeNull();
    document.removeEventListener(RECENT_PAGES_CHANGED_EVENT, changeListener);
  });

  it("extracts metadata from DOM for content/hub pages and skips noindex/excluded pages", () => {
    document.body.innerHTML = `
      <div class="content-area" data-system="champions">
        <span data-pagefind-meta="title:Sage" hidden></span>
        <span data-pagefind-meta="type:class" hidden></span>
        <h1 class="page-title champ">Sage</h1>
      </div>
    `;
    const sageVisit = extractPageVisitMetadata(
      document,
      "/champions/classes/sage/",
      SPHERES_SEARCH_CLIENT_CONFIG,
    );
    expect(sageVisit).toEqual({
      path: "/champions/classes/sage/",
      title: "Sage",
      system: "champions",
      cssKey: "champ",
      kind: "class",
    });

    // noindex pages (like 404) are skipped
    document.head.innerHTML =
      '<meta name="robots" content="noindex, follow" />';
    expect(
      extractPageVisitMetadata(
        document,
        "/404.html",
        SPHERES_SEARCH_CLIENT_CONFIG,
      ),
    ).toBeNull();

    // Hub page without PagefindMetadata infers hub/system kind
    document.head.innerHTML = "";
    document.body.innerHTML = `
      <div class="content-area">
        <h1 class="page-title">Feats</h1>
      </div>
    `;
    expect(
      extractPageVisitMetadata(
        document,
        "/feats/",
        SPHERES_SEARCH_CLIENT_CONFIG,
      ),
    ).toEqual({
      path: "/feats/",
      title: "Feats",
      kind: "hub",
    });

    // recordCurrentPageVisit integrates with document/location
    window.history.replaceState({}, "", "/power/alteration/");
    document.body.innerHTML = `
      <div class="content-area" data-system="power">
        <span data-pagefind-meta="title:Alteration" hidden></span>
        <span data-pagefind-meta="type:sphere" hidden></span>
        <h1 class="page-title power">Alteration</h1>
      </div>
    `;
    const stored = recordCurrentPageVisit(SPHERES_SEARCH_CLIENT_CONFIG);
    expect(stored?.[0]?.path).toBe("/power/alteration/");
    expect(stored?.[0]?.kind).toBe("sphere");
  });

  it("mounts RecentJumpStrip hidden when empty and syncs chips across breakpoints and updates", () => {
    document.body.innerHTML = `<nav id="hero-recent-jump" class="recent-jump-strip" hidden></nav>`;
    const strip = document.getElementById("hero-recent-jump") as HTMLElement;
    const controller = new AbortController();

    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 1280,
    });

    attachRecentJumpStrip(
      strip,
      controller.signal,
      SPHERES_SEARCH_CLIENT_CONFIG,
    );
    expect(strip.hidden).toBe(true);
    expect(strip.innerHTML).toBe("");

    // Add 2 visits -> m < N renders 2 chips
    recordVisitInStorage({
      path: "/power/alteration/",
      title: "Alteration",
      system: "power",
      cssKey: "power",
      kind: "sphere",
      visitedAt: 100,
    });
    recordVisitInStorage({
      path: "/champions/classes/sage/",
      title: "Sage",
      system: "champions",
      cssKey: "champ",
      kind: "class",
      visitedAt: 200,
    });
    expect(strip.hidden).toBe(false);
    expect(strip.querySelectorAll(".recent-jump-chip")).toHaveLength(2);
    expect(
      strip
        .querySelector('.recent-jump-chip[data-system="champions"]')
        ?.classList.contains("champ"),
    ).toBe(true);

    // Add 5 more visits (total 7) -> desktop shows 6, resize to mobile shows 2
    for (let i = 0; i < 5; i += 1) {
      recordVisitInStorage({
        path: `/might/talent-${i}/`,
        title: `Talent ${i}`,
        system: "might",
        cssKey: "might",
        kind: "talent",
        visitedAt: 300 + i,
      });
    }
    expect(strip.querySelectorAll(".recent-jump-chip")).toHaveLength(6);

    window.innerWidth = 390;
    window.dispatchEvent(new Event("resize"));
    expect(strip.querySelectorAll(".recent-jump-chip")).toHaveLength(2);

    // Sync directly for tablet width (4)
    syncRecentJumpStrip(strip, SPHERES_SEARCH_CLIENT_CONFIG, 768);
    expect(strip.querySelectorAll(".recent-jump-chip")).toHaveLength(4);

    // Clicking the hover/focus broom Clear button at the end of the list clears history and hides the strip
    expect(strip.querySelector(".recent-jump-dot")).toBeNull();
    expect(strip.querySelector(".recent-jump-head")).toBeNull();
    expect(strip.querySelector(".recent-jump-label")).toBeNull();
    expect(strip.querySelector(".recent-jump-kind")).toBeNull();
    const list = strip.querySelector(".recent-jump-list");
    const clearBtn = strip.querySelector<HTMLButtonElement>(
      "[data-recent-jump-clear]",
    );
    expect(clearBtn).not.toBeNull();
    expect(list?.lastElementChild).toBe(clearBtn);
    expect(clearBtn?.querySelector('use[href="#ui-broom"]')).not.toBeNull();
    clearBtn?.click();
    expect(localStorage.getItem(RECENT_PAGES_STORAGE_KEY)).toBeNull();
    expect(strip.hidden).toBe(true);
    expect(strip.innerHTML).toBe("");

    controller.abort();
  });

  it("hides RecentJumpStrip when pref:show-recent-history is false and restores it when re-enabled", () => {
    document.body.innerHTML = `<nav id="hero-recent-jump" class="recent-jump-strip" hidden></nav>`;
    const strip = document.getElementById("hero-recent-jump") as HTMLElement;
    const controller = new AbortController();

    recordVisitInStorage({
      path: "/power/alteration/",
      title: "Alteration",
      system: "power",
      cssKey: "power",
      kind: "sphere",
      visitedAt: 100,
    });

    localStorage.setItem(UI_PREF_KEYS.showRecentHistory, "false");
    attachRecentJumpStrip(
      strip,
      controller.signal,
      SPHERES_SEARCH_CLIENT_CONFIG,
    );
    expect(strip.hidden).toBe(true);
    expect(strip.innerHTML).toBe("");

    // Recording another visit while disabled still keeps the strip hidden
    recordVisitInStorage({
      path: "/might/athletics/",
      title: "Athletics",
      system: "might",
      cssKey: "might",
      kind: "sphere",
      visitedAt: 200,
    });
    expect(strip.hidden).toBe(true);
    expect(strip.innerHTML).toBe("");

    // Re-enabling the preference reveals the stored recent pages immediately on change event
    localStorage.removeItem(UI_PREF_KEYS.showRecentHistory);
    document.dispatchEvent(new CustomEvent(RECENT_PAGES_CHANGED_EVENT));
    expect(strip.hidden).toBe(false);
    expect(strip.querySelectorAll(".recent-jump-chip")).toHaveLength(2);

    controller.abort();
  });

  it("fades RecentJumpStrip in via rAF and fades out before hiding when animated", () => {
    document.body.innerHTML = `<nav id="hero-recent-jump" class="recent-jump-strip recent-jump-strip--hero" hidden></nav>`;
    const strip = document.getElementById("hero-recent-jump") as HTMLElement;
    const controller = new AbortController();

    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const realGetComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      if (el === strip) {
        return {
          transitionDuration: "0.28s, 0.28s",
        } as unknown as CSSStyleDeclaration;
      }
      return realGetComputedStyle(el);
    });

    recordVisitInStorage({
      path: "/power/alteration/",
      title: "Alteration",
      system: "power",
      cssKey: "power",
      kind: "sphere",
      visitedAt: 100,
    });

    attachRecentJumpStrip(
      strip,
      controller.signal,
      SPHERES_SEARCH_CLIENT_CONFIG,
    );
    expect(strip.hidden).toBe(false);
    expect(strip.classList.contains("is-visible")).toBe(false);

    // Double rAF completes fade-in
    rafQueue.shift()?.(0);
    expect(strip.classList.contains("is-visible")).toBe(false);
    rafQueue.shift()?.(16);
    expect(strip.classList.contains("is-visible")).toBe(true);

    // Clearing initiates fade-out while keeping chips in DOM until transitionend
    clearRecentInStorage();
    expect(strip.hidden).toBe(false);
    expect(strip.dataset.fadingOut).toBe("true");
    expect(strip.classList.contains("is-visible")).toBe(false);
    expect(strip.querySelectorAll(".recent-jump-chip")).toHaveLength(1);

    const endEvent = new Event("transitionend");
    Object.defineProperty(endEvent, "propertyName", { value: "opacity" });
    strip.dispatchEvent(endEvent);
    expect(strip.hidden).toBe(true);
    expect(strip.innerHTML).toBe("");
    expect(strip.dataset.fadingOut).toBeUndefined();

    controller.abort();
  });

  it("trims trailing hero chips so the strip stays within the search bar width", () => {
    document.body.innerHTML = `
      <div class="hero-section">
        <div class="hero-search-wrap" id="hero-search"></div>
        <nav id="hero-recent-jump" class="recent-jump-strip recent-jump-strip--hero" hidden></nav>
      </div>
    `;
    const searchWrap = document.getElementById("hero-search") as HTMLElement;
    const strip = document.getElementById("hero-recent-jump") as HTMLElement;
    Object.defineProperty(searchWrap, "clientWidth", {
      configurable: true,
      value: 620,
    });

    const realGetComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      if (el === strip) {
        return {
          paddingLeft: "32px",
          paddingRight: "32px",
          maxWidth: "620px",
          transitionDuration: "0s",
        } as unknown as CSSStyleDeclaration;
      }
      if (
        el instanceof HTMLElement &&
        el.classList.contains("recent-jump-list")
      ) {
        return {
          flexWrap: "nowrap",
          columnGap: "8px",
          gap: "8px",
        } as unknown as CSSStyleDeclaration;
      }
      return realGetComputedStyle(el);
    });

    for (let i = 1; i <= 6; i += 1) {
      recordVisitInStorage({
        path: `/power/sphere-${i}/`,
        title: `Sphere Long Name ${i}`,
        system: "power",
        cssKey: "power",
        kind: "sphere",
        visitedAt: i * 100,
      });
    }

    // Each chip measures 150px wide; 3 chips + 2 gaps (466px) fit in 556px, 4th (624px) overflows
    const origGetRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains("recent-jump-chip")) {
          return { width: 150 } as DOMRect;
        }
        return origGetRect.call(this);
      },
    );

    syncRecentJumpStrip(strip, SPHERES_SEARCH_CLIENT_CONFIG, 1280);
    const remaining = strip.querySelectorAll(".recent-jump-chip");
    expect(remaining).toHaveLength(3);
    expect(remaining[0].textContent).toContain("Sphere Long Name 6");
    expect(remaining[2].textContent).toContain("Sphere Long Name 4");
    expect(strip.querySelector("[data-recent-jump-clear]")).not.toBeNull();
  });

  it("documents spheres-wiki-recent-pages in privacy.md", () => {
    const privacyMd = readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/content/__built-in__/articles/privacy.md",
      ),
      "utf8",
    );
    expect(privacyMd).toContain("spheres-wiki-recent-pages");
    expect(privacyMd).toContain("Clear");
  });
});
