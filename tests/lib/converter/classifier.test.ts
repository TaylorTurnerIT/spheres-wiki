import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const lexicon = loadBookLexicon(CONTENT_DIR);

describe("converter/core/classifier — spheres & systems", () => {
  it("classifies spheres across Power, Might, Guile, Original, and Polished", () => {
    const guileSphere = classifyArchivePage({
      slug: "communication",
      lexicon,
      rawText:
        "title:Communication\n+ ##4B0092|Base Abilities##\nYou gain Skill Expertise.\n+ ##4B0092|Communication Talents##\n[[include sog-template]]",
    });
    expect(guileSphere.category).toBe("sphere");
    expect(guileSphere.system).toBe("guile");
    expect(guileSphere.defaultBook).toBe("spheres-of-guile");

    const oldPowerSphere = classifyArchivePage({
      slug: "old-alteration",
      lexicon,
      rawText:
        "title:Old Alteration\nWhen you gain the Alteration sphere, you gain Shapeshift.\n+ Base Abilities\n+ Basic Talents\n[[include sop-template]]",
    });
    expect(oldPowerSphere.category).toBe("sphere");
    expect(oldPowerSphere.edition).toBe("original");
    expect(oldPowerSphere.defaultBook).toBe("spheres-of-power");

    const polishedSphere = classifyArchivePage({
      slug: "polished-dark",
      lexicon,
      rawText:
        "title:Polished Dark\n[[tabview]][[tab Polished Dark]]\n+ Base Abilities\n[[/tab]][[/tabview]]\n[[include sop-template]]",
    });
    expect(polishedSphere.category).toBe("sphere");
    expect(polishedSphere.edition).toBe("polished");
    expect(polishedSphere.defaultBook).toBe(
      "diamond-polished-spheres-dark-sphere",
    );
  });

  it("ignores entry-level DTRPG source lines and resolves sphere continuation system and owning book", () => {
    const natureCont = classifyArchivePage({
      slug: "nature-2",
      lexicon,
      contentDir: CONTENT_DIR,
      rawText: [
        "title:nature-2",
        "+ Advanced Nature Talents",
        "++++ Cyclone (air, geomancing)",
        "Spend 2 spell points to conjure a cyclone.",
        "++ Feats",
        "++++ Mage of Spore and Fungus [DRS]",
        "^^**Source:** [https://www.drivethrurpg.com/en/product/574642/diamond-spheres-erudition-esoterica Diamond Spheres: Erudition & Esoterica]^^",
        "**Benefit:** Grow fungi.",
        "[[include sop-template]]",
      ].join("\n"),
    });
    expect(natureCont.category).toBe("sphere");
    expect(natureCont.system).toBe("power");
    expect(natureCont.defaultBook).toBe("ultimate-spheres-of-power");

    const tinkerLegendary = classifyArchivePage({
      slug: "tinker-legendary-talents",
      lexicon,
      contentDir: CONTENT_DIR,
      rawText: [
        "title:Tinker Legendary Talents",
        "++ Tinker Sphere Legendary Talents",
        "++++ Magic Set (gizmo)",
        "Spend spell points using your caster level for magic gizmos.",
        "++++ Workaround Craftsmanship [DRS]",
        "^^**Source:** [https://www.drivethrurpg.com/en/product/556860/diamond-spheres-expanded-tinker-and-silverminds Diamond Spheres: Expanded Tinker and Silverminds]^^",
        "Suppress one Tinker tradition drawback.",
      ].join("\n"),
    });
    expect(tinkerLegendary.category).toBe("sphere");
    expect(tinkerLegendary.system).toBe("might");
    expect(tinkerLegendary.defaultBook).toBe("ultimate-engineering");
  });
});

describe("converter/core/classifier — classes, archetypes, feats, meta", () => {
  it("classifies classes, prestige classes, and archetypes with parentClass", () => {
    const mightClass = classifyArchivePage({
      slug: "armiger",
      lexicon,
      rawText:
        "title:Armiger\n**Hit Die:** d10\n**Class Skills:** Acrobatics\n||~ Level ||~ Base Attack Bonus ||\n|| 20th || +20 ||\n[[include som-template]]",
    });
    expect(mightClass.category).toBe("class");
    expect(mightClass.system).toBe("might");

    const prestige = classifyArchivePage({
      slug: "aeronaut-captain",
      lexicon,
      rawText:
        "title:Aeronaut Captain\n**Requirements:** BAB +5\n**Hit Die:** d10\n||~ Level ||~ Base Attack Bonus ||\n|| 10th || +10 ||\n[[include som-template]]",
    });
    expect(prestige.category).toBe("prestige-class");

    const archetype = classifyArchivePage({
      slug: "adamant-guardian",
      lexicon,
      rawText:
        "title:Adamant Guardian\nparent:sentinel\nThis ability replaces guardian challenge.\n[[include som-template]]",
    });
    expect(archetype.category).toBe("archetype");
    expect(archetype.parentClass).toBe("sentinel");
  });

  it("classifies feats, traditions, pf1e articles, meta, and out-of-scope", () => {
    expect(
      classifyArchivePage({
        slug: "champion-feats",
        lexicon,
        rawText: "title:Champion Feats\n[[include cots]]",
      }).category,
    ).toBe("feats");
    expect(
      classifyArchivePage({
        slug: "trade-traditions",
        lexicon,
        rawText: "title:Trade Traditions\n[[include sog-template]]",
      }).category,
    ).toBe("traditions");
    expect(
      classifyArchivePage({
        slug: "rogue-talents",
        lexicon,
        rawText: "title:Rogue Talents\n[[include sop-template]]",
      }).system,
    ).toBe("pf1e");
    expect(
      classifyArchivePage({
        slug: "sop-template",
        lexicon,
        rawText: "title:SoP Template\nparent:templates",
      }).category,
    ).toBe("meta");
    expect(
      classifyArchivePage({
        slug: "1st-level-spirits",
        lexicon,
        rawText: "title:1st Level Spirits\nparent:pact-magic",
      }).category,
    ).toBe("out-of-scope");
  });

  it("treats _* slugs, meta slugs, and [[module Pages]] as meta", () => {
    for (const slug of [
      "_template",
      "about-the-ogl-news-and-the-wiki-s-future",
      "coss",
      "dds-discord",
      "pitching-a-product",
      "recent-changes",
      "spheres-of-power-old",
    ]) {
      expect(classifyArchivePage({ slug, lexicon, rawText: "" }).category).toBe(
        "meta",
      );
    }
    expect(
      classifyArchivePage({
        slug: "custom-index",
        lexicon,
        rawText: "title:Custom Index\n[[module Pages]]\n",
      }).category,
    ).toBe("meta");
  });

  it("filters out-of-scope sibling/3PP pages with negation-safe Wiki Note and cross-setting DTRPG guards", () => {
    expect(
      classifyArchivePage({
        slug: "apocalypse-shaper",
        lexicon,
        rawText:
          'title:Apocalypse Shaper (Shifter (UW) Archetype)\n[[image x.jpg link="https://www.drivethrurpg.com/product/269801/The-City-of-7-Seraphs"]]\n**Wiki Note:** This archetype is for Ultimate Wilderness, not for the [[[Shifter]]] from Spheres of Power found on this site.\n[[include coss]]',
      }).category,
    ).toBe("out-of-scope");
    expect(
      classifyArchivePage({
        slug: "mythic-shifter-options",
        lexicon,
        rawText:
          "title:Mythic Shifter Options\n**Wiki Note:** This content is for Paizo's Shifter, not the Shifter introduced in Spheres of Power.",
      }).category,
    ).toBe("out-of-scope");
    expect(
      classifyArchivePage({
        slug: "ether-sample",
        lexicon,
        rawText:
          'title:Ether Sample\n[[image x.jpg link="https://www.drivethrurpg.com/product/173399/The-Players-Guide-to-Skybourne"]]\nUses Ether Points.',
      }).category,
    ).toBe("out-of-scope");
    for (const [slug, rawText] of [
      ["a-brief-guide-to-ethermagic", "title:Ethermagic\nEther Points."],
      ["auttaine", "title:Auttaine\nparent:legendary-worlds"],
      ["talented-monster-creation-2", "title:TMC 2\nSpheres of Power"],
      [
        "cynosure",
        "title:Cynosure (Envoy Archetype)\nparent:arcforge\nCombat Training",
      ],
      [
        "monadic-sage",
        "title:Monadic Sage (Solarian Archetype)\nparent:arcforge",
      ],
      ["mirrorkin", "title:Mirrorkin\nSpheres of Might\n[[include coss]]"],
      ["enryolku", "title:Enryolku\nAkasha Reshaped: Huay"],
      ["gun-chemist", "title:Gun Chemist (Alchemist Archetype)\nAlchemist"],
    ]) {
      expect(classifyArchivePage({ slug, lexicon, rawText }).category).toBe(
        "out-of-scope",
      );
    }
  });

  it("keeps genuine CoSS/Arcforge Spheres pages, Skybourne races, and category guards accurate", () => {
    const trinity = classifyArchivePage({
      slug: "trinity-angel",
      lexicon,
      rawText:
        'title:Trinity Angel (Prestige Class)\n**Hit Die:** d10\n**Requirements:** BAB +5\nUses Spheres of Power.\n[[image x.jpg link="https://www.drivethrurpg.com/product/269801/The-City-of-7-Seraphs"]]\n[[include coss]]',
    });
    expect(trinity.category).toBe("prestige-class");

    const race = classifyArchivePage({
      slug: "created",
      lexicon,
      rawText:
        "title:Created\n[[tabview]][[tab Player's Guide to Skybourne]]Construct humanoids.[[/tab]][[/tabview]]",
    });
    expect(race.category).toBe("article");
    expect(race.system).toBe("power");
    expect(race.defaultBook).toBe("players-guide-to-skybourne");
    expect(race.edition).toBeNull();

    const sphereRaces = classifyArchivePage({
      slug: "sphere-races",
      lexicon,
      rawText: "title:Sphere Races\nSee Skybourne Feats.",
    });
    expect(sphereRaces.system).toBe("power");
    expect(sphereRaces.defaultBook).toBe("players-guide-to-skybourne");

    const deeds = classifyArchivePage({
      slug: "swashbuckler-deeds",
      lexicon,
      rawText:
        "title:Swashbuckler Deeds\nThis alters deeds.\n[[include som-template]]",
    });
    expect(deeds.category).toBe("article");
    expect(deeds.system).toBe("pf1e");

    expect(
      classifyArchivePage({
        slug: "dream-guide",
        lexicon,
        rawText:
          "title:Dream Guide (Familiar Archetype)\nThis replaces share spells.\n[[include sop-template]]",
      }).category,
    ).toBe("article");

    expect(
      classifyArchivePage({
        slug: "magical-beasts-and-climactic-encounters",
        lexicon,
        rawText:
          "title:Magical Beasts\n[[tab Spheres Bestiary: Magical Beasts]]\n++ Wolf CR 2\n++ Bear CR 4\n**Aura** faint; **CL** 3rd; **Slot** none; **Price** 500 gp\n[[include sop-template]]",
      }).category,
    ).toBe("article");
  });
});

describe("converter/core/pipeline — validation & write gating", () => {
  it("rejects V26 system fields and V59 hex IDs without writing", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-pipe-"));
    try {
      const badSystem = runConversionPipeline(
        [
          {
            relPath: "spheres-of-power/power/articles/test-page.md",
            frontmatter: {
              id: "test-page",
              name: "Test Page",
              system: "power",
              tags: [],
            },
            body: "Clean prose.",
          },
        ],
        { write: true, contentDir: tmpDir },
      );
      expect(badSystem.ok).toBe(false);
      expect(badSystem.errors[0]).toContain("V26 violation");
      expect(badSystem.written).toBe(0);

      const badId = runConversionPipeline(
        [
          {
            relPath: "spheres-of-power/power/articles/test-page.md",
            frontmatter: { id: "993300", name: "Bad", tags: [] },
            body: "Clean prose.",
          },
        ],
        { write: true, contentDir: tmpDir },
      );
      expect(badId.errors.some((e) => e.includes("V59 violation"))).toBe(true);

      const badEdition = runConversionPipeline(
        [
          {
            relPath: "spheres-of-power/power/articles/test-page.md",
            frontmatter: {
              id: "test-page",
              name: "Test Page",
              edition: "gleam-of-eternity",
              tags: [],
            },
            body: "Clean prose.",
          },
          {
            relPath: "spheres-of-might/might/articles/test-might.md",
            frontmatter: {
              id: "test-might",
              name: "Test Might",
              edition: "ultimate",
              tags: [],
            },
            body: "Clean prose.",
          },
        ],
        { write: true, contentDir: tmpDir },
      );
      expect(badEdition.ok).toBe(false);
      expect(
        badEdition.errors.some((e) =>
          e.includes("Invalid frontmatter.edition"),
        ),
      ).toBe(true);
      expect(
        badEdition.errors.some((e) =>
          e.includes("only valid on power entries"),
        ),
      ).toBe(true);

      expect(classifyArchivePage({ slug: "empty-safe" }).category).toBe(
        "article",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("writes valid files only after Phase 1 passes", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-pipe-ok-"));
    try {
      const good = runConversionPipeline(
        [
          {
            relPath: "spheres-of-power/power/articles/sample.md",
            frontmatter: { id: "sample", name: "Sample", tags: [] },
            body: "Clean rules prose with 10 ft. range.",
            sourceBlock: "Clean rules prose with 10 ft. range.",
          },
        ],
        { write: true, contentDir: tmpDir },
      );
      expect(good.ok).toBe(true);
      expect(good.written).toBe(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
