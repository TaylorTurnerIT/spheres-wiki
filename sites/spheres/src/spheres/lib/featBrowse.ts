/**
 * Feat browse manifest builder.
 *
 * Produces the lightweight, deterministic metadata rows that drive the
 * `/feats/` catalog table (spec §4.1). Intentionally body-free: the browse
 * surface never renders feat prose, so this manifest carries only what the
 * table and its client-side filter need. Full body text is served separately
 * and lazily by the `search-text.json` endpoint (see `buildFeatSearchText`).
 *
 * The row contract and the helpers that every catalog shares live in
 * `browseRow.ts`.
 */

import { hasOwnKey } from "@spheres-wiki/core/lib/asyncState";
import {
  type BrowseOption,
  type BrowseRow,
  bodyToSearchText,
  sortOptionsByPriority,
  stripMarkdownInline,
} from "@spheres-wiki/core/lib/browseRow";
import { systemCssKey, systemIdKey } from "@spheres-wiki/core/lib/systems";
import { url } from "@spheres-wiki/core/lib/url";
import {
  getCanonicalFeatCategory,
  getFeatUrl,
} from "@spheres-wiki/pf1e/lib/featCategories";
import { SYSTEMS } from "@/config/site";
import { classifyEntryProvenance } from "@/spheres/lib/contentPreferences";
import {
  supersededByPolishedChecker,
  supersededSphereIdsByPolished,
} from "@/spheres/lib/editionCounterparts";
import { contentEntryKey } from "@/spheres/lib/entryIdentity";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import type {
  BookMeta,
  FeatEntry,
  SphereEntry,
  TagEntry,
} from "@/spheres/types";

export {
  BROWSE_SSR_CAP,
  bodyToSearchText,
  browseSearchText,
  browseSystemOptions as featSystemOptions,
  browseTagOptions as featTagOptions,
  stripMarkdownInline,
} from "@spheres-wiki/core/lib/browseRow";

interface FeatBrowseRow extends Omit<BrowseRow, "detail"> {
  sphere: string;
  sphereLabel: string;
  prerequisites: string;
}

/** Maps this builder reads from `CoreEntryStore`. */
interface BrowseMaps {
  featMap: ReadonlyMap<string, FeatEntry>;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
}

/**
 * Pull the plain-text prerequisites line out of a feat body.
 * Feats declare prerequisites as a `**Prerequisites:** …` paragraph; returns
 * an empty string when the feat has none.
 */
export function extractPrerequisites(body: string | undefined): string {
  if (!body) return "";
  const match = body.match(
    /(?:^|\n)\*\*Prerequisites?:\*\*\s*([\s\S]*?)(?=\n\s*\n|\n\*\*[^*\n]+:\*\*|$)/i,
  );
  return match ? stripMarkdownInline(match[1]) : "";
}

function collEntryFor(
  feat: FeatEntry,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): { body?: string } | undefined {
  return collEntriesMap.get(contentEntryKey("feat", feat.system, feat.id));
}

function browsableFeats(maps: BrowseMaps): FeatEntry[] {
  return [...maps.featMap.values()]
    .filter((feat) => hasOwnKey(SYSTEMS, feat.system))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function categoryLabelFor(
  category: string,
  system: string,
  maps: BrowseMaps,
): string {
  return (
    maps.sphereMap.get(systemIdKey(system, category))?.name ??
    maps.tagMap.get(category)?.label ??
    category
  );
}

function sphereLabelFor(
  sphere: string,
  system: string,
  maps: BrowseMaps,
): string {
  if (!sphere) return "";
  return maps.sphereMap.get(systemIdKey(system, sphere))?.name ?? sphere;
}

/** Map a single feat entry to its body-free browse row. */
function featToBrowseRow(
  feat: FeatEntry,
  maps: BrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
  supersededByPolished: boolean,
): FeatBrowseRow {
  const category = getCanonicalFeatCategory(feat, maps.tagMap);
  const href = url(getFeatUrl(feat, maps.tagMap));
  const sphere = feat.sphere ?? "";
  return {
    key: href,
    id: feat.id,
    name: feat.name,
    system: feat.system,
    cssKey: systemCssKey(feat.system),
    category,
    categoryLabel: categoryLabelFor(category, feat.system, maps),
    sphere,
    sphereLabel: sphereLabelFor(sphere, feat.system, maps),
    sourceBook: feat.sourceBook,
    sourceBookTitle:
      maps.bookMetaMap.get(feat.sourceBook)?.title ?? feat.sourceBook,
    provenance: classifyEntryProvenance(
      maps.bookMetaMap.get(feat.sourceBook),
      feat.edition,
      feat.system,
      { supersededByPolished },
    ),
    tags: buildOrderedTagIds(feat, maps.bookMetaMap, maps.tagMap, {
      showHidden: !!(feat.dualSphere && feat.dualSphere !== "any"),
    }),
    prerequisites: extractPrerequisites(
      collEntryFor(feat, collEntriesMap)?.body,
    ),
    summary: feat.summary ?? "",
    href,
  };
}

/** Build the deterministic, body-free browse manifest for every routed feat. */
export function buildFeatBrowseRows(
  maps: BrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): FeatBrowseRow[] {
  const isSuperseded = supersededByPolishedChecker(
    maps.featMap.values(),
    maps.bookMetaMap,
    undefined,
    supersededSphereIdsByPolished(maps.sphereMap.values(), maps.bookMetaMap),
  );
  return browsableFeats(maps).map((feat) =>
    featToBrowseRow(feat, maps, collEntriesMap, isSuperseded(feat)),
  );
}

/**
 * Build the lazy description-search text map: href → lowercase plain body.
 * Served by the `search-text.json` endpoint so no feat body text ships in the
 * initial page HTML (spec §4.3).
 */
export function buildFeatSearchText(
  maps: BrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const feat of browsableFeats(maps)) {
    const href = url(getFeatUrl(feat, maps.tagMap));
    out[href] = bodyToSearchText(collEntryFor(feat, collEntriesMap)?.body);
  }
  return out;
}

/** Distinct category options, ordered by tag priority then label. */
export function featCategoryOptions(
  rows: FeatBrowseRow[],
  tagMap: ReadonlyMap<string, TagEntry>,
): BrowseOption[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (!seen.has(row.category)) seen.set(row.category, row.categoryLabel);
  }
  return sortOptionsByPriority(
    [...seen].map(([value, text]) => ({ value, text })),
    (value) => tagMap.get(value)?.priority ?? 999,
  );
}
