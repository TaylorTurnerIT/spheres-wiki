import { buildExternalLinkIndexManifest } from "@spheres-wiki/core/contracts/entryPlugin";
import type { APIRoute } from "astro";
import { resolveEntryStore } from "@/akashic/entryStore";
import { SITE_ORIGIN } from "@/config/site";

export const GET: APIRoute = async () => {
  const store = await resolveEntryStore();
  const manifest = buildExternalLinkIndexManifest({
    slug: "akashic",
    origin: SITE_ORIGIN,
    store,
  });

  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
