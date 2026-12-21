import { describe, expect, it } from "vitest";
import {
  buildArticlePaths,
  getCanonicalArticleHref,
} from "../../sites/spheres/src/spheres/lib/articleRoutes";
import type {
  ArticleEntry,
  BookMeta,
} from "../../sites/spheres/src/spheres/types";

const bookMeta = new Map<string, BookMeta>([
  [
    "rules-book",
    {
      slug: "rules-book",
      title: "Rules Book",
      publisher: "Publisher",
      publishedDate: "2020-01-01",
    },
  ],
]);

function article(overrides: Partial<ArticleEntry> = {}): ArticleEntry {
  return {
    type: "article",
    id: "rules",
    system: "power",
    name: "Rules",
    sourceBook: "rules-book",
    tags: [],
    ...overrides,
  };
}

describe("buildArticlePaths", () => {
  it("routes system articles under their system namespace", () => {
    const collEntry = { digest: "rules-digest", data: {} };
    const paths = buildArticlePaths(
      [article()],
      new Map([["article:power:rules", collEntry]]),
      bookMeta,
    );

    expect(paths).toEqual([
      {
        params: { system: "power", article: "rules" },
        props: {
          article: article(),
          collEntry,
          book: bookMeta.get("rules-book"),
        },
        cacheKey: "rules-digest",
      },
    ]);
  });

  it("routes systemless articles at the neutral article root", () => {
    const systemless = article({
      id: "about",
      system: undefined,
      name: "About",
    });
    const collEntry = { data: {} };
    const [path] = buildArticlePaths(
      [systemless],
      new Map([["article:_:about", collEntry]]),
      bookMeta,
    );

    expect(path.params).toEqual({ article: "about" });
    expect(path.props.article).toEqual(systemless);
    expect(path.cacheKey).toBeUndefined();
  });

  it("fails instead of silently omitting an article collection entry", () => {
    expect(() => buildArticlePaths([article()], new Map(), bookMeta)).toThrow(
      "Missing collection entry for article: power/rules",
    );
  });
});

function editionBook(
  slug: string,
  edition?: BookMeta["edition"],
): [string, BookMeta] {
  return [
    slug,
    {
      slug,
      title: slug,
      publisher: "Drop Dead Studios",
      publishedDate: "2018-01-01",
      ...(edition ? { edition } : {}),
    },
  ];
}

const editionBooks = new Map<string, BookMeta>([
  editionBook("ultimate-spheres-of-power", "ultimate"),
  editionBook("spheres-of-power", "original"),
  // Mixed/edition-neutral books: the edition lives on Original-only entries.
  editionBook("spheres-of-power-wiki"),
  editionBook("wild-magic"),
]);

function pathsFor(articles: ArticleEntry[]) {
  const collEntries = new Map(
    articles.map((entry) => [
      `article:${entry.system ?? "_"}:${entry.id}`,
      { data: {} },
    ]),
  );
  const paths = buildArticlePaths(articles, collEntries, editionBooks);
  return new Map(paths.map((path) => [path.props.article.id, path.props]));
}

const ultimate = (id: string, overrides: Partial<ArticleEntry> = {}) =>
  article({ id, sourceBook: "ultimate-spheres-of-power", ...overrides });

const original = (
  id: string,
  canonicalId: string,
  overrides: Partial<ArticleEntry> = {},
) => article({ id, canonicalId, sourceBook: "spheres-of-power", ...overrides });

describe("buildArticlePaths edition counterparts", () => {
  it("pairs editions that come from book metadata, in both directions", () => {
    const props = pathsFor([
      ultimate("about-advanced-magic"),
      original("about-advanced-magic-sop", "about-advanced-magic"),
    ]);

    expect(props.get("about-advanced-magic")).toMatchObject({
      edition: {
        currentEdition: "ultimate",
        counterparts: [
          {
            edition: "original",
            label: "Original",
            href: "/power/articles/about-advanced-magic-sop/",
          },
        ],
        hasPolishedCounterpart: false,
      },
    });
    expect(props.get("about-advanced-magic-sop")).toMatchObject({
      edition: {
        currentEdition: "original",
        counterparts: [
          {
            edition: "ultimate",
            label: "Ultimate",
            href: "/power/articles/about-advanced-magic/",
          },
        ],
        hasPolishedCounterpart: false,
      },
    });
  });

  it("pairs an entry-level edition override with its counterpart", () => {
    const props = pathsFor([
      ultimate("wild-magic"),
      original("wild-magic-wm", "wild-magic", {
        sourceBook: "wild-magic",
        edition: "original",
      }),
    ]);

    expect(props.get("wild-magic")?.edition?.counterparts[0]?.href).toBe(
      "/power/articles/wild-magic-wm/",
    );
    expect(props.get("wild-magic-wm")?.edition?.counterparts[0]?.href).toBe(
      "/power/articles/wild-magic/",
    );
  });

  it("links to the canonical alias when the counterpart has one", () => {
    const props = pathsFor([
      ultimate("using-spheres-of-power"),
      original("using-spheres-of-power-sop", "using-spheres-of-power"),
    ]);

    expect(
      props.get("using-spheres-of-power-sop")?.edition?.counterparts[0]?.href,
    ).toBe("/power/using-spheres-of-power/");
  });

  it.each(["might", undefined])(
    "does not pair non-Power articles (system %s)",
    (system) => {
      const props = pathsFor([
        article({ id: "rules", system, edition: "ultimate" }),
        original("rules-sop", "rules", { system, edition: "original" }),
      ]);

      for (const entry of props.values()) {
        expect(entry.edition).toBeUndefined();
      }
    },
  );

  it("does not pair an editionless Power article", () => {
    const props = pathsFor([
      article({ id: "rules", sourceBook: "wild-magic" }),
      original("rules-sop", "rules"),
    ]);

    expect(props.get("rules")?.edition).toBeUndefined();
    // A lone Original article has no counterpart, so it needs no edition UI.
    expect(props.get("rules-sop")?.edition).toBeUndefined();
  });

  it("does not pair a Power article that has only one edition", () => {
    const props = pathsFor([
      ultimate("rituals"),
      original("scrolls-sop", "scrolls"),
      // Same canonical id, same edition: still no opposite edition.
      original("scrolls-sopw", "scrolls", {
        sourceBook: "spheres-of-power-wiki",
        edition: "original",
      }),
    ]);

    for (const entry of props.values()) {
      expect(entry.edition).toBeUndefined();
    }
  });

  it.each([
    [
      "the core book over an unsuffixed id",
      [
        original("ki", "ki", {
          canonicalId: undefined,
          sourceBook: "spheres-of-power-wiki",
          edition: "original",
        }),
        original("ki-sop", "ki"),
      ],
      "ki-sop",
    ],
    [
      "an unsuffixed id over a suffixed one",
      [
        original("ki-a", "ki", {
          sourceBook: "wild-magic",
          edition: "original",
        }),
        original("ki", "ki", {
          canonicalId: undefined,
          sourceBook: "spheres-of-power-wiki",
          edition: "original",
        }),
      ],
      "ki",
    ],
    [
      "id order when nothing else differs",
      [
        original("ki-b", "ki", {
          sourceBook: "spheres-of-power-wiki",
          edition: "original",
        }),
        original("ki-a", "ki", {
          sourceBook: "spheres-of-power-wiki",
          edition: "original",
        }),
      ],
      "ki-a",
    ],
  ])("prefers %s among duplicate counterparts", (_, originals, expected) => {
    const ultimateKi = ultimate("ki-ult", { canonicalId: "ki" });

    for (const order of [originals, [...originals].reverse()]) {
      const props = pathsFor([ultimateKi, ...order]);
      expect(props.get("ki-ult")?.edition?.counterparts[0]?.href).toBe(
        `/power/articles/${expected}/`,
      );
    }
  });

  it("adds the counterpart to the cache key", () => {
    const [path] = buildArticlePaths(
      [ultimate("rules"), original("rules-sop", "rules")],
      new Map([
        ["article:power:rules", { digest: "a" }],
        ["article:power:rules-sop", { digest: "b" }],
      ]),
      editionBooks,
    );

    expect(path.cacheKey).toBe("a:/power/articles/rules-sop/");
  });
});

describe("getCanonicalArticleHref", () => {
  it("returns canonical overrides for aliased Power and systemless built-in articles", () => {
    expect(getCanonicalArticleHref("power", "using-spheres-of-power")).toBe(
      "/power/using-spheres-of-power/",
    );
    expect(getCanonicalArticleHref("power", "how-to-build-spherecaster")).toBe(
      "/power/how-to-build-spherecaster/",
    );
    expect(getCanonicalArticleHref("power", "casting-traditions")).toBe(
      "/power/casting-traditions/",
    );
    expect(getCanonicalArticleHref(undefined, "about")).toBe("/about/");
    expect(getCanonicalArticleHref(undefined, "community-resources")).toBe(
      "/community-resources/",
    );
    expect(getCanonicalArticleHref(undefined, "legal")).toBe("/legal/");
    expect(getCanonicalArticleHref(undefined, "privacy")).toBe("/privacy/");
  });

  it("returns undefined for regular or unaliased systemless articles", () => {
    expect(getCanonicalArticleHref("power", "spellcrafting")).toBeUndefined();
    expect(
      getCanonicalArticleHref("might", "using-spheres-of-might"),
    ).toBeUndefined();
    expect(
      getCanonicalArticleHref(undefined, "unmapped-guide"),
    ).toBeUndefined();
  });
});
