import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import { parseClassPage } from "../../../scripts/converter/parsers/class.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

const POWER_FIXTURE = [
  "title:Sample Mystic",
  "[[tabview]]",
  "[[tab Ultimate]]",
  "A mystic bends pure magic.",
  "**Alignment:** Any.",
  "**Hit Die:** d8",
  "**Starting Wealth:** 3d6 x 10 gp (average 105 gp).",
  "**Class Skills:** Bluff (Cha), Craft (Int), Knowledge (arcana) (Int), Perception (Wis), and Spellcraft (Int).",
  "**Skill Ranks Per Level:** 4 + Int modifier.",
  "+ Class Features",
  "||~ Level ||~ Base Attack Bonus ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||~ Caster Level ||~ Magic Talents ||",
  ...Array.from({ length: 20 }, (_, i) => {
    const lvl = i + 1;
    const bab = `+${Math.floor(lvl * 0.75)}`;
    const good = `+${2 + Math.floor(lvl / 2)}`;
    const poor = `+${Math.floor(lvl / 3)}`;
    const cl = `+${Math.floor(lvl * 0.75)}`;
    const mt = String(Math.floor(lvl * 0.75) + 1);
    const sp =
      lvl === 1 ? "Casting, Spell Pool, Mystic Secret" : "Mystic Secret";
    return `|| ${lvl} || ${bab} || ${poor} || ${poor} || ${good} || ${sp} || ${cl} || ${mt} ||`;
  }),
  "++ Weapon and Armor Proficiency",
  "Mystics are proficient with simple weapons.",
  "++ Casting",
  "A mystic may combine spheres and talents.",
  "++ Spell Pool",
  "A mystic gains a spell pool.",
  "++ Mystic Secret",
  "At 1st level and every level thereafter, the mystic learns a secret.",
  "++++ Arcane Focus",
  "Gain +1 bonus to concentration checks.",
  "++++ Abjuration Ward [Abj. HB]",
  "^^**Source:** The Abjurer's Handbook^^",
  "Gain a +2 shield bonus to AC.",
  "[[/tab]]",
  "[[tab Original]]",
  "[[include old-sample-mystic]]",
  "[[/tab]]",
  "[[/tabview]]",
  "[[include sop-template]]",
].join("\n");

const MIGHT_FIXTURE = [
  "title:Sample Brawler",
  "A fearless frontline martial.",
  "**Starting Wealth:** 4d6 x 10 gp (average 140 gp). In addition, each character begins play with an outfit worth 10 gp or less.",
  "**Starting Age:** Self-taught.",
  "**Alignment:** Any.",
  "**Hit Die:** d10",
  "**Class Skills:** The sample brawler's class skills are Acrobatics (Dex), Climb (Str), Perception (Wis), and three other class skills of the brawler's choice, chosen at character creation.",
  "**Skill Ranks Per Level:** 4 + Int modifier.",
  "**Proficiencies:** Sample brawlers are proficient with simple weapons and light armor.",
  "+ ##993300|Class Abilities##",
  "||~ Class Level ||~ Base Attack Bonus ||~ Fort Save ||~ Reflex Save ||~ Will Save ||~ Special ||~ Combat Talents ||",
  ...Array.from({ length: 20 }, (_, i) => {
    const lvl = i + 1;
    const bab = `+${lvl}`;
    const good = `+${2 + Math.floor(lvl / 2)}`;
    const poor = `+${Math.floor(lvl / 3)}`;
    const sp = lvl === 1 ? "Combat Training, Iron Fist" : "Iron Fist";
    return `|| ${lvl} || ${bab} || ${good} || ${good} || ${poor} || ${sp} || ${lvl} ||`;
  }),
  "++ ##993300|Combat Training##",
  "A sample brawler combines combat spheres.",
  "++ ##993300|Iron Fist (Ex)##",
  "At 1st level, your unarmed strikes deal 1d6 damage.",
  "[[include som-template]]",
].join("\n");

const GUILE_FIXTURE = [
  "title:Sample Schemer",
  "[[tabview]]",
  "[[tab Spheres of Guile]]",
  "Master of plans and intrigue.",
  "**Alignment:** Any.",
  "**Starting Wealth:** 5d6 x 10 gp (average 175 gp). In addition, each character begins play with an outfit worth 10 gp or less.",
  "**Starting Age:** Trained.",
  "**Hit Die:** d8",
  "**Skill Ranks Per Level:** 8 + Int modifier (the background skills variant adds another 2 ranks for background skills).",
  "**Class Skills:** The schemer's class skills are Artistry (Int), Craft (Int), Lore (Int), Perception (Wis), and Profession (Wis). In addition, if this is the character's first level, they choose a trade tradition.",
  "**Without a Trade Tradition:** If the schemer did not take a trade tradition, they have Bluff (Cha) and Diplomacy (Cha) as class skills.",
  "+ ##4B0092|Class Features##",
  "||||||||||||~ ||||~ Skill Talents ||",
  "||~ Class Level ||~ Base Attack Bonus ||~ Fort Save ||~ Reflex Save ||~ Will Save ||~ Special ||~ Any ||~ Utility ||",
  ...Array.from({ length: 20 }, (_, i) => {
    const lvl = i + 1;
    const bab = `+${Math.floor(lvl * 0.75)}`;
    const good = `+${2 + Math.floor(lvl / 2)}`;
    const poor = `+${Math.floor(lvl / 3)}`;
    const sp =
      lvl === 1
        ? "Skill Expertise, Schemer Trick"
        : lvl === 5
          ? "Schemer Trick"
          : "—";
    return `|| ${lvl}th || ${bab} || ${poor} || ${poor} || ${good} || ${sp} || ${lvl} || ${Math.floor(lvl / 2)} ||`;
  }),
  "++ ##4B0092|Weapon and Armor Proficiencies##",
  "Schemers are proficient with simple weapons.",
  "++ ##4B0092|Skill Expertise (Ex)##",
  "Gain skill spheres and talents.",
  "++ ##4B0092|Schemer Trick##",
  "At 1st level and 5th level, learn a trick.",
  "++++ Quick Plan [plan] (Ex)",
  "Prepare a quick scheme.",
  "+++ ##4B0092|5th-Level##",
  "++++ Deep Scheme (Su) (requires Faction sphere ((supply) package))",
  "Use deep faction resources.",
  "+ ##4B0092|Favored Class Bonuses##",
  "**Gnome:** Gain 1/6 of a schemer trick.",
  "**Goblin:** Gain +1/4 to Bluff checks.",
  "[[/tab]]",
  "[[/tabview]]",
  "[[include sog-template]]",
].join("\n");

const PRESTIGE_FIXTURE = [
  "title:Sample Vanguard",
  "Elite prestige specialist.",
  "**Requirements**",
  "* **Skills:** Knowledge (engineering) 5 ranks.",
  "**Alignment:** Any.",
  "**Class Skills:** Knowledge (engineering) (Int), Perception (Wis).",
  "**Skill Points at each Level:** 4 + Int modifier.",
  "**Hit Die:** d8.",
  "|| Class Level || Base Attack Bonus || Good Saves || Poor Saves || Special || Combat Talents ||",
  ...Array.from({ length: 10 }, (_, i) => {
    const lvl = i + 1;
    const good = `+${Math.floor((lvl + 1) / 2)}`;
    const poor = `+${Math.floor((lvl + 1) / 3)}`;
    const sp = lvl === 1 ? "Vanguard Stance" : `Vanguard Stance +${lvl}`;
    return `|| ${lvl} || +${lvl} || ${good} || ${poor} || ${sp} || ${Math.floor(lvl / 2)} ||`;
  }),
  "**Combat Training:** Combines martial spheres.",
  "**Vanguard Stance (Ex):** At 1st level, enter a defensive stance.",
  "[[include som-template]]",
].join("\n");

function parseFixture(
  slug: string,
  rawText: string,
  lexicon: ReturnType<typeof loadBookLexicon>,
  linkResolver: (t: string) => string | null,
) {
  const cls = classifyArchivePage({ slug, rawText, lexicon });
  return parseClassPage({
    slug,
    rawText,
    classification: cls,
    lexicon,
    linkResolver,
  });
}

describe("converter/parsers/class — inline fixtures", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it("parses a 20-level Power class, skips include-only Original tab, and enforces V26", () => {
    const parsed = parseFixture(
      "sample-mystic",
      POWER_FIXTURE,
      lexicon,
      linkResolver,
    );
    expect(parsed.skippedTabs).toHaveLength(1);
    expect(parsed.quarantined).toEqual([]);

    const clsItem = parsed.items.find((i) =>
      i.relPath.endsWith("/classes/sample-mystic.md"),
    );
    expect(clsItem).toBeDefined();
    expect(clsItem?.frontmatter.system).toBeUndefined();
    expect(clsItem?.frontmatter.edition).toBeUndefined();
    expect(clsItem?.frontmatter.casterTier).toBe("mid");
    expect(clsItem?.frontmatter.babProgression).toBe("3/4");
    expect(clsItem?.frontmatter.willSaveProgression).toBe("good");

    const abjTrait = parsed.items.find(
      (i) => i.frontmatter.id === "sample-mystic-abjuration-ward",
    );
    expect(abjTrait?.relPath).toBe(
      "abjurers-handbook/power/class-traits/sample-mystic/sample-mystic-abjuration-ward.md",
    );
    expect(abjTrait?.frontmatter.edition).toBe("ultimate");

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
    for (const p of pipe.planned) expect(p.artifacts).toEqual([]);
  });

  it("preserves Might Starting Age, Proficiencies, Starting Wealth outfit, and >=50 char classSkills", () => {
    const parsed = parseFixture(
      "sample-brawler",
      MIGHT_FIXTURE,
      lexicon,
      linkResolver,
    );
    const clsItem = parsed.items.find((i) =>
      i.relPath.endsWith("/classes/sample-brawler.md"),
    );
    expect(clsItem?.frontmatter.startingWealth).toContain(
      "outfit worth 10 gp or less",
    );
    expect(clsItem?.frontmatter.classSkills).toContain(
      "three other class skills of the brawler's choice (chosen at character creation)",
    );
    expect(clsItem?.body).toContain("**Starting Age:** Self-taught.");

    const profFeat = parsed.items.find(
      (i) =>
        i.frontmatter.id === "sample-brawler-weapon-and-armor-proficiencies",
    );
    expect(profFeat?.body).toContain(
      "proficient with simple weapons and light armor",
    );
    expect(
      parsed.items.some(
        (i) => i.frontmatter.id === "sample-brawler-combat-training",
      ),
    ).toBe(true);

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
  });

  it("handles Guile Class Level superheaders, Without a Trade Tradition, level-gated traits, and FCBs", () => {
    const parsed = parseFixture(
      "sample-schemer",
      GUILE_FIXTURE,
      lexicon,
      linkResolver,
    );
    const clsItem = parsed.items.find((i) =>
      i.relPath.endsWith("/classes/sample-schemer.md"),
    );
    expect(clsItem?.body).toContain("**Without a Trade Tradition:**");
    expect(clsItem?.body).toContain("background skills variant");

    const table = JSON.parse(String(clsItem?.frontmatter.classTable));
    expect(table.extraHeaders).toEqual([
      "Skill Talents (Any)",
      "Skill Talents (Utility)",
    ]);

    const gatedTrait = parsed.items.find(
      (i) => i.frontmatter.id === "sample-schemer-deep-scheme",
    );
    expect(gatedTrait?.frontmatter.requires).toBe(
      "sample-schemer 5, Faction sphere ((supply) package)",
    );
    expect(gatedTrait?.frontmatter.tags).toEqual(["supernatural"]);

    const planTrait = parsed.items.find(
      (i) => i.frontmatter.id === "sample-schemer-quick-plan",
    );
    expect(planTrait?.frontmatter.tags).toEqual(["extraordinary", "plan"]);

    const fcbItem = parsed.items.find((i) =>
      i.relPath.endsWith("/articles/sample-schemer-fcbs.md"),
    );
    expect(fcbItem).toBeDefined();
    expect(fcbItem?.body).toContain("**Gnome:**");
    expect(fcbItem?.body).toContain(
      "**Gnome:** Gain 1/6 of a schemer trick.\n\n**Goblin:**",
    );

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
  });

  it("parses a 10-level Prestige class with Requirements and custom Good/Poor Save columns", () => {
    const parsed = parseFixture(
      "sample-vanguard",
      PRESTIGE_FIXTURE,
      lexicon,
      linkResolver,
    );
    const clsItem = parsed.items.find((i) =>
      i.relPath.endsWith("/classes/sample-vanguard.md"),
    );
    expect(clsItem?.frontmatter.isPrestige).toBe(true);
    expect(clsItem?.frontmatter.maxLevel).toBe(10);
    expect(clsItem?.frontmatter.tags).toEqual(["prestige"]);
    expect(clsItem?.body).toContain("**Requirements**");

    const table = JSON.parse(String(clsItem?.frontmatter.classTable));
    expect(table.customSaveHeaders).toEqual(["Good Saves", "Poor Saves"]);
    expect(table.customSaveRows["10"]).toEqual(["+5", "+3"]);

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
  });
});

function assertPlannedItemQuality(
  item: ReturnType<typeof runConversionPipeline>["planned"][number],
) {
  expect(item.artifacts).toEqual([]);
  expect(item.diff?.changedNegations ?? []).toEqual([]);
  expect(item.diff?.changedNumbers ?? []).toEqual([]);
  if (item.diff) expect(item.diff.recall).toBeGreaterThanOrEqual(0.99);
  if (item.relPath.endsWith("-fcbs.md")) {
    expect(item.body).not.toMatch(/\*\*[^*\n]+(?::\*\*|\*\*:)\s*[^\n]+\n\*\*/);
  }
}

function assertGoldenClasses(
  bySlug: Map<string, ReturnType<typeof parseClassPage>>,
) {
  const courserCls = bySlug
    .get("courser")
    ?.items.find((i) => i.relPath.endsWith("/classes/courser.md"));
  expect(
    Object.keys(
      JSON.parse(String(courserCls?.frontmatter.classTable)).specialSource,
    ),
  ).toHaveLength(20);
  expect(courserCls?.body).toContain("Without a Trade Tradition");
  expect(courserCls?.body).toContain("Starting Age");

  const mm5 = bySlug
    .get("mastermind")
    ?.items.find(
      (i) => i.frontmatter.id === "mastermind-dispiriting-deconstruction",
    );
  expect(mm5?.frontmatter.requires).toBe("mastermind 5");

  const strife = bySlug
    .get("dissident")
    ?.items.find((i) => i.frontmatter.id === "dissident-defiance-and-harmony");
  expect(strife?.body).toContain("## Defiance");
  expect(strife?.body).toContain("### Strife Benefit");
  expect(strife?.body).toContain("## Harmony");

  expect(
    bySlug
      .get("incanter")
      ?.items.some(
        (i) => i.frontmatter.id === "incanter-list-of-sphere-specializations",
      ),
  ).toBe(true);

  const conscriptCls = bySlug
    .get("conscript")
    ?.items.find((i) => i.relPath.endsWith("/classes/conscript.md"));
  const conscriptSkills =
    (conscriptCls?.frontmatter.classSkills as string[] | undefined) ?? [];
  expect(conscriptSkills.some((s) => s.length >= 50)).toBe(true);
}

describe("converter/parsers/class — golden archive benchmark", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it.skipIf(!hasArchive)(
    "converts tricky archive classes with 0 errors, 0 leaks, full tables, and valid FCBs",
    () => {
      const goldenSlugs = [
        "armiger",
        "blacksmith",
        "conscript",
        "courser",
        "mastermind",
        "conduit",
        "technician",
        "dissident",
        "incanter",
        "wraith",
      ];
      const allItems = [];
      const bySlug = new Map<string, ReturnType<typeof parseClassPage>>();

      for (const slug of goldenSlugs) {
        const rawText = fs.readFileSync(
          path.join(ARCHIVE_DIR, `${slug}.txt`),
          "utf8",
        );
        const cls = classifyArchivePage({ slug, rawText, lexicon });
        const parsed = parseClassPage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          linkResolver,
        });
        bySlug.set(slug, parsed);
        allItems.push(...parsed.items);
      }

      const pipe = runConversionPipeline(allItems, { write: false });
      expect(pipe.errors).toEqual([]);
      for (const item of pipe.planned) assertPlannedItemQuality(item);
      assertGoldenClasses(bySlug);
    },
  );
});
