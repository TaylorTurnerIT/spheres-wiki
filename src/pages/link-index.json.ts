import { buildExternalLinkIndexManifest } from "@spheres-wiki/core/contracts/entryPlugin";
import type { APIRoute } from "astro";
import { SITE_ORIGIN } from "@/config/site";
import { resolveEntryStore } from "@/spheres/entryStore";

/**
 * Emits `/link-index.json` at build time for sibling partner wikis resolving
 * explicit `@spheres:[<system>:]<type>:<id>` references (Gate C5).
 */
export const GET: APIRoute = async () => {
  const store = await resolveEntryStore();
  const manifest = buildExternalLinkIndexManifest({
    slug: "spheres",
    origin: SITE_ORIGIN,
    store,
  });

  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
