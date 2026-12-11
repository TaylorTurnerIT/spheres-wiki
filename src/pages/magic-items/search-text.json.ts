/**
 * Lazy description-search text for the magic item catalog, keyed by the
 * `data-href` of each row. Fetched only when "Match description text" is on.
 */
import { buildMagicItemSearchText } from "@/lib/magicItemBrowse";
import { getCollEntriesMap, resolveEntries } from "@/lib/resolveEntries";

export async function GET() {
  const maps = await resolveEntries();
  const collEntriesMap = await getCollEntriesMap();
  const body = buildMagicItemSearchText(maps, collEntriesMap);
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}
