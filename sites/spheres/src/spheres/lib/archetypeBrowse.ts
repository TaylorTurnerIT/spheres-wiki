/**
 * Archetype browse manifest builder: the rows, filter options, and lazy
 * description text behind `/archetypes/`.
 */

import { hasOwnKey } from "@spheres-wiki/core/lib/asyncState";
import {
  type BrowseColumn,
  type BrowseOption,
  type BrowseRow,
  bodyToSearchText,
} from "@spheres-wiki/core/lib/browseRow";
import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import {
  buildSystemIdIndex,
  systemCssKey,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import { url } from "@spheres-wiki/core/lib/url";
import { archetypeDetailPath } from "@spheres-wiki/pf1e/lib/classAttachments";
import { SYSTEMS } from "@/config/site";
import { classifyEntryProvenance } from "@/spheres/lib/contentPreferences";
import {
  ARCHETYPE_PAIRING,
  supersededByPolishedChecker,
} from "@/spheres/lib/editionCounterparts";
import { canonicalClassId, contentEntryKey } from "@/spheres/lib/entryIdentity";
import type {
  ArchetypeEntry,
  BookMeta,
  ClassEntry,
  SphereEntry,
} from "@/spheres/types";

export { browseSystemOptions as archetypeSystemOptions } from "@spheres-wiki/core/lib/browseRow";

export const ARCHETYPE_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Name",
    kind: "name",
    width: "18%",
    className: "browse-cell-name",
  },
  { key: "system", label: "System", kind: "system", width: "10%" },
  { key: "class", label: "Class", kind: "text", width: "11%" },
  { key: "origin", label: "Origin", kind: "text", width: "11%" },
  { key: "sourceBook", label: "Source Book", kind: "text", width: "16%" },
  {
    key: "summary",
    label: "Summary",
    kind: "summary",
    width: "34%",
    className: "browse-cell-summary",
  },
];

interface ArchetypeBrowseMaps {
  archetypeMap: ReadonlyMap<string, ArchetypeEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
}

function resolveClassForArchetype(
  arc: ArchetypeEntry,
  classIndex: Map<string, ClassEntry>,
): ClassEntry | undefined {
  const canonical = canonicalClassId(arc.className, arc.canonicalClassName);
  return (
    classIndex.get(systemIdKey(arc.system, arc.className)) ??
    classIndex.get(systemIdKey(arc.system, canonical)) ??
    classIndex.get(systemIdKey("pf1e", arc.className)) ??
    classIndex.get(systemIdKey("pf1e", canonical))
  );
}

function isBrowsableArchetype(
  arc: ArchetypeEntry,
  cls: ClassEntry | undefined,
): boolean {
  if (!hasOwnKey(SYSTEMS, arc.system)) return false;
  return !cls || hasOwnKey(SYSTEMS, cls.system) || cls.system === "pf1e";
}

function browsableArchetypes(
  maps: ArchetypeBrowseMaps,
  classIndex: Map<string, ClassEntry>,
): Array<{ arc: ArchetypeEntry; cls: ClassEntry | undefined }> {
  return [...maps.archetypeMap.values()]
    .map((arc) => ({
      arc,
      cls: resolveClassForArchetype(arc, classIndex),
    }))
    .filter(({ arc, cls }) => isBrowsableArchetype(arc, cls))
    .sort(
      (a, b) =>
        a.arc.name.localeCompare(b.arc.name) ||
        a.arc.id.localeCompare(b.arc.id),
    );
}

function collEntryFor(
  arc: ArchetypeEntry,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): { body?: string } | undefined {
  return collEntriesMap.get(contentEntryKey("archetype", arc.system, arc.id));
}

function sphereSearchExtras(
  arc: ArchetypeEntry,
  sphereMap: ReadonlyMap<string, SphereEntry>,
): string {
  if (!arc.spheres?.length) return "";
  return arc.spheres
    .map((s) => sphereMap.get(systemIdKey(arc.system, s))?.name ?? s)
    .join(" ");
}

function originLabelFor(cls: ClassEntry | undefined): string {
  return cls && hasOwnKey(SYSTEMS, cls.system) ? "Spheres Class" : "PF1e Base";
}

function resolveBookTitle(
  sourceBook: string,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): string {
  return bookMetaMap.get(sourceBook)?.title ?? sourceBook;
}

function toBrowseRow(
  arc: ArchetypeEntry,
  cls: ClassEntry | undefined,
  maps: ArchetypeBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
  supersededByPolished: boolean,
): BrowseRow {
  const className = cls?.name ?? arc.className;
  const origin = originLabelFor(cls);
  const href = url(archetypeDetailPath(arc));
  const sourceBookTitle = resolveBookTitle(arc.sourceBook, maps.bookMetaMap);
  const extraSearch = [
    sphereSearchExtras(arc, maps.sphereMap),
    origin === "PF1e Base" ? "Pathfinder 1e" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    key: href,
    id: arc.id,
    name: arc.name,
    system: arc.system,
    cssKey: systemCssKey(arc.system),
    category: canonicalClassId(arc.className, arc.canonicalClassName),
    categoryLabel: className,
    sourceBook: arc.sourceBook,
    sourceBookTitle,
    provenance: classifyEntryProvenance(
      maps.bookMetaMap.get(arc.sourceBook),
      arc.edition,
      arc.system,
      { supersededByPolished },
    ),
    tags: [],
    cells: {
      class: className,
      origin,
      sourceBook: sourceBookTitle,
    },
    summary:
      resolveEntrySummary(
        arc.summary,
        collEntryFor(arc, collEntriesMap)?.body,
      ) ?? "",
    href,
    ...(extraSearch ? { extraSearch } : {}),
  };
}

/** Build the deterministic, body-free browse manifest for every routed archetype. */
export function buildArchetypeBrowseRows(
  maps: ArchetypeBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): BrowseRow[] {
  const isSuperseded = supersededByPolishedChecker(
    maps.archetypeMap.values(),
    maps.bookMetaMap,
    ARCHETYPE_PAIRING.scopeOf,
  );
  const classIndex = buildSystemIdIndex(maps.classMap.values());
  return browsableArchetypes(maps, classIndex).map(({ arc, cls }) =>
    toBrowseRow(arc, cls, maps, collEntriesMap, isSuperseded(arc)),
  );
}

/** href → lowercase plain body, fetched only for description search. */
export function buildArchetypeSearchText(
  maps: ArchetypeBrowseMaps,
  collEntriesMap: ReadonlyMap<string, { body?: string }>,
): Record<string, string> {
  const classIndex = buildSystemIdIndex(maps.classMap.values());
  return Object.fromEntries(
    browsableArchetypes(maps, classIndex).map(({ arc }) => [
      url(archetypeDetailPath(arc)),
      bodyToSearchText(collEntryFor(arc, collEntriesMap)?.body),
    ]),
  );
}

/** Distinct base class options sorted alphabetically by display label. */
export function archetypeClassOptions(
  rows: ReadonlyArray<BrowseRow>,
): BrowseOption[] {
  const labels = new Map<string, string>();
  for (const row of rows) {
    if (!labels.has(row.category)) labels.set(row.category, row.categoryLabel);
  }
  return [...labels]
    .map(([value, text]) => ({ value, text }))
    .sort((a, b) => a.text.localeCompare(b.text));
}
