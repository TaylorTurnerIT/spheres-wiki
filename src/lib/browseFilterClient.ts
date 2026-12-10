/**
 * Shared browse-filter client for catalog pages (feats now; talent/archetype
 * browse later). Thin DOM adapter over the pure logic in `browseFilter.ts`:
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
 *  - full state (q, system, category, tags, desc) lives in query params (§10)
 */

import { SYSTEMS } from "@/config/site";
import { scrollToAnchor } from "@/lib/anchorScroll";
import {
  type BrowseRowData,
  type BrowseState,
  compareLetters,
  compareNames,
  hasActiveBrowseFilters,
  letterOf,
  parseBrowseParams,
  rowMatches,
  serializeBrowseParams,
} from "@/lib/browseFilter";
import {
  type ContentPreferences,
  isEntryVisibleForPreferences,
  readPreferences,
} from "@/lib/contentPreferences";
import { bindJumpScrubber } from "@/lib/jumpScrubber";
import { createTomSelect } from "@/lib/tomSelectInit";
import { url } from "@/lib/url";

const DEBOUNCE_MS = 220;
const activeSelects = new Set<Selectable>();
const activeContexts = new Set<Ctx>();

type Selectable = {
  destroy(): void;
  setValue(v: string | string[], silent?: boolean): void;
};

interface BrowseEls {
  search: HTMLInputElement;
  sort: HTMLSelectElement;
  desc: HTMLInputElement;
  system: HTMLSelectElement;
  category: HTMLSelectElement;
  tags: HTMLSelectElement;
  heading: HTMLElement;
  table: HTMLElement;
  empty: HTMLElement;
  emptyMsg: HTMLElement;
  reset: HTMLButtonElement;
  activeBar: HTMLElement | null;
  activeReset: HTMLElement | null;
  jump: HTMLElement | null;
  jumpLoupe: HTMLElement | null;
}

interface Ctx {
  els: BrowseEls;
  noun: string;
  categoryLabels: Map<string, string>;
  instances: Record<string, Selectable | null>;
  descText: { value: Record<string, string> | null };
  debounce: ReturnType<typeof setTimeout> | null;
  destroyed: boolean;
  tailLoaded: boolean;
  tailRequest: Promise<void> | null;
  /** Newest scrubbed letter that still waits for the tail rows. */
  pendingScrubLetter: string | null;
  controller: AbortController;
  systemRoutes: Record<string, string>;
  prefs: ContentPreferences;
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
    search: id<HTMLInputElement>("search"),
    sort: id<HTMLSelectElement>("sort"),
    desc: id<HTMLInputElement>("desc"),
    system: id<HTMLSelectElement>("system"),
    category: id<HTMLSelectElement>("category"),
    tags: id<HTMLSelectElement>("tags"),
    heading: id<HTMLElement>("heading"),
    table: id<HTMLElement>("table"),
    empty,
    emptyMsg: empty.querySelector(".browse-empty-msg") as HTMLElement,
    reset: id<HTMLButtonElement>("reset"),
    activeBar: id<HTMLElement>("active-bar"),
    activeReset: id<HTMLElement>("active-reset"),
    jump: id<HTMLElement>("jump"),
    jumpLoupe: id<HTMLElement>("jump-loupe"),
  };
  return coreReady(els) ? els : null;
}

function ds(row: HTMLElement, key: string): string {
  return row.dataset[key] ?? "";
}

function readRowData(row: HTMLElement): BrowseRowData {
  return {
    name: ds(row, "name"),
    search: ds(row, "search"),
    system: ds(row, "system"),
    provenance: ds(row, "provenance"),
    category: ds(row, "category"),
    tags: ds(row, "tags").split(" ").filter(Boolean),
    href: ds(row, "href"),
  };
}

function currentState(els: BrowseEls): BrowseState {
  return {
    q: els.search.value.trim(),
    system: els.system.value,
    category: els.category.value,
    tags: Array.from(els.tags.selectedOptions).map((o) => o.value),
    desc: els.desc.checked,
  };
}

/** Filter one letter group; returns visible row count. */
function applyGroup(
  group: HTMLElement,
  state: BrowseState,
  descText: Record<string, string> | null,
  prefs: ContentPreferences,
): number {
  let visible = 0;
  group.querySelectorAll<HTMLElement>(".browse-row").forEach((row) => {
    const data = readRowData(row);
    const allowed = isEntryVisibleForPreferences(
      data.system,
      data.provenance,
      prefs,
    );
    const ok = allowed && rowMatches(data, state, descText);
    row.hidden = !ok;
    if (ok) visible += 1;
  });
  group.hidden = visible === 0;
  return visible;
}

function updateHeading(ctx: Ctx, category: string): void {
  const label = ctx.categoryLabels.get(category);
  ctx.els.heading.textContent = category
    ? `Browse ${label ?? category} ${ctx.noun}`
    : `Browse All ${ctx.noun}`;
}

function letterGroup(ctx: Ctx, letter: string): HTMLElement | null {
  return ctx.els.table.querySelector<HTMLElement>(
    `.browse-letter-group[data-letter="${letter}"]`,
  );
}

/** Disable letters with nothing to show. Unloaded letters stay enabled. */
function syncJumpStrip(ctx: Ctx): void {
  ctx.els.jump
    ?.querySelectorAll<HTMLButtonElement>("[data-letter-jump]")
    .forEach((btn) => {
      const group = letterGroup(ctx, btn.dataset.letterJump ?? "");
      btn.disabled = group ? group.hidden : ctx.tailLoaded;
    });
}

function syncActiveBar(ctx: Ctx, state: BrowseState): void {
  if (ctx.els.activeBar) {
    ctx.els.activeBar.hidden = !hasActiveBrowseFilters(state);
  }
}

function apply(ctx: Ctx): void {
  if (ctx.destroyed) return;
  const state = currentState(ctx.els);
  let visible = 0;
  ctx.els.table
    .querySelectorAll<HTMLElement>(".browse-letter-group")
    .forEach((g) => {
      visible += applyGroup(g, state, ctx.descText.value, ctx.prefs);
    });
  updateHeading(ctx, state.category);
  syncActiveBar(ctx, state);
  syncJumpStrip(ctx);
  ctx.els.empty.hidden = visible !== 0;
  ctx.els.emptyMsg.textContent = `No ${ctx.noun.toLowerCase()} match your search and filters.`;
  history.replaceState(history.state, "", queryFor(state));
}

function queryFor(state: BrowseState): string {
  const qs = serializeBrowseParams(state);
  return qs ? `?${qs}` : window.location.pathname;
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

function applySort(els: BrowseEls, mode: string): void {
  const table = els.table.querySelector("table");
  if (!table) return;
  for (const group of orderedGroups(els, mode)) {
    for (const row of rowsInOrder(group, mode)) group.appendChild(row);
    table.appendChild(group);
  }
}

async function fetchDescText(
  signal: AbortSignal,
): Promise<Record<string, string>> {
  const res = await fetch(url("/feats/search-text.json"), { signal });
  if (!res.ok) {
    throw new Error(`Feat descriptions request failed: ${res.status}`);
  }
  const parsed: unknown = await res.json();
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid feat descriptions payload");
  }
  return parsed as Record<string, string>;
}

function shouldSkipDescLoad(ctx: Ctx): boolean {
  return ctx.destroyed || Boolean(ctx.descText.value);
}

async function loadDescText(ctx: Ctx): Promise<void> {
  if (shouldSkipDescLoad(ctx)) return;
  try {
    const descText = await fetchDescText(ctx.controller.signal);
    if (ctx.destroyed) return;
    ctx.descText.value = descText;
  } catch {
    // Keep descText null so toggling or retrying can fetch again.
  }
}

function clearDebounce(ctx: Ctx): void {
  if (!ctx.debounce) return;
  clearTimeout(ctx.debounce);
  ctx.debounce = null;
}

function buildFilters(ctx: Ctx): void {
  const onChange = () => {
    clearDebounce(ctx);
    apply(ctx);
  };
  ctx.instances.system = trackSelect(
    createTomSelect(ctx.els.system, {
      maxItems: 1,
      plugins: ["clear_button"],
      placeholder: "Any system…",
      onChange,
    }),
  );
  ctx.instances.category = trackSelect(
    createTomSelect(ctx.els.category, {
      maxItems: 1,
      plugins: ["clear_button"],
      placeholder: "All categories…",
      onChange,
    }),
  );
  ctx.instances.tags = trackSelect(
    createTomSelect(ctx.els.tags, {
      plugins: ["remove_button"],
      placeholder: "Any tags…",
      onChange,
    }),
  );
}

function clearSelections(ctx: Ctx): void {
  ctx.instances.system?.setValue("", true);
  ctx.instances.category?.setValue("", true);
  ctx.instances.tags?.setValue([], true);
}

function setIfPresent(inst: Selectable | null, value: string | string[]): void {
  if (value.length) inst?.setValue(value, true);
}

function restoreSelections(ctx: Ctx, state: BrowseState): void {
  setIfPresent(ctx.instances.system, state.system);
  setIfPresent(ctx.instances.category, state.category);
  setIfPresent(ctx.instances.tags, state.tags);
  ctx.els.desc.checked = state.desc;
  if (state.q) ctx.els.search.value = state.q;
}

function resetFilters(ctx: Ctx): void {
  clearDebounce(ctx);
  ctx.els.search.value = "";
  ctx.els.desc.checked = false;
  clearSelections(ctx);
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
    ?.querySelector<HTMLElement>(".browse-name-link")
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

function bindEvents(ctx: Ctx): void {
  ctx.els.search.addEventListener("input", () => {
    clearDebounce(ctx);
    ctx.debounce = setTimeout(() => apply(ctx), DEBOUNCE_MS);
  });
  ctx.els.sort.addEventListener("change", () => {
    clearDebounce(ctx);
    applySort(ctx.els, ctx.els.sort.value);
    apply(ctx);
  });
  ctx.els.desc.addEventListener("change", async () => {
    clearDebounce(ctx);
    if (ctx.els.desc.checked) await loadDescText(ctx);
    apply(ctx);
  });
  ctx.els.reset.addEventListener("click", () => resetFilters(ctx));
  ctx.els.activeReset?.addEventListener("click", () => {
    resetFilters(ctx);
    ctx.els.search.focus();
  });
  bindJumpStrip(ctx);
}

function removePlaceholders(els: BrowseEls): void {
  document.getElementById(`${els.system.id}-placeholder`)?.remove();
  document.getElementById(`${els.category.id}-placeholder`)?.remove();
  document.getElementById(`${els.tags.id}-placeholder`)?.remove();
}

/** Escape a string for safe interpolation into an HTML attribute. */
function attr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Build one tail row matching the BrowseTable SSR row contract. */
function tailRowHtml(
  row: TailRow,
  labels: Record<string, string>,
  systemRoutes: Record<string, string>,
): string {
  const badges = row.t
    .map(
      (id) =>
        `<a href="${url(`/tags/${id}/`)}" class="tag-wrapper talent-tag" data-tag="${attr(id)}">${attr(labels[id] ?? id)}</a>`,
    )
    .join("");
  const dash = '<span class="browse-blank">—</span>';
  const provAttr = row.pr ? ` data-provenance="${attr(row.pr)}"` : "";
  return (
    `<tr class="browse-row ${row.k}" data-name="${attr(row.n.toLowerCase())}"` +
    ` data-search="${attr(row.q)}" data-system="${attr(row.sys)}"${provAttr}` +
    ` data-category="${attr(row.cat)}" data-tags="${attr(row.t.join(" "))}"` +
    ` data-href="${attr(row.u)}">` +
    `<td class="browse-cell browse-cell-name"><span class="browse-cell-label">Name</span>` +
    `<a href="${url(row.u)}" class="browse-name-link">${attr(row.n)}</a></td>` +
    `<td class="browse-cell browse-cell-tags"><span class="browse-cell-label">Tags</span>` +
    `<span class="browse-tag-list"><span class="tag-wrapper">` +
    `<a href="${url(systemRoutes[row.sys] ?? "/")}" class="talent-tag">${attr(row.sl)}</a></span>${badges}</span></td>` +
    `<td class="browse-cell browse-cell-prereq"><span class="browse-cell-label">Prerequisites</span>${row.p ? attr(row.p) : dash}</td>` +
    `<td class="browse-cell browse-cell-summary"><span class="browse-cell-label">Summary</span>${row.m ? attr(row.m) : dash}</td>` +
    `</tr>`
  );
}

type TailRow = {
  n: string;
  u: string;
  sys: string;
  k: string;
  sl: string;
  cat: string;
  cl: string;
  t: string[];
  p: string;
  m: string;
  q: string;
  pr?: string;
};

const yieldToMain = () => new Promise((r) => setTimeout(r, 0));

/** Empty letter group (matches BrowseTable SSR). */
function createLetterGroup(letter: string): HTMLElement {
  const group = document.createElement("tbody");
  group.className = "browse-letter-group";
  group.dataset.letter = letter;
  return group;
}

/** Load the tail once; concurrent callers share the in-flight request. */
function loadBrowseTail(ctx: Ctx): Promise<void> {
  if (ctx.tailLoaded || ctx.destroyed) return Promise.resolve();
  ctx.tailRequest ??= fetchBrowseTail(ctx).finally(() => {
    ctx.tailRequest = null;
  });
  return ctx.tailRequest;
}

/** Fetch and append the tail rows, chunked to keep main-thread tasks short.
    After appending, re-run the active filters over the full table. */
// fallow-ignore-next-line complexity
async function fetchBrowseTail(ctx: Ctx): Promise<void> {
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  if (status) {
    status.hidden = false;
    status.dataset.state = "loading";
    status.textContent = "Loading remaining feats…";
  }
  try {
    const res = await fetch(url("/feats/data.json"), {
      signal: ctx.controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Browse tail request failed: ${res.status}`);
    }
    const data = await res.json();
    if (!data || !Array.isArray(data.tail) || typeof data.total !== "number") {
      throw new Error("Invalid browse tail payload");
    }
    const table = ctx.els.table.querySelector("table");
    if (!table) return;

    const CHUNK = 300;
    for (let i = 0; i < data.tail.length; i += CHUNK) {
      if (ctx.destroyed) return;
      const chunk = data.tail.slice(i, i + CHUNK);
      const byLetter = new Map<string, string[]>();
      for (const row of chunk) {
        const letter = letterOf(row.n);
        let bucket = byLetter.get(letter);
        if (!bucket) {
          bucket = [];
          byLetter.set(letter, bucket);
        }
        bucket.push(tailRowHtml(row, data.labels ?? {}, ctx.systemRoutes));
      }
      for (const [letter, rows] of byLetter) {
        const group =
          letterGroup(ctx, letter) ??
          table.appendChild(createLetterGroup(letter));
        const tpl = document.createElement("template");
        tpl.innerHTML = rows.join("");
        group.appendChild(tpl.content);
      }
      await yieldToMain();
    }
    ctx.tailLoaded = true;
    if (status) {
      status.textContent = "";
      status.hidden = true;
      status.dataset.state = "done";
    }
    applySort(ctx.els, ctx.els.sort.value);
    apply(ctx);
  } catch {
    if (ctx.destroyed) return;
    if (status) {
      status.hidden = false;
      status.dataset.state = "error";
      status.textContent = "Some entries could not be loaded. Click to retry.";
      status.addEventListener(
        "click",
        () => {
          if (status.dataset.state === "error") void loadBrowseTail(ctx);
        },
        { once: true, signal: ctx.controller.signal },
      );
    }
  }
}

function initBrowseFilter(): void {
  const els = collectEls();
  if (!els) return;

  const categoryLabels = new Map<string, string>();
  for (const opt of Array.from(els.category.options)) {
    categoryLabels.set(opt.value, opt.text);
  }
  const ctx: Ctx = {
    els,
    noun: els.heading.dataset.browseNoun ?? "Entries",
    categoryLabels,
    instances: {},
    descText: { value: null },
    debounce: null,
    destroyed: false,
    tailLoaded: false,
    tailRequest: null,
    pendingScrubLetter: null,
    controller: new AbortController(),
    systemRoutes: Object.fromEntries(
      Object.entries(SYSTEMS).map(([id, sys]) => [id, sys.route]),
    ),
    prefs: readPreferences(),
  };
  activeContexts.add(ctx);

  buildFilters(ctx);
  clearSelections(ctx);

  const state = parseBrowseParams(window.location.search);
  restoreSelections(ctx, state);
  removePlaceholders(els);
  bindEvents(ctx);

  const start = async () => {
    if (state.desc) await loadDescText(ctx);
    apply(ctx);
    const idle = (cb: () => void) =>
      "requestIdleCallback" in window
        ? (window as any).requestIdleCallback(cb, { timeout: 2000 })
        : setTimeout(cb, 200);
    idle(() => {
      if (!ctx.destroyed) void loadBrowseTail(ctx);
    });
  };
  void start();
}

document.addEventListener("astro:page-load", initBrowseFilter);
