// Core tag browse manifest builder for `/tags/`, driven by `EntryKindDescriptor[]` + `WikiSiteConfig`.
import { wikiSiteConfig } from "virtual:wiki-config/site";
import type { CoreBookMeta, CoreTagEntry } from "@/core/contracts/entryPlugin";
import type { EntryKindDescriptor } from "@/core/contracts/searchRegistry";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  stripMarkdownInline,
} from "@/core/lib/browseRow";
import { mdLinksToHtml } from "@/core/lib/mdLinks";
import {
  buildSystemIdIndex,
  systemCssKey,
  systemIdKey,
} from "@/core/lib/systems";
import { url } from "@/core/lib/url";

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

interface CoreTagBrowseInput<TStore> {
  readonly store: TStore;
  readonly tagMap: ReadonlyMap<string, CoreTagEntry>;
  readonly bookMetaMap: ReadonlyMap<string, CoreBookMeta>;
  readonly groupEntries?: Iterable<{
    id: string;
    system: string;
    name: string;
  }>;
  readonly kinds: readonly EntryKindDescriptor<any, TStore>[];
  readonly getEntryTags: (entry: any) => string[];
}

function collectSystemsByTag<TStore>(
  input: CoreTagBrowseInput<TStore>,
): Map<string, Set<string>> {
  const systemsByTag = new Map<string, Set<string>>();
  for (const [id] of input.tagMap) {
    systemsByTag.set(id, new Set());
  }

  for (const kind of input.kinds) {
    if (!kind.includeInTagBrowse) continue;
    for (const entry of kind.getEntries(input.store)) {
      const system = kind.getSystem ? kind.getSystem(entry) : entry?.system;
      if (!system) continue;
      for (const t of input.getEntryTags(entry)) {
        systemsByTag.get(t)?.add(system);
      }
    }
  }

  return systemsByTag;
}

function resolveTagGroup(
  tag: CoreTagEntry,
  groupIndex: Map<string, { id: string; system: string; name: string }>,
  defaultSystemId: string,
): { category: string; categoryLabel: string; groupBadge: string } {
  if (tag.sourceBook === "__built-in__") {
    return {
      category: "system-tags",
      categoryLabel: "System Tags",
      groupBadge: "System Tag",
    };
  }
  if (tag.sphere) {
    const fallbackSystem = tag.system ?? defaultSystemId;
    const groupEntry = groupIndex.get(systemIdKey(fallbackSystem, tag.sphere));
    const groupSystem = groupEntry?.system ?? fallbackSystem;
    const groupName = groupEntry?.name ?? tag.sphere;
    return {
      category: `${groupSystem}:${tag.sphere}`,
      categoryLabel: groupName,
      groupBadge: groupName,
    };
  }
  return {
    category: "general",
    categoryLabel: "General",
    groupBadge: "General",
  };
}

/** Build deterministic `BrowseRow[]` for every tag sorted alphabetically by label. */
export function buildCoreTagBrowseRows<TStore>(
  input: CoreTagBrowseInput<TStore>,
): BrowseRow[] {
  const systemsByTag = collectSystemsByTag(input);
  const groupIndex = buildSystemIdIndex(input.groupEntries ?? []);
  const systemOrder = Object.keys(wikiSiteConfig.systems);

  return [...input.tagMap.values()]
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
        groupIndex,
        systemOrder[0] ?? "general",
      );
      const bookTitle =
        !tag.sourceBook || tag.sourceBook.startsWith("__")
          ? ""
          : (input.bookMetaMap.get(tag.sourceBook)?.title ?? tag.sourceBook);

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

/** Group options: System Tags first, General second, then groups alphabetically. */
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
