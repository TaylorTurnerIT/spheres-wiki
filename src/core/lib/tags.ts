// Core generic tag ordering & filtering for @spheres-wiki/core.
import type { CoreBaseEntry, CoreTagEntry } from "@/core/contracts/entryPlugin";

interface CoreTagVisibilityOptions {
  /** Show hidden/identity tags (e.g. "alteration-sphere"). */
  showHidden?: boolean;
  /** Alias for showHidden. */
  includeSphere?: boolean;
}

export function lowerEntryTags(entry: Pick<CoreBaseEntry, "tags">): string[] {
  return Array.isArray(entry.tags)
    ? entry.tags.map((t) => t.toLowerCase())
    : [];
}

/**
 * Filters tags for visibility (hidden defs, `-sphere` identity convention,
 * user-tag overrides) and sorts the remainder by `tagMap` priority, then
 * alphabetically.
 */
export function sortTagsByPriority(
  tagIds: string[],
  tagMap: ReadonlyMap<string, CoreTagEntry>,
  userTags: readonly string[],
  options?: CoreTagVisibilityOptions,
): string[] {
  return tagIds
    .filter((id) => {
      if (options?.showHidden || options?.includeSphere) return true;
      if (userTags.includes(id)) return true;
      const tagDef = tagMap.get(id);
      if (tagDef) return tagDef.hidden !== true;
      return !id.endsWith("-sphere");
    })
    .sort((a, b) => {
      const pA = tagMap.get(a)?.priority ?? 999;
      const pB = tagMap.get(b)?.priority ?? 999;
      return pA - pB || a.localeCompare(b);
    });
}

/**
 * Core ordered tag id builder accepting pre-computed auto-tags (e.g. from a
 * plugin's `autoTags` hook or PF1e/Spheres tag policy).
 */
export function buildCoreOrderedTagIds(
  entry: Pick<CoreBaseEntry, "tags">,
  autoTags: Iterable<string>,
  tagMap: ReadonlyMap<string, CoreTagEntry>,
  options?: CoreTagVisibilityOptions,
): string[] {
  const userTags = lowerEntryTags(entry);
  const allTags = new Set<string>([...autoTags, ...userTags]);
  return sortTagsByPriority(Array.from(allTags), tagMap, userTags, options);
}
