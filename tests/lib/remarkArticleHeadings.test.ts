import { rehypeHeadingIds } from "@astrojs/markdown-remark";
import rehypeTableScroll from "@spheres-wiki/core/lib/rehypeTableScroll";
import remarkArticleHeadings from "@spheres-wiki/core/lib/remarkArticleHeadings";
import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";

async function renderArticleMarkdown(
  markdown: string,
  filePath:
    | string
    | URL = "src/content/ultimate-spheres-of-power/power/articles/sample.md",
): Promise<{
  html: string;
  headings: Array<{ depth: number; slug: string; text: string }>;
}> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkArticleHeadings)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeTableScroll)
    .use(rehypeHeadingIds)
    .use(rehypeRaw)
    .use(rehypeStringify, { allowDangerousHtml: true });

  const file = { value: markdown, path: filePath, data: { astro: {} } } as any;
  const result = await processor.process(file);
  return {
    html: String(result),
    headings: ((result.data as any)?.astro?.headings ?? []) as Array<{
      depth: number;
      slug: string;
      text: string;
    }>,
  };
}

describe("remarkArticleHeadings", () => {
  it("normalizes skipped heading levels downward while aligning siblings", async () => {
    const md = [
      "## New Armor",
      "",
      "#### Aegis of Sakura",
      "",
      "#### Armor of the Unstoppable Warrior",
      "",
      "###### Deep Detail",
      "",
      "## New Shields",
      "",
      "##### Sheltering Shield",
    ].join("\n");

    const { html, headings } = await renderArticleMarkdown(md);
    expect(headings.map((h) => [h.depth, h.text])).toEqual([
      [2, "New Armor"],
      [3, "Aegis of Sakura"],
      [3, "Armor of the Unstoppable Warrior"],
      [4, "Deep Detail"],
      [2, "New Shields"],
      [3, "Sheltering Shield"],
    ]);
    expect(html).toContain('<h3 id="aegis-of-sakura">');
    expect(html).toContain('<h3 id="armor-of-the-unstoppable-warrior">');
    expect(html).toContain('<h4 id="deep-detail">');
    expect(html).toContain('<h3 id="sheltering-shield">');
  });

  it("splits trailing citation codes and (Source: ...) suffixes into talent-source spans", async () => {
    const md = [
      "### Buying Casting Services *(Source: TS)*",
      "",
      "### Identifying Spherecasters (Source: WtD)",
      "",
      "##### Adventurer's Sash [WtD]",
      "",
      "##### Filter Scarf [SB:DE]",
      "",
      "##### Great Kilt [High. HB]",
    ].join("\n");

    const { html, headings } = await renderArticleMarkdown(md);
    expect(html).toContain(
      '<h3 id="buying-casting-services">Buying Casting Services<span class="talent-source">TS</span></h3>',
    );
    expect(html).toContain(
      '<h3 id="identifying-spherecasters">Identifying Spherecasters<span class="talent-source">WtD</span></h3>',
    );
    expect(html).toContain(
      '<h4 id="adventurers-sash">Adventurer\'s Sash<span class="talent-source">WtD</span></h4>',
    );
    expect(html).toContain(
      '<h4 id="filter-scarf">Filter Scarf<span class="talent-source">SB:DE</span></h4>',
    );
    expect(html).toContain(
      '<h4 id="great-kilt">Great Kilt<span class="talent-source">High. HB</span></h4>',
    );
    expect(headings.map((h) => ({ slug: h.slug, text: h.text }))).toEqual([
      { slug: "buying-casting-services", text: "Buying Casting Services" },
      { slug: "identifying-spherecasters", text: "Identifying Spherecasters" },
      { slug: "adventurers-sash", text: "Adventurer's Sash" },
      { slug: "filter-scarf", text: "Filter Scarf" },
      { slug: "great-kilt", text: "Great Kilt" },
    ]);
  });

  it("preserves non-citation mechanical tags and leaves non-article files untouched", async () => {
    const md = [
      "## Talents",
      "",
      "#### Appraise [background]",
      "",
      "#### Emergency Shipwright [utility]",
      "",
      "#### Circus Archery (Combat) [Circus Archery]",
    ].join("\n");

    const articleResult = await renderArticleMarkdown(md);
    expect(articleResult.html).not.toContain('class="talent-source"');
    expect(articleResult.html).toContain("Appraise [background]");
    expect(articleResult.html).toContain("Emergency Shipwright [utility]");

    const nonArticle = await renderArticleMarkdown(
      "## Section\n\n#### Deep Heading [WtD]",
      "src/content/ultimate-spheres-of-power/power/spheres/alteration/talents/sample.md",
    );
    expect(nonArticle.html).toContain("<h4");
    expect(nonArticle.html).not.toContain('class="talent-source"');
  });

  it("supports file:// URLs when checking article paths", async () => {
    const urlPath = new URL(
      "file:///repo/src/content/spheres-of-might/might/articles/adventuring-gear.md",
    );
    const { html } = await renderArticleMarkdown(
      "## Gear\n\n##### Aspergillum [CoP]",
      urlPath,
    );
    expect(html).toContain(
      '<h3 id="aspergillum">Aspergillum<span class="talent-source">CoP</span></h3>',
    );
  });
});

describe("rehypeTableScroll", () => {
  it("wraps GFM Markdown tables in div.table-scroll", async () => {
    const md = [
      "| Level | Bonus |",
      "|-------|-------|",
      "| 1     | +1    |",
    ].join("\n");

    const { html } = await renderArticleMarkdown(md);
    expect(html).toMatch(/<div class="table-scroll">\s*<table>/);
    expect(html).toContain("</table></div>");
  });

  it("wraps standalone raw HTML tables in div.table-scroll", async () => {
    const md =
      '<table class="wiki-table"><tr><th>A</th></tr><tr><td>1</td></tr></table>';
    const { html } = await renderArticleMarkdown(md);
    expect(html).toContain(
      '<div class="table-scroll"><table class="wiki-table">',
    );
    expect(html).toContain("</table></div>");
  });

  it("skips tables already inside .table-scroll, .class-table-wrap, or .browse-table-wrap", async () => {
    for (const cls of [
      "table-scroll",
      "class-table-wrap",
      "browse-table-wrap",
    ]) {
      const processor = unified().use(rehypeTableScroll).use(rehypeStringify);

      const tree: any = {
        type: "root",
        children: [
          {
            type: "element",
            tagName: "div",
            properties: { className: [cls] },
            children: [
              {
                type: "element",
                tagName: "table",
                properties: {},
                children: [],
              },
            ],
          },
        ],
      };

      const out = processor.runSync(tree);
      const html = String(processor.stringify(out as any));
      expect(html).toBe(`<div class="${cls}"><table></table></div>`);
    }
  });
});
