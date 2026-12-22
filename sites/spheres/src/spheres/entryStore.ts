import {
  buildCoreEntryStore,
  type CoreStoreBookInput,
  resolveCoreEntryStore,
} from "@spheres-wiki/core/content/entryStore";
import type { CoreEntryStore } from "@spheres-wiki/core/contracts/entryPlugin";
import { bindSpheresEntryStore } from "@/spheres/lib/entryDatabase";
import { discoverLiveBookSlugs } from "@/spheres/liveBooks";
import type { AnyEntry, BookMeta, TagEntry } from "@/spheres/types";
import {
  SPHERES_KNOWN_SYSTEMS,
  SPHERES_PLUGIN_REGISTRY,
  SPHERES_ROUTABLE_SYSTEMS,
  STAGED_SYSTEMS,
} from "@/spheres/wikiPlugins";

export type SpheresEntryStore = CoreEntryStore<BookMeta, TagEntry, any>;

let cachedStore: SpheresEntryStore | null = null;
let inflightStore: Promise<SpheresEntryStore> | null = null;

/**
 * Resolve every book collection in parallel into the cached `SpheresEntryStore`.
 * Deduplicates concurrent in-flight loads and binds the resolved post-patch store
 * into `entryDatabase` so page-time markdown rendering reuses the same graph.
 */
export async function resolveEntryStore(): Promise<SpheresEntryStore> {
  if (cachedStore) return cachedStore;
  if (inflightStore) return inflightStore;

  const pending = (async () => {
    const { getCollection } = await import("astro:content");

    const bookMetaModules = import.meta.glob<{
      default: Omit<BookMeta, "slug">;
    }>("/src/content/**/_book.yaml", { eager: true });
    const collectionSlugs = discoverLiveBookSlugs();

    const store = await resolveCoreEntryStore<BookMeta, TagEntry, any>({
      registry: SPHERES_PLUGIN_REGISTRY,
      bookMetaModules,
      collectionSlugs,
      getCollection: (slug) => getCollection(slug as any),
      knownSystems: SPHERES_KNOWN_SYSTEMS,
      routableSystems: SPHERES_ROUTABLE_SYSTEMS,
      stagedSystems: STAGED_SYSTEMS,
    });

    cachedStore = store;
    bindSpheresEntryStore(store);
    return store;
  })();

  inflightStore = pending;
  try {
    return await pending;
  } finally {
    if (inflightStore === pending) inflightStore = null;
  }
}

/** Pure unit-testable `SpheresEntryStore` builder using the Spheres plugin registry. */
export function buildSpheresEntryStore(
  books: readonly CoreStoreBookInput<AnyEntry>[],
  options?: {
    readonly bookMetaMap?: Map<string, BookMeta>;
    readonly tagMap?: Map<string, TagEntry>;
    readonly rawEntries?: Map<string, any>;
  },
): SpheresEntryStore {
  return buildCoreEntryStore<BookMeta, TagEntry>({
    registry: SPHERES_PLUGIN_REGISTRY,
    books,
    stagedSystems: STAGED_SYSTEMS,
    knownSystems: SPHERES_KNOWN_SYSTEMS,
    routableSystems: SPHERES_ROUTABLE_SYSTEMS,
    bookMetaMap: options?.bookMetaMap,
    tagMap: options?.tagMap,
    rawEntries: options?.rawEntries,
  });
}
