import fs from "node:fs";
import path from "node:path";
import {
  buildFavoredClassBonusIndex,
  type FcbArticle,
  isFcbArticle,
  parseFcbBody,
} from "@spheres-wiki/pf1e/lib/favoredClassBonuses";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization";
import type {
  AnyEntry,
  ArticleEntry,
  BookMeta,
  ClassEntry,
} from "../../sites/spheres/src/spheres/types";

const contentRoot = path.resolve("sites/spheres/src/content");

/** Every class and article of the real content, with raw article bodies. */
function loadContent() {
  const bodies = new Map<string, string>();
  const bookMetaMap = new Map<string, BookMeta>();
  const books: Parameters<typeof buildSpheresEntryStore>[0][number][] = [];
  for (const slug of fs.readdirSync(contentRoot)) {
    const bookFile = path.join(contentRoot, slug, "_book.yaml");
    if (!fs.existsSync(bookFile)) continue;
    const meta = parseYaml(fs.readFileSync(bookFile, "utf8"));
    bookMetaMap.set(slug, { slug, ...meta });
    const files = fs.globSync("*/{classes,articles}/*.md", {
      cwd: path.join(contentRoot, slug),
    });
    const entries = files.sort().map((file) => {
      const text = fs.readFileSync(path.join(contentRoot, slug, file), "utf8");
      const [, frontmatter, ...body] = text.split(/^---\r?$/m);
      const entry = {
        ...normalizeEntryData(parseYaml(frontmatter), file),
        sourceBook: slug,
      } as AnyEntry;
      bodies.set(`${slug}/${entry.type}/${entry.id}`, body.join("---"));
      return entry;
    });
    books.push({ ...meta, slug, sourceBookTitle: meta.title, entries });
  }
  const store = buildSpheresEntryStore(books);
  const articles = [...store.values<ArticleEntry>("article")]
    .filter(isFcbArticle)
    .map(
      (article): FcbArticle => ({
        article,
        body:
          bodies.get(
            `${article.sourceBook}/article/${article.canonicalId ?? article.id}`,
          ) ?? "",
      }),
    );
  return {
    articles,
    classes: [...store.values<ClassEntry>("class")],
    bookMetaMap,
  };
}

const content = loadContent();
const index = buildFavoredClassBonusIndex(
  content.articles,
  content.classes,
  content.bookMetaMap,
);
const allRows = [...index.values()].flat();

function rowsOf(classKey: string) {
  return (index.get(classKey) ?? []).flatMap((source) => source.rows);
}

/** Body lines that can hold a bonus: no blanks, headings, rules or lead-ins. */
function contentLines(body: string): string[] {
  return body
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line !== "" &&
        !line.startsWith("#") &&
        line !== "---" &&
        !line.endsWith("choose the following:") &&
        !line.endsWith("choose from the following:"),
    );
}

describe("favored class bonuses in the real content", () => {
  it("reads every FCB article", () => {
    const files = fs.globSync("*/*/articles/*-fcbs.md", { cwd: contentRoot });
    const site = files.filter((file) => !file.includes("/akashic/"));
    expect(content.articles).toHaveLength(site.length);
    expect(content.articles.every((fcb) => fcb.body.trim() !== "")).toBe(true);
  });

  it("puts every bonus line of every article into a class table", () => {
    for (const { article, body } of content.articles) {
      const bonuses = allRows
        .filter((source) => source.article === article)
        .flatMap((source) => source.rows.map((row) => row.bonus));
      const lines = contentLines(body);
      const unmatched = lines.filter(
        (line) => !bonuses.some((bonus) => line.endsWith(bonus)),
      );
      // Only introductions and notes stay out of the tables.
      expect(
        unmatched.filter((line) => /^(\*\*|- )/.test(line)),
        article.id,
      ).toEqual([]);
      expect(bonuses.length, article.id).toBe(lines.length - unmatched.length);
    }
  });

  it("splits the many-class articles by class name", () => {
    for (const [system, id, classIds] of [
      [
        "might",
        "practitioner-fcbs",
        [
          "armiger",
          "blacksmith",
          "commander",
          "conscript",
          "scholar",
          "sentinel",
          "striker",
          "technician",
        ],
      ],
      ["champions", "champion-fcbs", ["prodigy", "sage", "troubadour"]],
    ] as const) {
      const fcb = content.articles.find((item) => item.article.id === id);
      expect(fcb, id).toBeDefined();
      let total = 0;
      for (const classId of classIds) {
        const name = classId[0].toUpperCase() + classId.slice(1);
        const expected = fcb?.body.match(
          new RegExp(`\\*\\*${name}:\\*\\*`, "g"),
        )?.length;
        const rows = rowsOf(`${system}:${classId}`);
        expect(rows, classId).toHaveLength(expected ?? -1);
        total += rows.length;
      }
      expect(total, id).toBe(fcb?.body.match(/\*\*[A-Za-z]+:\*\*/g)?.length);
    }
  });

  it("keeps the race and the exact bonus text", () => {
    expect(rowsOf("might:armiger")[0]).toEqual({
      race: "Dwarf",
      bonus:
        "Gain +1/6 of a granted talent for 1 customized weapon. This weapon must be from those listed in the Dwarven Heritage from the Equipment sphere.",
    });
    expect(rowsOf("power:mageknight")[1]).toEqual({
      race: "Dwarf",
      bonus:
        "+1/6 bonus to all saving throws vs magic. This stacks with the resist magic class feature.",
    });
    expect(rowsOf("guile:agent").map((row) => row.race)).toEqual([
      ...Array(7).fill("Any race"),
      "Catfolk",
      "Tieflings",
    ]);
    expect(rowsOf("champions:dragoon")[0].race).toBe("Aasimar<sup>ARG</sup>");
    expect(rowsOf("champions:raveler").map((row) => row.race)).toEqual(
      Array(4).fill("All Races"),
    );
  });

  it("keeps Original and Ultimate class bonuses strictly isolated by edition across all 12 Original FCB classes", () => {
    const original = content.classes.filter(
      (cls) =>
        cls.system === "power" &&
        content.bookMetaMap.get(cls.sourceBook)?.edition === "original",
    );
    expect(original.length).toBeGreaterThanOrEqual(13);

    const expectedOriginalFcbIds = new Set([
      "armorist",
      "elementalist",
      "eliciter",
      "fey-adept",
      "hedgewitch",
      "incanter",
      "mageknight",
      "shifter",
      "soul-weaver",
      "symbiat",
      "thaumaturge",
      "wraith",
    ]);
    const withFcbs = original.filter((cls) =>
      expectedOriginalFcbIds.has(cls.canonicalId ?? cls.id),
    );
    const withoutFcbs = original.filter(
      (cls) => !expectedOriginalFcbIds.has(cls.canonicalId ?? cls.id),
    );
    expect(withFcbs).toHaveLength(12);

    for (const cls of withFcbs) {
      const sources = index.get(`power:${cls.id}`) ?? [];
      expect(sources.length, cls.id).toBeGreaterThan(0);
      for (const src of sources) {
        expect(
          content.bookMetaMap.get(src.article.sourceBook)?.edition,
          `${cls.id} <- ${src.article.id}`,
        ).toBe("original");
      }
      expect(rowsOf(`power:${cls.id}`).length, cls.id).toBeGreaterThan(0);
    }

    for (const cls of withoutFcbs) {
      expect(rowsOf(`power:${cls.id}`), cls.id).toEqual([]);
    }
    const usopArmorist = index.get("power:armorist") ?? [];
    expect(usopArmorist.length).toBeGreaterThan(0);
    for (const src of usopArmorist) {
      expect(content.bookMetaMap.get(src.article.sourceBook)?.edition).toBe(
        "ultimate",
      );
    }
  });

  it("gives a class without FCB data no table", () => {
    expect(index.has("guile:mastermind")).toBe(false);
  });
});

describe("FCB article parsing", () => {
  const bookMetaMap = new Map<string, BookMeta>();
  const cls = {
    type: "class",
    id: "warden",
    name: "Warden",
    system: "might",
    sourceBook: "book",
  } as ClassEntry;

  function article(id: string): ArticleEntry {
    return {
      type: "article",
      id,
      name: id,
      system: "might",
      sourceBook: "book",
      tags: [],
    } as unknown as ArticleEntry;
  }

  function build(id: string, body: string) {
    return buildFavoredClassBonusIndex(
      [{ article: article(id), body }],
      [cls],
      bookMetaMap,
    );
  }

  it("accepts a colon after the bold race", () => {
    expect(parseFcbBody("**All Races**: Gain +1.")).toEqual([
      { kind: "labelled", name: "All Races", bonus: "Gain +1." },
    ]);
  });

  it("adds a new one-class article with no code change", () => {
    const index = build("warden-fcbs", "Intro.\n\n**Elf:** +1 *foot*.");
    expect(index.get("might:warden")?.[0].rows).toEqual([
      { race: "Elf", bonus: "+1 *foot*." },
    ]);
  });

  it("keeps introductions and notes out of the rows", () => {
    const index = build(
      "expert-fcbs",
      "Intro.\n\n## Core\n\nAbout races.\n\n### Orc\n\n**Warden:** +1.\n\nNote: see the GM.",
    );
    expect(index.get("might:warden")?.[0].rows).toEqual([
      { race: "Orc", bonus: "+1." },
    ]);
  });

  it("reads every heading as a race in a one-class article", () => {
    const index = build(
      "warden-fcbs",
      "### Dwarf\n\n+1 damage.\n\n#### Elf\n\n+2 damage.",
    );
    expect(index.get("might:warden")?.[0].rows).toEqual([
      { race: "Dwarf", bonus: "+1 damage." },
      { race: "Elf", bonus: "+2 damage." },
    ]);
  });

  it("adds a new many-class article with no code change", () => {
    const index = build("expert-fcbs", "### Orc\n\n**Warden:** +1 damage.");
    expect(index.get("might:warden")?.[0].rows).toEqual([
      { race: "Orc", bonus: "+1 damage." },
    ]);
  });

  it.each([
    ["an unknown class", "### Orc\n\n**Nobody:** +1.", /no might class/],
    ["a missing race heading", "**Warden:** +1.", /below a race/],
    ["joined lines", "**Elf:** +1.\n**Orc:** +2.", /blank line/],
    ["joined underscore lines", "**Elf:** +1.\n__Orc:__ +2.", /blank line/],
    [
      "a line joined below an empty label",
      "### Orc\n\n**Warden:**\n__Elf:__ +2.",
      /blank line/,
    ],
    ["a heading with no space", "### Orc\n\n###Elf", /space after/],
    ["a label with no bonus", "### Orc\n\n**Warden:**", /no bonus/],
    [
      "a bonus joined to the introduction",
      "Intro.\n**Elf:** +1.",
      /blank line/,
    ],
    [
      "an unmarked race line above a deeper race",
      "### Orc\n\nWarden +1.\n\n#### Elf\n\n**Warden:** +2.",
      /below a race/,
    ],
    ["a list line joined to a label", "- +1.\n__Orc:__ +2.", /blank line/],
    ["a joined plain line", "**Elf:** +1.\nOrc +2.", /blank line/],
    [
      "an unmarked line below a race",
      "## Core\n\n### Orc\n\nWarden +1 damage.",
      /below a race/,
    ],
    [
      "an unmarked line after a bonus",
      "### Orc\n\n**Warden:** +1.\n\n## Other\n\nWarden +2.\n\n### Elf",
      /Start this FCB text/,
    ],
    ["a list item without a race", "- +1 damage.", /has no race/],
    ["a table", "| a |\n| - |\n| b |", /Unsupported "table"/],
    ["a bold name without a colon", "**Elf** +1.", /Add a colon/],
    ["a quote", "> +1.", /Unsupported "blockquote"/],
  ])("rejects %s", (_label, body, message) => {
    expect(() => build("expert-fcbs", body)).toThrow(message);
  });
});
