import {
  buildCoreSearchManifest,
  type ManifestEntry,
} from "@spheres-wiki/core/lib/searchManifest";
import { SPHERES_ENTRY_KINDS } from "@/spheres/entryKinds";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import {
  resolveEntryStore,
  type SpheresEntryStore,
} from "@/spheres/entryStore";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";

export type { ManifestEntry };

const manifestCache = new WeakMap<SpheresEntryStore, ManifestEntry[]>();

/**
 * Build the /search/ browse-all manifest: every public entry rendered as a
 * result card. Shared by the search page (SSR count + first cards), the
 * search/data.json endpoint, and sharded summary payloads.
 */
export async function buildSearchManifest(): Promise<ManifestEntry[]> {
  const store = await resolveEntryStore();
  const cached = manifestCache.get(store);
  if (cached) return cached;
  const manifest = buildCoreSearchManifest(
    store,
    SPHERES_ENTRY_KINDS,
    spheresEntryPolicy,
    supersededByPolishedChecker as any,
  );
  manifestCache.set(store, manifest);
  return manifest;
}
