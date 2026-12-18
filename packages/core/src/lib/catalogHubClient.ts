/**
 * Client controller for `/{system}/{sphere}/` pages:
 * - Instant client-side filtering (keyword search, tier segment, tag, book)
 * - Accessible collapsible EntryCard expand/collapse synced with Summaries/Full text control and Ctrl+F beforematch
 * - URL query synchronization (reads saved pref:sphere-card-view default; zero localStorage writes — SPEC V14)
 * - Synchronized category collapse/expand + hash target auto-expand
 * - One-click entry anchor link copy with accessible feedback
 * - Mobile TOC drawer auto-close
 * - Clean AbortController teardown on Astro View Transition swap (SPEC V25/V77)
 */
import { scrollToAnchor } from "./anchorScroll";
import { bindCollapseToggle, setCollapsibleState } from "./collapseClient";
import {
  type CardView,
  DEFAULT_CARD_VIEW,
  readStoredCardView,
} from "./preferencesUi";
import { url } from "./url";

interface SphereFilterState {
  q: string;
  tier: string;
  tag: string;
  book: string;
  view: CardView;
}

interface SphereCatalogDom {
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

const DEFAULT_STATE: SphereFilterState = {
  q: "",
  tier: "all",
  tag: "all",
  book: "all",
  view: DEFAULT_CARD_VIEW,
};

const cardSearchCache = new WeakMap<HTMLElement, string>();
let cleanupSpherePage = () => {};

function normalizeQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

function getCardSearchText(card: HTMLElement): string {
  const cached = cardSearchCache.get(card);
  if (cached !== undefined) return cached;
  const text = (card.textContent ?? "").replace(/\s+/g, " ").toLowerCase();
  cardSearchCache.set(card, text);
  return text;
}

function escapeId(id: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(id)
    : id.replace(/"/g, '\\"');
}

function hasActiveFilters(state: SphereFilterState): boolean {
  return (
    state.q.length > 0 ||
    state.tier !== "all" ||
    state.tag !== "all" ||
    state.book !== "all"
  );
}

export function matchesSphereCard(
  card: HTMLElement,
  state: SphereFilterState,
): boolean {
  if (card.dataset.prefHidden === "true") return false;
  if (state.tier !== "all" && card.dataset.entryTier !== state.tier) {
    return false;
  }
  if (state.book !== "all" && card.dataset.entryBook !== state.book) {
    return false;
  }
  if (state.tag !== "all") {
    const tags = (card.dataset.entryTags ?? "").split(",");
    if (!tags.includes(state.tag)) return false;
  }
  if (state.q && !getCardSearchText(card).includes(state.q)) {
    return false;
  }
  return true;
}

function parseView(
  raw: string | null | undefined,
  fallback: CardView = DEFAULT_CARD_VIEW,
): CardView {
  if (raw === "compact") return "compact";
  if (raw === "full") return "full";
  return fallback;
}

export function readStateFromUrl(
  search: string,
  validTiers: Set<string>,
  validTags: Set<string>,
  validBooks: Set<string>,
  defaultView: CardView = DEFAULT_CARD_VIEW,
): SphereFilterState {
  const params = new URLSearchParams(search);
  const q = normalizeQuery(params.get("q") ?? "");
  const tierParam = params.get("tier") ?? "all";
  const tagParam = params.get("tag") ?? "all";
  const bookParam = params.get("book") ?? "all";
  const viewParam = parseView(params.get("view"), defaultView);

  return {
    q,
    tier: validTiers.has(tierParam) ? tierParam : "all",
    tag: validTags.has(tagParam) ? tagParam : "all",
    book: validBooks.has(bookParam) ? bookParam : "all",
    view: viewParam,
  };
}

function syncUrlWithState(
  state: SphereFilterState,
  defaultView: CardView = DEFAULT_CARD_VIEW,
): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.tier !== "all") params.set("tier", state.tier);
  if (state.tag !== "all") params.set("tag", state.tag);
  if (state.book !== "all") params.set("book", state.book);
  if (state.view !== defaultView) params.set("view", state.view);

  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl !== currentUrl) {
    window.history.replaceState(null, "", nextUrl);
  }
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

function querySphereDom(): SphereCatalogDom | null {
  const root = document.querySelector<HTMLElement>(
    "[data-catalog-page], [data-sphere-page]",
  );
  if (!root) return null;

  return {
    root,
    catalog: root.querySelector<HTMLElement>(
      "[data-catalog-root], [data-sphere-catalog]",
    ),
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
      root.querySelectorAll<HTMLElement>(
        "[data-catalog-card], [data-sphere-catalog-card]",
      ),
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

function sectionTarget(btn: HTMLButtonElement): HTMLElement | null {
  const catId = btn.dataset.catId;
  return catId ? document.getElementById(`${catId}-entries`) : null;
}

function syncTocForFilter(forceRecalc: boolean): void {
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

function syncCardTocLink(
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
    section.querySelectorAll<HTMLElement>("[data-sphere-catalog-card]"),
  );
  if (cards.length === 0) {
    section.hidden = filtered;
    return;
  }
  const visible = cards.filter((card) => !card.hidden).length;
  section.hidden = visible === 0;

  if (filtered && visible > 0) expandSectionIfCollapsed(section);
}

function syncSectionCountsAndVisibility(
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

function applyControlsFromState(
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

function findDirectCardChild(
  card: HTMLElement,
  className: string,
): HTMLElement | null {
  for (const child of Array.from(card.children)) {
    if (child instanceof HTMLElement && child.classList.contains(className)) {
      return child;
    }
  }
  return null;
}

function isCollapsibleCardOpen(card: HTMLElement): boolean {
  if (card instanceof HTMLDetailsElement) return card.open;
  return card.dataset.open !== "false";
}

function setCollapsibleCardOpen(card: HTMLElement, open: boolean): void {
  if (card instanceof HTMLDetailsElement) {
    card.open = open;
    return;
  }
  if (open) {
    const pageRoot = card.closest<HTMLElement>(
      "[data-catalog-page], [data-sphere-page]",
    );
    if (pageRoot) pageRoot.dataset.sphereReady = "true";
    const catalogRoot = card.closest<HTMLElement>(
      "[data-catalog-root], [data-sphere-catalog]",
    );
    if (catalogRoot) catalogRoot.dataset.sphereReady = "true";
  }
  card.dataset.open = String(open);
  const summary = findDirectCardChild(card, "entry-card-summary");
  const toggle =
    summary?.querySelector<HTMLButtonElement>(".entry-card-toggle");
  toggle?.setAttribute("aria-expanded", String(open));
  const body = findDirectCardChild(card, "entry-card-body");
  if (!body) return;
  if (open) body.removeAttribute("hidden");
  else body.setAttribute("hidden", "until-found");
}

function revealAnchorById(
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
  if (collapsibleCard) setCollapsibleCardOpen(collapsibleCard, true);
  scrollToAnchor(target);
  highlightHashTarget(target, timers);
  return target;
}

function collapseSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function formatTableBlock(table: Element): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  return rows
    .map((row) =>
      Array.from(row.querySelectorAll("th, td"))
        .map((cell) => collapseSpaces(cell.textContent ?? ""))
        .join(" | "),
    )
    .filter(Boolean)
    .join("\n");
}

function formatProseBlock(el: Element): string {
  const tag = el.tagName;
  if (tag === "UL" || tag === "OL") {
    return Array.from(el.children)
      .filter((child) => child.tagName === "LI")
      .map((li) => `- ${collapseSpaces(li.textContent ?? "")}`)
      .filter((line) => line.length > 2)
      .join("\n");
  }
  if (tag === "TABLE") return formatTableBlock(el);
  return collapseSpaces(el.textContent ?? "");
}

/** Extract clean plain text (title, source, rules body) from an EntryCard. */
export function extractCardCopyText(card: HTMLElement): string {
  const title = collapseSpaces(
    card.querySelector(".talent-name")?.textContent ?? "",
  );
  const source = collapseSpaces(
    card.querySelector(".talent-source")?.textContent ?? "",
  );
  const header = title && source ? `${title} (${source})` : title;
  const desc = card.querySelector(".entry-description");
  const blocks = desc
    ? Array.from(desc.children).map(formatProseBlock).filter(Boolean)
    : [];
  const body =
    blocks.length > 0
      ? blocks.join("\n\n")
      : collapseSpaces(desc?.textContent ?? "");
  return [header, body].filter(Boolean).join("\n\n");
}

function showCopiedFeedback(
  btn: HTMLButtonElement,
  kind: "link" | "text",
  timers: ReturnType<typeof setTimeout>[],
): void {
  const useEl = btn.querySelector("use");
  const labelEl = btn.querySelector<HTMLElement>(".entry-copy-label");
  const name = btn.dataset.anchorName ?? "entry";
  const defaultIcon = kind === "link" ? "#ui-link" : "#ui-copy";
  const defaultLabel = kind === "link" ? "Copy link" : "Copy text";
  const defaultAria =
    kind === "link" ? `Copy link to ${name}` : `Copy text of ${name}`;

  btn.dataset.copied = "true";
  btn.setAttribute(
    "aria-label",
    kind === "link" ? "Link copied" : "Text copied",
  );
  useEl?.setAttribute("href", "#ui-check");
  if (labelEl) labelEl.textContent = "Copied";

  timers.push(
    setTimeout(() => {
      delete btn.dataset.copied;
      btn.setAttribute("aria-label", defaultAria);
      useEl?.setAttribute("href", defaultIcon);
      if (labelEl) labelEl.textContent = defaultLabel;
    }, 1600),
  );
}

function copyTextToClipboard(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

const INTERACTIVE_NON_TOGGLE_SELECTOR =
  "a, button:not(.entry-card-toggle), input, select, textarea, summary, label";

function resolveCollapsibleToggleTarget(
  target: HTMLElement,
): { card: HTMLElement; nextOpen: boolean } | null {
  if (target.closest(INTERACTIVE_NON_TOGGLE_SELECTOR)) return null;

  const toggleOrSummary = target.closest<HTMLElement>(
    ".entry-card-toggle, .entry-card-summary, .entry-card-preview",
  );
  if (toggleOrSummary) {
    const card = toggleOrSummary.closest<HTMLElement>(
      ".entry-card--collapsible",
    );
    if (card) return { card, nextOpen: !isCollapsibleCardOpen(card) };
    return null;
  }

  if (
    target.classList.contains("entry-card--collapsible") &&
    !isCollapsibleCardOpen(target)
  ) {
    return { card: target, nextOpen: true };
  }
  return null;
}

function bindCardInteractions(
  dom: SphereCatalogDom,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
): void {
  dom.root.addEventListener(
    "click",
    (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const toggleAction = resolveCollapsibleToggleTarget(target);
      if (toggleAction) {
        setCollapsibleCardOpen(toggleAction.card, toggleAction.nextOpen);
        if (hasLegacyRuntimeLock) event.stopPropagation();
        return;
      }

      const anchorBtn = target.closest<HTMLButtonElement>("[data-anchor-copy]");
      if (anchorBtn) {
        const anchorId = anchorBtn.dataset.anchorCopy;
        if (!anchorId) return;
        const fullUrl = `${window.location.origin}${window.location.pathname}#${anchorId}`;
        window.history.replaceState(null, "", `#${anchorId}`);
        copyTextToClipboard(fullUrl);
        showCopiedFeedback(anchorBtn, "link", timers);
        if (hasLegacyRuntimeLock) event.stopPropagation();
        return;
      }

      const textBtn = target.closest<HTMLButtonElement>("[data-text-copy]");
      if (!textBtn) return;
      const card = textBtn.closest<HTMLElement>(".entry-card-block");
      if (!card) return;
      const copied = extractCardCopyText(card);
      if (!copied) return;
      copyTextToClipboard(copied);
      showCopiedFeedback(textBtn, "text", timers);
      if (hasLegacyRuntimeLock) event.stopPropagation();
    },
    { signal, capture: hasLegacyRuntimeLock },
  );

  dom.root.addEventListener(
    "beforematch",
    (event) => {
      const target = event.target as HTMLElement | null;
      const body = target?.closest<HTMLElement>(".entry-card-body");
      const card = body?.closest<HTMLElement>(".entry-card--collapsible");
      if (card && !isCollapsibleCardOpen(card)) {
        setCollapsibleCardOpen(card, true);
      }
    },
    { signal, capture: true },
  );
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    return true;
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

function isSlashShortcut(event: KeyboardEvent): boolean {
  return event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;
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
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (hash) revealAnchorById(hash, timers, onRevealFiltered);
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.defaultPrevented) return;
      if (!dom.searchInput || !isSlashShortcut(event)) return;
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      if (isEditableElement(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      dom.searchInput.focus();
      dom.searchInput.select();
    },
    { signal },
  );
}

function bindPrintExpansion(dom: SphereCatalogDom, signal: AbortSignal): void {
  const openedForPrint = new Set<HTMLElement>();

  window.addEventListener(
    "beforeprint",
    () => {
      const collapsibleCards = dom.root.querySelectorAll<HTMLElement>(
        ".entry-card--collapsible",
      );
      for (const card of collapsibleCards) {
        if (!isCollapsibleCardOpen(card)) {
          setCollapsibleCardOpen(card, true);
          openedForPrint.add(card);
        }
      }
    },
    { signal },
  );

  window.addEventListener(
    "afterprint",
    () => {
      for (const card of openedForPrint) {
        setCollapsibleCardOpen(card, false);
      }
      openedForPrint.clear();
    },
    { signal },
  );
}

function setAllCollapsibleCardsOpen(
  dom: SphereCatalogDom,
  open: boolean,
): void {
  for (const card of [...dom.overviewCards, ...dom.cards]) {
    if (card.classList.contains("entry-card--collapsible")) {
      setCollapsibleCardOpen(card, open);
    }
  }
}

function bindFilterControls(
  dom: SphereCatalogDom,
  state: SphereFilterState,
  apply: () => void,
  reset: () => void,
  signal: AbortSignal,
): void {
  dom.searchInput?.addEventListener(
    "input",
    () => {
      state.q = normalizeQuery(dom.searchInput?.value ?? "");
      apply();
    },
    { signal },
  );

  dom.searchInput?.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      if (state.q) {
        state.q = "";
        apply();
      } else {
        dom.searchInput?.blur();
      }
    },
    { signal },
  );

  dom.searchClear?.addEventListener(
    "click",
    () => {
      state.q = "";
      apply();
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
          apply();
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
        setAllCollapsibleCardsOpen(dom, state.view === "full");
        apply();
      },
      { signal },
    );
  }

  dom.tagSelect?.addEventListener(
    "change",
    () => {
      state.tag = dom.tagSelect?.value ?? "all";
      apply();
    },
    { signal },
  );

  dom.bookSelect?.addEventListener(
    "change",
    () => {
      state.book = dom.bookSelect?.value ?? "all";
      apply();
    },
    { signal },
  );

  dom.resetBtn?.addEventListener("click", reset, { signal });
  dom.emptyResetBtn?.addEventListener("click", reset, { signal });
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

function ensureSpherePrefsLink(emptyEl: HTMLElement): HTMLAnchorElement {
  const existing = emptyEl.querySelector<HTMLAnchorElement>(
    "#sphere-empty-prefs",
  );
  if (existing) return existing;
  const link = document.createElement("a");
  link.id = "sphere-empty-prefs";
  link.className = "btn";
  link.href = url("/preferences/");
  link.textContent = "Open Content Preferences";
  link.hidden = true;
  emptyEl.appendChild(link);
  return link;
}

function setEmptyCopy(
  emptyEl: HTMLElement,
  selector: ".sphere-empty-title" | ".sphere-empty-hint",
  key: "defaultTitle" | "defaultHint",
  override: string | null,
): void {
  const el = emptyEl.querySelector<HTMLElement>(selector);
  if (!el) return;
  if (override !== null) {
    el.dataset[key] ??= el.textContent ?? "";
    el.textContent = override;
  } else if (el.dataset[key] !== undefined) {
    el.textContent = el.dataset[key];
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
    "defaultTitle",
    hiddenByPrefs
      ? "All entries on this page are hidden by your Content Preferences."
      : null,
  );
  setEmptyCopy(
    emptyEl,
    ".sphere-empty-hint",
    "defaultHint",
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

function syncStatusUi(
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
    const matches = matchesSphereCard(card, state);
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
    cleanupSpherePage = () => {};
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  const timers: ReturnType<typeof setTimeout>[] = [];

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

  const applyFilters = () => applySphereFilters(dom, state, defaultView);

  const resetFilters = (focusSearch = true) => {
    state.q = DEFAULT_STATE.q;
    state.tier = DEFAULT_STATE.tier;
    state.tag = DEFAULT_STATE.tag;
    state.book = DEFAULT_STATE.book;
    applyFilters();
    if (focusSearch) dom.searchInput?.focus();
  };

  bindCollapseControls(dom, signal);
  bindFilterControls(
    dom,
    state,
    applyFilters,
    () => resetFilters(true),
    signal,
  );
  bindCardInteractions(dom, signal, timers);
  bindNavigationAndShortcuts(dom, signal, timers, () => resetFilters(false));
  bindPrintExpansion(dom, signal);

  document.addEventListener("spheres:preferences-applied", applyFilters, {
    signal,
  });

  const hasPrefHidden = dom.cards.some(
    (card) => card.dataset.prefHidden === "true",
  );
  setAllCollapsibleCardsOpen(dom, state.view === "full");
  dom.root.dataset.sphereReady = "true";
  if (dom.catalog) dom.catalog.dataset.sphereReady = "true";
  if (hasActiveFilters(state) || state.view !== "full" || hasPrefHidden) {
    applyFilters();
  } else {
    if (dom.catalog) dom.catalog.dataset.density = state.view;
    applyControlsFromState(dom, state);
    syncUrlWithState(state, defaultView);
  }

  const initialHash = decodeURIComponent(window.location.hash.slice(1));
  if (initialHash) {
    revealAnchorById(initialHash, timers, () => resetFilters(false));
  }

  cleanupSpherePage = () => {
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
  };
}

export function teardownSpherePage(): void {
  cleanupSpherePage();
  cleanupSpherePage = () => {};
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
  document.addEventListener("astro:before-swap", teardownSpherePage, {
    signal,
  });
  document.addEventListener("astro:page-load", initializeSpherePage, {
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
