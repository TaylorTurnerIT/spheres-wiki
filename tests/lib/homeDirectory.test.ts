import { describe, expect, it } from "vitest";
import {
  buildHomeTopics,
  formatChangelogDate,
  HOME_ALL_PAGES_HREF,
  HOME_INDEX_BOX,
  HOME_WIKI_BOX,
} from "../../sites/spheres/src/spheres/lib/homeDirectory";
import { TOPIC_META } from "../../sites/spheres/src/spheres/lib/pagesIndex";
import type {
  ArticleEntry,
  BookMeta,
  ClassEntry,
} from "../../sites/spheres/src/spheres/types";

function article(id: string, system: string): ArticleEntry {
  return {
    type: "article",
    id,
    system,
    name: id,
    sourceBook: "core-book",
    tags: [],
  };
}

function prestige(id: string, system: string): ClassEntry {
  return {
    type: "class",
    id,
    system,
    name: id,
    sourceBook: "core-book",
    tags: [],
    isPrestige: true,
  };
}

function maps(articles: ArticleEntry[], classes: ClassEntry[] = []) {
  return {
    articleMap: new Map(articles.map((a) => [`${a.system}:${a.id}`, a])),
    classMap: new Map(classes.map((c) => [`${c.system}:${c.id}`, c])),
    bookMetaMap: new Map<string, BookMeta>([
      [
        "core-book",
        {
          slug: "core-book",
          title: "Core Book",
          publisher: "Test",
          publishedDate: "1970-01-01",
        },
      ],
    ]),
  };
}

describe("buildHomeTopics", () => {
  it("groups articles by topic in TOPIC_META order with per-system deep links", () => {
    const topics = buildHomeTopics(
      maps([
        article("spellcrafting", "might"),
        article("wild-magic-alteration", "power"),
        article("spellzones", "power"),
        article("using-spheres-of-guile", "guile"),
      ]),
    );

    const order = TOPIC_META.map((t) => t.id);
    const ids = topics.map((t) => t.id);
    expect(ids).toEqual(["getting-started", "rules", "wild-magic"]);
    expect(
      [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    ).toEqual(ids);

    const rules = topics.find((t) => t.id === "rules");
    expect(rules?.systems.map((s) => s.system)).toEqual(["power", "might"]);
    expect(rules?.systems.map((s) => s.label)).toEqual(["Power", "Might"]);
    expect(rules?.systems[0].href).toBe("/pages/?system=power&category=rules");
    expect(rules?.href).toBe("/pages/?system=power&category=rules");
  });

  it("omits prestige classes, which the Indexes card links directly", () => {
    const topics = buildHomeTopics(
      maps(
        [article("spellcrafting", "power")],
        [prestige("arcanist", "power")],
      ),
    );
    expect(topics.map((t) => t.id)).toEqual(["rules"]);
  });

  it("returns no topics when there are no live articles", () => {
    expect(buildHomeTopics(maps([]))).toEqual([]);
  });
});

describe("formatChangelogDate", () => {
  it("formats changelog dates in UTC without day shift", () => {
    expect(formatChangelogDate("2026-12-06")).toBe("6 December 2026");
    expect(formatChangelogDate("2026-01-01")).toBe("1 January 2026");
  });
});

describe("home directory links", () => {
  it("never repeats a destination across the home directory cards", () => {
    const hrefs = [HOME_INDEX_BOX, HOME_WIKI_BOX].flatMap((box) => [
      ...box.links.map((link) => link.href),
      box.cta.href,
    ]);
    hrefs.push(HOME_ALL_PAGES_HREF);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("uses base-relative internal paths for url()", () => {
    for (const box of [HOME_INDEX_BOX, HOME_WIKI_BOX]) {
      for (const link of [...box.links, box.cta]) {
        expect(link.href).toMatch(/^\/[a-z-]+\/$/);
      }
    }
  });

  it("includes Magic Items in the Indexes card", () => {
    expect(HOME_INDEX_BOX.links).toContainEqual({
      label: "Magic Items",
      description: "Enchanted gear & implements",
      href: "/magic-items/",
      icon: "magic-items",
    });
  });
});
