import { browseTailResponse } from "@/core/lib/browseRow";
import { buildMagicItemBrowseRows } from "@/lib/magicItemBrowse";
import { resolveEntries } from "@/lib/resolveEntries";

/** Tail rows for the magic item catalog (see `browseTailResponse`). */
export const GET = async () => {
  const maps = await resolveEntries();
  return browseTailResponse(buildMagicItemBrowseRows(maps), maps.tagMap);
};
