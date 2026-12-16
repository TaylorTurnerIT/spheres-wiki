import { browseTailResponse } from "@/core/lib/browseRow";
import { buildFeatBrowseRows } from "@/lib/featBrowse";
import { getCollEntriesMap, resolveEntries } from "@/lib/resolveEntries";

/** Tail rows for the feats catalog (see `browseTailResponse`). */
export const GET = async () => {
  const maps = await resolveEntries();
  const collEntriesMap = await getCollEntriesMap();
  return browseTailResponse(
    buildFeatBrowseRows(maps, collEntriesMap),
    maps.tagMap,
  );
};
