// Core `/tags/[tag]/` detail page builder driven by `EntryKindDescriptor[]` + `EntryPolicy`.
import { wikiSiteConfig } from "virtual:wiki-config/site";
import type { CoreBookMeta, CoreTagEntry } from "@/core/contracts/entryPlugin";
import type { EntryPolicy } from "@/core/contracts/entryPolicy";
import type { EntryKindDescriptor } from "@/core/contracts/searchRegistry";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  browseCategoryOptions,
} from "@/core/lib/browseRow";
import { contentEntryKey } from "@/core/lib/entryKey";
import {
  buildSystemIdIndex,
  systemCssKey,
  systemIdKey,
} from "@/core/lib/systems";
import { url } from "@/core/lib/url";

export { browseSystemOptions as tagDetailSystemOptions } from "@/core/lib/browseRow";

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

export interface TagSphereLink {
  name: string;
  href: string;
}

export interface CoreTagDetail<TTag extends CoreTagEntry = CoreTagEntry> {
  tag: TTag;
  rows: BrowseRow[];
  collEntry: any;
  bookTitle: string;
  sphereLink?: TagSphereLink;
}

interface PreparedTagTarget {
  baseRow: Omit<BrowseRow, "tags">;
  allBadges: string[];
  excludedCategoryTagId: string | undefined;
}

interface CoreTagDetailBuildInput<
  TStore,
  TBook extends CoreBookMeta,
  TTag extends CoreTagEntry,
> {
  readonly store: TStore;
  readonly tagMap: ReadonlyMap<string, TTag>;
  readonly bookMetaMap: ReadonlyMap<string, TBook>;
  readonly groupEntries?: Iterable<{
    id: string;
    system: string;
    name: string;
    sourceBook: string;
  }>;
  readonly allCollEntries: ReadonlyMap<string, any>;
  readonly kinds: readonly EntryKindDescriptor<any, TStore>[];
  readonly entryPolicy: EntryPolicy;
  readonly getEntryTags: (entry: any) => string[];
  readonly buildSuperseded?: <TEntry>(
    entries: Iterable<TEntry>,
    bookMetaMap: ReadonlyMap<string, TBook>,
    scopeOf?: (entry: TEntry) => string | undefined,
    cascadeIds?: ReadonlySet<string>,
  ) => (entry: TEntry) => boolean;
}

function resolveGroupLabel(
  entry: any,
  kind: EntryKindDescriptor<any, any>,
  groupIndex: Map<string, any>,
  groupById: Map<string, any>,
): { sphereId: string | undefined; sphereName: string } {
  const sphereId = kind.getSphereId?.(entry) || undefined;
  if (!sphereId) return { sphereId: undefined, sphereName: "" };
  const group =
    groupIndex.get(systemIdKey(entry.system, sphereId)) ??
    groupById.get(sphereId);
  return { sphereId, sphereName: group?.name || sphereId };
}

function resolveDisplayBookTitle(
  sourceBook: string,
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
): string {
  if (!sourceBook || sourceBook.startsWith("__")) return "";
  return bookMetaMap.get(sourceBook)?.title ?? sourceBook;
}

function prepareTarget<
  TStore,
  TBook extends CoreBookMeta,
  TTag extends CoreTagEntry,
>(
  entry: any,
  kind: EntryKindDescriptor<any, TStore>,
  input: CoreTagDetailBuildInput<TStore, TBook, TTag>,
  groupIndex: Map<string, any>,
  groupById: Map<string, any>,
  isSuperseded: (entry: any) => boolean,
): PreparedTagTarget {
  const { bookMetaMap, entryPolicy } = input;
  const { sphereId, sphereName } = resolveGroupLabel(
    entry,
    kind,
    groupIndex,
    groupById,
  );
  const itemCategory = kind.getItemCategory?.(entry);
  const bookTitle = resolveDisplayBookTitle(entry.sourceBook, bookMetaMap);
  const typeLabel = kind.label;
  const href = url(kind.getHref(entry, input.store));
  const allBadges = input.getEntryTags(entry);

  return {
    allBadges,
    excludedCategoryTagId: itemCategory?.tagId,
    baseRow: {
      key: href,
      id: entry.id,
      name: entry.name,
      system: entry.system,
      cssKey: systemCssKey(entry.system),
      category: kind.id,
      categoryLabel: typeLabel,
      sphere: sphereId,
      sphereLabel: sphereName || undefined,
      sourceBook: entry.sourceBook,
      sourceBookTitle: bookTitle,
      provenance: entryPolicy.classifyProvenance({
        sourceBook: bookMetaMap.get(entry.sourceBook),
        entryEdition: entry.edition,
        system: entry.system,
        superseded: isSuperseded(entry),
      }),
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

function buildGroupLookups(
  groupEntries: Iterable<{
    id: string;
    system: string;
    name: string;
    sourceBook: string;
  }>,
) {
  const entries = Array.from(groupEntries);
  const groupIndex = buildSystemIdIndex(entries);
  const groupById = new Map<string, (typeof entries)[number]>();
  for (const item of entries) {
    if (!groupById.has(item.id)) groupById.set(item.id, item);
  }
  return { groupIndex, groupById };
}

function resolveTagGroupLink(
  tag: CoreTagEntry,
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
  groupIndex: Map<string, any>,
  groupById: Map<string, any>,
): TagSphereLink | undefined {
  if (!tag.sphere) return undefined;
  const sp =
    (tag.system
      ? groupIndex.get(systemIdKey(tag.system, tag.sphere))
      : undefined) ?? groupById.get(tag.sphere);
  if (
    !sp ||
    !wikiSiteConfig.systems[sp.system] ||
    bookMetaMap.get(sp.sourceBook)?.staged
  ) {
    return undefined;
  }
  return { name: sp.name, href: url(`/${sp.system}/${sp.id}/`) };
}

function rowsForTag(tagId: string, targets: PreparedTagTarget[]): BrowseRow[] {
  return targets
    .map((target) => ({
      ...target.baseRow,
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

/** Pure core builder for `/tags/[tag]/` detail pages and tests. */
export function buildCoreTagDetails<
  TStore,
  TBook extends CoreBookMeta,
  TTag extends CoreTagEntry,
>(
  input: CoreTagDetailBuildInput<TStore, TBook, TTag>,
): Map<string, CoreTagDetail<TTag>> {
  const { groupIndex, groupById } = buildGroupLookups(input.groupEntries ?? []);
  const byTag = new Map<string, PreparedTagTarget[]>();
  for (const [id] of input.tagMap) {
    byTag.set(id, []);
  }

  for (const kind of input.kinds) {
    if (!kind.includeInTagDetail) continue;
    const entries = Array.from(kind.getEntries(input.store));
    const cascadeIds = kind.getCascadeIds?.(input.store);
    const isSuperseded =
      input.buildSuperseded?.(
        entries,
        input.bookMetaMap,
        kind.getScopeKey,
        cascadeIds,
      ) ??
      input.entryPolicy.buildSupersededChecker?.(
        entries,
        input.bookMetaMap,
        kind.getScopeKey,
      ) ??
      (() => false);

    for (const entry of entries) {
      if (!wikiSiteConfig.systems[entry.system]) continue;
      const target = prepareTarget(
        entry,
        kind,
        input,
        groupIndex,
        groupById,
        isSuperseded,
      );
      for (const tagId of new Set(target.allBadges)) {
        byTag.get(tagId)?.push(target);
      }
    }
  }

  const details = new Map<string, CoreTagDetail<TTag>>();
  for (const [, tag] of input.tagMap) {
    const targets = byTag.get(tag.id) ?? [];
    details.set(tag.id, {
      tag,
      rows: rowsForTag(tag.id, targets),
      collEntry: input.allCollEntries.get(
        contentEntryKey("tag", undefined, tag.id),
      ),
      bookTitle: resolveDisplayBookTitle(tag.sourceBook, input.bookMetaMap),
      sphereLink: resolveTagGroupLink(
        tag,
        input.bookMetaMap,
        groupIndex,
        groupById,
      ),
    });
  }
  return details;
}

/** Distinct entry-type options for a tag detail catalog, ordered by `kinds`. */
export function buildTagDetailTypeOptions(
  rows: ReadonlyArray<Pick<BrowseRow, "category" | "categoryLabel">>,
  priorityByType: Readonly<Record<string, number>>,
): BrowseOption[] {
  return browseCategoryOptions(rows, (type) => priorityByType[type] ?? 99);
}
