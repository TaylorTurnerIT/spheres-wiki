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
import {
  type BrowseRowData,
  type BrowseState,
  compareLetters,
  compareNames,
  countLabel,
  parseBrowseParams,
  rowMatches,
  serializeBrowseParams,
} from "@/lib/browseFilter";
import {
  isEntryVisibleForPreferences,
  type PreferenceMap,
  readPreferences,
} from "@/lib/contentPreferences";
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
  tailLoading: boolean;
  controller: AbortController;
  systemRoutes: Record<string, string>;
  prefs: PreferenceMap;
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

/** Filter one letter group; returns visible and preference-eligible row counts. */
function applyGroup(
  group: HTMLElement,
  state: BrowseState,
  descText: Record<string, string> | null,
  prefs: PreferenceMap,
): { visible: number; eligible: number } {
  let visible = 0;
  let eligible = 0;
  group.querySelectorAll<HTMLElement>(".browse-row").forEach((row) => {
    const data = readRowData(row);
    const allowed = isEntryVisibleForPreferences(
      data.system,
      data.provenance,
      prefs,
    );
    if (allowed) eligible += 1;
    const ok = allowed && rowMatches(data, state, descText);
    row.hidden = !ok;
    if (ok) visible += 1;
  });
  const header = group.querySelector<HTMLElement>("[data-letter-header]");
  if (header) header.hidden = visible === 0;
  group.hidden = visible === 0;
  return { visible, eligible };
}

function updateHeading(ctx: Ctx, category: string): void {
  const label = ctx.categoryLabels.get(category);
  ctx.els.heading.textContent = category
    ? `Browse ${label ?? category} ${ctx.noun}`
    : `Browse All ${ctx.noun}`;
}

function updateBrowseStatusCount(
  ctx: Ctx,
  visible: number,
  eligible: number,
): void {
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  if (!status || !ctx.tailLoaded || status.dataset.state === "error") return;
  const noun = ctx.noun.toLowerCase();
  status.textContent =
    visible === eligible
      ? countLabel(eligible, noun)
      : `Showing ${visible} of ${countLabel(eligible, noun)}`;
}

function apply(ctx: Ctx): void {
  if (ctx.destroyed) return;
  const state = currentState(ctx.els);
  let visible = 0;
  let eligible = 0;
  ctx.els.table
    .querySelectorAll<HTMLElement>(".browse-letter-group")
    .forEach((g) => {
      const counts = applyGroup(g, state, ctx.descText.value, ctx.prefs);
      visible += counts.visible;
      eligible += counts.eligible;
    });
  updateHeading(ctx, state.category);
  updateBrowseStatusCount(ctx, visible, eligible);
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
  ctx.els.reset.addEventListener("click", () => {
    clearDebounce(ctx);
    ctx.els.search.value = "";
    ctx.els.desc.checked = false;
    clearSelections(ctx);
    apply(ctx);
  });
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

const letterOf = (name: string): string => {
  const ch = name.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : "#";
};

const yieldToMain = () => new Promise((r) => setTimeout(r, 0));

/** Fetch and append the tail rows, chunked to keep main-thread tasks short.
    After appending, re-run the active filters over the full table. */
// fallow-ignore-next-line complexity
async function loadBrowseTail(ctx: Ctx): Promise<void> {
  if (ctx.tailLoaded || ctx.tailLoading || ctx.destroyed) return;
  ctx.tailLoading = true;
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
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
        let group = ctx.els.table.querySelector<HTMLElement>(
          `.browse-letter-group[data-letter="${letter}"]`,
        );
        if (!group) {
          group = document.createElement("tbody");
          group.className = "browse-letter-group";
          group.dataset.letter = letter;
          table.appendChild(group);
        }
        const tpl = document.createElement("template");
        tpl.innerHTML = rows.join("");
        group.appendChild(tpl.content);
      }
      if (status) {
        status.textContent = `Showing ${Math.min(
          i + CHUNK + data.cap,
          data.total,
        )} of ${data.total} feats`;
      }
      await yieldToMain();
    }
    ctx.tailLoaded = true;
    if (status) {
      status.textContent = `${data.total} feats`;
      status.dataset.state = "done";
    }
    apply(ctx);
  } catch {
    if (ctx.destroyed) return;
    if (status) {
      status.dataset.state = "error";
      status.textContent =
        "Showing the first entries — the rest could not be loaded. Click to retry.";
      status.addEventListener(
        "click",
        () => {
          if (status.dataset.state === "error") void loadBrowseTail(ctx);
        },
        { once: true, signal: ctx.controller.signal },
      );
    }
  } finally {
    ctx.tailLoading = false;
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
    tailLoading: false,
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
