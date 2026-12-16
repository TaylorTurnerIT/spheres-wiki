/**
 * Lazy description-search text manifest for the feats browse page.
 *
 * Emits `{ [featHref]: lowercaseBodyText }` as a static JSON asset. The browse
 * page fetches it only when the reader turns on "Match description text", so no
 * feat body text ships in the initial `/feats/` HTML (spec §4.3). Keyed by the
 * canonical feat href, matching the `data-href` on each browse row.
 */

import { resolveEntryStore } from "@/spheres/entryStore";
import { buildFeatSearchText } from "@/spheres/lib/featBrowse";
import type { FeatEntry, SphereEntry } from "@/spheres/types";

export async function GET() {
  const store = await resolveEntryStore();
  const body = buildFeatSearchText(
    {
      featMap: store.of<FeatEntry>("feat"),
      tagMap: store.tags,
      bookMetaMap: store.books,
      sphereMap: store.of<SphereEntry>("sphere"),
    },
    store.rawEntries,
  );
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}
