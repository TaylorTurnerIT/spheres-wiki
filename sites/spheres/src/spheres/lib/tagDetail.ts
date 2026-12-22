import type { BrowseOption, BrowseRow } from "@spheres-wiki/core/lib/browseRow";
import {
  buildCoreTagDetails,
  buildTagDetailTypeOptions,
  type CoreTagDetail,
  type TagSphereLink,
  tagDetailColumns,
  tagDetailSystemOptions,
} from "@spheres-wiki/core/lib/tagDetail";
import { SPHERES_ENTRY_KINDS } from "@/spheres/entryKinds";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import {
  resolveEntryStore,
  type SpheresEntryStore,
} from "@/spheres/entryStore";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import type {
  BookMeta,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "@/spheres/types";

export { type TagSphereLink, tagDetailColumns, tagDetailSystemOptions };

export type TagDetail = CoreTagDetail<TagEntry>;

interface TagDetailMaps {
  talentMap: ReadonlyMap<string, TalentEntry>;
  featMap: ReadonlyMap<string, FeatEntry>;
  magicItemMap: ReadonlyMap<string, MagicItemEntry>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
  drawbackMap: ReadonlyMap<string, DrawbackEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
}

const ENTRY_TYPE_PRIORITY: Record<string, number> = Object.fromEntries(
  SPHERES_ENTRY_KINDS.filter((k) => k.includeInTagDetail).map((k, idx) => [
    k.id,
    idx,
  ]),
);

export function tagDetailTypeOptions(
  rows: ReadonlyArray<Pick<BrowseRow, "category" | "categoryLabel">>,
): BrowseOption[] {
  return buildTagDetailTypeOptions(rows, ENTRY_TYPE_PRIORITY);
}

function mapsAsStore(maps: TagDetailMaps): SpheresEntryStore {
  const byType: Record<string, ReadonlyMap<string, any>> = {
    talent: maps.talentMap,
    feat: maps.featMap,
    "magic-item": maps.magicItemMap,
    sphere: maps.sphereMap,
    class: maps.classMap,
    drawback: maps.drawbackMap,
  };
  return {
    books: maps.bookMetaMap,
    tags: maps.tagMap,
    values: (type: string) => byType[type]?.values() ?? [],
    of: (type: string) => byType[type] ?? new Map(),
  } as unknown as SpheresEntryStore;
}

/** Pure builder for tag detail pages and tests. */
export function buildTagDetailsFromMaps(
  maps: TagDetailMaps,
  allCollEntries: ReadonlyMap<string, any>,
): Map<string, TagDetail> {
  return buildCoreTagDetails({
    store: mapsAsStore(maps),
    tagMap: maps.tagMap,
    bookMetaMap: maps.bookMetaMap,
    groupEntries: maps.sphereMap.values(),
    allCollEntries,
    kinds: SPHERES_ENTRY_KINDS,
    entryPolicy: spheresEntryPolicy,
    getEntryTags: (entry) =>
      buildOrderedTagIds(entry, maps.bookMetaMap, maps.tagMap, {
        showHidden: true,
      }),
    buildSuperseded: supersededByPolishedChecker as any,
  });
}

let cache: Map<string, TagDetail> | null = null;

/**
 * Tag -> unified BrowseRow[] detail pages and tail endpoints. Memoized once per
 * build so [tag].astro and [tag]/data.json.ts share the single index walk.
 */
export async function buildTagDetails(): Promise<Map<string, TagDetail>> {
  if (cache) return cache;
  const store = await resolveEntryStore();
  cache = buildCoreTagDetails({
    store,
    tagMap: store.tags,
    bookMetaMap: store.books,
    groupEntries: store.values<SphereEntry>("sphere"),
    allCollEntries: store.rawEntries,
    kinds: SPHERES_ENTRY_KINDS,
    entryPolicy: spheresEntryPolicy,
    getEntryTags: (entry) =>
      buildOrderedTagIds(entry, store.books, store.tags, {
        showHidden: true,
      }),
    buildSuperseded: supersededByPolishedChecker as any,
  });
  return cache;
}
