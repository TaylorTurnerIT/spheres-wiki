import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  BOOK,
  buildDefiantMagic,
  buildPlan,
  convertLines,
  diffTokens,
  dualSphereOf,
  EXPECTED_IDS,
  extractUnits,
  loadKnownTagIds,
  parseHeading,
  prefaceProse,
  splitBlocks,
  tokenize,
} from "../../scripts/parse-polished-dark.mjs";

const CONTENT_DIR = path.resolve(__dirname, "../../sites/spheres/src/content");
const BOOK_DIR = path.join(CONTENT_DIR, BOOK);
const ARCHIVE_DIR = [
  path.resolve(__dirname, "../../../spheresofpower-wikidot-archive/pages"),
  "/tmp/spheresofpower-wikidot-archive/pages",
].find((dir) => fs.existsSync(path.join(dir, "polished-dark.txt")));

type Frontmatter = Record<string, unknown>;
type Unit = { title: string; tier?: string; lines: string[] };

function readEntry(relPath: string): { fm: Frontmatter; body: string } {
  const text = fs.readFileSync(path.join(BOOK_DIR, relPath), "utf8");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${relPath}: no frontmatter`);
  return { fm: parseYaml(match[1]) as Frontmatter, body: match[2] };
}

function mdFiles(relDir: string): string[] {
  return fs
    .readdirSync(path.join(BOOK_DIR, relDir))
    .filter((f) => f.endsWith(".md"))
    .sort();
}

describe("parse-polished-dark: heading helpers", () => {
  it("splits names from parenthetical and bracket tags", () => {
    expect(parseHeading("Cloaking Darkness (meld, shadow)")).toEqual({
      name: "Cloaking Darkness",
      tags: ["meld", "shadow"],
    });
    expect(parseHeading("Shadowy Storage [utility start]")).toEqual({
      name: "Shadowy Storage",
      tags: ["utility-start"],
    });
    expect(
      parseHeading("Shadow Defender (Champion, Combat, Dual Sphere)").tags,
    ).toEqual(["champion", "combat", "dual-sphere"]);
    expect(parseHeading("Shadow Stash")).toEqual({
      name: "Shadow Stash",
      tags: [],
    });
  });

  it("reads the partner sphere from the prerequisites line", () => {
    const unit = { lines: ["**Prerequisites:** Dark sphere, War sphere."] };
    expect(dualSphereOf(unit)).toBe("war");
    const minion = {
      lines: ["**Prerequisites:** Death sphere, any [minion] option."],
    };
    expect(dualSphereOf(minion)).toBe("death");
    expect(dualSphereOf({ lines: ["**Prerequisites:** Dark sphere."] })).toBe(
      undefined,
    );
  });
});

describe("parse-polished-dark: block extraction", () => {
  const source = [
    "title:Polished Dark",
    "[[module CSS]]",
    ".x { color: red; }",
    "[[/module]]",
    "Intro sentence.",
    "++ Cloak",
    "Cloak body.",
    "++++ Option",
    "Option body.",
    "++ Dark Talents",
    "+++ Clinging Darkness",
    "You gain the following options:",
    "++++ **Following Darkness**",
    "Following body.",
    "----",
    "+ Sphere-Specific Drawbacks",
    "++++ Black Spot",
    "Spot body.",
  ].join("\n");

  it("sorts blocks into base, talent, and drawback units", () => {
    const out = extractUnits(splitBlocks(source)) as unknown as Record<
      "bases" | "talents" | "drawbacks",
      Unit[]
    >;
    expect(out.bases.map((u) => u.title)).toEqual(["Cloak"]);
    expect(out.talents).toHaveLength(1);
    expect(out.talents[0].tier).toBe("basic");
    expect(out.talents[0].lines).toContain("++++ Following Darkness");
    expect(out.drawbacks.map((u) => u.title)).toEqual(["Black Spot"]);
  });

  it("keeps only the intro prose of the preface", () => {
    const out = extractUnits(splitBlocks(source));
    expect(prefaceProse(out.preface)).toEqual(["Intro sentence."]);
  });

  it("fails on a heading it cannot classify", () => {
    const blocks = splitBlocks("+++++ Stray\ntext");
    expect(() => extractUnits(blocks)).toThrow(/Unclassified heading/);
  });
});

describe("parse-polished-dark: body conversion", () => {
  it("converts italic links, hard breaks, and nested headings", () => {
    const md = convertLines(
      [
        "++++ **Option (meld) [utility]**",
        "**Action:** standard action  ",
        "**Range:** touch",
        "",
        "See //[https://aonprd.com/SpellDisplay.aspx?ItemName=Sleep sleep]// and //gloom//.",
        "* **Bullet:** text",
      ],
      { headingShift: 1 },
    );
    expect(md).toContain("### Option (meld) [utility]");
    expect(md).toContain("**Action:** standard action  \n**Range:** touch");
    expect(md).toContain(
      "[*sleep*](https://aonprd.com/SpellDisplay.aspx?ItemName=Sleep)",
    );
    expect(md).toContain("*gloom*");
    expect(md).toContain("- **Bullet:** text");
    expect(md).not.toMatch(/(^|\s)\/\//);
  });

  it("converts tables and superscripts", () => {
    const md = convertLines([
      "||~ A ||~ B ||",
      "|| Fascinated^^1^^ || – ||",
      "^^**2:** The sphere effect gains the fear descriptor.^^",
      "|| **If Using //Spheres of Guile**// ||  ||",
    ]);
    expect(md).toContain("| A | B |");
    expect(md).toContain("Fascinated¹");
    expect(md).toContain("² The sphere effect gains the fear descriptor.");
    expect(md).not.toMatch(/<\/?sup/);
    expect(md).toContain("**If Using *Spheres of Guile***");
  });

  it("builds Defiant Magic from the DRS feats page", () => {
    const blocks = splitBlocks(
      "title:Feats (DRS)\n+++ Defiant Magic\n//Your magic bows to none.//  \n**Prerequisites:** Casting class feature.\n\n**Benefit:** Text.",
    );
    const entry = buildDefiantMagic(blocks);
    expect(entry.id).toBe("defiant-magic");
    expect(entry.relPath).toBe(`${BOOK}/power/feats/general/defiant-magic.md`);
    expect(entry.body).toContain("*Your magic bows to none.*");
  });
});

describe("parse-polished-dark: word conservation", () => {
  it("ignores link targets and markup but counts every word", () => {
    expect(
      tokenize("see [https://x.test/a sleep] then [[[dark | Dark Sphere]]]"),
    ).toEqual(["see", "sleep", "then", "dark", "sphere"]);
    expect(tokenize("see [*sleep*](https://x.test/a)¹")).toEqual([
      "see",
      "sleep",
      "1",
    ]);
  });

  it("reports missing and extra words", () => {
    const { missing, extra } = diffTokens(["a", "b", "b"], ["a", "b", "c"]);
    expect(missing).toEqual(["b"]);
    expect(extra).toEqual(["c"]);
  });
});

describe("Polished Dark content (real files)", () => {
  it("is a Polished book with no entry-level system or edition keys", () => {
    const book = parseYaml(
      fs.readFileSync(path.join(BOOK_DIR, "_book.yaml"), "utf8"),
    ) as Frontmatter;
    expect(book.edition).toBe("polished");
    const roots = [
      "power/spheres/dark",
      "power/spheres/dark/talents",
      "power/casting-traditions/drawbacks/spheres/dark",
      "power/feats/dark",
      "power/feats/teamwork",
      "power/feats/general",
    ];
    for (const dir of roots) {
      for (const file of mdFiles(dir)) {
        const { fm } = readEntry(path.join(dir, file));
        expect(fm.id, `${dir}/${file}`).toBe(file.replace(/\.md$/, ""));
        expect(fm.system, `${dir}/${file}`).toBeUndefined();
        expect(fm.edition, `${dir}/${file}`).toBeUndefined();
      }
    }
  });

  it("emits pure Markdown with no raw HTML tags", () => {
    const dirs = [
      "power/spheres/dark",
      "power/spheres/dark/talents",
      "power/casting-traditions/drawbacks/spheres/dark",
      "power/feats/dark",
      "power/feats/teamwork",
      "power/feats/general",
    ];
    let checked = 0;
    for (const dir of dirs) {
      for (const file of mdFiles(dir)) {
        const { body } = readEntry(path.join(dir, file));
        expect(body, `${dir}/${file}`).not.toMatch(/<\/?[a-z][^>]*>/i);
        checked += 1;
      }
    }
    expect(checked).toBe(56);
  });

  it("defines the Dark sphere with the base-ability markers", () => {
    const { fm, body } = readEntry("power/spheres/dark/dark.md");
    expect(fm.name).toBe("Dark");
    expect(fm.icon).toBe("dark");
    expect(body).toMatch(/^\[Cloak\]$/m);
    expect(body).toMatch(/^\[Gloom\]$/m);
    expect(body).toContain("## Conflicting Effects: Darkness and Light");
    expect(body).toContain("## Dark Sphere-Specific Tags");
    expect(body).toContain("(@might:archetype:darkthrone)");
    for (const id of [
      "ebonmage",
      "night-terror",
      "sablesavant",
      "shadowsinger",
    ]) {
      expect(body).toContain(`(@power:archetype:${id})`);
    }
  });

  it("emits the expected talents with tier and tag groups", () => {
    const files = mdFiles("power/spheres/dark/talents").map((f) =>
      f.replace(/\.md$/, ""),
    );
    const expected = [
      ...EXPECTED_IDS.base,
      ...EXPECTED_IDS.basicTalent,
      ...EXPECTED_IDS.advancedTalent,
    ];
    expect([...files].sort()).toEqual([...expected].sort());
    const groupTags = new Set(["blot", "darkness", "meld", "shadow"]);
    const tagged = EXPECTED_IDS.basicTalent.filter((id) => {
      const tags = readEntry(`power/spheres/dark/talents/${id}.md`).fm
        .tags as string[];
      return tags.some((tag) => groupTags.has(tag));
    });
    expect(tagged).toHaveLength(12);
    expect(readEntry("power/spheres/dark/talents/cloak.md").fm.tier).toBe(
      "base",
    );
    expect(
      readEntry("power/spheres/dark/talents/absolute-darkness.md").fm.tier,
    ).toBe("advanced");
  });

  it("keeps every talent option and rules clarification", () => {
    const emotive = readEntry("power/spheres/dark/talents/emotive-darkness.md");
    expect(emotive.body).toContain("##### Table: Evocative Darkness Emotions");
    expect(emotive.body).toContain("#### Emotion Effects");
    const living = readEntry("power/spheres/dark/talents/living-darkness.md");
    expect(living.body).toContain("#### Dark Minion Simplified Stat Block");
    expect(living.body).toContain("#### Shadow Lurk Simplified Stat Block");
    const cloak = readEntry("power/spheres/dark/talents/cloak.md");
    expect(cloak.body).toContain("### Darkvision (meld)");
    expect(cloak.body).toContain('Rules Clarification: "Darkened Area"');
    const gloom = readEntry("power/spheres/dark/talents/gloom.md");
    expect(gloom.body).toContain("Overlapping Gloom Effects");
  });

  it("emits nine sphere drawbacks with resolvable references", () => {
    const dir = "power/casting-traditions/drawbacks/spheres/dark";
    const ids = mdFiles(dir).map((f) => f.replace(/\.md$/, ""));
    expect([...ids].sort()).toEqual([...EXPECTED_IDS.drawback].sort());
    for (const id of ids) {
      const { fm } = readEntry(`${dir}/${id}.md`);
      for (const other of (fm.incompatible as string[] | undefined) ?? []) {
        expect(ids).toContain(other);
      }
    }
    expect(readEntry(`${dir}/shadowy-storage.md`).fm.grants).toEqual([
      { id: "shadow-stash" },
    ]);
    expect(readEntry(`${dir}/shadowy-storage.md`).fm.tags).toEqual([
      "utility-start",
    ]);
    expect(readEntry(`${dir}/darkness-speciality.md`).fm.repeat).toEqual({
      max: 2,
    });
  });

  it("files feats by category with the right dual sphere", () => {
    const dual: Record<string, string> = {
      "dark-monuments": "war",
      "ecliptic-transformation": "alteration",
      "guarding-dark": "protection",
      "minions-of-the-deathlord": "death",
      "night-sky": "light",
      "nightmare-caller": "conjuration",
      "paranoia-agent": "mind",
      "seeing-shadows": "illusion",
      "shadow-defender": "guardian",
      "umbral-transposition": "warp",
    };
    for (const [id, sphere] of Object.entries(dual)) {
      const { fm } = readEntry(`power/feats/dark/${id}.md`);
      expect(fm.sphere).toBe("dark");
      expect(fm.dualSphere).toBe(sphere);
      expect(fm.tags).toContain("dual-sphere");
    }
    expect(readEntry("power/feats/dark/blackened-terrain.md").fm.tags).toEqual([
      "defiler",
      "drawback",
    ]);
    expect(readEntry("power/feats/dark/shadow-boxer.md").fm.tags).toEqual([
      "combat",
    ]);
    expect(readEntry("power/feats/dark/shadow-defender.md").fm.tags).toEqual([
      "champion",
      "combat",
      "dual-sphere",
    ]);
    const twilight = readEntry("power/feats/teamwork/twilight-adept.md");
    expect(twilight.fm.sphere).toBe("dark");
    expect(twilight.fm.tags).toEqual(["teamwork"]);
    expect(readEntry("power/feats/general/defiant-magic.md").fm.tags).toEqual(
      [],
    );
    expect(readEntry("power/feats/dark/nightmare-caller.md").body).toContain(
      "### Darkveil",
    );
    expect(readEntry("power/feats/dark/paranoia-agent.md").body).toContain(
      "### Memory Hole (darkness)",
    );
  });

  it("only uses tags defined somewhere in the repository", () => {
    const known = loadKnownTagIds(CONTENT_DIR);
    for (const dir of [
      "power/spheres/dark/talents",
      "power/feats/dark",
      "power/casting-traditions/drawbacks/spheres/dark",
    ]) {
      for (const file of mdFiles(dir)) {
        const tags = (readEntry(`${dir}/${file}`).fm.tags ?? []) as string[];
        for (const tag of tags)
          expect(known.has(tag), `${file}: ${tag}`).toBe(true);
      }
    }
  });
});

describe.skipIf(!ARCHIVE_DIR)("parse-polished-dark: archive round trip", () => {
  it("regenerates the committed files byte for byte with no errors", () => {
    const plan = buildPlan({
      archiveDir: ARCHIVE_DIR as string,
      contentDir: CONTENT_DIR,
    });
    expect(plan.errors).toEqual([]);
    expect(plan.entries).toHaveLength(56);
    for (const entry of plan.entries) {
      const committed = fs.readFileSync(
        path.join(CONTENT_DIR, entry.relPath),
        "utf8",
      );
      expect(committed, entry.relPath).toBe(entry.content);
    }
  });
});
