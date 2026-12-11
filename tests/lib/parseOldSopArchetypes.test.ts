import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  asciiKebab,
  buildArchetypeFeatureFilePath,
  buildArchetypeFilePath,
  buildOutputPlan,
  convertBlockTables,
  DTRPG_BOOK_MAP,
  detectFeatureLevel,
  detectMutuallyExclusive,
  extractClassOverrides,
  extractReplacesAndAlters,
  findBodyArtifacts,
  MIXED_EDITION_BOOKS,
  OLD_PF1E_ARCHETYPE_CONFIGS,
  parseOldSopArchetype,
  parseWikidotHeading,
  REUSED_EXISTING_ARCHETYPES,
  renderArchetypeFeatureMarkdown,
  renderArchetypeMarkdown,
  scanArchiveSphereSummaries,
  scanExistingOriginalArchetypeIds,
  scanValidClassCarriers,
  validateWikidotTables,
  writeOutputPlan,
} from "../../scripts/parse-old-sop-archetypes.mjs";

const SCRIPT_PATH = path.resolve(
  process.cwd(),
  "scripts/parse-old-sop-archetypes.mjs",
);
const REPO_CONTENT_DIR = path.resolve(process.cwd(), "src/content");
const ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";

function writeFile(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function makeTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-arch-test-"));
  const contentDir = path.join(root, "content");
  const archiveDir = path.join(root, "archive");
  fs.mkdirSync(contentDir, { recursive: true });
  fs.mkdirSync(archiveDir, { recursive: true });

  // Register minimal books and PF1e class carriers
  writeFile(
    path.join(contentDir, "spheres-of-power/_book.yaml"),
    'title: "Spheres of Power"\nedition: "original"\n',
  );
  writeFile(
    path.join(contentDir, "spheres-of-power-expanded-options/_book.yaml"),
    'title: "Spheres of Power: Expanded Options"\nedition: "original"\n',
  );
  writeFile(
    path.join(contentDir, "archetypes-of-power/_book.yaml"),
    'title: "Archetypes of Power"\n',
  );
  writeFile(
    path.join(contentDir, "abjurers-handbook/_book.yaml"),
    'title: "The Abjurer\'s Handbook"\n',
  );
  writeFile(
    path.join(contentDir, "players-guide-to-skybourne/_book.yaml"),
    'title: "The Player\'s Guide to Skybourne"\n',
  );
  writeFile(
    path.join(contentDir, "sanguinists-handbook/_book.yaml"),
    'title: "The Sanguinist\'s Handbook"\nedition: "original"\n',
  );
  writeFile(
    path.join(contentDir, "ultimate-spheres-of-power/_book.yaml"),
    'title: "Ultimate Spheres of Power"\nedition: "ultimate"\n',
  );

  for (const cls of [
    "wizard",
    "inquisitor",
    "psychic",
    "cavalier",
    "bloodrager",
    "vigilante",
    "barbarian",
    "druid",
    "paladin",
    "medium",
  ]) {
    writeFile(
      path.join(contentDir, `ultimate-spheres-of-power/pf1e/classes/${cls}.md`),
      `---\nid: ${cls}\nname: ${cls}\ntags: []\n---\n`,
    );
  }

  return { root, contentDir, archiveDir };
}

describe("parse-old-sop-archetypes helpers", () => {
  it("parses both standard and starred Wikidot headings cleanly", () => {
    expect(parseWikidotHeading("+* Top Section")).toEqual({
      level: 1,
      rawTitle: "Top Section",
    });
    expect(parseWikidotHeading("++* Second Level")).toEqual({
      level: 2,
      rawTitle: "Second Level",
    });
    expect(parseWikidotHeading("+++ Spherecaster Spirit")).toEqual({
      level: 3,
      rawTitle: "Spherecaster Spirit",
    });
    expect(parseWikidotHeading("++++* Kismet")).toEqual({
      level: 4,
      rawTitle: "Kismet",
    });
    expect(parseWikidotHeading("plain text")).toBeNull();
  });

  it("folds diacritics cleanly into ASCII kebab-case slugs", () => {
    expect(asciiKebab("Naïveté")).toBe("naivete");
    expect(asciiKebab("Researcher’s Notebook")).toBe("researchers-notebook");
  });

  it("converts Wikidot block tables and validates pipe tables", () => {
    const raw = [
      "[[table]]",
      "[[row]][[hcell]]Dragon Type[[/hcell]][[hcell]]Energy[[/hcell]][[/row]]",
      "[[row]][[cell]]Black[[/cell]][[cell]]Acid[[/cell]][[/row]]",
      "[[/table]]",
    ].join("\n");
    const pipe = convertBlockTables(raw);
    expect(pipe).toBe("|| ~ Dragon Type || ~ Energy ||\n|| Black || Acid ||");

    const okErrors: string[] = [];
    validateWikidotTables(pipe, "good", okErrors);
    expect(okErrors).toEqual([]);

    const badErrors: string[] = [];
    validateWikidotTables(
      "||~ Col A ||~ Col B ||\n|| Only One ||",
      "bad-cols",
      badErrors,
    );
    expect(badErrors.some((e) => e.includes("Malformed table"))).toBe(true);

    const unclosedErrors: string[] = [];
    validateWikidotTables("||~ Col A ||~ Col B", "unclosed", unclosedErrors);
    expect(unclosedErrors.some((e) => e.includes('missing closing "||"'))).toBe(
      true,
    );
  });

  it("extracts replaces, alters, mutuallyExclusive, level, and classOverrides", () => {
    expect(
      extractReplacesAndAlters(
        "(Note: All casters gain 2 bonus talents.) This replaces the spells class feature, and the Eschew Materials feat.",
      ),
    ).toEqual({
      replaces: ["pf1e-spells", "pf1e-eschew-materials"],
      alters: [],
    });

    expect(
      extractReplacesAndAlters(
        "This replaces seamless guise and specialization and modifies dual identity and vigilante talents.",
      ),
    ).toEqual({
      replaces: ["pf1e-seamless-guise", "pf1e-specialization"],
      alters: ["pf1e-dual-identity", "pf1e-vigilante-talents"],
    });

    expect(
      extractReplacesAndAlters(
        "The dragon companion replaces mount and the cavalier's order.",
      ),
    ).toEqual({
      replaces: ["pf1e-mount", "pf1e-order"],
      alters: [],
    });

    expect(
      detectMutuallyExclusive(
        "Archetypes that alter vigilante talents may be combined with the alter-ego.",
      ),
    ).toBe(false);
    expect(detectMutuallyExclusive("This replaces spells.")).toBe(true);

    expect(detectFeatureLevel("At 8th level, gain a bonus.")).toBe(8);
    expect(detectFeatureLevel("Starting at third level, gain a power.")).toBe(
      3,
    );
    expect(detectFeatureLevel("Gain a bonus at 1st level.")).toBe(1);

    expect(extractClassOverrides("Alignment", "Any neutral.")).toEqual({
      alignment: "Any neutral",
    });
    expect(
      extractClassOverrides(
        "Base Attack Bonus",
        "The spirit mender's base attack bonus is equal to half her level (rounded down).",
      ),
    ).toEqual({ babProgression: "half" });
    expect(
      extractClassOverrides(
        "Class Skills",
        "Adds Spellcraft and Use Magic Device.",
      ),
    ).toEqual({ classSkills: "Adds Spellcraft and Use Magic Device." });
  });

  it("covers exact Wave 6B-1 scope: 61 emitted + 11 reused = 72 PF1e archetypes", () => {
    expect(Object.keys(OLD_PF1E_ARCHETYPE_CONFIGS)).toHaveLength(61);
    expect(Object.keys(REUSED_EXISTING_ARCHETYPES)).toHaveLength(11);
    for (const reusedId of Object.keys(REUSED_EXISTING_ARCHETYPES)) {
      expect(OLD_PF1E_ARCHETYPE_CONFIGS[reusedId]).toBeUndefined();
    }
    expect(DTRPG_BOOK_MAP[129448]).toBe("spheres-of-power");
    expect(DTRPG_BOOK_MAP[151284]).toBe("spheres-of-power-expanded-options");
    expect(DTRPG_BOOK_MAP[173399]).toBe("players-guide-to-skybourne");
    expect(DTRPG_BOOK_MAP[196160]).toBe("shapeshifters-handbook");
    expect(DTRPG_BOOK_MAP[245677]).toBe("abjurers-handbook");
    expect(DTRPG_BOOK_MAP[253494]).toBe("archetypes-of-power");
    expect(DTRPG_BOOK_MAP[260006]).toBe("necromancers-handbook");
    expect(DTRPG_BOOK_MAP[265379]).toBe("tempestarians-handbook");
  });
});

describe("parseOldSopArchetype routing, editions, and validation", () => {
  it("routes mixed-book DTRPG archetypes and stamps edition: original on BOTH archetype and features", () => {
    const { root, contentDir } = makeTempWorkspace();
    try {
      const raw = [
        "title:Old Shield Of The Gods",
        "[[module CSS]]",
        ".noselect { user-select: none; }",
        "[[/module]]",
        '[[div class="noselect" style="float:right"]]',
        '[[image https://example.com/img.jpg link="https://www.drivethrurpg.com/product/245677/The-Abjurers-Handbook?affiliate_id=549120"]]',
        "**The Abjurer's Handbook**",
        "----",
        "[[/div]]**Casting:** The shield of the gods is a Mid-Caster. This replaces the spells class feature.",
        "",
        "**Second Shield (Ex):** At 8th level, gain a second shield. This replaces judgment.",
      ].join("\n");

      const parsed = parseOldSopArchetype(
        raw,
        OLD_PF1E_ARCHETYPE_CONFIGS["shield-of-the-gods"],
        { contentDir, linkResolver: () => null },
      );

      expect(parsed.errors).toEqual([]);
      expect(parsed.archetype?.bookSlug).toBe("abjurers-handbook");
      expect(parsed.archetype?.edition).toBe("original");
      expect(parsed.archetype?.spheres).toEqual(["protection"]);
      expect(parsed.features).toHaveLength(2);
      for (const feat of parsed.features) {
        expect(feat.edition).toBe("original");
        expect(feat.bookSlug).toBe("abjurers-handbook");
      }

      const archMd = renderArchetypeMarkdown(parsed.archetype);
      const featMd = renderArchetypeFeatureMarkdown(parsed.features[1]);
      expect(archMd).toContain('edition: "original"');
      expect(archMd).not.toMatch(/^system:/m);
      expect(featMd).toContain('edition: "original"');
      expect(featMd).toContain('archetypeId: "shield-of-the-gods"');
      expect(featMd).toContain("level: 8");
      expect(featMd).toContain('- "pf1e-judgment"');
      expect(featMd).toContain('tags: ["extraordinary"]');
      expect(featMd).not.toMatch(/^system:/m);
      expect(MIXED_EDITION_BOOKS.has("abjurers-handbook")).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("omits frontmatter edition on pure-original books so entries inherit edition: original", () => {
    const { root, contentDir } = makeTempWorkspace();
    try {
      const raw = [
        "title:Old Sphere Wizard",
        '[[div class="noselect"]]',
        '[[image https://example.com/a.jpg link="https://www.drivethrurpg.com/product/129448/Spheres-of-Power"]]',
        "[[/div]]**Casting:** High-Caster. This replaces the spells class feature.",
        "",
        "**Recommended Casting Tradition:** Traditional magic.",
      ].join("\n");

      const parsed = parseOldSopArchetype(
        raw,
        OLD_PF1E_ARCHETYPE_CONFIGS["sphere-wizard"],
        { contentDir, linkResolver: () => null },
      );

      expect(parsed.errors).toEqual([]);
      expect(parsed.archetype?.bookSlug).toBe("spheres-of-power");
      expect(parsed.archetype?.edition).toBeUndefined();
      expect(parsed.archetype?.body).toContain(
        "**Recommended Casting Tradition:** Traditional magic.",
      );
      expect(parsed.features).toHaveLength(1);
      expect(parsed.features[0].edition).toBeUndefined();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("skips all 11 reused editionless archetypes and refuses protected writes", () => {
    for (const [id, book] of Object.entries(REUSED_EXISTING_ARCHETYPES)) {
      const parsed = parseOldSopArchetype("", { id });
      expect(parsed.reused).toBe(true);
      expect(parsed.reusedBook).toBe(book);
      expect(parsed.errors).toEqual([]);
      expect(buildOutputPlan(parsed, "/tmp")).toEqual([]);
    }

    expect(() =>
      writeOutputPlan(
        [
          {
            entryType: "archetype",
            bookSlug: "archetypes-of-power",
            archetypeId: "arcane-weaponeer",
            filePath:
              "/tmp/archetypes-of-power/power/archetypes/arcane-weaponeer.md",
            content: "x",
          },
        ],
        "write",
      ),
    ).toThrow(/protected path/i);
  });

  it("parses starred headings, colonless bold ability features, and subheadings", () => {
    const { root, contentDir } = makeTempWorkspace();
    try {
      const raw = [
        "title:Old Test Archetype",
        "Intro flavor text.",
        "",
        "**Primal Channeling (Su)** Channel primal energy.",
        "",
        "+++* Bonus Spirit",
        "",
        "++++* Spirit Bonus",
        "Apply spirit bonus to caster level.",
      ].join("\n");

      const parsed = parseOldSopArchetype(
        raw,
        {
          id: "test-arch",
          name: "Test Arch",
          className: "barbarian",
          sourceFile: "old-test-arch.txt",
          defaultBook: "spheres-of-power",
          spheres: ["life"],
        },
        { contentDir, linkResolver: () => null },
      );

      expect(parsed.errors).toEqual([]);
      expect(parsed.features.map((f) => f.id)).toEqual([
        "test-arch-primal-channeling",
        "test-arch-bonus-spirit",
      ]);
      expect(parsed.features[0].tags).toEqual(["supernatural"]);
      expect(parsed.features[1].body).toContain("### Spirit Bonus");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("aborts validation on unknown DTRPG ID, missing className carrier, malformed table, and same-edition collisions", () => {
    const { root, contentDir } = makeTempWorkspace();
    try {
      // Unknown DTRPG ID
      const unknownDtrpg = parseOldSopArchetype(
        '[[div class="noselect"]][[image x link="https://www.drivethrurpg.com/product/999999/Unknown"]][[/div]]**Casting:** Text.',
        OLD_PF1E_ARCHETYPE_CONFIGS["sphere-wizard"],
        { contentDir, linkResolver: () => null },
      );
      expect(
        unknownDtrpg.errors.some((e) =>
          e.includes('Unknown DTRPG product ID "999999"'),
        ),
      ).toBe(true);

      // Missing className carrier
      const missingClass = parseOldSopArchetype(
        "**Casting:** Text.",
        {
          id: "fake-arch",
          name: "Fake Arch",
          className: "nonexistent-class",
          sourceFile: "old-fake-arch.txt",
          defaultBook: "spheres-of-power",
          spheres: [],
        },
        { contentDir, linkResolver: () => null },
      );
      expect(
        missingClass.errors.some((e) =>
          e.includes('Missing className carrier "nonexistent-class"'),
        ),
      ).toBe(true);

      // Malformed table
      const badTable = parseOldSopArchetype(
        "**Domains:** Text.\n||~ A ||~ B ||\n|| Only One ||",
        OLD_PF1E_ARCHETYPE_CONFIGS["sphere-wizard"],
        { contentDir, linkResolver: () => null },
      );
      expect(badTable.errors.some((e) => e.includes("Malformed table"))).toBe(
        true,
      );

      // Same-edition collision against another original book on disk
      writeFile(
        path.join(
          contentDir,
          "sanguinists-handbook/power/archetypes/sphere-wizard.md",
        ),
        '---\nid: "sphere-wizard"\nname: "Sphere Wizard"\nclassName: "wizard"\ntags: []\n---\n',
      );
      const existingIds = scanExistingOriginalArchetypeIds(contentDir);
      const collision = parseOldSopArchetype(
        "**Casting:** Text.",
        OLD_PF1E_ARCHETYPE_CONFIGS["sphere-wizard"],
        { contentDir, existingIds, linkResolver: () => null },
      );
      expect(
        collision.errors.some((e) => e.includes("Same-edition collision")),
      ).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("verifies halfling-dragonrider directly from archive when present", () => {
    const dragonPath = path.join(ARCHIVE_DIR, "old-halfling-dragonrider.txt");
    if (!fs.existsSync(dragonPath)) return;

    const carriers = scanValidClassCarriers(REPO_CONTENT_DIR);
    const dragon = parseOldSopArchetype(
      fs.readFileSync(dragonPath, "utf8"),
      OLD_PF1E_ARCHETYPE_CONFIGS["halfling-dragonrider"],
      { contentDir: REPO_CONTENT_DIR, validClassCarriers: carriers },
    );
    expect(dragon.errors).toEqual([]);
    expect(dragon.archetype?.bookSlug).toBe("players-guide-to-skybourne");
    expect(dragon.archetype?.edition).toBe("original");
    expect(dragon.archetype?.className).toBe("cavalier");
    expect(dragon.features.every((f) => f.edition === "original")).toBe(true);

    const companion = dragon.features.find(
      (f) => f.id === "halfling-dragonrider-dragon-companion",
    );
    expect(companion?.body).toContain(
      "| Dragon Type | Energy Type | Breath Shape |",
    );
    expect(companion?.body).toContain("| Silver | Cold | 30-foot cone |");
    const tableDataRows =
      companion?.body.match(
        /^\| (?:Black|Blue|Green|Red|White|Brass|Bronze|Copper|Gold|Silver) \|/gm,
      ) ?? [];
    expect(tableDataRows).toHaveLength(10);

    const focus = dragon.features.find(
      (f) => f.id === "halfling-dragonrider-focus",
    );
    expect(focus?.replaces).toEqual(["pf1e-mount", "pf1e-order"]);
  });

  it("verifies hemophage directly from archive when present", () => {
    const hemoPath = path.join(ARCHIVE_DIR, "old-hemophage.txt");
    if (!fs.existsSync(hemoPath)) return;

    const carriers = scanValidClassCarriers(REPO_CONTENT_DIR);
    const hemo = parseOldSopArchetype(
      fs.readFileSync(hemoPath, "utf8"),
      OLD_PF1E_ARCHETYPE_CONFIGS.hemophage,
      { contentDir: REPO_CONTENT_DIR, validClassCarriers: carriers },
    );
    expect(hemo.errors).toEqual([]);
    expect(hemo.archetype?.bookSlug).toBe("sanguinists-handbook");
    expect(hemo.archetype?.edition).toBeUndefined();
    expect(hemo.archetype?.className).toBe("bloodrager");
    expect(hemo.archetype?.spheres).toEqual(["blood"]);
    expect(buildArchetypeFilePath(REPO_CONTENT_DIR, hemo.archetype)).toContain(
      path.join("sanguinists-handbook", "power", "archetypes", "hemophage.md"),
    );
    expect(
      buildArchetypeFeatureFilePath(REPO_CONTENT_DIR, hemo.features[0]),
    ).toContain(
      path.join(
        "sanguinists-handbook",
        "power",
        "archetype-features",
        "hemophage",
      ),
    );
    expect(
      findBodyArtifacts(hemo.features.map((f) => f.body).join("\n")),
    ).toEqual([]);
    const greater = hemo.features.find(
      (f) => f.id === "hemophage-sphere-greater-bloodrage",
    );
    const mighty = hemo.features.find(
      (f) => f.id === "hemophage-sphere-mighty-bloodrage",
    );
    expect(greater?.level).toBe(11);
    expect(mighty?.level).toBe(20);
  });

  it("extracts extended level patterns, base-feature levels, and ignores later-sentence scaling upgrades", () => {
    expect(detectFeatureLevel("From 10th level on, expend an AoO.")).toBe(10);
    expect(detectFeatureLevel("From 13th level on, become immune.")).toBe(13);
    expect(
      detectFeatureLevel("Time thieves who reach 20th level ignore aging."),
    ).toBe(20);
    expect(
      detectFeatureLevel("20th level, the geosurveyor masters all terrains."),
    ).toBe(20);
    expect(
      detectFeatureLevel(
        "A spirit-wielder of at least 2nd level may awaken a weapon. At 6th level, it improves.",
      ),
    ).toBe(2);
    expect(
      detectFeatureLevel(
        "A sphere cleric gains 1 magic talent at 2nd level and every 2 levels thereafter.",
      ),
    ).toBe(2);
    expect(
      detectFeatureLevel(
        "The sphere druid gains the Alteration sphere at 4th, 10th, and 16th level. At 20th level, gain a bonus.",
      ),
    ).toBe(4);
    expect(
      detectFeatureLevel(
        "A treasure seeker gains a magic talent at fifth level and every five levels thereafter.",
      ),
    ).toBe(5);
    expect(
      detectFeatureLevel(
        "The folk healer gains Studied Healing as a bonus feat. At 3rd level, gain +2 to Heal.",
      ),
    ).toBe(1);
    expect(
      detectFeatureLevel(
        "A wandslinger may recharge wands. At 11th level, gain an upgrade.",
      ),
    ).toBe(1);
    expect(
      detectFeatureLevel(
        "In place of casting a spell, cast a sphere ability.",
        [],
        ["pf1e-greater-bloodrage"],
      ),
    ).toBe(11);
    expect(
      detectFeatureLevel(
        "Cast two sphere abilities.",
        [],
        ["pf1e-mighty-bloodrage"],
      ),
    ).toBe(20);
  });

  it("strips trailing replaces/modifies/alters directives from classOverrides", () => {
    expect(
      extractClassOverrides(
        "Class Skills",
        "The hemetic philosopher gains all Knowledge skills as class skills. This modifies class skills.",
      ),
    ).toEqual({
      classSkills:
        "The hemetic philosopher gains all Knowledge skills as class skills.",
    });
  });

  it("uses real archive sphere-index summaries when standalone intro is absent while keeping standalone intros intact", () => {
    const { root, contentDir, archiveDir } = makeTempWorkspace();
    try {
      writeFile(
        path.join(archiveDir, "old-time.txt"),
        [
          "+* Archetypes Specializing In Time",
          "",
          "++* -[[[Old Time Stalker]]]",
          "Time Stalkers are Slayers who eventually learn how to negate the negative effects of time magic.",
          "",
          "++* -[[[Old Time Thief]]]",
          "Time Thieves are Rogues who steal time.",
        ].join("\n"),
      );
      const summaries = scanArchiveSphereSummaries(archiveDir);
      expect(summaries.get("time-stalker")).toBe(
        "Time Stalkers are Slayers who eventually learn how to negate the negative effects of time magic.",
      );

      const noIntro = parseOldSopArchetype(
        "title:Old Time Stalker\n**Time Stalker (Su):** From 13th level on, become immune.",
        {
          id: "time-stalker",
          name: "Time Stalker",
          className: "druid",
          sourceFile: "old-time-stalker.txt",
          defaultBook: "spheres-of-power",
          spheres: ["time"],
        },
        { contentDir, archiveSummaries: summaries, linkResolver: () => null },
      );
      expect(noIntro.archetype?.body).toBe(
        "Time Stalkers are Slayers who eventually learn how to negate the negative effects of time magic.",
      );

      const hasIntro = parseOldSopArchetype(
        "title:Old Time Thief\nStandalone intro prose.\n\n**Steal Time (Su):** From 10th level on, steal time.",
        {
          id: "time-thief",
          name: "Time Thief",
          className: "druid",
          sourceFile: "old-time-thief.txt",
          defaultBook: "spheres-of-power",
          spheres: ["time"],
        },
        { contentDir, archiveSummaries: summaries, linkResolver: () => null },
      );
      expect(hasIntro.archetype?.body).toBe("Standalone intro prose.");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("routes ghost-stepper to the-wraith book inheriting edition: original", () => {
    expect(OLD_PF1E_ARCHETYPE_CONFIGS["ghost-stepper"].defaultBook).toBe(
      "the-wraith",
    );
    expect(OLD_PF1E_ARCHETYPE_CONFIGS.hemophage.defaultBook).toBe(
      "sanguinists-handbook",
    );
    expect(OLD_PF1E_ARCHETYPE_CONFIGS["alter-ego"].defaultBook).toBe(
      "conjurers-handbook",
    );
    const ghostPath = path.join(ARCHIVE_DIR, "old-ghost-stepper.txt");
    if (!fs.existsSync(ghostPath)) return;
    const carriers = scanValidClassCarriers(REPO_CONTENT_DIR);
    const ghost = parseOldSopArchetype(
      fs.readFileSync(ghostPath, "utf8"),
      OLD_PF1E_ARCHETYPE_CONFIGS["ghost-stepper"],
      { contentDir: REPO_CONTENT_DIR, validClassCarriers: carriers },
    );
    expect(ghost.errors).toEqual([]);
    expect(ghost.archetype?.bookSlug).toBe("the-wraith");
    expect(ghost.archetype?.edition).toBeUndefined();
    expect(buildArchetypeFilePath(REPO_CONTENT_DIR, ghost.archetype)).toContain(
      path.join("the-wraith", "power", "archetypes", "ghost-stepper.md"),
    );
  });

  it("enforces CLI two-phase abort, dry-run safety, and idempotent --write", () => {
    const { root, contentDir, archiveDir } = makeTempWorkspace();
    try {
      // Phase 1 failure aborts with zero written files
      writeFile(
        path.join(archiveDir, "old-sphere-wizard.txt"),
        'title:Old Sphere Wizard\n[[div class="noselect"]][[image a link="https://www.drivethrurpg.com/product/777777/Bad"]][[/div]]**Casting:** Bad.',
      );
      const failed = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--archetypes",
          "sphere-wizard",
          "--archive",
          archiveDir,
          "--out",
          contentDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(failed.status).toBe(1);
      expect(
        fs.existsSync(
          path.join(
            contentDir,
            "spheres-of-power/power/archetypes/sphere-wizard.md",
          ),
        ),
      ).toBe(false);

      // Valid input: dry-run writes nothing; first write creates; second write is idempotent
      writeFile(
        path.join(archiveDir, "old-sphere-wizard.txt"),
        [
          "title:Old Sphere Wizard",
          '[[div class="noselect"]][[image a link="https://www.drivethrurpg.com/product/129448/Spheres-of-Power"]][[/div]]**Casting:** High-Caster. This replaces the spells class feature.',
          "",
          "**Spell Points:** Equal to level + Int.",
        ].join("\n"),
      );

      const dry = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--archetypes",
          "sphere-wizard",
          "--archive",
          archiveDir,
          "--out",
          contentDir,
          "--dry-run",
        ],
        { encoding: "utf8" },
      );
      expect(dry.status).toBe(0);
      expect(
        fs.existsSync(
          path.join(
            contentDir,
            "spheres-of-power/power/archetypes/sphere-wizard.md",
          ),
        ),
      ).toBe(false);

      const write1 = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--archetypes",
          "sphere-wizard",
          "--archive",
          archiveDir,
          "--out",
          contentDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(write1.status).toBe(0);
      expect(write1.stdout).toContain("written=3 unchanged=0");

      const write2 = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--archetypes",
          "sphere-wizard",
          "--archive",
          archiveDir,
          "--out",
          contentDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(write2.status).toBe(0);
      expect(write2.stdout).toContain("written=0 unchanged=3");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
