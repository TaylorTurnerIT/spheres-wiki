import fs from "node:fs";
import path from "node:path";
import remarkStripBodySource from "@spheres-wiki/core/lib/remarkStripBodySource";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import {
  type FragmentHeading,
  findBaseAbilityByMarker,
  renderEmbeddedMarkdownBody,
  renderMarkdownFragment,
  renderMarkdownWithHeadings,
  renderPrerequisitesHtml,
  splitBodyOnMarkers,
  stripBodySource,
} from "../../sites/spheres/src/spheres/lib/renderBody";

describe("splitBodyOnMarkers", () => {
  it("returns empty array for undefined body", () => {
    expect(splitBodyOnMarkers(undefined)).toEqual([]);
  });

  it("returns empty array for empty string", () => {
    expect(splitBodyOnMarkers("")).toEqual([]);
  });

  it("returns empty array for whitespace-only string", () => {
    expect(splitBodyOnMarkers("   \n  \t  ")).toEqual([]);
  });

  it("returns single markdown segment when no markers present", () => {
    const result = splitBodyOnMarkers("This is plain text.\nNo markers here.");
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      type: "markdown",
      text: "This is plain text.\nNo markers here.",
    });
  });

  it("splits on a single marker", () => {
    const body = "Some text before.\n\n[Shapeshift]\n\nSome text after.";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ type: "markdown", text: "Some text before." });
    expect(result[1]).toEqual({ type: "base-ability", id: "shapeshift" });
    expect(result[2]).toEqual({ type: "markdown", text: "Some text after." });
  });

  it("handles case-insensitive markers", () => {
    const body = "[SHAPESHIFT]\nBody text.";
    const result = splitBodyOnMarkers(body);
    // No leading text → marker is result[0]
    expect(result[0]).toEqual({ type: "base-ability", id: "shapeshift" });
  });

  it("handles mixed-case markers", () => {
    const body = "[BeStIaL tRaIt]\nBody text.";
    const result = splitBodyOnMarkers(body);
    expect(result[0]).toEqual({ type: "base-ability", id: "bestial-trait" });
  });

  it("converts multi-word marker names to kebab-case", () => {
    const body = "[Bestial Trait]\nBody text.";
    const result = splitBodyOnMarkers(body);
    expect(result[0]).toEqual({ type: "base-ability", id: "bestial-trait" });
  });

  it("handles markers with trailing whitespace on the line", () => {
    const body = "[Shapeshift]   \nBody text.";
    const result = splitBodyOnMarkers(body);
    expect(result[0]).toEqual({ type: "base-ability", id: "shapeshift" });
  });

  it("handles multiple markers", () => {
    const body = `
Before first.

[Shapeshift]

Middle content.

[Bestial Trait]

After second.`;
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(5);
    expect(result[0]).toEqual({ type: "markdown", text: "Before first." });
    expect(result[1]).toEqual({ type: "base-ability", id: "shapeshift" });
    expect(result[2]).toEqual({ type: "markdown", text: "Middle content." });
    expect(result[3]).toEqual({ type: "base-ability", id: "bestial-trait" });
    expect(result[4]).toEqual({ type: "markdown", text: "After second." });
  });

  it("handles marker at start of body (no leading text)", () => {
    const body = "[Shapeshift]\nAfter marker only.";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ type: "base-ability", id: "shapeshift" });
    expect(result[1]).toEqual({ type: "markdown", text: "After marker only." });
  });

  it("handles marker at end of body (no trailing text)", () => {
    const body = "Before marker only.\n[Shapeshift]";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      type: "markdown",
      text: "Before marker only.",
    });
    expect(result[1]).toEqual({ type: "base-ability", id: "shapeshift" });
  });

  it("does not match inline brackets that are not on their own line", () => {
    const body =
      "This has [inline] brackets that should not match.\nAnd more text.";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe("markdown");
  });

  it("does not match brackets without alpha start character", () => {
    const body = "[123numeric]\nShould not match as marker.";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe("markdown");
  });

  it("trims whitespace-only segments away", () => {
    const body = "\n\n  \n[Shapeshift]\n  \n\n";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ type: "base-ability", id: "shapeshift" });
  });

  it("preserves markdown formatting in text segments", () => {
    const body =
      "**Bold** and *italic* text.\n\n[Shapeshift]\n\nMore **markdown** here.";
    const result = splitBodyOnMarkers(body);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({
      type: "markdown",
      text: "**Bold** and *italic* text.",
    });
    expect(result[2]).toEqual({
      type: "markdown",
      text: "More **markdown** here.",
    });
  });

  it("handles markers with hyphens in name", () => {
    const body = "[Coalesced-Manifestation]\nBody after.";
    const result = splitBodyOnMarkers(body);
    expect(result[0]).toEqual({
      type: "base-ability",
      id: "coalesced-manifestation",
    });
  });

  it("normalizes apostrophes in marker names to slug separators", () => {
    const result = splitBodyOnMarkers("[Physician's Efficacy]\nBody after.");
    expect(result[0]).toEqual({
      type: "base-ability",
      id: "physician-s-efficacy",
    });
  });

  it("handles markers with digits in name", () => {
    const body = "[Ability 2]\nBody after.";
    const result = splitBodyOnMarkers(body);
    expect(result[0]).toEqual({ type: "base-ability", id: "ability-2" });
  });

  it("handles a legacy marker immediately before an H2", () => {
    const body = "Intro.\n\n[Counter Punch]## Unarmed Combatants\n\nRules.";
    const result = splitBodyOnMarkers(body);
    expect(result).toEqual([
      { type: "markdown", text: "Intro." },
      { type: "base-ability", id: "counter-punch" },
      { type: "markdown", text: "## Unarmed Combatants\n\nRules." },
    ]);
  });
});

describe("renderMarkdownFragment", () => {
  it("converts basic markdown to HTML", async () => {
    const result = await renderMarkdownFragment("**bold** and *italic*");
    expect(result).toContain("<strong>bold</strong>");
    expect(result).toContain("<em>italic</em>");
  });

  it("handles GFM tables", async () => {
    const md = `
| Header 1 | Header 2 |
|----------|----------|
| Cell 1   | Cell 2   |
`;
    const result = await renderMarkdownFragment(md);
    expect(result).toContain("<table>");
    expect(result).toContain("<th>Header 1</th>");
    expect(result).toContain("<td>Cell 1</td>");
  });

  it("handles empty string", async () => {
    const result = await renderMarkdownFragment("");
    // Remark returns empty string for empty input
    expect(result === "").toBe(true);
  });

  it("converts headings and collects h2/h3 slugs when headings option is provided", async () => {
    const headings: FragmentHeading[] = [];
    const result = await renderMarkdownFragment(
      "## Section Title\nContent.\n### Sub Section\n#### Ignored Depth",
      { headings },
    );
    expect(result).toContain('<h2 id="section-title">Section Title</h2>');
    expect(result).toContain('<h3 id="sub-section">Sub Section</h3>');
    expect(headings).toEqual([
      { id: "section-title", label: "Section Title", depth: 2 },
      { id: "sub-section", label: "Sub Section", depth: 3 },
    ]);
  });

  it("converts inline code", async () => {
    const result = await renderMarkdownFragment("Use `const x = 1` here.");
    expect(result).toContain("<code>const x = 1</code>");
  });

  it("passes edition context into remarkEntryLinks for Original vs Ultimate fragments", async () => {
    const md =
      "See [Alteration](@power:sphere:alteration).\n\n**Prerequisites:** Blood sphere (Blood Control).";
    const origHtml = await renderMarkdownFragment(md, { edition: "original" });
    const ultHtml = await renderMarkdownFragment(md, { edition: "ultimate" });

    expect(origHtml).toContain("/power/alteration-sop/");
    expect(origHtml).toContain("/power/blood-tssh/");
    expect(origHtml).toContain("/power/blood-tssh/blood-control-tssh/");
    expect(ultHtml).toContain("/power/alteration/");
    expect(ultHtml).toContain("/power/blood/");
    expect(ultHtml).toContain("/power/blood/blood-control/");
  });
  it("isolates concurrent Promise.all renders with cached frozen processors", async () => {
    const md =
      "## Shared Heading\n\nSee [Alteration](@power:sphere:alteration).";
    const hOrig: FragmentHeading[] = [];
    const hUlt: FragmentHeading[] = [];
    const [origHtml, ultHtml, withHeadings] = await Promise.all([
      renderMarkdownFragment(md, { edition: "original", headings: hOrig }),
      renderMarkdownFragment(md, { edition: "ultimate", headings: hUlt }),
      renderMarkdownWithHeadings(md, { edition: "ultimate" }),
    ]);

    expect(origHtml).toContain("/power/alteration-sop/");
    expect(ultHtml).toContain("/power/alteration/");
    expect(hOrig).toEqual([
      { id: "shared-heading", label: "Shared Heading", depth: 2 },
    ]);
    expect(hUlt).toEqual([
      { id: "shared-heading", label: "Shared Heading", depth: 2 },
    ]);
    expect(withHeadings.headings).toEqual([
      { depth: 2, slug: "shared-heading", text: "Shared Heading" },
    ]);
    expect(withHeadings.html).toContain("/power/alteration/");
  });
});

describe("stripBodySource", () => {
  it("strips a trailing *Source: Book* line", () => {
    expect(stripBodySource("Body text.\n*Source: Spheres of Might*")).toBe(
      "Body text.",
    );
  });

  it("leaves bodies without a source line unchanged", () => {
    expect(stripBodySource("Body text.\nMore text.")).toBe(
      "Body text.\nMore text.",
    );
  });

  it("trims trailing whitespace after stripping", () => {
    expect(stripBodySource("Body text.\n\n*Source: Book*")).toBe("Body text.");
  });

  it("strips standalone bold **Source:** lines and plain inline **Source:** tails", () => {
    expect(stripBodySource("Body text.\n**Source:** PPC:SpyHB")).toBe(
      "Body text.",
    );
    expect(stripBodySource("Body text. **Source:** PPC:SpyHB")).toBe(
      "Body text.",
    );
  });

  it("preserves explicit markdown links inside **Source:** citations", () => {
    const linked =
      "Ability text. **Source:** [Diamond Polished Spheres](https://example.com)";
    expect(stripBodySource(linked)).toBe(linked);
  });
});

describe("renderEmbeddedMarkdownBody", () => {
  it("strips *Source:* lines even when headings have no hierarchy skip", async () => {
    let renderEntryCalls = 0;
    const renderEntry = async () => {
      renderEntryCalls += 1;
      return { Content: () => "raw-content", headings: [] };
    };

    const stripped = await renderEmbeddedMarkdownBody(
      { body: "Ability text.\n\n*Source: Spheres of Might*" },
      renderEntry,
      { minHeadingDepth: 3 },
    );
    expect(renderEntryCalls).toBe(0);
    expect(stripped.Content).toBeNull();
    expect(stripped.bodyHtml).toContain("<p>Ability text.</p>");
    expect(stripped.bodyHtml).not.toContain("Source:");

    const emptyAfterStrip = await renderEmbeddedMarkdownBody(
      { body: "*Source: Spheres of Might*" },
      renderEntry,
      { minHeadingDepth: 3 },
    );
    expect(renderEntryCalls).toBe(0);
    expect(emptyAfterStrip).toEqual({ Content: null });

    const clean = await renderEmbeddedMarkdownBody(
      { body: "Ability text." },
      renderEntry,
      { minHeadingDepth: 3 },
    );
    expect(renderEntryCalls).toBe(1);
    expect(clean.bodyHtml).toBeUndefined();
    expect(clean.Content).not.toBeNull();
  });
});

describe("renderMarkdownWithHeadings", () => {
  it("assigns unique heading ids and collects heading metadata", async () => {
    const md = [
      "### Description",
      "First section.",
      "### Construction Requirements",
      "Second section.",
      "### Description",
      "Repeated heading.",
    ].join("\n\n");

    const { html, headings } = await renderMarkdownWithHeadings(md);
    expect(headings).toEqual([
      { depth: 3, slug: "description", text: "Description" },
      {
        depth: 3,
        slug: "construction-requirements",
        text: "Construction Requirements",
      },
      { depth: 3, slug: "description-1", text: "Description" },
    ]);
    expect(html).toContain('<h3 id="description">Description</h3>');
    expect(html).toContain(
      '<h3 id="construction-requirements">Construction Requirements</h3>',
    );
    expect(html).toContain('<h3 id="description-1">Description</h3>');
  });

  it("excludes headings marked with {.toc-exclude}", async () => {
    const md = "## Visible Heading\n\n## Hidden Heading {.toc-exclude}";
    const { headings } = await renderMarkdownWithHeadings(md);
    expect(headings).toEqual([
      { depth: 2, slug: "visible-heading", text: "Visible Heading" },
    ]);
  });

  it("isolates heading collection across concurrent cached processor calls", async () => {
    const fragA: FragmentHeading[] = [];
    const fragB: FragmentHeading[] = [];

    const [resA, resB, htmlA, htmlB] = await Promise.all([
      renderMarkdownWithHeadings("## Alpha\n\n### Sub A"),
      renderMarkdownWithHeadings("## Beta\n\n### Sub B"),
      renderMarkdownFragment("## Frag One", {
        headings: fragA,
        headingIdPrefix: "entry-a",
      }),
      renderMarkdownFragment("## Frag Two", {
        headings: fragB,
        headingIdPrefix: "entry-b",
      }),
    ]);

    expect(resA.headings).toEqual([
      { depth: 2, slug: "alpha", text: "Alpha" },
      { depth: 3, slug: "sub-a", text: "Sub A" },
    ]);
    expect(resB.headings).toEqual([
      { depth: 2, slug: "beta", text: "Beta" },
      { depth: 3, slug: "sub-b", text: "Sub B" },
    ]);
    expect(htmlA).toContain('id="entry-a--frag-one"');
    expect(htmlB).toContain('id="entry-b--frag-two"');
    expect(fragA).toEqual([
      { id: "entry-a--frag-one", label: "Frag One", depth: 2 },
    ]);
    expect(fragB).toEqual([
      { id: "entry-b--frag-two", label: "Frag Two", depth: 2 },
    ]);
  });
});

describe("renderPrerequisitesHtml", () => {
  it("links sphere and class names in class-trait requires strings", async () => {
    const html = await renderPrerequisitesHtml(
      "Blood sphere, crimson dancer 9",
      { system: "champions" },
    );
    expect(html).not.toMatch(/^<p>/);
    expect(html).not.toContain("Prerequisites:");
    expect(html).toContain("/power/blood/");
    expect(html).toContain("/champions/classes/crimson-dancer/");
    expect(html).toContain(">crimson dancer</a> 9");
  });

  it("preserves non-linkable prerequisites cleanly", async () => {
    const html = await renderPrerequisitesHtml("or Kingking 3rd level", {
      system: "guile",
    });
    expect(html).toContain("/guile/classes/kingking/");
    expect(html).toContain("or <a ");
    expect(html).toContain(">Kingking</a> 3rd level");
  });

  it("does not emit broken /pf1e/classes/ links or strip archetype prefixes", async () => {
    const html = await renderPrerequisitesHtml(
      "Paladin 3rd level, monk 3, Animal Companion class feature, Mechanized brawler 20th level, Arcane scholar 5th level",
      { system: "power" },
    );
    expect(html).not.toContain("/pf1e/classes/");
    expect(html).not.toContain("/classes/scholar/");
    expect(html).toContain("Paladin 3rd level");
    expect(html).toContain("monk 3");
    expect(html).toContain("Mechanized brawler 20th level");
    expect(html).toContain("Arcane scholar 5th level");
  });
});

describe("findBaseAbilityByMarker", () => {
  it("matches exact id first", () => {
    const abilities = [
      { id: "boost", name: "Boost" },
      { id: "drain-apc", name: "Drain" },
    ];
    expect(findBaseAbilityByMarker(abilities, "boost")).toEqual(abilities[0]);
  });

  it("matches collision-suffixed base abilities by marker name", () => {
    const abilities = [
      { id: "drain-apc", name: "Drain" },
      { id: "transfer-apc", name: "Transfer" },
    ];
    expect(findBaseAbilityByMarker(abilities, "drain")).toEqual(abilities[0]);
    expect(findBaseAbilityByMarker(abilities, "transfer")).toEqual(
      abilities[1],
    );
  });
});

describe("remarkStripBodySource", () => {
  it("strips trailing italic Source paragraphs and single-newline Source lines", async () => {
    const processor = unified()
      .use(remarkParse)
      .use(remarkStripBodySource)
      .use(remarkRehype)
      .use(rehypeStringify);
    const blankLine = await processor.process(
      "Body rules.\n\n*Source: Ultimate Spheres of Power*",
    );
    expect(String(blankLine)).toBe("<p>Body rules.</p>");

    const singleNewline = await processor.process(
      "Body rules.\n*Source: Ultimate Spheres of Power*",
    );
    expect(String(singleNewline)).toBe("<p>Body rules.</p>");
  });
});

describe("rehypeSanitizeContent (#268)", () => {
  it("strips executable tags, event handlers, unsafe URLs, and external images", async () => {
    const md = [
      "Safe **rules** text.",
      "<script>alert(1)</script>",
      '<iframe src="https://evil.example"></iframe>',
      "<style>body { display: none; }</style>",
      '<div onclick="alert(1)" onmouseover="alert(2)">Hover</div>',
      '<a href="javascript:alert(1)">Bad JS</a>',
      "[Bad MD](javascript:alert(1))",
      '<img src="https://tracker.example/pixel.png" onerror="alert(1)" />',
      "![tracker](https://tracker.example/pixel.png)",
      '<svg onload="alert(1)"><script>alert(2)</script><use href="https://evil.example/s.svg#x" /></svg>',
    ].join("\n\n");

    const html = await renderMarkdownFragment(md);
    expect(html).toContain("<strong>rules</strong>");
    expect(html).toContain("<div>Hover</div>");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("<style");
    expect(html).not.toContain("display: none");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("onmouseover");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("tracker.example");
    expect(html).not.toContain("onload");
    expect(html).not.toContain("evil.example");
  });

  it("preserves safe rules formatting, heading IDs without clobber prefix, and built-in static SVG icons", async () => {
    const md = [
      "## Safe Section",
      "",
      '<details class="legal-accordion"><summary>License</summary><p class="table-footnote">Note<sup>1</sup> and H<sub>2</sub>O.</p></details>',
      "",
      '<table class="wiki-table"><thead><tr><th>Col</th></tr></thead><tbody><tr><td>Val</td></tr></tbody></table>',
      "",
      '<div class="community-resources-list"><a href="https://example.com" class="resource-card" target="_blank" rel="noopener noreferrer"><span class="resource-icon" aria-hidden="true"><svg class="si" width="15" height="15" aria-hidden="true"><use href="#si-discord" /></svg></span></a></div>',
    ].join("\n");

    const { html, headings } = await renderMarkdownWithHeadings(md);
    expect(headings).toEqual([
      { depth: 2, slug: "safe-section", text: "Safe Section" },
    ]);
    expect(html).toContain('<h2 id="safe-section">Safe Section</h2>');
    expect(html).not.toContain("user-content-");
    expect(html).toContain('<details class="legal-accordion">');
    expect(html).toContain("<summary>License</summary>");
    expect(html).toContain('<p class="table-footnote">Note<sup>1</sup>');
    expect(html).toContain("<sub>2</sub>");
    expect(html).toContain('<table class="wiki-table">');
    expect(html).toContain('<div class="table-scroll">');
    expect(html).toContain(
      '<a href="https://example.com" class="resource-card" target="_blank" rel="noopener noreferrer">',
    );
    expect(html).toContain(
      '<svg class="si" width="15" height="15" aria-hidden="true"><use href="#si-discord"></use></svg>',
    );
  });

  it("prefixes raw HTML id attrs against DOM clobbering, blocks raw SVG paths, blocks protocol-relative URLs, and enforces noopener noreferrer", async () => {
    const md = [
      '<div id="location" name="forms">Safe text</div>',
      '<a href="//evil.example/track">Proto Rel</a>',
      '<a href="\t//evil.example/ctrl">Ctrl Proto Rel</a>',
      '<a href="&#x09;//evil.example/ent">Entity Proto Rel</a>',
      '<a href="/\\evil.example/slash">Backslash Rel</a>',
      '<blockquote cite="//evil.example/quote">Quoted</blockquote>',
      '<a href="https://example.com" target="_blank">Missing Rel</a>',
      '<a href="https://example.com" target="_blank" rel="nofollow noopener">Partial Rel</a>',
      '<svg width="16" height="16"><path d="M0 0h10"/></svg>',
      '<svg class="si" width="15" height="15"><use href="#ui-bookmarklet" /><use href="#ui-link" /></svg>',
    ].join("\n\n");

    const html = await renderMarkdownFragment(md);
    expect(html).toContain('<div id="user-content-location">Safe text</div>');
    expect(html).not.toContain('name="forms"');
    expect(html).not.toContain("evil.example");
    expect(html).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Missing Rel</a>',
    );
    expect(html).toContain(
      '<a href="https://example.com" target="_blank" rel="nofollow noopener noreferrer">Partial Rel</a>',
    );
    expect(html).not.toContain("<path");
    expect(html).toContain('<use href="#ui-bookmarklet"></use>');
    expect(html).toContain('<use href="#ui-link"></use>');
  });

  it("renders community-resources.md using licensed sprite icons with zero raw SVG paths", async () => {
    const md = fs
      .readFileSync(
        path.resolve(
          "sites/spheres/src/content/__built-in__/articles/community-resources.md",
        ),
        "utf8",
      )
      .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    const html = await renderMarkdownFragment(md);
    expect(html).not.toContain("<path");
    expect(html).toContain('<use href="#si-discord"></use>');
    expect(html).toContain('<use href="#ui-bookmarklet"></use>');
    expect(html).toContain('<use href="#ui-link"></use>');
    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
  });
});
