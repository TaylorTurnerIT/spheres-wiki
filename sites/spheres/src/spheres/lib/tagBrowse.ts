import type { BrowseRow } from "@spheres-wiki/core/lib/browseRow";
import {
  buildCoreTagBrowseRows,
  TAG_BROWSE_COLUMNS,
  tagCategoryOptions,
  tagSystemOptions,
} from "@spheres-wiki/core/lib/tagBrowse";
import { SPHERES_ENTRY_KINDS } from "@/spheres/entryKinds";
import type { SpheresEntryStore } from "@/spheres/entryStore";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import type {
  BookMeta,
  ClassEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "@/spheres/types";

export { TAG_BROWSE_COLUMNS, tagCategoryOptions, tagSystemOptions };

interface TagBrowseMaps {
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  talentMap: ReadonlyMap<string, TalentEntry>;
  featMap: ReadonlyMap<string, FeatEntry>;
  magicItemMap: ReadonlyMap<string, MagicItemEntry>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
}

function mapsAsStore(maps: TagBrowseMaps): SpheresEntryStore {
  const byType = new Map<string, ReadonlyMap<string, any>>([
    ["talent", maps.talentMap],
    ["feat", maps.featMap],
    ["magic-item", maps.magicItemMap],
    ["sphere", maps.sphereMap],
    ["class", maps.classMap],
  ]);
  return {
    books: maps.bookMetaMap,
    tags: maps.tagMap,
    values: (type: string) => byType.get(type)?.values() ?? [],
    of: (type: string) => byType.get(type) ?? new Map(),
  } as unknown as SpheresEntryStore;
}

export function buildTagBrowseRows(maps: TagBrowseMaps): BrowseRow[] {
  return buildCoreTagBrowseRows({
    store: mapsAsStore(maps),
    tagMap: maps.tagMap,
    bookMetaMap: maps.bookMetaMap,
    groupEntries: maps.sphereMap.values(),
    kinds: SPHERES_ENTRY_KINDS,
    getEntryTags: (entry) =>
      buildOrderedTagIds(entry, maps.bookMetaMap, maps.tagMap, {
        includeSphere: true,
      }),
  });
}
