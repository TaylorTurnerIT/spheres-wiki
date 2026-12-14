import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "src/content");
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
