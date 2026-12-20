/**
 * Zero-XSS DOM node builder, compact v2 tail decoder, and search-haystack
 * helpers for browse catalog rows.
 *
 * Uses `createElement`, `textContent`, `dataset.*`, `safeDom.ts`, and
 * `<svg><use href="#ui-info"/></svg>` (SPEC V96) — never HTML string
 * concatenation or `innerHTML`. Matches `BrowseCell.astro` SSR parity
 * (`data-label`, `nameTagId` (`nt`), and `summaryHtml` (`mh`)).
 * Side-effect free on import.
 */

import { hasOwnKey, ownGet } from "./asyncState";
import { type BrowseColumn, browseColumnClass } from "./browseColumns";
import {
  type BrowseRowData,
  compareLetters,
  compareNames,
  isFlatSort,
  letterOf,
} from "./browseFilter";
import {
  type BrowseContext,
  getTagLabels,
  type RawTailRow,
  type TailDecodeDicts,
  type TailRow,
  type TailTooltip,
} from "./browseTypes";
import { isSafeHref, sanitizeHtmlFragment } from "./safeDom";
import type { ClientSystemSummary } from "./systems";
import { url } from "./url";

const SVG_NS = "http://www.w3.org/2000/svg";

function ds(row: HTMLElement, key: string): string {
  return row.dataset[key] ?? "";
}

/** Resolve href of a DOM row, falling back to the name anchor when `data-href` is omitted. */
export function rowHref(row: HTMLElement): string {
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

/** Read and cache parsed `BrowseRowData` for a table row element. */
export function getCachedRowData(
  row: HTMLElement,
  cache: WeakMap<HTMLElement, BrowseRowData>,
): BrowseRowData {
  const cached = cache.get(row);
  if (cached) return cached;
  const data: BrowseRowData = {
    name: ds(row, "name"),
    search: ds(row, "search"),
    system: ds(row, "system"),
    provenance: ds(row, "provenance"),
    category: ds(row, "category"),
    tags: ds(row, "tags").split(" ").filter(Boolean),
    href: rowHref(row),
  };
  cache.set(row, data);
  return data;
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

function buildRowSearchText(ctx: BrowseContext, row: HTMLElement): string {
  const parts: string[] = [row.textContent ?? ""];
  appendMappedTokens(
    parts,
    ds(row, "system"),
    (sys) =>
      ctx.systemLabels.get(sys) ?? ownGet(ctx.systems, sys)?.shortLabel ?? sys,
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

/** Return the lowercase search haystack for a mounted DOM row, cached in a WeakMap. */
export function rowSearchText(ctx: BrowseContext, row: HTMLElement): string {
  if (row.dataset.search !== undefined) return row.dataset.search;
  let cached = ctx.searchCache.get(row);
  if (cached === undefined) {
    cached = buildRowSearchText(ctx, row);
    ctx.searchCache.set(row, cached);
  }
  return cached;
}

/** Resolve and validate an href before prefixing `BASE_URL`. Returns null if unsafe. */
export function resolveSafeHref(raw: string): string | null {
  if (!isSafeHref(raw)) return null;
  const resolved = raw.startsWith(import.meta.env.BASE_URL) ? raw : url(raw);
  return isSafeHref(resolved) ? resolved : null;
}

function createBlankSpan(): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "browse-blank";
  span.textContent = "—";
  return span;
}

function createInfoIconSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "info-icon");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", "#ui-info");
  svg.appendChild(use);
  return svg;
}

function createLinkOrSpan(
  text: string,
  rawHref: string | undefined,
  className: string,
  alwaysWrapSpan: boolean,
): Node {
  if (rawHref) {
    const safeHref = resolveSafeHref(rawHref);
    if (safeHref) {
      const a = document.createElement("a");
      a.href = safeHref;
      a.className = className;
      a.textContent = text;
      return a;
    }
  }
  if (alwaysWrapSpan) {
    const span = document.createElement("span");
    span.textContent = text;
    return span;
  }
  return document.createTextNode(text);
}

function createTagBadgeLink(
  tagId: string,
  labels: Readonly<Record<string, string>>,
): HTMLElement {
  const label = ownGet(labels, tagId) ?? tagId;
  const safeHref = resolveSafeHref(`/tags/${encodeURIComponent(tagId)}/`);
  const el = document.createElement(safeHref ? "a" : "span");
  if (safeHref && el instanceof HTMLAnchorElement) {
    el.href = safeHref;
  }
  el.className = "tag-wrapper talent-tag";
  el.dataset.tag = tagId;
  el.textContent = label;
  return el;
}

function appendSystemLinks(
  container: HTMLElement,
  row: TailRow,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): number {
  const sysList = row.syss?.length ? row.syss : row.sys ? [row.sys] : [];
  let count = 0;
  for (const sys of sysList) {
    const meta = ownGet(systems, sys);
    const css = meta?.cssKey ?? (sys === row.sys ? row.k : sys);
    const label = meta?.shortLabel ?? (sys === row.sys ? row.sl : sys);
    const safeHref = resolveSafeHref(
      meta?.route ?? `/${encodeURIComponent(sys)}/`,
    );
    const el = document.createElement(safeHref ? "a" : "span");
    if (safeHref && el instanceof HTMLAnchorElement) {
      el.href = safeHref;
    }
    el.className = css
      ? `tag-wrapper talent-tag ${css}`
      : "tag-wrapper talent-tag";
    el.textContent = label;
    container.appendChild(el);
    count += 1;
  }
  return count;
}

function buildSystemCellContent(
  row: TailRow,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): Node {
  const list = document.createElement("span");
  list.className = "browse-tag-list";
  const count = appendSystemLinks(list, row, systems);
  return count > 0 ? list : createBlankSpan();
}

function buildTagsCellContent(
  row: TailRow,
  labels: Readonly<Record<string, string>>,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): Node {
  const list = document.createElement("span");
  list.className = "browse-tag-list";
  const sysCount = appendSystemLinks(list, row, systems);
  const tagIds = row.dtg ?? row.t;
  for (const id of tagIds) {
    list.appendChild(createTagBadgeLink(id, labels));
  }
  return sysCount > 0 || tagIds.length > 0 ? list : createBlankSpan();
}

function isFallbackColumn(col: BrowseColumn): boolean {
  return col.key === "detail" || col.key === "prerequisites";
}

function resolveCellText(row: TailRow, col: BrowseColumn): string {
  if (hasOwnKey(row.c, col.key)) return ownGet(row.c, col.key) ?? "";
  return isFallbackColumn(col) ? row.p : "";
}

function resolveCellTip(
  row: TailRow,
  col: BrowseColumn,
  tooltips: Readonly<Record<string, TailTooltip>>,
): TailTooltip | undefined {
  const tipKey =
    ownGet(row.ct, col.key) ?? (isFallbackColumn(col) ? row.dt : "");
  return tipKey ? ownGet(tooltips, tipKey) : undefined;
}

function createTooltipButton(tip: TailTooltip): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "browse-detail-tip";
  btn.dataset.tooltip = tip.text;
  btn.dataset.tooltipTitle = tip.title;
  btn.setAttribute("aria-label", tip.ariaLabel ?? `${tip.title} table`);
  btn.appendChild(createInfoIconSvg());
  return btn;
}

function buildTextCellContent(
  row: TailRow,
  col: BrowseColumn,
  tooltips: Readonly<Record<string, TailTooltip>>,
): Node {
  const text = resolveCellText(row, col);
  if (!text) return createBlankSpan();
  const link = ownGet(row.ck, col.key);
  const tip = resolveCellTip(row, col, tooltips);
  const inner = createLinkOrSpan(text, link, "browse-cell-link", Boolean(tip));
  if (!tip) return inner;
  const wrap = document.createElement("span");
  wrap.className = "browse-detail-wrap";
  wrap.appendChild(inner);
  wrap.appendChild(createTooltipButton(tip));
  return wrap;
}

function buildSummaryCellContent(row: TailRow): Node {
  if (row.mh) {
    const clean = sanitizeHtmlFragment(row.mh);
    if (clean.childNodes.length > 0) {
      const span = document.createElement("span");
      span.appendChild(clean);
      return span;
    }
  }
  return row.m ? document.createTextNode(row.m) : createBlankSpan();
}

function buildColContent(
  row: TailRow,
  col: BrowseColumn,
  labels: Readonly<Record<string, string>>,
  systems: Readonly<Record<string, ClientSystemSummary>>,
  tooltips: Readonly<Record<string, TailTooltip>>,
): Node {
  if (col.kind === "name") {
    if (row.nt) return createTagBadgeLink(row.nt, labels);
    const safeHref = resolveSafeHref(row.u);
    if (safeHref) {
      const a = document.createElement("a");
      a.href = safeHref;
      a.className = "browse-name-link";
      a.textContent = row.n;
      return a;
    }
    const span = document.createElement("span");
    span.className = "browse-name-link";
    span.textContent = row.n;
    return span;
  }
  if (col.kind === "system") return buildSystemCellContent(row, systems);
  if (col.kind === "tags") return buildTagsCellContent(row, labels, systems);
  if (col.kind === "summary") return buildSummaryCellContent(row);
  return buildTextCellContent(row, col, tooltips);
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

/** Ingest compact v2 tail dictionaries (`labels`, `books`, `tags`, `provs`). */
export function ingestTailDictionaries(
  ctx: BrowseContext,
  data: {
    labels?: Record<string, string>;
    books?: unknown;
    tags?: unknown;
    provs?: unknown;
  },
): { labels: Record<string, string>; dicts: TailDecodeDicts } {
  const labels: Record<string, string> = Object.create(null);
  const tagLabels = getTagLabels(ctx);
  for (const [id, label] of Object.entries(data.labels ?? {})) {
    if (typeof label === "string") {
      labels[id] = label;
      tagLabels.set(id, label);
    }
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

/** Normalize a raw v1 or compact v2 tail row into a `TailRow`. */
export function normalizeTailRow(
  raw: RawTailRow,
  dicts: TailDecodeDicts,
  systems: Readonly<Record<string, ClientSystemSummary>>,
): TailRow {
  const sysMeta = ownGet(systems, raw.sys);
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
    nt: raw.nt,
    dtg: displayTags,
    c: raw.c,
    ck: raw.ck,
    ct: raw.ct,
    p: raw.p ?? "",
    m: raw.m ?? "",
    mh: raw.mh,
    q: raw.q,
    b: bookIndex,
    x: raw.x,
    pr: resolveProvenance(raw.pr, dicts.provs),
    pv: raw.pv,
    dt: raw.dt,
  };
}

function appendTailSystemTokens(
  parts: string[],
  row: TailRow,
  ctx: BrowseContext,
): void {
  const sysList = row.syss?.length ? row.syss : row.sys ? [row.sys] : [];
  for (const sys of sysList) {
    const meta = ownGet(ctx.systems, sys);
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
  tailLabels: Readonly<Record<string, string>>,
): void {
  for (const id of row.t) {
    if (!id) continue;
    const label = tagLabels.get(id) ?? ownGet(tailLabels, id) ?? id;
    if (label) parts.push(label);
  }
  if (!row.dtg) return;
  for (const id of row.dtg) {
    if (!id) continue;
    const label = ownGet(tailLabels, id) ?? tagLabels.get(id) ?? id;
    if (label) parts.push(label);
  }
}

function buildTailRowSearchText(ctx: BrowseContext, row: TailRow): string {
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

/** Return the lowercase search haystack for an unmounted tail row, cached in a WeakMap. */
export function tailRowSearchText(ctx: BrowseContext, row: TailRow): string {
  if (row.q !== undefined) return row.q;
  let cached = ctx.tailSearchCache.get(row);
  if (cached === undefined) {
    cached = buildTailRowSearchText(ctx, row);
    ctx.tailSearchCache.set(row, cached);
  }
  return cached;
}

/** Empty letter group matching BrowseTable SSR markup. */
export function createLetterGroup(letter: string): HTMLElement {
  const group = document.createElement("tbody");
  group.className = "browse-letter-group";
  group.dataset.letter = letter;
  return group;
}

/** Find a letter group `<tbody>` within a browse table wrapper. */
export function findLetterGroup(
  tableWrap: HTMLElement,
  letter: string,
): HTMLElement | null {
  return tableWrap.querySelector<HTMLElement>(
    `.browse-letter-group[data-letter="${letter}"]`,
  );
}

/** Build one tail `<tr>` node matching BrowseTable SSR and seed `rowCache`. */
function buildTailRowElement(
  row: TailRow,
  columns: readonly BrowseColumn[],
  labels: Readonly<Record<string, string>>,
  systems: Readonly<Record<string, ClientSystemSummary>>,
  tooltips: Readonly<Record<string, TailTooltip>>,
  rowCache: WeakMap<HTMLElement, BrowseRowData>,
): HTMLTableRowElement {
  const tr = document.createElement("tr");
  tr.className = row.k ? `browse-row ${row.k}` : "browse-row";
  const dataName = row.n.toLowerCase();
  const dataSystem = row.syss?.length ? row.syss.join(" ") : row.sys;
  const dataTags = row.t.join(" ");

  tr.dataset.name = dataName;
  if (row.q !== undefined) tr.dataset.search = row.q;
  if (row.b !== undefined) tr.dataset.b = String(row.b);
  if (row.x) tr.dataset.x = row.x;
  tr.dataset.system = dataSystem;
  tr.dataset.category = row.cat;
  tr.dataset.tags = dataTags;
  if (row.pr) tr.dataset.provenance = row.pr;
  if (row.pv !== undefined) {
    const num = Number(row.pv);
    if (Number.isFinite(num)) tr.dataset.price = String(num);
  }

  for (const col of columns) {
    const td = document.createElement("td");
    td.className = `browse-cell ${browseColumnClass(col)}`;
    if (col.kind !== "name") td.dataset.label = col.label;
    td.appendChild(buildColContent(row, col, labels, systems, tooltips));
    tr.appendChild(td);
  }

  rowCache.set(tr, {
    name: dataName,
    search: row.q ?? "",
    system: dataSystem,
    provenance: row.pr ?? "",
    category: row.cat,
    tags: row.t.filter(Boolean),
    href: resolveSafeHref(row.u) ?? "",
  });

  return tr;
}

/** Ensure a letter group exists inside `table`, keeping `#` last. */
export function ensureLetterGroup(
  tableWrap: HTMLElement,
  table: HTMLElement,
  letter: string,
  initialHidden: boolean,
): HTMLElement {
  const existing = findLetterGroup(tableWrap, letter);
  if (existing) return existing;
  const group = createLetterGroup(letter);
  group.hidden = initialHidden;
  const hash = letter !== "#" ? findLetterGroup(tableWrap, "#") : null;
  return hash ? table.insertBefore(group, hash) : table.appendChild(group);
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

function rowsInGroupOrder(group: HTMLElement, mode: string): HTMLElement[] {
  const rows = Array.from(group.querySelectorAll<HTMLElement>(".browse-row"));
  const direction = mode === "desc" ? "desc" : "asc";
  return rows.sort((a, b) =>
    compareNames(ds(a, "name"), ds(b, "name"), direction),
  );
}

function mountLetterBucket(
  ctx: BrowseContext,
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
  const fragment = document.createDocumentFragment();
  for (const row of ordered) {
    fragment.appendChild(
      buildTailRowElement(
        row,
        ctx.columns,
        ctx.tailLabels,
        ctx.systems,
        ctx.tailTooltips,
        ctx.rowCache,
      ),
    );
  }

  const existing = findLetterGroup(ctx.els.table, letter);
  if (existing) {
    const prevLast = existing.lastElementChild as HTMLElement | null;
    const prevLastName = prevLast ? ds(prevLast, "name") : "";
    const firstNewName = ordered[0]?.n.toLowerCase() ?? "";
    existing.appendChild(fragment);
    if (
      prevLast &&
      (direction === "desc" ||
        compareNames(prevLastName, firstNewName, "asc") > 0)
    ) {
      const sortedFrag = document.createDocumentFragment();
      for (const rowEl of rowsInGroupOrder(existing, direction)) {
        sortedFrag.appendChild(rowEl);
      }
      existing.appendChild(sortedFrag);
    }
    if (!flatSorted && existing.hidden) existing.hidden = false;
    return;
  }

  const group = createLetterGroup(letter);
  group.hidden = flatSorted;
  group.appendChild(fragment);
  insertLetterGroup(table, group, letter, direction);
}

/** Mount a batch of normalized tail rows into letter-bucketed `<tbody>` groups via DOM fragments. */
export function mountTailRows(
  ctx: BrowseContext,
  table: HTMLElement,
  rows: TailRow[],
): void {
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
