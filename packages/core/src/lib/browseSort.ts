/**
 * Browse table sorting and cell sort-text extraction with batched
 * `DocumentFragment` DOM commits.
 * Side-effect free on import.
 */

import { type BrowseSortType, resolveColumnSortType } from "./browseColumns";
import {
  compareLetters,
  compareNames,
  compareRowsByNumber,
  compareRowsByPrice,
  compareRowsByText,
  isDefaultSort,
  isFlatSort,
  letterOf,
  nextSortState,
  parseNumericSortValue,
} from "./browseFilter";
import { ensureLetterGroup } from "./browseTailRenderer";
import type { BrowseContext } from "./browseTypes";

function ds(row: HTMLElement, key: string): string {
  return row.dataset[key] ?? "";
}

function appendNodesBatched(parent: HTMLElement, nodes: HTMLElement[]): void {
  const fragment = document.createDocumentFragment();
  for (const node of nodes) fragment.appendChild(node);
  parent.appendChild(fragment);
}

function orderedGroups(tableWrap: HTMLElement, mode: string): HTMLElement[] {
  const groups = Array.from(
    tableWrap.querySelectorAll<HTMLElement>(".browse-letter-group"),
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
    compareNames(ds(a, "name"), ds(b, "name"), direction),
  );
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
  ctx: BrowseContext,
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

function rowCellAt(
  row: HTMLElement,
  colIndex: number,
): HTMLElement | undefined {
  if (colIndex < 0) return undefined;
  return (row as HTMLTableRowElement).cells?.[colIndex] as
    | HTMLElement
    | undefined;
}

function sortByPrice(table: HTMLElement, direction: "asc" | "desc"): void {
  const keyed = Array.from(
    table.querySelectorAll<HTMLElement>(".browse-row"),
    (row) => ({ row, name: ds(row, "name"), price: priceOf(row) }),
  );
  keyed.sort((a, b) =>
    compareRowsByPrice(a.price, b.price, a.name, b.name, direction),
  );
  appendNodesBatched(
    flatGroup(table),
    keyed.map((item) => item.row),
  );
}

function sortByColumn(
  ctx: BrowseContext,
  table: HTMLElement,
  column: string,
): void {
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
    appendNodesBatched(
      flat,
      keyed.map((item) => item.row),
    );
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
  appendNodesBatched(
    flat,
    keyed.map((item) => item.row),
  );
}

function sortByName(
  ctx: BrowseContext,
  table: HTMLElement,
  mode: "asc" | "desc",
): void {
  const flatRows = table.querySelectorAll<HTMLElement>(
    ".browse-flat-group .browse-row",
  );
  if (flatRows.length > 0) {
    const byLetter = new Map<string, HTMLElement[]>();
    for (const row of flatRows) {
      const letter = letterOf(ds(row, "name"));
      let bucket = byLetter.get(letter);
      if (!bucket) {
        bucket = [];
        byLetter.set(letter, bucket);
      }
      bucket.push(row);
    }
    const flatHidden = isFlatSort(ctx.sort);
    for (const [letter, rows] of byLetter) {
      const group = ensureLetterGroup(ctx.els.table, table, letter, flatHidden);
      appendNodesBatched(group, rows);
    }
  }

  const groups = orderedGroups(ctx.els.table, mode);
  const groupFragment = document.createDocumentFragment();
  for (const group of groups) {
    appendNodesBatched(group, rowsInOrder(group, mode));
    groupFragment.appendChild(group);
  }
  table.appendChild(groupFragment);
}

/** Reflect active sort column and direction on sortable table headers. */
export function syncSortHeaders(ctx: BrowseContext): void {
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

/** Reorder rows to match the active sort state and record applied `sortSeq`. */
export function applySort(ctx: BrowseContext): void {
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
  ctx.appliedSortSeq = ctx.sortSeq;
  syncSortHeaders(ctx);
}

/**
 * Advance the 3-state sort cycle (`asc → desc → unsorted`) and sort once.
 * Uses `sortSeq`/`appliedSortSeq` so a concurrent tail load never triggers a
 * second redundant `applySort` or `apply` pass.
 */
export async function changeSort(
  ctx: BrowseContext,
  colKey: string,
  loadTail: () => Promise<void>,
  onApply: () => void,
): Promise<void> {
  ctx.sortSeq += 1;
  const seq = ctx.sortSeq;
  ctx.sort = nextSortState(ctx.sort, colKey);
  syncSortHeaders(ctx);
  if (!isDefaultSort(ctx.sort)) await loadTail();
  if (ctx.destroyed || seq !== ctx.sortSeq) return;
  if (ctx.appliedSortSeq !== seq) {
    applySort(ctx);
    onApply();
  }
}
