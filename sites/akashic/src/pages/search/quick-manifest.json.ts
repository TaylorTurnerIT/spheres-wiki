import type { APIRoute } from "astro";
import { resolveEntryStore } from "@/akashic/entryStore";
import { CHAKRA_SLOTS, SYSTEMS } from "@/config/site";

export const GET: APIRoute = async () => {
  const store = await resolveEntryStore();
  const entries = [
    ...CHAKRA_SLOTS.map((slot) => ({
      u: `/veils/slot/${slot.id}/`,
      t: `${slot.label} Slot Veils`,
      k: "veil",
      s: SYSTEMS.veils.label,
      d: slot.description,
    })),
    ...[...store.of("article").values()].map((article) => ({
      u:
        article.id === "veilweaving-rules"
          ? "/rules/"
          : `/${article.system ?? "veils"}/articles/${article.id}/`,
      t: article.name,
      k: "article",
      s: SYSTEMS[article.system ?? "veils"]?.label ?? "Veils & Chakras",
      d: article.summary ?? "",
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
