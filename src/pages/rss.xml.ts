import type { APIRoute } from "astro";
import { SITE_ORIGIN } from "@/config/site";
import { buildRssXml } from "@/core/lib/rssFeed";
import { CHANGELOG_ENTRIES } from "@/data/changelog";

export const GET: APIRoute = ({ site }) => {
  const xml = buildRssXml({
    entries: CHANGELOG_ENTRIES,
    site: site ?? new URL(SITE_ORIGIN),
    baseUrl: import.meta.env.BASE_URL,
  });

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
};
