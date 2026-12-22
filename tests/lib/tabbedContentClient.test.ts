// @vitest-environment happy-dom

import {
  initializeTabbedContent,
  teardownTabbedContent,
} from "@spheres-wiki/core/lib/tabbedContentClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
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

describe("tabbedContentClient (#42)", () => {
  beforeEach(() => {
    teardownTabbedContent();
    history.replaceState({}, "", "/power/casting-traditions/");
    document.body.innerHTML = `
      <aside id="article-sidebar"><nav class="article-toc" data-toc="initial"></nav></aside>
      <div class="article-content">
        <div class="tabbed-content" id="trad-tabs" data-initial-tab="rules">
          <nav class="tab-nav" role="tablist">
            <button class="tab active" role="tab" aria-selected="true" tabindex="0" data-tab="rules">Rules</button>
            <button class="tab" role="tab" aria-selected="false" tabindex="-1" data-tab="drawbacks">Drawbacks</button>
            <button class="tab" role="tab" aria-selected="false" tabindex="-1" data-tab="boons">Boons</button>
          </nav>
          <div class="tab-panels">
            <div class="tab-panel active" role="tabpanel" data-tab-panel="rules">
              <template data-toc-template="rules"><nav class="article-toc" data-toc="rules"></nav></template>
              <p>Rules body</p>
            </div>
            <div class="tab-panel" role="tabpanel" hidden data-tab-panel="drawbacks">
              <template data-toc-template="drawbacks"><nav class="article-toc" data-toc="drawbacks"></nav></template>
              <span id="drawback-anchor" data-deferred-anchor-id="drawback-anchor" data-deferred-anchor-tab="drawbacks" hidden></span>
              <template data-tab-content-src="/power/casting-traditions/tabs/drawbacks/"></template>
            </div>
            <div class="tab-panel" role="tabpanel" hidden data-tab-panel="boons">
              <template data-toc-template="boons"><nav class="article-toc" data-toc="boons"></nav></template>
              <template data-tab-content-src="/power/casting-traditions/tabs/boons/"></template>
            </div>
          </div>
        </div>
      </div>
    `;
  });

  afterEach(() => {
    teardownTabbedContent();
    vi.unstubAllGlobals();
  });

  it("keeps the latest selected tab when an earlier deferred fetch resolves late and preserves cached content", async () => {
    const drawbacksFetch = deferred<{
      ok: boolean;
      text: () => Promise<string>;
    }>();
    const fetchMock = vi.fn().mockImplementation((src: string) => {
      if (src.includes("/tabs/drawbacks/")) return drawbacksFetch.promise;
      return Promise.resolve({
        ok: true,
        text: async () => "<div class='loaded-boons'>Boons loaded</div>",
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    const rulesTab =
      document.querySelector<HTMLButtonElement>('[data-tab="rules"]');
    const drawbacksTab = document.querySelector<HTMLButtonElement>(
      '[data-tab="drawbacks"]',
    );
    const rulesPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="rules"]',
    );
    const drawbacksPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="drawbacks"]',
    );
    if (!rulesTab || !drawbacksTab || !rulesPanel || !drawbacksPanel) {
      throw new Error("Missing tab fixture elements");
    }

    // Click slow Drawbacks tab, then switch back to Rules before Drawbacks finishes
    drawbacksTab.click();
    await flush();
    rulesTab.click();
    await flush();

    expect(rulesTab.getAttribute("aria-selected")).toBe("true");
    expect(rulesPanel.hidden).toBe(false);
    expect(location.hash).toBe("#rules");

    // Release delayed Drawbacks response
    drawbacksFetch.resolve({
      ok: true,
      text: async () => "<div class='loaded-drawbacks'>Drawbacks loaded</div>",
    });
    await flush();

    // Active tab, panel, hash, and TOC stay on Rules
    expect(rulesTab.getAttribute("aria-selected")).toBe("true");
    expect(drawbacksTab.getAttribute("aria-selected")).toBe("false");
    expect(rulesPanel.hidden).toBe(false);
    expect(drawbacksPanel.hidden).toBe(true);
    expect(location.hash).toBe("#rules");
    expect(
      document
        .querySelector("#article-sidebar .article-toc")
        ?.getAttribute("data-toc"),
    ).toBe("rules");

    // Drawbacks content was still hydrated and cached; switching back does not refetch
    drawbacksTab.click();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(drawbacksTab.getAttribute("aria-selected")).toBe("true");
    expect(drawbacksPanel.hidden).toBe(false);
    expect(drawbacksPanel.querySelector(".loaded-drawbacks")?.textContent).toBe(
      "Drawbacks loaded",
    );
    expect(location.hash).toBe("#drawbacks");
  });

  it("ignores delayed responses after View Transition teardown", async () => {
    const drawbacksFetch = deferred<{
      ok: boolean;
      text: () => Promise<string>;
    }>();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => drawbacksFetch.promise),
    );

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();
    document
      .querySelector<HTMLButtonElement>('[data-tab="drawbacks"]')
      ?.click();
    await flush();

    document.dispatchEvent(new Event("astro:before-swap"));
    drawbacksFetch.resolve({
      ok: true,
      text: async () => "<div class='loaded-drawbacks'>Late</div>",
    });
    await flush();

    expect(
      document.querySelector<HTMLElement>('[data-tab-panel="drawbacks"]')
        ?.hidden,
    ).toBe(true);
    expect(document.querySelector(".loaded-drawbacks")).toBeNull();
  });

  it("extracts only the data-tab-fragment wrapper from noindex HTML fragment documents (#47)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          '<!doctype html><html><head><meta name="robots" content="noindex, nofollow" /><title>Tab</title></head><body><div data-tab-fragment data-pagefind-ignore><div class="loaded-drawbacks">Scoped body</div></div></body></html>',
      }),
    );

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();
    document
      .querySelector<HTMLButtonElement>('[data-tab="drawbacks"]')
      ?.click();
    await flush();

    const panel = document.querySelector<HTMLElement>(
      '[data-tab-panel="drawbacks"]',
    );
    expect(panel?.querySelector(".loaded-drawbacks")?.textContent).toBe(
      "Scoped body",
    );
    expect(panel?.querySelector("meta")).toBeNull();
    expect(panel?.querySelector("title")).toBeNull();
  });

  it("syncs the mobile TOC container when switching tabs and hides it when a tab has no TOC", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => "<div class='loaded-drawbacks'>Loaded</div>",
      }),
    );

    const container = document.querySelector<HTMLElement>(".tabbed-content");
    const panels = document.querySelector<HTMLElement>(".tab-panels");
    if (!container || !panels) throw new Error("Missing container");

    const mobileToc = document.createElement("details");
    mobileToc.className = "sphere-mobile-toc tabbed-mobile-toc";
    mobileToc.innerHTML =
      '<summary class="sphere-mobile-toc-summary">On this page</summary><nav class="sphere-mobile-toc-body"></nav>';
    container.insertBefore(mobileToc, panels);

    const rulesPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="rules"]',
    );
    const drawbacksPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="drawbacks"]',
    );
    const boonsPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="boons"]',
    );
    if (!rulesPanel || !drawbacksPanel || !boonsPanel) {
      throw new Error("Missing panels");
    }

    rulesPanel.insertAdjacentHTML(
      "afterbegin",
      '<template data-mobile-toc-template="rules"><div><a href="#rules-h" class="sphere-mobile-toc-link">Rules</a></div></template>',
    );
    drawbacksPanel.insertAdjacentHTML(
      "afterbegin",
      '<template data-mobile-toc-template="drawbacks"><div><a href="#drawback-h" class="sphere-mobile-toc-link">Drawback</a></div></template>',
    );
    boonsPanel.insertAdjacentHTML(
      "afterbegin",
      '<template data-mobile-toc-template="boons"></template>',
    );

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    expect(mobileToc.hidden).toBe(false);
    expect(
      mobileToc.querySelector(".sphere-mobile-toc-link")?.textContent,
    ).toBe("Rules");

    document
      .querySelector<HTMLButtonElement>('[data-tab="drawbacks"]')
      ?.click();
    await flush();

    expect(mobileToc.hidden).toBe(false);
    expect(
      mobileToc.querySelector(".sphere-mobile-toc-link")?.textContent,
    ).toBe("Drawback");

    // Clicking a link inside the mobile TOC closes it
    mobileToc.open = true;
    mobileToc
      .querySelector<HTMLAnchorElement>(".sphere-mobile-toc-link")
      ?.click();
    expect(mobileToc.open).toBe(false);

    // Switching to a tab with an empty mobile TOC template hides the mobile TOC
    document.querySelector<HTMLButtonElement>('[data-tab="boons"]')?.click();
    await flush();

    expect(mobileToc.hidden).toBe(true);
    expect(
      mobileToc.querySelector(".sphere-mobile-toc-body")?.childElementCount,
    ).toBe(0);
  });

  it("renders a Retry banner inside the target panel when deferred tab fetch fails and retries cleanly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => "<div class='loaded-drawbacks'>Recovered</div>",
      });
    vi.stubGlobal("fetch", fetchMock);

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    const drawbacksTab = document.querySelector<HTMLButtonElement>(
      '[data-tab="drawbacks"]',
    );
    const drawbacksPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="drawbacks"]',
    );
    drawbacksTab?.click();
    await flush();

    expect(drawbacksPanel?.hidden).toBe(false);
    const retryBtn =
      drawbacksPanel?.querySelector<HTMLButtonElement>("[data-tab-retry]");
    expect(retryBtn).not.toBeNull();
    expect(
      drawbacksPanel?.querySelector('[role="alert"]')?.textContent,
    ).toContain("Unable to load tab content.");

    retryBtn?.click();
    await flush();

    expect(drawbacksPanel?.querySelector('[role="alert"]')).toBeNull();
    expect(
      drawbacksPanel?.querySelector(".loaded-drawbacks")?.textContent,
    ).toBe("Recovered");
  });

  it("switches and hydrates deferred tabs on intra-page anchor clicks and hashchange", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((src: string) => {
        if (src.includes("/tabs/drawbacks/")) {
          return Promise.resolve({
            ok: true,
            text: async () =>
              '<div data-tab-fragment><article id="drawback-anchor">Verbal</article></div>',
          });
        }
        return Promise.resolve({
          ok: true,
          text: async () =>
            '<div data-tab-fragment><article id="boon-anchor">Boon</article></div>',
        });
      }),
    );

    const rulesPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="rules"]',
    );
    rulesPanel?.insertAdjacentHTML(
      "beforeend",
      '<a id="jump-to-drawback" href="#drawback-anchor">Jump</a>',
    );
    const boonsPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="boons"]',
    );
    boonsPanel?.insertAdjacentHTML(
      "afterbegin",
      '<span data-deferred-anchor-id="boon-anchor" data-deferred-anchor-tab="boons" hidden></span>',
    );

    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    document.getElementById("jump-to-drawback")?.click();
    await flush();

    expect(
      document
        .querySelector<HTMLElement>('[data-tab="drawbacks"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(document.getElementById("drawback-anchor")?.textContent).toBe(
      "Verbal",
    );
    expect(location.hash).toBe("#drawback-anchor");

    window.location.hash = "#boon-anchor";
    window.dispatchEvent(new Event("hashchange"));
    await flush();

    expect(
      document
        .querySelector<HTMLElement>('[data-tab="boons"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(document.getElementById("boon-anchor")?.textContent).toBe("Boon");
  });

  it("handles selector-breaking hashes and in-page heading hashes without throwing or corrupting active tab/TOC (#275)", async () => {
    const rulesPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="rules"]',
    );
    rulesPanel?.insertAdjacentHTML(
      "beforeend",
      '<h2 id="casting-basics">Casting Basics</h2>',
    );

    // 1. Selector-breaking characters (`"`, `\`, `]`) in location.hash must not throw
    history.replaceState({}, "", '/power/casting-traditions/#bad"\\]selector');
    expect(() => initializeTabbedContent()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    expect(
      document
        .querySelector<HTMLElement>('[data-tab="rules"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      document
        .querySelector("#article-sidebar .article-toc")
        ?.getAttribute("data-toc"),
    ).toBe("rules");

    // 2. Hash targeting an in-page heading keeps the owning tab slug active (not the heading id)
    teardownTabbedContent();
    history.replaceState({}, "", "/power/casting-traditions/#casting-basics");
    initializeTabbedContent();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await flush();

    expect(
      document
        .querySelector<HTMLElement>('[data-tab="rules"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      document
        .querySelector("#article-sidebar .article-toc")
        ?.getAttribute("data-toc"),
    ).toBe("rules");
  });

  it("resolves deferred anchors from compact JSON map and hydrates lazy TOC templates from tab fragments", async () => {
    teardownTabbedContent();
    let reinitCount = 0;
    const onReinit = () => {
      reinitCount += 1;
    };
    document.addEventListener("article-toc:reinit", onReinit);
    try {
      document.body.innerHTML = `
        <div class="article-layout">
          <div class="content-area">
            <div class="tabbed-content" id="tabs-json" data-initial-tab="rules">
              <nav class="tab-nav">
                <button class="tab active" data-tab="rules" aria-selected="true" tabindex="0">Rules</button>
                <button class="tab" data-tab="boons" aria-selected="false" tabindex="-1">Boons</button>
              </nav>
              <details class="tabbed-mobile-toc">
                <summary>On this page</summary>
                <nav class="sphere-mobile-toc-body"></nav>
              </details>
              <script type="application/json" data-deferred-anchors>{"boons":["boons-heading","wild-surge"]}</script>
              <div class="tab-panels">
                <div class="tab-panel active" data-tab-panel="rules">
                  <template data-toc-template="rules"><nav class="article-toc" data-toc="rules"></nav></template>
                  <template data-mobile-toc-template="rules"><div><a href="#rules-top">Rules</a></div></template>
                  <a id="jump-wild-surge" href="#wild-surge">Wild Surge</a>
                </div>
                <div class="tab-panel" data-tab-panel="boons" hidden>
                  <span id="boons-heading" data-deferred-anchor-placeholder hidden></span>
                  <template data-tab-content-src="/tabs/boons/"></template>
                </div>
              </div>
            </div>
          </div>
          <aside id="article-sidebar"></aside>
        </div>
      `;

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          text: async () => `
            <template data-toc-template="boons"><nav class="article-toc" data-toc="boons"></nav></template>
            <template data-mobile-toc-template="boons"><div><a href="#wild-surge">Wild Surge</a></div></template>
            <div data-tab-fragment><h2 id="boons-heading">Boons</h2><article id="wild-surge">Wild Surge</article></div>
          `,
        }),
      );

      initializeTabbedContent();
      await new Promise((resolve) => setTimeout(resolve, 25));
      await flush();

      document.getElementById("jump-wild-surge")?.click();
      await flush();

      expect(
        document
          .querySelector<HTMLElement>('[data-tab="boons"]')
          ?.getAttribute("aria-selected"),
      ).toBe("true");
      expect(
        document
          .querySelector("#article-sidebar .article-toc")
          ?.getAttribute("data-toc"),
      ).toBe("boons");
      expect(
        document.querySelector(
          ".tabbed-mobile-toc .sphere-mobile-toc-body a[href='#wild-surge']",
        )?.textContent,
      ).toBe("Wild Surge");
      expect(document.querySelectorAll("#boons-heading")).toHaveLength(1);
      expect(reinitCount).toBeGreaterThanOrEqual(2);
    } finally {
      document.removeEventListener("article-toc:reinit", onReinit);
    }
  });

  it("preserves an SSR sidebar ArticleTOC matching the active tab slug and swaps it on tab change", async () => {
    const sidebar = document.getElementById("article-sidebar");
    const ssrToc = sidebar?.querySelector<HTMLElement>(".article-toc");
    if (!ssrToc) throw new Error("Missing sidebar .article-toc fixture");
    ssrToc.dataset.tocTab = "rules";

    let reinitCount = 0;
    const onReinit = () => {
      reinitCount++;
    };
    document.addEventListener("article-toc:reinit", onReinit);

    try {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          text: async () => "<div class='loaded-boons'>Boons</div>",
        }),
      );

      initializeTabbedContent();
      await new Promise((resolve) => setTimeout(resolve, 25));
      await flush();

      expect(document.querySelector("#article-sidebar .article-toc")).toBe(
        ssrToc,
      );
      expect(reinitCount).toBeGreaterThanOrEqual(1);

      document.querySelector<HTMLButtonElement>('[data-tab="boons"]')?.click();
      await flush();

      const swappedToc = document.querySelector<HTMLElement>(
        "#article-sidebar .article-toc",
      );
      expect(swappedToc).not.toBe(ssrToc);
      expect(swappedToc?.getAttribute("data-toc")).toBe("boons");
    } finally {
      document.removeEventListener("article-toc:reinit", onReinit);
    }
  });

  it("blocks cross-origin tab fragment URLs, strips scripts, rebinds deferred filters, and manages aria-busy/focus/events", async () => {
    const crossOriginPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="boons"]',
    );
    const boonsTpl = crossOriginPanel?.querySelector<HTMLTemplateElement>(
      "template[data-tab-content-src]",
    );
    if (boonsTpl) {
      boonsTpl.dataset.tabContentSrc = "https://evil.example/payload.html";
    }

    const drawbacksFetch = deferred<{
      ok: boolean;
      text: () => Promise<string>;
    }>();
    const fetchMock = vi.fn().mockImplementation((src: string) => {
      if (src.includes("/tabs/drawbacks/")) return drawbacksFetch.promise;
      return Promise.resolve({ ok: true, text: async () => "" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const activated: Array<{ slug: string; hydrated: boolean }> = [];
    const onActivated = (e: Event) => {
      const detail = (e as CustomEvent<{ slug: string; hydrated: boolean }>)
        .detail;
      activated.push({ slug: detail.slug, hydrated: detail.hydrated });
    };
    document.addEventListener("tab:activated", onActivated);

    try {
      initializeTabbedContent();
      await new Promise((resolve) => setTimeout(resolve, 25));
      await flush();

      // 1. Cross-origin tab fetch is blocked without calling fetch, shows error banner, and focuses Retry.
      const boonsTab =
        document.querySelector<HTMLButtonElement>('[data-tab="boons"]');
      boonsTab?.click();
      await flush();
      expect(fetchMock).not.toHaveBeenCalled();
      const retryBtn =
        crossOriginPanel?.querySelector<HTMLButtonElement>("[data-tab-retry]");
      expect(retryBtn).not.toBeNull();
      expect(document.activeElement).toBe(retryBtn);
      expect(crossOriginPanel?.hasAttribute("aria-busy")).toBe(false);

      // 2. Deferred tab sets aria-busy during fetch, strips <script>, and rebinds [data-sphere-feat-filter].
      const drawbacksTab = document.querySelector<HTMLButtonElement>(
        '[data-tab="drawbacks"]',
      );
      const drawbacksPanel = document.querySelector<HTMLElement>(
        '[data-tab-panel="drawbacks"]',
      );
      drawbacksTab?.click();
      await flush();
      expect(drawbacksPanel?.getAttribute("aria-busy")).toBe("true");

      drawbacksFetch.resolve({
        ok: true,
        text: async () =>
          "<div data-tab-fragment>" +
          "<script>window.__tabScriptRan = true;</script>" +
          '<select data-sphere-feat-filter><option value="all">All</option><option value="alt">Alt</option></select>' +
          '<div class="entry-card-scope" data-filter-key="alt">Alt Card</div>' +
          '<div class="entry-card-scope" data-filter-key="war">War Card</div>' +
          "</div>",
      });
      await flush();

      expect(drawbacksPanel?.hasAttribute("aria-busy")).toBe(false);
      expect(drawbacksPanel?.querySelector("script")).toBeNull();
      expect(
        (window as unknown as { __tabScriptRan?: boolean }).__tabScriptRan,
      ).toBeUndefined();

      const select = drawbacksPanel?.querySelector<HTMLSelectElement>(
        "[data-sphere-feat-filter]",
      );
      expect(select).not.toBeNull();
      if (select) {
        select.value = "alt";
        select.dispatchEvent(new Event("change"));
      }
      const warCard = drawbacksPanel?.querySelector<HTMLElement>(
        '[data-filter-key="war"]',
      );
      const altCard = drawbacksPanel?.querySelector<HTMLElement>(
        '[data-filter-key="alt"]',
      );
      expect(warCard?.hidden).toBe(true);
      expect(altCard?.hidden).toBe(false);

      expect(activated.some((a) => a.slug === "drawbacks" && a.hydrated)).toBe(
        true,
      );
    } finally {
      document.removeEventListener("tab:activated", onActivated);
      errorSpy.mockRestore();
    }
  });

  it("does not scroll to a stale initial hash when retrying a failed manual tab click", async () => {
    const rulesPanel = document.querySelector<HTMLElement>(
      '[data-tab-panel="rules"]',
    );
    const staleAnchor = document.createElement("h2");
    staleAnchor.id = "stale-heading";
    const scrollSpy = vi.fn();
    staleAnchor.scrollIntoView = scrollSpy;
    rulesPanel?.appendChild(staleAnchor);

    history.replaceState({}, "", "/power/casting-traditions/#stale-heading");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => "" })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => "<div data-tab-fragment><p>Loaded</p></div>",
      });
    vi.stubGlobal("fetch", fetchMock);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      initializeTabbedContent();
      await new Promise((resolve) => setTimeout(resolve, 25));
      await flush();
      scrollSpy.mockClear();

      document
        .querySelector<HTMLButtonElement>('[data-tab="drawbacks"]')
        ?.click();
      await flush();
      document.querySelector<HTMLButtonElement>("[data-tab-retry]")?.click();
      await flush();

      expect(scrollSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
