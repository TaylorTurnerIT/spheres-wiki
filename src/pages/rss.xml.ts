import { buildRssXml } from "@spheres-wiki/core/lib/rssFeed";
import type { APIRoute } from "astro";
import { SITE_ORIGIN, SITE_TITLE } from "@/config/site";
import { CHANGELOG_ENTRIES } from "@/data/changelog";

export const GET: APIRoute = ({ site }) => {
  const xml = buildRssXml({
    entries: CHANGELOG_ENTRIES,
    site: site ?? new URL(SITE_ORIGIN),
    baseUrl: import.meta.env.BASE_URL,
    title: `${SITE_TITLE} — Recent Changes`,
    description:
      "Dated history of Spheres Wiki content additions, rules restorations, and site improvements.",
  });

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
};
