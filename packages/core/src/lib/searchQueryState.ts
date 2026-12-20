/**
 * Pure query/facet/sort/filter state and formatting helpers for `/search/`.
 * Side-effect free on import.
 */

import { ownGet } from "./asyncState";
import type { SearchResult } from "./pagefindClient";
import { parseSearchTags } from "./searchCardRenderer";

export type BrowseSortOrder = "default" | "asc" | "desc";

export interface IndexedSearchResult extends SearchResult {
  manifestIndex?: number;
}

export interface SearchSystemMeta {
  readonly label: string;
  readonly key: string;
  readonly cssKey: string;
}

export interface SearchFacetState {
  readonly system: string | null;
  readonly type: string | null;
  readonly sphere: string | null;
  readonly tag: string | null;
}

export interface FilteredBrowseResults {
  readonly results: IndexedSearchResult[];
  readonly allowedCount: number;
}

/** Return the normalized query when Pagefind full-text search applies (>= 2 chars). */
export function toEffectiveQuery(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed.length >= 2 ? trimmed : null;
}

export function parseSortParam(raw: string | null): BrowseSortOrder {
  return raw === "asc" || raw === "desc" ? raw : "default";
}

export function parseSearchParams(search: string): {
  q: string;
  system: string;
  type: string;
  sphere: string;
  tag: string;
  sort: BrowseSortOrder;
} {
  const p = new URLSearchParams(search);
  return {
    q: p.get("q") ?? "",
    system: p.get("system") ?? "",
    type: p.get("type") ?? "",
    sphere: p.get("sphere") ?? "",
    tag: p.get("tag") ?? "",
    sort: parseSortParam(p.get("sort")),
  };
}

export function buildSearchParams(
  q: string,
  facets: SearchFacetState,
  sort: BrowseSortOrder,
): URLSearchParams {
  const p = new URLSearchParams();
  const effectiveQuery = toEffectiveQuery(q);
  if (effectiveQuery) p.set("q", effectiveQuery);
  if (facets.system) p.set("system", facets.system);
  if (facets.type) p.set("type", facets.type);
  if (facets.sphere) p.set("sphere", facets.sphere);
  if (facets.tag) p.set("tag", facets.tag);
  if (sort !== "default") p.set("sort", sort);
  return p;
}

export function resolveSystemLabelByKey(
  systemMapByLabel: ReadonlyMap<string, SearchSystemMeta>,
  key: string,
): string {
  for (const [label, meta] of systemMapByLabel) {
    if (meta.key === key) return label;
  }
  return key;
}

export function createParsedTagMatcher(): (
  rawTags: string,
  targetTag: string,
) => boolean {
  const cache = new Map<string, Set<string>>();
  return (rawTags: string, targetTag: string): boolean => {
    if (!rawTags) return false;
    let set = cache.get(rawTags);
    if (!set) {
      set = new Set(parseSearchTags(rawTags));
      cache.set(rawTags, set);
    }
    return set.has(targetTag);
  };
}

function matchesActiveFacets(
  meta: SearchResult["meta"],
  facets: SearchFacetState,
  targetSystem: string,
  hasTag: (rawTags: string, targetTag: string) => boolean,
): boolean {
  if (targetSystem && targetSystem !== (meta?.system ?? "")) return false;
  if (facets.type && (meta?.type ?? "") !== facets.type) return false;
  if (facets.sphere && (meta?.sphere ?? "") !== facets.sphere) return false;
  if (facets.tag && !hasTag(meta?.tags ?? "", facets.tag)) return false;
  return true;
}

function sortBrowseResults(
  results: IndexedSearchResult[],
  sort: BrowseSortOrder,
): IndexedSearchResult[] {
  if (sort === "default") return results;
  const dir = sort === "desc" ? -1 : 1;
  return [...results].sort(
    (a, b) => dir * (a.meta?.title ?? "").localeCompare(b.meta?.title ?? ""),
  );
}

/** Single-pass preference + facet + sort filter for browse-all and manifest queries. */
export function filterAndSortBrowseResults(
  entries: readonly IndexedSearchResult[],
  facets: SearchFacetState,
  sort: BrowseSortOrder,
  systemMapByLabel: ReadonlyMap<string, SearchSystemMeta>,
  isVisible: (system: string, provenance: string) => boolean,
  hasTag: (rawTags: string, targetTag: string) => boolean,
): FilteredBrowseResults {
  const targetSystem = facets.system
    ? resolveSystemLabelByKey(systemMapByLabel, facets.system)
    : "";
  const memo = new Map<string, boolean>();
  const results: IndexedSearchResult[] = [];
  let allowedCount = 0;

  for (const r of entries) {
    const meta = r.meta;
    const sys = meta?.system ?? "";
    const prov = meta?.provenance ?? "";
    const memoKey = `${sys}\0${prov}`;
    let allowed = memo.get(memoKey);
    if (allowed === undefined) {
      allowed = isVisible(sys, prov);
      memo.set(memoKey, allowed);
    }
    if (!allowed) continue;
    allowedCount += 1;
    if (matchesActiveFacets(meta, facets, targetSystem, hasTag)) {
      results.push(r);
    }
  }

  return { results: sortBrowseResults(results, sort), allowedCount };
}

export function matchesManifestQuery(r: SearchResult, qLower: string): boolean {
  const fields = [
    r.meta?.title ?? "",
    r.meta?.sphere ?? "",
    r.meta?.tags ?? "",
    r.meta?.subtitle ?? "",
    r.meta?.book ?? "",
    r.url,
  ];
  return fields.some((field) => field.toLowerCase().includes(qLower));
}

export function formatResultCount(
  filteredTotal: number,
  total: number,
  approximate: boolean,
): string {
  if (filteredTotal === 0) return "No results found.";
  if (approximate) return `${filteredTotal}+ results`;
  if (filteredTotal === total) {
    return `${total} result${total === 1 ? "" : "s"}`;
  }
  return `${filteredTotal} of ${total} result${total === 1 ? "" : "s"}`;
}

export function buildActiveFilterSummary(
  query: string,
  facets: SearchFacetState,
  systemMapByLabel: ReadonlyMap<string, SearchSystemMeta>,
  kindLabels: Readonly<Record<string, string>>,
  tagLabelById: ReadonlyMap<string, string>,
): string {
  const parts: string[] = [];
  if (facets.system) {
    const label = systemMapByLabel.get(
      resolveSystemLabelByKey(systemMapByLabel, facets.system),
    )?.label;
    parts.push(label || facets.system);
  }
  if (facets.type) {
    parts.push(ownGet(kindLabels, facets.type) ?? facets.type);
  }
  if (facets.sphere) parts.push(`${facets.sphere} Sphere`);
  if (facets.tag) {
    const label = tagLabelById.get(facets.tag) ?? facets.tag;
    parts.push(`Tag: ${label}`);
  }
  if (query && parts.length > 0) {
    return `Matching “${query}” in ${parts.join(" · ")}.`;
  }
  if (query) return `Matching “${query}”.`;
  if (parts.length > 0) return `Filtered by ${parts.join(" · ")}.`;
  return "Filters are narrowing these results.";
}
