import { SYSTEMS } from "@/config/site";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  browseCategoryOptions,
} from "@/core/lib/browseRow";
import { url } from "@/core/lib/url";
import { drawbackDetailPath } from "@/lib/castingTraditions/routes";
import { classifyEntryProvenance } from "@/lib/contentPreferences";
import {
  DRAWBACK_PAIRING,
  type EditionScope,
  supersededByPolishedChecker,
  supersededSphereIdsByPolished,
  TALENT_SCOPE,
} from "@/lib/editionCounterparts";
import { contentEntryKey } from "@/lib/entryIdentity";
import { getFeatUrl } from "@/lib/featCategories";
import {
  getMagicItemCategoryLabel,
  getMagicItemCategoryTagId,
  getMagicItemUrl,
} from "@/lib/magicItemCategories";
import { buildSystemIdIndex, systemCssKey, systemIdKey } from "@/lib/systems";
import { buildOrderedTagIds } from "@/lib/tags";
import type {
  BookMeta,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "@/lib/types";
import { resolveEntryStore } from "@/spheres/entryStore";

/** Build clean non-redundant columns for one `/tags/[tag]/` table. */
export function tagDetailColumns(
  rows: ReadonlyArray<Pick<BrowseRow, "category" | "cells">>,
): BrowseColumn[] {
  const hasMultipleTypes = new Set(rows.map((r) => r.category)).size > 1;
  const hasSphere = rows.some((r) => Boolean(r.cells?.sphere));
  const hasItemCategory = rows.some((r) => Boolean(r.cells?.itemCategory));
  const cols: BrowseColumn[] = [
    {
      key: "name",
      label: "Name",
      kind: "name",
      className: "browse-cell-name",
    },
  ];
  if (hasMultipleTypes) {
    cols.push({ key: "type", label: "Type", kind: "text" });
  }
  if (hasSphere) {
    cols.push({ key: "sphere", label: "Sphere", kind: "text" });
  }
  if (hasItemCategory) {
    cols.push({ key: "itemCategory", label: "Category", kind: "text" });
  }
  cols.push(
    {
      key: "tags",
      label: "Tags",
      kind: "tags",
      className: "browse-cell-tags",
    },
    { key: "sourceBook", label: "Source Book", kind: "text" },
  );
  return cols;
}

type TagDetailEntryType =
  "talent" | "feat" | "magic-item" | "sphere" | "class" | "drawback";

export interface TagSphereLink {
  name: string;
  href: string;
}

export interface TagDetail {
  tag: TagEntry;
  rows: BrowseRow[];
  collEntry: any;
  bookTitle: string;
  sphereLink?: TagSphereLink;
}

export interface TagDetailMaps {
  talentMap: Map<string, TalentEntry>;
  featMap: Map<string, FeatEntry>;
  magicItemMap: Map<string, MagicItemEntry>;
  sphereMap: Map<string, SphereEntry>;
  classMap: Map<string, ClassEntry>;
  drawbackMap: Map<string, DrawbackEntry>;
  bookMetaMap: Map<string, BookMeta>;
  tagMap: Map<string, TagEntry>;
}

export { browseSystemOptions as tagDetailSystemOptions } from "@/core/lib/browseRow";

const ENTRY_TYPE_LABELS: Record<TagDetailEntryType, string> = {
  talent: "Talent",
  feat: "Feat",
  "magic-item": "Magic Item",
  sphere: "Sphere",
  class: "Class",
  drawback: "Drawback",
};

const ENTRY_TYPE_PRIORITY: Record<string, number> = {
  sphere: 0,
  talent: 1,
  feat: 2,
  "magic-item": 3,
  class: 4,
  drawback: 5,
};

type SupersededCheckers = Record<TagDetailEntryType, (entry: any) => boolean>;

interface EntrySourceSpec {
  entries: Iterable<[string, any]>;
  entryType: TagDetailEntryType;
  href: (entry: any) => string;
  sphereOf: (entry: any) => string | undefined;
  itemCategoryOf?: (entry: any) => { label: string; tagId: string };
}

interface PreparedTagTarget {
  baseRow: Omit<BrowseRow, "tags">;
  allBadges: string[];
  excludedCategoryTagId: string | undefined;
}

/** One Polished-supersession checker per entry type; build once per walk. */
function buildSupersededCheckers(maps: TagDetailMaps): SupersededCheckers {
  const {
    talentMap,
    featMap,
    magicItemMap,
    sphereMap,
    classMap,
    drawbackMap,
    bookMetaMap,
  } = maps;
  const sphereIds = supersededSphereIdsByPolished(
    sphereMap.values(),
    bookMetaMap,
  );
  const checker = (
    entries: Map<string, any>,
    scopeOf?: EditionScope<any>,
    cascade?: ReadonlySet<string>,
  ) =>
    supersededByPolishedChecker(
      entries.values(),
      bookMetaMap,
      scopeOf,
      cascade,
    );
  return {
    talent: checker(talentMap, TALENT_SCOPE, sphereIds),
    feat: checker(featMap, undefined, sphereIds),
    "magic-item": checker(magicItemMap),
    sphere: checker(sphereMap),
    class: checker(classMap),
    drawback: checker(drawbackMap, DRAWBACK_PAIRING.scopeOf, sphereIds),
  };
}

function entrySources(maps: TagDetailMaps): EntrySourceSpec[] {
  return [
    {
      entries: maps.talentMap,
      entryType: "talent",
      href: (t) => `/${t.system}/${t.sphere}/${t.id}/`,
      sphereOf: (t) => t.sphere,
    },
    {
      entries: maps.featMap,
      entryType: "feat",
      href: (f) => getFeatUrl(f, maps.tagMap),
      sphereOf: (f) => f.sphere,
    },
    {
      entries: maps.magicItemMap,
      entryType: "magic-item",
      href: (m) => getMagicItemUrl(m),
      sphereOf: () => undefined,
      itemCategoryOf: (m) => ({
        label: getMagicItemCategoryLabel(m.category),
        tagId: getMagicItemCategoryTagId(m.category),
      }),
    },
    {
      entries: maps.sphereMap,
      entryType: "sphere",
      href: (sp) => `/${sp.system}/${sp.id}/`,
      sphereOf: () => undefined,
    },
    {
      entries: maps.classMap,
      entryType: "class",
      href: (c) => `/${c.system}/classes/${c.id}/`,
      sphereOf: () => undefined,
    },
    {
      entries: maps.drawbackMap,
      entryType: "drawback",
      href: (d) => drawbackDetailPath(d),
      sphereOf: (d) => d.sphere ?? d.spheres?.[0],
    },
  ];
}

function resolveSphereLabel(
  entry: any,
  spec: EntrySourceSpec,
  sphereIndex: Map<string, any>,
  sphereById: Map<string, any>,
): { sphereId: string | undefined; sphereName: string } {
  const sphereId = spec.sphereOf(entry) || undefined;
  if (!sphereId) return { sphereId: undefined, sphereName: "" };
  const sphere =
    sphereIndex.get(systemIdKey(entry.system, sphereId)) ??
    sphereById.get(sphereId);
  return { sphereId, sphereName: sphere?.name || sphereId };
}

function resolveDisplayBookTitle(
  sourceBook: string,
  bookMetaMap: TagDetailMaps["bookMetaMap"],
): string {
  if (!sourceBook || sourceBook.startsWith("__")) return "";
  return bookMetaMap.get(sourceBook)?.title ?? sourceBook;
}

function prepareTarget(
  entry: any,
  spec: EntrySourceSpec,
  maps: TagDetailMaps,
  sphereIndex: Map<string, any>,
  sphereById: Map<string, any>,
  isSuperseded: (entry: any) => boolean,
): PreparedTagTarget {
  const { bookMetaMap, tagMap } = maps;
  const { sphereId, sphereName } = resolveSphereLabel(
    entry,
    spec,
    sphereIndex,
    sphereById,
  );
  const itemCategory = spec.itemCategoryOf?.(entry);
  const bookTitle = resolveDisplayBookTitle(entry.sourceBook, bookMetaMap);
  const typeLabel = ENTRY_TYPE_LABELS[spec.entryType];
  const href = url(spec.href(entry));
  const allBadges = buildOrderedTagIds(entry, bookMetaMap, tagMap, {
    showHidden: true,
  });

  return {
    allBadges,
    excludedCategoryTagId: itemCategory?.tagId,
    baseRow: {
      key: href,
      id: entry.id,
      name: entry.name,
      system: entry.system,
      cssKey: systemCssKey(entry.system),
      category: spec.entryType,
      categoryLabel: typeLabel,
      sphere: sphereId,
      sphereLabel: sphereName || undefined,
      sourceBook: entry.sourceBook,
      sourceBookTitle: bookTitle,
      provenance: classifyEntryProvenance(
        bookMetaMap.get(entry.sourceBook),
        entry.edition,
        entry.system,
        { supersededByPolished: isSuperseded(entry) },
      ),
      cells: {
        type: typeLabel,
        sphere: sphereName,
        itemCategory: itemCategory?.label ?? "",
        sourceBook: bookTitle,
      },
      summary: "",
      href,
    },
  };
}

function buildSphereLookups(sphereMap: Map<string, any>) {
  const sphereIndex = buildSystemIdIndex(sphereMap.values());
  const sphereById = new Map<string, any>();
  for (const sp of sphereMap.values()) {
    if (!sphereById.has(sp.id)) sphereById.set(sp.id, sp);
  }
  return { sphereIndex, sphereById };
}

function resolveTagSphereLink(
  tag: TagEntry,
  maps: TagDetailMaps,
  sphereIndex: Map<string, any>,
  sphereById: Map<string, any>,
): TagSphereLink | undefined {
  if (!tag.sphere) return undefined;
  const sp =
    (tag.system
      ? sphereIndex.get(systemIdKey(tag.system, tag.sphere))
      : undefined) ?? sphereById.get(tag.sphere);
  if (
    !sp ||
    !SYSTEMS[sp.system] ||
    maps.bookMetaMap.get(sp.sourceBook)?.staged
  ) {
    return undefined;
  }
  return { name: sp.name, href: url(`/${sp.system}/${sp.id}/`) };
}

function indexEntriesByTag(
  maps: TagDetailMaps,
  sphereIndex: Map<string, any>,
  sphereById: Map<string, any>,
): Map<string, PreparedTagTarget[]> {
  const superseded = buildSupersededCheckers(maps);
  const byTag = new Map<string, PreparedTagTarget[]>();
  for (const [id] of maps.tagMap) {
    byTag.set(id, []);
  }

  for (const spec of entrySources(maps)) {
    const isSuperseded = superseded[spec.entryType];
    for (const [, entry] of spec.entries) {
      if (!SYSTEMS[entry.system]) continue;
      const target = prepareTarget(
        entry,
        spec,
        maps,
        sphereIndex,
        sphereById,
        isSuperseded,
      );
      for (const tagId of new Set(target.allBadges)) {
        byTag.get(tagId)?.push(target);
      }
    }
  }
  return byTag;
}

function rowsForTag(tagId: string, targets: PreparedTagTarget[]): BrowseRow[] {
  return targets
    .map((target) => ({
      ...target.baseRow,
      // Keep full tag list for filtering (`data-tags`), while excluding the
      // browsed tag, the entry-type tag, and the magic-item category shown in Category.
      tags: target.allBadges,
      displayTags: target.allBadges.filter(
        (id) =>
          id !== tagId &&
          id !== target.baseRow.category &&
          id !== target.excludedCategoryTagId,
      ),
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id) ||
        a.system.localeCompare(b.system),
    );
}

/** Distinct entry-type options for a tag detail catalog, in canonical order. */
export function tagDetailTypeOptions(
  rows: ReadonlyArray<Pick<BrowseRow, "category" | "categoryLabel">>,
): BrowseOption[] {
  return browseCategoryOptions(rows, (type) => ENTRY_TYPE_PRIORITY[type] ?? 99);
}

/** Pure builder for tag detail pages and tests. */
export function buildTagDetailsFromMaps(
  maps: TagDetailMaps,
  allCollEntries: Map<string, any>,
): Map<string, TagDetail> {
  const { sphereIndex, sphereById } = buildSphereLookups(maps.sphereMap);
  const byTag = indexEntriesByTag(maps, sphereIndex, sphereById);
  const details = new Map<string, TagDetail>();
  for (const [, tag] of maps.tagMap) {
    const targets = byTag.get(tag.id) ?? [];
    details.set(tag.id, {
      tag,
      rows: rowsForTag(tag.id, targets),
      collEntry: allCollEntries.get(contentEntryKey("tag", undefined, tag.id)),
      bookTitle: resolveDisplayBookTitle(tag.sourceBook, maps.bookMetaMap),
      sphereLink: resolveTagSphereLink(tag, maps, sphereIndex, sphereById),
    });
  }
  return details;
}

let cache: Map<string, TagDetail> | null = null;

/**
 * Tag -> unified BrowseRow[] detail pages and tail endpoints. Memoized once per
 * build so [tag].astro and [tag]/data.json.ts share the single index walk.
 */
export async function buildTagDetails(): Promise<Map<string, TagDetail>> {
  if (cache) return cache;
  const store = await resolveEntryStore();
  const maps: TagDetailMaps = {
    talentMap: store.of<TalentEntry>("talent") as Map<string, TalentEntry>,
    featMap: store.of<FeatEntry>("feat") as Map<string, FeatEntry>,
    magicItemMap: store.of<MagicItemEntry>("magic-item") as Map<
      string,
      MagicItemEntry
    >,
    sphereMap: store.of<SphereEntry>("sphere") as Map<string, SphereEntry>,
    classMap: store.of<ClassEntry>("class") as Map<string, ClassEntry>,
    drawbackMap: store.of<DrawbackEntry>("drawback") as Map<
      string,
      DrawbackEntry
    >,
    bookMetaMap: store.books as Map<string, BookMeta>,
    tagMap: store.tags as Map<string, TagEntry>,
  };
  cache = buildTagDetailsFromMaps(maps, store.rawEntries as Map<string, any>);
  return cache;
}
