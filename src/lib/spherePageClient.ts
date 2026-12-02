/**
 * Client controller for `/{system}/{sphere}/` pages:
 * - Instant client-side filtering (keyword search, tier segment, tag, book)
 * - Native <details> card expand/collapse synced with Expanded/Collapsed control
 * - URL query synchronization (zero localStorage writes — SPEC V14)
 * - Synchronized category collapse/expand + hash target auto-expand
 * - One-click entry anchor link copy with accessible feedback
 * - Quick sphere switcher + mobile TOC drawer auto-close
 * - Clean AbortController teardown on Astro View Transition swap (SPEC V25/V77)
 */
import { bindCollapseToggle, setCollapsibleState } from "@/lib/collapseClient";

export interface SphereFilterState {
  q: string;
  tier: string;
  tag: string;
  book: string;
  view: "full" | "compact";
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
  toggleAllBtns: HTMLButtonElement[];
  switcherSelect: HTMLSelectElement | null;
  mobileToc: HTMLDetailsElement | null;
  cards: HTMLElement[];
  sections: HTMLElement[];
  groups: HTMLElement[];
  toggles: HTMLButtonElement[];
}

const DEFAULT_STATE: SphereFilterState = {
  q: "",
  tier: "all",
  tag: "all",
  book: "all",
  view: "full",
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

export function readStateFromUrl(
  search: string,
  validTiers: Set<string>,
  validTags: Set<string>,
  validBooks: Set<string>,
): SphereFilterState {
  const params = new URLSearchParams(search);
  const q = normalizeQuery(params.get("q") ?? "");
  const tierParam = params.get("tier") ?? "all";
  const tagParam = params.get("tag") ?? "all";
  const bookParam = params.get("book") ?? "all";
  const viewParam = params.get("view") === "compact" ? "compact" : "full";

  return {
    q,
    tier: validTiers.has(tierParam) ? tierParam : "all",
    tag: validTags.has(tagParam) ? tagParam : "all",
    book: validBooks.has(bookParam) ? bookParam : "all",
    view: viewParam,
  };
}

function syncUrlWithState(state: SphereFilterState): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.tier !== "all") params.set("tier", state.tier);
  if (state.tag !== "all") params.set("tag", state.tag);
  if (state.book !== "all") params.set("book", state.book);
  if (state.view === "compact") params.set("view", "compact");

  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl !== currentUrl) {
    window.history.replaceState(null, "", nextUrl);
  }
}

function querySphereDom(): SphereCatalogDom | null {
  const root = document.querySelector<HTMLElement>("[data-sphere-page]");
  if (!root) return null;

  return {
    root,
    catalog: root.querySelector<HTMLElement>("[data-sphere-catalog]"),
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
    toggleAllBtns: Array.from(
      root.querySelectorAll<HTMLButtonElement>("[data-toggle-all-sections]"),
    ),
    switcherSelect: document.getElementById(
      "sphere-switcher",
    ) as HTMLSelectElement | null,
    mobileToc: root.querySelector<HTMLDetailsElement>(".sphere-mobile-toc"),
    cards: Array.from(
      root.querySelectorAll<HTMLElement>("[data-sphere-catalog-card]"),
    ),
    sections: Array.from(root.querySelectorAll<HTMLElement>(".section-block")),
    groups: Array.from(root.querySelectorAll<HTMLElement>(".section-group")),
    toggles: Array.from(
      root.querySelectorAll<HTMLButtonElement>(".section-heading-toggle"),
    ),
  };
}

function sectionTarget(btn: HTMLButtonElement): HTMLElement | null {
  const catId = btn.dataset.catId;
  return catId ? document.getElementById(`${catId}-entries`) : null;
}

function syncToggleAllLabel(dom: SphereCatalogDom): void {
  if (dom.toggleAllBtns.length === 0) return;
  const visibleToggles = dom.toggles.filter(
    (btn) => !btn.closest<HTMLElement>(".section-block")?.hidden,
  );
  if (visibleToggles.length === 0) return;
  const anyExpanded = visibleToggles.some(
    (btn) => btn.getAttribute("aria-expanded") !== "false",
  );
  const label = anyExpanded ? "Collapse all" : "Expand all";
  for (const btn of dom.toggleAllBtns) {
    btn.textContent = label;
    btn.setAttribute("aria-pressed", String(!anyExpanded));
  }
}

function syncTocForFilter(filtered: boolean): void {
  const nav = document.querySelector<HTMLElement>(".toc");
  if (!nav) return;

  nav.querySelectorAll<HTMLElement>(".toc-category").forEach((cat) => {
    const subLinks = Array.from(
      cat.querySelectorAll<HTMLElement>("[data-toc-item]"),
    );
    if (subLinks.length === 0) return;
    const eligibleCount = subLinks.filter(
      (link) => link.dataset.prefHidden !== "true",
    ).length;
    const visibleCount = subLinks.filter((link) => !link.hidden).length;
    cat.hidden = visibleCount === 0;
    const meta = cat.querySelector<HTMLElement>(".toc-cat-level");
    if (meta && cat.dataset.tocSection !== "overview") {
      meta.textContent =
        filtered && visibleCount !== eligibleCount
          ? `${visibleCount}/${eligibleCount}`
          : String(visibleCount);
    }
  });

  nav.querySelectorAll<HTMLElement>(".toc-group").forEach((group) => {
    const cats = Array.from(
      group.querySelectorAll<HTMLElement>(".toc-category"),
    );
    if (cats.length === 0) return;
    group.hidden = !cats.some((cat) => !cat.hidden);
  });

  document.dispatchEvent(
    new CustomEvent("class-feature-collapse", {
      detail: { id: "sphere-filter", collapsed: false },
    }),
  );
}

function syncCardTocLink(card: HTMLElement, filterHidden: boolean): void {
  const id = card.id;
  if (!id) return;
  const escaped = escapeId(id);
  document
    .querySelectorAll<HTMLElement>(`.toc a[data-toc-item="${escaped}"]`)
    .forEach((link) => {
      link.dataset.filterHidden = String(filterHidden);
      link.hidden = filterHidden || link.dataset.prefHidden === "true";
    });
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
  const eligible = cards.filter(
    (card) => card.dataset.prefHidden !== "true",
  ).length;
  const visible = cards.filter((card) => !card.hidden).length;
  section.hidden = visible === 0;

  const countEl = section.querySelector<HTMLElement>("[data-section-count]");
  if (countEl) {
    countEl.textContent =
      filtered && visible !== eligible
        ? `${visible} of ${eligible}`
        : String(visible);
  }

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

function revealAnchorById(
  id: string,
  dom: SphereCatalogDom,
  timers: ReturnType<typeof setTimeout>[],
): HTMLElement | null {
  if (!id) return null;
  const target = document.getElementById(id);
  if (!target) return null;
  expandCollapsedAncestor(target);
  const detailsCard = target.closest<HTMLDetailsElement>(
    "details[data-sphere-catalog-card]",
  );
  if (detailsCard) detailsCard.open = true;
  highlightHashTarget(target, timers);
  syncToggleAllLabel(dom);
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

function bindCardInteractions(
  dom: SphereCatalogDom,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
): void {
  dom.root.addEventListener(
    "click",
    (event) => {
      const target = event.target as HTMLElement | null;
      const anchorBtn =
        target?.closest<HTMLButtonElement>("[data-anchor-copy]");
      if (anchorBtn) {
        const anchorId = anchorBtn.dataset.anchorCopy;
        if (!anchorId) return;
        const fullUrl = `${window.location.origin}${window.location.pathname}#${anchorId}`;
        window.history.replaceState(null, "", `#${anchorId}`);
        copyTextToClipboard(fullUrl);
        showCopiedFeedback(anchorBtn, "link", timers);
        return;
      }

      const textBtn = target?.closest<HTMLButtonElement>("[data-text-copy]");
      if (!textBtn) return;
      const card = textBtn.closest<HTMLElement>(".entry-card-block");
      if (!card) return;
      const copied = extractCardCopyText(card);
      if (!copied) return;
      copyTextToClipboard(copied);
      showCopiedFeedback(textBtn, "text", timers);
    },
    { signal },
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
): void {
  if (dom.switcherSelect) {
    dom.switcherSelect.addEventListener(
      "change",
      () => {
        const dest = dom.switcherSelect?.value;
        if (dest) window.location.assign(dest);
      },
      { signal },
    );
  }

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
      if (hash) revealAnchorById(hash, dom, timers);
    },
    { signal },
  );

  window.addEventListener(
    "hashchange",
    () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (hash) revealAnchorById(hash, dom, timers);
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (!dom.searchInput || !isSlashShortcut(event)) return;
      if (isEditableElement(document.activeElement)) return;
      event.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
    },
    { signal },
  );
}

function setAllDetailsCardsOpen(dom: SphereCatalogDom, open: boolean): void {
  for (const card of dom.cards) {
    if (card instanceof HTMLDetailsElement) {
      card.open = open;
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
        state.view = input.value === "compact" ? "compact" : "full";
        setAllDetailsCardsOpen(dom, state.view === "full");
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

  document.addEventListener(
    "class-feature-collapse",
    () => syncToggleAllLabel(dom),
    { signal },
  );

  for (const toggleAllBtn of dom.toggleAllBtns) {
    toggleAllBtn.addEventListener(
      "click",
      () => {
        const shouldExpand = toggleAllBtn.textContent?.trim() === "Expand all";
        for (const btn of dom.toggles) {
          if (btn.closest<HTMLElement>(".section-block")?.hidden) continue;
          const entries = sectionTarget(btn);
          if (entries) {
            setCollapsibleState(btn, entries, shouldExpand, btn.dataset.catId);
          }
        }
        syncToggleAllLabel(dom);
      },
      { signal },
    );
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
      ? `Showing ${matchedTotal} of ${eligibleTotal}`
      : "";
  }
  if (dom.emptyEl) {
    dom.emptyEl.hidden = matchedTotal > 0 || eligibleTotal === 0;
  }
  for (const btn of dom.toggleAllBtns) {
    btn.hidden = matchedTotal === 0;
  }
}

function applySphereFilters(
  dom: SphereCatalogDom,
  state: SphereFilterState,
): void {
  const filtered = hasActiveFilters(state);
  let eligibleTotal = 0;
  let matchedTotal = 0;

  for (const card of dom.cards) {
    const prefHidden = card.dataset.prefHidden === "true";
    if (!prefHidden) eligibleTotal += 1;
    const matches = matchesSphereCard(card, state);
    const filterHidden = !prefHidden && !matches;
    card.dataset.filterHidden = String(filterHidden);
    card.hidden = prefHidden || filterHidden;
    syncCardTocLink(card, filterHidden);
    if (matches) matchedTotal += 1;
  }

  if (dom.catalog) dom.catalog.dataset.density = state.view;
  syncSectionCountsAndVisibility(dom, filtered);
  syncTocForFilter(filtered);
  applyControlsFromState(dom, state);
  syncStatusUi(dom, filtered, matchedTotal, eligibleTotal);
  syncToggleAllLabel(dom);
  syncUrlWithState(state);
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

  const state = readStateFromUrl(
    window.location.search,
    validTiers,
    validTags,
    validBooks,
  );

  const applyFilters = () => applySphereFilters(dom, state);

  const resetFilters = () => {
    state.q = DEFAULT_STATE.q;
    state.tier = DEFAULT_STATE.tier;
    state.tag = DEFAULT_STATE.tag;
    state.book = DEFAULT_STATE.book;
    applyFilters();
    dom.searchInput?.focus();
  };

  bindCollapseControls(dom, signal);
  bindFilterControls(dom, state, applyFilters, resetFilters, signal);
  bindCardInteractions(dom, signal, timers);
  bindNavigationAndShortcuts(dom, signal, timers);

  document.addEventListener("spheres:preferences-applied", applyFilters, {
    signal,
  });

  if (state.view === "compact") {
    setAllDetailsCardsOpen(dom, false);
  }
  applyFilters();

  const initialHash = decodeURIComponent(window.location.hash.slice(1));
  if (initialHash) revealAnchorById(initialHash, dom, timers);

  cleanupSpherePage = () => {
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
  };
}

export function teardownSpherePage(): void {
  cleanupSpherePage();
  cleanupSpherePage = () => {};
}

const runtimeKey = "__spheresWikiSpherePageRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };
if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", teardownSpherePage);
  document.addEventListener("astro:page-load", initializeSpherePage);
}
