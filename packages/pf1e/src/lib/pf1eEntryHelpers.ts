import type {
  CoreBookMeta as BookMeta,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { compactProvenance } from "@spheres-wiki/core/lib/preferencesUi";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";

export const ACF_ARCHETYPE_SUFFIX = "-alternate-class-features";
/** Route segment used for Alternate Class Features under `/{system}/classes/{class}/`. */
export const ACF_ROUTE_SEGMENT = "alternate-class-features";
const ABILITY_TYPE_SUFFIX_RE = /-(?:ex|su|sp)$/;

/** Extract the owning class ID from an ACF virtual `archetypeId` (`{class}-alternate-class-features`). */
export function acfClassName(archetypeId: string): string | undefined {
  if (!archetypeId.endsWith(ACF_ARCHETYPE_SUFFIX)) return undefined;
  const className = archetypeId.slice(0, -ACF_ARCHETYPE_SUFFIX.length);
  return className || undefined;
}

/** Build the virtual ACF `archetypeId` for a class ID. */
export function acfArchetypeId(classId: string): string {
  return `${classId}${ACF_ARCHETYPE_SUFFIX}`;
}

/** Remove a trailing `-ex`, `-su`, or `-sp` ability-type suffix from a feature ID. */
export function stripAbilityTypeSuffix(id: string): string {
  return id.replace(ABILITY_TYPE_SUFFIX_RE, "");
}

/** Generic exact-then-suffix-stripped lookup map pair for base class features. */
export interface BaseFeatureIdLookup<TTarget> {
  exact: Map<string, TTarget>;
  stripped: Map<string, TTarget>;
}

/** Look up a feature target by exact ID first, then by ability-suffix-stripped base ID. */
export function matchFeatureInLookup<TTarget>(
  id: string,
  lookup: BaseFeatureIdLookup<TTarget>,
): TTarget | undefined {
  return (
    lookup.exact.get(id) ?? lookup.stripped.get(stripAbilityTypeSuffix(id))
  );
}

/** Normalize a feature alias map so both exact and suffix-stripped keys match in either direction. */
export function normalizeFeatureAliasMap(
  aliases: Readonly<Record<string, readonly string[]>> | undefined,
): Map<string, string[]> | undefined {
  if (!aliases) return undefined;
  const normalized = new Map<string, string[]>();
  const add = (key: string, targets: readonly string[]) => {
    const existing = normalized.get(key);
    if (!existing) {
      normalized.set(key, [...targets]);
      return;
    }
    for (const target of targets) {
      if (!existing.includes(target)) existing.push(target);
    }
  };
  for (const [key, targets] of Object.entries(aliases)) {
    add(key, targets);
    const strippedKey = stripAbilityTypeSuffix(key);
    if (strippedKey !== key) add(strippedKey, targets);
  }
  return normalized;
}

/** Resolve an entry's effective edition using the configured `EntryPolicy`. */
export function resolveEntryEdition(
  entry: { sourceBook: string; edition?: string; system: string },
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): string | undefined {
  const book = bookMetaMap.get(entry.sourceBook);
  if (entryPolicy.resolveEntryEdition) {
    return entryPolicy.resolveEntryEdition({
      sourceBook: book,
      entryEdition: entry.edition,
      system: entry.system,
    });
  }
  return entry.edition ?? book?.edition;
}

/** Classify a child entry's provenance relative to its owner page's edition. */
export function classifyChildProvenance(
  entry: {
    id: string;
    system: string;
    sourceBook: string;
    edition?: string;
  },
  ownerEdition: string | undefined,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
  supersededKeys?: ReadonlySet<string>,
): string | undefined {
  const superseded = Boolean(
    supersededKeys?.has(systemIdKey(entry.system, entry.id)),
  );
  const sourceBook = bookMetaMap.get(entry.sourceBook);
  const raw = entryPolicy.classifyChildProvenance
    ? entryPolicy.classifyChildProvenance({
        sourceBook,
        entryEdition: entry.edition,
        system: entry.system,
        ownerEdition,
        superseded,
      })
    : entryPolicy.classifyProvenance({
        sourceBook,
        entryEdition: entry.edition,
        system: entry.system,
        superseded,
      });
  return compactProvenance(raw);
}

/** Collect raw collection entries keyed by `entry.id` from a global raw-entry map. */
export function collectCollEntriesById<
  TRaw extends RawCollectionEntry = RawCollectionEntry,
>(
  entries: ReadonlyArray<{ id: string; system: string }>,
  type: string,
  allCollEntries: ReadonlyMap<string, TRaw>,
): Map<string, TRaw> {
  const result = new Map<string, TRaw>();
  for (const item of entries) {
    const entry = allCollEntries.get(
      contentEntryKey(type, item.system, item.id),
    );
    if (entry) result.set(item.id, entry);
  }
  return result;
}
