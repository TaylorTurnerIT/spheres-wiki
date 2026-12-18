import { browseTailResponse } from "@spheres-wiki/core/lib/browseRow";
import { resolveEntryStore } from "@/spheres/entryStore";
import { buildArchetypeBrowseRows } from "@/spheres/lib/archetypeBrowse";
import type { ArchetypeEntry, ClassEntry, SphereEntry } from "@/spheres/types";

/** Tail rows for the archetypes catalog (see `browseTailResponse`). */
export const GET = async () => {
  const store = await resolveEntryStore();
  return browseTailResponse(
    buildArchetypeBrowseRows(
      {
        archetypeMap: store.of<ArchetypeEntry>("archetype"),
        classMap: store.of<ClassEntry>("class"),
        bookMetaMap: store.books,
        sphereMap: store.of<SphereEntry>("sphere"),
      },
      store.rawEntries,
    ),
    store.tags,
  );
};
