/**
 * Client controller for `TabbedContent.astro`: manages tab selection,
 * keyboard navigation, deferred fragment hydration, sidebar TOC swapping,
 * and View Transition teardown.
 */

import { applyDomPreferenceFilters } from "@/lib/preferencesDomClient";

let cleanupTabsPage = () => {};
let initializedContainers: HTMLElement[] = [];
let activeTabsController: AbortController | null = null;

function parseTabFragment(html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const fragmentRoot = parsed.querySelector("[data-tab-fragment]");
  const markup = fragmentRoot ? fragmentRoot.outerHTML : html;
  return document.createRange().createContextualFragment(markup);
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
      applyDomPreferenceFilters();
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
          "[data-deferred-anchor-id]",
        )) {
          anchor.remove();
        }
        contentTemplate.remove();
        applyDomPreferenceFilters();
      })
      .catch((error) => {
        contentLoads.delete(targetPanel);
        throw error;
      });
    contentLoads.set(targetPanel, load);
    return load;
  };
}

function updateMobileTocForTab(container: HTMLElement, slug: string): void {
  const mobileToc =
    container.querySelector<HTMLDetailsElement>(".tabbed-mobile-toc");
  if (!mobileToc) return;

  const mobileTemplate = container.querySelector<HTMLTemplateElement>(
    `template[data-mobile-toc-template="${slug}"]`,
  );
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

function updateSidebarForTab(
  container: HTMLElement,
  sidebar: HTMLElement | null,
  slug: string,
): void {
  if (sidebar) {
    const oldToc = sidebar.querySelector(".article-toc");
    if (oldToc) oldToc.remove();

    const template = container.querySelector<HTMLTemplateElement>(
      `template[data-toc-template="${slug}"]`,
    );
    if (template) {
      sidebar.prepend(template.content.cloneNode(true));
      if ((window as any).reinitArticleToc) {
        (window as any).reinitArticleToc();
      }
      document.dispatchEvent(new CustomEvent("article-toc:reinit"));
    }
  }

  updateMobileTocForTab(container, slug);

  const activePanel = container.querySelector<HTMLElement>(
    `[data-tab-panel="${slug}"]`,
  );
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
          card.hidden =
            select.value !== "all" && card.dataset.filterKey !== select.value;
        }
      };
      select.addEventListener("change", applyFilter, { signal });
      applyFilter();
    });
}

function resolveInitialTabSlug(
  container: HTMLElement,
  tabs: NodeListOf<HTMLButtonElement>,
  hash: string,
): string | undefined {
  if (hash && Array.from(tabs).some((tab) => tab.dataset.tab === hash)) {
    return hash;
  }
  if (hash) {
    const anchorTab = Array.from(
      container.querySelectorAll<HTMLElement>("[data-deferred-anchor-id]"),
    ).find((anchor) => anchor.dataset.deferredAnchorId === hash)?.dataset
      .deferredAnchorTab;
    if (anchorTab) return anchorTab;
  }
  return container.dataset.initialTab;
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

// fallow-ignore-next-line complexity
function initTabsContainer(
  container: HTMLElement,
  signal: AbortSignal,
  animationFrames: number[],
  timers: ReturnType<typeof setTimeout>[],
): void {
  const tabs = container.querySelectorAll<HTMLButtonElement>(".tab");
  const panels = container.querySelectorAll<HTMLElement>(".tab-panel");
  const sidebar = document.getElementById("article-sidebar");
  const hydrateTabContent = createTabHydrator(signal);
  let hash = window.location.hash.slice(1);
  let selectionSerial = 0;

  async function switchTab(slug: string, updateHash = true): Promise<void> {
    const currentSerial = ++selectionSerial;
    const targetPanel = container.querySelector<HTMLElement>(
      `[data-tab-panel="${slug}"]`,
    );
    if (targetPanel) {
      try {
        await hydrateTabContent(targetPanel);
      } catch (error) {
        if (!signal.aborted) {
          console.error(`Unable to load tab content for ${slug}`, error);
        }
        return;
      }
    }
    if (signal.aborted || currentSerial !== selectionSerial) return;

    applyTabSelection(tabs, panels, slug);
    updateSidebarForTab(container, sidebar, slug);
    if (targetPanel) {
      document.dispatchEvent(
        new CustomEvent("tab-content:loaded", { detail: { slug } }),
      );
    }
    syncLocationAfterTabSwitch(slug, hash, updateHash);
  }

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
      // fallow-ignore-next-line complexity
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
