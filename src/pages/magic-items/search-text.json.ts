/**
 * Lazy description-search text for the magic item catalog, keyed by the
 * `data-href` of each row. Fetched only when "Match description text" is on.
 */
import { buildMagicItemSearchText } from "@/lib/magicItemBrowse";
import type { MagicItemEntry } from "@/lib/types";
import { resolveEntryStore } from "@/spheres/entryStore";

export async function GET() {
  const store = await resolveEntryStore();
  const body = buildMagicItemSearchText(
    {
      magicItemMap: store.of<MagicItemEntry>("magic-item"),
      tagMap: store.tags,
      bookMetaMap: store.books,
    },
    store.rawEntries,
  );
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}
