/**
 * Lazy description-search text for the archetypes catalog, keyed by the
 * `data-href` of each row. Fetched only when "Match description text" is on.
 */

import { resolveEntryStore } from "@/spheres/entryStore";
import { buildArchetypeSearchText } from "@/spheres/lib/archetypeBrowse";
import type { ArchetypeEntry, ClassEntry, SphereEntry } from "@/spheres/types";

export async function GET() {
  const store = await resolveEntryStore();
  const body = buildArchetypeSearchText(
    {
      archetypeMap: store.of<ArchetypeEntry>("archetype"),
      classMap: store.of<ClassEntry>("class"),
      bookMetaMap: store.books,
      sphereMap: store.of<SphereEntry>("sphere"),
    },
    store.rawEntries,
  );
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}
