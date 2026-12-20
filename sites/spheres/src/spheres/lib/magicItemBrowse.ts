/**
 * Magic item browse manifest builder: the rows, filter options, and lazy
 * description text behind the `/magic-items/` catalog.
 */

import { hasOwnKey } from "@spheres-wiki/core/lib/asyncState";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  bodyToSearchText,
  browseCategoryOptions,
} from "@spheres-wiki/core/lib/browseRow";
import { systemCssKey } from "@spheres-wiki/core/lib/systems";
import { url } from "@spheres-wiki/core/lib/url";
import { getBonusPricingTooltip } from "@spheres-wiki/pf1e/lib/magicItemBonusPricing";
import { SYSTEMS } from "@/config/site";
import { classifyEntryProvenance } from "@/spheres/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";
import { contentEntryKey } from "@/spheres/lib/entryIdentity";
import {
  getCanonicalMagicItemCategory,
  getMagicItemCategoryLabel,
  getMagicItemCategoryPriority,
  getMagicItemCategoryTagId,
  getMagicItemUrl,
} from "@/spheres/lib/magicItemCategories";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import type { BookMeta, MagicItemEntry, TagEntry } from "@/spheres/types";

export {
  browseSystemOptions as magicItemSystemOptions,
  browseTagOptions as magicItemTagOptions,
} from "@spheres-wiki/core/lib/browseRow";

export const MAGIC_ITEM_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Name",
    kind: "name",
    width: "18%",
    className: "browse-cell-name",
  },
  { key: "category", label: "Category", kind: "text", width: "13%" },
  {
    key: "tags",
    label: "Tags",
    kind: "tags",
    width: "15%",
    className: "browse-cell-tags",
  },
  { key: "slot", label: "Slot", kind: "text", width: "8%" },
  {
    key: "price",
    label: "Price",
    kind: "text",
    width: "11%",
    sortType: "price",
  },
  { key: "cl", label: "CL", kind: "text", width: "6%", sortType: "number" },
  {
    key: "summary",
    label: "Summary",
    kind: "summary",
    width: "29%",
    className: "browse-cell-summary",
  },
];

/** Maps this builder reads from `CoreEntryStore`. */
interface MagicItemBrowseMaps {
  magicItemMap: ReadonlyMap<string, MagicItemEntry>;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}

/** Slot values that mean "no slot". */
const NO_SLOT = new Set(["", "none", "—", "-"]);

function slotText(slot: string | undefined): string {
  const value = (slot ?? "").trim();
  const key = value.toLowerCase();
  if (NO_SLOT.has(key)) return "";
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

function clCellText(casterLevel: string | undefined): string {
  const value = (casterLevel ?? "").trim();
  return value ? value.replace(/^cl\s+/i, "") : "";
}

function casterLevelText(casterLevel: string | undefined): string {
  const value = (casterLevel ?? "").trim();
  if (!value) return "";
  return value.toUpperCase().startsWith("CL") ? value : `CL ${value}`;
}

/** The "Price & CL" summary string used by magic item article tables. */
export function formatPriceAndCl(
  item: Pick<MagicItemEntry, "price" | "casterLevel">,
): string {
  return [(item.price ?? "").trim(), casterLevelText(item.casterLevel)]
    .filter(Boolean)
    .join(" · ");
}

function browsableMagicItems(maps: MagicItemBrowseMaps): MagicItemEntry[] {
  return [...maps.magicItemMap.values()]
    .filter((item) => hasOwnKey(SYSTEMS, item.system))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function searchExtras(item: MagicItemEntry): string {
  return [
    item.slot,
    item.price,
    item.casterLevel,
    item.aura,
    item.weight,
    item.scaling,
  ]
    .filter(Boolean)
    .join(" ");
}

function toBrowseRow(
  item: MagicItemEntry,
  maps: MagicItemBrowseMaps,
  supersededByPolished: boolean,
): BrowseRow {
  const category = getCanonicalMagicItemCategory(item);
  const categoryTagId = getMagicItemCategoryTagId(category);
  const href = url(getMagicItemUrl(item));
  const book = maps.bookMetaMap.get(item.sourceBook);
  const price = (item.price ?? "").trim();
  const detailTooltip = getBonusPricingTooltip({
    category,
    price: item.price,
  });
  const tags = buildOrderedTagIds(item, maps.bookMetaMap, maps.tagMap);
  const displayTags = tags.filter((id) => id !== categoryTagId);
  return {
    key: href,
    id: item.id,
    name: item.name,
    system: item.system,
    cssKey: systemCssKey(item.system),
    category,
    categoryLabel: getMagicItemCategoryLabel(category, true),
    sourceBook: item.sourceBook,
    sourceBookTitle: book?.title ?? item.sourceBook,
    provenance: classifyEntryProvenance(book, item.edition, item.system, {
      supersededByPolished,
    }),
    tags,
    displayTags,
    cells: {
      category: getMagicItemCategoryLabel(category),
      slot: slotText(item.slot),
      price,
      cl: clCellText(item.casterLevel),
    },
    ...(detailTooltip ? { cellTooltips: { price: detailTooltip } } : {}),
    summary: item.summary ?? "",
    href,
    priceValue: item.priceValue,
    extraSearch: searchExtras(item),
  };
}

/** Build the deterministic, body-free browse manifest for every routed item. */
export function buildMagicItemBrowseRows(
  maps: MagicItemBrowseMaps,
): BrowseRow[] {
  const isSuperseded = supersededByPolishedChecker(
    maps.magicItemMap.values(),
    maps.bookMetaMap,
  );
  return browsableMagicItems(maps).map((item) =>
    toBrowseRow(item, maps, isSuperseded(item)),
  );
}

/** href → lowercase plain body, fetched only for description search. */
export function buildMagicItemSearchText(
  maps: MagicItemBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): Record<string, string> {
  return Object.fromEntries(
    browsableMagicItems(maps).map((item) => [
      url(getMagicItemUrl(item)),
      bodyToSearchText(
        collEntriesMap.get(contentEntryKey("magic-item", item.system, item.id))
          ?.body,
      ),
    ]),
  );
}

/** Distinct category options in registry order, unknown categories last. */
export function magicItemCategoryOptions(rows: BrowseRow[]): BrowseOption[] {
  return browseCategoryOptions(rows, getMagicItemCategoryPriority);
}
