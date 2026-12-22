/**
 * Lightweight cold-load DOM helpers for browse table rows:
 * cached row metadata, lazy search-text construction, safe href resolution,
 * and letter-group lookup/creation. Side-effect free on import.
 */

import { ownGet } from "./asyncState";
import type { BrowseRowData } from "./browseFilter";
import { type BrowseContext, getTagLabels } from "./browseTypes";
import { isSafeHref } from "./safeDom";
import { url } from "./url";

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
