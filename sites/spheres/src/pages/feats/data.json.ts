import { browseTailResponse } from "@spheres-wiki/core/lib/browseRow";
import { resolveEntryStore } from "@/spheres/entryStore";
import { buildFeatBrowseRows } from "@/spheres/lib/featBrowse";
import type { FeatEntry, SphereEntry } from "@/spheres/types";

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
