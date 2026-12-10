import { SYSTEMS } from "@/config/site";
import { compactProvenance } from "@/lib/contentPreferences";
import {
  BROWSE_SSR_CAP,
  browseSearchText,
  buildFeatBrowseRows,
} from "@/lib/featBrowse";
import { getCollEntriesMap, resolveEntries } from "@/lib/resolveEntries";

function collectTailLabels(
  tail: ReadonlyArray<{ t: string[] }>,
  tagMap: ReadonlyMap<string, { label?: string }>,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const row of tail) {
    for (const id of row.t) {
      if (Object.hasOwn(labels, id)) continue;
      const label = tagMap.get(id)?.label;
      if (label && label !== id) {
        labels[id] = label;
      }
    }
  }
  return labels;
}

/**
 * Tail rows for the feats catalog: entries beyond the server-rendered cap,
 * fetched and appended by lib/browseFilterClient on idle. Keeps the catalog
 * HTML light (the fully server-rendered table was ~2.5MB).
 */
export const GET = async () => {
  const maps = await resolveEntries();
  const collEntriesMap = await getCollEntriesMap();
  const rows = buildFeatBrowseRows(maps, collEntriesMap);

  const tail = rows.slice(BROWSE_SSR_CAP).map((r) => {
    const provenance = compactProvenance(r.provenance);
    return {
      n: r.name,
      u: r.href,
      sys: r.system,
      k: r.cssKey,
      sl: SYSTEMS[r.system]?.shortLabel ?? r.system,
      cat: r.category,
      cl: r.categoryLabel,
      t: r.tags,
      p: r.prerequisites,
      m: r.summary,
      q: browseSearchText(r, maps.tagMap),
      ...(provenance ? { pr: provenance } : {}),
    };
  });

  const labels = collectTailLabels(tail, maps.tagMap);

  return new Response(
    JSON.stringify({ cap: BROWSE_SSR_CAP, total: rows.length, labels, tail }),
    { headers: { "Content-Type": "application/json; charset=utf-8" } },
  );
};
