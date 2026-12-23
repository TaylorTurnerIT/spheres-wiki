// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import {
  formatSharedUiCookie,
  readSharedUiCookie,
  SHARED_UI_COOKIE_NAME,
  syncSharedUiCookie,
} from "@spheres-wiki/core/lib/preferencesUi";
import {
  getVisibleFocusableElements,
  trapFocusInContainer,
} from "@spheres-wiki/core/lib/sidebarSemantics";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wikiThemeConfig } from "../../sites/spheres/src/config/wiki.theme.config";

const baseAstroSrc = readFileSync(
  path.resolve(process.cwd(), "packages/core/src/layouts/Base.astro"),
  "utf8",
);

function extractCoreEarlyBootBody(): string {
  const match = baseAstroSrc.match(
    /const coreEarlyBootBody = String\.raw`([\s\S]*?)`;/,
  );
  if (!match) {
    throw new Error("Could not extract coreEarlyBootBody from Base.astro");
  }
  return match[1];
}

function runCoreEarlyBoot(): void {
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
  const script = `(function(){\n${vars}\n${extractCoreEarlyBootBody()}\n})();`;
  new Function(script)();
}

function clearSwUiCookie(): void {
  document.cookie = `${SHARED_UI_COOKIE_NAME}=; Path=/; Max-Age=0`;
}

describe("sw_ui cookie sync and expiry", () => {
  const writtenCookies: string[] = [];
  let cookieStore = "";
  const originalHostname = window.location.hostname;

  beforeEach(() => {
    writtenCookies.length = 0;
    cookieStore = "";
    Object.defineProperty(window.location, "hostname", {
      value: "spheres.wiki",
      configurable: true,
    });
    vi.spyOn(document, "cookie", "get").mockImplementation(() => cookieStore);
    vi.spyOn(document, "cookie", "set").mockImplementation((val: string) => {
      writtenCookies.push(val);
      const pair = val.split(";")[0];
      if (/Max-Age=0/i.test(val)) {
        cookieStore = "";
      } else {
        cookieStore = pair;
      }
    });
  });

  afterEach(() => {
    Object.defineProperty(window.location, "hostname", {
      value: originalHostname,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it("preserves unrelated keys when patch omits them or passes undefined", () => {
    cookieStore = formatSharedUiCookie(
      { theme: "dark-aon", scale: 110, cardView: "compact" },
      null,
    ).split(";")[0];

    syncSharedUiCookie({ scale: 100, theme: undefined }, "spheres.wiki");
    expect(writtenCookies).toHaveLength(1);
    expect(readSharedUiCookie(cookieStore)).toEqual({
      theme: "dark-aon",
      cardView: "compact",
    });
  });

  it("expires sw_ui with Max-Age=0 when all keys revert to defaults", () => {
    cookieStore = formatSharedUiCookie({ scale: 115 }, null).split(";")[0];

    syncSharedUiCookie({ scale: 100 }, "spheres.wiki");
    expect(writtenCookies).toHaveLength(1);
    expect(writtenCookies[0]).toContain(`${SHARED_UI_COOKIE_NAME}=;`);
    expect(writtenCookies[0]).toContain("Max-Age=0");
    expect(writtenCookies[0]).not.toContain("%7B%7D");
    expect(cookieStore).toBe("");
  });

  it("expires malformed sw_ui cookies with Max-Age=0 when reset leaves payload empty", () => {
    cookieStore = `${SHARED_UI_COOKIE_NAME}=not-valid-json`;

    syncSharedUiCookie({ scale: 100, cardView: "full" }, "spheres.wiki");
    expect(writtenCookies).toHaveLength(1);
    expect(writtenCookies[0]).toContain("Max-Age=0");
  });

  it("skips writing document.cookie when payload is empty and no sw_ui cookie exists", () => {
    cookieStore = "";

    syncSharedUiCookie({ scale: 100, cardView: "full" }, "spheres.wiki");
    expect(writtenCookies).toHaveLength(0);
  });
});

describe("Base.astro early boot cookie cache and scroll-restoring fail-safe", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearSwUiCookie();
    document.documentElement.className = "";
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-polarity");
    document.documentElement.removeAttribute("data-contrast");
    document.documentElement.removeAttribute("data-sphere-card-view");
    document.documentElement.style.removeProperty("--content-scale");
    for (const key of [
      "__spheresThemeBootstrapRuntime",
      "__spheresContentScaleRuntime",
      "__spheresSphereCardViewRuntime",
      "__swSrf",
    ]) {
      Reflect.deleteProperty(window, key);
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    clearSwUiCookie();
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.className = "";
  });

  it("reads document.cookie once during initial boot and reads fresh cookie on astro:after-swap", () => {
    let rawCookie = formatSharedUiCookie(
      { theme: "dark-aon", scale: 115, cardView: "compact" },
      null,
    ).split(";")[0];
    const cookieGetter = vi
      .spyOn(document, "cookie", "get")
      .mockImplementation(() => rawCookie);
    cookieGetter.mockClear();

    runCoreEarlyBoot();
    expect(cookieGetter).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.theme).toBe("dark-aon");
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("1.15");
    expect(document.documentElement.dataset.sphereCardView).toBe("compact");

    // Mutate cookie after initial boot and trigger astro:after-swap.
    const nextLightTheme =
      wikiThemeConfig.lightThemes.find(
        (theme) => theme.id !== wikiThemeConfig.defaultLightTheme,
      )?.id ?? wikiThemeConfig.defaultLightTheme;
    rawCookie = formatSharedUiCookie(
      { theme: nextLightTheme, scale: 120, cardView: "full" },
      null,
    ).split(";")[0];
    document.dispatchEvent(new Event("astro:after-swap"));

    expect(cookieGetter.mock.calls.length).toBeGreaterThan(1);
    expect(document.documentElement.dataset.theme).toBe(nextLightTheme);
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("1.2");
    expect(document.documentElement.dataset.sphereCardView).toBeUndefined();
  });

  it("stamps preset and custom theme, scale, and card-view attributes onto event.newDocument on astro:before-swap", () => {
    localStorage.setItem(wikiThemeConfig.storageKey, "dark-night");
    localStorage.setItem("pref:content-scale", "115");
    localStorage.setItem("pref:sphere-card-view", "compact");

    runCoreEarlyBoot();

    const presetDoc = new DOMParser().parseFromString(
      '<!doctype html><html lang="en"><body></body></html>',
      "text/html",
    );
    const presetSwapEvent = Object.assign(new Event("astro:before-swap"), {
      newDocument: presetDoc,
    });
    document.dispatchEvent(presetSwapEvent);

    expect(presetDoc.documentElement.dataset.theme).toBe("dark-night");
    expect(presetDoc.documentElement.dataset.polarity).toBe("dark");
    expect(presetDoc.documentElement.dataset.themeIcon).toBe("night");
    expect(presetDoc.documentElement.dataset.sphereCardView).toBe("compact");
    expect(
      presetDoc.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("1.15");

    // Verify custom dark themes also stamp inline CSS tokens and color-scheme pre-swap.
    const customTokens = Object.fromEntries(
      wikiThemeConfig.tokenKeys.map((key) => [key, "#112233"]),
    );
    localStorage.setItem(wikiThemeConfig.storageKey, "custom");
    localStorage.setItem(
      wikiThemeConfig.customStorageKey,
      JSON.stringify({
        version: 1,
        name: "Test Dark",
        polarity: "dark",
        tokens: customTokens,
      }),
    );

    const customDoc = new DOMParser().parseFromString(
      '<!doctype html><html lang="en"><body></body></html>',
      "text/html",
    );
    const customSwapEvent = Object.assign(new Event("astro:before-swap"), {
      newDocument: customDoc,
    });
    document.dispatchEvent(customSwapEvent);

    expect(customDoc.documentElement.dataset.theme).toBe("custom");
    expect(customDoc.documentElement.dataset.polarity).toBe("dark");
    expect(customDoc.documentElement.style.colorScheme).toBe("dark");
    expect(customDoc.documentElement.style.getPropertyValue("--clr-bg")).toBe(
      "#112233",
    );
    expect(
      customDoc.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("1.15");
  });

  it("treats whitespace-only localStorage theme as unset and falls back to sw_ui cookie", () => {
    localStorage.setItem(wikiThemeConfig.storageKey, "   ");
    vi.spyOn(document, "cookie", "get").mockReturnValue(
      formatSharedUiCookie({ theme: "dark-aon" }, null).split(";")[0],
    );

    runCoreEarlyBoot();
    expect(document.documentElement.dataset.theme).toBe("dark-aon");
  });

  it("removes .scroll-restoring via fail-safe timer if module reveal never runs", () => {
    vi.useFakeTimers();
    sessionStorage.setItem(`scroll-y:${window.location.pathname}`, "420");

    runCoreEarlyBoot();
    expect(
      document.documentElement.classList.contains("scroll-restoring"),
    ).toBe(true);

    vi.advanceTimersByTime(800);
    expect(
      document.documentElement.classList.contains("scroll-restoring"),
    ).toBe(false);
  });

  it("removes .scroll-restoring on error event even before fail-safe timer expires", () => {
    vi.useFakeTimers();
    sessionStorage.setItem(`scroll-y:${window.location.pathname}`, "300");

    runCoreEarlyBoot();
    expect(
      document.documentElement.classList.contains("scroll-restoring"),
    ).toBe(true);

    window.dispatchEvent(new Event("error"));
    expect(
      document.documentElement.classList.contains("scroll-restoring"),
    ).toBe(false);
  });

  it("throttles scroll saves to sessionStorage and flushes captured path before navigation", () => {
    vi.useFakeTimers();
    const scrollModuleMatch = baseAstroSrc.match(
      /(const scrollKey =[\s\S]*?)<\/script>/,
    );
    if (!scrollModuleMatch) {
      throw new Error("Could not extract scroll module script from Base.astro");
    }
    Reflect.deleteProperty(window, "__spheresWikiScrollRuntime");
    const origScrollY = window.scrollY;
    const setItemSpy = vi.spyOn(sessionStorage, "setItem");

    try {
      let currentY = 100;
      const origUrl = window.location.href;
      window.history.replaceState(null, "", "/page-a/");
      Object.defineProperty(window, "scrollY", {
        get: () => currentY,
        configurable: true,
      });

      const runnable = scrollModuleMatch[1]
        .replace(
          "window as typeof window & {\n      [scrollRuntimeKey]?: { save: () => void; flush: () => void };\n    }",
          "window",
        )
        .replace(
          /\s*const TOOLTIP_STUB_SEL =[\s\S]*?let pendingTimer:/,
          "\n      let pendingTimer:",
        )
        .replace(/\(pathname: string, y: number\)/, "(pathname, y)")
        .replace(/: ReturnType<typeof setTimeout> \| null/g, "")
        .replace(/: string \| null/g, "")
        .replace(/: number \| null/g, "")
        .replace(/<HTMLAnchorElement>/g, "")
        .replace(/prefetch\(target\.href\);/g, "");
      new Function(runnable)();

      window.dispatchEvent(new Event("scroll"));
      currentY = 240;
      window.dispatchEvent(new Event("scroll"));
      currentY = 380;
      window.dispatchEvent(new Event("scroll"));
      expect(setItemSpy).not.toHaveBeenCalled();

      // Simulate navigation before throttle timer fires: must flush old path & Y.
      window.history.replaceState(null, "", "/page-b/");
      document.dispatchEvent(new Event("astro:before-preparation"));
      expect(setItemSpy).toHaveBeenCalledTimes(1);
      expect(setItemSpy).toHaveBeenCalledWith("scroll-y:/page-a/", "380");

      // After throttle window passes, no duplicate write happens for /page-b/.
      vi.advanceTimersByTime(300);
      expect(setItemSpy).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem("scroll-y:/page-b/")).toBeNull();
      window.history.replaceState(null, "", origUrl);
    } finally {
      Object.defineProperty(window, "scrollY", {
        value: origScrollY,
        configurable: true,
      });
      Reflect.deleteProperty(window, "__spheresWikiScrollRuntime");
    }
  });
});

describe("sidebarSemantics visible focus trapping", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("excludes hidden, inert, aria-hidden, disabled, hidden-input, and display:none elements", () => {
    document.body.innerHTML = `
      <aside id="sidebar">
        <button id="first">First</button>
        <button id="disabled-btn" disabled>Disabled</button>
        <input id="hidden-input" type="hidden" value="x" />
        <input id="disabled-input" disabled />
        <select id="disabled-select" disabled><option>a</option></select>
        <textarea id="disabled-textarea" disabled></textarea>
        <a id="neg-tabindex" href="/neg" tabindex="-1">Neg</a>
        <div hidden><a id="hidden-ancestor-link" href="/h">Hidden</a></div>
        <div inert><a id="inert-link" href="/i">Inert</a></div>
        <div aria-hidden="true"><a id="aria-hidden-link" href="/a">AriaHidden</a></div>
        <div style="display: none"><a id="display-none-link" href="/d">DisplayNone</a></div>
        <div style="visibility: hidden"><a id="vis-hidden-link" href="/v">VisHidden</a></div>
        <a id="last" href="/last">Last</a>
        <a id="edition-hidden-last" href="/orig" style="display: none">HiddenLast</a>
      </aside>
    `;
    const sidebar = document.getElementById("sidebar") as HTMLElement;
    const ids = getVisibleFocusableElements(sidebar).map((el) => el.id);
    expect(ids).toEqual(["first", "last"]);
  });

  it("wraps Tab and Shift+Tab within visible focusables and handles escaped or empty focus", () => {
    document.body.innerHTML = `
      <button id="outside">Outside</button>
      <aside id="sidebar">
        <button id="first">First</button>
        <a id="middle" href="/mid">Middle</a>
        <a id="last" href="/last">Last</a>
        <a id="hidden-last" href="/orig" hidden>HiddenLast</a>
      </aside>
    `;
    const sidebar = document.getElementById("sidebar") as HTMLElement;
    const first = document.getElementById("first") as HTMLElement;
    const last = document.getElementById("last") as HTMLElement;
    const outside = document.getElementById("outside") as HTMLElement;

    // Tab on last visible element wraps to first (ignoring hidden-last).
    last.focus();
    const tabLast = new KeyboardEvent("keydown", {
      key: "Tab",
      cancelable: true,
    });
    trapFocusInContainer(sidebar, tabLast);
    expect(tabLast.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    // Shift+Tab on first visible element wraps to last visible element.
    const shiftTabFirst = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      cancelable: true,
    });
    trapFocusInContainer(sidebar, shiftTabFirst);
    expect(shiftTabFirst.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    // If activeElement is outside the visible list, Tab brings focus to first.
    outside.focus();
    const tabOutside = new KeyboardEvent("keydown", {
      key: "Tab",
      cancelable: true,
    });
    trapFocusInContainer(sidebar, tabOutside);
    expect(tabOutside.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    // Empty visible focusable set prevents default so Tab cannot escape.
    const empty = document.createElement("aside");
    document.body.append(empty);
    const tabEmpty = new KeyboardEvent("keydown", {
      key: "Tab",
      cancelable: true,
    });
    trapFocusInContainer(empty, tabEmpty);
    expect(tabEmpty.defaultPrevented).toBe(true);
  });

  it("WikiPage.astro uses pageLifecycle, visible focus trap, and open-scoped document Escape", () => {
    const wikiPageSrc = readFileSync(
      path.resolve(process.cwd(), "packages/core/src/layouts/WikiPage.astro"),
      "utf8",
    );
    expect(wikiPageSrc).toContain("mountOncePerPage('core:wiki-sidebar'");
    expect(wikiPageSrc).toContain("getVisibleFocusableElements(sidebarEl)");
    expect(wikiPageSrc).toContain("trapFocusInContainer(sidebarEl, e)");
    expect(wikiPageSrc).toContain(
      "document.addEventListener('keydown', handleOpenKey, { signal: openKeyController.signal })",
    );
    expect(wikiPageSrc).toContain("openKeyController?.abort();");
    expect(wikiPageSrc).not.toContain("sidebarEl.addEventListener('keydown'");
  });
});
