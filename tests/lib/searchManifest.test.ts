import { afterEach, describe, expect, it, vi } from "vitest";
import * as entryStore from "../../src/spheres/entryStore";
import { buildSearchManifest } from "../../src/spheres/lib/searchManifest";
import type { ArticleEntry, BookMeta } from "../../src/spheres/types";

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
    vi.stubEnv("BASE_URL", "/");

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

    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: powerBook.slug,
          publishedDate: powerBook.publishedDate,
          sourceBookTitle: powerBook.title,
          entries: articles,
        },
      ],
      { bookMetaMap: new Map([[powerBook.slug, powerBook]]) },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const manifest = await buildSearchManifest();
    const urlsByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.url]),
    );

    expect(urlsByTitle.get("Casting Traditions")).toBe(
      "/power/casting-traditions/",
    );
    expect(urlsByTitle.get("Using Spheres of Power")).toBe(
      "/power/using-spheres-of-power/",
    );
    expect(urlsByTitle.get("How to Build a Spherecaster")).toBe(
      "/power/how-to-build-spherecaster/",
    );
    expect(urlsByTitle.get("Wild Magic")).toBe("/power/articles/wild-magic/");
    expect(urlsByTitle.get("Glossary")).toBe("/articles/glossary/");
  });

  it("emits standalone detail URLs for Power drawbacks, boons, and traditions", async () => {
    vi.stubEnv("BASE_URL", "/");

    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: powerBook.slug,
          publishedDate: powerBook.publishedDate,
          sourceBookTitle: powerBook.title,
          entries: [
            {
              type: "drawback",
              id: "somatic-casting",
              name: "Somatic Casting",
              system: "power",
              drawbackKind: "general",
              drawbackValue: 1,
              sourceBook: powerBook.slug,
              tags: [],
            },
            {
              type: "boon",
              id: "easy-focus",
              name: "Easy Focus",
              system: "power",
              boonCost: 1,
              sourceBook: powerBook.slug,
              tags: [],
            },
            {
              type: "tradition",
              id: "traditional-magic",
              name: "Traditional Magic",
              system: "power",
              traditionKind: "standard",
              cam: { mode: "fixed", abilities: ["int"] },
              drawbacks: [{ id: "somatic-casting" }],
              boons: [{ id: "easy-focus" }],
              sourceBook: powerBook.slug,
              tags: [],
            },
          ] as any,
        },
      ],
      { bookMetaMap: new Map([[powerBook.slug, powerBook]]) },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const manifest = await buildSearchManifest();
    const urlsByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.url]),
    );

    expect(urlsByTitle.get("Somatic Casting")).toBe(
      "/power/casting-traditions/drawbacks/somatic-casting/",
    );
    expect(urlsByTitle.get("Easy Focus")).toBe(
      "/power/casting-traditions/boons/easy-focus/",
    );
    expect(urlsByTitle.get("Traditional Magic")).toBe(
      "/power/casting-traditions/traditions/traditional-magic/",
    );
  });

  it("emits edition provenance only for Power entries and not Champions entries from the same book", async () => {
    vi.stubEnv("BASE_URL", "/");

    const usopBook: BookMeta = {
      ...powerBook,
      edition: "ultimate",
    };
    const origBook: BookMeta = {
      slug: "spheres-of-power",
      title: "Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original",
    };

    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: usopBook.slug,
          publishedDate: usopBook.publishedDate,
          sourceBookTitle: usopBook.title,
          edition: usopBook.edition,
          entries: [
            {
              type: "feat",
              id: "power-ult-feat",
              name: "Power Ultimate Feat",
              system: "power",
              sourceBook: usopBook.slug,
              tags: [],
            },
            {
              type: "feat",
              id: "champ-usop-feat",
              name: "Champions USoP Feat",
              system: "champions",
              sourceBook: usopBook.slug,
              tags: [],
            },
          ],
        },
        {
          slug: origBook.slug,
          publishedDate: origBook.publishedDate,
          sourceBookTitle: origBook.title,
          edition: origBook.edition,
          entries: [
            {
              type: "feat",
              id: "power-orig-feat",
              name: "Power Original Feat",
              system: "power",
              sourceBook: origBook.slug,
              tags: [],
            },
          ],
        },
      ],
      {
        bookMetaMap: new Map([
          [usopBook.slug, usopBook],
          [origBook.slug, origBook],
        ]),
      },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const manifest = await buildSearchManifest();
    const provByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.provenance]),
    );

    expect(provByTitle.get("Power Ultimate Feat")).toBe(
      "pub:drop-dead-studios edition:ultimate",
    );
    expect(provByTitle.get("Power Original Feat")).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(provByTitle.get("Champions USoP Feat")).toBe(
      "pub:drop-dead-studios",
    );
  });
});
