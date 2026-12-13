/**
 * Prestige class browse manifest builder for `/prestige-classes/`.
 */
import { SYSTEMS } from "@/config/site";
import {
  type BrowseOption,
  type BrowseRow,
  browseCategoryOptions,
} from "@/lib/browseRow";
import { isPrestigeClass } from "@/lib/classProgression";
import { classifyEntryProvenance } from "@/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/lib/editionCounterparts";
import { contentEntryKey } from "@/lib/entryIdentity";
import { extractEntrySummary } from "@/lib/entrySummary";
import { systemCssKey } from "@/lib/systems";
import type { BookMeta, ClassEntry } from "@/lib/types";
import { url } from "@/lib/url";

export { browseSystemOptions as prestigeSystemOptions } from "@/lib/browseRow";

interface PrestigeBrowseMaps {
  classMap: Map<string, ClassEntry>;
  bookMetaMap: Map<string, BookMeta>;
}

const BAB_LABELS: Record<NonNullable<ClassEntry["babProgression"]>, string> = {
  full: "Full BAB",
  "3/4": "3/4 BAB",
  half: "1/2 BAB",
};

const CASTER_TIER_LABELS: Record<
  NonNullable<ClassEntry["casterTier"]>,
  string
> = {
  high: "High Caster",
  mid: "Mid Caster",
  low: "Low Caster",
  none: "Non-Caster",
};

const CASTER_TIER_PRIORITY: Record<string, number> = {
  high: 0,
  mid: 1,
  low: 2,
  none: 3,
};

function casterTierLabel(tier: ClassEntry["casterTier"]): string {
  return CASTER_TIER_LABELS[tier ?? "none"] ?? "Non-Caster";
}

function profileBadges(cls: ClassEntry): string[] {
  const badges: string[] = [];
  if (cls.hitDie) badges.push(`d${cls.hitDie}`);
  if (cls.babProgression) badges.push(BAB_LABELS[cls.babProgression]);
  badges.push(casterTierLabel(cls.casterTier));
  return badges;
}

/** Build deterministic `BrowseRow[]` for every live prestige class. */
export function buildPrestigeBrowseRows(
  maps: PrestigeBrowseMaps,
  collEntriesMap: Map<string, { body?: string }>,
): BrowseRow[] {
  const isSuperseded = supersededByPolishedChecker(
    maps.classMap.values(),
    maps.bookMetaMap,
  );

  return [...maps.classMap.values()]
    .filter((cls) => Boolean(SYSTEMS[cls.system]) && isPrestigeClass(cls))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((cls) => {
      const href = url(`/${cls.system}/classes/${cls.id}/`);
      const book = maps.bookMetaMap.get(cls.sourceBook);
      const sourceBookTitle = book?.title ?? cls.sourceBook;
      const collEntry = collEntriesMap.get(
        contentEntryKey("class", cls.system, cls.id),
      );
      const tierKey = cls.casterTier ?? "none";
      const tierLabel = casterTierLabel(cls.casterTier);

      return {
        key: href,
        id: cls.id,
        name: cls.name,
        system: cls.system,
        cssKey: systemCssKey(cls.system),
        category: tierKey,
        categoryLabel: tierLabel,
        sourceBook: cls.sourceBook,
        sourceBookTitle,
        provenance: classifyEntryProvenance(book, cls.edition, cls.system, {
          supersededByPolished: isSuperseded(cls),
        }),
        tags: [],
        metaBadges: profileBadges(cls),
        detail: sourceBookTitle,
        summary:
          cls.description ||
          cls.subtitle ||
          extractEntrySummary(collEntry?.body) ||
          "",
        href,
      };
    });
}

/** Distinct caster tier options in High → Mid → Low → Non-Caster order. */
export function prestigeCasterTierOptions(
  rows: ReadonlyArray<BrowseRow>,
): BrowseOption[] {
  return browseCategoryOptions(
    rows,
    (value) => CASTER_TIER_PRIORITY[value] ?? 999,
  );
}
