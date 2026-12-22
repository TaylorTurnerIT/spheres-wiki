import type { APIRoute } from "astro";
import { articleHref, loadAkashicCatalog } from "@/akashic/lib/akashicCatalog";
import { SITE_ORIGIN } from "@/config/site";

export const GET: APIRoute = async () => {
  const catalog = await loadAkashicCatalog();
  const entries: Record<string, string> = {};

  for (const veil of catalog.veils) {
    entries[`veil:${veil.id}`] = `/veils/${veil.id}/`;
  }
  for (const cls of catalog.classes) {
    entries[`class:${cls.id}`] = `/classes/${cls.id}/`;
  }
  for (const arch of catalog.archetypes) {
    entries[`archetype:${arch.id}`] = `/archetypes/${arch.id}/`;
  }
  for (const feat of catalog.feats) {
    entries[`feat:${feat.id}`] = `/feats/${feat.id}/`;
  }
  for (const man of catalog.maneuvers) {
    entries[`maneuver:${man.id}`] = `/feats/maneuvers/${man.id}/`;
  }
  for (const inv of catalog.investitures) {
    entries[`investiture:${inv.id}`] = `/astral/investitures/${inv.id}/`;
  }
  for (const item of catalog.magicItems) {
    entries[`magic-item:${item.id}`] = `/items/${item.id}/`;
  }
  for (const art of catalog.articles) {
    entries[`article:${art.id}`] = articleHref(art);
  }

  return new Response(
    JSON.stringify({
      version: 1,
      slug: "akashic",
      origin: SITE_ORIGIN,
      generatedAt: new Date().toISOString(),
      count: Object.keys(entries).length,
      entries,
    }),
    {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    },
  );
};
