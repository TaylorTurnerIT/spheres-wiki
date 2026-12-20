import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import { parseTraditionsPage } from "../../../scripts/converter/parsers/traditions.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

describe("converter/parsers/traditions", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it("extracts casting traditions, drawbacks, boons, choices, incompatible (ramp-up), and Addenda/Wiki Notes", () => {
    const raw = [
      "title:Casting Traditions",
      "[[tabview]]",
      "[[tab Ultimate]]",
      "++ Using Casting Traditions",
      "Intro rules prose.",
      "+ Drawbacks",
      "++ General Drawbacks",
      "++++ Burdened Magic [Archmagi's HB]",
      "Concentration checks are harder.",
      "",
      "//Addendum// [SM—]",
      "^^**Source:** Baron's Imposing Mausoleum^^",
      "You may select this drawback a second time.",
      "",
      "**Incompatible:** Ramp Up, Prepared Caster",
      "++ Sphere-Specific Drawbacks",
      "+++ [[[Alteration]]]",
      "++++ Shapesnatcher [SM—]",
      "^^**Source:** Expanded Spheres: Baron's Lost Apocrypha^^",
      "You gain the Steal Shape talent as your bonus talent for this drawback.",
      "^^**Wiki Note:** This requires Alteration sphere.^^",
      "+ Boons",
      "++++ Sanguine Fortitude",
      "You may use your Constitution as your casting ability modifier if it is higher than your usual casting ability modifier.",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include sop-template]]",
    ].join("\n");

    const parsed = parseTraditionsPage({
      slug: "casting-traditions",
      rawText: raw,
      classification: classifyArchivePage({
        slug: "casting-traditions",
        rawText: raw,
        lexicon,
      }),
      lexicon,
      linkResolver,
    });

    expect(parsed.quarantined).toEqual([]);
    const burdened = parsed.items.find(
      (i) => i.frontmatter.id === "burdened-magic",
    );
    expect(burdened?.relPath).toBe(
      "archmagis-handbook/power/casting-traditions/drawbacks/general/burdened-magic.md",
    );
    expect(burdened?.frontmatter.incompatible).toEqual([
      "ramp-up",
      "prepared-caster",
    ]);
    expect(burdened?.frontmatter.repeat).toEqual({ max: 2 });
    expect(burdened?.body).toContain("**Addendum**");

    const shape = parsed.items.find(
      (i) => i.frontmatter.id === "shapesnatcher",
    );
    expect(shape?.relPath).toBe(
      "expanded-spheres-barons-lost-apocrypha/power/casting-traditions/drawbacks/spheres/alteration/shapesnatcher.md",
    );
    expect(shape?.frontmatter.grants).toEqual([
      { id: "steal-shape", kind: "talent" },
    ]);
    expect(shape?.body).toContain(
      "**Wiki Note:** This requires Alteration sphere.",
    );

    const boon = parsed.items.find(
      (i) => i.frontmatter.id === "sanguine-fortitude",
    );
    expect(boon?.relPath).toBe(
      "ultimate-spheres-of-power/power/casting-traditions/boons/sanguine-fortitude.md",
    );
    expect(boon?.frontmatter.rules).toEqual([
      { op: "allow-cam", ability: "con", mode: "if-higher-than-base" },
    ]);

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
  });

  it("parses tradition CAM, drawbacks, sphereDrawbacks, choices, choiceSelections, and magicType", () => {
    const raw = [
      "title:casting-traditions-2",
      "[[include sop-template]]",
      "+ Custom Traditions",
      "++ Sample Custom Casting Traditions",
      "++++ Spellscourged [EO3]",
      "Carry a strange mutation.",
      "**Magic Type:** Custom",
      "**Casting Ability Modifier:** Charisma (or Constitution, see below).",
      "**Drawbacks:** Center Of Power, Shape Focus (Energy Bomb) (Destruction), Card Casting (Cooldown, Deckout).",
      "**Boons:** Empowered Abilities or Fortified Casting, +1 spell point, +1 per 1.5 levels in a casting class.",
    ].join("\n");

    const parsed = parseTraditionsPage({
      slug: "casting-traditions-2",
      rawText: raw,
      classification: classifyArchivePage({
        slug: "casting-traditions-2",
        rawText: raw,
        lexicon,
      }),
      lexicon,
      linkResolver,
    });

    expect(parsed.items).toHaveLength(1);
    const trad = parsed.items[0];
    expect(trad.relPath).toBe(
      "expanded-options-3/power/casting-traditions/traditions/custom/spellscourged.md",
    );
    expect(trad.frontmatter).toMatchObject({
      id: "spellscourged",
      magicType: "custom",
      cam: { mode: "choose-one", abilities: ["cha", "con"] },
      drawbacks: [{ id: "center-of-power" }, { id: "card-casting" }],
      sphereDrawbacks: [
        { id: "shape-focus", sphere: "destruction", option: "Energy Bomb" },
      ],
      boons: [],
      choiceSelections: {
        "card-casting-core": ["cooldown"],
        "card-casting-secondary": ["deckout"],
      },
      notes: ["+1 spell point", "+1 per 1.5 levels in a casting class"],
    });
    expect(trad.frontmatter.choices).toHaveLength(1);
    expect(
      runConversionPipeline(parsed.items, { write: false }).errors,
    ).toEqual([]);
  });

  it.skipIf(!hasArchive)(
    "converts golden archive tradition pages (casting-traditions, martial-traditions, trade-traditions) cleanly",
    () => {
      const items = [
        "casting-traditions",
        "martial-traditions",
        "trade-traditions",
      ].flatMap((slug) => {
        const rawText = fs.readFileSync(
          path.join(ARCHIVE_DIR, `${slug}.txt`),
          "utf8",
        );
        const cls = classifyArchivePage({ slug, rawText, lexicon });
        return parseTraditionsPage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          linkResolver,
        }).items;
      });

      const pipe = runConversionPipeline(items, { write: false });
      expect(pipe.errors).toEqual([]);
      const martial = pipe.planned.find(
        (p) =>
          p.relPath === "spheres-of-might/might/articles/martial-traditions.md",
      );
      const trade = pipe.planned.find(
        (p) =>
          p.relPath === "spheres-of-guile/guile/articles/trade-traditions.md",
      );
      expect(martial).toBeDefined();
      expect(trade).toBeDefined();
      for (const p of pipe.planned) {
        expect(p.artifacts).toEqual([]);
        expect(p.diff?.recall).toBeGreaterThanOrEqual(0.99);
      }
    },
  );
});
