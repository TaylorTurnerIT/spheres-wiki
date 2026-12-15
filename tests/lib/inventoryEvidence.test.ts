import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  findEditionGaps,
  markOtherEditions,
} from "../../scripts/lib/inventory-editions.mjs";
import {
  alternateVersionBlocks,
  alternateVersionText,
  findSourceBlocks,
  losesRulesText,
  normalizeText,
  paragraphTextCoverage,
  parseSourcePage,
  titleKeys,
  toEvidenceDocument,
  weighEvidence,
} from "../../scripts/lib/inventory-evidence.mjs";
import {
  holdsClassStat,
  holdsTradition,
} from "../../scripts/lib/inventory-structured.mjs";
import {
  buildWordRunSet,
  findTextGaps,
} from "../../scripts/lib/inventory-text-gaps.mjs";
import { reconcileInventoryData } from "../../scripts/reconcile-wikidot-inventory.mjs";

const RAGE =
  "You gain a surge of fury that grants a bonus to attack rolls for one round per level.";
const CALM =
  "You settle your mind and ignore the first fear effect that targets you each day.";

function doc(text: string) {
  return toEvidenceDocument("src/content/book/a.md", text);
}

function verdict(
  source: string,
  item: { name: string; section?: string },
  repo: string,
) {
  const blocks = findSourceBlocks(parseSourcePage(source), item);
  return weighEvidence(blocks, [doc(repo)]).verdict;
}

describe("inventory text evidence", () => {
  it("normalizes wiki and markdown markup to the same words", () => {
    expect(normalizeText("The [[[fate|Fate]]] **sphere**^^UE^^ [SM—]")).toBe(
      normalizeText("The [Fate](/power/fate/) sphere"),
    );
  });

  it("adds forms for inverted and truncated names", () => {
    expect(titleKeys("Sentinel, Plutonium")).toContain("plutonium sentinel");
    expect(titleKeys("Glorious Evolution package)")).toContain(
      "glorious evolution",
    );
  });

  it("finds an inline subheading that was ported inside a parent entry", () => {
    const source = `++ Talents\n++++ Rage\n${RAGE}\n++++ Calm\n${CALM}\n`;
    const repo = `## Parent\n\n**Rage**\n\n${RAGE}\n`;

    expect(verdict(source, { name: "Rage" }, repo)).toBe("present");
    expect(verdict(source, { name: "Calm" }, repo)).toBe("absent");
  });

  it("does not accept a name without the item's own text", () => {
    const source = `++++ Rage\n${RAGE}\n`;

    expect(verdict(source, { name: "Rage" }, "## Rage\n\nSee the list.")).toBe(
      "absent",
    );
  });

  it("does not pass a block that lost one rules paragraph", () => {
    const long = `${RAGE} ${CALM} `.repeat(4);
    const lost =
      "A companion always acts on your own turn and follows the orders you give it during combat.";
    const source = `++++ Rage\n${long}\n${lost}\n`;

    expect(verdict(source, { name: "Rage" }, `## Rage\n${long}`)).toBe(
      "partial",
    );
  });

  it("does not treat a table row as a lost paragraph", () => {
    const long = `${RAGE} ${CALM} `.repeat(4);
    const row =
      "|| Damage is half of the normal dice for one round at this level || 3 or 5 ||";
    const source = `++++ Rage\n${long}\n${row}\n`;

    expect(verdict(source, { name: "Rage" }, `## Rage\n${long}`)).toBe(
      "present",
    );
  });

  it("reports a partly ported block as partial", () => {
    const source = `++++ Rage\n${RAGE}\n${CALM}\n`;

    expect(verdict(source, { name: "Rage" }, `## Rage\n${RAGE}`)).toBe(
      "partial",
    );
  });

  it("accepts a two-word field such as a sphere line", () => {
    const source = "++++ Censor\n**Sphere:** Spellhacking\n";

    expect(
      verdict(source, { name: "Sphere" }, "**Sphere:** Spellhacking"),
    ).toBe("present");
  });

  it("reads the text of a heading that carries its own body", () => {
    const source = `++++ Rage: ${RAGE}\n`;

    expect(verdict(source, { name: "Rage" }, `#### Rage\n\n${RAGE}`)).toBe(
      "present",
    );
    expect(verdict(source, { name: "Rage" }, "#### Rage")).toBe("absent");
  });

  it("does not pass a rule whose number or negation changed", () => {
    const rule = (limit: string, stack: string) =>
      `${RAGE} ${CALM} You may hold no more than ${limit} charges at one time, and they ${stack} stack with each other.`;
    const source = `++++ Rage\n${rule("two", "do not")}\n`;
    const port = (text: string) =>
      verdict(source, { name: "Rage" }, `## Rage\n${text}`);

    expect(port(rule("two", "do not"))).toBe("present");
    expect(port(rule("six", "do not"))).toBe("partial");
    expect(port(rule("two", "do"))).toBe("partial");
  });

  it("reads the child entry of a prefixed name, not its parent", () => {
    const source = `++ Talents\n+++ Tailored Advice\n${CALM}\n++++ Bluster\n${RAGE}\n`;
    const item = { name: "Tailored Advice: Bluster" };

    expect(verdict(source, item, `## Tailored Advice\n${CALM}`)).toBe("absent");
    expect(verdict(source, item, `## Bluster\n${RAGE}`)).toBe("present");
  });

  it("reads a stat block past its bold field lines", () => {
    const source = `**Sentinel, Siccatite (CR 8)**\n**XP 4,800**\n${RAGE}\n`;
    const repo = `## Siccatite Sentinel\n**XP 4,800**\n${RAGE}`;

    expect(verdict(source, { name: "Siccatite Sentinel" }, repo)).toBe(
      "present",
    );
  });

  it("requires a tradition record to name every listed part", () => {
    const source = [
      "* **Drawbacks:** Focus Casting, Somatic Casting x2",
      "* **Boons:** Essence Pool (2 drawbacks)",
      "* **Casting Ability Modifier:** Intelligence",
    ].join("\n");

    expect(
      holdsTradition(source, doc("focus-casting somatic-casting essence-pool")),
    ).toBe(true);
    expect(holdsTradition(source, doc("focus-casting somatic-casting"))).toBe(
      false,
    );
  });

  it("ignores widget code and reads class statistics from frontmatter", () => {
    const source = `++++ Rage\n${RAGE}\n[[html]]\n<script>var ${CALM}</script>\n[[/html]]\n`;

    expect(verdict(source, { name: "Rage" }, `## Rage\n${RAGE}`)).toBe(
      "present",
    );
    expect(holdsClassStat("Hit Dice", "d6", doc("hitDie: 6"))).toBe(true);
    expect(holdsClassStat("Hit Dice", "d8", doc("hitDie: 6"))).toBe(false);
    expect(
      holdsClassStat(
        "Skill Ranks at Each Level",
        "4 + Int modifier.",
        doc("skillRanks: 4"),
      ),
    ).toBe(true);
  });

  it("finds a sphere's wild magic table under its short heading", () => {
    const source = `++++ Wild Magic Table\n|| 1 || ${RAGE} ||\n`;
    const item = { name: "Fate Wild Magic Table" };

    const table = `## Wild Magic Table\n| 1 | ${RAGE} |`;

    expect(verdict(source, item, table)).toBe("present");
    expect(verdict(source, item, CALM)).toBe("absent");
  });

  it("ignores merged table headers and cover prices", () => {
    const rows = Array.from({ length: 30 }, (_, i) => `${i + 1} 4 2 7`);
    const source = [
      "++++ Rage",
      "$7.99",
      RAGE,
      "||~ Level ||||~ One talent per level for practitioners and casters ||",
      "||~ ||~ Any ||~ Utility ||~ Total ||",
      ...rows.map((row) => `|| ${row.split(" ").join(" || ")} ||`),
    ].join("\n");
    const table = rows.map((row) => `| ${row.split(" ").join(" | ")} |`);
    const repo = `## Rage\n${RAGE}\n\n| | Any | Utility | Total |\n${table.join("\n")}`;

    expect(verdict(source, { name: "Rage" }, repo)).toBe("present");
  });

  it("accepts a collective section that is split into entries", () => {
    const options = Array.from(
      { length: 8 },
      (_, i) =>
        `Trick ${i} lets you prepare plan number ${i} before the fight begins and reveal it later.`,
    );
    const source = [
      "+++ Master Tricks",
      "The following tricks require 14th level in the mastermind class.",
      ...options.flatMap((text, i) => [`++++ Trick ${i} (Sp)`, text]),
    ].join("\n");
    const entries = options
      .toReversed()
      .map((text, i) => `## Entry ${i}\n\n${text}`);

    expect(
      verdict(source, { name: "Master Tricks" }, entries.join("\n\n")),
    ).toBe("present");
    expect(verdict(source, { name: "Master Tricks" }, entries[0])).not.toBe(
      "present",
    );
  });

  it("reads the Gleam of Eternity tab as an alternate version", () => {
    const source = `[[tab Gleam of Eternity]]\n${CALM}\n[[/tab]]\n`;

    expect(alternateVersionText(source)).toEqual([
      { tab: "Gleam of Eternity", words: expect.stringContaining("fear") },
    ]);
  });
});

describe("dropped source paragraphs", () => {
  it("lists only paragraphs that no content file holds, by kind", () => {
    const source = [
      "++ Talents",
      RAGE,
      CALM,
      "++ Favored Class Bonuses",
      "Elf characters gain one extra use of their fury ability for each six levels.",
      "|| table cells are not checked even when they are long enough to count ||",
      "Click the header above each table to sort the rows by any of the listed columns.",
      "The following lessons require you to be 4th level before you can select any of them.",
    ].join("\n");

    const gaps = findTextGaps(source, buildWordRunSet([normalizeText(RAGE)]));

    expect(gaps.map((gap) => [gap.line, gap.kind, gap.section])).toEqual([
      [3, "rules", "Talents"],
      [5, "favored-class", "Favored Class Bonuses"],
      [8, "level-header", "Favored Class Bonuses"],
    ]);
  });
});

describe("book editions in tabs", () => {
  const books = new Map([
    ["old rules", "old-rules"],
    ["new rules", "new-rules"],
  ]);
  const source = [
    "[[tab New Rules]]",
    "**New Rules**",
    "++++ Rage",
    "[[/tab]]",
    "[[tab Old Rules]]",
    "**Old Rules**",
    "++++* Rage [OR]",
    "[[/tab]]",
  ].join("\n");

  it("names the cited book for a heading with a book code", () => {
    const tabbed = [
      "[[tab New Rules]]",
      "**New Rules**",
      "++++ Rage",
      "[[/tab]]",
      "[[tab Old Rules]]",
      "**Old Rules**",
      "++++ Rage [ACS:SLB]",
      "++++ Calm",
      "Your mind settles [ACS:SLB]",
      "[[/tab]]",
    ].join("\n");
    const gaps = findEditionGaps(
      tabbed,
      new Map([
        ...books,
        ["arcforge campaign setting spheres left behind", "left-behind"],
      ]),
      new Map([["new-rules", new Set(["rage", "calm"])]]),
    );

    expect(gaps.map((gap) => gap.book)).toEqual(["left-behind", "left-behind"]);
  });

  it("lists a name that only the other book holds, and marks its item", () => {
    const gaps = findEditionGaps(
      source,
      books,
      new Map([["new-rules", new Set(["rage"])]]),
    );
    const items = [
      {
        name: "Rage [OR]",
        section: "Old Rules / Talents",
        status: "ported",
        repo_path: "src/content/new-rules/rage.md",
        evidence: undefined as string | undefined,
      },
    ];
    markOtherEditions(items, gaps);

    expect(gaps.map((gap) => [gap.book, gap.other_book])).toEqual([
      ["old-rules", "new-rules"],
    ]);
    expect([items[0].status, items[0].evidence]).toEqual([
      "partial",
      "other-edition",
    ]);
  });
});

function writeFiles(root: string, files: Record<string, string>) {
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text, "utf8");
  }
}

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-evidence-"));
  writeFiles(root, {
    "src/content/book/might/spheres/anger.md": `---\nid: anger\nname: Anger\n---\n\n## Rage\n\n${RAGE}\n`,
    "archive/anger.txt": `++ Talents\n++++ Rage\n${RAGE}\n++++ Calm\n${CALM}\n`,
  });
  return root;
}

const INVENTORY = {
  meta: {},
  pages: [
    {
      slug: "anger",
      file: "anger.txt",
      category: "sphere",
      system: "might",
      status: "missing",
      items: ["Rage", "Calm"].map((name) => ({
        name,
        id: name.toLowerCase(),
        section: "Talents",
        status: "missing",
        repo_path: null,
      })),
    },
  ],
  summary: {},
  actionable_queues: {},
};

describe("reconciliation with the archive", () => {
  const root = makeRepo();
  const contentDir = path.join(root, "src/content");
  const archiveDir = path.join(root, "archive");

  it("ports only the item whose text is present, and stays stable", () => {
    const first = reconcileInventoryData(INVENTORY, contentDir, { archiveDir });
    const again = reconcileInventoryData(first, contentDir, { archiveDir });

    expect(
      first.pages[0].items.map(
        (item: { status: string; evidence?: string }) => [
          item.status,
          item.evidence,
        ],
      ),
    ).toEqual([
      ["ported", "source-text"],
      ["missing", undefined],
    ]);
    expect(first.text_gaps.by_kind.rules).toBe(1);
    expect(again.pages).toEqual(first.pages);
  });

  it("leaves an unlocated match unverified when its page lacks rules", () => {
    const inventory = structuredClone(INVENTORY);
    inventory.pages[0].items = [
      {
        name: "Fury Table",
        id: "fury-table",
        section: "Talents",
        status: "ported",
        repo_path: "src/content/book/might/spheres/anger.md" as never,
      },
    ];
    const first = reconcileInventoryData(inventory, contentDir, { archiveDir });
    const [item] = first.pages[0].items;

    expect([item.status, item.unmatched_paragraphs]).toEqual(["unverified", 1]);
    expect(first.pages[0].status).toBe("ported");
    expect(
      reconcileInventoryData(first, contentDir, { archiveDir }).pages,
    ).toEqual(first.pages);
  });

  it("counts no open item on a hub or out-of-scope page", () => {
    const inventory = structuredClone(INVENTORY);
    inventory.pages[0].status = "meta";
    const [page] = reconcileInventoryData(inventory, contentDir, {
      archiveDir,
    }).pages;
    const items = page.items as { status: string; excluded_status?: string }[];

    expect(items.map((item) => [item.status, item.excluded_status])).toEqual([
      ["out-of-scope", "missing"],
      ["out-of-scope", "missing"],
    ]);
  });

  it("does not accept a casting tradition with another name", () => {
    const traditions = "book/power/casting-traditions/traditions/custom";
    writeFiles(root, {
      [`src/content/${traditions}/akashic-tech.md`]:
        "---\nid: akashic-tech\nname: Akashic Tech\n---\n",
      "archive/traditions.txt":
        "++ Casting Traditions\n++++ Akashic\n* **Boons:** Techno-Miraculous\n",
    });
    const inventory = structuredClone(INVENTORY);
    inventory.pages[0].file = "traditions.txt";
    inventory.pages[0].items = [
      {
        name: "Akashic",
        id: "akashic",
        section: "Casting Traditions",
        status: "ported",
        repo_path: `src/content/${traditions}/akashic-tech.md` as never,
      },
    ];
    const [item] = reconcileInventoryData(inventory, contentDir, { archiveDir })
      .pages[0].items;

    expect(item.status).toBe("missing");
  });

  it("reports a name match that lacks a rules paragraph as partial", () => {
    const talent = "book/power/spheres/fate/talents";
    writeFiles(root, {
      [`src/content/${talent}/frenzy.md`]: `---\nid: frenzy\nname: Frenzy\n---\n${RAGE}\n`,
      "archive/fate.txt": `++++ Frenzy\n${RAGE}\nThe fury also lets you reroll one failed save against fear before the current round comes to an end.\n`,
    });
    const inventory = structuredClone(INVENTORY);
    inventory.pages[0].file = "fate.txt";
    inventory.pages[0].slug = "fate";
    inventory.pages[0].system = "power";
    inventory.pages[0].items = [
      {
        name: "Frenzy",
        id: "frenzy",
        section: "Talents",
        status: "ported",
        repo_path: null,
      },
    ];
    const first = reconcileInventoryData(inventory, contentDir, { archiveDir });
    const [item] = first.pages[0].items;

    expect([item.status, item.repo_path]).toEqual([
      "partial",
      `src/content/${talent}/frenzy.md`,
    ]);
    expect(
      reconcileInventoryData(first, contentDir, { archiveDir }).pages,
    ).toEqual(first.pages);
  });

  it("does not let one shared phrase stand for a whole sentence", () => {
    const sentence =
      "Whenever a machine would harm you, its owner must attempt a check against your resistance or the harm does not take effect at all.";
    const parsed = parseSourcePage(`++++ Rage\n${RAGE} ${sentence}\n`);
    const shared = "its owner must attempt a check against your resistance";
    const runs = buildWordRunSet(
      [normalizeText(RAGE), normalizeText(shared)],
      8,
    );
    const blocks = findSourceBlocks(parsed, { name: "Rage" });

    expect(losesRulesText(blocks, "Rage", runs)).toBe(true);
  });

  it("accepts a typo fix but not a changed number in the own entry", () => {
    const source =
      "The wearer of this lens may look through one inch of of solid material for each level that the maker has reached.";
    const parsed = parseSourcePage(`++++ Rage\n${source}\n`);
    const blocks = findSourceBlocks(parsed, { name: "Rage" });
    const lost = (entry: string) =>
      losesRulesText(
        blocks,
        "Rage",
        buildWordRunSet([normalizeText(entry)], 8),
        toEvidenceDocument("a", entry),
      );
    const changed = source
      .replace("one inch", "two inch")
      .replace("has reached", "has gained");

    expect(lost(source.replace("of of", "of"))).toBe(false);
    expect(lost(changed)).toBe(true);
  });

  it("does not charge a nested entry's text to the entry above it", () => {
    const nested =
      "This nested improvement lets the wearer see through one inch of solid material for each level gained.";
    const parsed = parseSourcePage(
      `++ Rage\n${RAGE}\n++++ Improvement\n${nested}\n`,
    );
    const lost = losesRulesText(
      findSourceBlocks(parsed, { name: "Rage" }),
      "Rage",
      buildWordRunSet([normalizeText(RAGE)], 8),
    );

    expect(lost).toBe(false);
  });

  it("ends a section block before its talent types heading", () => {
    const parsed = parseSourcePage(
      `++ Rally\n${RAGE}\n+++ War Talent Types\n${CALM}\n`,
    );
    const [block] = findSourceBlocks(parsed, { name: "Rally" });

    expect(block.words).toBe(normalizeText(RAGE));
  });

  it("does not let another version's text prove a revised entry", () => {
    const revised =
      "The revised fury also works against every technological effect that would daze or stun you this round.";
    const parsed = parseSourcePage(
      `+++ Rage\n${RAGE}\n+++ Rage (Revised)\n${RAGE}\n${revised}\n`,
    );
    const runs = buildWordRunSet([normalizeText(RAGE)], 8);
    const lost = (name: string) =>
      losesRulesText(findSourceBlocks(parsed, { name }), name, runs);

    expect([lost("Rage"), lost("Rage (Revised)")]).toEqual([false, true]);
  });

  it("refuses to reconcile for writing without the archive", () => {
    expect(() =>
      reconcileInventoryData(INVENTORY, contentDir, {
        archiveDir: path.join(root, "no-such-dir"),
        requireArchive: true,
      }),
    ).toThrow(/nothing is written/);
  });

  it("skips source evidence when the archive is absent", () => {
    const result = reconcileInventoryData(INVENTORY, contentDir, {
      archiveDir: path.join(root, "no-such-dir"),
    });

    expect(result.text_gaps).toBeUndefined();
    expect(result.pages[0].items[0].evidence).toBeUndefined();
  });

  it("preserves [[tab]] heading contents, strips [[module]], and matches Proficiencies + Old prefixes", () => {
    const raw = [
      "[[module CSS]]",
      ".foo { color: red; }",
      "[[/module]]",
      "[[tab Mythic Feats]]",
      "++++ Transformation (Mythic)",
      "You gain a second transformation form.",
      "[[/tab]]",
      "++ Weapon and Armor Proficiencies",
      "Armed with simple weapons and light armor.",
      "+++ Ordained Hunter",
      "Regular hunter option.",
      "+++ Ordained Hunter (Inquisitor Archetype)",
      "Archetype option text here.",
    ].join("\n");
    const parsed = parseSourcePage(raw);
    expect(
      findSourceBlocks(parsed, { name: "Transformation (Mythic)" }),
    ).toHaveLength(1);
    expect(findSourceBlocks(parsed, { name: "Proficiencies" })).toHaveLength(1);
    const exactHit = findSourceBlocks(parsed, {
      id: "ordained-hunter-inquisitor-archetype",
      name: "Ordained Hunter (Inquisitor Archetype)",
    });
    expect(exactHit).toHaveLength(1);
    expect(exactHit[0].words).toContain("archetype option");
    const oldHit = findSourceBlocks(parsed, {
      id: "old-spellcrafting",
      name: "Old Spellcrafting",
    });
    expect(oldHit).toHaveLength(0);
  });

  it("handles structured tradition Stage 3B rules (colonless headers, -sop, sphere parens, drawback feats)", async () => {
    const { checkStructuredTradition } = await import(
      "../../scripts/lib/inventory-structured.mjs"
    );
    const blockText = [
      "**Drawbacks** Forbidden Lore, Restricted Enhancement (requires Enhancement)",
      "**Boons** Wild Surge, Careful Magic (Drawback)",
    ].join("\n");
    const res = checkStructuredTradition(
      blockText,
      {
        cam: { mode: "fixed", abilities: ["int"] },
        drawbacks: [
          { id: "forbidden-lore" },
          { id: "restricted-enhancement-sop", sphere: "enhancement" },
        ],
        boons: [{ id: "wild-surge-sop" }],
        notes: ["Gain Careful Magic as a drawback feat."],
      },
      "",
    );
    expect(res.usedStructured).toBe(true);
    expect(res.ok).toBe(true);
  });

  it("scores split multi-file Gleam of Eternity tabs per paragraph without cross-file boundary loss", () => {
    const source = [
      "[[tabview]]",
      "[[tab Gleam of Eternity]]",
      "++ Proficiencies",
      "You are proficient with simple weapons, light armor, and bucklers when starting this class.",
      "++ Casting",
      "You combine spheres and talents to create magical effects as a low-caster.",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");
    const [block] = alternateVersionBlocks(source);
    const docs = [
      toEvidenceDocument(
        "prof.md",
        "You are proficient with simple weapons, light armor, and bucklers when starting this class.",
      ),
      toEvidenceDocument(
        "cast.md",
        "You combine spheres and talents to create magical effects as a low-caster.",
      ),
    ];
    expect(paragraphTextCoverage(block.lines, docs)).toBe(1);
  });

  it("promotes validated canonical-page self-conflicts to ported while keeping genuine partial drops open", () => {
    const featPath = "book/power/feats/general/shared-feat.md";
    writeFiles(root, {
      [`src/content/${featPath}`]: `---\nid: shared-feat\nname: Shared Feat\n---\n\n${RAGE}\n`,
      "archive/canonical-feats.txt": `++++ Shared Feat\n${RAGE}\n`,
      "archive/duplicate-class.txt": `++++ Shared Feat\n${RAGE}\nAlso grants a completely different secondary benefit that lets you reroll two failed saving throws against fear before the end of your next turn.\n`,
    });
    const inv = {
      ...structuredClone(INVENTORY),
      pages: [
        {
          slug: "canonical-feats",
          file: "canonical-feats.txt",
          category: "feats",
          system: "power",
          status: "ported",
          items: [
            {
              id: "shared-feat",
              name: "Shared Feat",
              kind: "feat",
              status: "ported",
              repo_path: `src/content/${featPath}`,
            },
          ],
        },
        {
          slug: "duplicate-class",
          file: "duplicate-class.txt",
          category: "class",
          system: "power",
          status: "ported",
          items: [
            {
              id: "shared-feat",
              name: "Shared Feat",
              kind: "feat",
              status: "ported",
              repo_path: `src/content/${featPath}`,
            },
          ],
        },
      ],
    };
    const reconciled = reconcileInventoryData(inv, contentDir, { archiveDir });
    const dupPage = reconciled.pages.find(
      (p: { slug: string }) => p.slug === "duplicate-class",
    );
    expect(dupPage.status).toBe("ported");
    expect(dupPage.items[0].status).toBe("ported");
    expect(dupPage.items[0].evidence).toBe("canonical-page");
    expect(
      reconcileInventoryData(reconciled, contentDir, { archiveDir }).pages,
    ).toEqual(reconciled.pages);
  });
});
