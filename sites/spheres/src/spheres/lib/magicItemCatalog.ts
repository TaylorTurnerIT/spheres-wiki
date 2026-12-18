/**
 * The compact item list that a magic item rules article appends below its
 * text: grouping, row text, and the row anchors.
 */
import type { RenderedHeading } from "@spheres-wiki/core/lib/articleToc";
import { truncateAtWordBoundary } from "@spheres-wiki/core/lib/entrySummary";
import { formatPriceAndCl } from "@/spheres/lib/magicItemBrowse";
import {
  getCanonicalMagicItemCategory,
  getMagicItemCategoryBrowseUrl,
  getMagicItemCategoryLabel,
  getMagicItemUrl,
} from "@/spheres/lib/magicItemCategories";
import type { MagicItemEntry } from "@/spheres/types";

/** Short enough that the largest articles stay within their HTML budget. */
const SUMMARY_LENGTH = 110;

export const MAGIC_ITEM_CATALOG_HEADING: RenderedHeading = {
  depth: 2,
  slug: "magic-item-catalog",
  text: "Magic Item Catalog",
};

type MagicItemCatalogRow = {
  item: MagicItemEntry;
  /** Absent when a heading of the article already owns the anchor. */
  anchor?: string;
  /** Root-relative; pass through `url()`. */
  href: string;
  meta: string;
  summary: string;
};

type MagicItemCatalogGroup = {
  label: string;
  /** Root-relative; pass through `url()`. */
  browseHref: string;
  rows: MagicItemCatalogRow[];
};

/**
 * One anchor per item id: the canonical id, so a `#anchor` link written for
 * the rules text still resolves. An unsuffixed item claims its id before a
 * suffixed twin, which then falls back to its own id.
 */
function assignAnchors(
  items: MagicItemEntry[],
  takenIds: Iterable<string>,
): Map<string, string> {
  const taken = new Set(takenIds);
  const anchors = new Map<string, string>();
  const unsuffixedFirst = [...items].sort(
    (a, b) => Number(Boolean(a.canonicalId)) - Number(Boolean(b.canonicalId)),
  );
  for (const item of unsuffixedFirst) {
    const anchor = [item.canonicalId ?? item.id, item.id].find(
      (id) => !taken.has(id),
    );
    if (!anchor) continue;
    taken.add(anchor);
    anchors.set(item.id, anchor);
  }
  return anchors;
}

/** Group items by category, keeping the order they arrive in. */
export function groupMagicItemsForCatalog(
  items: MagicItemEntry[],
  takenIds: Iterable<string> = [],
): MagicItemCatalogGroup[] {
  const anchors = assignAnchors(items, takenIds);
  const groups = new Map<string, MagicItemCatalogGroup>();
  for (const item of items) {
    const category = getCanonicalMagicItemCategory(item);
    const group = groups.get(category) ?? {
      label: getMagicItemCategoryLabel(category, true),
      browseHref: getMagicItemCategoryBrowseUrl(category),
      rows: [],
    };
    groups.set(category, group);
    group.rows.push({
      item,
      anchor: anchors.get(item.id),
      href: getMagicItemUrl(item),
      meta: formatPriceAndCl(item),
      summary: truncateAtWordBoundary(item.summary ?? "", SUMMARY_LENGTH),
    });
  }
  return [...groups.values()];
}
