import { describe, expect, it } from "vitest";
import { contentEntryKey } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import {
  buildPagesBrowseRows,
  pagesSystemOptions,
  pagesTopicOptions,
} from "../../sites/spheres/src/spheres/lib/pagesBrowse";
import type {
  ArticleEntry,
  BookMeta,
  ClassEntry,
} from "../../sites/spheres/src/spheres/types";

const coreBook: BookMeta = {
  slug: "core-book",
  title: "Core Book",
  publisher: "Drop Dead Studios",
  publishedDate: "2020-01-01",
};

function makeArticle(id: string, system: string, name: string): ArticleEntry {
  return {
    type: "article",
    id,
    system,
    name,
    sourceBook: "core-book",
    tags: [],
  };
}

function makePrestige(
  id: string,
  system: string,
  name: string,
  description?: string,
): ClassEntry {
  return {
    type: "class",
    id,
    system,
    name,
    sourceBook: "core-book",
    tags: ["prestige"],
    isPrestige: true,
    description,
  };
}

describe("pagesBrowse", () => {
  const maps = {
    articleMap: new Map<string, ArticleEntry>([
      [
        "power:spellcrafting",
        makeArticle("spellcrafting", "power", "Spellcrafting"),
      ],
      [
        "might:using-spheres-of-might",
        makeArticle(
          "using-spheres-of-might",
          "might",
          "Using Spheres of Might",
        ),
      ],
    ]),
    classMap: new Map<string, ClassEntry>([
      [
        "power:bokor",
        makePrestige("bokor", "power", "Bokor", "Vancian and sphere hybrid."),
      ],
    ]),
    bookMetaMap: new Map<string, BookMeta>([["core-book", coreBook]]),
  };

  const collEntriesMap = new Map<string, { body?: string }>([
    [
      contentEntryKey("article", "power", "spellcrafting"),
      { body: "Combine spheres into custom effects." },
    ],
    [
      contentEntryKey("article", "might", "using-spheres-of-might"),
      { body: "Overview of martial talents." },
    ],
  ]);

  it("builds sorted BrowseRow[] for live articles and prestige classes with summaries", () => {
    const rows = buildPagesBrowseRows(maps, collEntriesMap);
    expect(rows.map((r) => r.name)).toEqual([
      "Bokor",
      "Spellcrafting",
      "Using Spheres of Might",
    ]);

    const bokor = rows[0];
    expect(bokor?.category).toBe("prestige-classes");
    expect(bokor?.cells).toEqual({
      topic: "Prestige Class",
      sourceBook: "Core Book",
    });
    expect(bokor?.summary).toBe("Vancian and sphere hybrid.");

    const spellcrafting = rows[1];
    expect(spellcrafting?.category).toBe("rules");
    expect(spellcrafting?.cells).toEqual({
      topic: "Rules & Subsystems",
      sourceBook: "Core Book",
    });
    expect(spellcrafting?.summary).toBe("Combine spheres into custom effects.");
  });

  it("orders topic options by TOPIC_META and system options by SYSTEMS registry", () => {
    const rows = buildPagesBrowseRows(maps, collEntriesMap);
    expect(pagesTopicOptions(rows).map((o) => o.value)).toEqual([
      "getting-started",
      "rules",
      "prestige-classes",
    ]);
    expect(pagesSystemOptions(rows).map((o) => o.value)).toEqual([
      "power",
      "might",
    ]);
  });
});
