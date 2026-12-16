import { browseTailResponse } from "@/core/lib/browseRow";
import { buildArchetypeBrowseRows } from "@/lib/archetypeBrowse";
import type { ArchetypeEntry, ClassEntry, SphereEntry } from "@/lib/types";
import { resolveEntryStore } from "@/spheres/entryStore";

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
