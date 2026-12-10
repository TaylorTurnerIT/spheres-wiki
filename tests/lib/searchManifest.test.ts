import { afterEach, describe, expect, it, vi } from "vitest";
import * as resolution from "../../src/lib/resolveEntries";
import { buildSearchManifest } from "../../src/lib/searchManifest";
import type { ArticleEntry, BookMeta } from "../../src/lib/types";

const powerBook: BookMeta = {
  slug: "ultimate-spheres-of-power",
  title: "Ultimate Spheres of Power",
  publisher: "Drop Dead Studios",
  publishedDate: "2020-01-01",
};

function makeArticle(id: string, name: string, system?: string): ArticleEntry {
  return {
    type: "article",
    id,
    name,
    system,
    sourceBook: powerBook.slug,
    tags: [],
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("buildSearchManifest article URLs", () => {
  it("uses canonical routes for authored power articles and generic routes for other articles", async () => {
    vi.stubEnv("BASE_URL", "/spheres-wiki/");

    const articles: ArticleEntry[] = [
      makeArticle("casting-traditions", "Casting Traditions", "power"),
      makeArticle("using-spheres-of-power", "Using Spheres of Power", "power"),
      makeArticle(
        "how-to-build-spherecaster",
        "How to Build a Spherecaster",
        "power",
      ),
      makeArticle("wild-magic", "Wild Magic", "power"),
      makeArticle("glossary", "Glossary"),
    ];

    const maps = resolution.buildResolvedMaps([
      {
        slug: powerBook.slug,
        publishedDate: powerBook.publishedDate,
        sourceBookTitle: powerBook.title,
        entries: articles,
      },
    ]);
    maps.bookMetaMap.set(powerBook.slug, powerBook);
    vi.spyOn(resolution, "resolveEntries").mockResolvedValue(maps);

    const manifest = await buildSearchManifest();
    const urlsByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.url]),
    );

    expect(urlsByTitle.get("Casting Traditions")).toBe(
      "/spheres-wiki/power/casting-traditions/",
    );
    expect(urlsByTitle.get("Using Spheres of Power")).toBe(
      "/spheres-wiki/power/using-spheres-of-power/",
    );
    expect(urlsByTitle.get("How to Build a Spherecaster")).toBe(
      "/spheres-wiki/power/how-to-build-spherecaster/",
    );
    expect(urlsByTitle.get("Wild Magic")).toBe(
      "/spheres-wiki/power/articles/wild-magic/",
    );
    expect(urlsByTitle.get("Glossary")).toBe(
      "/spheres-wiki/articles/glossary/",
    );
  });
});
