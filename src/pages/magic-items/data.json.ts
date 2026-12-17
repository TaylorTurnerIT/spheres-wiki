import { browseTailResponse } from "@spheres-wiki/core/lib/browseRow";
import { resolveEntryStore } from "@/spheres/entryStore";
import { buildMagicItemBrowseRows } from "@/spheres/lib/magicItemBrowse";
import type { MagicItemEntry } from "@/spheres/types";

/** Tail rows for the magic item catalog (see `browseTailResponse`). */
export const GET = async () => {
  const store = await resolveEntryStore();
  return browseTailResponse(
    buildMagicItemBrowseRows({
      magicItemMap: store.of<MagicItemEntry>("magic-item"),
      tagMap: store.tags,
      bookMetaMap: store.books,
    }),
    store.tags,
  );
};
