import { describe, expect, it } from "vitest";
import { CHANGELOG_ENTRIES } from "../../src/data/changelog";
import {
  buildBreadcrumbJsonLd,
  serializeBreadcrumbJsonLd,
} from "../../src/lib/breadcrumbJsonLd";
import { buildRssXml, changelogEntryId } from "../../src/lib/rssFeed";

const SITE = new URL("https://taylorturnerit.github.io");

describe("buildBreadcrumbJsonLd", () => {
  it("builds a Schema.org BreadcrumbList with 1-based positions and absolute item URLs", () => {
    const schema = buildBreadcrumbJsonLd(
      [
        { label: "Home", href: "/spheres-wiki/" },
        { label: "Spheres of Power", href: "/spheres-wiki/power/" },
        { label: "Alteration" },
      ],
      SITE,
      "/spheres-wiki/power/alteration/",
    );

    expect(schema).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://taylorturnerit.github.io/spheres-wiki/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Spheres of Power",
          item: "https://taylorturnerit.github.io/spheres-wiki/power/",
        },
        {
          "@type": "ListItem",
          position: 3,
          name: "Alteration",
          item: "https://taylorturnerit.github.io/spheres-wiki/power/alteration/",
        },
      ],
    });
  });

  it("escapes < as \\u003c when serializing to prevent script breakout", () => {
    const schema = buildBreadcrumbJsonLd(
      [
        { label: "Home", href: "/spheres-wiki/" },
        { label: "</script><script>alert(1)</script>" },
      ],
      SITE,
      "/spheres-wiki/power/test/",
    );

    const serialized = serializeBreadcrumbJsonLd(schema);
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c/script>");
    expect(JSON.parse(serialized)).toEqual(schema);
  });

  it("omits non-final crumbs without href and keeps 1-based consecutive positions", () => {
    const schema = buildBreadcrumbJsonLd(
      [
        { label: "Home", href: "/spheres-wiki/" },
        { label: "PF1e Base Classes" },
        { label: "Fighter" },
        { label: "Spheres Fighter" },
      ],
      SITE,
      "/spheres-wiki/might/classes/fighter/spheres-fighter/",
    );

    expect(schema.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://taylorturnerit.github.io/spheres-wiki/",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Spheres Fighter",
        item: "https://taylorturnerit.github.io/spheres-wiki/might/classes/fighter/spheres-fighter/",
      },
    ]);
  });

  it("uses an explicit href on the final crumb when provided", () => {
    const schema = buildBreadcrumbJsonLd(
      [
        { label: "Home", href: "/spheres-wiki/" },
        { label: "Group" },
        { label: "Leaf", href: "/spheres-wiki/custom/leaf/" },
      ],
      SITE,
      "/spheres-wiki/ignored/",
    );

    expect(schema.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://taylorturnerit.github.io/spheres-wiki/",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Leaf",
        item: "https://taylorturnerit.github.io/spheres-wiki/custom/leaf/",
      },
    ]);
  });
});

describe("buildRssXml", () => {
  it("generates a valid RSS 2.0 feed for all CHANGELOG_ENTRIES with base-path URLs", () => {
    const xml = buildRssXml({
      entries: CHANGELOG_ENTRIES,
      site: SITE,
      baseUrl: "/spheres-wiki/",
    });

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain(
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    );
    expect(xml).toContain("<title>Spheres Wiki — Recent Changes</title>");
    expect(xml).toContain(
      "<link>https://taylorturnerit.github.io/spheres-wiki/recent-changes/</link>",
    );
    expect(xml).toContain(
      '<atom:link href="https://taylorturnerit.github.io/spheres-wiki/rss.xml" rel="self" type="application/rss+xml" />',
    );
    const expectedLastBuild = new Date(
      `${CHANGELOG_ENTRIES[0].date}T00:00:00Z`,
    ).toUTCString();
    expect(xml).toContain(
      `<lastBuildDate>${expectedLastBuild}</lastBuildDate>`,
    );

    const itemMatches = xml.match(/<item>/g) ?? [];
    expect(itemMatches).toHaveLength(CHANGELOG_ENTRIES.length);

    for (const entry of CHANGELOG_ENTRIES) {
      const id = changelogEntryId(entry);
      expect(xml).toContain(`<guid isPermaLink="false">${id}</guid>`);
      expect(xml).toContain(
        `<link>https://taylorturnerit.github.io/spheres-wiki/recent-changes/#${id}</link>`,
      );
      expect(xml).toContain(
        `<pubDate>${new Date(`${entry.date}T00:00:00Z`).toUTCString()}</pubDate>`,
      );
    }
  });

  it("escapes XML special characters and resolves root base URLs cleanly", () => {
    const xml = buildRssXml({
      entries: [
        {
          date: "2026-12-01",
          title: `Talents & Feats: "Alpha" <Beta>'s`,
          summary: `Updated <tag> & "quoted" 'values' > 0.`,
          links: [],
        },
      ],
      site: SITE,
      baseUrl: "/",
    });

    expect(xml).toContain(
      '<atom:link href="https://taylorturnerit.github.io/rss.xml" rel="self" type="application/rss+xml" />',
    );
    expect(xml).toContain(
      "<title>Talents &amp; Feats: &quot;Alpha&quot; &lt;Beta&gt;&apos;s</title>",
    );
    expect(xml).toContain(
      "<description>Updated &lt;tag&gt; &amp; &quot;quoted&quot; &apos;values&apos; &gt; 0.</description>",
    );
    expect(xml).toContain("<pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate>");
  });

  it("throws on invalid entry dates", () => {
    expect(() =>
      buildRssXml({
        entries: [
          {
            date: "not-a-date",
            title: "Bad Date",
            summary: "Invalid",
            links: [],
          },
        ],
        site: SITE,
        baseUrl: "/spheres-wiki/",
      }),
    ).toThrow(/Invalid changelog date/);
  });
});
