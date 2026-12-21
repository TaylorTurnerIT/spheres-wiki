/**
 * Shared browse-filter client for catalog pages (`/feats/`, `/magic-items/`,
 * `/archetypes/`, `/prestige-classes/`, `/pages/`, `/tags/`).
 *
 * Thin View-Transitions lifecycle orchestrator over `browseFilter.ts`,
 * `browseTypes.ts`, `browseTailRenderer.ts`, `browseSort.ts`, and
 * `browseLoaders.ts`.
 *
 * SPEC compliance:
 *  - binds on `astro:page-load`, never `DOMContentLoaded` (V25)
 *  - filters by toggling `hidden` on server-rendered rows (V50)
 *  - lazy-loads TomSelect on first control intent (`tomSelectInit` stays off cold load)
 *  - caches parsed `BrowseRowData`, search haystacks, and visibility decisions
 *  - filters unmounted tail rows in memory so non-matching rows stay out of DOM
 *  - fast-path initial hydration for default unfiltered page loads
 *  - preserves `history.state` via `urlSync.ts` and clears consumed legacy `/pages/` hashes
 */

import {
  type ClientEntryPolicy,
  getClientEntryPolicy,
} from "../contracts/entryPolicy";
import { scrollToAnchor } from "./anchorScroll";
import { createSingleFlightLoader, ownGet } from "./asyncState";
import {
  type BrowseRowData,
  type BrowseState,
  DEFAULT_SORT,
  formatCategoryHeading,
  hasActiveBrowseFilters,
  isDefaultSort,
  isFlatSort,
  parseBrowseParams,
  parsePagesHash,
  rowPassesFilters,
  serializeBrowseParams,
} from "./browseFilter";
import {
  cancelScheduledTail,
  fetchDescTextPayload,
  isTailLoaded,
  isTailPending,
  loadBrowseTail,
  loadDescText,
  runTailLoad,
  scheduleTailLoad,
  setDescStatus,
  type TailLoadCallbacks,
} from "./browseLoaders";
import {
  findLetterGroup,
  getCachedRowData,
  resolveSafeHref,
  rowHref,
  rowSearchText,
} from "./browseRowDom";
import { applySort, changeSort, syncSortHeaders } from "./browseSort";
import {
  type BrowseContext,
  type BrowseEls,
  collectOptionLabels,
  parseBooks,
  parseColumns,
  parseSystems,
  type Selectable,
  type TailRow,
} from "./browseTypes";
import { bindJumpScrubber } from "./jumpScrubber";
import { sanitizeHref } from "./safeDom";
import { bindGlobalSearchShortcut } from "./searchShortcuts";
import { url } from "./url";
import { syncQueryAndHash } from "./urlSync";

type TomSelectModule = typeof import("./tomSelectInit");
let tomSelectModulePromise: Promise<TomSelectModule> | null = null;

function loadTomSelectModule(): Promise<TomSelectModule> {
  tomSelectModulePromise ??= import("./tomSelectInit");
  return tomSelectModulePromise;
}

const DEBOUNCE_MS = 220;
const activeSelects = new Set<Selectable>();
const activeContexts = new Set<BrowseContext>();

/** Provenance tokens that default Polished mode can hide on initial load. */
const DEFAULT_HIDDEN_PROVENANCE_SELECTOR =
  '.browse-row[data-provenance~="edition:original"], ' +
  '.browse-row[data-provenance~="original"], ' +
  '.browse-row[data-provenance~="superseded:polished"]';

function trackSelect(instance: Selectable | null): Selectable | null {
  if (!instance) return null;
  activeSelects.add(instance);
  return instance;
}

function destroyActiveSelects(): void {
  for (const instance of activeSelects) instance.destroy();
  activeSelects.clear();
}

function clearDebounce(ctx: BrowseContext): void {
  if (!ctx.debounce) return;
  clearTimeout(ctx.debounce);
  ctx.debounce = null;
}

function destroyActiveContexts(): void {
  for (const ctx of activeContexts) {
    ctx.destroyed = true;
    cancelScheduledTail(ctx);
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

function collectSystemIds(ctx: BrowseContext): string[] {
  const ids = new Set<string>(Object.keys(ctx.systems));
  for (const id of ctx.systemLabels.keys()) {
    if (id) ids.add(id);
  }
  return [...ids];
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
  if (state.desc && descText) {
    return (ownGet(descText, getHref()) ?? "").includes(q);
  }
  return false;
}

function applyRowVisibility(
  ctx: BrowseContext,
  row: HTMLElement,
  state: BrowseState,
  descText: Record<string, string> | null,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): { allowed: boolean; visible: boolean } {
  const data = getCachedRowData(row, ctx.rowCache);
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
      () => data.href || rowHref(row),
    );
  const nextHidden = !visible;
  if (row.hidden !== nextHidden) row.hidden = nextHidden;
  return { allowed, visible };
}

function applyGroup(
  ctx: BrowseContext,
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

function evalTailRow(
  ctx: BrowseContext,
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
    () => ctx.tailRenderer?.tailRowSearchText(ctx, row) ?? row.q ?? "",
    () => resolveSafeHref(row.u) ?? "",
  );
  return { allowed: true, matches };
}

function materializeMatchingTail(
  ctx: BrowseContext,
  state: BrowseState,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
): { mountedCount: number; unmountedEligible: number; unmountedTotal: number } {
  if (ctx.unmountedTail.length === 0 || !ctx.tailRenderer) {
    return { mountedCount: 0, unmountedEligible: 0, unmountedTotal: 0 };
  }
  const toMount: TailRow[] = [];
  const remaining: TailRow[] = [];
  let unmountedEligible = 0;
  const descText = ctx.descText;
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
  if (table) ctx.tailRenderer.mountTailRows(ctx, table, toMount);
  return {
    mountedCount: toMount.length,
    unmountedEligible,
    unmountedTotal: remaining.length,
  };
}

function updateHeading(ctx: BrowseContext, category: string): void {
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

function syncJumpStrip(ctx: BrowseContext): void {
  const buttons =
    ctx.els.jump?.querySelectorAll<HTMLButtonElement>("[data-letter-jump]");
  if (!buttons || buttons.length === 0) return;
  const flat = isFlatSort(ctx.sort);
  const loaded = isTailLoaded(ctx);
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
      (groupHidden.has(letter) ? (groupHidden.get(letter) ?? false) : loaded);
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
  ctx: BrowseContext,
  state: BrowseState,
  visible: number,
  eligible: number,
): void {
  const active = visible > 0 && hasActiveBrowseFilters(state);
  const nounLabel = ctx.noun.toLowerCase();
  const hasPendingTail = isTailPending(ctx);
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

function ensureEmptyPrefLink(ctx: BrowseContext): HTMLAnchorElement {
  if (!ctx.els.emptyPref) {
    const link = document.createElement("a");
    link.className = "browse-empty-pref-link btn";
    link.href = sanitizeHref(
      ctx.els.table.dataset.preferencesHref,
      url("/preferences/"),
    );
    link.textContent = "Open Content Preferences";
    link.hidden = true;
    ctx.els.empty.appendChild(link);
    ctx.els.emptyPref = link;
  }
  return ctx.els.emptyPref;
}

function setEmptyPrefHidden(ctx: BrowseContext, hidden: boolean): void {
  if (ctx.els.emptyPref) ctx.els.emptyPref.hidden = hidden;
}

function resolveEmptyStateContent(
  ctx: BrowseContext,
  state: BrowseState,
  eligible: number,
  total: number,
): { msg: string; showPref: boolean; hideReset: boolean } {
  const noun = ctx.noun.toLowerCase();
  if (isTailPending(ctx)) {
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
  ctx: BrowseContext,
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

function isLegacyPagesHash(ctx: BrowseContext, hash: string): boolean {
  if (ctx.hashMode !== "pages" || !hash) return false;
  const parsed = parsePagesHash(hash, collectSystemIds(ctx));
  return Object.keys(parsed).length > 0;
}

function syncUrl(ctx: BrowseContext, state: BrowseState): void {
  const qs = serializeBrowseParams(state);
  const clearHash = isLegacyPagesHash(ctx, window.location.hash);
  syncQueryAndHash({
    params: new URLSearchParams(qs),
    clearHash,
  });
}

function tailCallbacks(ctx: BrowseContext): TailLoadCallbacks {
  return {
    getState: () => currentState(ctx.els),
    isEntryAllowed,
    onApply: (options) => apply(ctx, options),
  };
}

function apply(
  ctx: BrowseContext,
  options: { forceSort?: boolean } = {},
): void {
  if (ctx.destroyed) return;
  const state = currentState(ctx.els);
  if (isTailPending(ctx) && hasActiveBrowseFilters(state)) {
    void loadBrowseTail(ctx, tailCallbacks(ctx));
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
    .forEach((group) => {
      const counts = applyGroup(
        ctx,
        group,
        state,
        ctx.descText,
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
  syncUrl(ctx, state);
}

function removePlaceholders(els: BrowseEls): void {
  for (const el of [els.system, els.category, els.tags]) {
    if (el) document.getElementById(`${el.id}-placeholder`)?.remove();
  }
}

function buildFilters(
  ctx: BrowseContext,
  createTomSelect: TomSelectModule["createTomSelect"],
): void {
  const onChange = () => {
    clearDebounce(ctx);
    apply(ctx);
  };
  if (ctx.els.system) {
    const inst = trackSelect(
      createTomSelect(ctx.els.system, {
        maxItems: 1,
        plugins: ["clear_button"],
        placeholder: ctx.els.system.dataset.placeholder || "Any system…",
        onChange,
      }),
    );
    if (inst) ctx.instances.set("system", inst);
  }
  if (ctx.els.category) {
    const inst = trackSelect(
      createTomSelect(ctx.els.category, {
        maxItems: 1,
        plugins: ["clear_button"],
        placeholder: ctx.els.category.dataset.placeholder || "All categories…",
        onChange,
      }),
    );
    if (inst) ctx.instances.set("category", inst);
  }
  if (ctx.els.tags) {
    const inst = trackSelect(
      createTomSelect(ctx.els.tags, {
        plugins: ["remove_button"],
        placeholder: ctx.els.tags.dataset.placeholder || "Any tags…",
        onChange,
      }),
    );
    if (inst) ctx.instances.set("tags", inst);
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

function clearSelections(ctx: BrowseContext): void {
  clearRawSelects(ctx.els);
  ctx.instances.get("system")?.setValue("", true);
  ctx.instances.get("category")?.setValue("", true);
  ctx.instances.get("tags")?.setValue([], true);
}

function setIfPresent(
  inst: Selectable | undefined,
  value: string | string[],
): void {
  if (value.length) inst?.setValue(value, true);
}

function restoreSelections(ctx: BrowseContext, state: BrowseState): void {
  syncRawSelects(ctx.els, state);
  setIfPresent(ctx.instances.get("system"), state.system);
  setIfPresent(ctx.instances.get("category"), state.category);
  setIfPresent(ctx.instances.get("tags"), state.tags);
  if (ctx.els.desc) ctx.els.desc.checked = state.desc;
  if (state.q) ctx.els.search.value = state.q;
}

type BrowseSelectKey = "system" | "category" | "tags";

function ensureBrowseTomSelects(
  ctx: BrowseContext,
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
    const inst = ctx.instances.get(focusKey);
    inst?.focus?.();
    inst?.open?.();
  });
}

function bindLazyBrowseTomSelects(
  ctx: BrowseContext,
  state: BrowseState,
): void {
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

function resetFilters(ctx: BrowseContext): void {
  clearDebounce(ctx);
  ctx.els.search.value = "";
  if (ctx.els.desc) ctx.els.desc.checked = false;
  setDescStatus(ctx, null);
  clearSelections(ctx);
  if (!isDefaultSort(ctx.sort)) {
    ctx.sortSeq += 1;
    ctx.sort = { ...DEFAULT_SORT };
    applySort(ctx);
  }
  apply(ctx);
}

function scrollToLetter(
  ctx: BrowseContext,
  letter: string,
): HTMLElement | null {
  const row = findLetterGroup(
    ctx.els.table,
    letter,
  )?.querySelector<HTMLElement>(".browse-row:not([hidden])");
  if (!row) return null;
  scrollToAnchor(row);
  return row;
}

async function jumpToLetter(ctx: BrowseContext, letter: string): Promise<void> {
  await loadBrowseTail(ctx, tailCallbacks(ctx));
  if (ctx.destroyed) return;
  scrollToLetter(ctx, letter)
    ?.querySelector<HTMLElement>(".browse-name-link, .talent-tag")
    ?.focus({ preventScroll: true });
}

function flushPendingScrub(ctx: BrowseContext): void {
  const letter = ctx.pendingScrubLetter;
  if (!letter || !isTailLoaded(ctx) || ctx.destroyed) return;
  ctx.pendingScrubLetter = null;
  scrollToLetter(ctx, letter);
}

function scrubToLetter(ctx: BrowseContext, letter: string): void {
  scrollToLetter(ctx, letter);
  if (isTailLoaded(ctx)) return;
  ctx.pendingScrubLetter = letter;
  void loadBrowseTail(ctx, tailCallbacks(ctx)).then(() =>
    flushPendingScrub(ctx),
  );
}

function bindJumpStrip(ctx: BrowseContext): void {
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

function bindSortHeaders(ctx: BrowseContext): void {
  ctx.els.table.addEventListener(
    "click",
    (event) => {
      const trigger = (event.target as HTMLElement).closest<HTMLElement>(
        "[data-sort-trigger]",
      );
      const colKey = trigger?.dataset.sortTrigger;
      if (!colKey) return;
      clearDebounce(ctx);
      void changeSort(
        ctx,
        colKey,
        () => loadBrowseTail(ctx, tailCallbacks(ctx)),
        () => apply(ctx),
      );
    },
    { signal: ctx.controller.signal },
  );
}

function bindEvents(ctx: BrowseContext): void {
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
  bindGlobalSearchShortcut({
    signal,
    getTargetInput: () => ctx.els.search,
    allowPalette: false,
    stopPropagation: true,
  });
  bindJumpStrip(ctx);
}

function createBrowseContext(els: BrowseEls): BrowseContext {
  const tailUrl = els.root.dataset.tailUrl || "";
  const noun =
    els.root.dataset.browseNoun ?? els.heading.dataset.browseNoun ?? "Entries";
  const controller = new AbortController();
  const searchTextUrl = els.root.dataset.searchTextUrl || "";

  const ctx: BrowseContext = {
    els,
    noun,
    hashMode: els.root.dataset.hashMode || "",
    columns: parseColumns(els.table),
    sort: { ...DEFAULT_SORT },
    sortSeq: 0,
    appliedSortSeq: 0,
    systemLabels: collectOptionLabels(els.system),
    categoryLabels: collectOptionLabels(els.category),
    tagLabels: null,
    books: parseBooks(els.table),
    searchCache: new WeakMap(),
    tailSearchCache: new WeakMap(),
    unmountedTail: [],
    tailRenderer: null,
    tailLabels: Object.create(null),
    tailTooltips: Object.create(null),
    instances: new Map(),
    selectsReady: null,
    descLoader: createSingleFlightLoader(() =>
      fetchDescTextPayload(searchTextUrl, controller.signal),
    ),
    tailLoader: createSingleFlightLoader(() =>
      runTailLoad(ctx, tailCallbacks(ctx)),
    ),
    descText: null,
    debounce: null,
    cancelIdle: null,
    destroyed: false,
    tailLoaded: !tailUrl,
    pendingScrubLetter: null,
    controller,
    systems: parseSystems(els.table),
    tailUrl,
    tailDefer: els.root.dataset.tailDefer === "true",
    searchTextUrl,
    rowCache: new WeakMap(),
  };
  return ctx;
}

function hideEmptiedDefaultGroups(
  ctx: BrowseContext,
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

function syncInitialEmptyCountIfNeeded(
  ctx: BrowseContext,
  state: BrowseState,
): void {
  if (ctx.els.countEl && !ctx.els.countEl.textContent?.trim()) {
    const total = ctx.els.table.querySelectorAll(".browse-row").length;
    syncActiveBar(ctx, state, total, total);
  }
  syncUrl(ctx, state);
}

/**
 * Fast-path for default unfiltered `astro:page-load` hydration: avoids the
 * full 300-row DOM mutation pass when no filters or non-default preferences
 * are active, while still hiding default-excluded edition rows if present.
 */
function applyDefaultInitialFastPath(
  ctx: BrowseContext,
  state: BrowseState,
): boolean {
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
    const data = getCachedRowData(row, ctx.rowCache);
    if (isEntryAllowed(data.system, data.provenance ?? "", policy, visCache)) {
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
  syncUrl(ctx, state);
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
    scheduleTailLoad(ctx, tailCallbacks(ctx));
  };
  void start();
}

document.addEventListener("astro:page-load", initBrowseFilter);
