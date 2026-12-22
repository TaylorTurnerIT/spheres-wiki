import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import {
  evaluateInventoryAccuracy,
  resolveArchiveLocations,
} from "../../../scripts/converter/core/cli.mjs";
import {
  ABILITY_BRACKET_TAGS,
  loadBookLexicon,
} from "../../../scripts/converter/core/lexicon.mjs";
import {
  buildRepoLinkResolver,
  convertWikidotToMarkdown,
} from "../../../scripts/converter/core/markup.mjs";
import {
  findBodyArtifacts,
  runConversionPipeline,
} from "../../../scripts/converter/core/pipeline.mjs";
import { parseArchetypePage } from "../../../scripts/converter/parsers/archetype.mjs";
import { parseArticlePage } from "../../../scripts/converter/parsers/article.mjs";
import { parseClassPage } from "../../../scripts/converter/parsers/class.mjs";
import { parseFeatsPage } from "../../../scripts/converter/parsers/feats.mjs";
import { parseMagicItemsPage } from "../../../scripts/converter/parsers/magicItems.mjs";
import { parseSpherePage } from "../../../scripts/converter/parsers/sphere.mjs";
import { parseTraditionsPage } from "../../../scripts/converter/parsers/traditions.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

type ConverterParserInput = {
  slug?: string;
  rawText?: string;
  classification?: {
    category?: string;
    system?: string | null;
    edition?: string | null;
    defaultBook?: string | null;
    parentClass?: string;
  };
  lexicon?: ReturnType<typeof loadBookLexicon>;
  contentDir?: string;
  linkResolver?: ((target: string) => string | null) | null;
};

const PARSERS: Record<
  string,
  (opts?: ConverterParserInput) => {
    items: Array<{
      relPath: string;
      frontmatter: {
        id: string;
        name: string;
        edition?: string;
        system?: string;
        tags?: string[];
        [key: string]: unknown;
      };
      body: string;
      sourceBlock?: string;
    }>;
    quarantined: unknown[];
  }
> = {
  archetype: parseArchetypePage,
  article: parseArticlePage,
  class: parseClassPage,
  feats: parseFeatsPage,
  "magic-items": parseMagicItemsPage,
  "prestige-class": parseClassPage,
  sphere: parseSpherePage,
  traditions: parseTraditionsPage,
};

describe("converter regression — classifier & old-* pages", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);

  it("classifies old-* spheres, old-mythic-spheres rules, and xodai species cleanly", () => {
    const oldDeath = classifyArchivePage({
      slug: "old-death",
      lexicon,
      contentDir: CONTENT_DIR,
      rawText: [
        "title:Old Death",
        '[[image img.jpg link="https://www.drivethrurpg.com/product/129448/Spheres-of-Power"]]',
        "+* Ghost Strike [Core]",
        "When you gain the Death sphere, you may spend a spell point.",
        "+* Death Talents",
        "++++* Reanimated Warriors",
        "Choose a combat talent or feat. This replaces nothing.",
        "++* -##00c000|[[[Old Hemophage]]]##",
      ].join("\n"),
    });
    expect(oldDeath.category).toBe("sphere");
    expect(oldDeath.system).toBe("power");
    expect(oldDeath.edition).toBe("original");
    expect(oldDeath.defaultBook).toBe("spheres-of-power");

    const oldNature = classifyArchivePage({
      slug: "old-nature",
      lexicon,
      contentDir: CONTENT_DIR,
      rawText: [
        "title:Old Nature",
        "+* Geomancing [Core]",
        "When a caster gains the nature sphere, choose one package.",
        "+* Nature Talents",
        "++++* Breeze",
        "Grants +2 bonus. This replaces normal wind effects.",
      ].join("\n"),
    });
    expect(oldNature.category).toBe("sphere");
    expect(oldNature.system).toBe("power");
    expect(oldNature.edition).toBe("original");

    const oldMythic = classifyArchivePage({
      slug: "old-mythic-spheres",
      lexicon,
      contentDir: CONTENT_DIR,
      rawText: [
        "title:Old Mythic Spheres",
        '[[image img.jpg link="https://www.drivethrurpg.com/product/290309/Mythic-Spheres-of-Power"]]',
        "[[tabview]][[tab Mythic Traditions]]",
        "Spend a spell point from your Spell Pool. Replaces combat talents.",
        "[[/tab]][[/tabview]]",
      ].join("\n"),
    });
    expect(oldMythic.category).toBe("article");
    expect(oldMythic.system).toBe("power");
    expect(oldMythic.edition).toBe("original");
    expect(oldMythic.defaultBook).toBe("mythic-spheres-of-power");

    const xodai = classifyArchivePage({
      slug: "xodai",
      lexicon,
      contentDir: CONTENT_DIR,
      rawText: [
        "title:Xodai",
        '[[image img.jpg link="https://www.drivethrurpg.com/product/269801/The-City-of-7-Seraphs"]]',
        "+++ Xodai Species Traits",
        "++ Alternate Species Traits",
        "++++ Arcane Sustenance (Su)",
        "This ability replaces minor fortification.",
        "[[include coss]]",
      ].join("\n"),
    });
    expect(xodai.category).toBe("out-of-scope");
  });
});

describe("converter regression — markup & number-drift patterns", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);

  it("flushes unclosed multiline pipe rows on unnumbered +* headings and converts quoted tables", () => {
    const rawPipe = [
      "||~ Level ||~ Effect",
      "|| 1st || +1",
      "+* Next Section",
      "Clean body line.",
    ].join("\n");
    const md = convertWikidotToMarkdown(rawPipe);
    expect(md).toContain(
      "| Level | Effect |\n| --- | --- |\n| 1st | +1 |\n\n## Next Section",
    );
    expect(findBodyArtifacts(md)).toEqual([]);

    const quotedRaw = [
      "++* Outer Section",
      "> ++++* Objects of Exceptional Size",
      "> ||~ Caster Level ||~ Size ||",
      "> || 30 || Colossal+ ||",
    ].join("\n");
    const quotedMd = convertWikidotToMarkdown(quotedRaw);
    expect(quotedMd).toContain("## Outer Section");
    expect(quotedMd).toContain("> #### Objects of Exceptional Size");
    expect(quotedMd).toContain("> | Caster Level | Size |");
    expect(findBodyArtifacts(quotedMd)).toEqual([]);
  });

  it("avoids airship-rules adjacent-table caption duplication and using-spheres-of-guile colspan drift", () => {
    const adjacentSource = [
      "||~ Alignment ||~ Percent Roll ||",
      "|| True Neutral || 31-70 ||",
      "",
      "||~ Personality/Quirk (roll twice) ||~ Percent Roll ||",
      "|| Optimistic || 13-14 ||",
    ].join("\n");
    const adjacentBody = convertWikidotToMarkdown(adjacentSource);
    expect(adjacentBody).not.toContain("**Personality/Quirk (roll twice)**");
    expect(adjacentBody).toContain("---");

    const superheaderSource = [
      "||~ Class Level ||||~ 1 Talent per Level ||||~ 3/4 Talent per Level ||",
      "||~ ||~ Any ||~ Utility ||~ Any ||~ Utility ||",
      "|| 1st || 1 || 0 || 0 || 1 ||",
    ].join("\n");
    const superheaderBody = convertWikidotToMarkdown(superheaderSource);
    expect(superheaderBody).toContain(
      "| Class Level | 1 Talent per Level (Any) | 1 Talent per Level (Utility) | 3/4 Talent per Level (Any) | 3/4 Talent per Level (Utility) |",
    );
    expect(superheaderBody).not.toContain("Class Level ()");

    const pipe = runConversionPipeline([
      {
        relPath: "players-guide-to-skybourne/articles/sample-airship.md",
        frontmatter: { id: "sample-airship", name: "Sample Airship", tags: [] },
        body: adjacentBody,
        sourceBlock: adjacentSource,
      },
      {
        relPath: "spheres-of-guile/guile/articles/sample-guile.md",
        frontmatter: { id: "sample-guile", name: "Sample Guile", tags: [] },
        body: superheaderBody,
        sourceBlock: superheaderSource,
      },
    ]);
    expect(pipe.errors).toEqual([]);
    expect(pipe.warnings).toEqual([]);
    for (const m of pipe.metrics) {
      expect(m.changedNumbers).toEqual([]);
      expect(m.changedNegations).toEqual([]);
    }
  });

  it("keeps ABILITY_BRACKET_TAGS free of duplicates and prefers tab.rawText DTRPG IDs in archetypes", () => {
    expect(ABILITY_BRACKET_TAGS.has("plan")).toBe(true);
    const parsed = parseArchetypePage({
      slug: "sample-tab-dtrpg",
      contentDir: CONTENT_DIR,
      lexicon,
      classification: {
        category: "archetype",
        system: "power",
        edition: "ultimate",
        defaultBook: "ultimate-spheres-of-power",
        parentClass: "incanter",
      },
      rawText: [
        "title:Sample Tab DTRPG",
        "parent:incanter",
        '[[image preface.jpg link="https://www.drivethrurpg.com/product/129448/Spheres-of-Power"]]',
        "[[tabview]]",
        "[[tab Ultimate]]",
        '[[image tab.jpg link="https://www.drivethrurpg.com/product/349006/Ultimate-Spheres-of-Power"]]',
        "++ Sphere Focus (Ex)",
        "This ability alters domains.",
        "[[/tab]]",
        "[[/tabview]]",
        "[[include sop-template]]",
      ].join("\n"),
    });
    expect(
      parsed.items.some((i) =>
        i.relPath.startsWith("ultimate-spheres-of-power/"),
      ),
    ).toBe(true);

    const badTableClass = parseClassPage({
      slug: "sample-bad-table",
      contentDir: CONTENT_DIR,
      lexicon,
      classification: {
        category: "class",
        system: "might",
        edition: null,
        defaultBook: "spheres-of-might",
      },
      rawText: [
        "title:Sample Bad Table",
        "**Hit Die:** d8",
        "**Class Skills:** Climb",
        "||~ Level ||~ Base Attack Bonus ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||~ Notes ||",
        "|| 1st || +1 || +2 || +0 || +0 || Feat || 1st ||",
        "|| 2nd || +2 || +3 || +0 || +0 || Bonus || 2nd ||",
        "[[include som-template]]",
      ].join("\n"),
    });
    expect(badTableClass.items).toEqual([]);
    expect(badTableClass.quarantined).toHaveLength(1);
    expect(String(badTableClass.quarantined[0].reason)).toContain(
      "Invalid progression table",
    );
  });
});

function runArchivePages(slugs: string[]) {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);
  const items = [];
  const quarantined: unknown[] = [];

  for (const slug of slugs) {
    const rawText = fs.readFileSync(
      path.join(ARCHIVE_DIR, `${slug}.txt`),
      "utf8",
    );
    const cls = classifyArchivePage({
      slug,
      rawText,
      lexicon,
      contentDir: CONTENT_DIR,
    });
    const parser = PARSERS[cls.category];
    if (!parser) continue;
    const parsed = parser({
      slug,
      rawText,
      classification: cls,
      lexicon,
      contentDir: CONTENT_DIR,
      linkResolver,
    });
    items.push(...parsed.items);
    quarantined.push(...parsed.quarantined);
  }
  return runConversionPipeline(items, { write: false, quarantined });
}

describe("converter golden corpus benchmark", () => {
  it.skipIf(!hasArchive)(
    "converts representative multi-category archive pages with zero drifts and >=99% recall",
    () => {
      const goldenSlugs = [
        "old-death",
        "old-enhancement",
        "old-fallen-fey",
        "old-fate",
        "old-mind",
        "old-mythic-spheres",
        "old-nature",
        "xodai",
        "airship-rules",
        "using-spheres-of-guile",
        "alteration",
        "armiger",
        "aeronaut-captain",
        "adamant-guardian",
        "champion-feats",
        "implements",
        "casting-traditions",
        "old-bokor",
        "tinker-packages",
      ];
      const result = runArchivePages(goldenSlugs);
      const leaks = result.planned.filter((p) => p.artifacts.length > 0).length;
      const numberDrifts = result.metrics.filter(
        (m) => m.changedNumbers.length > 0,
      ).length;
      const negationDrifts = result.metrics.filter(
        (m) => m.changedNegations.length > 0,
      ).length;
      const minRecall = Math.min(...result.metrics.map((m) => m.recall));

      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(leaks).toBe(0);
      expect(numberDrifts).toBe(0);
      expect(negationDrifts).toBe(0);
      expect(minRecall).toBeGreaterThanOrEqual(0.99);
    },
  );

  it.skipIf(!hasArchive)(
    "maintains >=99% inventory classification accuracy across the full Wikidot archive",
    () => {
      const lexicon = loadBookLexicon(CONTENT_DIR);
      const files = fs
        .readdirSync(ARCHIVE_DIR)
        .filter((f) => f.endsWith(".txt"))
        .sort();
      const rows = files.map((file) => {
        const slug = file.slice(0, -4);
        const rawText = fs.readFileSync(path.join(ARCHIVE_DIR, file), "utf8");
        return {
          slug,
          ...classifyArchivePage({
            slug,
            rawText,
            lexicon,
            contentDir: CONTENT_DIR,
          }),
        };
      });
      const accuracy = evaluateInventoryAccuracy(rows);
      expect(accuracy).not.toBeNull();
      if (!accuracy) return;
      expect(
        accuracy.inScopeCatMatch / accuracy.inScopeTotal,
      ).toBeGreaterThanOrEqual(0.99);
      expect(accuracy.allCatMatch / accuracy.allTotal).toBeGreaterThanOrEqual(
        0.99,
      );
    },
  );
});
