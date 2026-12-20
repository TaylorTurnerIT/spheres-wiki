/**
 * Client controller for `TabbedContent.astro`: manages tab selection,
 * keyboard navigation, deferred fragment hydration, sidebar TOC swapping,
 * and View Transition teardown.
 */

import { getClientEntryPolicy } from "../contracts/entryPolicy";

let cleanupTabsPage = () => {};
let initializedContainers: HTMLElement[] = [];
let activeTabsController: AbortController | null = null;

const deferredAnchorIndexCache = new WeakMap<
  HTMLElement,
  Map<string, string>
>();

function getDeferredAnchorIndex(container: HTMLElement): Map<string, string> {
  const cached = deferredAnchorIndexCache.get(container);
  if (cached) return cached;
  const index = new Map<string, string>();
  const script = container.querySelector<HTMLScriptElement>(
    'script[type="application/json"][data-deferred-anchors]',
  );
  if (script?.textContent) {
    try {
      const parsed = JSON.parse(script.textContent) as Record<string, unknown>;
      for (const [tabSlug, ids] of Object.entries(parsed)) {
        if (!Array.isArray(ids)) continue;
        for (const id of ids) {
          if (typeof id === "string" && !index.has(id)) {
            index.set(id, tabSlug);
          }
        }
      }
    } catch {
      // Ignore malformed deferred anchor JSON; fallback selectors still run.
    }
  }
  deferredAnchorIndexCache.set(container, index);
  return index;
}

function parseTabFragment(html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const fragmentRoot = parsed.querySelector("[data-tab-fragment]");
  const tocTemplates = Array.from(
    parsed.querySelectorAll<HTMLTemplateElement>(
      "template[data-toc-template], template[data-mobile-toc-template]",
    ),
  );
  const parts: string[] = [];
  for (const tpl of tocTemplates) {
    if (!fragmentRoot?.contains(tpl)) {
      parts.push(tpl.outerHTML);
    }
  }
  parts.push(fragmentRoot ? fragmentRoot.outerHTML : html);
  return document.createRange().createContextualFragment(parts.join(""));
}

function createTabHydrator(signal: AbortSignal) {
  const contentLoads = new WeakMap<HTMLElement, Promise<void>>();

  return function hydrateTabContent(targetPanel: HTMLElement): Promise<void> {
    const existingLoad = contentLoads.get(targetPanel);
    if (existingLoad) return existingLoad;

    const contentTemplate = targetPanel.querySelector<HTMLTemplateElement>(
      "template[data-tab-content], template[data-tab-content-src]",
    );
    if (!contentTemplate) return Promise.resolve();

    const source = contentTemplate.dataset.tabContentSrc;
    if (!source) {
      targetPanel.appendChild(contentTemplate.content.cloneNode(true));
      contentTemplate.remove();
      getClientEntryPolicy().applyDomFilters();
      return Promise.resolve();
    }

    const load = fetch(source, { signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Tab content request failed: ${response.status}`);
        }
        return response.text();
      })
      .then((html) => {
        if (signal.aborted) return;
        targetPanel.appendChild(parseTabFragment(html));
        for (const anchor of targetPanel.querySelectorAll<HTMLElement>(
          "[data-deferred-anchor-id], [data-deferred-anchor-placeholder]",
        )) {
          anchor.remove();
        }
        contentTemplate.remove();
        getClientEntryPolicy().applyDomFilters();
      })
      .catch((error) => {
        contentLoads.delete(targetPanel);
        throw error;
      });
    contentLoads.set(targetPanel, load);
    return load;
  };
}

function findTabPanel(
  container: HTMLElement,
  slug: string,
): HTMLElement | undefined {
  return Array.from(
    container.querySelectorAll<HTMLElement>("[data-tab-panel]"),
  ).find((panel) => panel.dataset.tabPanel === slug);
}

function findTocTemplate(
  container: HTMLElement,
  slug: string,
): HTMLTemplateElement | undefined {
  return Array.from(
    container.querySelectorAll<HTMLTemplateElement>(
      "template[data-toc-template]",
    ),
  ).find((tpl) => tpl.dataset.tocTemplate === slug);
}

function findMobileTocTemplate(
  container: HTMLElement,
  slug: string,
): HTMLTemplateElement | undefined {
  return Array.from(
    container.querySelectorAll<HTMLTemplateElement>(
      "template[data-mobile-toc-template]",
    ),
  ).find((tpl) => tpl.dataset.mobileTocTemplate === slug);
}

function bindSidebarClearance(
  container: HTMLElement,
  sidebar: HTMLElement | null,
  signal: AbortSignal,
  animationFrames: number[],
  timers: ReturnType<typeof setTimeout>[],
): void {
  if (!sidebar) return;
  const tabNav = container.querySelector<HTMLElement>(".tab-nav");
  if (!tabNav) return;

  const updateSidebarClearance = () => {
    const layout = sidebar.closest(".article-layout");
    if (!layout) return;
    const layoutTop = layout.getBoundingClientRect().top;
    const navBottom = tabNav.getBoundingClientRect().bottom;
    const clearance = Math.max(0, navBottom - layoutTop);
    sidebar.style.setProperty("--tab-nav-clearance", `${clearance + 24}px`);
  };

  updateSidebarClearance();
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(updateSidebarClearance);
    observer.observe(tabNav);
    signal.addEventListener("abort", () => observer.disconnect(), {
      once: true,
    });
  } else {
    window.addEventListener("resize", updateSidebarClearance, { signal });
  }
  animationFrames.push(requestAnimationFrame(updateSidebarClearance));
  timers.push(setTimeout(updateSidebarClearance, 100));
}

function updateMobileTocForTab(container: HTMLElement, slug: string): void {
  const mobileToc =
    container.querySelector<HTMLDetailsElement>(".tabbed-mobile-toc");
  if (!mobileToc) return;

  const mobileTemplate = findMobileTocTemplate(container, slug);
  const mobileBody = mobileToc.querySelector<HTMLElement>(
    ".sphere-mobile-toc-body",
  );
  if (mobileTemplate && mobileBody) {
    mobileBody.replaceChildren(mobileTemplate.content.cloneNode(true));
    mobileToc.hidden = mobileBody.childElementCount === 0;
  } else {
    mobileBody?.replaceChildren();
    mobileToc.hidden = true;
  }
  mobileToc.open = false;
}

function clearTabLoadError(targetPanel: HTMLElement): void {
  targetPanel.querySelector(".tab-load-error")?.remove();
}

function renderTabLoadError(
  targetPanel: HTMLElement,
  signal: AbortSignal,
  onRetry: () => void,
): void {
  clearTabLoadError(targetPanel);
  const banner = document.createElement("div");
  banner.className = "tab-load-error";
  banner.setAttribute("role", "alert");
  const msg = document.createElement("span");
  msg.textContent = "Unable to load tab content.";
  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.className = "btn";
  retryBtn.dataset.tabRetry = "true";
  retryBtn.textContent = "Retry";
  retryBtn.addEventListener(
    "click",
    () => {
      banner.remove();
      onRetry();
    },
    { once: true, signal },
  );
  banner.append(msg, retryBtn);
  targetPanel.appendChild(banner);
}

function syncMobileTocPreferenceVisibility(container: HTMLElement): void {
  const mobileToc =
    container.querySelector<HTMLDetailsElement>(".tabbed-mobile-toc");
  if (!mobileToc) return;
  mobileToc
    .querySelectorAll<HTMLAnchorElement>('.sphere-mobile-toc-body a[href^="#"]')
    .forEach((link) => {
      const id = link.getAttribute("href")?.slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      const hidden = Boolean(
        target?.closest<HTMLElement>("[data-pref-hidden='true']"),
      );
      link.hidden = hidden;
    });
}

function updateSidebarForTab(
  container: HTMLElement,
  sidebar: HTMLElement | null,
  slug: string,
): void {
  if (sidebar) {
    const oldToc = sidebar.querySelector<HTMLElement>(".article-toc");
    if (oldToc && oldToc.dataset.tocTab === slug) {
      document.dispatchEvent(new CustomEvent("article-toc:reinit"));
    } else {
      if (oldToc) oldToc.remove();

      const template = findTocTemplate(container, slug);
      if (template) {
        sidebar.prepend(template.content.cloneNode(true));
        document.dispatchEvent(new CustomEvent("article-toc:reinit"));
      }
    }
  }

  updateMobileTocForTab(container, slug);

  const activePanel = findTabPanel(container, slug);
  const isBuilder = activePanel?.dataset.tabBuilder === "true";
  const bookCard = sidebar?.querySelector<HTMLElement>(".store-card");
  if (bookCard) {
    bookCard.style.display = isBuilder ? "none" : "";
  }
  const contentArea =
    container.closest(".content-area") ?? container.closest(".article-content");
  if (contentArea) {
    contentArea.classList.toggle("builder-active", isBuilder);
  }
  getClientEntryPolicy().applyDomFilters();
  syncMobileTocPreferenceVisibility(container);
}

function bindSphereFilters(container: HTMLElement, signal: AbortSignal): void {
  container
    .querySelectorAll<HTMLSelectElement>("[data-sphere-feat-filter]")
    .forEach((select) => {
      const panel = select.closest(".tab-panel");
      if (!panel) return;
      const cards = [
        ...panel.querySelectorAll<HTMLElement>(
          ".entry-card-scope[data-filter-key]",
        ),
      ];
      const applyFilter = () => {
        for (const card of cards) {
          const filterHidden =
            select.value !== "all" && card.dataset.filterKey !== select.value;
          card.dataset.filterHidden = String(filterHidden);
          card.hidden = card.dataset.prefHidden === "true" || filterHidden;
        }
      };
      select.addEventListener("change", applyFilter, { signal });
      applyFilter();
    });
}

function resolveTargetTabForAnchor(
  container: HTMLElement,
  tabs: NodeListOf<HTMLButtonElement>,
  targetId: string,
): string | undefined {
  if (!targetId) return undefined;
  if (Array.from(tabs).some((tab) => tab.dataset.tab === targetId)) {
    return targetId;
  }
  const mappedTab = getDeferredAnchorIndex(container).get(targetId);
  if (mappedTab) return mappedTab;

  const deferredTab = Array.from(
    container.querySelectorAll<HTMLElement>("[data-deferred-anchor-id]"),
  ).find((anchor) => anchor.dataset.deferredAnchorId === targetId)?.dataset
    .deferredAnchorTab;
  if (deferredTab) return deferredTab;

  const targetEl = document.getElementById(targetId);
  if (!targetEl || !container.contains(targetEl)) return undefined;
  const owningPanel = targetEl.closest<HTMLElement>(".tab-panel");
  return owningPanel?.dataset.tabPanel;
}

function hasMatchingTab(
  tabs: NodeListOf<HTMLButtonElement>,
  slug: string | undefined,
): slug is string {
  return Boolean(
    slug && Array.from(tabs).some((tab) => tab.dataset.tab === slug),
  );
}

function resolveInitialTabSlug(
  container: HTMLElement,
  tabs: NodeListOf<HTMLButtonElement>,
  hash: string,
): string | undefined {
  const fromHash = resolveTargetTabForAnchor(container, tabs, hash);
  if (hasMatchingTab(tabs, fromHash)) return fromHash;
  const fromData = container.dataset.initialTab;
  if (hasMatchingTab(tabs, fromData)) return fromData;
  return tabs[0]?.dataset.tab;
}

function applyTabSelection(
  tabs: NodeListOf<HTMLButtonElement>,
  panels: NodeListOf<HTMLElement>,
  slug: string,
): void {
  tabs.forEach((tab) => {
    const isActive = tab.dataset.tab === slug;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", isActive.toString());
    tab.setAttribute("tabindex", isActive ? "0" : "-1");
  });

  panels.forEach((panel) => {
    const isActive = panel.dataset.tabPanel === slug;
    panel.classList.toggle("active", isActive);
    panel.hidden = !isActive;
  });
}

function syncLocationAfterTabSwitch(
  slug: string,
  hash: string,
  updateHash: boolean,
): void {
  if (!updateHash && hash && hash !== slug) {
    document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }
  if (updateHash) {
    const url = new URL(window.location.href);
    url.hash = slug;
    window.history.replaceState(window.history.state, "", url);
  }
}

function readAnchorTarget(link: HTMLAnchorElement): string | undefined {
  if (link.dataset.anchorId) return link.dataset.anchorId;
  const href = link.getAttribute("href");
  return href ? href.slice(1) : undefined;
}

function shouldInterceptTabAnchor(
  container: HTMLElement,
  explicitTab: string | undefined,
  targetSlug: string,
): boolean {
  if (explicitTab) return true;
  const activePanel = container.querySelector<HTMLElement>(".tab-panel.active");
  if (activePanel?.dataset.tabPanel !== targetSlug) return true;
  const targetPanel = findTabPanel(container, targetSlug);
  if (!targetPanel) return false;
  return Boolean(
    targetPanel.querySelector(
      "template[data-tab-content], template[data-tab-content-src]",
    ),
  );
}

function resolvePendingTabAnchorClick(
  container: HTMLElement,
  tabs: NodeListOf<HTMLButtonElement>,
  event: Event,
): { targetId: string; targetSlug: string } | undefined {
  const link = (event.target as Element).closest?.(
    'a[href^="#"]',
  ) as HTMLAnchorElement | null;
  if (!link) return undefined;
  const targetId = readAnchorTarget(link);
  if (!targetId) return undefined;
  const explicitTab = link.dataset.anchorTab;
  const targetSlug =
    explicitTab ?? resolveTargetTabForAnchor(container, tabs, targetId);
  if (!targetSlug) return undefined;
  return shouldInterceptTabAnchor(container, explicitTab, targetSlug)
    ? { targetId, targetSlug }
    : undefined;
}

function initTabsContainer(
  container: HTMLElement,
  signal: AbortSignal,
  animationFrames: number[],
  timers: ReturnType<typeof setTimeout>[],
): void {
  const tabs = container.querySelectorAll<HTMLButtonElement>(".tab");
  const panels = container.querySelectorAll<HTMLElement>(".tab-panel");
  const sidebar = document.getElementById("article-sidebar");
  bindSidebarClearance(container, sidebar, signal, animationFrames, timers);
  const hydrateTabContent = createTabHydrator(signal);
  let hash = window.location.hash.slice(1);
  let selectionSerial = 0;

  async function switchTab(slug: string, updateHash = true): Promise<boolean> {
    if (!hasMatchingTab(tabs, slug)) return false;
    const currentSerial = ++selectionSerial;
    const targetPanel = findTabPanel(container, slug);
    if (targetPanel) {
      clearTabLoadError(targetPanel);
      try {
        await hydrateTabContent(targetPanel);
      } catch (error) {
        if (!signal.aborted && currentSerial === selectionSerial) {
          console.error(`Unable to load tab content for ${slug}`, error);
          applyTabSelection(tabs, panels, slug);
          updateSidebarForTab(container, sidebar, slug);
          renderTabLoadError(targetPanel, signal, () => {
            void switchTab(slug, false);
          });
        }
        return false;
      }
    }
    if (signal.aborted || currentSerial !== selectionSerial) return false;

    applyTabSelection(tabs, panels, slug);
    updateSidebarForTab(container, sidebar, slug);
    if (targetPanel) {
      document.dispatchEvent(
        new CustomEvent("tab-content:loaded", { detail: { slug } }),
      );
    }
    syncLocationAfterTabSwitch(slug, hash, updateHash);
    return true;
  }

  async function navigateToTabAnchor(
    targetId: string,
    explicitTab: string | undefined,
    updateHash: boolean,
  ): Promise<void> {
    const targetSlug =
      explicitTab ?? resolveTargetTabForAnchor(container, tabs, targetId);
    if (!targetSlug) return;
    hash = targetId;
    const switched = await switchTab(targetSlug, false);
    if (!switched || signal.aborted) return;
    if (updateHash) {
      const url = new URL(window.location.href);
      url.hash = targetId;
      window.history.replaceState(window.history.state, "", url);
    }
    document.getElementById(targetId)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  container.addEventListener(
    "click",
    (event) => {
      const pending = resolvePendingTabAnchorClick(container, tabs, event);
      if (!pending) return;
      event.preventDefault();
      void navigateToTabAnchor(pending.targetId, pending.targetSlug, true);
    },
    { signal },
  );

  window.addEventListener(
    "hashchange",
    () => {
      const nextHash = window.location.hash.slice(1);
      if (!nextHash) return;
      void navigateToTabAnchor(nextHash, undefined, false);
    },
    { signal },
  );

  tabs.forEach((tab) => {
    tab.addEventListener(
      "click",
      () => {
        const slug = tab.dataset.tab;
        if (slug) void switchTab(slug);
      },
      { signal },
    );
    tab.addEventListener(
      "keydown",
      (event) => {
        const key = event.key;
        if (
          key !== "ArrowLeft" &&
          key !== "ArrowRight" &&
          key !== "Home" &&
          key !== "End"
        )
          return;
        const orderedTabs = Array.from(tabs);
        const currentIndex = orderedTabs.indexOf(tab);
        if (currentIndex < 0) return;
        event.preventDefault();
        const nextIndex =
          key === "Home"
            ? 0
            : key === "End"
              ? orderedTabs.length - 1
              : (currentIndex +
                  (key === "ArrowRight" ? 1 : -1) +
                  orderedTabs.length) %
                orderedTabs.length;
        const nextTab = orderedTabs[nextIndex];
        const slug = nextTab?.dataset.tab;
        if (nextTab && slug) {
          void switchTab(slug);
          nextTab.focus();
        }
      },
      { signal },
    );
  });

  bindSphereFilters(container, signal);

  const mobileToc =
    container.querySelector<HTMLDetailsElement>(".tabbed-mobile-toc");
  mobileToc?.addEventListener(
    "click",
    (event) => {
      const link = (event.target as Element).closest?.('a[href^="#"]');
      if (link) mobileToc.open = false;
    },
    { signal },
  );

  let initialTabActivated = false;
  const activateInitialTab = () => {
    if (initialTabActivated || signal.aborted) return;
    initialTabActivated = true;
    hash = window.location.hash.slice(1);
    const slug = resolveInitialTabSlug(container, tabs, hash);
    if (slug && selectionSerial === 0) {
      void switchTab(slug, false);
    }
  };
  animationFrames.push(requestAnimationFrame(activateInitialTab));
  timers.push(setTimeout(activateInitialTab, 0));
}

export function teardownTabbedContent(): void {
  cleanupTabsPage();
  cleanupTabsPage = () => {};
  initializedContainers = [];
  activeTabsController = null;
}

export function initializeTabbedContent(): void {
  const containers = Array.from(
    document.querySelectorAll<HTMLElement>(".tabbed-content"),
  );
  const alreadyInitialized =
    activeTabsController &&
    !activeTabsController.signal.aborted &&
    containers.length === initializedContainers.length &&
    containers.every(
      (container, index) => container === initializedContainers[index],
    );
  if (alreadyInitialized) return;

  cleanupTabsPage();
  const controller = new AbortController();
  const animationFrames: number[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  containers.forEach((container) => {
    initTabsContainer(container, controller.signal, animationFrames, timers);
  });
  initializedContainers = containers;
  activeTabsController = controller;
  cleanupTabsPage = () => {
    controller.abort();
    animationFrames.forEach(cancelAnimationFrame);
    timers.forEach(clearTimeout);
    if (activeTabsController === controller) {
      initializedContainers = [];
      activeTabsController = null;
    }
  };
}

document.addEventListener("astro:before-swap", teardownTabbedContent);
document.addEventListener("astro:page-load", initializeTabbedContent);
document.addEventListener("DOMContentLoaded", initializeTabbedContent, {
  once: true,
});
if (document.readyState !== "loading") initializeTabbedContent();
