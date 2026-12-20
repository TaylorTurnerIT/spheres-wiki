/**
 * The row contract shared by the browse catalogs (`/feats/`, `/magic-items/`,
 * `/archetypes/`, `/prestige-classes/`, `/pages/`, `/tags/`), with the search
 * text, filter options, column descriptors, and tail payload built from it.
 */
import { wikiSiteConfig } from "virtual:wiki-config/site";
import type { CoreTagMeta } from "../contracts/entryPlugin";
import { hasOwnKey, ownGet } from "./asyncState";
import {
  BROWSE_SSR_CAP,
  type BrowseColumn,
  type BrowseDetailTooltip,
  type BrowseOption,
  type BrowseRow,
  type BrowseTableRow,
} from "./browseColumns";
import { compactProvenance } from "./preferencesUi";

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
  if (hasOwnKey(row.cells, colKey)) return ownGet(row.cells, colKey) ?? "";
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
    ownGet(row.cellTooltips, colKey) ??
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

/**
 * The lowercase haystack behind each row's search metadata — kept exported
 * for search-text unit tests and parity verification.
 *
 * @public
 */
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
    ? row.systems.map((s) => ownGet(systems, s)?.label ?? s).join(" ")
    : (ownGet(systems, row.system)?.label ?? row.system);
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

interface StringInterner {
  table: string[];
  intern(value: string | undefined): number | undefined;
}

function buildInterner(values: Iterable<string | undefined>): StringInterner {
  const counts = new Map<string, number>();
  for (const v of values) {
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const table = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([v]) => v);
  const index = new Map(table.map((v, i) => [v, i]));
  return {
    table,
    intern(value: string | undefined) {
      return value ? index.get(value) : undefined;
    },
  };
}

interface TailInterners {
  books: StringInterner;
  provs: StringInterner;
  tags: StringInterner;
}

function internTagList(
  tagIds: readonly string[],
  tags: StringInterner,
): number[] {
  const out: number[] = [];
  for (const id of tagIds) {
    const idx = tags.intern(id);
    if (idx !== undefined) out.push(idx);
  }
  return out;
}

function optionalTailFields(
  row: BrowseTableRow,
  interners: TailInterners,
): Record<string, unknown> {
  const detail = browseRowDetail(row);
  const extra = [row.sphereLabel, row.extraSearch]
    .filter(Boolean)
    .join(" ")
    .trim();
  const tagIndices = internTagList(row.tags, interners.tags);
  const displayTagIndices = row.displayTags
    ? internTagList(row.displayTags, interners.tags)
    : undefined;
  const entries: Array<[string, unknown]> = [
    ["t", tagIndices.length > 0 ? tagIndices : undefined],
    ["nt", row.nameTagId],
    ["dtg", displayTagIndices],
    ["p", detail || undefined],
    ["m", row.summary || undefined],
    ["mh", row.summaryHtml],
    ["b", interners.books.intern(row.sourceBookTitle)],
    ["pr", interners.provs.intern(compactProvenance(row.provenance))],
    ["x", extra ? extra.toLowerCase() : undefined],
    ["c", compactRecord(row.cells)],
    ["ck", compactRecord(row.cellLinks)],
    ["ct", compactCellTooltipKeys(row.cellTooltips)],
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

function toTailRow(row: BrowseTableRow, interners: TailInterners) {
  return {
    n: row.name,
    u: row.href,
    sys: row.system,
    cat: row.category,
    ...optionalTailFields(row, interners),
  };
}

/** Labels for the tail's tags (and nameTagId), omitting those that equal the tag id. */
function collectTailLabels(
  tagIds: readonly string[],
  tagMap: ReadonlyMap<string, { label?: string }>,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const id of tagIds) {
    const label = tagMap.get(id)?.label;
    if (label && label !== id) labels[id] = label;
  }
  return labels;
}

function recordTooltip(
  tooltips: Record<string, { title: string; text: string; ariaLabel?: string }>,
  tip: BrowseDetailTooltip | undefined,
): void {
  if (!tip || hasOwnKey(tooltips, tip.key)) return;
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
 * The compact v2 `data.json` response of a catalog: rows beyond the
 * server-rendered cap, with `books[]`, `provs[]`, and `tags[]` interned and
 * derivable fields (`k`, `sl`, `cl`, `q`) omitted. Reconstructed by
 * `lib/browseFilterClient` with an identical search haystack.
 */
export function browseTailResponse(
  rows: ReadonlyArray<BrowseTableRow>,
  tagMap: ReadonlyMap<string, BrowseTagMeta>,
): Response {
  const tailRows = rows.slice(BROWSE_SSR_CAP);
  const interners: TailInterners = {
    books: buildInterner(tailRows.map((r) => r.sourceBookTitle)),
    provs: buildInterner(tailRows.map((r) => compactProvenance(r.provenance))),
    tags: buildInterner(
      tailRows.flatMap((r) => [
        ...r.tags,
        ...(r.displayTags ?? []),
        ...(r.nameTagId ? [r.nameTagId] : []),
      ]),
    ),
  };
  const tail = tailRows.map((row) => toTailRow(row, interners));
  const labels = collectTailLabels(interners.tags.table, tagMap);
  const tooltips = collectTailTooltips(tailRows);
  return new Response(
    JSON.stringify({
      v: 2,
      cap: BROWSE_SSR_CAP,
      total: rows.length,
      labels,
      ...(interners.tags.table.length > 0
        ? { tags: interners.tags.table }
        : {}),
      ...(interners.books.table.length > 0
        ? { books: interners.books.table }
        : {}),
      ...(interners.provs.table.length > 0
        ? { provs: interners.provs.table }
        : {}),
      ...(Object.keys(tooltips).length > 0 ? { tooltips } : {}),
      tail,
    }),
    { headers: { "Content-Type": "application/json; charset=utf-8" } },
  );
}
