import fs from "node:fs";
import path from "node:path";
import { resolvePatchBookTitles } from "@spheres-wiki/core/lib/bookCuration";
import rehypeNormalizeHeadings, {
  hasHeadingHierarchySkip,
} from "@spheres-wiki/core/lib/rehypeNormalizeHeadings";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import {
  renderEmbeddedMarkdownBody,
  renderEntryDetailBody,
  renderMarkdownFragment,
  renderMarkdownWithHeadings,
} from "@/spheres/lib/renderBody";

const ROOT = process.cwd();

async function normalizeMarkdownToHtml(
  markdown: string,
  options: Parameters<typeof rehypeNormalizeHeadings>[0] = { minDepth: 2 },
): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeNormalizeHeadings, options)
    .use(rehypeStringify)
    .process(markdown);
  return String(file);
}

describe("hasHeadingHierarchySkip", () => {
  it("flags sequences that start deeper than minDepth or jump by more than one level", () => {
    expect(hasHeadingHierarchySkip([], 2)).toBe(false);
    expect(hasHeadingHierarchySkip([{ depth: 2 }, { depth: 3 }], 2)).toBe(
      false,
    );
    expect(hasHeadingHierarchySkip([{ depth: 3 }], 2)).toBe(true);
    expect(hasHeadingHierarchySkip([{ depth: 2 }, { depth: 4 }], 2)).toBe(true);
    expect(hasHeadingHierarchySkip([{ depth: 2 }], 3)).toBe(true);
    expect(hasHeadingHierarchySkip([{ depth: 3 }, { depth: 4 }], 3)).toBe(
      false,
    );
  });
});

describe("rehypeNormalizeHeadings", () => {
  it("normalizes skipped top-level and nested headings while preserving visual scale classes", async () => {
    const html = await normalizeMarkdownToHtml(
      "#### Intro\n\n##### Details\n\n## Second\n\n#### Deep Child\n",
      { minDepth: 2 },
    );

    expect(html).toContain('<h2 class="prose-heading-as-h4">Intro</h2>');
    expect(html).toContain('<h3 class="prose-heading-as-h5">Details</h3>');
    expect(html).toContain("<h2>Second</h2>");
    expect(html).toContain('<h3 class="prose-heading-as-h4">Deep Child</h3>');
  });

  it("can disable visual size preservation classes when requested", async () => {
    const html = await normalizeMarkdownToHtml("#### Intro\n", {
      minDepth: 2,
      preserveVisualSize: false,
    });
    expect(html).toBe("<h2>Intro</h2>");
  });
});

describe("Spheres Markdown heading normalization helpers", () => {
  it("normalizes detail bodies when minHeadingDepth is set and preserves heading slugs", async () => {
    const fakeRenderEntry = async () => ({
      Content: () => null,
      headings: [
        { depth: 3, slug: "description", text: "Description" },
        {
          depth: 3,
          slug: "construction-requirements",
          text: "Construction Requirements",
        },
      ],
    });

    const result = await renderEntryDetailBody(
      {
        body: "### Description\n\nItem text.\n\n### Construction Requirements\n\nCost 100 gp.",
      },
      fakeRenderEntry,
      { minHeadingDepth: 2 },
    );

    expect(hasHeadingHierarchySkip(result.headings, 2)).toBe(false);
    expect(result.headings.map((h) => h.depth)).toEqual([2, 2]);
    expect(result.bodyHtml).toContain(
      '<h2 class="prose-heading-as-h3" id="description">Description</h2>',
    );
  });

  it("normalizes heading depths in renderMarkdownWithHeadings, renderMarkdownFragment, and renderEmbeddedMarkdownBody", async () => {
    const withHeadings = await renderMarkdownWithHeadings(
      "### Shared Rules\n\n##### Sub-rule\n",
      { minHeadingDepth: 3 },
    );

    expect(hasHeadingHierarchySkip(withHeadings.headings, 3)).toBe(false);
    expect(withHeadings.headings.map((h) => h.depth)).toEqual([3, 4]);
    expect(withHeadings.html).toContain("prose-heading-as-h5");

    const embedded = await renderEmbeddedMarkdownBody(
      { body: "### Augment\n\n##### Extra\n" },
      async () => ({
        Content: () => null,
        headings: [
          { depth: 3, slug: "augment", text: "Augment" },
          { depth: 5, slug: "extra", text: "Extra" },
        ],
      }),
      { minHeadingDepth: 4, headingIdPrefix: "talent-a" },
    );
    expect(embedded.bodyHtml).toContain(
      '<h4 class="prose-heading-as-h3" id="talent-a--augment">Augment</h4>',
    );
    expect(embedded.bodyHtml).toContain('<h5 id="talent-a--extra">Extra</h5>');

    const frag = await renderMarkdownFragment("#### Note\n", {
      minHeadingDepth: 3,
      headingIdPrefix: "base-shape",
    });
    expect(frag).toContain(
      '<h3 class="prose-heading-as-h4" id="base-shape--note">Note</h3>',
    );
  });
});

describe("resolvePatchBookTitles", () => {
  it("resolves unique titles and falls back to slugs for unknown books", () => {
    const bookMetaMap = new Map([
      ["book-a", { title: "Book Alpha" }],
      ["book-b", { title: "Book Beta" }],
    ]);

    expect(
      resolvePatchBookTitles(["book-a", "book-a", "unknown-book"], bookMetaMap),
    ).toEqual(["Book Alpha", "unknown-book"]);
    expect(resolvePatchBookTitles(undefined, bookMetaMap)).toEqual([]);
  });
});

describe("Legacy external link hygiene", () => {
  it("has no legacy.drivethrurpg.com links in _book.yaml files", () => {
    const contentDir = path.join(ROOT, "sites/spheres/src/content");
    const offenders: string[] = [];
    for (const entry of fs.readdirSync(contentDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const yamlPath = path.join(contentDir, entry.name, "_book.yaml");
      if (!fs.existsSync(yamlPath)) continue;
      const raw = fs.readFileSync(yamlPath, "utf-8");
      if (raw.includes("legacy.drivethrurpg.com")) {
        offenders.push(entry.name);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("uses HTTPS for upgraded non-OGL links in legal.md", () => {
    const legal = fs.readFileSync(
      path.join(
        ROOT,
        "sites/spheres/src/content/__built-in__/articles/legal.md",
      ),
      "utf-8",
    );
    expect(legal).toContain("https://lorcblog.blogspot.com");
    expect(legal).toContain("https://delapouite.com");
    expect(legal).toContain("https://thenounproject.com");
    expect(legal).not.toContain("http://lorcblog.blogspot.com");
    expect(legal).not.toContain("http://delapouite.com");
    expect(legal).not.toContain("http://thenounproject.com");
  });
});
