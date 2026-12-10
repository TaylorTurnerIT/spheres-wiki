import type { APIRoute } from "astro";
import { CHANGELOG_ENTRIES } from "@/data/changelog";
import { buildRssXml } from "@/lib/rssFeed";

export const GET: APIRoute = ({ site }) => {
  const xml = buildRssXml({
    entries: CHANGELOG_ENTRIES,
    site: site ?? new URL("https://taylorturnerit.github.io"),
    baseUrl: import.meta.env.BASE_URL,
  });

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
};
