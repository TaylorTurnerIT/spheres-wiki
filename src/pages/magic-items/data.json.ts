import { browseTailResponse } from "@/core/lib/browseRow";
import { buildMagicItemBrowseRows } from "@/lib/magicItemBrowse";
import type { MagicItemEntry } from "@/lib/types";
import { resolveEntryStore } from "@/spheres/entryStore";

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
