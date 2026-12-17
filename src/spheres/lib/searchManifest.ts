import {
  buildCoreSearchManifest,
  type ManifestEntry,
} from "@spheres-wiki/core/lib/searchManifest";
import { SPHERES_ENTRY_KINDS } from "@/spheres/entryKinds";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { resolveEntryStore } from "@/spheres/entryStore";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";

export type { ManifestEntry };

/**
 * Build the /search/ browse-all manifest: every public entry rendered as a
 * result card. Shared by the search page (SSR count + first cards) and the
 * search/data.json endpoint the client fetches on load.
 */
export async function buildSearchManifest(): Promise<ManifestEntry[]> {
  const store = await resolveEntryStore();
  return buildCoreSearchManifest(
    store,
    SPHERES_ENTRY_KINDS,
    spheresEntryPolicy,
    supersededByPolishedChecker as any,
  );
}
