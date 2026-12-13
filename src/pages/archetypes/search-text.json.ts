/**
 * Lazy description-search text for the archetypes catalog, keyed by the
 * `data-href` of each row. Fetched only when "Match description text" is on.
 */
import { buildArchetypeSearchText } from "@/lib/archetypeBrowse";
import { getCollEntriesMap, resolveEntries } from "@/lib/resolveEntries";

export async function GET() {
  const maps = await resolveEntries();
  const collEntriesMap = await getCollEntriesMap();
  const body = buildArchetypeSearchText(maps, collEntriesMap);
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}
