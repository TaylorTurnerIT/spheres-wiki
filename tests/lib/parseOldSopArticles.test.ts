import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildArticleFilePath,
  buildArticleLinkResolver,
  cleanArticleHeading,
  findBodyArtifacts,
  flattenTabviewBlocks,
  MIXED_EDITION_BOOKS,
  normalizeTextForReuseMatch,
  OLD_ARTICLE_CONFIGS,
  parseCliArgs,
  parseOldSopArticle,
  preprocessArticleSource,
  REUSED_EXISTING_ARTICLES,
  renderArticleMarkdown,
  validateArticleTables,
  verifyReusedArticle,
  writeArticlePlan,
} from "../../scripts/parse-old-sop-articles.mjs";

const SCRIPT_PATH = path.resolve(
  process.cwd(),
  "scripts/parse-old-sop-articles.mjs",
);

function writeFile(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function makeTempDir(prefix = "old-sop-articles-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function stubLinkResolver(target: string): string | null {
  const map: Record<string, string> = {
    "old advanced talents":
      "@power:article:about-advanced-magic#advanced-talents",
    "old incantations": "@power:article:incantations",
    "old rituals": "@power:article:rituals",
    "old spellcrafting": "@power:article:spellcrafting",
    "old wild magic": "@power:article:wild-magic",
    "wild magic": "@power:article:wild-magic",
    elementalist: "@power:class:elementalist",
    staves: "@power:article:implements",
    "chance-feats": "/tags/chance/",
    "wild magic feats": "/tags/wild-magic/",
  };
  return map[target.trim().toLowerCase()] ?? null;
}

describe("parse-old-sop-articles", () => {
  it("registers the exact 27 Batch 1 emitted articles and 1 untouched reuse", () => {
    const emitted = (
      Object.values(OLD_ARTICLE_CONFIGS) as Array<{
        batch: string;
        bookSlug: string;
      }>
    ).filter((c) => c.batch === "batch1");
    expect(emitted).toHaveLength(27);
    expect(Object.keys(REUSED_EXISTING_ARTICLES)).toEqual(["summoning-orbs"]);
    expect(MIXED_EDITION_BOOKS.has("wild-magic")).toBe(true);
    expect(MIXED_EDITION_BOOKS.has("spheres-of-power-wiki")).toBe(true);

    const byBook = emitted.reduce<Record<string, number>>((acc, c) => {
      acc[c.bookSlug] = (acc[c.bookSlug] ?? 0) + 1;
      return acc;
    }, {});
    expect(byBook).toEqual({
      "spheres-of-power": 24,
      "spheres-of-power-wiki": 1,
      "fey-binders-handbook": 1,
      "wild-magic": 1,
    });
  });

  it("strips random.org iframe, float div_, JS generators, and generator notes from wild-magic", () => {
    const raw = [
      "title:Old Wild Magic",
      "+ Wild Magic",
      "",
      '[[div_ style="float:right; width: 20%;"]]',
      "[[html]]",
      '<iframe src="https://www.random.org/widgets/integers/iframe.php?title=1d100+Roller"></iframe>',
      "[[/html]]",
      "[[/div]]",
      "",
      "Wild Magic represents the unpredictability of magic.",
      "",
      "For your convenience, this wiki has created random generators for each wild magic table.",
      "",
      "^^**Where are the rest of the tables and generators?** On sphere pages.^^",
      "",
      "^^**Some generator results are a bit different from the text on the tables. Why?** Tweaked.^^",
      "",
      "++++ Wild Magic Chance",
      "Total wild magic chance cannot be reduced below 0%.",
      "",
      "+++ -[[[Arcanophage]]]",
      "An archetype for the [[[Elementalist]]].",
      "",
      "+ Universal Wild Magic",
      "",
      "+++ Universal Wild Magic Generator",
      "",
      "[[html]]",
      "<style>* { margin: 0; }</style>",
      '<div id="container"><button id="button">Roll</button></div>',
      "<script>alert(1);</script>",
      "[[/html]]",
      "",
      "+++ Universal Wild Magic Table",
      "||~ d100 ||~ Result ||",
      "|| 1 || Ability damage. ||",
    ].join("\n");

    const parsed = parseOldSopArticle(raw, OLD_ARTICLE_CONFIGS["wild-magic"], {
      linkResolver: stubLinkResolver,
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.edition).toBe("original");
    expect(parsed.article.tags).toEqual(["wild-magic"]);
    expect(parsed.article.body).not.toContain("random.org");
    expect(parsed.article.body).not.toContain("<iframe");
    expect(parsed.article.body).not.toContain("[[div");
    expect(parsed.article.body).not.toContain("[[html");
    expect(parsed.article.body).not.toContain("<script");
    expect(parsed.article.body).not.toContain("Universal Wild Magic Generator");
    expect(parsed.article.body).not.toContain("For your convenience");
    expect(parsed.article.body).not.toMatch(/^## Wild Magic$/m);
    expect(parsed.article.body).toContain("##### Wild Magic Chance");
    expect(parsed.article.body).toContain("#### Arcanophage");
    expect(parsed.article.body).not.toContain("@power:archetype:");
    expect(parsed.article.body).toContain(
      "[Elementalist](@power:class:elementalist)",
    );
    expect(parsed.article.body).toContain("## Universal Wild Magic");
    expect(parsed.article.body).toContain("#### Universal Wild Magic Table");
    expect(parsed.article.body).toContain("| d100 | Result |");
    expect(parsed.article.body).toContain("| 1 | Ability damage. |");

    const md = renderArticleMarkdown(parsed.article);
    expect(md).toContain('edition: "original"');
    expect(md).not.toContain("system:");
  });

  it("preserves starred and normal heading hierarchy and formats citations cleanly", () => {
    const raw = [
      "title:Old Traits",
      "+* Combat",
      "",
      "++++* Strangely Resistant (Combat) [Abj. HB]",
      "**Benefit:** Choose a sphere. You gain a +2 trait bonus. ^^Source: The Abjurer's Handbook^^",
      "",
      "++++* ##000000|Bless/Corrupt Earth (earth) [curse] [Apoc]##",
      "Curses the earth.",
      "",
      "+++* Apprentice's First Wand [Wiki]",
      "A training wand.",
      "",
      "*Source: Spheres of Power*",
    ].join("\n");

    const parsed = parseOldSopArticle(raw, OLD_ARTICLE_CONFIGS.traits, {
      linkResolver: stubLinkResolver,
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.edition).toBeNull();
    expect(parsed.article.body).toContain("## Combat");
    expect(parsed.article.body).toContain(
      "##### Strangely Resistant (Combat) [Abj. HB]",
    );
    expect(parsed.article.body).toContain(
      "##### Bless/Corrupt Earth (earth) [curse]",
    );
    expect(parsed.article.body).toContain("#### Apprentice's First Wand");
    expect(parsed.article.body).not.toContain("The Abjurer's Handbook");
    expect(parsed.article.body).not.toContain("[Apoc]");
    expect(parsed.article.body).not.toContain("[Wiki]");
    expect(parsed.article.body).not.toContain("*Source:");
    expect(parsed.article.body).not.toContain("##000000|");

    const md = renderArticleMarkdown(parsed.article);
    expect(md).not.toContain("edition:");
    expect(md).not.toContain("system:");
  });

  it("converts both pipe tables and Wikidot block tables cleanly", () => {
    const raw = [
      "title:Old Implements",
      "+* New Implements",
      "||~ Bonus ||~ Cost ||",
      "|| +1 || 2,000 gp ||",
      "",
      "[[table]]",
      "[[row]]",
      "[[hcell]]Sphere[[/hcell]]",
      "[[hcell]]Skill[[/hcell]]",
      "[[/row]]",
      "[[row]]",
      "[[cell]]Alteration[[/cell]]",
      "[[cell]]Disguise and Survival[[/cell]]",
      "[[/row]]",
      "[[/table]]",
    ].join("\n");

    const parsed = parseOldSopArticle(raw, OLD_ARTICLE_CONFIGS.implements, {
      linkResolver: stubLinkResolver,
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.body).toContain("| Bonus | Cost |");
    expect(parsed.article.body).toContain("| +1 | 2,000 gp |");
    expect(parsed.article.body).toContain("| Sphere | Skill |");
    expect(parsed.article.body).toContain(
      "| Alteration | Disguise and Survival |",
    );
  });

  it("resolves Old-prefixed article headings without self-links", () => {
    const raw = [
      "title:Old About Advanced Magic",
      "+ [[[Old Advanced Talents]]]",
      "Advanced talents alter spheres.",
      "+ [[[Old Incantations]]]",
      "Incantations use skill checks.",
      "+ [[[Old Wild Magic]]]",
      "Wild magic is unpredictable.",
      "++ ##000000|Why so many systems?##",
      "Variety of options.",
    ].join("\n");

    const parsed = parseOldSopArticle(
      raw,
      OLD_ARTICLE_CONFIGS["about-advanced-magic"],
      { linkResolver: stubLinkResolver },
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.body).toContain("## Advanced Talents");
    expect(parsed.article.body).not.toContain(
      "@power:article:about-advanced-magic",
    );
    expect(parsed.article.body).toContain(
      "## [Incantations](@power:article:incantations)",
    );
    expect(parsed.article.body).toContain(
      "## [Wild Magic](@power:article:wild-magic)",
    );
    expect(parsed.article.body).toContain("### Why so many systems?");
  });

  it("detects every forbidden privacy and Wikidot syntax artifact", () => {
    const samples = [
      '<iframe src="https://example.com"></iframe>',
      "Visit https://www.random.org/integers/",
      "Buy at https://www.drivethrurpg.com/product/123",
      "[[module CSS]]",
      "[[html]]<p>x</p>[[/html]]",
      '[[div_ style="float:right"]]',
      "[[/div]]",
      "[[toc]]",
      "[[include sidebar]]",
      "[[table]]",
      "[[row]]",
      "[[cell]]x[[/cell]]",
      "##000000|Colored##",
      "[[[Unresolved]]]",
      "*Source: Test Book*",
    ];

    for (const sample of samples) {
      expect(findBodyArtifacts(sample).length).toBeGreaterThan(0);
    }
    expect(findBodyArtifacts("## Clean Heading\n\nClean prose.")).toEqual([]);
  });

  it("strips module, toc, include, image, and DriveThruRPG promo blocks in preprocessing", () => {
    const raw = [
      "title:Old Equipment",
      "[[module CSS]]",
      "body { color: red; }",
      "[[/module]]",
      "[[toc]]",
      "[[include component:promo]]",
      "[[image https://example.com/cover.png]]",
      "[https://www.drivethrurpg.com/product/129448/Spheres-of-Power Buy Now]",
      "+ Gear",
      "A sturdy backpack.",
    ].join("\n");

    const pre = preprocessArticleSource(raw, OLD_ARTICLE_CONFIGS.equipment);
    expect(pre).not.toContain("[[module");
    expect(pre).not.toContain("[[toc");
    expect(pre).not.toContain("[[include");
    expect(pre).not.toContain("[[image");
    expect(pre).not.toContain("drivethrurpg.com");
    expect(pre).toContain("+ Gear");
    expect(pre).toContain("A sturdy backpack.");
  });

  it("verifies untouched summoning-orbs reuse and rejects missing, edition-tagged, or diverged files", () => {
    const tmp = makeTempDir();
    const archiveDir = path.join(tmp, "archive");
    const contentDir = path.join(tmp, "content");
    const reuseCfg = REUSED_EXISTING_ARTICLES["summoning-orbs"];

    writeFile(
      path.join(archiveDir, reuseCfg.sourceFile),
      [
        "title:Old Summoning Orbs",
        "+ Summoning Orbs (Scaling Magic Item) [Wiki]",
        "",
        "Summoning orbs are handheld spheres.",
      ].join("\n"),
    );

    // Missing target -> error
    expect(
      verifyReusedArticle(reuseCfg, archiveDir, contentDir).errors,
    ).toHaveLength(1);

    const targetPath = buildArticleFilePath(contentDir, reuseCfg);

    // Matching edition-neutral target -> passes
    writeFile(
      targetPath,
      [
        "---",
        'id: "summoning-orbs"',
        'name: "Summoning Orbs"',
        "tags: []",
        "---",
        "",
        "## Summoning Orbs (Scaling Magic Item)",
        "",
        "Summoning orbs are handheld spheres.",
      ].join("\n"),
    );
    expect(
      verifyReusedArticle(reuseCfg, archiveDir, contentDir).errors,
    ).toEqual([]);

    // Adding edition: "original" fails reuse invariant
    writeFile(
      targetPath,
      [
        "---",
        'id: "summoning-orbs"',
        'name: "Summoning Orbs"',
        'edition: "original"',
        "tags: []",
        "---",
        "",
        "## Summoning Orbs (Scaling Magic Item)",
        "",
        "Summoning orbs are handheld spheres.",
      ].join("\n"),
    );
    expect(
      verifyReusedArticle(reuseCfg, archiveDir, contentDir).errors[0],
    ).toContain("edition-neutral");

    // Diverged body fails reuse invariant
    writeFile(
      targetPath,
      [
        "---",
        'id: "summoning-orbs"',
        'name: "Summoning Orbs"',
        "tags: []",
        "---",
        "",
        "## Summoning Orbs",
        "",
        "Completely different prose.",
      ].join("\n"),
    );
    expect(
      verifyReusedArticle(reuseCfg, archiveDir, contentDir).errors[0],
    ).toContain("does not match normalized archive text");

    expect(normalizeTextForReuseMatch("Scout sphere; **PAM**")).toBe(
      normalizeTextForReuseMatch("Scout sphere); **PAM**"),
    );
  });

  it("supports dry-run vs write mode and refuses writing to protected or reused targets", () => {
    const tmp = makeTempDir();
    const filePath = path.join(
      tmp,
      "spheres-of-power/power/articles/ki-powers.md",
    );
    const plan = [
      {
        id: "ki-powers",
        bookSlug: "spheres-of-power",
        filePath,
        content:
          '---\nid: "ki-powers"\nname: "Ki Powers"\ntags: []\n---\n\nBody.\n',
      },
    ];

    // Dry-run does not create files
    const dry = writeArticlePlan(plan, "dry-run");
    expect(dry).toEqual({ written: 1, unchanged: 0 });
    expect(fs.existsSync(filePath)).toBe(false);

    // Write creates file
    const written = writeArticlePlan(plan, "write");
    expect(written).toEqual({ written: 1, unchanged: 0 });
    expect(fs.existsSync(filePath)).toBe(true);

    // Re-running write is idempotent
    const second = writeArticlePlan(plan, "write");
    expect(second).toEqual({ written: 0, unchanged: 1 });

    // Refuses protected books and reused articles
    expect(() =>
      writeArticlePlan(
        [
          {
            id: "ki-powers",
            bookSlug: "ultimate-spheres-of-power",
            filePath: path.join(
              tmp,
              "ultimate-spheres-of-power/power/articles/ki-powers.md",
            ),
            content: "x",
          },
        ],
        "write",
      ),
    ).toThrow(/protected or reused/);

    expect(() =>
      writeArticlePlan(
        [
          {
            id: "summoning-orbs",
            bookSlug: "__built-in__",
            filePath: path.join(
              tmp,
              "__built-in__/power/articles/summoning-orbs.md",
            ),
            content: "x",
          },
        ],
        "write",
      ),
    ).toThrow(/protected or reused/);
  });

  it("parses CLI flags and aborts with nonzero exit code on validation failure without writing", () => {
    const defaultOpts = parseCliArgs(["--batch1"]);
    expect(defaultOpts.mode).toBe("dry-run");
    expect(defaultOpts.articles).toHaveLength(27);
    expect(defaultOpts.includeReuse).toBe(true);

    const singleOpts = parseCliArgs(["--article", "wild-magic", "--write"]);
    expect(singleOpts.mode).toBe("write");
    expect(singleOpts.articles).toEqual(["wild-magic"]);
    expect(singleOpts.includeReuse).toBe(false);

    // End-to-end CLI test: malformed table aborts before writing any files
    const tmp = makeTempDir();
    const archiveDir = path.join(tmp, "archive");
    const contentDir = path.join(tmp, "content");
    writeFile(
      path.join(contentDir, "spheres-of-power/_book.yaml"),
      'title: "Spheres of Power"\nedition: "original"\n',
    );
    writeFile(
      path.join(archiveDir, "old-ki-powers.txt"),
      "title:Old Ki Powers\n||~ Col A ||~ Col B ||\n|| Missing closing pipes\n",
    );

    const res = spawnSync(
      process.execPath,
      [
        SCRIPT_PATH,
        "--article",
        "ki-powers",
        "--archive",
        archiveDir,
        "--out",
        contentDir,
        "--write",
      ],
      { encoding: "utf8" },
    );
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("Aborting before writing files");
    expect(
      fs.existsSync(
        path.join(contentDir, "spheres-of-power/power/articles/ki-powers.md"),
      ),
    ).toBe(false);
  });

  it("cleanArticleHeading and buildArticleLinkResolver handle extra article routes", () => {
    const resolver = buildArticleLinkResolver();
    expect(resolver("Staves")).toBe("@power:article:implements");
    expect(resolver("chance-feats")).toBe("/tags/chance/");
    expect(resolver("Wild Magic Feats")).toBe("/tags/wild-magic/");
    expect(resolver("advanced-talents")).toBe(
      "@power:article:about-advanced-magic#advanced-talents",
    );
    expect(resolver("Ritual Feats")).toBe("/tags/ritual/");
    expect(resolver("Arcanophage")).toBeNull();
    expect(
      cleanArticleHeading(
        "-[[[Arcanophage]]]",
        OLD_ARTICLE_CONFIGS["wild-magic"],
        {
          linkResolver: stubLinkResolver,
        },
      ),
    ).toBe("Arcanophage");
  });

  it("registers the exact 10 Batch 2 emitted articles and mixed-edition books", () => {
    const batch2 = (
      Object.values(OLD_ARTICLE_CONFIGS) as Array<{
        id: string;
        batch: string;
        bookSlug: string;
      }>
    ).filter((c) => c.batch === "batch2");
    expect(batch2).toHaveLength(10);
    expect(Object.keys(OLD_ARTICLE_CONFIGS)).toHaveLength(37);
    expect(MIXED_EDITION_BOOKS.has("mythic-spheres-of-power")).toBe(true);
    expect(MIXED_EDITION_BOOKS.has("inventors-handbook")).toBe(true);

    const byBook = batch2.reduce<Record<string, number>>((acc, c) => {
      acc[c.bookSlug] = (acc[c.bookSlug] ?? 0) + 1;
      return acc;
    }, {});
    expect(byBook).toEqual({
      "spheres-of-power": 8,
      "mythic-spheres-of-power": 1,
      "inventors-handbook": 1,
    });
  });

  it("flattens [[tabview]] blocks with valid shifted heading depth and strips promo chrome for mythic-spheres", () => {
    const raw = [
      "title:Old Mythic Spheres",
      "[[tabview]]",
      "[[tab Introduction]]",
      "[[module CSS]]",
      ".noselect { user-select: none; }",
      "[[/module]]",
      '[[div class="noselect" style="float:right; width: 20%;"]]',
      "[[=]]",
      '[[image http://spheresofpower.wikidot.com/local--files/test-page/mythic-spheres-of-power.jpg link="https://www.drivethrurpg.com/product/290309/Mythic-Spheres-of-Power?affiliate_id=549120"]]',
      "**Mythic Spheres of Power**",
      "$4.99",
      "----",
      "[[/=]]",
      "[[/div]]Welcome to **Mythic Spheres of Power**!",
      "[[/tab]]",
      "[[tab Mythic Traditions]]",
      "+ Mythic Traditions",
      "Traditions customize mythic characters.",
      "++ Mythic Drawbacks",
      "++++ Burden Of The Master",
      "Heavy cost.",
      "+ Sample Mythic Traditions",
      "++++ A Deal For Power",
      "Sample text.",
      "[[/tab]]",
      "[[tab The Spheremaster Mythic Path]]",
      "+++ Sphere Mastery",
      "Gain one mastery.",
      "++ 1st-Tier Spheremaster Path Abilities",
      "+++ Abundant Casting (Ex)",
      "**//Mythic Damage Reduction (Ex/Su)://** Works cleanly.",
      "+ New Universal Path Abilities",
      "++ 1st-Tier Universal Path Abilities",
      "+++ Extra Surge",
      "Extra surge details.",
      "[[/tab]]",
      "[[tab Mythic Feats]]",
      "+ Mythic Feats",
      "++++ Basic Magic Training (Mythic)",
      "Feat details.",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");

    const parsed = parseOldSopArticle(
      raw,
      OLD_ARTICLE_CONFIGS["mythic-spheres"],
      { linkResolver: stubLinkResolver },
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.edition).toBe("original");
    expect(parsed.article.body).not.toContain("[[tab");
    expect(parsed.article.body).not.toContain("drivethrurpg.com");
    expect(parsed.article.body).not.toContain("$4.99");
    expect(parsed.article.body).not.toContain("local--files");
    expect(parsed.article.body).not.toMatch(/^#\s/m);
    expect(parsed.article.body).toContain("## Introduction");
    expect(parsed.article.body).toContain(
      "Welcome to **Mythic Spheres of Power**!",
    );
    expect(parsed.article.body).toContain("## Mythic Traditions");
    expect(parsed.article.body).not.toContain("### Mythic Traditions");
    expect(parsed.article.body).toContain("### Mythic Drawbacks");
    expect(parsed.article.body).toContain("#### Burden Of The Master");
    expect(parsed.article.body).toContain("### Sample Mythic Traditions");
    expect(parsed.article.body).toContain("#### A Deal For Power");
    expect(parsed.article.body).toContain("## The Spheremaster Mythic Path");
    expect(parsed.article.body).toContain("### Sphere Mastery");
    expect(parsed.article.body).toContain(
      "### 1st-Tier Spheremaster Path Abilities",
    );
    expect(parsed.article.body).toContain("#### Abundant Casting (Ex)");
    expect(parsed.article.body).toContain(
      "***Mythic Damage Reduction (Ex/Su):*** Works cleanly.",
    );
    expect(parsed.article.body).toContain("### New Universal Path Abilities");
    expect(parsed.article.body).toContain(
      "#### 1st-Tier Universal Path Abilities",
    );
    expect(parsed.article.body).toContain("##### Extra Surge");
    expect(parsed.article.body).toContain("## Mythic Feats");
    expect(parsed.article.body).toContain("### Basic Magic Training (Mythic)");

    // Verify zero skipped heading levels across the entire flattened document
    const depths = [...parsed.article.body.matchAll(/^(#{1,6})\s/gm)].map(
      (m) => m[1].length,
    );
    for (let i = 1; i < depths.length; i += 1) {
      expect(depths[i]).toBeLessThanOrEqual(depths[i - 1] + 1);
    }

    const md = renderArticleMarkdown(parsed.article);
    expect(md).toContain('edition: "original"');
    expect(md).not.toContain("system:");
    expect(flattenTabviewBlocks("No tabs here.")).toBe("No tabs here.");
  });

  it("strips tech CSS/div/toc/promo chrome, preserves pipe tables, and emits explicit original edition", () => {
    const raw = [
      "title:Old Tech",
      "[[module CSS]]",
      ".redtext a { color: #993300; }",
      "[[/module]]",
      '[[div class="redtext" class="colored-links"]]',
      "[[toc]]",
      '[[div class="noselect" style="float:right; width: 20%;"]]',
      "[[=]]",
      '[[image http://spheresofpower.wikidot.com/local--files/test-page/The_Inventor\'s_Handbook.jpg link="https://www.drivethrurpg.com/product/274801/The-Inventors-Handbook?affiliate_id=549120"]]',
      "**The Inventor's Handbook**",
      "$4.99",
      "[[/=]]",
      "[[/div]]Training in the Tech sphere teaches you how to build gadgets.",
      "",
      "++ ##993300|Charge Pool##",
      "||~ Ranks ||~ Charges ||",
      "|| 1 || 4 ||",
      "|| 5 || 6 ||",
      "",
      "+ ##993300|Archetypes Specializing In Tech##",
      "++ -##993300|[[[Machinehead]]]##",
      "The Machinehead is an Armiger.",
      "[[/div]]",
    ].join("\n");

    const parsed = parseOldSopArticle(raw, OLD_ARTICLE_CONFIGS.tech, {
      linkResolver: stubLinkResolver,
    });

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.edition).toBe("original");
    expect(parsed.article.body).toContain(
      "Training in the Tech sphere teaches you how to build gadgets.",
    );
    expect(parsed.article.body).toContain("### Charge Pool");
    expect(parsed.article.body).toContain("| Ranks | Charges |");
    expect(parsed.article.body).toContain("| 1 | 4 |");
    expect(parsed.article.body).toContain("| 5 | 6 |");
    expect(parsed.article.body).toContain("### Machinehead");
    expect(parsed.article.body).not.toContain("[[div");
    expect(parsed.article.body).not.toContain("[[toc");
    expect(parsed.article.body).not.toContain("drivethrurpg.com");
    expect(parsed.article.body).not.toContain("$4.99");
    expect(parsed.article.body).not.toContain("##993300|");

    const md = renderArticleMarkdown(parsed.article);
    expect(md).toContain('edition: "original"');
  });

  it("handles Batch 2 table quirks, multiline footnotes, bare Old body links, and new forbidden artifacts", () => {
    const raw = [
      "title:Old Magical Items",
      "* [[[Old Apparatuses]]]",
      "",
      "**Chart: Range**",
      "||~ Range Increments ||",
      "|| Personal ||",
      "|| Touch ||",
      "",
      "**Table: Purpose**",
      "||~ d% ||~ Purpose ||~ Ego ||~ ",
      "|| 01-20 || Defeat foes || +2 || ",
      "",
      '[[div style="float:left; width: 45%;"]]',
      "||~ Factor ||~ Mod ||",
      "|| Lesser || -2 || ",
      "[[/div]]",
      '[[div style="float:left; width: 45%;"]]',
      "||~ Factors cont. ||~ Mod ||",
      "|| Greater || +4 || ",
      "[[/div]]",
      "~~~~~",
      "",
      "||~ Early Firearms ||~ Dmg ||",
      "|| Pistol || 1d8 ||",
      "",
      "||~ Advanced Firearms ||~ Dmg ||",
      "|| Rifle || 1d10 ||",
      "",
      "^^*^^For details see Steelforge.",
      "",
      "^^2: Every +1 added increases",
      "the DC and cost.^^",
    ].join("\n");

    const parsed = parseOldSopArticle(
      raw,
      OLD_ARTICLE_CONFIGS["magical-items"],
      {
        linkResolver: (t: string) =>
          t.toLowerCase().includes("apparatuses")
            ? "@power:article:apparatuses"
            : null,
      },
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.article.body).toContain(
      "- [Apparatuses](@power:article:apparatuses)",
    );
    expect(parsed.article.body).toContain("| Range Increments |");
    expect(parsed.article.body).toContain("| Personal |");
    expect(parsed.article.body).toContain("| d% | Purpose | Ego |");
    expect(parsed.article.body).toContain("| Lesser | -2 |\n| Greater | +4 |");
    expect(parsed.article.body).toContain("**Advanced Firearms**");
    expect(parsed.article.body).not.toMatch(/\|\s*\n(?:\s*\n)+\s*\|/);
    expect(parsed.article.body).toContain("(*) For details see Steelforge.");
    expect(parsed.article.body).toContain(
      "*(2) Every +1 added increases the DC and cost.*",
    );

    // Table validation rejects mismatched columns and unclosed rows, accepts 1-col tables
    const tableErrors: string[] = [];
    validateArticleTables("||~ Only ||\n|| One ||", "one-col", tableErrors);
    expect(tableErrors).toEqual([]);
    validateArticleTables("||~ A ||~ B ||\n|| 1 ||", "mismatch", tableErrors);
    expect(tableErrors).toHaveLength(1);

    // Forbidden artifact checks cover tabview, tab, and remote image URLs
    for (const sample of [
      "[[tabview]]",
      "[[tab Intro]]",
      "[[/tab]]",
      "https://example.com/cover.jpg",
      "http://spheresofpower.wikidot.com/local--files/test-page/img.png",
    ]) {
      expect(findBodyArtifacts(sample).length).toBeGreaterThan(0);
    }
  });

  it("supports --batch1, --batch2, and default/--all CLI selection cleanly", () => {
    const b1 = parseCliArgs(["--batch1"]);
    expect(b1.batch).toBe("batch1");
    expect(b1.articles).toHaveLength(27);
    expect(b1.includeReuse).toBe(true);

    const b2 = parseCliArgs(["--batch2"]);
    expect(b2.batch).toBe("batch2");
    expect(b2.articles).toHaveLength(10);
    expect(b2.includeReuse).toBe(false);

    const def = parseCliArgs([]);
    expect(def.batch).toBe("all");
    expect(def.articles).toHaveLength(37);
    expect(def.includeReuse).toBe(true);

    const all = parseCliArgs(["--all"]);
    expect(all.batch).toBe("all");
    expect(all.articles).toHaveLength(37);
    expect(all.includeReuse).toBe(true);
  });
});
