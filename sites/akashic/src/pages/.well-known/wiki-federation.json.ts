import type { APIRoute } from "astro";
import { SITE_ORIGIN, SITE_TITLE, SYSTEM_DEFAULT } from "@/config/site";

export const GET: APIRoute = () => {
  const payload = {
    version: 1,
    slug: "akashic",
    title: SITE_TITLE,
    origin: SITE_ORIGIN,
    accentColor: SYSTEM_DEFAULT.color,
    ruleset: "pf1e",
    linkIndex: `${SITE_ORIGIN}/link-index.json`,
    searchIndex: `${SITE_ORIGIN}/pagefind/`,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
