import {
  buildSearchCardTagIds,
  renderExpandedCardFooter,
  renderSearchCard,
  type SearchCardRenderContext,
} from "@spheres-wiki/core/lib/searchCardRenderer";
import { describe, expect, it } from "vitest";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "../../sites/spheres/src/spheres/searchConfig";

const KNOWN_TAGS = new Set([
  "power",
  "might",
  "guile",
  "champions",
  "talent",
  "feat",
  "sphere",
  "magic-item",
  "basic",
  "advanced",
  "body",
  "alteration-sphere",
  "charm-item",
]);

const ctx: SearchCardRenderContext = {
  systemMetaByLabel: Object.fromEntries(
    Object.values(SPHERES_SEARCH_CLIENT_CONFIG.systems).map((sys) => [
      sys.label,
      { key: sys.id, label: sys.cardLabel, cssKey: sys.cssKey },
    ]),
  ),
  kindLabels: SPHERES_SEARCH_CLIENT_CONFIG.kindLabels,
  hasTag: (id) => KNOWN_TAGS.has(id),
  resolveTagHtml: (tagId, fallbackLabel) =>
    `<span class="tag-wrapper talent-tag" data-tag="${tagId}">${fallbackLabel ?? tagId}</span>`,
};

describe("renderSearchCard (canonical collapsible EntryCard)", () => {
  it("renders canonical EntryCard DOM with title link, inline tags, source book, chevron toggle, and preview", () => {
    const html = renderSearchCard(
      {
        url: "/power/alteration/aberrant-body/",
        title: "Aberrant Body",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
        book: "Ultimate Spheres of Power",
        tags: "talent, basic, body",
        summary: "You may add the following traits to your forms:",
        cardIndex: 0,
      },
      ctx,
    );

    expect(html).toContain(
      'class="entry-card-block accent-card entry-card--collapsible sp-result power"',
    );
    expect(html).toContain('data-open="false"');
    expect(html).toContain('class="talent-header entry-card-summary"');
    expect(html).toContain(
      '<a href="/power/alteration/aberrant-body/" class="talent-name" data-astro-prefetch="hover">Aberrant Body</a>',
    );
    expect(html).toContain('data-tag="power"');
    expect(html).toContain('data-tag="talent"');
    expect(html).toContain('data-tag="alteration-sphere"');
    expect(html).toContain('data-tag="basic"');
    expect(html).toContain('data-tag="body"');
    expect(html).toContain(
      '<span class="talent-source">Ultimate Spheres of Power</span>',
    );
    expect(html).toContain(
      '<button type="button" class="entry-card-toggle" aria-expanded="false" aria-controls="sp-card-0-body" aria-label="Toggle Aberrant Body"><span class="entry-chevron" aria-hidden="true"></span></button>',
    );
    expect(html).not.toContain("entry-header-detail-link");
    expect(html).toContain(
      '<span class="entry-card-preview" data-pagefind-ignore>You may add the following traits to your forms:</span>',
    );
    expect(html).toContain(
      '<div class="entry-card-body" id="sp-card-0-body" hidden="until-found"></div>',
    );
  });

  it("orders system, kind, tier, sphere identity, and entry tags without duplicates", () => {
    const tags = buildSearchCardTagIds(
      {
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
        tier: "basic",
        tags: "talent, basic, body",
      },
      ctx,
    );
    expect(tags).toEqual([
      "power",
      "talent",
      "basic",
      "alteration-sphere",
      "body",
    ]);

    const sphereTags = buildSearchCardTagIds(
      {
        system: "Spheres of Might",
        type: "sphere",
        sphere: "Alteration",
        tags: "sphere",
      },
      ctx,
    );
    expect(sphereTags).toEqual(["might", "sphere"]);
  });

  it("prefers Pagefind excerpt HTML over plain summary inside .entry-card-preview", () => {
    const html = renderSearchCard(
      {
        url: "/power/destruction/energy-blade/",
        title: "Energy Blade",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Destruction",
        summary: "Plain summary text.",
        excerptHtml:
          "Channel a <mark>destructive</mark> blast through a weapon.",
      },
      ctx,
    );

    expect(html).toContain(
      '<span class="entry-card-preview" data-pagefind-ignore>Channel a <mark>destructive</mark> blast through a weapon.</span>',
    );
    expect(html).not.toContain("Plain summary text.");
  });

  it("renders canonical EntryCard footer with escaped href and name", () => {
    const footer = renderExpandedCardFooter(
      "/power/dark/shadow/",
      'Shadow <"Veil">',
    );
    expect(footer).toContain('class="entry-card-footer"');
    expect(footer).toContain('class="entry-detail-link"');
    expect(footer).toContain('data-sp-copy-link="/power/dark/shadow/"');
    expect(footer).toContain('data-sp-copy-text=""');
    expect(footer).not.toContain('<"Veil">');
  });

  it("sanitizes unsafe hrefs and strips non-mark markup from excerptHtml", () => {
    const html = renderSearchCard(
      {
        url: "javascript:alert(1)",
        title: "Unsafe Card",
        system: "Spheres of Power",
        type: "talent",
        excerptHtml:
          'Safe <mark>hit</mark> <script>alert(2)</script><img src=x onerror=alert(3)><mark onclick="evil()">bad</mark></mark>',
      },
      ctx,
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<mark onclick");
    expect(html).toContain("<mark>hit</mark>");

    const footer = renderExpandedCardFooter("data:text/html,<script>", "Evil");
    expect(footer).not.toContain("data:text/html");
    expect(footer).toContain('href="#"');
  });
});
