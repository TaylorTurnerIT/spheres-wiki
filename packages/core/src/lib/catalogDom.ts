/**
 * DOM queries, section/TOC synchronization, empty-state rendering, and anchor
 * reveal helpers for catalog hub pages. Uses `CATALOG_CARD_SELECTOR`
 * consistently so generic `[data-catalog-card]` and sphere
 * `[data-sphere-catalog-card]` cards behave identically.
 * Side-effect free on import.
 */
import { scrollToAnchor } from "./anchorScroll";
import { setCatalogCardOpen } from "./catalogCards";
import {
  CATALOG_CARD_SELECTOR,
  CATALOG_PAGE_SELECTOR,
  CATALOG_ROOT_SELECTOR,
  type SphereFilterState,
} from "./catalogFilter";
import { setCollapsibleState } from "./collapseClient";
import { sanitizeHref } from "./safeDom";
import { url } from "./url";

export interface SphereCatalogDom {
  root: HTMLElement;
  catalog: HTMLElement | null;
  searchInput: HTMLInputElement | null;
  searchClear: HTMLButtonElement | null;
  tierInputs: HTMLInputElement[];
  viewInputs: HTMLInputElement[];
  tagSelect: HTMLSelectElement | null;
  bookSelect: HTMLSelectElement | null;
  activeBar: HTMLElement | null;
  statusEl: HTMLElement | null;
  resetBtn: HTMLButtonElement | null;
  emptyEl: HTMLElement | null;
  emptyResetBtn: HTMLButtonElement | null;
  mobileToc: HTMLDetailsElement | null;
  overviewCards: HTMLElement[];
  cards: HTMLElement[];
  sections: HTMLElement[];
  groups: HTMLElement[];
  toggles: HTMLButtonElement[];
  tocLinksById: Map<string, HTMLElement[]>;
}

function escapeId(id: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(id)
    : id.replace(/"/g, '\\"');
}

function indexTocItemLinks(): Map<string, HTMLElement[]> {
  const map = new Map<string, HTMLElement[]>();
  document
    .querySelectorAll<HTMLElement>(".toc a[data-toc-item]")
    .forEach((link) => {
      const id = link.dataset.tocItem;
      if (!id) return;
      const list = map.get(id);
      if (list) list.push(link);
      else map.set(id, [link]);
    });
  return map;
}

export function querySphereDom(): SphereCatalogDom | null {
  const root = document.querySelector<HTMLElement>(CATALOG_PAGE_SELECTOR);
  if (!root) return null;

  return {
    root,
    catalog: root.querySelector<HTMLElement>(CATALOG_ROOT_SELECTOR),
    searchInput: document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement | null,
    searchClear: document.getElementById(
      "sphere-filter-clear-search",
    ) as HTMLButtonElement | null,
    tierInputs: Array.from(
      root.querySelectorAll<HTMLInputElement>('input[name="sphere-tier"]'),
    ),
    viewInputs: Array.from(
      root.querySelectorAll<HTMLInputElement>('input[name="sphere-view"]'),
    ),
    tagSelect: document.getElementById(
      "sphere-filter-tag",
    ) as HTMLSelectElement | null,
    bookSelect: document.getElementById(
      "sphere-filter-book",
    ) as HTMLSelectElement | null,
    activeBar: document.getElementById("sphere-filter-active-bar"),
    statusEl: document.getElementById("sphere-filter-status"),
    resetBtn: document.getElementById(
      "sphere-filter-reset",
    ) as HTMLButtonElement | null,
    emptyEl: document.getElementById("sphere-filter-empty"),
    emptyResetBtn: document.getElementById(
      "sphere-empty-reset",
    ) as HTMLButtonElement | null,
    mobileToc: root.querySelector<HTMLDetailsElement>(".sphere-mobile-toc"),
    overviewCards: Array.from(
      root.querySelectorAll<HTMLElement>(
        ".sphere-overview .entry-card--collapsible",
      ),
    ),
    cards: Array.from(
      root.querySelectorAll<HTMLElement>(CATALOG_CARD_SELECTOR),
    ),
    sections: Array.from(
      root.querySelectorAll<HTMLElement>(
        "[data-catalog-root] .section-block, [data-sphere-catalog] .section-block",
      ),
    ),
    groups: Array.from(
      root.querySelectorAll<HTMLElement>(
        "[data-catalog-root] .section-group, [data-sphere-catalog] .section-group",
      ),
    ),
    toggles: Array.from(
      root.querySelectorAll<HTMLButtonElement>(".section-heading-toggle"),
    ),
    tocLinksById: indexTocItemLinks(),
  };
}

export function sectionTarget(btn: HTMLButtonElement): HTMLElement | null {
  const catId = btn.dataset.catId;
  return catId ? document.getElementById(`${catId}-entries`) : null;
}

export function syncTocForFilter(forceRecalc: boolean): void {
  const nav = document.querySelector<HTMLElement>(".toc");
  if (!nav) return;
  let changed = false;

  nav.querySelectorAll<HTMLElement>(".toc-category").forEach((cat) => {
    const subLinks = Array.from(
      cat.querySelectorAll<HTMLElement>("[data-toc-item]"),
    );
    if (subLinks.length === 0) return;
    const nextHidden = !subLinks.some((link) => !link.hidden);
    if (cat.hidden !== nextHidden) {
      cat.hidden = nextHidden;
      changed = true;
    }
  });

  nav.querySelectorAll<HTMLElement>(".toc-group").forEach((group) => {
    const cats = Array.from(
      group.querySelectorAll<HTMLElement>(".toc-category"),
    );
    if (cats.length === 0) return;
    const nextHidden = !cats.some((cat) => !cat.hidden);
    if (group.hidden !== nextHidden) {
      group.hidden = nextHidden;
      changed = true;
    }
  });

  if (changed || forceRecalc) {
    document.dispatchEvent(
      new CustomEvent("class-feature-collapse", {
        detail: { id: "sphere-filter", collapsed: false },
      }),
    );
  }
}

export function syncCardTocLink(
  dom: SphereCatalogDom,
  card: HTMLElement,
  filterHidden: boolean,
): boolean {
  const id = card.id;
  if (!id) return false;
  let changed = false;
  for (const link of dom.tocLinksById.get(id) ?? []) {
    const nextHidden = filterHidden || link.dataset.prefHidden === "true";
    link.dataset.filterHidden = String(filterHidden);
    if (link.hidden !== nextHidden) {
      link.hidden = nextHidden;
      changed = true;
    }
  }
  return changed;
}

function expandSectionIfCollapsed(section: HTMLElement): void {
  const toggle = section.querySelector<HTMLButtonElement>(
    ".section-heading-toggle",
  );
  if (toggle?.getAttribute("aria-expanded") !== "false") return;
  const entries = sectionTarget(toggle);
  if (entries) setCollapsibleState(toggle, entries, true, toggle.dataset.catId);
}

function updateSectionBlock(section: HTMLElement, filtered: boolean): void {
  const cards = Array.from(
    section.querySelectorAll<HTMLElement>(CATALOG_CARD_SELECTOR),
  );
  if (cards.length === 0) {
    section.hidden = filtered;
    return;
  }
  const visible = cards.filter((card) => !card.hidden).length;
  section.hidden = visible === 0;

  if (filtered && visible > 0) expandSectionIfCollapsed(section);
}

export function syncSectionCountsAndVisibility(
  dom: SphereCatalogDom,
  filtered: boolean,
): void {
  for (const section of dom.sections) updateSectionBlock(section, filtered);

  for (const group of dom.groups) {
    const blocks = Array.from(
      group.querySelectorAll<HTMLElement>(".section-block"),
    );
    if (blocks.length === 0) continue;
    group.hidden = !blocks.some((block) => !block.hidden);
  }
}

export function applyControlsFromState(
  dom: SphereCatalogDom,
  state: SphereFilterState,
): void {
  if (dom.searchInput && dom.searchInput.value.toLowerCase() !== state.q) {
    dom.searchInput.value = state.q;
  }
  if (dom.searchClear) {
    dom.searchClear.hidden = state.q.length === 0;
  }
  for (const input of dom.tierInputs) {
    input.checked = input.value === state.tier;
  }
  for (const input of dom.viewInputs) {
    input.checked = input.value === state.view;
  }
  if (dom.tagSelect) dom.tagSelect.value = state.tag;
  if (dom.bookSelect) dom.bookSelect.value = state.book;
}

function expandCollapsedAncestor(target: HTMLElement): void {
  const ownToggle = target.closest<HTMLButtonElement>(
    ".section-heading-toggle",
  );
  if (ownToggle && ownToggle.getAttribute("aria-expanded") === "false") {
    const ownEntries = sectionTarget(ownToggle);
    if (ownEntries) {
      setCollapsibleState(ownToggle, ownEntries, true, ownToggle.dataset.catId);
    }
    return;
  }
  const entries = target.closest<HTMLElement>(".section-entries");
  if (!entries?.id.endsWith("-entries")) return;
  const catId = entries.id.slice(0, -"-entries".length);
  const btn = document.querySelector<HTMLButtonElement>(
    `.section-heading-toggle[data-cat-id="${escapeId(catId)}"]`,
  );
  if (btn && btn.getAttribute("aria-expanded") === "false") {
    setCollapsibleState(btn, entries, true, catId);
  }
}

function highlightHashTarget(
  target: HTMLElement,
  timers: ReturnType<typeof setTimeout>[],
): void {
  target.classList.remove("is-hash-target");
  void target.offsetWidth;
  target.classList.add("is-hash-target");
  timers.push(
    setTimeout(() => {
      target.classList.remove("is-hash-target");
    }, 1500),
  );
}

export function revealAnchorById(
  id: string,
  timers: ReturnType<typeof setTimeout>[],
  onRevealFiltered?: () => void,
): HTMLElement | null {
  if (!id) return null;
  const target = document.getElementById(id);
  if (!target) return null;
  if (target.dataset.filterHidden === "true") onRevealFiltered?.();
  expandCollapsedAncestor(target);
  const collapsibleCard = target.closest<HTMLElement>(
    ".entry-card--collapsible",
  );
  if (collapsibleCard) setCatalogCardOpen(collapsibleCard, true);
  scrollToAnchor(target);
  highlightHashTarget(target, timers);
  return target;
}

function ensureSpherePrefsLink(emptyEl: HTMLElement): HTMLAnchorElement {
  const existing = emptyEl.querySelector<HTMLAnchorElement>(
    "#sphere-empty-prefs",
  );
  if (existing) return existing;
  const link = document.createElement("a");
  link.id = "sphere-empty-prefs";
  link.className = "btn";
  link.href = sanitizeHref(url("/preferences/"), "/preferences/");
  link.textContent = "Open Content Preferences";
  link.hidden = true;
  emptyEl.appendChild(link);
  return link;
}

function setEmptyCopy(
  emptyEl: HTMLElement,
  selector: ".sphere-empty-title" | ".sphere-empty-hint",
  isTitle: boolean,
  override: string | null,
): void {
  const el = emptyEl.querySelector<HTMLElement>(selector);
  if (!el) return;
  const currentDefault = isTitle
    ? el.dataset.defaultTitle
    : el.dataset.defaultHint;
  if (override !== null) {
    if (currentDefault === undefined) {
      if (isTitle) el.dataset.defaultTitle = el.textContent ?? "";
      else el.dataset.defaultHint = el.textContent ?? "";
    }
    el.textContent = override;
  } else if (currentDefault !== undefined) {
    el.textContent = currentDefault;
  }
}

function syncEmptyPanel(
  dom: SphereCatalogDom,
  emptyEl: HTMLElement,
  filtered: boolean,
  matchedTotal: number,
  eligibleTotal: number,
): void {
  const hasCards = dom.cards.length > 0;
  emptyEl.hidden = !hasCards || matchedTotal > 0;

  const hiddenByPrefs = hasCards && eligibleTotal === 0;
  setEmptyCopy(
    emptyEl,
    ".sphere-empty-title",
    true,
    hiddenByPrefs
      ? "All entries on this page are hidden by your Content Preferences."
      : null,
  );
  setEmptyCopy(
    emptyEl,
    ".sphere-empty-hint",
    false,
    hiddenByPrefs
      ? "Adjust your publisher or edition filters to view them."
      : null,
  );
  if (hiddenByPrefs) {
    ensureSpherePrefsLink(emptyEl).hidden = false;
  } else {
    const prefsLink = emptyEl.querySelector<HTMLAnchorElement>(
      "#sphere-empty-prefs",
    );
    if (prefsLink) prefsLink.hidden = true;
  }
  if (dom.emptyResetBtn) {
    dom.emptyResetBtn.hidden = hiddenByPrefs && !filtered;
  }
}

export function syncStatusUi(
  dom: SphereCatalogDom,
  filtered: boolean,
  matchedTotal: number,
  eligibleTotal: number,
): void {
  if (dom.activeBar) dom.activeBar.hidden = !filtered;
  if (dom.statusEl) {
    dom.statusEl.textContent = filtered
      ? `${matchedTotal} of ${eligibleTotal} entries match`
      : "";
  }
  if (dom.emptyEl) {
    syncEmptyPanel(dom, dom.emptyEl, filtered, matchedTotal, eligibleTotal);
  }
}
