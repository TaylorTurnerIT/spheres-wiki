import type { ChangelogEntry } from "@/data/changelog";

interface BuildRssOptions {
  entries: readonly ChangelogEntry[];
  site: URL | string;
  baseUrl: string;
  title?: string;
  description?: string;
}

const DEFAULT_FEED_TITLE = "Spheres Wiki — Recent Changes";
const DEFAULT_FEED_DESCRIPTION =
  "Dated history of Spheres Wiki content additions, rules restorations, and site improvements.";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toRfc822UtcDate(dateStr: string): string {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? `${dateStr}T00:00:00Z`
    : dateStr;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid changelog date: ${dateStr}`);
  }
  return parsed.toUTCString();
}

function resolveSiteUrl(
  path: string,
  site: URL | string,
  baseUrl: string,
): string {
  const cleanBase = baseUrl === "/" ? "" : baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return new URL(`${cleanBase}${normalizedPath}`, site).toString();
}

export function changelogEntryId(
  entry: Pick<ChangelogEntry, "date" | "title">,
): string {
  const slug = entry.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
  return slug ? `${entry.date}-${slug}` : entry.date;
}

export function buildRssXml({
  entries,
  site,
  baseUrl,
  title = DEFAULT_FEED_TITLE,
  description = DEFAULT_FEED_DESCRIPTION,
}: BuildRssOptions): string {
  const channelUrl = resolveSiteUrl("/recent-changes/", site, baseUrl);
  const selfUrl = resolveSiteUrl("/rss.xml", site, baseUrl);
  const lastBuildDate =
    entries.length > 0
      ? `\n    <lastBuildDate>${escapeXml(toRfc822UtcDate(entries[0].date))}</lastBuildDate>`
      : "";

  const itemsXml = entries
    .map((entry) => {
      const id = changelogEntryId(entry);
      const itemLink = resolveSiteUrl(`/recent-changes/#${id}`, site, baseUrl);
      return [
        "    <item>",
        `      <title>${escapeXml(entry.title)}</title>`,
        `      <link>${escapeXml(itemLink)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(id)}</guid>`,
        `      <pubDate>${escapeXml(toRfc822UtcDate(entry.date))}</pubDate>`,
        `      <description>${escapeXml(entry.summary)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const itemsSection = itemsXml ? `\n${itemsXml}` : "";

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(title)}</title>`,
    `    <link>${escapeXml(channelUrl)}</link>`,
    `    <description>${escapeXml(description)}</description>`,
    "    <language>en-us</language>",
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />${lastBuildDate}${itemsSection}`,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
