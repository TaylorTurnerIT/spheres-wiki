import { browseTailResponse } from "@/core/lib/browseRow";
import { buildFeatBrowseRows } from "@/lib/featBrowse";
import type { FeatEntry, SphereEntry } from "@/lib/types";
import { resolveEntryStore } from "@/spheres/entryStore";

/** Tail rows for the feats catalog (see `browseTailResponse`). */
export const GET = async () => {
  const store = await resolveEntryStore();
  return browseTailResponse(
    buildFeatBrowseRows(
      {
        featMap: store.of<FeatEntry>("feat"),
        tagMap: store.tags,
        bookMetaMap: store.books,
        sphereMap: store.of<SphereEntry>("sphere"),
      },
      store.rawEntries,
    ),
    store.tags,
  );
};
