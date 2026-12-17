import rehypeScopeSubentryHeadingIds from "@spheres-wiki/core/lib/rehypeScopeSubentryHeadingIds";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";

async function renderWithFile(
  markdown: string,
  filePath: string | URL,
): Promise<string> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkRehype)
    .use(rehypeScopeSubentryHeadingIds)
    .use(rehypeStringify);

  const file = { value: markdown, path: filePath } as any;
  const result = await processor.process(file);
  return String(result);
}

describe("rehypeScopeSubentryHeadingIds", () => {
  it("scopes and deduplicates headings inside class-traits files", async () => {
    const md = [
      "###### Strife Benefit",
      "",
      "First benefit.",
      "",
      "###### Strife Benefit",
      "",
      "Second benefit.",
      "",
      "###### Strife Mastery (Su)",
      "",
      "Mastery text.",
    ].join("\n");

    const html = await renderWithFile(
      md,
      "/repo/src/content/legends-of-the-spheres/champions/class-traits/dissident/dissident-light-and-darkness.md",
    );

    expect(html).toContain('id="dissident-light-and-darkness--strife-benefit"');
    expect(html).toContain(
      'id="dissident-light-and-darkness--strife-benefit-1"',
    );
    expect(html).toContain(
      'id="dissident-light-and-darkness--strife-mastery-su"',
    );
  });

  it("scopes headings across archetype-features, class-features, feats, and talents", async () => {
    const cases: [string, string][] = [
      [
        "src/content/book/power/archetype-features/frostweaver/frostweaver-new-feats.md",
        "frostweaver-new-feats--extra-frost-motes",
      ],
      [
        "src/content/book/power/class-features/armorist/armorist-arsenal.md",
        "armorist-arsenal--extra-frost-motes",
      ],
      [
        "src/content/book/power/feats/weather/tornado-companion.md",
        "tornado-companion--extra-frost-motes",
      ],
      [
        "src/content/book/power/spheres/creation/talents/alter.md",
        "alter--extra-frost-motes",
      ],
    ];

    for (const [path, expectedId] of cases) {
      const html = await renderWithFile("##### Extra Frost Motes", path);
      expect(html).toContain(`id="${expectedId}"`);
    }
  });

  it("leaves articles, spheres, classes, and archetypes untouched", async () => {
    const nonSubentryPaths = [
      "src/content/book/power/articles/armor.md",
      "src/content/book/power/spheres/creation/creation.md",
      "src/content/book/power/classes/armorist.md",
      "src/content/book/power/archetypes/frostweaver.md",
    ];

    for (const path of nonSubentryPaths) {
      const html = await renderWithFile("## Anti-Ballistic", path);
      expect(html).not.toContain('id="');
    }
  });

  it("preserves explicit heading ids and handles file:// URL paths", () => {
    const processor = unified()
      .use(rehypeScopeSubentryHeadingIds)
      .use(rehypeStringify);

    const tree: any = {
      type: "root",
      children: [
        {
          type: "element",
          tagName: "h4",
          properties: { id: "custom-anchor" },
          children: [{ type: "text", value: "Custom Anchor" }],
        },
        {
          type: "element",
          tagName: "h5",
          properties: {},
          children: [{ type: "text", value: "Apotheosis" }],
        },
      ],
    };

    const urlPath = new URL(
      "file:///repo/src/content/book/champions/class-traits/reaper/reaper-cult-of-the-grim.md",
    );
    const out = processor.runSync(tree, { path: urlPath } as any);
    const html = String(processor.stringify(out as any));

    expect(html).toContain('id="custom-anchor"');
    expect(html).toContain('id="reaper-cult-of-the-grim--apotheosis"');
  });
});
