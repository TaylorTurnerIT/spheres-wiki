/**
 * Prestige class browse manifest builder for `/prestige-classes/`.
 */
import { wikiSiteConfig } from "virtual:wiki-config/site";
import type { CoreBookMeta as BookMeta } from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  browseCategoryOptions,
} from "@spheres-wiki/core/lib/browseRow";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import { systemCssKey } from "@spheres-wiki/core/lib/systems";
import { url } from "@spheres-wiki/core/lib/url";
import { isPrestigeClass } from "@/pf1e/lib/classProgression";
import type { Pf1eClassEntry as ClassEntry } from "@/pf1e/types";

export { browseSystemOptions as prestigeSystemOptions } from "@spheres-wiki/core/lib/browseRow";

export const PRESTIGE_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Name",
    kind: "name",
    width: "16%",
    className: "browse-cell-name",
  },
  { key: "system", label: "System", kind: "system", width: "10%" },
  {
    key: "hitDie",
    label: "Hit Die",
    kind: "text",
    width: "9%",
    sortType: "number",
  },
  { key: "bab", label: "BAB", kind: "text", width: "9%" },
  { key: "caster", label: "Caster", kind: "text", width: "10%" },
  { key: "sourceBook", label: "Source Book", kind: "text", width: "16%" },
  {
    key: "summary",
    label: "Summary",
    kind: "summary",
    width: "30%",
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
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): BrowseRow[] {
  const isSuperseded =
    entryPolicy.buildSupersededChecker?.(
      maps.classMap.values(),
      maps.bookMetaMap,
    ) ?? (() => false);

  return [...maps.classMap.values()]
    .filter(
      (cls) =>
        Boolean(wikiSiteConfig.systems[cls.system]) && isPrestigeClass(cls),
    )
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
        provenance: entryPolicy.classifyProvenance({
          sourceBook: book,
          entryEdition: cls.edition,
          system: cls.system,
          superseded: isSuperseded(cls),
        }),
        tags: [],
        cells: profileCells(cls, sourceBookTitle),
        summary:
          cls.summary?.trim() ||
          cls.description ||
          cls.subtitle ||
          resolveEntrySummary(undefined, collEntry?.body) ||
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
