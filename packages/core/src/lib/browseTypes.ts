/**
 * Shared client-side browse types and safe JSON attribute parsers.
 * Side-effect free on import.
 */

import type { createSingleFlightLoader } from "./asyncState";
import { type BrowseColumn, DEFAULT_BROWSE_COLUMNS } from "./browseColumns";
import type { BrowseRowData, BrowseSortState } from "./browseFilter";
import type { ClientSystemSummary } from "./systems";

export type Selectable = {
  destroy(): void;
  setValue(v: string | string[], silent?: boolean): void;
  focus?(): void;
  open?(): void;
};

export interface BrowseEls {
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

export type TailTooltip = {
  title: string;
  text: string;
  ariaLabel?: string;
};

export interface TailDecodeDicts {
  tags: readonly string[];
  provs: readonly string[];
  bookOffset: number;
}

export type RawTailRow = {
  n: string;
  u: string;
  sys: string;
  syss?: string[];
  k?: string;
  sl?: string;
  cat: string;
  cl?: string;
  t?: ReadonlyArray<string | number>;
  nt?: string;
  dtg?: ReadonlyArray<string | number>;
  c?: Record<string, string>;
  ck?: Record<string, string>;
  ct?: Record<string, string>;
  p?: string;
  m?: string;
  mh?: string;
  q?: string;
  b?: number;
  x?: string;
  pr?: string | number;
  pv?: number;
  dt?: string;
};

export type TailRow = {
  n: string;
  u: string;
  sys: string;
  syss?: string[];
  k: string;
  sl: string;
  cat: string;
  t: string[];
  /** Optional tag id when column 1 renders as a tag badge. */
  nt?: string;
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
  /** Optional HTML summary sanitized on the client via `sanitizeHtmlFragment`. */
  mh?: string;
  q?: string;
  b?: number;
  x?: string;
  pr?: string;
  /** Numeric price. */
  pv?: number;
  /** Optional fallback detail tooltip key into `tooltips`. */
  dt?: string;
};

export interface BrowseTailPayload {
  v?: number;
  cap: number;
  total: number;
  labels?: Record<string, string>;
  tags?: string[];
  books?: string[];
  provs?: string[];
  tooltips?: Record<string, TailTooltip>;
  tail: RawTailRow[];
}

export type SingleFlightHandle<T> = ReturnType<
  typeof createSingleFlightLoader<T>
>;

export interface BrowseTailRendererApi {
  mountTailRows(ctx: BrowseContext, table: HTMLElement, rows: TailRow[]): void;
  tailRowSearchText(ctx: BrowseContext, row: TailRow): string;
}

export interface BrowseContext {
  els: BrowseEls;
  noun: string;
  hashMode: string;
  columns: readonly BrowseColumn[];
  sort: BrowseSortState;
  sortSeq: number;
  appliedSortSeq: number;
  systemLabels: Map<string, string>;
  categoryLabels: Map<string, string>;
  tagLabels: Map<string, string> | null;
  books: string[];
  searchCache: WeakMap<HTMLElement, string>;
  tailSearchCache: WeakMap<TailRow, string>;
  unmountedTail: TailRow[];
  tailRenderer: BrowseTailRendererApi | null;
  tailLabels: Record<string, string>;
  tailTooltips: Record<string, TailTooltip>;
  instances: Map<string, Selectable>;
  selectsReady: Promise<void> | null;
  descLoader: SingleFlightHandle<Record<string, string>>;
  tailLoader: SingleFlightHandle<void>;
  descText: Record<string, string> | null;
  debounce: ReturnType<typeof setTimeout> | null;
  cancelIdle: (() => void) | null;
  destroyed: boolean;
  tailLoaded: boolean;
  /** Newest scrubbed letter that still waits for the tail rows. */
  pendingScrubLetter: string | null;
  controller: AbortController;
  systems: Readonly<Record<string, ClientSystemSummary>>;
  tailUrl: string;
  tailDefer: boolean;
  searchTextUrl: string;
  rowCache: WeakMap<HTMLElement, BrowseRowData>;
}

/** Parse serialized column descriptors from `data-columns`, falling back to defaults. */
export function parseColumns(table: HTMLElement): readonly BrowseColumn[] {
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

/** Parse serialized system summaries from `data-systems` into a null-prototype map. */
export function parseSystems(
  table: HTMLElement,
): Readonly<Record<string, ClientSystemSummary>> {
  const out: Record<string, ClientSystemSummary> = Object.create(null);
  const raw = table.dataset.systems;
  if (!raw) return out;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed)) {
        if (value && typeof value === "object") {
          out[key] = value as ClientSystemSummary;
        }
      }
    }
  } catch {
    // Fall back to empty map if malformed.
  }
  return out;
}

/** Parse serialized book titles from `data-books`. */
export function parseBooks(table: HTMLElement): string[] {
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

/** Collect `<option>` value -> text labels from a `<select>`. */
export function collectOptionLabels(
  select: HTMLSelectElement | null,
): Map<string, string> {
  const labels = new Map<string, string>();
  if (!select) return labels;
  for (const opt of Array.from(select.options)) {
    labels.set(opt.value, opt.text);
  }
  return labels;
}

export function getTagLabels(ctx: BrowseContext): Map<string, string> {
  if (!ctx.tagLabels) {
    ctx.tagLabels = collectOptionLabels(ctx.els.tags);
  }
  return ctx.tagLabels;
}
