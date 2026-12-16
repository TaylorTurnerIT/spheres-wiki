/**
 * Prestige class browse manifest builder for `/prestige-classes/`.
 */
import { SYSTEMS } from "@/config/site";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  browseCategoryOptions,
} from "@/core/lib/browseRow";
import { extractEntrySummary } from "@/core/lib/entrySummary";
import { url } from "@/core/lib/url";
import { classifyEntryProvenance } from "@/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/lib/editionCounterparts";
import { contentEntryKey } from "@/lib/entryIdentity";
import { systemCssKey } from "@/lib/systems";
import type { BookMeta, ClassEntry } from "@/lib/types";
import { isPrestigeClass } from "@/pf1e/lib/classProgression";

export { browseSystemOptions as prestigeSystemOptions } from "@/core/lib/browseRow";

export const PRESTIGE_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Name",
    kind: "name",
    width: "16%",
    className: "browse-cell-name",
  },
  { key: "system", label: "System", kind: "system", width: "10%" },
  { key: "hitDie", label: "Hit Die", kind: "text", width: "7%" },
  { key: "bab", label: "BAB", kind: "text", width: "9%" },
  { key: "caster", label: "Caster", kind: "text", width: "10%" },
  { key: "sourceBook", label: "Source Book", kind: "text", width: "16%" },
  {
    key: "summary",
    label: "Summary",
    kind: "summary",
    width: "32%",
    className: "browse-cell-summary",
  },
];

interface PrestigeBrowseMaps {
  classMap: ReadonlyMap<string, ClassEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}

const BAB_LABELS: Record<NonNullable<ClassEntry["babProgression"]>, string> = {
  full: "Full BAB",
  "3/4": "3/4 BAB",
  half: "1/2 BAB",
};

const BAB_PRIORITY: Record<string, number> = {
  full: 0,
  "3/4": 1,
  half: 2,
};

const EXPLICIT_CASTER_TIER_LABELS: Partial<
  Record<NonNullable<ClassEntry["casterTier"]>, string>
> = {
  high: "High Caster",
  mid: "Mid Caster",
  low: "Low Caster",
};

function babLabel(bab: ClassEntry["babProgression"]): string {
  return bab ? BAB_LABELS[bab] : "Varies";
}

function profileCells(
  cls: ClassEntry,
  sourceBookTitle: string,
): Record<string, string> {
  const casterLabel = cls.casterTier
    ? (EXPLICIT_CASTER_TIER_LABELS[cls.casterTier] ?? "")
    : "";
  return {
    hitDie: cls.hitDie ? `d${cls.hitDie}` : "",
    bab: cls.babProgression ? BAB_LABELS[cls.babProgression] : "",
    caster: casterLabel,
    sourceBook: sourceBookTitle,
  };
}

/** Build deterministic `BrowseRow[]` for every live prestige class. */
export function buildPrestigeBrowseRows(
  maps: PrestigeBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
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
      const babKey = cls.babProgression ?? "varies";

      return {
        key: href,
        id: cls.id,
        name: cls.name,
        system: cls.system,
        cssKey: systemCssKey(cls.system),
        category: babKey,
        categoryLabel: babLabel(cls.babProgression),
        sourceBook: cls.sourceBook,
        sourceBookTitle,
        provenance: classifyEntryProvenance(book, cls.edition, cls.system, {
          supersededByPolished: isSuperseded(cls),
        }),
        tags: [],
        cells: profileCells(cls, sourceBookTitle),
        summary:
          cls.description ||
          cls.subtitle ||
          extractEntrySummary(collEntry?.body) ||
          "",
        href,
      };
    });
}

/** Distinct BAB progression options in Full → 3/4 → 1/2 order. */
export function prestigeBabOptions(
  rows: ReadonlyArray<BrowseRow>,
): BrowseOption[] {
  return browseCategoryOptions(rows, (value) => BAB_PRIORITY[value] ?? 999);
}
