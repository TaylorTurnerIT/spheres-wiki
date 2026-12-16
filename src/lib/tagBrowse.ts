/**
 * Tag browse manifest builder for `/tags/`.
 */
import { SYSTEMS } from "@/config/site";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  stripMarkdownInline,
} from "@/core/lib/browseRow";
import { mdLinksToHtml } from "@/core/lib/mdLinks";
import { url } from "@/core/lib/url";
import { buildSystemIdIndex, systemCssKey, systemIdKey } from "@/lib/systems";
import { buildOrderedTagIds } from "@/lib/tags";
import type {
  BookMeta,
  ClassEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "@/lib/types";

export { browseSystemOptions as tagSystemOptions } from "@/core/lib/browseRow";

export const TAG_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Tag",
    kind: "name",
    width: "16%",
    className: "browse-cell-name",
  },
  { key: "system", label: "Systems", kind: "system", width: "14%" },
  { key: "group", label: "Group", kind: "text", width: "13%" },
  { key: "sourceBook", label: "Source Book", kind: "text", width: "17%" },
  {
    key: "summary",
    label: "Description",
    kind: "summary",
    width: "40%",
    className: "browse-cell-summary",
  },
];

interface TagBrowseMaps {
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  talentMap: ReadonlyMap<string, TalentEntry>;
  featMap: ReadonlyMap<string, FeatEntry>;
  magicItemMap: ReadonlyMap<string, MagicItemEntry>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
}

function collectSystemsByTag(maps: TagBrowseMaps): Map<string, Set<string>> {
  const systemsByTag = new Map<string, Set<string>>();
  for (const [id] of maps.tagMap) {
    systemsByTag.set(id, new Set());
  }

  function recordTagSystems(tags: string[], system: string) {
    for (const t of tags) {
      systemsByTag.get(t)?.add(system);
    }
  }

  for (const t of maps.talentMap.values()) {
    recordTagSystems(
      buildOrderedTagIds(t, maps.bookMetaMap, maps.tagMap),
      t.system,
    );
  }
  for (const f of maps.featMap.values()) {
    recordTagSystems(
      buildOrderedTagIds(f, maps.bookMetaMap, maps.tagMap),
      f.system,
    );
  }
  for (const m of maps.magicItemMap.values()) {
    recordTagSystems(
      buildOrderedTagIds(m, maps.bookMetaMap, maps.tagMap),
      m.system,
    );
  }
  for (const s of maps.sphereMap.values()) {
    recordTagSystems(
      buildOrderedTagIds(s, maps.bookMetaMap, maps.tagMap),
      s.system,
    );
  }
  for (const c of maps.classMap.values()) {
    recordTagSystems(
      buildOrderedTagIds(c, maps.bookMetaMap, maps.tagMap),
      c.system,
    );
  }

  return systemsByTag;
}

function resolveTagGroup(
  tag: TagEntry,
  sphereIndex: ReturnType<typeof buildSystemIdIndex<SphereEntry>>,
): { category: string; categoryLabel: string; groupBadge: string } {
  if (tag.sourceBook === "__built-in__") {
    return {
      category: "system-tags",
      categoryLabel: "System Tags",
      groupBadge: "System Tag",
    };
  }
  if (tag.sphere) {
    const sphereEntry = sphereIndex.get(
      systemIdKey(tag.system ?? "power", tag.sphere),
    );
    const sphereSystem = sphereEntry?.system ?? tag.system ?? "power";
    const sphereName = sphereEntry?.name ?? tag.sphere;
    return {
      category: `${sphereSystem}:${tag.sphere}`,
      categoryLabel: sphereName,
      groupBadge: sphereName,
    };
  }
  return {
    category: "general",
    categoryLabel: "General",
    groupBadge: "General",
  };
}

/** Build deterministic `BrowseRow[]` for every tag sorted alphabetically by label. */
export function buildTagBrowseRows(maps: TagBrowseMaps): BrowseRow[] {
  const systemsByTag = collectSystemsByTag(maps);
  const sphereIndex = buildSystemIdIndex(maps.sphereMap.values());
  const systemOrder = Object.keys(SYSTEMS);

  return [...maps.tagMap.values()]
    .sort(
      (a, b) =>
        (a.label || a.id).localeCompare(b.label || b.id) ||
        a.id.localeCompare(b.id),
    )
    .map((tag) => {
      const href = url(`/tags/${tag.id}/`);
      const activeSystems = systemOrder.filter((sys) =>
        systemsByTag.get(tag.id)?.has(sys),
      );
      const { category, categoryLabel, groupBadge } = resolveTagGroup(
        tag,
        sphereIndex,
      );
      const bookTitle =
        !tag.sourceBook || tag.sourceBook.startsWith("__")
          ? ""
          : (maps.bookMetaMap.get(tag.sourceBook)?.title ?? tag.sourceBook);

      return {
        key: href,
        id: tag.id,
        name: tag.label || tag.id,
        nameTagId: tag.id,
        system: activeSystems[0] ?? "",
        systems: activeSystems,
        cssKey:
          activeSystems.length === 1 ? systemCssKey(activeSystems[0]) : "",
        category,
        categoryLabel,
        sourceBook: tag.sourceBook,
        sourceBookTitle: bookTitle,
        provenance: "",
        tags: [],
        cells: {
          group: groupBadge,
          sourceBook: bookTitle,
        },
        summary: stripMarkdownInline(tag.description),
        summaryHtml: mdLinksToHtml(tag.description),
        href,
      };
    });
}

/** Group options: System Tags first, General second, then Spheres alphabetically. */
export function tagCategoryOptions(
  rows: ReadonlyArray<BrowseRow>,
): BrowseOption[] {
  const labels = new Map(rows.map((row) => [row.category, row.categoryLabel]));
  const rank = (value: string) =>
    value === "system-tags" ? 0 : value === "general" ? 1 : 2;
  return [...labels]
    .map(([value, text]) => ({ value, text }))
    .sort(
      (a, b) => rank(a.value) - rank(b.value) || a.text.localeCompare(b.text),
    );
}
