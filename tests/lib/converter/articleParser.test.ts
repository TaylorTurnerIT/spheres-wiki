import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import { parseArticlePage } from "../../../scripts/converter/parsers/article.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

function assertGoldenArticles(byId: Map<string, string>) {
  const divine = byId.get("divine-talents") ?? "";
  expect(divine).toContain(
    "Deific Talents are **not** official Spheres material",
  );
  expect(divine).toContain("##### Giving Deific Talents To Characters");
  expect(divine).toContain("## FAQ's");

  const guile = byId.get("using-spheres-of-guile") ?? "";
  expect(guile).toContain("## Skill Spheres and Talents");
  expect(guile).toContain("### Skill Expertise");
  expect(guile).toContain("##### Associated Skill");
  expect(guile).toContain("###### Table: Skill Talents by Expertise Tier");
  expect(guile).toContain("| Class Level | Virtuoso (Any) |");

  const silvermind = byId.get("silvermind") ?? "";
  expect(silvermind).toContain(
    "*[memory of function](https://www.aonprd.com/SpellDisplay.aspx?ItemName=Memory%20of%20Function)*",
  );
  expect(silvermind).not.toContain("https:*");

  const champion = byId.get("how-to-build-a-champion") ?? "";
  expect(champion).toContain(
    "## Step One: Read the Using Champions of the Spheres page",
  );
  expect(champion).toContain("| Class | Description |");
}

describe("converter/parsers/article", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it("splits edition tabs for Power articles and skips include-only tabs", () => {
    const raw = [
      "title:Sample Power Article",
      "[[tabview]]",
      "[[tab Ultimate]]",
      "Ultimate rules prose with 20 ft. radius.",
      "[[/tab]]",
      "[[tab Original]]",
      "[[include old-sample-power-article]]",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include sop-template]]",
    ].join("\n");

    const cls = classifyArchivePage({
      slug: "sample-power-article",
      rawText: raw,
      lexicon,
    });
    const parsed = parseArticlePage({
      slug: "sample-power-article",
      rawText: raw,
      classification: cls,
      lexicon,
      linkResolver,
    });

    expect(parsed.items).toHaveLength(1);
    expect(parsed.skippedTabs).toHaveLength(1);
    expect(parsed.items[0].relPath).toBe(
      "ultimate-spheres-of-power/power/articles/sample-power-article.md",
    );
    expect(parsed.items[0].body).toBe(
      "Ultimate rules prose with 20 ft. radius.",
    );
  });

  it("routes Gleam of Eternity tabs without leaking invalid edition frontmatter", () => {
    const rawText = [
      "title:Arcforge Variant",
      "[[include sop-template]]",
      "[[tabview]]",
      "[[tab Ultimate]]",
      "Base Ultimate text.",
      "[[/tab]]",
      "[[tab Gleam of Eternity]]",
      "Gleam of Eternity variant text.",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");
    const parsed = parseArticlePage({
      slug: "arcforge-variant",
      rawText,
      classification: {
        category: "article",
        system: "power",
        edition: "ultimate",
        defaultBook: "ultimate-spheres-of-power",
      },
      lexicon,
      linkResolver,
    });
    const gleam = parsed.items.find((i) =>
      i.relPath.startsWith("arcforge-campaign-setting-gleam-of-eternity/"),
    );
    expect(gleam).toBeDefined();
    expect(gleam?.frontmatter.edition).toBeUndefined();
    expect(
      runConversionPipeline(parsed.items, { write: false }).errors,
    ).toEqual([]);
  });

  it.skipIf(!hasArchive)(
    "converts golden tricky archive pages with zero leaks and >=99% token recall",
    () => {
      const goldenSlugs = [
        "divine-talents",
        "using-spheres-of-guile",
        "silvermind",
        "how-to-build-a-champion",
      ];
      const allItems = goldenSlugs.flatMap((slug) => {
        const rawText = fs.readFileSync(
          path.join(ARCHIVE_DIR, `${slug}.txt`),
          "utf8",
        );
        const cls = classifyArchivePage({ slug, rawText, lexicon });
        expect(cls.category).toBe("article");
        return parseArticlePage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          linkResolver,
        }).items;
      });

      const result = runConversionPipeline(allItems, { write: false });
      expect(result.errors).toEqual([]);
      for (const item of result.planned) {
        expect(item.artifacts).toEqual([]);
        expect(item.diff?.recall).toBeGreaterThanOrEqual(0.99);
        expect(item.diff?.changedNegations).toEqual([]);
      }
      assertGoldenArticles(
        new Map(result.planned.map((p) => [p.frontmatter.id, p.body])),
      );
    },
  );
});
