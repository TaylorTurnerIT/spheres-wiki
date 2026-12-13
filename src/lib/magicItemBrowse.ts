/**
 * Magic item browse manifest builder: the rows, filter options, and lazy
 * description text behind the `/magic-items/` catalog.
 */
import { SYSTEMS } from "@/config/site";
import {
  type BrowseOption,
  type BrowseRow,
  bodyToSearchText,
  sortOptionsByPriority,
} from "@/lib/browseRow";
import { classifyEntryProvenance } from "@/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/lib/editionCounterparts";
import { contentEntryKey } from "@/lib/entryIdentity";
import { getBonusPricingTooltip } from "@/lib/magicItemBonusPricing";
import {
  getCanonicalMagicItemCategory,
  getMagicItemCategoryLabel,
  getMagicItemCategoryPriority,
  getMagicItemUrl,
} from "@/lib/magicItemCategories";
import { systemCssKey } from "@/lib/systems";
import { buildOrderedTagIds } from "@/lib/tags";
import type { BookMeta, MagicItemEntry, TagEntry } from "@/lib/types";
import { url } from "@/lib/url";

export {
  browseSystemOptions as magicItemSystemOptions,
  browseTagOptions as magicItemTagOptions,
} from "@/lib/browseRow";

/** Maps this builder reads — a structural subset of `ResolvedMaps`. */
interface MagicItemBrowseMaps {
  magicItemMap: Map<string, MagicItemEntry>;
  tagMap: Map<string, TagEntry>;
  bookMetaMap: Map<string, BookMeta>;
}

/** Slot values that mean "no slot worth a badge". */
const NO_SLOT = new Set(["", "none", "—", "-"]);

function slotBadge(slot: string | undefined): string | undefined {
  const value = (slot ?? "").trim();
  const key = value.toLowerCase();
  if (NO_SLOT.has(key)) return undefined;
  if (key === "slotless") return "Slotless";
  return `Slot: ${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

function casterLevelText(casterLevel: string | undefined): string {
  const value = (casterLevel ?? "").trim();
  if (!value) return "";
  return value.toUpperCase().startsWith("CL") ? value : `CL ${value}`;
}

/** The "Price & CL" cell, e.g. "2,000 gp · CL 5th". */
export function formatPriceAndCl(
  item: Pick<MagicItemEntry, "price" | "casterLevel">,
): string {
  return [(item.price ?? "").trim(), casterLevelText(item.casterLevel)]
    .filter(Boolean)
    .join(" · ");
}

function browsableMagicItems(maps: MagicItemBrowseMaps): MagicItemEntry[] {
  return [...maps.magicItemMap.values()]
    .filter((item) => SYSTEMS[item.system])
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function metaBadgesFor(item: MagicItemEntry): string[] {
  const slot = slotBadge(item.slot);
  return slot ? [slot] : [];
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
  const href = url(getMagicItemUrl(item));
  const book = maps.bookMetaMap.get(item.sourceBook);
  const detailTooltip = getBonusPricingTooltip({
    category,
    price: item.price,
  });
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
    tags: buildOrderedTagIds(item, maps.bookMetaMap, maps.tagMap),
    metaBadges: metaBadgesFor(item),
    detail: formatPriceAndCl(item),
    ...(detailTooltip ? { detailTooltip } : {}),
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
  collEntriesMap: Map<string, { body?: string }>,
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
  const labels = new Map(rows.map((row) => [row.category, row.categoryLabel]));
  return sortOptionsByPriority(
    [...labels].map(([value, text]) => ({ value, text })),
    getMagicItemCategoryPriority,
  );
}
