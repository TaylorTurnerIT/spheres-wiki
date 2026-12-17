/**
 * The row contract shared by the browse catalogs (`/feats/`, `/magic-items/`,
 * `/archetypes/`, `/prestige-classes/`, `/pages/`, `/tags/`), with the search
 * text, filter options, column descriptors, and tail payload built from it.
 */
import { wikiSiteConfig } from "virtual:wiki-config/site";
import type { CoreTagMeta } from "@/core/contracts/entryPlugin";
import {
  BROWSE_SSR_CAP,
  type BrowseColumn,
  type BrowseDetailTooltip,
  type BrowseOption,
  type BrowseRow,
  type BrowseTableRow,
} from "@/core/lib/browseColumns";
import { compactProvenance } from "@/core/lib/preferencesUi";

export {
  BROWSE_SSR_CAP,
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  type BrowseTableRow,
};

type BrowseTagMeta = Pick<CoreTagMeta, "label"> & { priority?: number };

function browseRowDetail(row: BrowseTableRow): string {
  return "prerequisites" in row && row.prerequisites !== undefined
    ? row.prerequisites
    : (row.detail ?? "");
}

export function rowCellText(row: BrowseTableRow, colKey: string): string {
  if (row.cells && colKey in row.cells) return row.cells[colKey] ?? "";
  if (colKey === "detail" || colKey === "prerequisites") {
    return browseRowDetail(row);
  }
  return "";
}

export function rowCellTooltip(
  row: BrowseTableRow,
  colKey: string,
): BrowseDetailTooltip | undefined {
  return (
    row.cellTooltips?.[colKey] ??
    (colKey === "detail" || colKey === "prerequisites"
      ? row.detailTooltip
      : undefined)
  );
}

/** Strip inline markdown (links, emphasis) to plain text for a table cell. */
export function stripMarkdownInline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((?:[^()\\]|\\.|\([^()]*\))*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Flatten a whole body to lowercase plain text for description search. */
export function bodyToSearchText(body: string | undefined): string {
  if (!body) return "";
  return stripMarkdownInline(body.replace(/[#>-]/g, " ")).toLowerCase();
}

export function serializeBrowseColumns(
  columns: readonly BrowseColumn[],
): Array<
  Pick<
    BrowseColumn,
    "key" | "label" | "kind" | "className" | "sortType" | "sortable"
  >
> {
  return columns.map(({ key, label, kind, className, sortType, sortable }) => ({
    key,
    label,
    kind,
    ...(className ? { className } : {}),
    ...(sortType ? { sortType } : {}),
    ...(sortable === false ? { sortable: false } : {}),
  }));
}

/** The lowercase haystack behind each row's data-search attribute — shared
    by the SSR table and the tail endpoint so both filter identically. */
export function browseSearchText(
  row: Pick<
    BrowseRow,
    | "tags"
    | "sphereLabel"
    | "sourceBookTitle"
    | "system"
    | "systems"
    | "categoryLabel"
    | "summary"
    | "cells"
    | "extraSearch"
  >,
  tagMap: ReadonlyMap<string, BrowseTagMeta>,
): string {
  const systems = wikiSiteConfig.systems;
  const systemText = row.systems?.length
    ? row.systems.map((s) => systems[s]?.label ?? s).join(" ")
    : (systems[row.system]?.label ?? row.system);
  const parts = [
    row.tags.map((t) => tagMap.get(t)?.label ?? t).join(" "),
    row.sphereLabel ?? "",
    row.sourceBookTitle,
    systemText,
    row.categoryLabel,
    row.summary,
  ];
  if (row.cells) {
    const cellText = Object.values(row.cells).filter(Boolean).join(" ");
    if (cellText) parts.push(cellText);
  }
  if (row.extraSearch) parts.push(row.extraSearch);
  return parts.join(" ").toLowerCase();
}

/** Distinct system options in `SYSTEMS` registry order. */
export function browseSystemOptions(
  rows: ReadonlyArray<{ system: string; systems?: string[] }>,
): BrowseOption[] {
  const present = new Set<string>();
  for (const r of rows) {
    if (r.systems) {
      for (const s of r.systems) present.add(s);
    } else if (r.system) {
      present.add(r.system);
    }
  }
  return Object.entries(wikiSiteConfig.systems)
    .filter(([id]) => present.has(id))
    .map(([id, sys]) => ({ value: id, text: sys.label }));
}

/** Order options by a numeric priority, then by label. */
export function sortOptionsByPriority(
  options: BrowseOption[],
  priorityOf: (value: string) => number,
): BrowseOption[] {
  return options.sort(
    (a, b) =>
      priorityOf(a.value) - priorityOf(b.value) || a.text.localeCompare(b.text),
  );
}

/** Distinct category options ordered by priority, then by label. */
export function browseCategoryOptions(
  rows: ReadonlyArray<Pick<BrowseRow, "category" | "categoryLabel">>,
  priorityOf: (value: string) => number,
): BrowseOption[] {
  const labels = new Map(rows.map((row) => [row.category, row.categoryLabel]));
  return sortOptionsByPriority(
    [...labels].map(([value, text]) => ({ value, text })),
    priorityOf,
  );
}

/** Distinct tag options carried by the rows, ordered by tag priority. */
export function browseTagOptions(
  rows: ReadonlyArray<{ tags: string[] }>,
  tagMap: ReadonlyMap<string, BrowseTagMeta>,
): BrowseOption[] {
  const seen = new Set(rows.flatMap((row) => row.tags));
  return sortOptionsByPriority(
    [...seen].map((value) => ({
      value,
      text: tagMap.get(value)?.label ?? value,
    })),
    (value) => tagMap.get(value)?.priority ?? 999,
  );
}

function compactRecord(
  record: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!record) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function compactCellTooltipKeys(
  cellTooltips: Record<string, BrowseDetailTooltip> | undefined,
): Record<string, string> | undefined {
  if (!cellTooltips) return undefined;
  const out: Record<string, string> = {};
  for (const [colKey, tip] of Object.entries(cellTooltips)) {
    out[colKey] = tip.key;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function optionalTailFields(row: BrowseTableRow): Record<string, unknown> {
  const entries: Array<[string, unknown]> = [
    ["pr", compactProvenance(row.provenance)],
    ["c", compactRecord(row.cells)],
    ["ck", compactRecord(row.cellLinks)],
    ["ct", compactCellTooltipKeys(row.cellTooltips)],
    ["dtg", row.displayTags],
    ["syss", row.systems?.length ? row.systems : undefined],
    ["pv", row.priceValue],
    ["dt", row.detailTooltip?.key],
  ];
  const out: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function toTailRow(
  row: BrowseTableRow,
  tagMap: ReadonlyMap<string, BrowseTagMeta>,
) {
  return {
    n: row.name,
    u: row.href,
    sys: row.system,
    k: row.cssKey,
    sl: wikiSiteConfig.systems[row.system]?.shortLabel ?? row.system,
    cat: row.category,
    cl: row.categoryLabel,
    t: row.tags,
    p: browseRowDetail(row),
    m: row.summary,
    q: browseSearchText(row, tagMap),
    ...optionalTailFields(row),
  };
}

/** Labels for the tail's tags, omitting those that equal the tag id. */
function collectTailLabels(
  tail: ReadonlyArray<{ t: string[] }>,
  tagMap: ReadonlyMap<string, { label?: string }>,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const id of new Set(tail.flatMap((row) => row.t))) {
    const label = tagMap.get(id)?.label;
    if (label && label !== id) labels[id] = label;
  }
  return labels;
}

function recordTooltip(
  tooltips: Record<string, { title: string; text: string; ariaLabel?: string }>,
  tip: BrowseDetailTooltip | undefined,
): void {
  if (!tip || tooltips[tip.key]) return;
  tooltips[tip.key] = {
    title: tip.title,
    text: tip.text,
    ...(tip.ariaLabel ? { ariaLabel: tip.ariaLabel } : {}),
  };
}

function collectTailTooltips(
  tailRows: ReadonlyArray<BrowseTableRow>,
): Record<string, { title: string; text: string; ariaLabel?: string }> {
  const tooltips: Record<
    string,
    { title: string; text: string; ariaLabel?: string }
  > = {};
  for (const row of tailRows) {
    recordTooltip(tooltips, row.detailTooltip);
    if (row.cellTooltips) {
      for (const tip of Object.values(row.cellTooltips)) {
        recordTooltip(tooltips, tip);
      }
    }
  }
  return tooltips;
}

/**
 * The data.json response of a catalog: the rows beyond the server-rendered cap,
 * fetched and appended by lib/browseFilterClient on idle. Keeps the catalog
 * HTML light (the fully server-rendered feat table was ~2.5MB).
 */
export function browseTailResponse(
  rows: ReadonlyArray<BrowseTableRow>,
  tagMap: ReadonlyMap<string, BrowseTagMeta>,
): Response {
  const tailRows = rows.slice(BROWSE_SSR_CAP);
  const tail = tailRows.map((row) => toTailRow(row, tagMap));
  const labels = collectTailLabels(tail, tagMap);
  const tooltips = collectTailTooltips(tailRows);
  return new Response(
    JSON.stringify({
      cap: BROWSE_SSR_CAP,
      total: rows.length,
      labels,
      ...(Object.keys(tooltips).length > 0 ? { tooltips } : {}),
      tail,
    }),
    { headers: { "Content-Type": "application/json; charset=utf-8" } },
  );
}
