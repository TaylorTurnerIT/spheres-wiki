/**
 * The row contract shared by the browse catalogs (`/feats/`, `/magic-items/`),
 * with the search text, filter options, and tail payload built from it.
 */
import { SYSTEMS } from "@/config/site";
import {
  type ContentProvenance,
  compactProvenance,
} from "@/lib/contentPreferences";
import type { TagEntry } from "@/lib/types";

/** Rows rendered into the static HTML; the tail is served by the catalog's
    data.json and rendered client-side (lib/browseFilterClient). */
export const BROWSE_SSR_CAP = 300;

export type BrowseOption = { value: string; text: string };

export type BrowseDetailTooltip = {
  key: string;
  title: string;
  text: string;
  ariaLabel?: string;
};

export interface BrowseRow {
  /** Unique row key — the canonical href. */
  key: string;
  id: string;
  name: string;
  /** Optional tag id when column 1 renders as a TagBadge instead of plain link text. */
  nameTagId?: string;
  system: string;
  /** Multi-system entries (e.g. `/tags/`): overrides single `system` badge + filter data. */
  systems?: string[];
  /** CSS namespace key (power|might|guile|champ) for `--clr-ns` coloring. */
  cssKey: string;
  category: string;
  categoryLabel: string;
  sphere?: string;
  sphereLabel?: string;
  sourceBook: string;
  sourceBookTitle: string;
  provenance: ContentProvenance;
  tags: string[];
  /** Plain-text badges shown before the tag badges. */
  metaBadges?: string[];
  /** Third-column text. */
  detail: string;
  /** Optional portal tooltip attached to the third-column detail text. */
  detailTooltip?: BrowseDetailTooltip;
  summary: string;
  /** Optional trusted HTML summary (rendered via `set:html`, falls back to `summary`). */
  summaryHtml?: string;
  href: string;
  /** Sort key for price ordering; absent when the price is not a number. */
  priceValue?: number;
  /** More text that the search box matches. */
  extraSearch?: string;
}

/** A row that names its third column `detail`, or `prerequisites` (feats). */
export type BrowseTableRow = Omit<BrowseRow, "detail"> &
  ({ detail: string } | { prerequisites: string });

export function browseRowDetail(row: BrowseTableRow): string {
  return "detail" in row ? row.detail : row.prerequisites;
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
    | "metaBadges"
    | "extraSearch"
  >,
  tagMap: Map<string, TagEntry>,
): string {
  const systemText = row.systems?.length
    ? row.systems.map((s) => SYSTEMS[s]?.label ?? s).join(" ")
    : (SYSTEMS[row.system]?.label ?? row.system);
  const parts = [
    row.tags.map((t) => tagMap.get(t)?.label ?? t).join(" "),
    row.sphereLabel ?? "",
    row.sourceBookTitle,
    systemText,
    row.categoryLabel,
    row.summary,
  ];
  if (row.metaBadges?.length) parts.push(row.metaBadges.join(" "));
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
  return Object.entries(SYSTEMS)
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
  tagMap: Map<string, TagEntry>,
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

function optionalTailFields(row: BrowseTableRow) {
  const provenance = compactProvenance(row.provenance);
  return {
    ...(provenance ? { pr: provenance } : {}),
    ...(row.metaBadges?.length ? { mb: row.metaBadges } : {}),
    ...(row.priceValue !== undefined ? { pv: row.priceValue } : {}),
    ...(row.detailTooltip ? { dt: row.detailTooltip.key } : {}),
  };
}

function toTailRow(row: BrowseTableRow, tagMap: Map<string, TagEntry>) {
  return {
    n: row.name,
    u: row.href,
    sys: row.system,
    k: row.cssKey,
    sl: SYSTEMS[row.system]?.shortLabel ?? row.system,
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

function collectTailTooltips(
  tailRows: ReadonlyArray<BrowseTableRow>,
): Record<string, { title: string; text: string; ariaLabel?: string }> {
  const tooltips: Record<
    string,
    { title: string; text: string; ariaLabel?: string }
  > = {};
  for (const row of tailRows) {
    const tip = row.detailTooltip;
    if (!tip || tooltips[tip.key]) continue;
    tooltips[tip.key] = {
      title: tip.title,
      text: tip.text,
      ...(tip.ariaLabel ? { ariaLabel: tip.ariaLabel } : {}),
    };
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
  tagMap: Map<string, TagEntry>,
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
