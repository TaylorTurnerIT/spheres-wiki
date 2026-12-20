import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import { parseArchetypePage } from "../../../scripts/converter/parsers/archetype.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

function makeTempContentDir() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-arch-test-"));
  const write = (rel: string, content: string) => {
    const fp = path.join(tmpDir, rel);
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, content, "utf8");
  };

  write(
    "ultimate-spheres-of-power/_book.yaml",
    'title: "Ultimate Spheres of Power"\nedition: ultimate\n',
  );
  write(
    "spheres-of-power/_book.yaml",
    'title: "Spheres of Power"\nedition: original\n',
  );
  write(
    "archetypes-of-power/_book.yaml",
    'title: "Archetypes of Power"\npublishedDate: 2018-01-01\n',
  );
  write(
    "arcforge-players-compendium/_book.yaml",
    'title: "Arcforge Players Compendium"\nbuyUrl: "https://www.drivethrurpg.com/en/product/519037/arcforge-players-compendium"\n',
  );
  write(
    "arcforge-campaign-setting-gleam-of-eternity/_book.yaml",
    'title: "Arcforge Campaign Setting: Gleam of Eternity"\n',
  );
  write(
    "diamond-polished-spheres-dark-sphere/_book.yaml",
    'title: "Diamond Polished Spheres: Dark Sphere"\nedition: polished\n',
  );

  write(
    "ultimate-spheres-of-power/power/classes/shifter.md",
    '---\nid: "shifter"\nname: "Shifter"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/power/class-features/shifter/shifter-quick-transformation.md",
    '---\nid: "shifter-quick-transformation"\nname: "Quick Transformation"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/power/classes/thaumaturge.md",
    '---\nid: "thaumaturge"\nname: "Thaumaturge"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/power/class-features/thaumaturge/thaumaturge-forbidden-lore.md",
    '---\nid: "thaumaturge-forbidden-lore"\nname: "Forbidden Lore"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/power/class-features/thaumaturge/thaumaturge-invocations.md",
    '---\nid: "thaumaturge-invocations"\nname: "Invocations"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/pf1e/classes/vigilante.md",
    '---\nid: "vigilante"\nname: "Vigilante"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/pf1e/classes/paladin.md",
    '---\nid: "paladin"\nname: "Paladin"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/pf1e/classes/mesmerist.md",
    '---\nid: "mesmerist"\nname: "Mesmerist"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/pf1e/classes/voyager.md",
    '---\nid: "voyager"\nname: "Voyager"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/pf1e/classes/bard.md",
    '---\nid: "bard"\nname: "Bard"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/power/spheres/mind.md",
    '---\nid: "mind"\nname: "Mind"\nicon: "mind"\n---\n',
  );
  write(
    "ultimate-spheres-of-power/power/spheres/conjuration.md",
    '---\nid: "conjuration"\nname: "Conjuration"\nicon: "conjuration"\n---\n',
  );

  return tmpDir;
}

describe("converter/parsers/archetype — inline fixtures", () => {
  it("parses Power archetypes with **Feature (Su):** tags, canonical replaces, and zero-intro summaries", () => {
    const tmpDir = makeTempContentDir();
    try {
      const lexicon = loadBookLexicon(tmpDir);
      const rawText = [
        "title:Moonbound Shifter",
        "parent:shifter",
        "**Lunar Aspect (Su):** At 1st level, the moonbound shifter gains the Mind sphere as a bonus sphere.",
        "",
        "This replaces quick transformation.",
        "",
        "**Pack Solidarity (Ex):** At 4th level, the shifter grants allies a +2 bonus. Archetypes that alter bestial traits may be combined with this archetype.",
        "",
        "[[include sop-template]]",
      ].join("\n");

      const cls = classifyArchivePage({
        slug: "moonbound-shifter",
        rawText,
        lexicon,
        contentDir: tmpDir,
      });
      const parsed = parseArchetypePage({
        slug: "moonbound-shifter",
        rawText,
        classification: cls,
        lexicon,
        contentDir: tmpDir,
      });

      expect(parsed.quarantined).toEqual([]);
      expect(parsed.items).toHaveLength(3);

      const arch = parsed.items[0];
      expect(arch.relPath).toBe(
        "ultimate-spheres-of-power/power/archetypes/moonbound-shifter.md",
      );
      expect(arch.frontmatter.className).toBe("shifter");
      expect(arch.frontmatter.spheres).toEqual(["mind"]);
      expect("system" in arch.frontmatter).toBe(false);
      expect(arch.body).toBe(
        "The Moonbound Shifter is an archetype for the [Shifter](@power:class:shifter) class.",
      );

      const lunar = parsed.items[1];
      expect(lunar.frontmatter.id).toBe("moonbound-shifter-lunar-aspect");
      expect(lunar.frontmatter.tags).toEqual(["supernatural"]);
      expect(lunar.frontmatter.level).toBe(1);
      expect(lunar.frontmatter.replaces).toEqual([
        "shifter-quick-transformation",
      ]);

      const pack = parsed.items[2];
      expect(pack.frontmatter.level).toBe(4);
      expect(pack.frontmatter.tags).toEqual(["extraordinary"]);
      expect(pack.frontmatter.mutuallyExclusive).toBe(false);

      const pipe = runConversionPipeline(parsed.items, { write: false });
      expect(pipe.errors).toEqual([]);
      expect(pipe.warnings).toEqual([]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps nested notes, sidebars, and OPTION_LIST_HEADING_NAMES inside their owning feature and preserves long intros", () => {
    const tmpDir = makeTempContentDir();
    try {
      const lexicon = loadBookLexicon(tmpDir);
      const longIntro = `${"Detailed background lore about the pact and its planar origins. ".repeat(65)}\n\nThis archetype requires [[[sphere mesmerist]]] or [[[champion mesmerist]]].`;
      const rawText = [
        "title:Planar Bond (Vigilante Archetype)",
        "parent:spheres-of-power",
        longIntro,
        "",
        "**Tag Team:** At 1st level, the planar bond gains the Conjuration sphere as a bonus sphere.",
        "",
        "**Note:** This note stays inside Tag Team.",
        "",
        "**Author's Note:** This author note stays inside Tag Team.",
        "",
        "**Example:** This example stays inside Tag Team.",
        "",
        "**Prerequisites:** Special prerequisite note inside Tag Team.",
        "",
        "**Special:** Special rule inside Tag Team.",
        "",
        "**Normal:** Normal rule inside Tag Team.",
        "",
        "**They go where?**",
        "Nowhere measurable in normal gameplay.",
        "",
        "This replaces seamless guise and specialization and modifies dual identity and vigilante talents.",
        "",
        "++ Avowed Pledges",
        "+++ Pledge of Courage",
        "**Valiant Heart (Ex):** At 3rd level, gain +2 morale bonus.",
        "",
        "[[include sop-template]]",
      ].join("\n");

      const parsed = parseArchetypePage({
        slug: "planar-bond",
        rawText,
        classification: {
          category: "archetype",
          system: "power",
          edition: "ultimate",
          defaultBook: "ultimate-spheres-of-power",
        },
        lexicon,
        contentDir: tmpDir,
      });

      expect(parsed.items).toHaveLength(3);
      const arch = parsed.items[0];
      expect(arch.frontmatter.className).toBe("vigilante");
      expect(arch.frontmatter.spheres).toEqual(["conjuration"]);
      expect(arch.body.length).toBeGreaterThan(3500);
      expect(arch.body).toContain(
        "This archetype requires sphere mesmerist or champion mesmerist.",
      );

      const tagTeam = parsed.items[1];
      expect(tagTeam.frontmatter.id).toBe("planar-bond-tag-team");
      expect(tagTeam.frontmatter.replaces).toEqual([
        "pf1e-seamless-guise",
        "pf1e-specialization",
      ]);
      expect(tagTeam.frontmatter.alters).toEqual([
        "pf1e-dual-identity",
        "pf1e-vigilante-talents",
      ]);
      expect(tagTeam.body).toContain("**They go where?**");
      expect(tagTeam.body).toContain("**Author's Note:**");
      expect(tagTeam.body).toContain("**Normal:**");

      const pledges = parsed.items[2];
      expect(pledges.frontmatter.id).toBe("planar-bond-avowed-pledges");
      expect(pledges.body).toContain("## Pledge of Courage");
      expect(pledges.body).toContain("**Valiant Heart (Ex):**");

      expect(
        runConversionPipeline(parsed.items, { write: false }).errors,
      ).toEqual([]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("splits [[tab Gleam of Eternity]] cleanly without invalid edition frontmatter and handles ACF pages", () => {
    const tmpDir = makeTempContentDir();
    try {
      const lexicon = loadBookLexicon(tmpDir);
      const gleamRaw = [
        "title:Projectionist (Voyager Archetype)",
        "[[tabview]]",
        "[[tab Players Compendium]]",
        "Shadow pathway traveler.",
        "",
        "++ Shadowdancer (Su)",
        "At 1st level, gain Warp sphere. This replaces accelerate.",
        "[[/tab]]",
        "[[tab Gleam of Eternity]]",
        "Shadow pathway traveler (Gleam).",
        "",
        "++ Shadowdancer (Su)",
        "At 1st level, gain Warp sphere. If a voyager chooses at 5th level, it applies earlier. This replaces accelerate.",
        "[[/tab]]",
        "[[/tabview]]",
        "[[include cots]]",
      ].join("\n");

      const gleamParsed = parseArchetypePage({
        slug: "arcforge-projectionist",
        rawText: gleamRaw,
        classification: {
          category: "archetype",
          system: "champions",
          edition: null,
          defaultBook: "arcforge-players-compendium",
        },
        lexicon,
        contentDir: tmpDir,
      });

      const gleamArch = gleamParsed.items.find((i) =>
        i.relPath.startsWith("arcforge-campaign-setting-gleam-of-eternity/"),
      );
      expect(gleamArch).toBeDefined();
      expect(gleamArch?.frontmatter.id).toBe(
        "arcforge-projectionist-gleam-of-eternity",
      );
      expect(gleamArch?.frontmatter.name).toBe(
        "Projectionist (Gleam of Eternity)",
      );
      expect(gleamArch?.frontmatter.edition).toBeUndefined();
      const gleamFeat = gleamParsed.items.find(
        (i) =>
          i.frontmatter.id ===
          "arcforge-projectionist-gleam-of-eternity-shadowdancer",
      );
      expect(gleamFeat?.frontmatter.level).toBe(1);
      expect(
        runConversionPipeline(gleamParsed.items, { write: false }).errors,
      ).toEqual([]);

      const acfRaw = [
        "title:DRS Thaumaturge Class Features",
        "parent:thaumaturge",
        "[[tabview]]",
        "[[tab Polished Dark]]",
        "++ Thaumaturge Alternate Class Features",
        "++++ Occulted Visions",
        "At 1st level, gain Dark sphere. This ability alters forbidden lore and replaces the channel punishment invocation.",
        "[[/tab]]",
        "[[/tabview]]",
      ].join("\n");

      const acfParsed = parseArchetypePage({
        slug: "drs-thaumaturge-class-features",
        rawText: acfRaw,
        classification: {
          category: "archetype",
          system: "power",
          edition: "polished",
          defaultBook: "diamond-polished-spheres-dark-sphere",
          parentClass: "thaumaturge",
        },
        lexicon,
        contentDir: tmpDir,
      });

      expect(acfParsed.items).toHaveLength(1);
      const acf = acfParsed.items[0];
      expect(acf.relPath).toBe(
        "diamond-polished-spheres-dark-sphere/power/archetype-features/thaumaturge-alternate-class-features/thaumaturge-occulted-visions.md",
      );
      expect(acf.frontmatter.archetypeId).toBe(
        "thaumaturge-alternate-class-features",
      );
      expect(acf.frontmatter.isAlternateClassFeature).toBe(true);
      expect(acf.frontmatter.edition).toBeUndefined();
      expect(acf.frontmatter.alters).toEqual([
        "thaumaturge-forbidden-lore",
        "thaumaturge-invocations",
      ]);
      expect(
        runConversionPipeline(acfParsed.items, { write: false }).errors,
      ).toEqual([]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("emits explicit edition only on power entries differing from _book.yaml and quarantines non-archetypes", () => {
    const tmpDir = makeTempContentDir();
    try {
      const lexicon = loadBookLexicon(tmpDir);
      const mixedEditionRaw = [
        "title:Knave (Bard Archetype)",
        "[[tabview]]",
        "[[tab Ultimate]]",
        "Ultimate intro.",
        "",
        "+++ Fool's Play (Su)",
        "At 1st level, perform.",
        "[[/tab]]",
        "[[tab Original]]",
        "[[include old-knave]]",
        "[[/tab]]",
        "[[/tabview]]",
        "[[include sop-template]]",
      ].join("\n");

      const knaveParsed = parseArchetypePage({
        slug: "knave",
        rawText: mixedEditionRaw,
        lexicon,
        contentDir: tmpDir,
      });
      expect(knaveParsed.skippedTabs).toHaveLength(1);

      const oldKnaveRaw = [
        "title:Old Knave",
        '[[image https://example.com/x link="https://www.drivethrurpg.com/product/253494/Archetypes-of-Power"]]',
        "Original intro.",
        "",
        "**Fool's Play (Su):** At 1st level, perform. This replaces countersong.",
      ].join("\n");
      const oldKnaveParsed = parseArchetypePage({
        slug: "old-knave",
        rawText: oldKnaveRaw,
        classification: {
          category: "archetype",
          system: "power",
          edition: "original",
          defaultBook: "archetypes-of-power",
        },
        lexicon,
        contentDir: tmpDir,
      });
      expect(oldKnaveParsed.items[0].frontmatter.edition).toBe("original");
      expect(oldKnaveParsed.items[0].frontmatter.className).toBe("bard");

      const speciesRaw = [
        "title:Xodai",
        "++ Alternate Species Traits",
        "++++ Arcane Sustenance (Su)",
        "This ability replaces minor fortification.",
      ].join("\n");
      const speciesParsed = parseArchetypePage({
        slug: "xodai",
        rawText: speciesRaw,
        lexicon,
        contentDir: tmpDir,
      });
      expect(speciesParsed.items).toEqual([]);
      expect(speciesParsed.quarantined).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps bold sub-fields inside hasSubHeading blocks, skips H1 feat sections, and guards explicit class titles", () => {
    const tmpDir = makeTempContentDir();
    try {
      const lexicon = loadBookLexicon(tmpDir);
      const rawText = [
        "title:Arcanopulser",
        "parent:shifter",
        "**Source:** Ultimate Spheres of Power",
        "",
        "+ Pathways",
        "+++ Path of the Arcane",
        "Deal force damage.",
        "**Ascension Benefit:** Gain spell resistance.",
        "**Requires:** 5th level.",
        "**Code of Conduct:** Protect the balance.",
        "**Oath Spells:** 1st—shield.",
        "",
        "+ Arcanopulser Feats",
        "++++ Pulsemage's Arsenal",
        "**Benefits:** Free shield.",
        "[[include sop-template]]",
      ].join("\n");

      const parsed = parseArchetypePage({
        slug: "arcanopulser",
        rawText,
        classification: {
          category: "archetype",
          system: "power",
          edition: "ultimate",
          defaultBook: "ultimate-spheres-of-power",
          parentClass: "shifter",
        },
        lexicon,
        contentDir: tmpDir,
      });
      const ids = parsed.items.map((i) => i.frontmatter.id);
      expect(ids).toEqual(["arcanopulser", "arcanopulser-pathways"]);
      expect(parsed.items[1].body).toContain("**Ascension Benefit:**");
      expect(parsed.items[1].body).toContain("**Code of Conduct:**");
      expect(parsed.items[1].body).not.toContain("Pulsemage's Arsenal");

      const solarian = parseArchetypePage({
        slug: "monadic-sage",
        rawText:
          "title:Monadic Sage (Solarian Archetype)\nUses sage-like calm and technician gears.\n++ Solar Focus\nAt 1st level.",
        lexicon,
        contentDir: tmpDir,
      });
      expect(solarian.items).toEqual([]);
      expect(solarian.quarantined).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("preserves existing specific book on weak fallback without merging distinct editions", () => {
    const tmpDir = makeTempContentDir();
    try {
      const skyDir = path.join(tmpDir, "players-guide-to-skybourne");
      fs.mkdirSync(path.join(skyDir, "power/archetypes"), { recursive: true });
      fs.writeFileSync(
        path.join(skyDir, "_book.yaml"),
        'title: "Player\'s Guide to Skybourne"\n',
      );
      fs.writeFileSync(
        path.join(skyDir, "power/archetypes/halfling-dragonrider.md"),
        '---\nid: "halfling-dragonrider"\nname: "Halfling Dragonrider"\nclassName: "paladin"\nedition: "original"\ntags: []\n---\n',
      );
      fs.mkdirSync(
        path.join(tmpDir, "worldwalkers-handbook/power/archetypes"),
        {
          recursive: true,
        },
      );
      fs.writeFileSync(
        path.join(tmpDir, "worldwalkers-handbook/_book.yaml"),
        'title: "The Worldwalker\'s Handbook"\nedition: "original"\n',
      );
      fs.writeFileSync(
        path.join(
          tmpDir,
          "worldwalkers-handbook/power/archetypes/broadcast-blade.md",
        ),
        '---\nid: "broadcast-blade"\nname: "Broadcast Blade"\nclassName: "paladin"\ntags: []\n---\n',
      );
      const lexicon = loadBookLexicon(tmpDir);

      const dragonrider = parseArchetypePage({
        slug: "halfling-dragonrider",
        rawText:
          "title:Halfling Dragonrider\nparent:spheres-of-power\n**Dragon Companion:** Paladin mount.",
        classification: {
          category: "archetype",
          system: "power",
          edition: "original",
          defaultBook: "spheres-of-power",
          parentClass: "paladin",
        },
        lexicon,
        contentDir: tmpDir,
      });
      expect(dragonrider.items[0].relPath).toBe(
        "players-guide-to-skybourne/power/archetypes/halfling-dragonrider.md",
      );
      expect(dragonrider.items[0].frontmatter.edition).toBe("original");

      const broadcast = parseArchetypePage({
        slug: "broadcast-blade",
        rawText:
          "title:Broadcast Blade\n[[tabview]][[tab Ultimate]]\n++ Warp Warrior\nThis replaces smite evil.\n[[/tab]][[/tabview]]\n[[include sop-template]]",
        classification: {
          category: "archetype",
          system: "power",
          edition: "ultimate",
          defaultBook: "ultimate-spheres-of-power",
          parentClass: "paladin",
        },
        lexicon,
        contentDir: tmpDir,
      });
      expect(broadcast.items[0].relPath).toBe(
        "ultimate-spheres-of-power/power/archetypes/broadcast-blade.md",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("converter/parsers/archetype — archive golden benchmark", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it.skipIf(!hasArchive)(
    "converts golden tricky archive archetypes with zero errors, zero leaks, and >=99% recall",
    () => {
      const goldenArchetypes = [
        "alter-ego",
        "avowed",
        "beastlord",
        "conniving-bastard",
        "devoted-disciple",
        "essentialist",
        "faithful-shepherd",
        "knave",
        "ordained-hunter",
        "soaring-blade",
        "sphere-summoner",
        "spirit-mender",
        "ravener",
        "arcforge-projectionist",
        "allusionist",
        "magekiller",
        "partisan",
      ];

      const allItems = [];
      for (const slug of goldenArchetypes) {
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
        expect(cls.category).toBe("archetype");
        const parsed = parseArchetypePage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          contentDir: CONTENT_DIR,
          linkResolver,
        });
        expect(parsed.quarantined).toEqual([]);
        allItems.push(...parsed.items);
      }

      // Verify crimson-dancer is classified as a class, not an archetype
      const cdRaw = fs.readFileSync(
        path.join(ARCHIVE_DIR, "crimson-dancer.txt"),
        "utf8",
      );
      expect(
        classifyArchivePage({
          slug: "crimson-dancer",
          rawText: cdRaw,
          lexicon,
          contentDir: CONTENT_DIR,
        }).category,
      ).toBe("class");

      const pipe = runConversionPipeline(allItems, { write: false });
      expect(pipe.errors).toEqual([]);
      expect(pipe.warnings).toEqual([]);
      for (const item of pipe.planned) {
        expect(item.artifacts).toEqual([]);
        if (item.diff) {
          expect(item.diff.recall).toBeGreaterThanOrEqual(0.99);
          expect(item.diff.changedNegations).toEqual([]);
          expect(item.diff.changedNumbers).toEqual([]);
        }
      }

      const byPath = new Map(pipe.planned.map((p) => [p.relPath, p]));
      expect(
        byPath.get(
          "conjurers-handbook/power/archetype-features/alter-ego/alter-ego-tag-team.md",
        )?.body,
      ).toContain("**They go where?**");
      expect(
        byPath.get(
          "ultimate-spheres-of-power/power/archetypes/conniving-bastard.md",
        )?.body,
      ).toContain("This archetype requires");
      expect(
        byPath.get(
          "archetypes-of-power-2/champions/archetype-features/avowed/avowed-avowed-pledges.md",
        )?.body,
      ).toContain("Pledge of Agency");
      expect(
        byPath.get(
          "arcforge-campaign-setting-gleam-of-eternity/champions/archetypes/arcforge-projectionist-gleam-of-eternity.md",
        )?.frontmatter.edition,
      ).toBeUndefined();
    },
  );

  it("quarantines unmatched sphere-<class> slugs (sphere-harbinger, sphere-stalker, sphere-warder) instead of misbinding to extraClasses", () => {
    const extraClasses = {
      classes: [
        {
          id: "sphereshaper",
          name: "Sphereshaper",
          system: "power",
          book: "spheres-of-akasha",
        },
      ],
      features: [
        {
          className: "sphereshaper",
          id: "sphereshaper-essence-pool",
          name: "Essence Pool",
        },
        {
          className: "sphereshaper",
          id: "sphereshaper-improved-essence-capacity",
          name: "Improved Essence Capacity",
        },
      ],
    };
    for (const [slug, title, baseClass] of [
      ["sphere-harbinger", "Sphere Harbinger", "harbinger"],
      ["sphere-stalker", "Sphere Stalker", "stalker"],
      ["sphere-warder", "Sphere Warder", "warder"],
    ]) {
      const raw = [
        `title:${title}`,
        "++ Casting",
        `A ${slug} may combine spheres and talents. This replaces the ${baseClass}’s essence pool and improved essence capacity class features.`,
        "[[include sop-template]]",
      ].join("\n");
      const cls = classifyArchivePage({
        slug,
        rawText: raw,
        lexicon,
        contentDir: CONTENT_DIR,
      });
      const parsed = parseArchetypePage({
        slug,
        rawText: raw,
        classification: cls,
        lexicon,
        contentDir: CONTENT_DIR,
        linkResolver,
        extraClasses,
      });
      expect(parsed.items).toEqual([]);
      expect(parsed.quarantined).toHaveLength(1);
    }
  });

  it("does not lock bold-started features when a bold feature absorbs a nested ++++ subheading", () => {
    const raw = [
      "title:Mixed Bold Archetype (Fighter Archetype)",
      "**First Feature:** At 1st level, gain a stance. This replaces bravery.",
      "++++ Nested Sub-Option",
      "Details for the nested sub-option.",
      "**Second Feature:** At 3rd level, gain a strike. This replaces armor training.",
      "++ Final Heading Feature",
      "At 5th level, gain mastery. This replaces weapon training.",
      "[[include som-template]]",
    ].join("\n");
    const cls = classifyArchivePage({
      slug: "mixed-bold-archetype",
      rawText: raw,
      lexicon,
      contentDir: CONTENT_DIR,
    });
    const parsed = parseArchetypePage({
      slug: "mixed-bold-archetype",
      rawText: raw,
      classification: cls,
      lexicon,
      contentDir: CONTENT_DIR,
      linkResolver,
    });
    const ids = parsed.items.map((item) => item.frontmatter.id);
    expect(ids).toContain("mixed-bold-archetype-first-feature");
    expect(ids).toContain("mixed-bold-archetype-second-feature");
    expect(ids).toContain("mixed-bold-archetype-final-heading-feature");
  });

  it("strips multi-level ordinal lists, handles 'in addition to', and expands numbered training series", () => {
    const tmpDir = makeTempContentDir();
    try {
      const gsPath = path.join(
        tmpDir,
        "ultimate-spheres-of-power/pf1e/classes/gunslinger.md",
      );
      fs.writeFileSync(
        gsPath,
        '---\nid: "gunslinger"\nname: "Gunslinger"\n---\n',
      );
      const lexicon = loadBookLexicon(tmpDir);
      const resolver = buildRepoLinkResolver(tmpDir);
      const raw = [
        "title:Series Test Archetype (Gunslinger Archetype)",
        "++ Blended Training",
        "Gain talents.",
        "This replaces gun training 1, 2, 3, and 4 and bonus feats.",
        "++ Vigilante Swap",
        "Gain talents.",
        "This replaces unshakable, in addition to the vigilante talents granted at 2nd, 8th, and 14th level, and the social talents granted at 5th, 11th, 17th level.",
        "[[include sop-template]]",
      ].join("\n");
      const cls = classifyArchivePage({
        slug: "series-test-archetype",
        rawText: raw,
        lexicon,
        contentDir: tmpDir,
      });
      const parsed = parseArchetypePage({
        slug: "series-test-archetype",
        rawText: raw,
        classification: cls,
        lexicon,
        contentDir: tmpDir,
        linkResolver: resolver,
      });
      const byId = new Map(
        parsed.items.map((item) => [item.frontmatter.id, item.frontmatter]),
      );
      expect(
        byId.get("series-test-archetype-blended-training")?.replaces,
      ).toEqual([
        "pf1e-gun-training-1",
        "pf1e-gun-training-2",
        "pf1e-gun-training-3",
        "pf1e-gun-training-4",
        "pf1e-bonus-feats",
      ]);
      expect(
        byId.get("series-test-archetype-vigilante-swap")?.replaces,
      ).toEqual([
        "pf1e-unshakable",
        "pf1e-vigilante-talents",
        "pf1e-social-talents",
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("normalizes Base Attack Bonus overrides to tokens and omits unrecognized prose", () => {
    const tmpDir = makeTempContentDir();
    try {
      const lexicon = loadBookLexicon(tmpDir);
      const resolver = buildRepoLinkResolver(tmpDir);

      const parseBabCase = (heading: string, prose: string) => {
        const page = [
          "title:BAB Case (Paladin Archetype)",
          `++ ${heading}`,
          prose,
          "This alters base attack bonus.",
          "[[include sop-template]]",
        ].join("\n");
        const cls = classifyArchivePage({
          slug: "bab-case",
          rawText: page,
          lexicon,
          contentDir: tmpDir,
        });
        return parseArchetypePage({
          slug: "bab-case",
          rawText: page,
          classification: cls,
          lexicon,
          contentDir: tmpDir,
          linkResolver: resolver,
        }).items.find((item) => item.frontmatter.archetypeId === "bab-case");
      };

      expect(
        parseBabCase(
          "Base Attack Bonus",
          "A battle-born gains base attack bonus equal to a conscript of her class level.",
        )?.frontmatter.classOverrides,
      ).toEqual({ babProgression: "full" });
      expect(
        parseBabCase(
          "Base Attack Bonus",
          "The spellforge gains base attack bonus equal to a Commander of his class level.",
        )?.frontmatter.classOverrides,
      ).toEqual({ babProgression: "3/4" });
      expect(
        parseBabCase(
          "Base Attack Bonus",
          "A feylord gains base attack bonus equal to an incanter of his class level.",
        )?.frontmatter.classOverrides,
      ).toEqual({ babProgression: "half" });
      expect(
        parseBabCase(
          "Base Attack Bonus",
          "A tester adjusts attack progression in an unusual special way.",
        )?.frontmatter.classOverrides,
      ).toBeUndefined();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
