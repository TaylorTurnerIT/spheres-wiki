import type { APIRoute } from "astro";
import { articleHref, loadAkashicCatalog } from "@/akashic/lib/akashicCatalog";
import { CHAKRA_SLOTS, SYSTEMS } from "@/config/site";

export const GET: APIRoute = async () => {
  const catalog = await loadAkashicCatalog();
  const entries = [
    ...CHAKRA_SLOTS.map((slot) => ({
      u: `/veils/slot/${slot.id}/`,
      t: `${slot.label} Slot Veils`,
      k: "veil",
      s: SYSTEMS.veils.label,
      d: slot.description,
    })),
    ...catalog.veils.map((veil) => ({
      u: `/veils/${veil.id}/`,
      t: veil.name,
      k: "veil",
      s: SYSTEMS.veils.label,
      d: veil.summary ?? "",
    })),
    ...catalog.classes.map((cls) => ({
      u: `/classes/${cls.id}/`,
      t: cls.name,
      k: "class",
      s: SYSTEMS.classes.label,
      d: cls.summary ?? "",
    })),
    ...catalog.archetypes.map((arch) => ({
      u: `/archetypes/${arch.id}/`,
      t: arch.name,
      k: "archetype",
      s: SYSTEMS.classes.label,
      d: arch.summary ?? "",
    })),
    ...catalog.feats.map((feat) => ({
      u: `/feats/${feat.id}/`,
      t: feat.name,
      k: "feat",
      s: SYSTEMS.essence.label,
      d: feat.summary ?? "",
    })),
    ...catalog.maneuvers.map((man) => ({
      u: `/feats/maneuvers/${man.id}/`,
      t: man.name,
      k: "maneuver",
      s: SYSTEMS.essence.label,
      d: man.summary ?? "",
    })),
    ...catalog.investitures.map((inv) => ({
      u: `/astral/investitures/${inv.id}/`,
      t: inv.name,
      k: "investiture",
      s: SYSTEMS.astral.label,
      d: inv.summary ?? "",
    })),
    ...catalog.magicItems.map((item) => ({
      u: `/items/${item.id}/`,
      t: item.name,
      k: "magic-item",
      s: SYSTEMS.essence.label,
      d: item.summary ?? "",
    })),
    ...catalog.articles.map((art) => ({
      u: articleHref(art),
      t: art.name,
      k: "article",
      s: SYSTEMS[art.system]?.label ?? SYSTEMS.veils.label,
      d: art.summary ?? "",
    })),
  ];

  return new Response(
    JSON.stringify({
      version: 2,
      entries,
    }),
    {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    },
  );
};
