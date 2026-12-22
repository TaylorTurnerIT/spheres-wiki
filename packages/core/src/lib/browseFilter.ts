/**
 * Pure browse-filter logic — URL state (de)serialization and per-row matching.
 *
 * Kept DOM-free and separate from `browseFilterClient.ts` so it is unit-testable
 * and reusable by any catalog browse page. The client module is a thin adapter
 * that reads these decisions off the live DOM.
 */

import { ownGet } from "./asyncState";

export interface BrowseState {
  q: string;
  system: string;
  category: string;
  tags: string[];
  desc: boolean;
}

/** The subset of a row the matcher inspects (all lowercase where relevant). */
export interface BrowseRowData {
  name: string;
  search: string;
  system: string;
  provenance?: string;
  category: string;
  tags: string[];
  href: string;
}

export const EMPTY_STATE: BrowseState = {
  q: "",
  system: "",
  category: "",
  tags: [],
  desc: false,
};

/** Parse a `location.search` string into browse state. */
export function parseBrowseParams(search: string): BrowseState {
  const p = new URLSearchParams(search);
  const tags = (p.get("tags") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    q: p.get("q") ?? "",
    system: p.get("system") ?? "",
    category: p.get("category") ?? "",
    tags,
    desc: p.get("desc") === "1",
  };
}

/** Parse legacy `/pages/` hash deep links (`#power`, `#prestige-classes`, `#pages-power-rules`). */
export function parsePagesHash(
  hash: string,
  systemIds: readonly string[] = [],
): Partial<BrowseState> {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return {};
  if (raw === "prestige-classes") return { category: "prestige-classes" };
  if (systemIds.includes(raw)) return { system: raw };
  if (raw.startsWith("pages-")) {
    const rest = raw.slice("pages-".length);
    for (const sys of systemIds) {
      const prefix = `${sys}-`;
      if (rest.startsWith(prefix) && rest.length > prefix.length) {
        return { system: sys, category: rest.slice(prefix.length) };
      }
    }
  }
  return {};
}

/** Serialize browse state to a query string (without a leading `?`). */
export function serializeBrowseParams(state: BrowseState): string {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.system) p.set("system", state.system);
  if (state.category) p.set("category", state.category);
  if (state.tags.length) p.set("tags", state.tags.join(","));
  if (state.desc) p.set("desc", "1");
  return p.toString();
}

/** Do the discrete (system/category/tags) filters admit this row? */
export function rowPassesFilters(
  row: BrowseRowData,
  state: BrowseState,
): boolean {
  if (state.system && !row.system.split(" ").includes(state.system)) {
    return false;
  }
  if (state.category && row.category !== state.category) return false;
  return state.tags.every((t) => row.tags.includes(t));
}

/** Does the text query match this row (name/metadata, plus body when enabled)? */
export function rowPassesQuery(
  row: BrowseRowData,
  state: BrowseState,
  descText: Record<string, string> | null,
): boolean {
  if (!state.q) return true;
  const q = state.q.toLowerCase();
  if (row.name.includes(q) || row.search.includes(q)) return true;
  if (state.desc && descText) {
    return (ownGet(descText, row.href) ?? "").includes(q);
  }
  return false;
}

/** Full match: discrete filters AND the text query. */
export function rowMatches(
  row: BrowseRowData,
  state: BrowseState,
  descText: Record<string, string> | null,
): boolean {
  return rowPassesFilters(row, state) && rowPassesQuery(row, state, descText);
}

/** Letter bucket for a name; anything outside A–Z shares the "#" bucket. */
export function letterOf(name: string): string {
  const ch = name.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : "#";
}

/** One rail letter and its vertical extent in viewport coordinates. */
export interface ScrubItem {
  letter: string;
  top: number;
  bottom: number;
  disabled?: boolean;
}

/**
 * The enabled letter nearest to a pointer Y position. Positions above or below
 * the rail resolve to the first or last enabled letter.
 */
export function pickScrubLetter(
  clientY: number,
  items: ScrubItem[],
): string | null {
  let letter: string | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const distance = Math.abs(clientY - (item.top + item.bottom) / 2);
    if (!item.disabled && distance < best) {
      letter = item.letter;
      best = distance;
    }
  }
  return letter;
}

/** Is any filter narrowing the list? `desc` only widens the text query. */
export function hasActiveBrowseFilters(state: BrowseState): boolean {
  return Boolean(
    state.q || state.system || state.category || state.tags.length,
  );
}

/** Alphabetical letter-group comparator; the "#" bucket sorts last. */
export function compareLetters(a: string, b: string): number {
  if (a === "#") return 1;
  if (b === "#") return -1;
  return a.localeCompare(b);
}

type SortDirection = "asc" | "desc";

export interface BrowseSortState {
  column: string | null;
  direction: SortDirection;
}

export const DEFAULT_SORT: BrowseSortState = {
  column: null,
  direction: "asc",
};

/** Non-name column sorts put every row in one flat group instead of letter groups. */
export function isFlatSort(sort: BrowseSortState): boolean {
  return sort.column !== null && sort.column !== "name";
}

/** True when the table is in its default unsorted letter-grouped order. */
export function isDefaultSort(sort: BrowseSortState): boolean {
  return (
    sort.column === DEFAULT_SORT.column &&
    sort.direction === DEFAULT_SORT.direction
  );
}

/** Format the dynamic browse heading for a selected category without duplicating the noun. */
export function formatCategoryHeading(label: string, noun: string): string {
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

/**
 * Compute the next sort state when a column header is clicked.
 * Each column cycles ascending → descending → default (unsorted).
 */
export function nextSortState(
  current: BrowseSortState,
  clickedColumn: string,
): BrowseSortState {
  if (current.column === clickedColumn) {
    if (current.direction === "asc") {
      return { column: clickedColumn, direction: "desc" };
    }
    return { ...DEFAULT_SORT };
  }
  return { column: clickedColumn, direction: "asc" };
}

/**
 * Direction-aware name comparator for row sorting. Always compares the names
 * themselves (never current DOM order), so switching back to ascending after a
 * descending sort restores true A→Z order.
 */
export function compareNames(
  a: string,
  b: string,
  direction: SortDirection,
): number {
  const cmp = a.localeCompare(b);
  return direction === "desc" ? -cmp : cmp;
}

/**
 * Extract a leading numeric sort value from cell text such as `"3rd"`, `"18th"`,
 * `"d10"`, or `"1,500"`. Blank or non-numeric strings return `null`.
 */
export function parseNumericSortValue(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed === "—" || trimmed === "-") return null;
  const match = /^[dD]?(\d[\d,]*(?:\.\d+)?)/.exec(trimmed);
  if (!match) return null;
  const parsed = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Numeric comparator for row sorting. A row without a numeric value sorts after
 * every numeric row in both directions. Equal values sort by name, A to Z.
 */
export function compareRowsByNumber(
  aValue: number | null,
  bValue: number | null,
  aName: string,
  bName: string,
  direction: SortDirection,
): number {
  if (aValue === null || bValue === null) {
    const missingLast = Number(aValue === null) - Number(bValue === null);
    return missingLast || aName.localeCompare(bName);
  }
  const difference = direction === "desc" ? bValue - aValue : aValue - bValue;
  return difference || aName.localeCompare(bName);
}

/**
 * Price comparator for row sorting. A row without a numeric price sorts after
 * every priced row in both directions. Equal prices sort by name, A to Z.
 */
export function compareRowsByPrice(
  aPrice: number | null,
  bPrice: number | null,
  aName: string,
  bName: string,
  direction: SortDirection,
): number {
  return compareRowsByNumber(aPrice, bPrice, aName, bName, direction);
}

function normalizeSortText(value: string): string {
  const trimmed = value.trim();
  return trimmed === "—" ? "" : trimmed;
}

/**
 * Text comparator for row sorting. Blank cells always sort after populated rows
 * in both directions. Equal values sort by name, A to Z.
 */
export function compareRowsByText(
  aText: string,
  bText: string,
  aName: string,
  bName: string,
  direction: SortDirection,
): number {
  const aNorm = normalizeSortText(aText);
  const bNorm = normalizeSortText(bText);
  if (!aNorm || !bNorm) {
    const blankLast = Number(!aNorm) - Number(!bNorm);
    return blankLast || aName.localeCompare(bName);
  }
  const cmp = aNorm.localeCompare(bNorm, undefined, {
    numeric: true,
    sensitivity: "base",
  });
  return (direction === "desc" ? -cmp : cmp) || aName.localeCompare(bName);
}
