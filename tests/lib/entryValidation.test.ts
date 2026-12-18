import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateInventoryItem } from "../../scripts/lib/entry-validation.mjs";
import {
  analyzeTokenDiff,
  detectRawMarkupLeaks,
  shortSha256,
  tokenizeRules,
} from "../../scripts/lib/entry-validation-diff.mjs";
import { parseSourcePage } from "../../scripts/lib/inventory-evidence.mjs";
import {
  renderValidationReport,
  runValidation,
} from "../../scripts/validate-entries.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makePage(overrides: Record<string, unknown> = {}) {
  return {
    slug: "sample-sphere",
    title: "Sample Sphere",
    system: "might",
    category: "sphere",
    items: [],
    ...overrides,
  };
}

describe("entry-validation-diff", () => {
  it("normalizes Wikidot and Markdown links, signs, commas, contractions, and notes", () => {
    const wiki = [
      "You gain a +2 bonus and suffer −1d6 damage, costing 1,000 gp.",
      "See [[[Destruction|Destruction sphere]]]^^USoP^^ [Apoc].",
      "You can't use this if you don't have martial focus.",
      "^^**Note:** This note stays in rules prose.^^",
    ].join("\n");
    const md = [
      "You gain a +2 bonus and suffer -1d6 damage, costing 1000 gp.",
      "See [Destruction sphere](@power:sphere:destruction).",
      "You cannot use this if you do not have martial focus.",
      "**Note:** This note stays in rules prose.",
    ].join("\n");

    expect(tokenizeRules(wiki)).toEqual(tokenizeRules(md));
    expect(tokenizeRules("Grant +2 and -1d8")).toContain("+2");
    expect(tokenizeRules("Grant +2 and -1d8")).toContain("-1d8");
    expect(shortSha256("abc")).toBe(shortSha256("abc"));
    expect(shortSha256("abc")).toHaveLength(16);
  });

  it("detects raw Wikidot markup and Source lines left in Markdown bodies", () => {
    expect(
      detectRawMarkupLeaks(
        "Clean **Markdown** with [links](@power:sphere:dark).",
      ),
    ).toEqual([]);
    expect(
      detectRawMarkupLeaks(
        "See [[[Dark]]] in [[tabview]] ##993300|red##\n||~ Col ||\n*Source: Book*",
      ),
    ).toEqual([
      "wikidot-link",
      "wikidot-directive",
      "wikidot-color",
      "wikidot-table-header",
      "raw-source-line",
    ]);
  });

  it("flags changed dice, signs, ordinals, negations, and short-sentence drops", () => {
    const src = tokenizeRules(
      "At 4th level you gain a +2 bonus and deal 1d6 fire damage. You cannot use this while fatigued.",
    );
    const altered = tokenizeRules(
      "At 1st level you gain a -2 bonus and deal 1d8 fire damage. You can use this while fatigued.",
    );
    const diff = analyzeTokenDiff(src, altered);
    expect(diff.changedNumbers).toEqual(
      expect.arrayContaining(["4th -> 1st", "+2 -> -2", "1d6 -> 1d8"]),
    );
    expect(diff.changedNegations).toContain("-cannot");

    const droppedShort = analyzeTokenDiff(
      tokenizeRules(
        "Spend one spell point to summon a blade. This lasts one minute.",
      ),
      tokenizeRules("Spend one spell point to summon a blade."),
    );
    expect(droppedShort.missingWords).toBe(4);
    expect(droppedShort.changedNumbers).toContain("-one");
  });

  it("aligns trailing extra words at the end instead of shifting to the start", () => {
    const src = tokenizeRules(
      "Alpha beta gamma delta epsilon zeta eta theta iota kappa.",
    );
    const target = tokenizeRules(
      "Alpha beta gamma delta epsilon zeta eta theta iota kappa trailing bonus 3rd clause.",
    );
    const diff = analyzeTokenDiff(src, target);
    expect(diff.recall).toBe(1);
    expect(diff.extraSamples[0]).toContain("trailing bonus");
    expect(diff.extraSamples[0]).not.toContain("alpha beta");
  });

  it("ignores edge padding in shared-window mode while still catching internal insertions", () => {
    const src = tokenizeRules(
      "You gain a shield bonus to AC against ranged attacks.",
    );
    const padded = tokenizeRules(
      "sibling 5th not You gain a shield bonus to AC against ranged attacks. next +2 unless",
    );
    const paddedDiff = analyzeTokenDiff(src, padded, { ignoreEdgeExtra: true });
    expect(paddedDiff.recall).toBe(1);
    expect(paddedDiff.changedNumbers).toEqual([]);
    expect(paddedDiff.changedNegations).toEqual([]);

    const injected = tokenizeRules(
      "You do not gain a +3 shield bonus to AC against ranged attacks.",
    );
    const injectedDiff = analyzeTokenDiff(src, injected, {
      ignoreEdgeExtra: true,
    });
    expect(injectedDiff.changedNumbers).toContain("++3");
    expect(injectedDiff.changedNegations).toContain("+not");
  });

  it("clamps fallbackGramDiff precision to 1 and keeps fallback special diffs under ignoreEdgeExtra", () => {
    const repeated = Array.from(
      { length: 120 },
      () => "alpha beta gamma delta",
    );
    const src = tokenizeRules(repeated.join(" "));
    const target = tokenizeRules(
      "alpha beta gamma delta cannot deal 9d6 extra unique words here",
    );
    const diff = analyzeTokenDiff(src, target, { ignoreEdgeExtra: true });
    expect(diff.precision).toBeLessThanOrEqual(1);
    expect(diff.changedNumbers).toContain("+9d6");
    expect(diff.changedNegations).toContain("+cannot");
  });
});

describe("validateInventoryItem", () => {
  it("marks clean standalone entries exact even with Wikidot source lines and notes", () => {
    const parsedSource = parseSourcePage(
      [
        "++++ Salve (formulae)",
        "^^**Source:** Spheres of Might^^",
        "**Craft DC:** 15",
        "",
        "You create a poultice that heals 1d8 damage.",
        "",
        "^^**Note:** Salves can stop bleeding and can't heal constructs.^^",
      ].join("\n"),
    );
    const rawMarkdown = [
      "---",
      'id: "salve"',
      'name: "Salve"',
      'tier: "basic"',
      "---",
      "",
      "**Craft DC:** 15",
      "",
      "You create a poultice that heals 1d8 damage.",
      "",
      "**Note:** Salves can stop bleeding and cannot heal constructs.",
    ].join("\n");

    const result = validateInventoryItem({
      page: makePage(),
      item: {
        id: "salve",
        name: "Salve (formulae)",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/spheres/alchemy/talents/salve.md",
      },
      parsedSource,
      rawMarkdown,
      isSharedFile: false,
    });

    expect(result.verdict).toBe("exact");
    expect(result.recall).toBe(1);
    expect(result.precision).toBe(1);
    expect(result.sourceLine).toBe(1);
  });

  it("keeps body magic-item stats intact after leading blank lines instead of double-stripping", () => {
    const parsedSource = parseSourcePage(
      [
        "+++ Arcane Orrery",
        "**Aura** moderate Illusion; **CL** 10th",
        "**Slot** none; **Price** 10,000 gp; **Weight** 5 lbs.",
        "",
        "Setting up the arcane orrery is a standard action.",
      ].join("\n"),
    );
    const rawMarkdown = [
      "---",
      'id: "arcane-orrery"',
      'name: "Arcane Orrery"',
      'aura: "moderate Illusion"',
      'casterLevel: "10th"',
      'slot: "none"',
      'price: "10,000 gp"',
      'weight: "5 lbs"',
      "---",
      "",
      "**Aura** moderate Illusion; **CL** 10th",
      "**Slot** none; **Price** 10,000 gp; **Weight** 5 lbs.",
      "",
      "Setting up the arcane orrery is a standard action.",
    ].join("\n");

    const result = validateInventoryItem({
      page: makePage({ category: "items", system: "power" }),
      item: {
        id: "arcane-orrery",
        name: "Arcane Orrery",
        kind: "item",
        status: "ported",
        repo_path: "src/content/book/power/magic-items/arcane-orrery.md",
      },
      parsedSource,
      rawMarkdown,
      isSharedFile: false,
    });

    expect(result.verdict).toBe("exact");
    expect(result.changedNumbers).toBeUndefined();
  });

  it("verifies moved frontmatter metadata and flags missing prerequisite numbers", () => {
    const parsedSource = parseSourcePage(
      [
        "++++ Collapse Manipulator",
        "**Associated Sphere:** Dark",
        "**Feat:** Event Horizon",
        "**Incompatible:** Light Bender",
        "",
        "When you create darkness, you must apply Gravity Well.",
      ].join("\n"),
    );
    const matchingMd = [
      "---",
      "id: collapse-manipulator",
      "name: Collapse Manipulator",
      "spheres:",
      "  - dark",
      "grants:",
      "  - label: Event Horizon",
      "incompatible:",
      "  - light-bender",
      "---",
      "",
      "When you create darkness, you must apply Gravity Well.",
    ].join("\n");

    const ok = validateInventoryItem({
      page: makePage({ category: "traditions", system: "power" }),
      item: {
        id: "collapse-manipulator",
        name: "Collapse Manipulator",
        kind: "drawback",
        status: "ported",
        repo_path: "src/content/book/power/traditions/collapse-manipulator.md",
      },
      parsedSource,
      rawMarkdown: matchingMd,
      isSharedFile: false,
    });
    expect(ok.verdict).toBe("equivalent");

    const prereqSource = parseSourcePage(
      [
        "++++ Deep Strike",
        "**Prerequisites:** Base attack bonus +6, 5th level.",
        "",
        "You deal extra precision damage on a critical hit.",
      ].join("\n"),
    );
    const badPrereqMd = [
      "---",
      "id: deep-strike",
      "name: Deep Strike",
      'requires: "Base attack bonus +6"',
      "---",
      "",
      "You deal extra precision damage on a critical hit.",
    ].join("\n");

    const bad = validateInventoryItem({
      page: makePage(),
      item: {
        id: "deep-strike",
        name: "Deep Strike",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/talents/deep-strike.md",
      },
      parsedSource: prereqSource,
      rawMarkdown: badPrereqMd,
      isSharedFile: false,
    });
    expect(bad.verdict).toBe("mismatch");
    expect(bad.changedNumbers).toContain("meta:-5th");

    const wordAndNegSource = parseSourcePage(
      [
        "++++ Strict Step",
        "**Prerequisites:** Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi without twice.",
        "",
        "You move swiftly across rough terrain.",
      ].join("\n"),
    );
    const missingNegMd = [
      "---",
      "id: strict-step",
      "name: Strict Step",
      'requires: "Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi"',
      "---",
      "",
      "You move swiftly across rough terrain.",
    ].join("\n");
    const missingNeg = validateInventoryItem({
      page: makePage(),
      item: {
        id: "strict-step",
        name: "Strict Step",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/talents/strict-step.md",
      },
      parsedSource: wordAndNegSource,
      rawMarkdown: missingNegMd,
      isSharedFile: false,
    });
    expect(missingNeg.verdict).toBe("mismatch");
    expect(missingNeg.changedNumbers).toContain("meta:-twice");
    expect(missingNeg.changedNegations).toContain("meta:-without");

    const partialMetaSource = parseSourcePage(
      [
        "++++ Long Prereq",
        "**Prerequisites:** Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon extra.",
        "",
        "You move swiftly across rough terrain.",
      ].join("\n"),
    );
    const partialMetaMd = [
      "---",
      "id: long-prereq",
      "name: Long Prereq",
      'requires: "Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon"',
      "---",
      "",
      "You move swiftly across rough terrain.",
    ].join("\n");
    const partialMeta = validateInventoryItem({
      page: makePage(),
      item: {
        id: "long-prereq",
        name: "Long Prereq",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/talents/long-prereq.md",
      },
      parsedSource: partialMetaSource,
      rawMarkdown: partialMetaMd,
      isSharedFile: false,
    });
    expect(partialMeta.verdict).toBe("minor-drift");
  });

  it("flags blended extra text and raw markup leaks on standalone files", () => {
    const parsedSource = parseSourcePage(
      [
        "++++ Quick Step",
        "You move 10 feet as a swift action without provoking attacks.",
      ].join("\n"),
    );
    const blendedMd = [
      "---",
      "id: quick-step",
      "name: Quick Step",
      "---",
      "",
      "You move 10 feet as a swift action without provoking attacks.",
      "Unrelated extra paragraph copied from a different talent in error.",
    ].join("\n");

    const blended = validateInventoryItem({
      page: makePage(),
      item: {
        id: "quick-step",
        name: "Quick Step",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/talents/quick-step.md",
      },
      parsedSource,
      rawMarkdown: blendedMd,
      isSharedFile: false,
    });
    expect(blended.verdict).toBe("mismatch");
    expect(blended.precision).toBeLessThan(0.9);

    const leakedMd = [
      "---",
      "id: quick-step",
      "name: Quick Step",
      "---",
      "",
      "You move 10 feet as a swift action without provoking attacks.",
      "*Source: Spheres of Might*",
    ].join("\n");
    const leaked = validateInventoryItem({
      page: makePage(),
      item: {
        id: "quick-step",
        name: "Quick Step",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/talents/quick-step.md",
      },
      parsedSource,
      rawMarkdown: leakedMd,
      isSharedFile: false,
    });
    expect(leaked.verdict).toBe("mismatch");
    expect(leaked.leaks).toContain("raw-source-line");
  });

  it("slices class-scoped FCB bullets cleanly inside shared race-grouped files", () => {
    const parsedSource = parseSourcePage(
      [
        "++ Favored Class Bonuses",
        "**Aasimar:** Gain +1/6 of a granted talent for 1 customized weapon.",
      ].join("\n"),
    );
    const sharedMd = [
      "---",
      "id: practitioner-fcbs",
      "name: Practitioner FCBs",
      "---",
      "",
      "### Aasimar",
      "",
      "**Armiger:** Gain +1/6 of a granted talent for 1 customized weapon.",
      "",
      "**Blacksmith:** Gain +1/8 of a blacksmith insight.",
    ].join("\n");

    const result = validateInventoryItem({
      page: makePage({ slug: "armiger", title: "Armiger", category: "class" }),
      item: {
        id: "armiger-fcb-aasimar",
        name: "FCB: Aasimar",
        kind: "fcb",
        status: "ported",
        repo_path: "src/content/book/might/articles/practitioner-fcbs.md",
      },
      parsedSource,
      rawMarkdown: sharedMd,
      isSharedFile: true,
    });

    expect(result.verdict).toBe("exact");
    expect(result.mode).toBe("shared-section");
    expect(result.precision).toBe(1);
  });

  it("extracts archetype preambles past sideboxes and stops at bold sibling features", () => {
    const parsedSource = parseSourcePage(
      [
        "title:Adamant Guardian",
        "parent:sentinel",
        '[[div class="noselect" style="float:right; width: 20%"]]',
        "**Spheres of Might**",
        "$19.99",
        "[[/div]]Adamant guardians are stalwart warriors who protect allies.",
        "",
        "**Adamant Soul (Ex):** Gain the patrol package instead of challenge.",
      ].join("\n"),
    );
    const rawMarkdown = [
      "---",
      "id: adamant-guardian",
      "name: Adamant Guardian",
      "---",
      "",
      "Adamant guardians are stalwart warriors who protect allies.",
    ].join("\n");

    const page = makePage({
      slug: "adamant-guardian",
      title: "Adamant Guardian",
      category: "archetype",
      items: [
        { id: "adamant-guardian", name: "Adamant Guardian", kind: "archetype" },
        {
          id: "adamant-soul",
          name: "Adamant Soul (Ex)",
          kind: "archetype-feature",
        },
      ],
    });
    const result = validateInventoryItem({
      page,
      item: {
        id: "adamant-guardian",
        name: "Adamant Guardian",
        kind: "archetype",
        status: "ported",
        repo_path: "src/content/book/might/archetypes/adamant-guardian.md",
      },
      parsedSource,
      rawMarkdown,
      isSharedFile: false,
    });

    expect(result.verdict).toBe("exact");
  });

  it("validates single-item full pages and reports missing and unlocated items", () => {
    const buildSource = parseSourcePage(
      [
        "title:The Assassin (Sample Character)",
        "parent:start",
        "[[html]]",
        "<div>widget</div>",
        "[[/html]]",
        "[[module ListPages category='builds']]",
        "[[module CSS]]",
        ".ignored { color: red; }",
        "[[/module]]",
        "Intro paragraph for the build.",
        "",
        "**The Assassin**",
        "Human Troubadour 1",
        "",
        "++ Defense",
        "**AC** 13, **hp** 9",
      ].join("\n"),
    );
    const buildMd = [
      "---",
      "id: assassin-sample-character",
      "name: The Assassin (Sample Character)",
      "---",
      "",
      "Intro paragraph for the build.",
      "",
      "**The Assassin**",
      "Human Troubadour 1",
      "",
      "### Defense",
      "",
      "**AC** 13, **hp** 9",
    ].join("\n");

    const buildRes = validateInventoryItem({
      page: makePage({
        slug: "assassin-sample-character",
        title: "The Assassin (Sample Character)",
        category: "example-build",
      }),
      item: {
        id: "assassin-sample-character",
        name: "The Assassin (Sample Character)",
        kind: "other",
        status: "ported",
        repo_path:
          "src/content/book/champions/articles/assassin-sample-character.md",
      },
      parsedSource: buildSource,
      rawMarkdown: buildMd,
      isSharedFile: false,
      isSingleItemPage: true,
    });
    expect(buildRes.verdict).toBe("exact");

    const missingRes = validateInventoryItem({
      page: makePage(),
      item: {
        id: "missing-talent",
        name: "Missing Talent",
        kind: "talent",
        status: "missing",
        repo_path: null,
      },
      parsedSource: buildSource,
      rawMarkdown: null,
      isSharedFile: false,
    });
    expect(missingRes.verdict).toBe("missing");

    const unlocatedRes = validateInventoryItem({
      page: makePage(),
      item: {
        id: "ghost-entry",
        name: "Ghost Entry",
        kind: "talent",
        status: "ported",
        repo_path: "src/content/book/might/talents/ghost-entry.md",
      },
      parsedSource: buildSource,
      rawMarkdown: "---\nid: ghost-entry\n---\nSome prose.",
      isSharedFile: false,
    });
    expect(unlocatedRes.verdict).toBe("unlocated");
  });
});

describe("runValidation and renderValidationReport", () => {
  it("treats cross-page references to the same standalone talent as standalone and renders report", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "entry-val-"));
    tempDirs.push(root);
    const archiveDir = path.join(root, "archive");
    const talentRel =
      "src/content/usop/power/spheres/weather/talents/climate.md";
    const talentFull = path.join(root, talentRel);
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.mkdirSync(path.dirname(talentFull), { recursive: true });

    fs.writeFileSync(
      path.join(archiveDir, "weather.txt"),
      "++++ Climate\nWhen controlling weather, spend a spell point for a 2 mile radius.\n",
    );
    fs.writeFileSync(
      path.join(archiveDir, "advanced-talents.txt"),
      "++++ Climate\nWhen controlling weather, spend a spell point for a 2 mile radius.\n",
    );
    fs.writeFileSync(
      talentFull,
      "---\nid: climate\nname: Climate\n---\n\nWhen controlling weather, spend a spell point for a 2 mile radius.\n",
    );

    const invPath = path.join(root, "inventory.json");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        pages: [
          {
            slug: "weather",
            title: "Weather",
            file: "weather.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            repo_paths: [talentRel],
            items: [
              {
                id: "climate",
                name: "Climate",
                kind: "talent",
                status: "ported",
                repo_path: talentRel,
              },
            ],
          },
          {
            slug: "advanced-talents",
            title: "Advanced Talents",
            file: "advanced-talents.txt",
            system: "power",
            category: "rules",
            status: "ported",
            repo_paths: [talentRel],
            items: [
              {
                id: "climate",
                name: "Climate",
                kind: "talent",
                status: "ported",
                repo_path: talentRel,
              },
            ],
          },
        ],
      }),
    );

    const run = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: root,
    });
    expect(run.results).toHaveLength(2);
    expect(run.results.every((r) => r.mode === "standalone")).toBe(true);
    expect(run.results.every((r) => r.verdict === "exact")).toBe(true);

    const report = renderValidationReport(run);
    expect(report).toContain("# Per-Entry Wikidot Archive Validation Report");
    expect(report).toContain("| **exact** | 2 | 100.0% |");
  });

  it("annotates original Wikidot self-conflicts with exactOnPage and separates them in report", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "entry-conflict-"));
    tempDirs.push(root);
    const archiveDir = path.join(root, "archive");
    const talentRel =
      "src/content/usop/power/spheres/destruction/talents/calamity.md";
    const talentFull = path.join(root, talentRel);
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.mkdirSync(path.dirname(talentFull), { recursive: true });

    fs.writeFileSync(
      path.join(archiveDir, "destruction.txt"),
      "++++ Calamity\nRequires caster level 10th. Deal double blast area.\n",
    );
    fs.writeFileSync(
      path.join(archiveDir, "advanced-talents.txt"),
      "++++ Calamity\nRequires 15th CL. Deal triple blast area.\n",
    );
    fs.writeFileSync(
      talentFull,
      "---\nid: calamity\nname: Calamity\n---\n\nRequires caster level 10th. Deal double blast area.\n",
    );

    const invPath = path.join(root, "inventory.json");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        pages: [
          {
            slug: "destruction",
            title: "Destruction",
            file: "destruction.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            repo_paths: [talentRel],
            items: [
              {
                id: "calamity",
                name: "Calamity",
                kind: "talent",
                status: "ported",
                repo_path: talentRel,
              },
            ],
          },
          {
            slug: "advanced-talents",
            title: "Advanced Talents",
            file: "advanced-talents.txt",
            system: "power",
            category: "rules",
            status: "ported",
            repo_paths: [talentRel],
            items: [
              {
                id: "calamity",
                name: "Calamity",
                kind: "talent",
                status: "ported",
                repo_path: talentRel,
              },
            ],
          },
        ],
      }),
    );

    const run = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: root,
    });
    const advRow = run.results.find((r) => r.page === "advanced-talents");
    expect(advRow?.verdict).toBe("mismatch");
    expect(advRow?.exactOnPage).toBe("destruction");

    const report = renderValidationReport(run);
    expect(report).toContain(
      "Original Wikidot Self-Conflicts (Exact on Canonical Page)",
    );
    expect(report).toContain("exact on destruction");
    expect(report).toContain("**0** `mismatch`");
  });

  it("does not cross-annotate distinct items in a shared file when stripped names collide", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "entry-shared-id-"));
    tempDirs.push(root);
    const archiveDir = path.join(root, "archive");
    const sharedRel = "src/content/som/might/articles/practitioner-fcbs.md";
    const sharedFull = path.join(root, sharedRel);
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.mkdirSync(path.dirname(sharedFull), { recursive: true });

    fs.writeFileSync(
      path.join(archiveDir, "armiger.txt"),
      "++ Favored Class Bonuses\n**Aasimar:** Gain +1/6 of a granted talent.\n",
    );
    fs.writeFileSync(
      path.join(archiveDir, "sentinel.txt"),
      "++ Favored Class Bonuses\n**Goblin:** Gain +1 bonus to CMD against drag combat maneuvers.\n",
    );
    fs.writeFileSync(
      sharedFull,
      [
        "---",
        "id: practitioner-fcbs",
        "name: Practitioner FCBs",
        "---",
        "",
        "### Aasimar",
        "**Armiger:** Gain +1/6 of a granted talent.",
        "",
        "### Goblin",
        "**Sentinel:** Gain +1 bonus to CMD against pull combat maneuvers.",
      ].join("\n"),
    );

    const invPath = path.join(root, "inventory.json");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        pages: [
          {
            slug: "armiger",
            title: "Armiger",
            file: "armiger.txt",
            system: "might",
            category: "class",
            status: "ported",
            repo_paths: [sharedRel],
            items: [
              {
                id: "armiger-fcb-aasimar",
                name: "FCB: Aasimar",
                kind: "fcb",
                status: "ported",
                repo_path: sharedRel,
              },
            ],
          },
          {
            slug: "sentinel",
            title: "Sentinel",
            file: "sentinel.txt",
            system: "might",
            category: "class",
            status: "ported",
            repo_paths: [sharedRel],
            items: [
              {
                id: "sentinel-fcb-goblin",
                name: "FCB: Goblin",
                kind: "fcb",
                status: "ported",
                repo_path: sharedRel,
              },
            ],
          },
        ],
      }),
    );

    const run = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: root,
    });
    const armigerRow = run.results.find((r) => r.id === "armiger-fcb-aasimar");
    const sentinelRow = run.results.find((r) => r.id === "sentinel-fcb-goblin");
    expect(armigerRow?.verdict).toBe("exact");
    expect(sentinelRow?.verdict).toBe("mismatch");
    expect(sentinelRow?.exactOnPage).toBeUndefined();
  });

  it("trims bold child traits on container features only when ported to separate files", () => {
    const parsedSource = parseSourcePage(
      [
        "++ Hypnotism (Su)",
        "An eliciter manipulates another with a look and a word.",
        "",
        "**Fascinate**",
        "The target becomes fascinated for 1 round per level.",
      ].join("\n"),
    );
    const introMd = [
      "---",
      'id: "eliciter-hypnotism-su"',
      'name: "Hypnotism (Su)"',
      "isTraitContainer: true",
      "---",
      "",
      "An eliciter manipulates another with a look and a word.",
    ].join("\n");
    const containerItem = {
      id: "hypnotism-su",
      name: "Hypnotism (Su)",
      kind: "class-feature",
      status: "ported",
      repo_path:
        "src/content/usop/power/class-features/eliciter-hypnotism-su.md",
    };

    const separated = validateInventoryItem({
      page: makePage({
        slug: "eliciter",
        items: [
          containerItem,
          {
            id: "eliciter-hypnotism-fascinate",
            name: "Fascinate",
            kind: "class-trait",
            status: "ported",
            repo_path:
              "src/content/usop/power/class-traits/eliciter-fascinate.md",
          },
        ],
      }),
      item: containerItem,
      parsedSource,
      rawMarkdown: introMd,
      isSharedFile: false,
      hasSiblingFiles: true,
    });
    expect(separated.verdict).toBe("exact");

    const missingChild = validateInventoryItem({
      page: makePage({
        slug: "eliciter",
        items: [
          containerItem,
          {
            id: "eliciter-hypnotism-fascinate",
            name: "Fascinate",
            kind: "class-trait",
            status: "missing",
            repo_path: null,
          },
        ],
      }),
      item: containerItem,
      parsedSource,
      rawMarkdown: introMd,
      isSharedFile: false,
      hasSiblingFiles: true,
    });
    expect(missingChild.verdict).toBe("mismatch");

    const sameFileChild = validateInventoryItem({
      page: makePage({
        slug: "eliciter",
        items: [
          containerItem,
          {
            id: "eliciter-hypnotism-fascinate",
            name: "Fascinate",
            kind: "class-trait",
            status: "ported",
            repo_path: containerItem.repo_path,
          },
        ],
      }),
      item: containerItem,
      parsedSource,
      rawMarkdown: introMd,
      isSharedFile: false,
      hasSiblingFiles: true,
    });
    expect(sameFileChild.verdict).toBe("mismatch");
  });

  it("preserves Wiki Note superscripts and verifies choice exclusivity for Feat or-lists", () => {
    const wikiNoteSource = parseSourcePage(
      [
        "++++ Limited Nature",
        "You gain only one geomancing ability.",
        "^^**Wiki Note:** This means you don't have a base geomancing package.^^",
      ].join("\n"),
    );
    const wikiNoteMd = [
      "---",
      "id: limited-nature",
      "name: Limited Nature",
      "---",
      "",
      "You gain only one geomancing ability.",
      "",
      "**Wiki Note:** This means you don't have a base geomancing package.",
    ].join("\n");
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "casting-traditions",
          system: "power",
          category: "traditions",
        }),
        item: {
          id: "limited-nature",
          name: "Limited Nature",
          kind: "drawback",
          status: "ported",
          repo_path: "src/content/usop/power/drawbacks/limited-nature.md",
        },
        parsedSource: wikiNoteSource,
        rawMarkdown: wikiNoteMd,
        isSharedFile: false,
      }).verdict,
    ).toBe("exact");

    const featOrSource = parseSourcePage(
      [
        "++++ Propagandist",
        "**Associated Sphere:** War",
        "**Feat:** Asymmetrical Warfare or Enhanced Vigilance",
        "",
        "Only affected creatures can be targeted by your Rally ability.",
      ].join("\n"),
    );
    const makeFeatOrMd = (withChoices: boolean) =>
      [
        "---",
        "id: propagandist",
        "name: Propagandist",
        "spheres:",
        "  - war",
        "grants:",
        "  - id: asymmetrical-warfare",
        "    kind: feat",
        "  - id: enhanced-vigilance",
        "    kind: feat",
        ...(withChoices
          ? [
              "choices:",
              "  - id: propagandist-feat",
              "    label: Propagandist feat",
              "    selector: feat",
              "    min: 1",
              "    max: 1",
              "    options:",
              "      - id: asymmetrical-warfare",
              "        label: Asymmetrical Warfare",
              "      - id: enhanced-vigilance",
              "        label: Enhanced Vigilance",
            ]
          : []),
        "---",
        "",
        "Only affected creatures can be targeted by your Rally ability.",
      ].join("\n");

    const page = makePage({
      slug: "casting-traditions",
      system: "power",
      category: "traditions",
    });
    const item = {
      id: "propagandist",
      name: "Propagandist",
      kind: "drawback",
      status: "ported",
      repo_path: "src/content/book/power/drawbacks/propagandist.md",
    };
    expect(
      validateInventoryItem({
        page,
        item,
        parsedSource: featOrSource,
        rawMarkdown: makeFeatOrMd(true),
        isSharedFile: false,
      }).verdict,
    ).toBe("equivalent");
    expect(
      validateInventoryItem({
        page,
        item,
        parsedSource: featOrSource,
        rawMarkdown: makeFeatOrMd(false),
        isSharedFile: false,
      }).verdict,
    ).toBe("mismatch");
  });

  it("validates structured tradition YAML strictly and rejects any wrong field, count, number, or prose", () => {
    const parsedSource = parseSourcePage(
      [
        "++++ Sample Tradition",
        "Casters of this tradition draw magic from disciplined study.",
        "",
        "**Magic Type:** Arcane",
        "**Casting Ability Modifier:** Wisdom",
        "**Drawbacks:** Extended Casting x2, Skilled Casting (Perform (any)); Meld Into Dark and Shadowed Brew (Dark), Material Focus (Creation, chosen element)",
        "**Boons:** Empowered Abilities or Fortified Casting, +1 spell point, +1 per three levels in casting classes.",
      ].join("\n"),
    );

    const makeMd = (
      overrides: {
        magicType?: string;
        camAbility?: string;
        extCount?: number;
        includeMatFocusDetails?: boolean;
        includeBothChoices?: boolean;
        spInterval?: string;
        body?: string;
      } = {},
    ) => {
      const {
        magicType = "arcane",
        camAbility = "wis",
        extCount = 2,
        includeMatFocusDetails = true,
        includeBothChoices = true,
        spInterval = "3",
        body = "Casters of this tradition draw magic from disciplined study.",
      } = overrides;
      return [
        "---",
        "id: sample-tradition",
        "name: Sample Tradition",
        `magicType: ${magicType}`,
        "cam:",
        "  mode: fixed",
        `  abilities: [${camAbility}]`,
        "drawbacks:",
        "  - id: extended-casting",
        ...(extCount > 1 ? [`    count: ${extCount}`] : []),
        "  - id: skilled-casting",
        "    option: Perform (any)",
        "sphereDrawbacks:",
        "  - id: meld-into-dark",
        "    sphere: dark",
        "  - id: shadowed-brew",
        "    sphere: dark",
        "  - id: material-focus",
        ...(includeMatFocusDetails
          ? ["    sphere: creation", "    option: chosen element"]
          : []),
        "boons: []",
        "choices:",
        "  - id: sample-boon",
        "    label: Sample boon",
        "    selector: boon",
        "    min: 1",
        "    max: 1",
        "    options:",
        "      - id: empowered-abilities",
        "        label: Empowered Abilities",
        ...(includeBothChoices
          ? [
              "      - id: fortified-casting",
              "        label: Fortified Casting",
            ]
          : []),
        "notes:",
        `  - "+1 spell point, +1 per ${spInterval} levels in casting classes."`,
        "---",
        "",
        body,
      ].join("\n");
    };

    const runTrad = (rawMarkdown: string) =>
      validateInventoryItem({
        page: makePage({
          slug: "casting-traditions-2",
          system: "power",
          category: "traditions",
        }),
        item: {
          id: "sample-tradition",
          name: "Sample Tradition",
          kind: "tradition",
          section: "Custom Traditions",
          status: "ported",
          repo_path: "src/content/usop/power/traditions/sample-tradition.md",
        },
        parsedSource,
        rawMarkdown,
        isSharedFile: false,
      });

    expect(runTrad(makeMd()).verdict).toBe("equivalent");
    expect(runTrad(makeMd({ magicType: "divine" })).verdict).toBe("mismatch");
    expect(runTrad(makeMd({ camAbility: "int" })).verdict).toBe("mismatch");
    expect(runTrad(makeMd({ extCount: 1 })).verdict).toBe("mismatch");
    expect(runTrad(makeMd({ includeMatFocusDetails: false })).verdict).toBe(
      "mismatch",
    );
    expect(runTrad(makeMd({ includeBothChoices: false })).verdict).toBe(
      "mismatch",
    );
    expect(runTrad(makeMd({ spInterval: "6" })).verdict).toBe("mismatch");
    expect(runTrad(makeMd({ body: "" })).verdict).toBe("mismatch");
    expect(
      runTrad(
        makeMd({
          body: "Casters of this tradition never draw magic from disciplined study.",
        }),
      ).verdict,
    ).toBe("mismatch");

    const missingSphereOnlyMd = makeMd().replace("    sphere: creation\n", "");
    expect(runTrad(missingSphereOnlyMd).verdict).toBe("mismatch");

    const leakedChoiceSelectionsMd = makeMd()
      .replace("    option: chosen element\n", "")
      .replace(
        "boons: []",
        [
          "boons: []",
          "choiceSelections:",
          "  other-drawback-option:",
          "    - chosen-element",
        ].join("\n"),
      );
    expect(runTrad(leakedChoiceSelectionsMd).verdict).toBe("mismatch");

    const nonArrayChoiceSelectionMd = makeMd().replace(
      "boons: []",
      ["boons: []", "choiceSelections:", "  material-focus-bad: 42"].join("\n"),
    );
    expect(runTrad(nonArrayChoiceSelectionMd).verdict).toBe("equivalent");
  });

  it("preserves numbered rules footnotes in ^^...^^ and stops shared callouts at rule dividers", () => {
    const footnoteSource = parseSourcePage(
      [
        "+++ Path of the Anima",
        "| Level | Size |",
        "| 2nd | Small |",
        "^^**1:** When creating a fire elemental, reduce size by one step.^^",
      ].join("\n"),
    );
    const footnoteMd = [
      "---",
      'id: "wraith-path-of-the-anima"',
      'name: "Path of the Anima"',
      "---",
      "",
      "| Level | Size |",
      "| 2nd | Small |",
      "",
      "<sup>**1:** When creating a fire elemental, reduce size by one step.</sup>",
    ].join("\n");
    const footnoteRes = validateInventoryItem({
      page: makePage({ slug: "wraith", category: "class", system: "power" }),
      item: {
        id: "wraith-path-of-the-anima",
        name: "Path of the Anima",
        kind: "class-trait",
        status: "ported",
        repo_path:
          "src/content/usop/power/class-traits/wraith/wraith-path-of-the-anima.md",
      },
      parsedSource: footnoteSource,
      rawMarkdown: footnoteMd,
      isSharedFile: false,
    });
    expect(footnoteRes.verdict).toBe("exact");

    const calloutSource = parseSourcePage(
      [
        "++++ Gross Abilities and Game Tone",
        "You can change the theme of game content like this.",
        "----",
        "Incredibly spiritual raveners devour parts of creatures.",
      ].join("\n"),
    );
    const calloutMd = [
      "---",
      'id: "ravener"',
      'name: "Ravener"',
      "---",
      "",
      "Incredibly spiritual raveners devour parts of creatures.",
      "",
      "#### Gross Abilities and Game Tone",
      "",
      "You can change the theme of game content like this.",
    ].join("\n");
    const calloutRes = validateInventoryItem({
      page: makePage({
        slug: "ravener",
        category: "archetype",
        system: "guile",
      }),
      item: {
        id: "gross-abilities-and-game-tone",
        name: "Gross Abilities and Game Tone",
        kind: "archetype-feature",
        status: "ported",
        repo_path: "src/content/sog/guile/archetypes/ravener.md",
      },
      parsedSource: calloutSource,
      rawMarkdown: calloutMd,
      isSharedFile: true,
    });
    expect(calloutRes.verdict).toBe("exact");
  });

  it("locates inline post-sidebox text, non-edition tabs, standalone bold over italics, incanter specs, and section fallbacks", () => {
    const sideboxParsed = parseSourcePage(
      [
        '[[div class="noselect" style="float:right; width: 20%"]]',
        "[[image box.png]]",
        "**Book**",
        "[[/div]]**Casting:** Replaces normal spells.",
      ].join("\n"),
    );
    const sideboxMd =
      "---\nid: test-casting\nname: Casting\n---\n\nReplaces normal spells.";
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "test-arch",
          category: "archetype",
          system: "power",
        }),
        item: {
          id: "casting",
          name: "Casting",
          kind: "archetype-feature",
          status: "ported",
          repo_path:
            "src/content/b/power/archetype-features/test-arch/casting.md",
        },
        parsedSource: sideboxParsed,
        rawMarkdown: sideboxMd,
        isSharedFile: false,
      }).verdict,
    ).toBe("exact");

    const tabParsed = parseSourcePage(
      [
        "[[tabview]]",
        "[[tab Mythic Archmage]]",
        "**Mythic Surge:** Spend 1 mythic power.",
        "[[/tab]]",
        "[[/tabview]]",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "mythic-spheres",
          category: "rules",
          system: "power",
        }),
        item: {
          id: "mythic-archmage-intro",
          name: "Mythic Archmage Overview",
          section: "Mythic Archmage",
          kind: "rule",
          status: "ported",
          repo_path: "src/content/b/power/articles/mythic-spheres.md",
        },
        parsedSource: tabParsed,
        rawMarkdown:
          "---\nid: mythic-spheres\nname: Mythic Spheres\n---\n\n## Mythic Archmage\n\n**Mythic Surge:** Spend 1 mythic power.\n",
        isSharedFile: true,
      }).verdict,
    ).toBe("exact");

    const boldOverItalicParsed = parseSourcePage(
      [
        "**Order of Steel**\u00a0",
        "//Your loyalty is forged in battle.//",
        "You gain a +1 shield bonus to AC.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "iron-mage",
          category: "archetype",
          system: "power",
        }),
        item: {
          id: "order-of-steel",
          name: "Order of Steel",
          kind: "archetype-feature",
          status: "ported",
          repo_path:
            "src/content/b/power/archetype-features/iron-mage/order-of-steel.md",
        },
        parsedSource: boldOverItalicParsed,
        rawMarkdown:
          "---\nid: order-of-steel\nname: Order of Steel\n---\n\n*Your loyalty is forged in battle.*\n\nYou gain a +1 shield bonus to AC.\n",
        isSharedFile: false,
      }).verdict,
    ).toBe("exact");

    const incanterParsed = parseSourcePage(
      [
        "++ Class Features",
        "+++ List of Sphere Specializations",
        "++++ Alteration",
        "You shift form once per day.",
        "++++ Incanter Sphere Specialization: Technomancy [LG]",
        "Your sprites last longer.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "incanter",
          category: "class",
          system: "power",
        }),
        item: {
          id: "alteration-spec",
          name: "Alteration Sphere Specialization",
          kind: "class-trait",
          status: "ported",
          repo_path: "src/content/b/power/class-traits/incanter/alt.md",
        },
        parsedSource: incanterParsed,
        rawMarkdown:
          "---\nid: alt\nname: Alteration\n---\n\nYou shift form once per day.\n",
        isSharedFile: false,
      }).verdict,
    ).toBe("exact");
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "incanter",
          category: "class",
          system: "power",
        }),
        item: {
          id: "tech-spec",
          name: "Technomancy Sphere Specialization",
          kind: "class-trait",
          status: "ported",
          repo_path: "src/content/b/power/class-traits/incanter/tech.md",
        },
        parsedSource: incanterParsed,
        rawMarkdown:
          "---\nid: tech\nname: Technomancy\n---\n\nYour sprites last longer.\n",
        isSharedFile: false,
      }).verdict,
    ).toBe("exact");
  });

  it("handles empty-preamble root items while catching real preambles", () => {
    const emptyArchSource = parseSourcePage(
      ["**Casting:** Acts as a mid-caster.", "Replaces spells."].join("\n"),
    );
    const rootItem = {
      id: "sphere-oracle",
      name: "Sphere Oracle",
      section: "Root",
      kind: "option",
      status: "ported",
      repo_path: "src/content/b/power/archetypes/sphere-oracle.md",
    };
    const rootPage = makePage({
      slug: "sphere-oracle",
      title: "Sphere Oracle",
      category: "class-options",
      system: "power",
      items: [
        rootItem,
        {
          id: "casting",
          name: "Casting",
          kind: "archetype-feature",
          status: "ported",
          repo_path:
            "src/content/b/power/archetype-features/sphere-oracle/casting.md",
        },
      ],
    });
    expect(
      validateInventoryItem({
        page: rootPage,
        item: rootItem,
        parsedSource: emptyArchSource,
        rawMarkdown:
          "---\nid: sphere-oracle\nname: Sphere Oracle\nclassName: oracle\n---\n\nThe Sphere Oracle is a Spheres of Power archetype for the Oracle class.\n",
        isSharedFile: false,
      }),
    ).toMatchObject({ verdict: "equivalent", mode: "page-root" });

    const prereqSource = parseSourcePage(
      [
        "++ Prerequisites",
        "Knowledge (planes) 5 ranks.",
        "++ Class Skills",
        "Bluff.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "sphere-diabolist",
          title: "Sphere Diabolist",
          category: "prestige-class",
          system: "power",
        }),
        item: {
          id: "sphere-diabolist",
          name: "Sphere Diabolist",
          kind: "prestige-class",
          status: "ported",
          repo_path: "src/content/b/power/classes/sphere-diabolist.md",
        },
        parsedSource: prereqSource,
        rawMarkdown:
          "---\nid: sphere-diabolist\nname: Sphere Diabolist\nclassName: sphere-diabolist\n---\n\n## Prerequisites\n\nKnowledge (planes) 5 ranks.\n",
        isSharedFile: true,
      }).verdict,
    ).toBe("exact");

    const realPreambleSource = parseSourcePage(
      [
        "This archetype requires a 1st-level animal companion.",
        "**Bonus Feature:** Gain Scent.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "beastlord",
          title: "Beastlord",
          category: "archetype",
          system: "power",
        }),
        item: {
          id: "beastlord",
          name: "Beastlord",
          kind: "archetype",
          status: "ported",
          repo_path: "src/content/b/power/archetypes/beastlord.md",
        },
        parsedSource: realPreambleSource,
        rawMarkdown:
          "---\nid: beastlord\nname: Beastlord\nclassName: hunter\n---\n\nThe Beastlord focuses on animal allies.\n",
        isSharedFile: false,
      }).verdict,
    ).toBe("mismatch");
  });

  it("validates per-field class metadata, italic lead-ins, description roots, wand SP moves, and non-Wikidot coverage", () => {
    const classSource = parseSourcePage(
      [
        "Testers validate mechanics cleanly.",
        "**Alignment:** Any.",
        "**Hit Die:** d8.",
        "**Starting Wealth:** 4d6 x 10 gp.",
        "**Skill Points at Each Level:** 4 + Int modifier (6 + Int with background skills).",
        "**Class Skills:** The test class's class skills (and ability) are Climb (Str), Swim (Str).",
        "^^Source: Test Book^^",
      ].join("\n"),
    );
    const classRes = validateInventoryItem({
      page: makePage({ slug: "tester", category: "class", system: "power" }),
      item: {
        id: "tester",
        name: "Tester",
        kind: "class",
        status: "ported",
        repo_path: "src/content/b/power/classes/tester.md",
      },
      parsedSource: classSource,
      rawMarkdown: [
        "---",
        "id: tester",
        "name: Tester",
        "alignment: Any",
        "hitDie: d8",
        "startingWealth: 4d6 x 10 gp",
        "skillRanks: 4",
        "classSkills:",
        "  - Climb",
        "  - Swim",
        "---",
        "",
        "Testers validate mechanics cleanly.",
      ].join("\n"),
      isSharedFile: true,
    });
    expect(classRes.verdict).toBe("equivalent");

    const droppedAgeSource = parseSourcePage(
      [
        "**Alignment:** Any.",
        "**Starting Age:** Self-taught.",
        "**Proficiencies:** Simple weapons.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({ slug: "courser", category: "class", system: "guile" }),
        item: {
          id: "courser",
          name: "Courser",
          kind: "class",
          status: "ported",
          repo_path: "src/content/b/guile/classes/courser.md",
        },
        parsedSource: droppedAgeSource,
        rawMarkdown: "---\nid: courser\nname: Courser\nalignment: Any\n---\n",
        isSharedFile: false,
      }).verdict,
    ).toBe("mismatch");

    const italicParsed = parseSourcePage(
      ["**Blade Swarm (Requires Armorist 4):** You conjure 3 blades."].join(
        "\n",
      ),
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "soaring-blade",
          category: "archetype",
          system: "might",
        }),
        item: {
          id: "blade-swarm",
          name: "Blade Swarm",
          kind: "archetype-feature",
          status: "ported",
          repo_path: "src/content/b/might/archetypes/soaring-blade.md",
        },
        parsedSource: italicParsed,
        rawMarkdown:
          "---\nid: soaring-blade\nname: Soaring Blade\n---\n\n- *Blade Swarm (Requires Armorist 4):* You conjure 3 blades.\n\n**Unrelated:** 99.\n",
        isSharedFile: true,
      }).verdict,
    ).toBe("exact");

    const bearSource = parseSourcePage(
      [
        "^^**Wiki Note:** April Fool's product.^^",
        "",
        "You channel the frightening power of the bear.",
        "",
        "+ Bear Spirit",
        "Channel bear spirit.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({ slug: "bear", category: "sphere", system: "power" }),
        item: {
          id: "bear",
          name: "Bear",
          kind: "sphere",
          status: "ported",
          repo_path: "src/content/b/power/spheres/bear/bear.md",
        },
        parsedSource: bearSource,
        rawMarkdown:
          '---\nid: bear\nname: Bear\ndescription: "You channel the frightening power of the bear."\n---\n\n**Wiki Note:** April Fool\'s product.\n\n## Bear Spirit\n\nChannel bear spirit.\n',
        isSharedFile: true,
      }).verdict,
    ).toBe("exact");

    const wandSource = parseSourcePage(
      [
        "++++ Apprentice's First Wand [Wiki]",
        "**Aura** faint Destruction; **CL** 2nd",
        "**Damage** 1d6 nonlethal **Spell Points** 1",
        "**Description**",
        "Deals nonlethal damage.",
      ].join("\n"),
    );
    expect(
      validateInventoryItem({
        page: makePage({ slug: "wands", category: "items", system: "power" }),
        item: {
          id: "apprentices-first-wand",
          name: "Apprentice's First Wand",
          kind: "item",
          status: "ported",
          repo_path:
            "src/content/b/power/magic-items/spell-engine/apprentices-first-wand.md",
        },
        parsedSource: wandSource,
        rawMarkdown: [
          "---",
          "id: apprentices-first-wand",
          "name: Apprentice's First Wand",
          "---",
          "",
          "**Aura** faint Destruction; **CL** 2nd; **SP** 1",
          "**Damage** 1d6 nonlethal",
          "**Description**",
          "Deals nonlethal damage.",
        ].join("\n"),
        isSharedFile: false,
      }).verdict,
    ).toBe("exact");

    const badWandRes = validateInventoryItem({
      page: makePage({ slug: "wands", category: "items", system: "power" }),
      item: {
        id: "talisman",
        name: "Talisman",
        kind: "item",
        status: "ported",
        repo_path: "src/content/b/power/magic-items/spell-engine/talisman.md",
      },
      parsedSource: parseSourcePage(
        [
          "++++ Talisman [Wiki]",
          "**Aura** moderate Enhancement; **CL** 8th",
          "**Range** 45 feet **Spell Points** 3",
          "**Description**",
          "Boosts Will.",
        ].join("\n"),
      ),
      rawMarkdown: [
        "---",
        "id: talisman",
        "name: Talisman",
        "---",
        "",
        "**Aura** moderate Enhancement; **CL** 8th;; **SP** 1",
        "**Range** 45 feet",
        "**Description**",
        "Boosts Will.",
      ].join("\n"),
      isSharedFile: false,
    });
    expect(badWandRes.verdict).toBe("mismatch");
    expect(badWandRes.changedNumbers).toContain("3 -> 1");

    expect(
      tokenizeRules("1. First item [Apoc: Armor Talents 2] ^^1: Clarify^^"),
    ).toEqual(tokenizeRules("# First item.\n\n<sup>**1:** Clarify</sup>"));

    const root = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-nonwiki-"));
    tempDirs.push(root);
    const archiveDir = path.join(root, "archive");
    const talentRel = "src/content/b/power/spheres/fire/talents/spark.md";
    const files: Array<[string, string]> = [
      [talentRel, "---\nid: spark\nname: Spark\n---\n\nSpark talent."],
      [
        "src/content/b/power/tags/fire.md",
        "---\nid: fire\nname: Fire\ntype: tag\n---\n",
      ],
      [
        "src/content/b/pf1e/classes/fighter.md",
        "---\nid: fighter\nname: Fighter\n---\n",
      ],
      [
        "src/content/__built-in__/power/articles/privacy.md",
        "---\nid: privacy\nname: Privacy\n---\n",
      ],
    ];
    for (const [rel, body] of files) {
      const full = path.join(root, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, body);
    }
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(archiveDir, "page-a.txt"),
      "++++ Spark\nSpark talent.\n",
    );
    fs.writeFileSync(
      path.join(archiveDir, "page-b.txt"),
      "++++ Flame\nSpark talent.\n",
    );
    const invPath = path.join(root, "inventory.json");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        pages: [
          {
            slug: "page-a",
            title: "Page A",
            file: "page-a.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            repo_paths: [talentRel],
            items: [
              {
                id: "spark",
                name: "Spark",
                kind: "talent",
                status: "ported",
                repo_path: talentRel,
              },
            ],
          },
          {
            slug: "page-b",
            title: "Page B",
            file: "page-b.txt",
            system: "power",
            category: "feats",
            status: "ported",
            repo_paths: [talentRel],
            items: [
              {
                id: "flame",
                name: "Flame",
                kind: "talent",
                status: "ported",
                repo_path: talentRel,
              },
            ],
          },
        ],
      }),
    );
    const run = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: root,
    });
    expect(run.coverage.liveTotal).toBe(4);
    expect(run.coverage.nonWikidotTotal).toBe(3);
    expect(run.coverage.wikidotTotal).toBe(1);
    expect(run.coverage.wikidotUnreferenced).toBe(0);
    expect(
      run.results.every(
        (r) => r.mode === "standalone" && r.verdict === "exact",
      ),
    ).toBe(true);
    const md = renderValidationReport(run);
    expect(md).toContain("**1** of **1** Wikidot-sourced live Markdown files");
    expect(md).toContain("**3** non-Wikidot files");

    const inlineSourceParsed = parseSourcePage(
      "++++ Blackened Sclera\nYou gain darkvision 60 feet. ^^**Source:** Diamond Polished Spheres^^\n",
    );
    expect(
      validateInventoryItem({
        page: makePage({
          slug: "drs-alternate-racial-traits",
          category: "races",
          system: "power",
        }),
        item: {
          id: "tiefling-blackened-sclera",
          name: "Blackened Sclera",
          kind: "option",
          status: "ported",
          repo_path:
            "src/content/dps/power/articles/drs-alternate-racial-traits.md",
        },
        parsedSource: inlineSourceParsed,
        rawMarkdown:
          "---\nid: drs-alternate-racial-traits\nname: DRS Traits\n---\n\n#### Blackened Sclera\n\nYou gain darkvision 60 feet. **Source:** [Diamond Polished Spheres](https://example.com)\n",
        isSharedFile: true,
      }).verdict,
    ).toBe("exact");

    // Multi-edition sibling_paths + tab slicing + old-* page-root matching + page.repo_paths coverage
    const sibRoot = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-sibval-"));
    tempDirs.push(sibRoot);
    const sibArchive = path.join(sibRoot, "archive");
    const pcPoolRel =
      "src/content/arcforge-players-compendium/champions/archetype-features/bladeshaper/bladeshaper-spell-pool.md";
    const gleamPoolRel =
      "src/content/arcforge-campaign-setting-gleam-of-eternity/champions/archetype-features/bladeshaper-gleam-of-eternity/bladeshaper-gleam-of-eternity-spell-pool.md";
    const oldArchRel =
      "src/content/spheres-of-power/power/archetypes/admixture-savant.md";
    const buildArtRel =
      "src/content/spheres-of-power-wiki/power/articles/sample-build.md";
    for (const [rel, body] of [
      [
        pcPoolRel,
        "---\nid: bladeshaper-spell-pool\nname: Spell Pool\n---\n\nPC pool gains 2 points.\n",
      ],
      [
        gleamPoolRel,
        "---\nid: bladeshaper-gleam-of-eternity-spell-pool\nname: Spell Pool\n---\n\nGleam pool gains 4 points.\n",
      ],
      [
        oldArchRel,
        "---\nid: admixture-savant\nname: Admixture Savant\n---\n\nOriginal admixture savant.\n",
      ],
      [
        buildArtRel,
        "---\nid: sample-build\nname: Sample Build\n---\n\nBuild guide.\n",
      ],
    ] as Array<[string, string]>) {
      const full = path.join(sibRoot, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, body);
    }
    fs.mkdirSync(sibArchive, { recursive: true });
    fs.writeFileSync(
      path.join(sibArchive, "bladeshaper.txt"),
      [
        "title:Bladeshaper",
        "[[tabview]]",
        "[[tab Players Compendium]]",
        "++ Spell Pool",
        "PC pool gains 2 points.",
        "[[/tab]]",
        "[[tab Gleam of Eternity]]",
        "++ Spell Pool",
        "Gleam pool gains 4 points.",
        "[[/tab]]",
        "[[/tabview]]",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(sibArchive, "old-admixture-savant.txt"),
      "title:Old Admixture Savant\nOriginal admixture savant.\n",
    );
    fs.writeFileSync(
      path.join(sibArchive, "sample-build.txt"),
      "title:Sample Build\nBuild guide.\n",
    );
    const sibInvPath = path.join(sibRoot, "inventory.json");
    fs.writeFileSync(
      sibInvPath,
      JSON.stringify({
        pages: [
          {
            slug: "bladeshaper",
            title: "Bladeshaper",
            file: "bladeshaper.txt",
            system: "champions",
            category: "archetype",
            status: "ported",
            repo_paths: [pcPoolRel, gleamPoolRel],
            items: [
              {
                id: "spell-pool",
                name: "Spell Pool",
                kind: "archetype-feature",
                status: "ported",
                repo_path: pcPoolRel,
                sibling_paths: [
                  { repo_path: gleamPoolRel, tab: "Gleam of Eternity" },
                ],
              },
            ],
          },
          {
            slug: "old-admixture-savant",
            title: "Old Admixture Savant",
            file: "old-admixture-savant.txt",
            system: "power",
            category: "archetype",
            status: "ported",
            repo_paths: [oldArchRel],
            items: [
              {
                id: "admixture-savant",
                name: "Admixture Savant",
                kind: "archetype",
                status: "ported",
                repo_path: oldArchRel,
              },
            ],
          },
          {
            slug: "sample-build",
            title: "Sample Build",
            file: "sample-build.txt",
            system: "power",
            category: "example-build",
            status: "ported",
            repo_paths: [buildArtRel],
            items: [],
          },
        ],
      }),
    );
    const sibRun = runValidation({
      inventoryPath: sibInvPath,
      archiveDir: sibArchive,
      repoRoot: sibRoot,
    });
    expect(sibRun.coverage.wikidotTotal).toBe(4);
    expect(sibRun.coverage.wikidotUnreferenced).toBe(0);
    expect(sibRun.results).toHaveLength(3);
    const gleamRes = sibRun.results.find((r) => r.repoPath === gleamPoolRel);
    expect(gleamRes?.verdict).toBe("exact");
    expect(gleamRes?.tab).toBe("Gleam of Eternity");
    const oldArchRes = sibRun.results.find((r) => r.repoPath === oldArchRel);
    expect(oldArchRes?.verdict).toBe("exact");
  });

  it("handles Stage 3B heading subtitles, footnotes, -20 pt bullets, colspan headers, and unconfirmed notes", () => {
    const conduitSrc = parseSourcePage(
      [
        "++++ Evolve Dweomer: Augment Comprehension (eyes slot)",
        "If the item grants darkvision, range doubles to 60 feet.",
      ].join("\n"),
    );
    const conduitMd = [
      "---",
      "id: conduit-font",
      "name: Font",
      "---",
      "",
      "###### Evolve Dweomer: Augment Comprehension (eyes slot)",
      "",
      "If the item grants darkvision, range doubles to 60 feet.",
    ].join("\n");
    const conduitRes = validateInventoryItem({
      page: { slug: "conduit", system: "guile", category: "class" },
      item: {
        id: "conduit-augment",
        name: "Evolve Dweomer: Augment Comprehension",
        kind: "class-trait",
        repo_path: "x.md",
      },
      parsedSource: conduitSrc,
      rawMarkdown: conduitMd,
      isSharedFile: true,
    });
    expect(conduitRes.verdict).toBe("exact");

    const bulletAndNoteSrc = parseSourcePage(
      [
        "+++ Point Buy Rule",
        "-20 pt buy grants high-fantasy ability arrays.^^1^^",
        "",
        "^^1: Only for campaign start.^^",
      ].join("\n"),
    );
    const bulletAndNoteMd = [
      "---",
      "id: point-buy",
      "name: Point Buy Rule",
      "---",
      "",
      "- 20 pt buy grants high-fantasy ability arrays. (1)",
      "",
      "*1: Only for campaign start.*",
      "*Note: Source attribution for this entry is unconfirmed.*",
    ].join("\n");
    const bRes = validateInventoryItem({
      page: { slug: "green-witch", system: "power", category: "archetype" },
      item: {
        id: "point-buy",
        name: "Point Buy Rule",
        kind: "archetype-feature",
        repo_path: "pb.md",
      },
      parsedSource: bulletAndNoteSrc,
      rawMarkdown: bulletAndNoteMd,
      isSharedFile: false,
    });
    expect(["exact", "equivalent", "minor-drift"]).toContain(bRes.verdict);

    const colspanSrc = parseSourcePage(
      [
        "+++ Range Scaling",
        "||~ Level ||||~ Range ||",
        "||~ ||~ Close ||~ Medium ||",
        "|| 1st || 25 ft. || 100 ft. ||",
      ].join("\n"),
    );
    const colspanMd = [
      "---",
      "id: range-scaling",
      "name: Range Scaling",
      "---",
      "",
      "| Level | Range (Close) | Range (Medium) |",
      "| --- | --- | --- |",
      "| 1st | 25 ft. | 100 ft. |",
    ].join("\n");
    const cRes = validateInventoryItem({
      page: { slug: "test-colspan", system: "power", category: "sphere" },
      item: {
        id: "range-scaling",
        name: "Range Scaling",
        kind: "talent",
        repo_path: "cs.md",
      },
      parsedSource: colspanSrc,
      rawMarkdown: colspanMd,
      isSharedFile: false,
    });
    expect(cRes.verdict).toBe("exact");
  });

  it("validates classTable JSON and clean replaces/alters, while still catching bad cells and real prose drift", () => {
    const classSrc = parseSourcePage(
      [
        "title: Test Prestige",
        "**Table: Test Prestige**",
        "|| Class Level || Base Attack Bonus || Fort Save || Reflex Save || Will Save || Special ||",
        "|| 1 || +1 || +1 || +0 || +1 || Bonus feat ||",
      ].join("\n"),
    );
    const okClassMd = [
      "---",
      "id: test-prestige",
      "name: Test Prestige",
      "isPrestige: true",
      "babProgression: full",
      "fortSaveProgression: good",
      "refSaveProgression: poor",
      "willSaveProgression: good",
      'classTable: "{}"',
      "---",
      "",
      "**Table: Test Prestige**",
    ].join("\n");
    const okClassRes = validateInventoryItem({
      page: {
        slug: "test-prestige",
        system: "might",
        category: "prestige-class",
      },
      item: {
        id: "test-prestige",
        name: "Test Prestige",
        kind: "prestige-class",
        repo_path: "tp.md",
      },
      parsedSource: classSrc,
      rawMarkdown: okClassMd,
      isSharedFile: false,
      isSingleItemPage: true,
    });
    expect(okClassRes.verdict).not.toBe("mismatch");

    const badSaveSrc = parseSourcePage(
      [
        "title: Test Prestige",
        "**Table: Test Prestige**",
        "|| Class Level || Base Attack Bonus || Fort Save || Reflex Save || Will Save ||",
        "|| 1 || +1 || +1 || +5 || +1 ||",
      ].join("\n"),
    );
    const badSaveRes = validateInventoryItem({
      page: {
        slug: "test-prestige",
        system: "might",
        category: "prestige-class",
      },
      item: {
        id: "test-prestige",
        name: "Test Prestige",
        kind: "prestige-class",
        repo_path: "tp.md",
      },
      parsedSource: badSaveSrc,
      rawMarkdown: okClassMd,
      isSharedFile: false,
      isSingleItemPage: true,
    });
    expect(badSaveRes.verdict).toBe("mismatch");
    expect(badSaveRes.changedNumbers).toContain("table:L1-ref");

    const repSrc = parseSourcePage(
      "++ Trapper\nYou gain the Trap sphere.\n\nThis replaces survivalist.\n",
    );
    const repMd = [
      "---",
      "id: trapper",
      "name: Trapper",
      "replaces:",
      "  - survivalist",
      "---",
      "",
      "You gain the Trap sphere.",
    ].join("\n");
    const repRes = validateInventoryItem({
      page: { slug: "venator", system: "guile", category: "archetype" },
      item: {
        id: "trapper",
        name: "Trapper",
        kind: "archetype-feature",
        repo_path: "tr.md",
      },
      parsedSource: repSrc,
      rawMarkdown: repMd,
      isSharedFile: false,
    });
    expect(repRes.verdict).toBe("equivalent");
  });

  it("allows verbatim same-page bundled extras but STILL catches number drift, sign flips, negation flips, and truncation", () => {
    const pageSrc = parseSourcePage(
      [
        "++ Parent Rule",
        "You gain a +2 bonus to Perception checks and can see in dim light.",
        "++ Child Option",
        "At 5th level, you cannot be flanked by creatures with fewer Hit Dice than you.",
      ].join("\n"),
    );
    const bundledMd = [
      "---",
      "id: parent-rule",
      "name: Parent Rule",
      "---",
      "",
      "You gain a +2 bonus to Perception checks and can see in dim light.",
      "",
      "At 5th level, you cannot be flanked by creatures with fewer Hit Dice than you.",
    ].join("\n");
    const baseOpts = {
      page: { slug: "test-page", system: "might", category: "archetype" },
      item: {
        id: "parent-rule",
        name: "Parent Rule",
        kind: "archetype-feature",
        repo_path: "p.md",
      },
      parsedSource: pageSrc,
      isSharedFile: false,
    };

    const okBundled = validateInventoryItem({
      ...baseOpts,
      rawMarkdown: bundledMd,
    });
    expect(["exact", "equivalent", "minor-drift"]).toContain(okBundled.verdict);

    const numDrift = validateInventoryItem({
      ...baseOpts,
      rawMarkdown: bundledMd.replace("+2 bonus", "+3 bonus"),
    });
    expect(numDrift.verdict).toBe("mismatch");

    const signFlip = validateInventoryItem({
      ...baseOpts,
      rawMarkdown: bundledMd.replace("+2 bonus", "-2 bonus"),
    });
    expect(signFlip.verdict).toBe("mismatch");

    const negFlip = validateInventoryItem({
      ...baseOpts,
      rawMarkdown: bundledMd.replace("can see", "cannot see"),
    });
    expect(negFlip.verdict).toBe("mismatch");

    const midNeg = validateInventoryItem({
      ...baseOpts,
      rawMarkdown: bundledMd.replace("and can see", "and not can see"),
    });
    expect(midNeg.verdict).toBe("mismatch");

    const truncated = validateInventoryItem({
      ...baseOpts,
      rawMarkdown: [
        "---",
        "id: parent-rule",
        "name: Parent Rule",
        "---",
        "",
        "You gain a +2 bonus.",
      ].join("\n"),
    });
    expect(truncated.verdict).toBe("mismatch");

    const subheadingSrc = parseSourcePage(
      [
        "++++ Blast Rule",
        "You unleash a beam of energy within close range as a standard action.",
        "",
        "**Radiation**",
        "Targets exposed to this effect take 2d6 points of Constitution drain and must save at DC 18.",
      ].join("\n"),
    );
    const subheadingDriftedMd = [
      "---",
      "id: blast-rule",
      "name: Blast Rule",
      "---",
      "",
      "You unleash a beam of energy within close range as a standard action.",
      "",
      "**Radiation**",
      "Targets exposed to this effect take 5d6 points of Constitution drain and must save at DC 18.",
    ].join("\n");
    const subheadingRes = validateInventoryItem({
      page: { slug: "test-sub", system: "power", category: "sphere" },
      item: {
        id: "blast-rule",
        name: "Blast Rule",
        kind: "talent",
        repo_path: "br.md",
      },
      parsedSource: subheadingSrc,
      rawMarkdown: subheadingDriftedMd,
      isSharedFile: false,
      hasSiblingFiles: true,
    });
    expect(subheadingRes.verdict).toBe("mismatch");

    const nestedTableSrc = parseSourcePage(
      [
        "++++ Overwhelming Sensations",
        "Creatures entering the area must make a Fortitude save or suffer a random effect from the following table.",
        "",
        "**Table: Overwhelming Sensations**",
        "||~ d4 ||~ Effect ||",
        "|| 1 || Blinded for 1 round. ||",
        "|| 2 || Deafened for 1 round. ||",
      ].join("\n"),
    );
    const nestedTableDriftedMd = [
      "---",
      "id: overwhelming-sensations",
      "name: Overwhelming Sensations",
      "---",
      "",
      "Creatures entering the area must succeed at a Fortitude save or suffer a random effect on Table: Overwhelming Sensations.",
      "",
      "**Table: Overwhelming Sensations**",
      "",
      "| d4 | Effect |",
      "| --- | --- |",
      "| 1 | Blinded for 1 round. |",
      "| 2 | Deafened for 1 round. |",
    ].join("\n");
    const nestedTableRes = validateInventoryItem({
      page: { slug: "illusion", system: "power", category: "sphere" },
      item: {
        id: "overwhelming-sensations",
        name: "Overwhelming Sensations",
        kind: "talent",
        repo_path: "os.md",
      },
      parsedSource: nestedTableSrc,
      rawMarkdown: nestedTableDriftedMd,
      isSharedFile: false,
    });
    expect(nestedTableRes.verdict).toBe("mismatch");

    const longSrc = parseSourcePage(
      [
        "++ Long Ability",
        "Whenever you activate this ability during combat while standing on solid ground, your allies within close range gain a morale bonus on attack rolls and saving throws against fear effects for the duration of the encounter until your concentration ends.",
      ].join("\n"),
    );
    const fabricatedReplacementMd = [
      "---",
      "id: long-ability",
      "name: Long Ability",
      "---",
      "",
      "Whenever you activate this ability during combat while standing on solid ground, your allies within close range gain a morale bonus on attack rolls and saving throws against completely invented phantom banana waffles for the duration of the encounter until your concentration ends.",
    ].join("\n");
    const replacedRes = validateInventoryItem({
      page: { slug: "test-replace", system: "might", category: "sphere" },
      item: {
        id: "long-ability",
        name: "Long Ability",
        kind: "talent",
        repo_path: "la.md",
      },
      parsedSource: longSrc,
      rawMarkdown: fabricatedReplacementMd,
      isSharedFile: false,
    });
    expect(replacedRes.verdict).toBe("mismatch");
  });

  it("handles footnotes, spaced signs, boilerplate, FCB bullets, bold-italic headings, and container sub-sections", () => {
    expect(
      tokenizeRules(
        "Gain + 1/6th on foo[[footnote]]ignored note[[/footnote]]\n[Transcluded Talent]",
      ),
    ).toEqual(tokenizeRules("Gain +1/6th on foo"));

    const srcBoilerplate = parseSourcePage(
      [
        "+ Prestige Class: Royal Lead",
        "**Class Features**",
        "**Table: Royal Lead**",
        "The following are class features of the royal lead prestige class:",
        "Gain +1 bonus.",
        "",
        "++++ Improved Trick",
        "You gain a +2 bonus.",
        "**Wiki Note:** Cross-reference note only.",
        "***Sub-Header:*** Applies once(1) per day.",
        "1: Only during combat.",
        "Some Sample talents are marked (sample). These talents grant you additional sample abilities.",
        "*: You gain a +2 bonus.",
        "",
        "+++ Aasimar",
        "* **Sage:** +1/3 to CMD.",
        "* **Troubadour:** Reduce arcane spell failure by +1%.",
      ].join("\n"),
    );

    const clsRes = validateInventoryItem({
      page: makePage({
        slug: "royal-lead",
        system: "guile",
        category: "class",
      }),
      item: {
        id: "royal-lead",
        name: "Royal Lead",
        kind: "class",
        repo_path: "c.md",
      },
      parsedSource: srcBoilerplate,
      rawMarkdown:
        "---\nid: royal-lead\nname: Royal Lead\n---\n\nGain +1 bonus.\n",
      isSharedFile: false,
    });
    expect(clsRes.verdict).toBe("exact");

    const talentRes = validateInventoryItem({
      page: makePage({ slug: "sample", system: "might", category: "sphere" }),
      item: {
        id: "improved-trick",
        name: "Improved Trick",
        kind: "talent",
        repo_path: "t.md",
      },
      parsedSource: srcBoilerplate,
      rawMarkdown:
        "---\nid: improved-trick\nname: Improved Trick\n---\n\nYou gain a +2 bonus.\n\n**Sub-Header:** Applies once (1) per day.\n\n1: Only during combat.\n",
      isSharedFile: false,
      hasSiblingFiles: true,
    });
    expect(talentRes.verdict).toBe("exact");

    const fcbRes = validateInventoryItem({
      page: makePage({
        slug: "champion-fcbs",
        system: "champions",
        category: "fcb",
      }),
      item: {
        id: "aasimar-sage",
        name: "Aasimar (Sage)",
        kind: "fcb",
        repo_path: "f.md",
      },
      parsedSource: srcBoilerplate,
      rawMarkdown:
        "---\nid: champion-fcbs\nname: Champion FCBs\n---\n\n#### Aasimar\n\n- **Sage:** +1/3 to CMD.\n- **Troubadour:** Reduce arcane spell failure by +1%.\n",
      isSharedFile: true,
    });
    expect(fcbRes.verdict).toBe("exact");

    const archSrc = parseSourcePage(
      [
        "+* Broadcast Sample",
        "**Author's Note:** Take Personal Warp.",
        "----",
      ].join("\n"),
    );
    const archRes = validateInventoryItem({
      page: makePage({
        slug: "old-broadcast-sample",
        system: "power",
        category: "archetype",
      }),
      item: {
        id: "broadcast-sample",
        name: "Broadcast Sample",
        kind: "archetype",
        repo_path: "a.md",
      },
      parsedSource: archSrc,
      rawMarkdown:
        "---\nid: broadcast-sample\nname: Broadcast Sample\n---\n\nThe Broadcast Sample is an archetype for the [Mageknight](@power:class:mageknight) class.\n\n**Author's Note:** Take Personal Warp.\n",
      isSharedFile: false,
    });
    expect(archRes.verdict).toBe("exact");

    const insNegDiff = analyzeTokenDiff(
      tokenizeRules("You can use this ability freely."),
      tokenizeRules("You can not use this ability freely."),
    );
    expect(insNegDiff.changedNegations).toContain("+not");

    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "spheres-val-archetype-"),
    );
    tempDirs.push(tmpDir);
    const contentDir = path.join(tmpDir, "src/content");
    const archiveDir = path.join(tmpDir, "archive");
    fs.mkdirSync(path.join(contentDir, "book/power/archetypes"), {
      recursive: true,
    });
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(contentDir, "book/power/archetypes/sphere-tester.md"),
      "---\nid: sphere-tester\nname: Sphere Tester\nclassName: tester\ntags: []\n---\n\nThe Sphere Tester adapts the Tester class.\n\n**Recommended Casting Tradition:** Traditional magic works well.\n",
    );
    fs.writeFileSync(
      path.join(archiveDir, "sphere-tester.txt"),
      "+* Features\n**Recommended Casting Tradition:** Traditional magic works well.\n",
    );
    const invPath = path.join(tmpDir, "inv.json");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        pages: [
          {
            slug: "sphere-tester",
            title: "Sphere Tester",
            file: "sphere-tester.txt",
            system: "power",
            category: "archetype",
            status: "ported",
            repo_paths: ["src/content/book/power/archetypes/sphere-tester.md"],
            items: [
              {
                id: "recommended-casting-tradition",
                name: "Recommended Casting Tradition",
                kind: "archetype-feature",
                section: "Features",
                status: "ported",
                repo_path: "src/content/book/power/archetypes/sphere-tester.md",
              },
            ],
          },
        ],
      }),
    );
    const report = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: tmpDir,
    });
    expect(report.results[0].mode).toBe("shared-section");
    expect(report.results[0].verdict).toBe("exact");
  });

  it("validates archetype preambles containing only superscript Wiki Note lines as exact", () => {
    const parsedSource = parseSourcePage(
      [
        "^^**Wiki Note:** The Bear Sphere was released as an April Fool's product in 2019.^^",
        "----",
        "**Bear? (Su):** The barbearian gains Basic Magical Training as a bonus feat.",
      ].join("\n"),
    );
    const rawMarkdown = [
      "---",
      "id: barbearian",
      "name: Barbearian",
      "className: barbarian",
      "tags: []",
      "---",
      "",
      "**Wiki Note:** The Bear Sphere was released as an April Fool's product in 2019.",
      "",
      "---",
    ].join("\n");

    const res = validateInventoryItem({
      page: makePage({
        slug: "barbearian",
        title: "Barbearian (Barbarian Archetype)",
        system: "power",
        category: "archetype",
        items: [
          { id: "barbearian", name: "Barbearian", kind: "archetype" },
          { id: "bear-su", name: "Bear?", kind: "archetype-feature" },
        ],
      }),
      item: {
        id: "barbearian",
        name: "Barbearian",
        kind: "archetype",
        status: "ported",
        repo_path: "src/content/the-bear-sphere/power/archetypes/barbearian.md",
      },
      parsedSource,
      rawMarkdown,
      isSharedFile: false,
    });

    expect(res.verdict).toBe("exact");
    expect(res.recall).toBe(1);
    expect(res.precision).toBe(1);
  });
});

describe("approved minor-drift manifest", () => {
  function setupMinorDriftFixture(mdWord: string, srcWord = "compactible") {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "entry-approval-"));
    tempDirs.push(tmpDir);
    const archiveDir = path.join(tmpDir, "archive");
    const repoRel = "src/content/book/guile/spheres/artifice/talents/test.md";
    const repoFile = path.join(tmpDir, repoRel);
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.mkdirSync(path.dirname(repoFile), { recursive: true });

    const filler =
      "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi";
    fs.writeFileSync(
      path.join(archiveDir, "artifice.txt"),
      `++++ Convenient Designs\nYou may create a ${srcWord} object with ${filler}.\n`,
    );
    fs.writeFileSync(
      repoFile,
      [
        "---",
        "id: convenient-designs",
        "name: Convenient Designs",
        "tier: basic",
        "---",
        "",
        `You may create a ${mdWord} object with ${filler}.`,
        "",
      ].join("\n"),
    );

    const invPath = path.join(tmpDir, "inv.json");
    fs.writeFileSync(
      invPath,
      JSON.stringify({
        pages: [
          {
            slug: "artifice",
            title: "Artifice",
            file: "artifice.txt",
            system: "guile",
            category: "sphere",
            status: "ported",
            repo_paths: [repoRel],
            items: [
              {
                id: "convenient-designs",
                name: "Convenient Designs",
                kind: "talent",
                section: "Talents",
                status: "ported",
                repo_path: repoRel,
              },
            ],
          },
        ],
      }),
    );

    return { tmpDir, archiveDir, invPath, repoRel, repoFile };
  }

  it("marks hash-pinned minor-drift items approved and excludes them from unreviewed drift", () => {
    const { tmpDir, archiveDir, invPath, repoRel } =
      setupMinorDriftFixture("compactable");
    const baseline = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: tmpDir,
    });
    expect(baseline.results[0].verdict).toBe("minor-drift");
    expect(baseline.results[0].approved).toBeUndefined();
    expect(baseline.approvals.approvedCount).toBe(0);

    const approvalsPath = path.join(
      tmpDir,
      "src/config/approved-entry-drifts.json",
    );
    fs.mkdirSync(path.dirname(approvalsPath), { recursive: true });
    fs.writeFileSync(
      approvalsPath,
      JSON.stringify({
        version: 1,
        entries: [
          {
            page: "artifice",
            id: "convenient-designs",
            repoPath: repoRel,
            sourceHash: baseline.results[0].sourceHash,
            entryHash: baseline.results[0].entryHash,
            category: "wikidot-typo-fix",
            reason: "Fixes Wikidot spelling compactible -> compactable.",
          },
        ],
      }),
    );

    const approvedRun = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: tmpDir,
    });
    expect(approvedRun.results[0].verdict).toBe("minor-drift");
    expect(approvedRun.results[0].approved).toEqual({
      category: "wikidot-typo-fix",
      reason: "Fixes Wikidot spelling compactible -> compactable.",
    });
    expect(approvedRun.approvals.approvedCount).toBe(1);
    expect(approvedRun.approvals.staleApprovals).toEqual([]);

    const report = renderValidationReport(approvedRun);
    expect(report).toContain("Approved minor-drift");
    expect(report).toContain("**0** `minor-drift`");
    expect(report).toContain("## Approved Minor-Drift Breakdown");
    expect(report).toContain("| `wikidot-typo-fix` |");
  });

  it("expires approvals automatically when entryHash or sourceHash changes or drift resolves", () => {
    const { tmpDir, archiveDir, invPath, repoRel, repoFile } =
      setupMinorDriftFixture("compactable");
    const baseline = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: tmpDir,
    });
    const approvalsPath = path.join(
      tmpDir,
      "src/config/approved-entry-drifts.json",
    );
    fs.mkdirSync(path.dirname(approvalsPath), { recursive: true });
    fs.writeFileSync(
      approvalsPath,
      JSON.stringify({
        version: 1,
        entries: [
          {
            page: "artifice",
            id: "convenient-designs",
            repoPath: repoRel,
            sourceHash: baseline.results[0].sourceHash,
            entryHash: baseline.results[0].entryHash,
            category: "wikidot-typo-fix",
            reason: "Fixes Wikidot spelling compactible -> compactable.",
          },
        ],
      }),
    );

    // Editing the repo entry changes entryHash -> approval expires
    fs.writeFileSync(
      repoFile,
      fs.readFileSync(repoFile, "utf8").replace("compactable", "foldable"),
    );
    const mutatedRun = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: tmpDir,
    });
    expect(mutatedRun.results[0].verdict).toBe("minor-drift");
    expect(mutatedRun.results[0].approved).toBeUndefined();
    expect(mutatedRun.approvals.approvedCount).toBe(0);
    expect(mutatedRun.approvals.staleApprovals).toEqual([
      {
        page: "artifice",
        id: "convenient-designs",
        status: "hash-changed",
      },
    ]);
    expect(renderValidationReport(mutatedRun)).toContain(
      "**1** stale approval(s) detected",
    );

    // Resolving the drift back to exact marks approval resolved-or-missing
    fs.writeFileSync(
      repoFile,
      fs.readFileSync(repoFile, "utf8").replace("foldable", "compactible"),
    );
    const exactRun = runValidation({
      inventoryPath: invPath,
      archiveDir,
      repoRoot: tmpDir,
    });
    expect(exactRun.results[0].verdict).toBe("exact");
    expect(exactRun.approvals.staleApprovals).toEqual([
      {
        page: "artifice",
        id: "convenient-designs",
        status: "resolved-or-missing",
      },
    ]);
  });

  it("keeps src/config/approved-entry-drifts.json well-formed with unique hash-pinned entries", () => {
    const manifestPath = path.resolve(
      process.cwd(),
      "sites/spheres/src/config/approved-entry-drifts.json",
    );
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    expect(manifest.version).toBe(1);
    expect(Array.isArray(manifest.entries)).toBe(true);
    expect(manifest.entries.length).toBeGreaterThan(0);

    const seen = new Set<string>();
    const allowedCategories = new Set([
      "wikidot-typo-fix",
      "editorial-or-citation",
      "table-or-layout-formatting",
      "edition-or-tab-variant",
      "validator-slicing-artifact",
    ]);
    for (const entry of manifest.entries) {
      const key = `${entry.page}::${entry.id}::${entry.repoPath ?? ""}::${entry.tab ?? ""}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(entry.sourceHash).toMatch(/^[0-9a-f]{16}$/);
      expect(entry.entryHash).toMatch(/^[0-9a-f]{16}$/);
      expect(allowedCategories.has(entry.category)).toBe(true);
      expect(typeof entry.reason).toBe("string");
      expect(entry.reason.trim().length).toBeGreaterThan(5);
      expect(
        fs.existsSync(path.resolve(process.cwd(), entry.repoPath)) ||
          fs.existsSync(
            path.resolve(process.cwd(), "sites/spheres", entry.repoPath),
          ),
      ).toBe(true);
    }
  });
});
