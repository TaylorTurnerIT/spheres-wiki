import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLayeredCss } from "./readLayeredCss";

const rootDir = path.resolve(__dirname, "../../");
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), "utf8");

describe("ArticleTOC rename", () => {
  it("LocalToc.astro no longer exists", () => {
    expect(
      fs.existsSync(
        path.join(rootDir, "sites/spheres/src/components/LocalToc.astro"),
      ),
    ).toBe(false);
  });

  it("ArticleTOC.astro exists and uses the .article-toc class", () => {
    const content = read("packages/core/src/components/ArticleTOC.astro");
    expect(content).toContain("article-toc");
    expect(content).not.toContain("local-toc");
  });

  it("articleTocClient.ts uses ARTICLE_TOC_REINIT_EVENT without window.reinitArticleToc", () => {
    const content = read("packages/core/src/lib/articleTocClient.ts");
    expect(content).toContain("ARTICLE_TOC_REINIT_EVENT");
    expect(content).not.toContain("window as any");
    expect(content).not.toContain("reinitArticleToc");
    expect(content).not.toContain("reinitLocalToc");
  });

  it("ArticleTocNode.astro recursively imports itself to render nested children", () => {
    const content = read("packages/core/src/components/ArticleTocNode.astro");
    expect(content).toContain(
      "import ArticleTocNode from './ArticleTocNode.astro'",
    );
  });

  it("layered styles no longer reference .local-toc", () => {
    const content = readLayeredCss();
    expect(content).not.toContain(".local-toc");
  });

  it("TabbedContent.astro uses the shared buildTocTree and ArticleTOC, not the old per-tab depth-2/3 loop", () => {
    const content = read("packages/core/src/components/TabbedContent.astro");
    expect(content).toContain("import { buildTocTree");
    expect(content).toContain("<ArticleTOC");
    expect(content).not.toContain("LocalToc");
    expect(content).not.toContain("h.depth === 2");
    expect(content).not.toContain("reinitLocalToc");
  });

  it("ArticlePage.astro accepts headings/showToc props and auto-renders ArticleTOC into the sidebar", () => {
    const content = read("packages/core/src/layouts/ArticlePage.astro");
    expect(content).toContain("headings?: RenderedHeading[]");
    expect(content).toContain("showToc?: boolean");
    expect(content).toContain("buildTocTree");
    expect(content).toContain("<ArticleTOC");
    expect(content).toContain("tocItems.length >= 2");
    expect(content).toContain(
      "(tocItems.length === 1 && tocItems[0].children.length > 0)",
    );
  });

  it("BuiltInArticlePage renders articles with headings passed through to ArticlePage", () => {
    const content = read(
      "sites/spheres/src/spheres/components/BuiltInArticlePage.astro",
    );
    expect(content).toContain(
      "const { Content, headings } = await render(entry);",
    );
    expect(content).toContain(
      "const allHeadings = [...headings, ...extraHeadings];",
    );
    expect(content).toContain("headings={allHeadings}");
    expect(content).toContain("<ArticlePage");
  });

  it("all 6 non-tab article pages use the shared built-in article helper", () => {
    const pages = [
      "sites/spheres/src/pages/about/index.astro",
      "sites/spheres/src/pages/legal/index.astro",
      "sites/spheres/src/pages/privacy/index.astro",
      "sites/spheres/src/pages/community-resources/index.astro",
      "sites/spheres/src/pages/power/using-spheres-of-power/index.astro",
      "sites/spheres/src/pages/power/how-to-build-spherecaster/index.astro",
    ];
    for (const page of pages) {
      const content = read(page);
      expect(content).toContain("BuiltInArticlePage");
      expect(content).not.toContain("await getCollection(");
      expect(content).not.toContain("await render(entry)");
    }
  });

  it("TableOfContents.astro ignores .article-toc so View Transitions never collapse article TOC sub-lists", () => {
    const content = read("packages/core/src/components/TableOfContents.astro");
    expect(content).toContain(".toc:not(.article-toc)");
    expect(content).not.toContain("querySelector<HTMLElement>('.toc')");
  });
});
