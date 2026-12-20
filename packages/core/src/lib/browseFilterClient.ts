/**
 * Shared browse-filter client for catalog pages (`/feats/`, `/magic-items/`).
 * Thin DOM adapter over the pure logic in `browseFilter.ts`:
 * owns TomSelect wiring, the debounced text search, the optional lazy
 * description-match mode, URL-state sync, and the dynamic browse heading —
 * against the generic DOM contract emitted by `BrowseControls.astro` +
 * `BrowseTable.astro`.
 *
 * SPEC compliance:
 *  - binds on `astro:page-load`, never `DOMContentLoaded` (V25)
 *  - filters by toggling the `hidden` attribute on server-rendered rows, so no
 *    JS-injected scoped class is needed (V50)
 *  - all dropdowns go through `createTomSelect()` (SPEC §5)
 *  - text input debounced at 220ms to match `/search/`
 *  - full state (q, system, category, tags, desc) lives in query params (§10);
 *    the sort order does not
 */

import {
  type ClientEntryPolicy,
  getClientEntryPolicy,
} from "../contracts/entryPolicy";
import { scrollToAnchor } from "./anchorScroll";
import {
  type BrowseColumn,
  type BrowseSortType,
  browseColumnClass,
  DEFAULT_BROWSE_COLUMNS,
  resolveColumnSortType,
} from "./browseColumns";
import {
  type BrowseRowData,
  type BrowseSortState,
  type BrowseState,
  compareLetters,
  compareNames,
  compareRowsByNumber,
  compareRowsByPrice,
  compareRowsByText,
  DEFAULT_SORT,
  hasActiveBrowseFilters,
  letterOf,
  nextSortState,
  parseBrowseParams,
  parseNumericSortValue,
  parsePagesHash,
  rowPassesFilters,
  serializeBrowseParams,
} from "./browseFilter";
import { bindJumpScrubber } from "./jumpScrubber";
import type { ClientSystemSummary } from "./systems";
import { url } from "./url";

type TomSelectModule = typeof import("./tomSelectInit");
let tomSelectModulePromise: Promise<TomSelectModule> | null = null;

function loadTomSelectModule(): Promise<TomSelectModule> {
  tomSelectModulePromise ??= import("./tomSelectInit");
  return tomSelectModulePromise;
}

const DEBOUNCE_MS = 220;
const activeSelects = new Set<Selectable>();
const activeContexts = new Set<Ctx>();

type Selectable = {
  destroy(): void;
  setValue(v: string | string[], silent?: boolean): void;
  focus?(): void;
  open?(): void;
};

interface BrowseEls {
  root: HTMLElement;
  search: HTMLInputElement;
  desc: HTMLInputElement | null;
  descStatus: HTMLElement | null;
  system: HTMLSelectElement | null;
  category: HTMLSelectElement | null;
  tags: HTMLSelectElement | null;
  heading: HTMLElement;
  table: HTMLElement;
  empty: HTMLElement;
  emptyMsg: HTMLElement;
  emptyPref: HTMLAnchorElement | null;
  reset: HTMLButtonElement;
  activeBar: HTMLElement | null;
  activeText: HTMLElement | null;
  activeReset: HTMLElement | null;
  countEl: HTMLElement | null;
  jump: HTMLElement | null;
  jumpLoupe: HTMLElement | null;
}

interface Ctx {
  els: BrowseEls;
  noun: string;
  columns: readonly BrowseColumn[];
  sort: BrowseSortState;
  systemLabels: Map<string, string>;
  categoryLabels: Map<string, string>;
  tagLabels: Map<string, string> | null;
  books: string[];
  searchCache: WeakMap<HTMLElement, string>;
  tailSearchCache: WeakMap<TailRow, string>;
  unmountedTail: TailRow[];
  tailLabels: Record<string, string>;
  tailTooltips: Record<string, TailTooltip>;
  instances: Record<string, Selectable | null>;
  selectsReady: Promise<void> | null;
  descText: { value: Record<string, string> | null };
  debounce: ReturnType<typeof setTimeout> | null;
  destroyed: boolean;
  tailLoaded: boolean;
  tailFailed: boolean;
  tailRequest: Promise<void> | null;
  /** Newest scrubbed letter that still waits for the tail rows. */
  pendingScrubLetter: string | null;
  controller: AbortController;
  systems: Readonly<Record<string, ClientSystemSummary>>;
  tailUrl: string;
  tailDefer: boolean;
  searchTextUrl: string;
}

function trackSelect(instance: Selectable | null): Selectable | null {
  if (!instance) return null;
  activeSelects.add(instance);
  return instance;
}

function destroyActiveSelects(): void {
  for (const instance of activeSelects) instance.destroy();
  activeSelects.clear();
}

function destroyActiveContexts(): void {
  for (const ctx of activeContexts) {
    ctx.destroyed = true;
    ctx.controller.abort();
    clearDebounce(ctx);
    ctx.unmountedTail.length = 0;
  }
  activeContexts.clear();
}

document.addEventListener("astro:before-swap", () => {
  destroyActiveContexts();
  destroyActiveSelects();
});

function coreReady(els: BrowseEls): boolean {
  return Boolean(els.search && els.table && els.heading);
}

/** Collect the browse DOM; returns null if the mandatory nodes are absent. */
function collectEls(): BrowseEls | null {
  const root = document.querySelector<HTMLElement>("[data-browse-root]");
  if (!root) return null;
  const p = root.dataset.browseRoot || "browse";
  const id = <T extends HTMLElement>(s: string) =>
    document.getElementById(`${p}-${s}`) as T;
  const empty = id<HTMLElement>("empty");
  const els: BrowseEls = {
    root,
    search: id<HTMLInputElement>("search"),
    desc: id<HTMLInputElement>("desc"),
    descStatus: id<HTMLElement>("desc-status"),
    system: id<HTMLSelectElement>("system"),
    category: id<HTMLSelectElement>("category"),
    tags: id<HTMLSelectElement>("tags"),
    heading: id<HTMLElement>("heading"),
    table: id<HTMLElement>("table"),
    empty,
    emptyMsg: empty?.querySelector(".browse-empty-msg") as HTMLElement,
    emptyPref:
      empty?.querySelector<HTMLAnchorElement>(".browse-empty-pref-link") ??
      null,
    reset: id<HTMLButtonElement>("reset"),
    activeBar: id<HTMLElement>("active-bar"),
    activeText: id<HTMLElement>("active-text"),
    activeReset: id<HTMLElement>("active-reset"),
    countEl: id<HTMLElement>("count"),
    jump: id<HTMLElement>("jump"),
    jumpLoupe: id<HTMLElement>("jump-loupe"),
  };
  return coreReady(els) ? els : null;
}

function ds(row: HTMLElement, key: string): string {
  return row.dataset[key] ?? "";
}

function rowHref(row: HTMLElement): string {
  const attrHref = ds(row, "href");
  if (attrHref) return attrHref;
  return (
    row
      .querySelector<HTMLAnchorElement>(
        ".browse-name-link, .browse-cell-name a",
      )
      ?.getAttribute("href") ?? ""
  );
}

function appendMappedTokens(
  parts: string[],
  raw: string,
  resolve: (token: string) => string | undefined,
): void {
  if (!raw) return;
  for (const token of raw.split(" ")) {
    if (!token) continue;
    const label = resolve(token);
    if (label) parts.push(label);
  }
}

function getTagLabels(ctx: Ctx): Map<string, string> {
  if (!ctx.tagLabels) {
    ctx.tagLabels = collectCategoryLabels(ctx.els.tags);
  }
  return ctx.tagLabels;
}

function collectSystemIds(ctx: Ctx): string[] {
  const ids = new Set<string>(Object.keys(ctx.systems));
  for (const id of ctx.systemLabels.keys()) {
    if (id) ids.add(id);
  }
  return [...ids];
}

function buildRowSearchText(ctx: Ctx, row: HTMLElement): string {
  const parts: string[] = [row.textContent ?? ""];
  appendMappedTokens(
    parts,
    ds(row, "system"),
    (sys) => ctx.systemLabels.get(sys) ?? ctx.systems[sys]?.shortLabel ?? sys,
  );
  const cat = ds(row, "category");
  const catLabel = cat ? ctx.categoryLabels.get(cat) : undefined;
  if (catLabel) parts.push(catLabel);
  const tagLabels = getTagLabels(ctx);
  appendMappedTokens(parts, ds(row, "tags"), (id) => tagLabels.get(id) ?? id);
  const rawBook = ds(row, "b");
  const book = rawBook ? ctx.books[Number(rawBook)] : undefined;
  if (book) parts.push(book);
  const extra = ds(row, "x");
  if (extra) parts.push(extra);
  return parts.join(" ").toLowerCase();
}

function rowSearchText(ctx: Ctx, row: HTMLElement): string {
  if (row.dataset.search !== undefined) return row.dataset.search;
  let cached = ctx.searchCache.get(row);
  if (cached === undefined) {
    cached = buildRowSearchText(ctx, row);
    ctx.searchCache.set(row, cached);
  }
  return cached;
}

function isEntryAllowed(
  system: string,
  provenance: string,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): boolean {
  if (!provenance) return true;
  const key = `${system}\0${provenance}`;
  const cached = visCache.get(key);
  if (cached !== undefined) return cached;
  const allowed = policy.isEntryVisible(system, provenance);
  visCache.set(key, allowed);
  return allowed;
}

function matchesQueryText(
  name: string,
  state: BrowseState,
  descText: Record<string, string> | null,
  getSearch: () => string,
  getHref: () => string,
): boolean {
  if (!state.q) return true;
  const q = state.q.toLowerCase();
  if (name.includes(q) || getSearch().includes(q)) return true;
  if (state.desc && descText) return (descText[getHref()] ?? "").includes(q);
  return false;
}

function readRowFilterData(row: HTMLElement, needTags: boolean): BrowseRowData {
  return {
    name: ds(row, "name"),
    search: "",
    system: ds(row, "system"),
    provenance: ds(row, "provenance"),
    category: ds(row, "category"),
    tags: needTags ? ds(row, "tags").split(" ").filter(Boolean) : [],
    href: "",
  };
}

function currentState(els: BrowseEls): BrowseState {
  return {
    q: els.search.value.trim(),
    system: els.system?.value ?? "",
    category: els.category?.value ?? "",
    tags: els.tags
      ? Array.from(els.tags.selectedOptions).map((o) => o.value)
      : [],
    desc: els.desc?.checked ?? false,
  };
}

/** Filter one row; returns whether preference rules allow it and whether it is visible. */
function applyRowVisibility(
  ctx: Ctx,
  row: HTMLElement,
  state: BrowseState,
  descText: Record<string, string> | null,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): { allowed: boolean; visible: boolean } {
  const data = readRowFilterData(row, state.tags.length > 0);
  const allowed = isEntryAllowed(
    data.system,
    data.provenance ?? "",
    policy,
    visCache,
  );
  const visible =
    allowed &&
    rowPassesFilters(data, state) &&
    matchesQueryText(
      data.name,
      state,
      descText,
      () => rowSearchText(ctx, row),
      () => rowHref(row),
    );
  const nextHidden = !visible;
  if (row.hidden !== nextHidden) row.hidden = nextHidden;
  return { allowed, visible };
}

function applyGroup(
  ctx: Ctx,
  group: HTMLElement,
  state: BrowseState,
  descText: Record<string, string> | null,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): { visible: number; eligible: number; total: number } {
  let visible = 0;
  let eligible = 0;
  let total = 0;
  group.querySelectorAll<HTMLElement>(".browse-row").forEach((row) => {
    total += 1;
    const result = applyRowVisibility(
      ctx,
      row,
      state,
      descText,
      policy,
      visCache,
    );
    if (result.allowed) eligible += 1;
    if (result.visible) visible += 1;
  });
  const nextHidden = visible === 0;
  if (group.hidden !== nextHidden) group.hidden = nextHidden;
  return { visible, eligible, total };
}

function formatCategoryHeading(label: string, noun: string): string {
  const lower = label.toLowerCase();
  const nounLower = noun.toLowerCase();
  if (
    lower.endsWith(nounLower) ||
    (nounLower === "pages" &&
      (lower === "prestige classes" ||
        lower.endsWith("articles") ||
        lower === "example builds"))
  ) {
    return `Browse ${label}`;
  }
  return `Browse ${label} ${noun}`;
}

function updateHeading(ctx: Ctx, category: string): void {
  if (
    !ctx.els.heading.dataset.browseNoun ||
    ctx.els.heading.dataset.staticHeading === "true"
  ) {
    return;
  }
  const label = ctx.categoryLabels.get(category);
  const next = category
    ? formatCategoryHeading(label ?? category, ctx.noun)
    : `Browse All ${ctx.noun}`;
  if (ctx.els.heading.textContent !== next) {
    ctx.els.heading.textContent = next;
  }
}

function letterGroup(ctx: Ctx, letter: string): HTMLElement | null {
  return ctx.els.table.querySelector<HTMLElement>(
    `.browse-letter-group[data-letter="${letter}"]`,
  );
}

/** Non-name column sorts put every row in one flat group instead of letter groups. */
function isFlatSort(sort: BrowseSortState): boolean {
  return sort.column !== null && sort.column !== "name";
}

function isDefaultSort(sort: BrowseSortState): boolean {
  return (
    sort.column === DEFAULT_SORT.column &&
    sort.direction === DEFAULT_SORT.direction
  );
}

/** Reflect active sort column and direction on sortable table headers. */
function syncSortHeaders(ctx: Ctx): void {
  ctx.els.table
    .querySelectorAll<HTMLElement>("thead th[data-sort-col]")
    .forEach((th) => {
      const col = th.dataset.sortCol;
      const ariaSort =
        col === ctx.sort.column
          ? ctx.sort.direction === "desc"
            ? "descending"
            : "ascending"
          : "none";
      if (th.getAttribute("aria-sort") !== ariaSort) {
        th.setAttribute("aria-sort", ariaSort);
      }
    });
}

/** Disable letters with nothing to show. Unloaded letters stay enabled.
    Non-name orders have no letter groups, so they disable the strip. */
function syncJumpStrip(ctx: Ctx): void {
  const buttons =
    ctx.els.jump?.querySelectorAll<HTMLButtonElement>("[data-letter-jump]");
  if (!buttons || buttons.length === 0) return;
  const flat = isFlatSort(ctx.sort);
  const groupHidden = new Map<string, boolean>();
  if (!flat) {
    ctx.els.table
      .querySelectorAll<HTMLElement>(".browse-letter-group")
      .forEach((group) => {
        const letter = group.dataset.letter;
        if (letter) groupHidden.set(letter, group.hidden);
      });
  }
  buttons.forEach((btn) => {
    const letter = btn.dataset.letterJump ?? "";
    const nextDisabled =
      flat ||
      (groupHidden.has(letter)
        ? (groupHidden.get(letter) ?? false)
        : ctx.tailLoaded);
    if (btn.disabled !== nextDisabled) btn.disabled = nextDisabled;
  });
}

function formatBrowseCountText(
  visible: number,
  eligible: number,
  knownTotal: number | null,
  hasPendingTail: boolean,
  nounLabel: string,
): string {
  if (hasPendingTail) {
    return knownTotal !== null
      ? `Showing ${visible} of ${knownTotal} ${nounLabel}`
      : `Showing ${visible} of ${eligible}+ ${nounLabel}…`;
  }
  return visible === eligible
    ? `Showing ${visible} ${nounLabel}`
    : `Showing ${visible} of ${eligible} ${nounLabel}`;
}

function syncActiveBar(
  ctx: Ctx,
  state: BrowseState,
  visible: number,
  eligible: number,
): void {
  const active = visible > 0 && hasActiveBrowseFilters(state);
  const nounLabel = ctx.noun.toLowerCase();
  const hasPendingTail =
    !ctx.tailLoaded && !ctx.tailFailed && Boolean(ctx.tailUrl);
  const declaredTotal = Number(ctx.els.countEl?.dataset.totalCount || 0);
  const knownTotal =
    hasPendingTail && declaredTotal > eligible ? declaredTotal : null;
  const totalText = hasPendingTail
    ? String(knownTotal ?? `${eligible}+`)
    : `${eligible}`;
  if (ctx.els.activeBar) {
    ctx.els.activeBar.hidden = !active;
  }
  if (ctx.els.activeText) {
    ctx.els.activeText.textContent = `Showing ${visible} of ${totalText} ${nounLabel}`;
  }
  if (!ctx.els.countEl) return;
  ctx.els.countEl.hidden = active || visible === 0;
  if (!active && visible > 0) {
    ctx.els.countEl.textContent = formatBrowseCountText(
      visible,
      eligible,
      knownTotal,
      hasPendingTail,
      nounLabel,
    );
  }
}

function ensureEmptyPrefLink(ctx: Ctx): HTMLAnchorElement {
  if (!ctx.els.emptyPref) {
    const link = document.createElement("a");
    link.className = "browse-empty-pref-link btn";
    link.href = ctx.els.table.dataset.preferencesHref ?? url("/preferences/");
    link.textContent = "Open Content Preferences";
    link.hidden = true;
    ctx.els.empty.appendChild(link);
    ctx.els.emptyPref = link;
  }
  return ctx.els.emptyPref;
}

function setEmptyPrefHidden(ctx: Ctx, hidden: boolean): void {
  if (ctx.els.emptyPref) ctx.els.emptyPref.hidden = hidden;
}

function resolveEmptyStateContent(
  ctx: Ctx,
  state: BrowseState,
  eligible: number,
  total: number,
): { msg: string; showPref: boolean; hideReset: boolean } {
  const noun = ctx.noun.toLowerCase();
  const tailPending =
    !ctx.tailLoaded && !ctx.tailFailed && Boolean(ctx.tailUrl);
  if (tailPending) {
    return {
      msg: `Loading remaining ${noun}…`,
      showPref: false,
      hideReset: !hasActiveBrowseFilters(state),
    };
  }
  if (total > 0 && eligible === 0) {
    return {
      msg: `All ${noun} are hidden by your Content Preferences.`,
      showPref: true,
      hideReset: !hasActiveBrowseFilters(state),
    };
  }
  return {
    msg: `No ${noun} match your search and filters.`,
    showPref: false,
    hideReset: false,
  };
}

function syncEmptyState(
  ctx: Ctx,
  state: BrowseState,
  visible: number,
  eligible: number,
  total: number,
): void {
  ctx.els.empty.hidden = visible !== 0;
  if (visible !== 0) {
    setEmptyPrefHidden(ctx, true);
    ctx.els.reset.hidden = false;
    return;
  }
  const next = resolveEmptyStateContent(ctx, state, eligible, total);
  ctx.els.emptyMsg.textContent = next.msg;
  if (next.showPref) ensureEmptyPrefLink(ctx).hidden = false;
  else setEmptyPrefHidden(ctx, true);
  ctx.els.reset.hidden = next.hideReset;
}

function syncUrl(state: BrowseState): void {
  const qs = serializeBrowseParams(state);
  const nextSearch = qs ? `?${qs}` : "";
  if (window.location.search === nextSearch) return;
  const nextUrl =
    (nextSearch || window.location.pathname) + window.location.hash;
  history.replaceState(history.state, "", nextUrl);
}

function apply(ctx: Ctx, options: { forceSort?: boolean } = {}): void {
  if (ctx.destroyed) return;
  const state = currentState(ctx.els);
  if (
    !ctx.tailLoaded &&
    !ctx.tailFailed &&
    ctx.tailUrl &&
    hasActiveBrowseFilters(state)
  ) {
    void loadBrowseTail(ctx);
  }
  const policy = getClientEntryPolicy();
  const visCache = new Map<string, boolean>();
  const tailResult = materializeMatchingTail(ctx, state, policy, visCache);
  if (
    (options.forceSort || tailResult.mountedCount > 0) &&
    !isDefaultSort(ctx.sort)
  ) {
    applySort(ctx);
  }
  let visible = 0;
  let eligible = tailResult.unmountedEligible;
  let total = tailResult.unmountedTotal;
  ctx.els.table
    .querySelectorAll<HTMLElement>(".browse-letter-group, .browse-flat-group")
    .forEach((g) => {
      const counts = applyGroup(
        ctx,
        g,
        state,
        ctx.descText.value,
        policy,
        visCache,
      );
      visible += counts.visible;
      eligible += counts.eligible;
      total += counts.total;
    });
  updateHeading(ctx, state.category);
  syncActiveBar(ctx, state, visible, eligible);
  syncJumpStrip(ctx);
  syncEmptyState(ctx, state, visible, eligible, total);
  syncUrl(state);
}

function orderedGroups(els: BrowseEls, mode: string): HTMLElement[] {
  const groups = Array.from(
    els.table.querySelectorAll<HTMLElement>(".browse-letter-group"),
  );
  groups.sort((a, b) =>
    compareLetters(a.dataset.letter ?? "", b.dataset.letter ?? ""),
  );
  return mode === "desc" ? groups.reverse() : groups;
}

function rowsInOrder(group: HTMLElement, mode: string): HTMLElement[] {
  const rows = Array.from(group.querySelectorAll<HTMLElement>(".browse-row"));
  const direction = mode === "desc" ? "desc" : "asc";
  return rows.sort((a, b) =>
    compareNames(a.dataset.name ?? "", b.dataset.name ?? "", direction),
  );
}

function ensureLetterGroup(
  ctx: Ctx,
  table: HTMLElement,
  letter: string,
  initialHidden = isFlatSort(ctx.sort),
): HTMLElement {
  const existing = letterGroup(ctx, letter);
  if (existing) return existing;
  const group = createLetterGroup(letter);
  // A flat column order shows only the flat group, and active filters may hide
  // every row in a newly loaded letter group before `applySort`/`apply` finish.
  group.hidden = initialHidden;
  const hash = letter !== "#" ? letterGroup(ctx, "#") : null;
  return hash ? table.insertBefore(group, hash) : table.appendChild(group);
}

/** The server renders this group; create it for tables that lack one. */
function flatGroup(table: HTMLElement): HTMLElement {
  const existing = table.querySelector<HTMLElement>(".browse-flat-group");
  if (existing) return existing;
  const group = document.createElement("tbody");
  group.className = "browse-flat-group";
  return table.appendChild(group);
}

function priceOf(row: HTMLElement): number | null {
  const raw = row.dataset.price;
  return raw ? Number(raw) : null;
}

function detailWrapText(el: HTMLElement): string {
  let out = "";
  for (const child of el.childNodes) {
    if (
      child.nodeType === 1 &&
      (child as HTMLElement).classList.contains("browse-detail-tip")
    ) {
      continue;
    }
    out += child.textContent ?? "";
  }
  return out;
}

function tagListText(el: HTMLElement): string {
  const pills: string[] = [];
  for (const child of el.children) {
    const text = child.textContent?.trim();
    if (text) pills.push(text);
  }
  return pills.join(" ");
}

function cellNodeText(node: ChildNode): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType !== 1) return "";
  const el = node as HTMLElement;
  if (
    el.classList.contains("browse-cell-label") ||
    el.classList.contains("browse-blank") ||
    el.classList.contains("browse-detail-tip")
  ) {
    return "";
  }
  if (el.classList.contains("browse-detail-wrap")) return detailWrapText(el);
  if (el.classList.contains("browse-tag-list")) return tagListText(el);
  return el.textContent ?? "";
}

/** Extract visible cell text for sorting, skipping mobile labels and tooltips. */
function cellSortText(td: HTMLElement | undefined): string {
  if (!td) return "";
  let out = "";
  for (const node of td.childNodes) out += cellNodeText(node);
  const trimmed = out.replace(/\s+/g, " ").trim();
  return trimmed === "—" ? "" : trimmed;
}

function parseSortType(raw: string | undefined): BrowseSortType | undefined {
  if (raw === "price" || raw === "number" || raw === "text") return raw;
  return undefined;
}

function resolveSortColumnMeta(
  ctx: Ctx,
  table: HTMLElement,
  colKey: string,
): { colIndex: number; sortType: BrowseSortType } {
  const headers = Array.from(table.querySelectorAll<HTMLElement>("thead th"));
  const headerIndex = headers.findIndex((th) => th.dataset.sortCol === colKey);
  const col = ctx.columns.find((c) => c.key === colKey);
  const colIndex =
    headerIndex >= 0
      ? headerIndex
      : ctx.columns.findIndex((c) => c.key === colKey);
  const headerType =
    headerIndex >= 0
      ? parseSortType(headers[headerIndex]?.dataset.sortType)
      : undefined;
  const sortType =
    headerType ??
    (col ? resolveColumnSortType(col) : colKey === "price" ? "price" : "text");
  return { colIndex, sortType };
}

function sortByPrice(table: HTMLElement, direction: "asc" | "desc"): void {
  const keyed = Array.from(
    table.querySelectorAll<HTMLElement>(".browse-row"),
    (row) => ({ row, name: ds(row, "name"), price: priceOf(row) }),
  );
  keyed.sort((a, b) =>
    compareRowsByPrice(a.price, b.price, a.name, b.name, direction),
  );
  const flat = flatGroup(table);
  for (const item of keyed) flat.appendChild(item.row);
}

function rowCellAt(
  row: HTMLElement,
  colIndex: number,
): HTMLElement | undefined {
  if (colIndex < 0) return undefined;
  return (row as HTMLTableRowElement).cells?.[colIndex] as
    | HTMLElement
    | undefined;
}

function sortByColumn(ctx: Ctx, table: HTMLElement, column: string): void {
  const { direction } = ctx.sort;
  const { colIndex, sortType } = resolveSortColumnMeta(ctx, table, column);
  if (sortType === "price") {
    sortByPrice(table, direction);
    return;
  }
  const rows = Array.from(table.querySelectorAll<HTMLElement>(".browse-row"));
  const flat = flatGroup(table);
  if (sortType === "number") {
    const keyed = rows.map((row) => ({
      row,
      name: ds(row, "name"),
      value: parseNumericSortValue(cellSortText(rowCellAt(row, colIndex))),
    }));
    keyed.sort((a, b) =>
      compareRowsByNumber(a.value, b.value, a.name, b.name, direction),
    );
    for (const item of keyed) flat.appendChild(item.row);
    return;
  }
  const keyed = rows.map((row) => ({
    row,
    name: ds(row, "name"),
    text: cellSortText(rowCellAt(row, colIndex)),
  }));
  keyed.sort((a, b) =>
    compareRowsByText(a.text, b.text, a.name, b.name, direction),
  );
  for (const item of keyed) flat.appendChild(item.row);
}

function sortByName(ctx: Ctx, table: HTMLElement, mode: "asc" | "desc"): void {
  table
    .querySelectorAll<HTMLElement>(".browse-flat-group .browse-row")
    .forEach((row) => {
      ensureLetterGroup(ctx, table, letterOf(ds(row, "name"))).appendChild(row);
    });
  for (const group of orderedGroups(ctx.els, mode)) {
    for (const row of rowsInOrder(group, mode)) group.appendChild(row);
    table.appendChild(group);
  }
}

/** Reorder the rows to match the active column sort state. */
function applySort(ctx: Ctx): void {
  const table = ctx.els.table.querySelector("table");
  if (!table) return;
  if (isFlatSort(ctx.sort) && ctx.sort.column) {
    sortByColumn(ctx, table, ctx.sort.column);
  } else {
    sortByName(
      ctx,
      table,
      ctx.sort.column === "name" ? ctx.sort.direction : "asc",
    );
  }
  syncSortHeaders(ctx);
}

async function changeSort(ctx: Ctx, colKey: string): Promise<void> {
  clearDebounce(ctx);
  ctx.sort = nextSortState(ctx.sort, colKey);
  syncSortHeaders(ctx);
  // Any non-default order must cover the whole catalog, so load the tail first.
  if (
    !isDefaultSort(ctx.sort) &&
    !ctx.tailLoaded &&
    !ctx.tailFailed &&
    ctx.tailUrl
  ) {
    await loadBrowseTail(ctx);
    if (ctx.destroyed || ctx.tailLoaded) return;
  }
  if (ctx.destroyed) return;
  applySort(ctx);
  apply(ctx);
}

async function fetchDescText(
  endpoint: string,
  signal: AbortSignal,
): Promise<Record<string, string>> {
  const res = await fetch(endpoint, { signal });
  if (!res.ok) {
    throw new Error(`Descriptions request failed: ${res.status}`);
  }
  const parsed: unknown = await res.json();
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid descriptions payload");
  }
  return parsed as Record<string, string>;
}

function shouldSkipDescLoad(ctx: Ctx): boolean {
  return !ctx.searchTextUrl || ctx.destroyed || Boolean(ctx.descText.value);
}

function setDescStatus(ctx: Ctx, message: string | null): void {
  const el = ctx.els.descStatus;
  if (!el) return;
  el.textContent = message ?? "";
  el.hidden = !message;
}

async function loadDescText(ctx: Ctx): Promise<void> {
  if (shouldSkipDescLoad(ctx)) {
    setDescStatus(ctx, null);
    return;
  }
  setDescStatus(ctx, null);
  try {
    const descText = await fetchDescText(
      ctx.searchTextUrl,
      ctx.controller.signal,
    );
    if (ctx.destroyed) return;
    ctx.descText.value = descText;
    setDescStatus(ctx, null);
  } catch {
    if (ctx.destroyed) return;
    // Keep descText null so toggling or retrying can fetch again.
    setDescStatus(
      ctx,
      "Couldn't load descriptions. Uncheck and re-check to retry.",
    );
  }
}

function clearDebounce(ctx: Ctx): void {
  if (!ctx.debounce) return;
  clearTimeout(ctx.debounce);
  ctx.debounce = null;
}

function buildFilters(
  ctx: Ctx,
  createTomSelect: TomSelectModule["createTomSelect"],
): void {
  const onChange = () => {
    clearDebounce(ctx);
    apply(ctx);
  };
  if (ctx.els.system) {
    ctx.instances.system = trackSelect(
      createTomSelect(ctx.els.system, {
        maxItems: 1,
        plugins: ["clear_button"],
        placeholder: ctx.els.system.dataset.placeholder || "Any system…",
        onChange,
      }),
    );
  }
  if (ctx.els.category) {
    ctx.instances.category = trackSelect(
      createTomSelect(ctx.els.category, {
        maxItems: 1,
        plugins: ["clear_button"],
        placeholder: ctx.els.category.dataset.placeholder || "All categories…",
        onChange,
      }),
    );
  }
  if (ctx.els.tags) {
    ctx.instances.tags = trackSelect(
      createTomSelect(ctx.els.tags, {
        plugins: ["remove_button"],
        placeholder: ctx.els.tags.dataset.placeholder || "Any tags…",
        onChange,
      }),
    );
  }
}

function clearRawSelects(els: BrowseEls): void {
  if (els.system) els.system.value = "";
  if (els.category) els.category.value = "";
  if (els.tags && els.tags.selectedOptions.length > 0) {
    for (const opt of Array.from(els.tags.selectedOptions)) {
      opt.selected = false;
    }
  }
}

function syncRawSelects(els: BrowseEls, state: BrowseState): void {
  clearRawSelects(els);
  if (els.system && state.system) els.system.value = state.system;
  if (els.category && state.category) els.category.value = state.category;
  if (els.tags && state.tags.length > 0) {
    const wanted = new Set(state.tags);
    for (const opt of Array.from(els.tags.options)) {
      opt.selected = wanted.has(opt.value);
    }
  }
}

function clearSelections(ctx: Ctx): void {
  clearRawSelects(ctx.els);
  ctx.instances.system?.setValue("", true);
  ctx.instances.category?.setValue("", true);
  ctx.instances.tags?.setValue([], true);
}

function setIfPresent(inst: Selectable | null, value: string | string[]): void {
  if (value.length) inst?.setValue(value, true);
}

function restoreSelections(ctx: Ctx, state: BrowseState): void {
  syncRawSelects(ctx.els, state);
  setIfPresent(ctx.instances.system ?? null, state.system);
  setIfPresent(ctx.instances.category ?? null, state.category);
  setIfPresent(ctx.instances.tags ?? null, state.tags);
  if (ctx.els.desc) ctx.els.desc.checked = state.desc;
  if (state.q) ctx.els.search.value = state.q;
}

type BrowseSelectKey = "system" | "category" | "tags";

function ensureBrowseTomSelects(
  ctx: Ctx,
  focusKey?: BrowseSelectKey,
): Promise<void> {
  ctx.selectsReady ??= loadTomSelectModule().then(({ createTomSelect }) => {
    if (ctx.destroyed) return;
    const pendingState = currentState(ctx.els);
    buildFilters(ctx, createTomSelect);
    clearSelections(ctx);
    restoreSelections(ctx, pendingState);
    removePlaceholders(ctx.els);
  });
  if (!focusKey) return ctx.selectsReady;
  return ctx.selectsReady.then(() => {
    if (ctx.destroyed) return;
    const inst = ctx.instances[focusKey];
    inst?.focus?.();
    inst?.open?.();
  });
}

function bindLazyBrowseTomSelects(ctx: Ctx, state: BrowseState): void {
  const selectPairs: Array<[BrowseSelectKey, HTMLSelectElement | null]> = [
    ["system", ctx.els.system],
    ["category", ctx.els.category],
    ["tags", ctx.els.tags],
  ];
  const placeholders = selectPairs
    .map(([key, select]) => ({
      key,
      select,
      el: select ? document.getElementById(`${select.id}-placeholder`) : null,
    }))
    .filter(
      (
        item,
      ): item is {
        key: BrowseSelectKey;
        select: HTMLSelectElement;
        el: HTMLElement;
      } => item.select !== null && item.el !== null,
    );

  const hasActiveSelect = Boolean(
    state.system || state.category || state.tags.length > 0,
  );
  if (hasActiveSelect || placeholders.length === 0) {
    if (selectPairs.some(([, el]) => el !== null)) {
      void ensureBrowseTomSelects(ctx);
    }
    return;
  }

  const { signal } = ctx.controller;
  for (const { key, select, el } of placeholders) {
    el.addEventListener(
      "pointerenter",
      () => void ensureBrowseTomSelects(ctx),
      { once: true, signal },
    );
    el.addEventListener(
      "focusin",
      () => void ensureBrowseTomSelects(ctx, key),
      { once: true, signal },
    );
    el.addEventListener("click", () => void ensureBrowseTomSelects(ctx, key), {
      once: true,
      signal,
    });
    const label = document.querySelector<HTMLLabelElement>(
      `label[for="${select.id}"]`,
    );
    label?.addEventListener(
      "click",
      (event) => {
        if (!document.getElementById(`${select.id}-placeholder`)) return;
        event.preventDefault();
        void ensureBrowseTomSelects(ctx, key);
      },
      { signal },
    );
  }
}

function resetFilters(ctx: Ctx): void {
  clearDebounce(ctx);
  ctx.els.search.value = "";
  if (ctx.els.desc) ctx.els.desc.checked = false;
  setDescStatus(ctx, null);
  clearSelections(ctx);
  if (!isDefaultSort(ctx.sort)) {
    ctx.sort = { ...DEFAULT_SORT };
    applySort(ctx);
  }
  apply(ctx);
}

/** Scroll to the first visible row of a letter, if that row exists yet. */
function scrollToLetter(ctx: Ctx, letter: string): HTMLElement | null {
  const row = letterGroup(ctx, letter)?.querySelector<HTMLElement>(
    ".browse-row:not([hidden])",
  );
  if (!row) return null;
  scrollToAnchor(row);
  return row;
}

/** Letters past the server-rendered rows need the tail before they exist. */
async function jumpToLetter(ctx: Ctx, letter: string): Promise<void> {
  await loadBrowseTail(ctx);
  if (ctx.destroyed) return;
  // Keyboard users carry on from this row, not from the jump strip.
  scrollToLetter(ctx, letter)
    ?.querySelector<HTMLElement>(".browse-name-link, .talent-tag")
    ?.focus({ preventScroll: true });
}

function flushPendingScrub(ctx: Ctx): void {
  const letter = ctx.pendingScrubLetter;
  if (!letter || !ctx.tailLoaded || ctx.destroyed) return;
  ctx.pendingScrubLetter = null;
  scrollToLetter(ctx, letter);
}

/** A drag jump leaves focus alone. After a tail load, the newest letter wins. */
function scrubToLetter(ctx: Ctx, letter: string): void {
  scrollToLetter(ctx, letter);
  if (ctx.tailLoaded) return;
  ctx.pendingScrubLetter = letter;
  void loadBrowseTail(ctx).then(() => flushPendingScrub(ctx));
}

function bindJumpStrip(ctx: Ctx): void {
  const { jump, jumpLoupe } = ctx.els;
  if (!jump) return;
  const { signal } = ctx.controller;
  const scrubber =
    jumpLoupe &&
    bindJumpScrubber({
      rail: jump,
      loupe: jumpLoupe,
      signal,
      onLetter: (letter) => scrubToLetter(ctx, letter),
    });
  jump.addEventListener(
    "click",
    (event) => {
      if (scrubber?.swallowsClick(event)) return;
      const btn = (event.target as HTMLElement).closest<HTMLElement>(
        "[data-letter-jump]",
      );
      const letter = btn?.dataset.letterJump;
      if (letter) void jumpToLetter(ctx, letter);
    },
    { signal },
  );
}

function bindSortHeaders(ctx: Ctx): void {
  ctx.els.table.addEventListener(
    "click",
    (event) => {
      const trigger = (event.target as HTMLElement).closest<HTMLElement>(
        "[data-sort-trigger]",
      );
      const colKey = trigger?.dataset.sortTrigger;
      if (colKey) void changeSort(ctx, colKey);
    },
    { signal: ctx.controller.signal },
  );
}

function bindEvents(ctx: Ctx): void {
  const { signal } = ctx.controller;
  ctx.els.search.addEventListener(
    "input",
    () => {
      clearDebounce(ctx);
      ctx.debounce = setTimeout(() => apply(ctx), DEBOUNCE_MS);
    },
    { signal },
  );
  bindSortHeaders(ctx);
  ctx.els.desc?.addEventListener(
    "change",
    async () => {
      clearDebounce(ctx);
      if (ctx.els.desc?.checked) {
        await loadDescText(ctx);
      } else {
        setDescStatus(ctx, null);
      }
      apply(ctx);
    },
    { signal },
  );
  ctx.els.reset.addEventListener("click", () => resetFilters(ctx), { signal });
  ctx.els.activeReset?.addEventListener(
    "click",
    () => {
      resetFilters(ctx);
      ctx.els.search.focus();
    },
    { signal },
  );
  const unsubscribePrefs = getClientEntryPolicy().onPreferencesApplied(() => {
    apply(ctx);
  });
  signal.addEventListener("abort", unsubscribePrefs, { once: true });
  bindJumpStrip(ctx);
}

function removePlaceholders(els: BrowseEls): void {
  for (const el of [els.system, els.category, els.tags]) {
    if (el) document.getElementById(`${el.id}-placeholder`)?.remove();
  }
}

/** Escape a string for safe interpolation into an HTML attribute. */
function attr(v: string): string {
  return v
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#13;")
    .replace(/\n/g, "&#10;");
}

const INFO_ICON_SVG =
  '<svg class="info-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="10"></circle>' +
  '<path d="M12 16v-4"></path>' +
  '<path d="M12 8h.01"></path>' +
  "</svg>";

function parseColumns(table: HTMLElement): readonly BrowseColumn[] {
  const raw = table.dataset.columns;
  if (!raw) return DEFAULT_BROWSE_COLUMNS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as BrowseColumn[];
    }
  } catch {
    // Fall back to default 4-column layout if malformed.
  }
  return DEFAULT_BROWSE_COLUMNS;
}

function resolveHref(raw: string): string {
  return raw.startsWith(import.meta.env.BASE_URL) ? raw : url(raw);
}

function cellHtml(
  cls: string,
  label: string,
  content: string,
  isName: boolean,
): string {
  const labelAttr = isName ? "" : ` data-label="${attr(label)}"`;
  return `<td class="browse-cell ${attr(cls)}"${labelAttr}>${content}</td>`;
}

function textOrDash(text: string): string {
  return text ? attr(text) : '<span class="browse-blank">—</span>';
}

function parseSystems(
  table: HTMLElement,
): Readonly<Record<string, ClientSystemSummary>> {
  const raw = table.dataset.systems;
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, ClientSystemSummary>;
    }
  } catch {
    // Fall back to empty map if malformed.
  }
  return {};
}

function systemLinksHtml(
  row: TailRow,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): string {
  const sysList = row.syss?.length ? row.syss : row.sys ? [row.sys] : [];
  return sysList
    .map((sys) => {
      const meta = systems[sys];
      const css = meta?.cssKey ?? (sys === row.sys ? row.k : sys);
      const cls = css
        ? `tag-wrapper talent-tag ${attr(css)}`
        : "tag-wrapper talent-tag";
      const label = meta?.shortLabel ?? (sys === row.sys ? row.sl : sys);
      return `<a href="${url(meta?.route ?? `/${sys}/`)}" class="${cls}">${attr(label)}</a>`;
    })
    .join("");
}

function systemCellHtml(
  row: TailRow,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): string {
  const sys = systemLinksHtml(row, systems);
  return sys
    ? `<span class="browse-tag-list">${sys}</span>`
    : '<span class="browse-blank">—</span>';
}

function tagsCellHtml(
  row: TailRow,
  labels: Record<string, string>,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): string {
  const sys = systemLinksHtml(row, systems);
  const tagIds = row.dtg ?? row.t;
  const tags = tagIds
    .map(
      (id) =>
        `<a href="${url(`/tags/${id}/`)}" class="tag-wrapper talent-tag" data-tag="${attr(id)}">${attr(labels[id] ?? id)}</a>`,
    )
    .join("");
  if (!sys && !tags) return '<span class="browse-blank">—</span>';
  return `<span class="browse-tag-list">${sys}${tags}</span>`;
}

function isFallbackColumn(col: BrowseColumn): boolean {
  return col.key === "detail" || col.key === "prerequisites";
}

function resolveCellText(row: TailRow, col: BrowseColumn): string {
  if (row.c && col.key in row.c) return row.c[col.key] ?? "";
  return isFallbackColumn(col) ? row.p : "";
}

function resolveCellTip(
  row: TailRow,
  col: BrowseColumn,
  tooltips: Record<string, TailTooltip>,
): TailTooltip | undefined {
  const tipKey = row.ct?.[col.key] ?? (isFallbackColumn(col) ? row.dt : "");
  return tipKey ? tooltips[tipKey] : undefined;
}

function cellLinkOrTextHtml(
  text: string,
  link: string | undefined,
  wrapSpan: boolean,
): string {
  if (link) {
    return `<a href="${attr(resolveHref(link))}" class="browse-cell-link">${attr(text)}</a>`;
  }
  return wrapSpan ? `<span>${attr(text)}</span>` : attr(text);
}

function tooltipButtonHtml(tip: TailTooltip): string {
  const ariaLabel = tip.ariaLabel ?? `${tip.title} table`;
  return (
    `<button type="button" class="browse-detail-tip"` +
    ` data-tooltip="${attr(tip.text)}"` +
    ` data-tooltip-title="${attr(tip.title)}"` +
    ` aria-label="${attr(ariaLabel)}">${INFO_ICON_SVG}</button>`
  );
}

function textCellHtml(
  row: TailRow,
  col: BrowseColumn,
  tooltips: Record<string, TailTooltip>,
): string {
  const text = resolveCellText(row, col);
  if (!text) return '<span class="browse-blank">—</span>';
  const link = row.ck?.[col.key];
  const tip = resolveCellTip(row, col, tooltips);
  const inner = cellLinkOrTextHtml(text, link, Boolean(tip));
  if (!tip) return inner;
  return `<span class="browse-detail-wrap">${inner}${tooltipButtonHtml(tip)}</span>`;
}

function renderColContent(
  row: TailRow,
  col: BrowseColumn,
  labels: Record<string, string>,
  systems: Readonly<Record<string, ClientSystemSummary>>,
  tooltips: Record<string, TailTooltip>,
): string {
  if (col.kind === "name") {
    return `<a href="${attr(resolveHref(row.u))}" class="browse-name-link">${attr(row.n)}</a>`;
  }
  if (col.kind === "system") return systemCellHtml(row, systems);
  if (col.kind === "tags") return tagsCellHtml(row, labels, systems);
  if (col.kind === "summary") return textOrDash(row.m);
  return textCellHtml(row, col, tooltips);
}

function resolveTagIds(
  raw: ReadonlyArray<string | number> | undefined,
  tagDict: readonly string[],
): string[] {
  if (!raw || raw.length === 0) return [];
  return raw
    .map((entry) =>
      typeof entry === "number" ? (tagDict[entry] ?? "") : entry,
    )
    .filter(Boolean);
}

function resolveProvenance(
  raw: string | number | undefined,
  provDict: readonly string[],
): string | undefined {
  if (raw === undefined) return undefined;
  return typeof raw === "number" ? provDict[raw] : raw;
}

function normalizeTailRow(
  raw: RawTailRow,
  dicts: TailDecodeDicts,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): TailRow {
  const sysMeta = systems[raw.sys];
  const tags = resolveTagIds(raw.t, dicts.tags);
  const displayTags =
    raw.dtg !== undefined ? resolveTagIds(raw.dtg, dicts.tags) : undefined;
  const bookIndex = raw.b !== undefined ? dicts.bookOffset + raw.b : undefined;
  return {
    n: raw.n,
    u: raw.u,
    sys: raw.sys,
    syss: raw.syss,
    k: raw.k ?? sysMeta?.cssKey ?? raw.sys,
    sl: raw.sl ?? sysMeta?.shortLabel ?? raw.sys,
    cat: raw.cat,
    t: tags,
    dtg: displayTags,
    c: raw.c,
    ck: raw.ck,
    ct: raw.ct,
    p: raw.p ?? "",
    m: raw.m ?? "",
    q: raw.q,
    b: bookIndex,
    x: raw.x,
    pr: resolveProvenance(raw.pr, dicts.provs),
    pv: raw.pv,
    dt: raw.dt,
  };
}

function optionalAttrs(row: TailRow): string {
  const search = row.q !== undefined ? ` data-search="${attr(row.q)}"` : "";
  const book = row.b !== undefined ? ` data-b="${row.b}"` : "";
  const extra = row.x ? ` data-x="${attr(row.x)}"` : "";
  const provenance = row.pr ? ` data-provenance="${attr(row.pr)}"` : "";
  const price = row.pv === undefined ? "" : ` data-price="${Number(row.pv)}"`;
  return search + book + extra + provenance + price;
}

/** Build one tail row matching the BrowseTable SSR row contract. */
function tailRowHtml(
  row: TailRow,
  columns: readonly BrowseColumn[],
  labels: Record<string, string>,
  systems: Readonly<Record<string, ClientSystemSummary>>,
  tooltips: Record<string, TailTooltip>,
): string {
  const dataSystem = row.syss?.length ? row.syss.join(" ") : row.sys;
  const cells = columns
    .map((col) =>
      cellHtml(
        browseColumnClass(col),
        col.label,
        renderColContent(row, col, labels, systems, tooltips),
        col.kind === "name",
      ),
    )
    .join("");
  return (
    `<tr class="browse-row ${attr(row.k)}" data-name="${attr(row.n.toLowerCase())}"` +
    ` data-system="${attr(dataSystem)}"` +
    ` data-category="${attr(row.cat)}" data-tags="${attr(row.t.join(" "))}"` +
    `${optionalAttrs(row)}>${cells}</tr>`
  );
}

type TailTooltip = {
  title: string;
  text: string;
  ariaLabel?: string;
};

interface TailDecodeDicts {
  tags: readonly string[];
  provs: readonly string[];
  bookOffset: number;
}

type RawTailRow = {
  n: string;
  u: string;
  sys: string;
  syss?: string[];
  k?: string;
  sl?: string;
  cat: string;
  cl?: string;
  t?: ReadonlyArray<string | number>;
  dtg?: ReadonlyArray<string | number>;
  c?: Record<string, string>;
  ck?: Record<string, string>;
  ct?: Record<string, string>;
  p?: string;
  m?: string;
  q?: string;
  b?: number;
  x?: string;
  pr?: string | number;
  pv?: number;
  dt?: string;
};

type TailRow = {
  n: string;
  u: string;
  sys: string;
  syss?: string[];
  k: string;
  sl: string;
  cat: string;
  t: string[];
  /** Optional display subset of `t` for the Tags column. */
  dtg?: string[];
  /** Per-column plain-text values keyed by column key. */
  c?: Record<string, string>;
  /** Optional per-column link hrefs keyed by column key. */
  ck?: Record<string, string>;
  /** Optional per-column tooltip keys into `tooltips`. */
  ct?: Record<string, string>;
  /** Fallback detail text: prerequisites, or price and caster level. */
  p: string;
  m: string;
  q?: string;
  b?: number;
  x?: string;
  pr?: string;
  /** Numeric price. */
  pv?: number;
  /** Optional fallback detail tooltip key into `tooltips`. */
  dt?: string;
};

const UNFILTERED_MOUNT_CHUNK = 300;
const yieldToMain = () => new Promise((r) => setTimeout(r, 0));

/** Provenance tokens that default Polished mode can hide on initial load. */
const DEFAULT_HIDDEN_PROVENANCE_SELECTOR =
  '.browse-row[data-provenance~="edition:original"], ' +
  '.browse-row[data-provenance~="original"], ' +
  '.browse-row[data-provenance~="superseded:polished"]';

/** Empty letter group (matches BrowseTable SSR). */
function createLetterGroup(letter: string): HTMLElement {
  const group = document.createElement("tbody");
  group.className = "browse-letter-group";
  group.dataset.letter = letter;
  return group;
}

/** Load the tail once; concurrent callers share the in-flight request. */
function loadBrowseTail(ctx: Ctx): Promise<void> {
  if (!ctx.tailUrl || ctx.tailLoaded || ctx.destroyed) return Promise.resolve();
  ctx.tailRequest ??= fetchBrowseTail(ctx).finally(() => {
    ctx.tailRequest = null;
  });
  return ctx.tailRequest;
}

function appendTailSystemTokens(parts: string[], row: TailRow, ctx: Ctx): void {
  const sysList = row.syss?.length ? row.syss : row.sys ? [row.sys] : [];
  for (const sys of sysList) {
    const meta = ctx.systems[sys];
    const shortLabel = meta?.shortLabel ?? (sys === row.sys ? row.sl : sys);
    if (shortLabel) parts.push(shortLabel);
    const fullLabel = ctx.systemLabels.get(sys);
    if (fullLabel && fullLabel !== shortLabel) parts.push(fullLabel);
  }
}

function appendTailTagTokens(
  parts: string[],
  row: TailRow,
  tagLabels: Map<string, string>,
  tailLabels: Record<string, string>,
): void {
  for (const id of row.t) {
    if (!id) continue;
    const label = tagLabels.get(id) ?? tailLabels[id] ?? id;
    if (label) parts.push(label);
  }
  if (!row.dtg) return;
  for (const id of row.dtg) {
    if (!id) continue;
    const label = tailLabels[id] ?? tagLabels.get(id) ?? id;
    if (label) parts.push(label);
  }
}

function buildTailRowSearchText(ctx: Ctx, row: TailRow): string {
  const parts: string[] = [row.n];
  for (const col of ctx.columns) {
    if (col.kind === "summary") {
      if (row.m) parts.push(row.m);
    } else if (col.kind === "text") {
      const text = resolveCellText(row, col);
      if (text) parts.push(text);
    }
  }
  appendTailSystemTokens(parts, row, ctx);
  const catLabel = row.cat ? ctx.categoryLabels.get(row.cat) : undefined;
  if (catLabel) parts.push(catLabel);
  appendTailTagTokens(parts, row, getTagLabels(ctx), ctx.tailLabels);
  const book = row.b !== undefined ? ctx.books[row.b] : undefined;
  if (book) parts.push(book);
  if (row.x) parts.push(row.x);
  return parts.join(" ").toLowerCase();
}

function tailRowSearchText(ctx: Ctx, row: TailRow): string {
  if (row.q !== undefined) return row.q;
  let cached = ctx.tailSearchCache.get(row);
  if (cached === undefined) {
    cached = buildTailRowSearchText(ctx, row);
    ctx.tailSearchCache.set(row, cached);
  }
  return cached;
}

function evalTailRow(
  ctx: Ctx,
  row: TailRow,
  state: BrowseState,
  descText: Record<string, string> | null,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): { allowed: boolean; matches: boolean } {
  const dataSystem = row.syss?.length ? row.syss.join(" ") : row.sys;
  const allowed = isEntryAllowed(dataSystem, row.pr ?? "", policy, visCache);
  if (!allowed) return { allowed: false, matches: false };

  const name = row.n.toLowerCase();
  const filterData: BrowseRowData = {
    name,
    search: "",
    system: dataSystem,
    provenance: row.pr ?? "",
    category: row.cat,
    tags: row.t,
    href: "",
  };
  if (!rowPassesFilters(filterData, state)) {
    return { allowed: true, matches: false };
  }
  const matches = matchesQueryText(
    name,
    state,
    descText,
    () => tailRowSearchText(ctx, row),
    () => resolveHref(row.u),
  );
  return { allowed: true, matches };
}

function findNextLetterGroup(
  table: HTMLElement,
  letter: string,
  direction: "asc" | "desc",
): HTMLElement | null {
  const dir = direction === "desc" ? -1 : 1;
  const groups = table.querySelectorAll<HTMLElement>(".browse-letter-group");
  for (const group of groups) {
    const existing = group.dataset.letter ?? "";
    if (existing && compareLetters(existing, letter) * dir > 0) {
      return group;
    }
  }
  return null;
}

function insertLetterGroup(
  table: HTMLElement,
  group: HTMLElement,
  letter: string,
  direction: "asc" | "desc",
): HTMLElement {
  const next = findNextLetterGroup(table, letter, direction);
  return next ? table.insertBefore(group, next) : table.appendChild(group);
}

function mountLetterBucket(
  ctx: Ctx,
  table: HTMLElement,
  letter: string,
  rows: TailRow[],
  flatSorted: boolean,
): void {
  const direction = ctx.sort.direction;
  const ordered =
    direction === "desc" && rows.length > 1
      ? [...rows].sort((a, b) => compareNames(a.n, b.n, "desc"))
      : rows;
  const tpl = document.createElement("template");
  tpl.innerHTML = ordered
    .map((row) =>
      tailRowHtml(
        row,
        ctx.columns,
        ctx.tailLabels,
        ctx.systems,
        ctx.tailTooltips,
      ),
    )
    .join("");

  const existing = letterGroup(ctx, letter);
  if (existing) {
    const prevLast = existing.lastElementChild as HTMLElement | null;
    const prevLastName = prevLast ? ds(prevLast, "name") : "";
    const firstNewName = ordered[0]?.n.toLowerCase() ?? "";
    existing.appendChild(tpl.content);
    if (
      prevLast &&
      (direction === "desc" ||
        compareNames(prevLastName, firstNewName, "asc") > 0)
    ) {
      const frag = document.createDocumentFragment();
      for (const row of rowsInOrder(existing, direction)) frag.appendChild(row);
      existing.appendChild(frag);
    }
    if (!flatSorted && existing.hidden) existing.hidden = false;
    return;
  }

  const group = createLetterGroup(letter);
  group.hidden = flatSorted;
  group.appendChild(tpl.content);
  insertLetterGroup(table, group, letter, direction);
}

function mountTailRows(ctx: Ctx, table: HTMLElement, rows: TailRow[]): void {
  if (rows.length === 0) return;
  const byLetter = new Map<string, TailRow[]>();
  for (const row of rows) {
    const letter = letterOf(row.n);
    let bucket = byLetter.get(letter);
    if (!bucket) {
      bucket = [];
      byLetter.set(letter, bucket);
    }
    bucket.push(row);
  }
  const flatSorted = isFlatSort(ctx.sort);
  for (const [letter, bucket] of byLetter) {
    mountLetterBucket(ctx, table, letter, bucket, flatSorted);
  }
}

function materializeMatchingTail(
  ctx: Ctx,
  state: BrowseState,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): { mountedCount: number; unmountedEligible: number; unmountedTotal: number } {
  if (ctx.unmountedTail.length === 0) {
    return { mountedCount: 0, unmountedEligible: 0, unmountedTotal: 0 };
  }
  const toMount: TailRow[] = [];
  const remaining: TailRow[] = [];
  let unmountedEligible = 0;
  const descText = ctx.descText.value;
  for (const row of ctx.unmountedTail) {
    const result = evalTailRow(ctx, row, state, descText, policy, visCache);
    if (result.matches) {
      toMount.push(row);
    } else {
      remaining.push(row);
      if (result.allowed) unmountedEligible += 1;
    }
  }
  ctx.unmountedTail = remaining;
  const table =
    toMount.length > 0 ? ctx.els.table.querySelector("table") : null;
  if (table) mountTailRows(ctx, table, toMount);
  return {
    mountedCount: toMount.length,
    unmountedEligible,
    unmountedTotal: remaining.length,
  };
}

function partitionUnfilteredSlice(
  all: readonly TailRow[],
  start: number,
  end: number,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
  keptUnmounted: TailRow[],
): TailRow[] {
  const toMount: TailRow[] = [];
  for (let i = start; i < end; i++) {
    const row = all[i];
    if (!row) continue;
    const dataSystem = row.syss?.length ? row.syss.join(" ") : row.sys;
    if (isEntryAllowed(dataSystem, row.pr ?? "", policy, visCache)) {
      toMount.push(row);
    } else {
      keptUnmounted.push(row);
    }
  }
  return toMount;
}

async function mountUnfilteredTailInChunks(
  ctx: Ctx,
  table: HTMLElement,
): Promise<void> {
  const keptUnmounted: TailRow[] = [];
  const policy = getClientEntryPolicy();
  const visCache = new Map<string, boolean>();
  let offset = 0;
  const all = ctx.unmountedTail;
  while (offset < all.length) {
    if (ctx.destroyed) return;
    if (hasActiveBrowseFilters(currentState(ctx.els))) break;
    const end = Math.min(offset + UNFILTERED_MOUNT_CHUNK, all.length);
    const toMount = partitionUnfilteredSlice(
      all,
      offset,
      end,
      policy,
      visCache,
      keptUnmounted,
    );
    offset = end;
    mountTailRows(ctx, table, toMount);
    if (offset < all.length) await yieldToMain();
  }
  if (ctx.destroyed) return;
  ctx.unmountedTail =
    offset < all.length
      ? [...keptUnmounted, ...all.slice(offset)]
      : keptUnmounted;
}

function ingestTailDictionaries(
  ctx: Ctx,
  data: {
    labels?: Record<string, string>;
    books?: unknown;
    tags?: unknown;
    provs?: unknown;
  },
): { labels: Record<string, string>; dicts: TailDecodeDicts } {
  const labels: Record<string, string> = data.labels ?? {};
  const tagLabels = getTagLabels(ctx);
  for (const [id, label] of Object.entries(labels)) {
    tagLabels.set(id, label);
  }
  const bookOffset = ctx.books.length;
  if (Array.isArray(data.books)) {
    for (const title of data.books) {
      ctx.books.push(typeof title === "string" ? title : "");
    }
  }
  return {
    labels,
    dicts: {
      tags: Array.isArray(data.tags) ? data.tags : [],
      provs: Array.isArray(data.provs) ? data.provs : [],
      bookOffset,
    },
  };
}

function setTailStatusDone(status: HTMLElement | null): void {
  if (!status) return;
  status.textContent = "";
  status.hidden = true;
  status.dataset.state = "done";
}

function setTailStatusError(ctx: Ctx, status: HTMLElement | null): void {
  if (!status) return;
  status.hidden = false;
  status.dataset.state = "error";
  status.textContent = "Some entries could not be loaded. Click to retry.";
  status.addEventListener(
    "click",
    () => {
      if (status.dataset.state !== "error") return;
      ctx.tailFailed = false;
      apply(ctx);
      void loadBrowseTail(ctx);
    },
    { once: true, signal: ctx.controller.signal },
  );
}

/** Fetch the tail JSON, filter in memory when filters are active so only
    matching rows enter the DOM, and keep non-matching rows unmounted until needed. */
async function fetchBrowseTail(ctx: Ctx): Promise<void> {
  ctx.tailFailed = false;
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  if (status) {
    status.hidden = false;
    status.dataset.state = "loading";
    status.textContent = `Loading remaining ${ctx.noun.toLowerCase()}…`;
  }
  try {
    const res = await fetch(ctx.tailUrl, { signal: ctx.controller.signal });
    if (!res.ok) {
      throw new Error(`Browse tail request failed: ${res.status}`);
    }
    const data = await res.json();
    if (!data || !Array.isArray(data.tail) || typeof data.total !== "number") {
      throw new Error("Invalid browse tail payload");
    }
    const table = ctx.els.table.querySelector("table");
    if (!table || ctx.destroyed) return;

    const { labels, dicts } = ingestTailDictionaries(ctx, data);
    ctx.tailLabels = labels;
    ctx.tailTooltips = data.tooltips ?? {};
    ctx.unmountedTail = (data.tail as RawTailRow[]).map((raw) =>
      normalizeTailRow(raw, dicts, ctx.systems),
    );

    if (
      !hasActiveBrowseFilters(currentState(ctx.els)) &&
      ctx.unmountedTail.length > UNFILTERED_MOUNT_CHUNK
    ) {
      await mountUnfilteredTailInChunks(ctx, table);
      if (ctx.destroyed) return;
    }

    ctx.tailLoaded = true;
    setTailStatusDone(status);
    apply(ctx, { forceSort: !isDefaultSort(ctx.sort) });
  } catch {
    if (ctx.destroyed) return;
    ctx.tailFailed = true;
    apply(ctx);
    setTailStatusError(ctx, status);
  }
}

function collectCategoryLabels(
  select: HTMLSelectElement | null,
): Map<string, string> {
  const labels = new Map<string, string>();
  if (!select) return labels;
  for (const opt of Array.from(select.options)) {
    labels.set(opt.value, opt.text);
  }
  return labels;
}

function parseBooks(table: HTMLElement): string[] {
  const raw = table.dataset.books;
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string");
    }
  } catch {
    // Ignore malformed book table.
  }
  return [];
}

function createBrowseContext(els: BrowseEls): Ctx {
  const tailUrl = els.root.dataset.tailUrl || "";
  const noun =
    els.root.dataset.browseNoun ?? els.heading.dataset.browseNoun ?? "Entries";
  return {
    els,
    noun,
    columns: parseColumns(els.table),
    sort: { ...DEFAULT_SORT },
    systemLabels: collectCategoryLabels(els.system),
    categoryLabels: collectCategoryLabels(els.category),
    tagLabels: null,
    books: parseBooks(els.table),
    searchCache: new WeakMap(),
    tailSearchCache: new WeakMap(),
    unmountedTail: [],
    tailLabels: {},
    tailTooltips: {},
    instances: {},
    selectsReady: null,
    descText: { value: null },
    debounce: null,
    destroyed: false,
    tailLoaded: !tailUrl,
    tailFailed: false,
    tailRequest: null,
    pendingScrubLetter: null,
    controller: new AbortController(),
    systems: parseSystems(els.table),
    tailUrl,
    tailDefer: els.root.dataset.tailDefer === "true",
    searchTextUrl: els.root.dataset.searchTextUrl || "",
  };
}

function observeDeferredTail(ctx: Ctx): void {
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  if (!status) return;
  status.addEventListener(
    "click",
    () => {
      if (
        status.dataset.state !== "error" &&
        !ctx.tailLoaded &&
        !ctx.tailRequest
      ) {
        void loadBrowseTail(ctx);
      }
    },
    { once: true, signal: ctx.controller.signal },
  );
  if (typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadBrowseTail(ctx);
    },
    { rootMargin: "400px 0px" },
  );
  observer.observe(status);
  ctx.controller.signal.addEventListener("abort", () => observer.disconnect(), {
    once: true,
  });
}

function scheduleTailLoad(ctx: Ctx): void {
  if (!ctx.tailUrl) return;
  if (ctx.tailDefer) {
    observeDeferredTail(ctx);
    return;
  }
  const idle = (cb: () => void) =>
    "requestIdleCallback" in window
      ? (window as any).requestIdleCallback(cb, { timeout: 2000 })
      : setTimeout(cb, 200);
  idle(() => {
    if (!ctx.destroyed) void loadBrowseTail(ctx);
  });
}

function hideEmptiedDefaultGroups(
  ctx: Ctx,
  touchedGroups: ReadonlySet<HTMLElement>,
): void {
  for (const group of touchedGroups) {
    if (group.querySelector(".browse-row:not([hidden])") !== null) continue;
    group.hidden = true;
    const letter = group.dataset.letter;
    if (!letter || !ctx.els.jump) continue;
    const btn = ctx.els.jump.querySelector<HTMLButtonElement>(
      `[data-letter-jump="${letter}"]`,
    );
    if (btn) btn.disabled = true;
  }
}

function syncInitialEmptyCountIfNeeded(ctx: Ctx, state: BrowseState): void {
  if (ctx.els.countEl && !ctx.els.countEl.textContent?.trim()) {
    const total = ctx.els.table.querySelectorAll(".browse-row").length;
    syncActiveBar(ctx, state, total, total);
  }
  syncUrl(state);
}

/**
 * Fast-path for default unfiltered `astro:page-load` hydration: avoids the
 * full 300-row DOM mutation pass when no filters or non-default preferences
 * are active, while still hiding default-excluded edition rows if present.
 */
function applyDefaultInitialFastPath(ctx: Ctx, state: BrowseState): boolean {
  const policy = getClientEntryPolicy();
  if (
    hasActiveBrowseFilters(state) ||
    state.desc ||
    policy.hasActiveContentFilters()
  ) {
    return false;
  }
  if (
    ctx.els.table.querySelector(
      ".browse-row[hidden], .browse-letter-group[hidden]",
    ) !== null
  ) {
    return false;
  }
  const candidates = ctx.els.table.querySelectorAll<HTMLElement>(
    DEFAULT_HIDDEN_PROVENANCE_SELECTOR,
  );
  if (candidates.length === 0) {
    syncInitialEmptyCountIfNeeded(ctx, state);
    return true;
  }
  const visCache = new Map<string, boolean>();
  const touchedGroups = new Set<HTMLElement>();
  let hiddenCount = 0;
  for (const row of candidates) {
    if (
      isEntryAllowed(ds(row, "system"), ds(row, "provenance"), policy, visCache)
    ) {
      continue;
    }
    row.hidden = true;
    hiddenCount += 1;
    const group = row.closest<HTMLElement>(".browse-letter-group");
    if (group) touchedGroups.add(group);
  }
  if (hiddenCount === 0) {
    syncInitialEmptyCountIfNeeded(ctx, state);
    return true;
  }
  const total = ctx.els.table.querySelectorAll(".browse-row").length;
  const visible = total - hiddenCount;
  hideEmptiedDefaultGroups(ctx, touchedGroups);
  syncActiveBar(ctx, state, visible, visible);
  syncEmptyState(ctx, state, visible, visible, total);
  syncUrl(state);
  return true;
}

function initBrowseFilter(): void {
  destroyActiveContexts();
  destroyActiveSelects();
  const els = collectEls();
  if (!els) return;

  const ctx = createBrowseContext(els);
  activeContexts.add(ctx);

  const state = parseBrowseParams(window.location.search);
  if (!window.location.search && els.root.dataset.hashMode === "pages") {
    Object.assign(
      state,
      parsePagesHash(window.location.hash, collectSystemIds(ctx)),
    );
  }
  restoreSelections(ctx, state);
  bindLazyBrowseTomSelects(ctx, state);
  syncSortHeaders(ctx);
  bindEvents(ctx);

  const effectiveState = currentState(ctx.els);
  const start = async () => {
    if (!applyDefaultInitialFastPath(ctx, effectiveState)) {
      apply(ctx);
    }
    if (effectiveState.desc && ctx.searchTextUrl) {
      await loadDescText(ctx);
      if (!ctx.destroyed) apply(ctx);
    }
    scheduleTailLoad(ctx);
  };
  void start();
}

document.addEventListener("astro:page-load", initBrowseFilter);
