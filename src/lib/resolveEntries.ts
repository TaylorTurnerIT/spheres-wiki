// src/lib/resolveEntries.ts
// Wave 4B transitional adapter over `SpheresEntryStore` (`src/core/content/entryStore.ts`).
// Wave 4C migrates all consumers directly to `resolveEntryStore()` and removes `ResolvedMaps`.

import {
  buildCoreTagMap,
  fetchBookCollections,
} from "@/core/content/entryStore";
import {
  buildSpheresEntryStore,
  resolveEntryStore,
  type SpheresEntryStore,
} from "@/spheres/entryStore";
import { canonicalSphereId } from "./entryIdentity";
import type {
  AnyEntry,
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  ArticleEntry,
  BookMeta,
  BoonEntry,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  DrawbackEntry,
  EntryKey,
  FeatEntry,
  MagicItemEntry,
  PowerEdition,
  ResolvedMaps,
  SphereEntry,
  TagEntry,
  TalentEntry,
  TraditionEntry,
} from "./types";

export { fetchBookCollections };

type RawTagEntry = {
  id: string;
  label: string;
  color?: string;
  priority: number;
  description: string;
  featCategory?: boolean;
  system?: string;
  sphere?: string;
  hidden?: boolean;
};

export function buildTagMap(
  books: Array<{ slug: string; rawTagEntries: RawTagEntry[] }>,
): Map<string, TagEntry> {
  return buildCoreTagMap<TagEntry>(books);
}

function storeToResolvedMaps(store: SpheresEntryStore): ResolvedMaps {
  return {
    sphereMap: store.of<SphereEntry>("sphere") as Map<EntryKey, SphereEntry>,
    talentMap: store.of<TalentEntry>("talent") as Map<EntryKey, TalentEntry>,
    featMap: store.of<FeatEntry>("feat") as Map<EntryKey, FeatEntry>,
    classMap: store.of<ClassEntry>("class") as Map<EntryKey, ClassEntry>,
    classFeatureMap: store.of<ClassFeatureEntry>("class-feature") as Map<
      EntryKey,
      ClassFeatureEntry
    >,
    classTraitMap: store.of<ClassTraitEntry>("class-trait") as Map<
      EntryKey,
      ClassTraitEntry
    >,
    articleMap: store.of<ArticleEntry>("article") as Map<
      EntryKey,
      ArticleEntry
    >,
    archetypeMap: store.of<ArchetypeEntry>("archetype") as Map<
      EntryKey,
      ArchetypeEntry
    >,
    archetypeFeatureMap: store.of<ArchetypeFeatureEntry>(
      "archetype-feature",
    ) as Map<EntryKey, ArchetypeFeatureEntry>,
    drawbackMap: store.of<DrawbackEntry>("drawback") as Map<
      EntryKey,
      DrawbackEntry
    >,
    boonMap: store.of<BoonEntry>("boon") as Map<EntryKey, BoonEntry>,
    traditionMap: store.of<TraditionEntry>("tradition") as Map<
      EntryKey,
      TraditionEntry
    >,
    magicItemMap: store.of<MagicItemEntry>("magic-item") as Map<
      EntryKey,
      MagicItemEntry
    >,
    entrySourceBook: store.entrySourceBook as Map<string, string>,
    entryPatchSourceBooks: store.entryPatchSourceBooks as Map<string, string[]>,
    bookMetaMap: store.books as Map<string, BookMeta>,
    tagMap: store.tags as Map<string, TagEntry>,
  };
}

/**
 * Pure function for unit tests — no Astro runtime required.
 * Delegates to `buildSpheresEntryStore()` over the composed plugin registry.
 */
export function buildResolvedMaps(
  books: Array<{
    slug: string;
    publishedDate: string;
    sourceBookTitle?: string;
    edition?: PowerEdition;
    entries: AnyEntry[];
  }>,
): ResolvedMaps {
  return storeToResolvedMaps(buildSpheresEntryStore(books));
}

let resolveEntriesCache: ResolvedMaps | null = null;

/**
 * Returns a map of "type:system:id" → raw Astro collection entry (for `render()`).
 * Backed by `resolveEntryStore().rawEntries`.
 */
export async function getCollEntriesMap(): Promise<Map<string, any>> {
  const store = await resolveEntryStore();
  return store.rawEntries as Map<string, any>;
}

/** Resolve all book collections into the legacy `ResolvedMaps` facade over `CoreEntryStore`. */
export async function resolveEntries(): Promise<ResolvedMaps> {
  if (resolveEntriesCache) return resolveEntriesCache;
  const store = await resolveEntryStore();
  resolveEntriesCache = storeToResolvedMaps(store);
  return resolveEntriesCache;
}

function resolveCanonicalSphereId(
  sphere: SphereEntry,
  allSpheres: SphereEntry[],
): string {
  if (sphere.canonicalId) return sphere.canonicalId;
  const lowerName = sphere.name.toLowerCase();
  const baseSphere = allSpheres.find(
    (other) =>
      other !== sphere &&
      other.system === sphere.system &&
      other.name.toLowerCase() === lowerName &&
      sphere.id.startsWith(`${other.id}-`),
  );
  return baseSphere ? baseSphere.id : canonicalSphereId(sphere.id);
}

export function injectSphereTags(
  sphereMap: Map<EntryKey, SphereEntry>,
  tagMap: Map<string, TagEntry>,
): void {
  const existingLabels = new Set(
    [...tagMap.values()].map((tag) => tag.label.toLowerCase()),
  );
  const allSpheres = [...sphereMap.values()];
  for (const sphere of allSpheres) {
    const sphereTagId = `${resolveCanonicalSphereId(sphere, allSpheres)}-sphere`;
    if (!tagMap.has(sphereTagId)) {
      const collides = existingLabels.has(sphere.name.toLowerCase());
      tagMap.set(sphereTagId, {
        type: "tag",
        id: sphereTagId,
        label: collides ? `${sphere.name} (Sphere)` : sphere.name,
        priority: 50,
        description: `Associated with the ${sphere.name} sphere.`,
        sourceBook: "__built-in__",
      });
    }
  }
}
