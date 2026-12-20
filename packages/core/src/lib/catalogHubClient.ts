/**
 * Client controller for `/{system}/{sphere}/` and generic catalog hub pages:
 * - Debounced client-side filtering (keyword search, tier segment, tag, book)
 * - Accessible collapsible EntryCard expand/collapse synced with Summaries/Full text control and Ctrl+F beforematch
 * - URL query synchronization preserving Astro View Transitions `history.state` (reads saved pref:sphere-card-view default; zero localStorage writes — SPEC V14)
 * - Synchronized category collapse/expand + safe hash target auto-expand
 * - One-click entry anchor link & rules text copy with accessible feedback
 * - Mobile TOC drawer auto-close and unified `/` search shortcut
 * - Clean AbortController teardown on Astro View Transition swap (SPEC V25/V77)
 */
import {
  bindCardInteractions,
  bindPrintExpansion,
  setAllCollapsibleCardsOpen,
} from "./catalogCards";
import {
  applyControlsFromState,
  querySphereDom,
  revealAnchorById,
  type SphereCatalogDom,
  sectionTarget,
  syncCardTocLink,
  syncSectionCountsAndVisibility,
  syncStatusUi,
  syncTocForFilter,
} from "./catalogDom";
import {
  buildFilterSearchParams,
  DEFAULT_STATE,
  FILTER_DEBOUNCE_MS,
  hasActiveFilters,
  matchesSphereCard,
  normalizeQuery,
  parseView,
  readStateFromUrl,
  type SphereFilterState,
} from "./catalogFilter";
import { bindCollapseToggle } from "./collapseClient";
import { extractCardCopyText } from "./entryCardClient";
import {
  type CardView,
  DEFAULT_CARD_VIEW,
  readStoredCardView,
} from "./preferencesUi";
import { bindGlobalSearchShortcut } from "./searchShortcuts";
import { safeDecodeURIComponent, syncQueryAndHash } from "./urlSync";

export { extractCardCopyText, matchesSphereCard, readStateFromUrl };

let cleanupSpherePage = () => {};
let activeRoot: HTMLElement | null = null;

function syncUrlWithState(
  state: SphereFilterState,
  defaultView: CardView = DEFAULT_CARD_VIEW,
): void {
  syncQueryAndHash({
    params: buildFilterSearchParams(state, defaultView),
  });
}

function bindNavigationAndShortcuts(
  dom: SphereCatalogDom,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
  onRevealFiltered: () => void,
): void {
  if (dom.mobileToc) {
    dom.mobileToc.addEventListener(
      "click",
      (event) => {
        const link = (event.target as HTMLElement | null)?.closest("a");
        if (link && dom.mobileToc) dom.mobileToc.open = false;
      },
      { signal },
    );
  }

  document.addEventListener(
    "click",
    (event) => {
      const link = (
        event.target as HTMLElement | null
      )?.closest<HTMLAnchorElement>('a[href^="#"]');
      const hash = link?.getAttribute("href")?.slice(1) ?? "";
      if (hash) revealAnchorById(hash, timers, onRevealFiltered);
    },
    { signal },
  );

  window.addEventListener(
    "hashchange",
    () => {
      const hash = safeDecodeURIComponent(window.location.hash.slice(1));
      if (hash) revealAnchorById(hash, timers, onRevealFiltered);
    },
    { signal },
  );

  bindGlobalSearchShortcut({
    signal,
    target: document,
    allowPalette: false,
    stopPropagation: true,
    getTargetInput: () => dom.searchInput,
  });
}

interface FilterControlActions {
  applyNow: () => void;
  scheduleSearchApply: () => void;
  cancelPendingSearch: () => void;
  reset: () => void;
}

function bindFilterControls(
  dom: SphereCatalogDom,
  state: SphereFilterState,
  actions: FilterControlActions,
  signal: AbortSignal,
): void {
  dom.searchInput?.addEventListener(
    "input",
    () => {
      state.q = normalizeQuery(dom.searchInput?.value ?? "");
      if (dom.searchClear) dom.searchClear.hidden = state.q.length === 0;
      actions.scheduleSearchApply();
    },
    { signal },
  );

  dom.searchInput?.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter") {
        state.q = normalizeQuery(dom.searchInput?.value ?? "");
        actions.applyNow();
        return;
      }
      if (event.key !== "Escape") return;
      if (state.q) {
        state.q = "";
        actions.applyNow();
      } else {
        actions.cancelPendingSearch();
        dom.searchInput?.blur();
      }
    },
    { signal },
  );

  dom.searchClear?.addEventListener(
    "click",
    () => {
      state.q = "";
      actions.applyNow();
      dom.searchInput?.focus();
    },
    { signal },
  );

  for (const input of dom.tierInputs) {
    input.addEventListener(
      "change",
      () => {
        if (input.checked) {
          state.tier = input.value;
          actions.applyNow();
        }
      },
      { signal },
    );
  }

  for (const input of dom.viewInputs) {
    input.addEventListener(
      "change",
      () => {
        if (!input.checked) return;
        state.view = parseView(input.value);
        setAllCollapsibleCardsOpen(
          dom.overviewCards,
          dom.cards,
          state.view === "full",
        );
        actions.applyNow();
      },
      { signal },
    );
  }

  dom.tagSelect?.addEventListener(
    "change",
    () => {
      state.tag = dom.tagSelect?.value ?? "all";
      actions.applyNow();
    },
    { signal },
  );

  dom.bookSelect?.addEventListener(
    "change",
    () => {
      state.book = dom.bookSelect?.value ?? "all";
      actions.applyNow();
    },
    { signal },
  );

  dom.resetBtn?.addEventListener("click", actions.reset, { signal });
  dom.emptyResetBtn?.addEventListener("click", actions.reset, { signal });
}

function bindCollapseControls(
  dom: SphereCatalogDom,
  signal: AbortSignal,
): void {
  for (const btn of dom.toggles) {
    const entries = sectionTarget(btn);
    if (entries) bindCollapseToggle(btn, entries, btn.dataset.catId, signal);
  }
}

function applySphereFilters(
  dom: SphereCatalogDom,
  state: SphereFilterState,
  defaultView: CardView = DEFAULT_CARD_VIEW,
): void {
  const filtered = hasActiveFilters(state);
  let eligibleTotal = 0;
  let matchedTotal = 0;
  let tocVisibilityChanged = false;

  for (const card of dom.cards) {
    const prefHidden = card.dataset.prefHidden === "true";
    if (!prefHidden) eligibleTotal += 1;
    const matches = prefHidden ? false : matchesSphereCard(card, state);
    const filterHidden = !prefHidden && !matches;
    card.dataset.filterHidden = String(filterHidden);
    card.hidden = prefHidden || filterHidden;
    if (syncCardTocLink(dom, card, filterHidden)) {
      tocVisibilityChanged = true;
    }
    if (matches) matchedTotal += 1;
  }

  if (dom.catalog) dom.catalog.dataset.density = state.view;
  syncSectionCountsAndVisibility(dom, filtered);
  syncTocForFilter(tocVisibilityChanged);
  applyControlsFromState(dom, state);
  syncStatusUi(dom, filtered, matchedTotal, eligibleTotal);
  syncUrlWithState(state, defaultView);
}

export function initializeSpherePage(): void {
  cleanupSpherePage();
  const dom = querySphereDom();
  if (!dom) {
    activeRoot = null;
    cleanupSpherePage = () => {};
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelPendingSearch = () => {
    if (searchDebounceTimer !== null) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
  };

  // Register teardown before any listener binding or hash decoding so an error
  // can never skip cleanup or leak listeners.
  activeRoot = dom.root;
  cleanupSpherePage = () => {
    cancelPendingSearch();
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
    if (activeRoot === dom.root) activeRoot = null;
  };

  const validTiers = new Set(["all", ...dom.tierInputs.map((el) => el.value)]);
  const validTags = new Set(
    Array.from(dom.tagSelect?.options ?? []).map((opt) => opt.value),
  );
  const validBooks = new Set(
    Array.from(dom.bookSelect?.options ?? []).map((opt) => opt.value),
  );
  validTags.add("all");
  validBooks.add("all");

  const defaultView = readStoredCardView();
  const state = readStateFromUrl(
    window.location.search,
    validTiers,
    validTags,
    validBooks,
    defaultView,
  );

  const applyNow = () => {
    cancelPendingSearch();
    applySphereFilters(dom, state, defaultView);
  };

  const scheduleSearchApply = () => {
    cancelPendingSearch();
    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null;
      applySphereFilters(dom, state, defaultView);
    }, FILTER_DEBOUNCE_MS);
  };

  const resetFilters = (focusSearch = true) => {
    state.q = DEFAULT_STATE.q;
    state.tier = DEFAULT_STATE.tier;
    state.tag = DEFAULT_STATE.tag;
    state.book = DEFAULT_STATE.book;
    applyNow();
    if (focusSearch) dom.searchInput?.focus();
  };

  bindCollapseControls(dom, signal);
  bindFilterControls(
    dom,
    state,
    {
      applyNow,
      scheduleSearchApply,
      cancelPendingSearch,
      reset: () => resetFilters(true),
    },
    signal,
  );
  bindCardInteractions(dom.root, signal, hasLegacyRuntimeLock);
  bindNavigationAndShortcuts(dom, signal, timers, () => resetFilters(false));
  bindPrintExpansion(dom.root, signal);

  document.addEventListener("spheres:preferences-applied", applyNow, {
    signal,
  });

  const hasPrefHidden = dom.cards.some(
    (card) => card.dataset.prefHidden === "true",
  );
  setAllCollapsibleCardsOpen(
    dom.overviewCards,
    dom.cards,
    state.view === "full",
  );
  dom.root.dataset.sphereReady = "true";
  if (dom.catalog) dom.catalog.dataset.sphereReady = "true";
  if (hasActiveFilters(state) || state.view !== "full" || hasPrefHidden) {
    applyNow();
  } else {
    if (dom.catalog) dom.catalog.dataset.density = state.view;
    applyControlsFromState(dom, state);
    syncUrlWithState(state, defaultView);
  }

  const initialHash = safeDecodeURIComponent(window.location.hash.slice(1));
  if (initialHash) {
    revealAnchorById(initialHash, timers, () => resetFilters(false));
  }
}

export function teardownSpherePage(): void {
  cleanupSpherePage();
  cleanupSpherePage = () => {};
  activeRoot = null;
}

interface SpherePageRuntimeHandle {
  dispose: () => void;
}

const runtimeKey = "__spheresWikiSpherePageRuntime";
const win = globalThis as typeof globalThis & {
  [runtimeKey]?: boolean | SpherePageRuntimeHandle;
};
const hasLegacyRuntimeLock = win[runtimeKey] === true;

function installSpherePageRuntime(): void {
  if (typeof document === "undefined") return;
  const existing = win[runtimeKey];
  if (existing && typeof existing === "object") {
    existing.dispose();
  }
  const controller = new AbortController();
  const { signal } = controller;
  const handlePageLoad = () => {
    // Avoid double-initializing the same connected root right after initial load.
    if (activeRoot?.isConnected) return;
    initializeSpherePage();
  };
  document.addEventListener("astro:before-swap", teardownSpherePage, {
    signal,
  });
  document.addEventListener("astro:page-load", handlePageLoad, {
    signal,
  });
  win[runtimeKey] = {
    dispose: () => {
      controller.abort();
      teardownSpherePage();
    },
  };
  const hasClientRouter =
    document.querySelector('meta[name="astro-view-transitions-enabled"]') !==
    null;
  if (!hasClientRouter && document.readyState !== "loading") {
    initializeSpherePage();
  }
}

installSpherePageRuntime();
