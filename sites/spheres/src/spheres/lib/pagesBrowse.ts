/**
 * Browse manifest builder for the `/pages/` index of live rules articles and
 * prestige classes, built on top of `buildPagesIndex()`.
 */

import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  browseCategoryOptions,
} from "@spheres-wiki/core/lib/browseRow";
import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import { systemIdKey } from "@spheres-wiki/core/lib/systems";
import { url } from "@spheres-wiki/core/lib/url";
import { contentEntryKey } from "@/spheres/lib/entryIdentity";
import { buildPagesIndex, TOPIC_META } from "@/spheres/lib/pagesIndex";
import type { ArticleEntry, BookMeta, ClassEntry } from "@/spheres/types";

export { browseSystemOptions as pagesSystemOptions } from "@spheres-wiki/core/lib/browseRow";

export const PAGES_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Name",
    kind: "name",
    width: "22%",
    className: "browse-cell-name",
  },
  { key: "system", label: "System", kind: "system", width: "11%" },
  { key: "topic", label: "Topic", kind: "text", width: "14%" },
  { key: "sourceBook", label: "Source Book", kind: "text", width: "17%" },
  {
    key: "summary",
    label: "Summary",
    kind: "summary",
    width: "36%",
    className: "browse-cell-summary",
  },
];

interface PagesBrowseMaps {
  articleMap: ReadonlyMap<string, ArticleEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}

const TOPIC_PRIORITY = new Map<string, number>(
  TOPIC_META.map((topic, index) => [topic.id, index]),
);

function resolvePrestigeSummary(
  entry: ReturnType<typeof buildPagesIndex>["entries"][number],
  maps: PagesBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): string {
  const cls = maps.classMap.get(systemIdKey(entry.system, entry.id));
  if (cls?.summary?.trim()) return cls.summary.trim();
  if (cls?.description) return cls.description;
  if (cls?.subtitle) return cls.subtitle;
  const coll = collEntriesMap.get(
    contentEntryKey("class", entry.system, entry.id),
  );
  return resolveEntrySummary(undefined, coll?.body) ?? "";
}

function resolvePageSummary(
  entry: ReturnType<typeof buildPagesIndex>["entries"][number],
  maps: PagesBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): string {
  if (entry.kind === "prestige-class") {
    return resolvePrestigeSummary(entry, maps, collEntriesMap);
  }
  const article = maps.articleMap.get(systemIdKey(entry.system, entry.id));
  const coll = collEntriesMap.get(
    contentEntryKey("article", entry.system, entry.id),
  );
  return resolveEntrySummary(article?.summary, coll?.body) ?? "";
}

/** Build deterministic `BrowseRow[]` for every live article and prestige class. */
export function buildPagesBrowseRows(
  maps: PagesBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): BrowseRow[] {
  const { entries } = buildPagesIndex(maps);
  return entries.map((entry) => {
    const href = url(entry.href);
    const topic =
      entry.kind === "prestige-class" ? "Prestige Class" : entry.topicLabel;
    return {
      key: href,
      id: entry.id,
      name: entry.name,
      system: entry.system,
      cssKey: entry.cssKey,
      category: entry.topicId,
      categoryLabel: entry.topicLabel,
      sourceBook: entry.sourceBook,
      sourceBookTitle: entry.bookTitle,
      provenance: entry.provenance ?? "core",
      tags: [],
      cells: {
        topic,
        sourceBook: entry.bookTitle,
      },
      summary: resolvePageSummary(entry, maps, collEntriesMap),
      href,
      extraSearch:
        entry.kind === "prestige-class" ? "prestige class" : "article",
    };
  });
}

/** Distinct topic options in `TOPIC_META` order. */
export function pagesTopicOptions(
  rows: ReadonlyArray<BrowseRow>,
): BrowseOption[] {
  return browseCategoryOptions(
    rows,
    (value) => TOPIC_PRIORITY.get(value) ?? 999,
  );
}
