import { buildArchetypeBrowseRows } from "@/lib/archetypeBrowse";
import { browseTailResponse } from "@/lib/browseRow";
import { getCollEntriesMap, resolveEntries } from "@/lib/resolveEntries";

/** Tail rows for the archetypes catalog (see `browseTailResponse`). */
export const GET = async () => {
  const maps = await resolveEntries();
  const collEntriesMap = await getCollEntriesMap();
  return browseTailResponse(
    buildArchetypeBrowseRows(maps, collEntriesMap),
    maps.tagMap,
  );
};
