import fs from "node:fs";
import path from "node:path";
import rehypeNoteCallouts from "@spheres-wiki/core/lib/rehypeNoteCallouts";
import rehypeSanitizeContent from "@spheres-wiki/core/lib/rehypeSanitizeContent";
import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";

async function renderMd(markdown: string): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitizeContent)
    .use(rehypeNoteCallouts)
    .use(rehypeStringify)
    .process(markdown);
  return String(file);
}

describe("rehypeNoteCallouts", () => {
  it("transforms Author's Note paragraphs into author callouts with #ui-feather", async () => {
    const html = await renderMd(
      "**Author's Note:** Casting modifier is added separately, not at 1.5x.",
    );
    expect(html).toContain('class="note-callout note-callout--author"');
    expect(html).toContain('<use href="#ui-feather"></use>');
    expect(html).toContain(
      '<span class="note-callout-label">Author\'s Note</span>',
    );
    expect(html).toContain(
      "<p>Casting modifier is added separately, not at 1.5x.</p>",
    );
    expect(html).not.toContain("<strong>Author");
  });

  it("transforms Wiki Note paragraphs into wiki callouts with #ui-bookmarklet", async () => {
    const html = await renderMd(
      "**Wiki Note:** Treat [Restricted Enhancement](/power/casting-traditions/drawbacks/restricted-enhancement-sop/) as unchanged.",
    );
    expect(html).toContain('class="note-callout note-callout--wiki"');
    expect(html).toContain('<use href="#ui-bookmarklet"></use>');
    expect(html).toContain('<span class="note-callout-label">Wiki Note</span>');
    expect(html).toContain(
      'href="/power/casting-traditions/drawbacks/restricted-enhancement-sop/"',
    );
  });

  it("handles curly apostrophes, missing apostrophes, external colons, italic, and plain prefixes", async () => {
    const cases = [
      ["**Author’s Note:** Curly apostrophe.", "note-callout--author"],
      ["**Authors Note:** Missing apostrophe.", "note-callout--author"],
      ["**Author's Note**: Colon outside bold.", "note-callout--author"],
      ["*Author's Note:* Italic label.", "note-callout--author"],
      ["*Wiki Note:* Italic wiki label.", "note-callout--wiki"],
      ["Wiki Note: Plain text wiki note.", "note-callout--wiki"],
      ["*Wiki Note: Entire paragraph italicized.*", "note-callout--wiki"],
    ] as const;

    for (const [md, expectedClass] of cases) {
      const html = await renderMd(md);
      expect(html).toContain(expectedClass);
      expect(html).not.toMatch(/<p>\s*:/);
    }
  });

  it("upgrades blockquotes starting with a note without double-wrapping and preserves qualifiers", async () => {
    const html = await renderMd(
      "> **Author's Note (Deprecated Sphere):** First paragraph.\n>\n> Second paragraph.",
    );
    expect(html).not.toContain("<blockquote>");
    expect(html).toContain('class="note-callout note-callout--author"');
    expect(html).toContain(
      '<span class="note-callout-label">Author\'s Note — Deprecated Sphere</span>',
    );
    expect(html).toContain("<p>First paragraph.</p>");
    expect(html).toContain("<p>Second paragraph.</p>");
  });

  it("preserves dash qualifiers in Author's Note headers", async () => {
    const html = await renderMd(
      "**Author's Note - Confusion Out of Combat:** Roll normally.",
    );
    expect(html).toContain(
      '<span class="note-callout-label">Author\'s Note — Confusion Out of Combat</span>',
    );
    expect(html).toContain("<p>Roll normally.</p>");
  });

  it("does not convert normal prose mentioning notes without a leading colon prefix", async () => {
    const html = await renderMd(
      "The author's note in the sidebar explains how this feat works.\n\nA wiki note was added later.",
    );
    expect(html).not.toContain("note-callout");
  });

  it("does not convert or mutate label-only note paragraphs or blockquotes", async () => {
    const labelOnlyCases = [
      "**Author's Note:**",
      "**Wiki Note:**   ",
      "> **Author's Note:**",
      "> **Wiki Note:**",
    ];

    for (const md of labelOnlyCases) {
      const html = await renderMd(md);
      expect(html).not.toContain("note-callout");
      expect(html).not.toContain("<p></p>");
      expect(html).toMatch(/<strong>(?:Author's|Wiki) Note:<\/strong>/);
    }
  });

  it("renders real repository content entries cleanly (V67)", async () => {
    const root = process.cwd();
    const primalBlast = fs.readFileSync(
      path.join(
        root,
        "sites/spheres/src/content/ultimate-spheres-of-power/power/feats/nature/primal-blast.md",
      ),
      "utf8",
    );
    const nomadShamans = fs.readFileSync(
      path.join(
        root,
        "sites/spheres/src/content/ultimate-spheres-of-power/power/casting-traditions/traditions/custom/nomad-shamans.md",
      ),
      "utf8",
    );
    const pilotSphere = fs.readFileSync(
      path.join(
        root,
        "sites/spheres/src/content/arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/pilot.md",
      ),
      "utf8",
    );

    const stripFrontmatter = (s: string) =>
      s.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");

    const primalHtml = await renderMd(stripFrontmatter(primalBlast));
    expect(primalHtml).toContain("note-callout--author");
    expect(primalHtml).toContain("#ui-feather");

    const nomadHtml = await renderMd(stripFrontmatter(nomadShamans));
    expect(nomadHtml).toContain("note-callout--wiki");
    expect(nomadHtml).toContain("#ui-bookmarklet");

    const pilotHtml = await renderMd(stripFrontmatter(pilotSphere));
    expect(pilotHtml).toContain("Author's Note — Deprecated Sphere");
    expect(pilotHtml).toContain("note-callout--wiki");
  });
});
