import { describe, expect, it } from "vitest";
import {
  cleanOldSopBody,
  OLD_SPHERE_CONFIGS,
  parseOldSopHeading,
  parseOldSopSphere,
  preprocessOldSopSource,
  renderSphereMarkdown,
  renderTalentMarkdown,
} from "../../scripts/parse-old-sop.mjs";

describe("parse-old-sop converter", () => {
  it("strips CSS modules, HTML blocks, and mid-sentence or glued float boxes cleanly", () => {
    const raw = [
      "title:Old Dark",
      "[[module CSS]]",
      ".noselect { user-select: none; }",
      "[[/module]]",
      "",
      '[[div class="noselect" style="float:right; width: 20%; padding: 0 2%"]]',
      "[[=]]",
      "[[image http://spheresofpower.wikidot.com/local--files/test-page/Spheres_of_Power.jpg]]",
      "**Spheres of Power**",
      "$19.99",
      "----",
      "[[/=]]",
      "[[/div]]You may create and manipulate darkness.",
      "",
      'You may [[div class="noselect" style="float:right"]]',
      "**The Nyctomancer's Handbook**",
      "[[/div]]always dismiss one of your darkness effects.",
    ].join("\n");

    const out = preprocessOldSopSource(raw);
    expect(out).not.toContain("[[module");
    expect(out).not.toContain("[[div");
    expect(out).not.toContain("Spheres of Power");
    expect(out).toContain("You may create and manipulate darkness.");
    expect(out).toContain(
      "You may always dismiss one of your darkness effects.",
    );
  });

  it("parses color wrappers, citation keys, ability bracket tags, and slash/comma paren tags", () => {
    expect(parseOldSopHeading("##000000|Additional Limbs [Core]##")).toEqual({
      name: "Additional Limbs",
      id: "additional-limbs",
      sourceKey: "Core",
      tags: [],
    });

    expect(parseOldSopHeading("Control Oxygenation (quicken/still)")).toEqual({
      name: "Control Oxygenation",
      id: "control-oxygenation",
      sourceKey: null,
      tags: ["quicken", "still"],
    });

    expect(
      parseOldSopHeading("Cannibalistic Urge (ghost strike) [curse]"),
    ).toEqual({
      name: "Cannibalistic Urge",
      id: "cannibalistic-urge",
      sourceKey: null,
      tags: ["curse", "ghost-strike"],
    });

    expect(
      parseOldSopHeading(
        "Elemental Transformation, Dedicated (transformation) [Apoc]",
      ),
    ).toEqual({
      name: "Elemental Transformation, Dedicated",
      id: "elemental-transformation-dedicated",
      sourceKey: "Apoc",
      tags: ["transformation"],
    });
  });

  it("converts italics, wikilinks, superscripts, tables, lists, and headings without raw HTML or audit defects", () => {
    const raw = [
      "You gain the //Realistic Likeness//^^ARG^^ feat and [[[Light]]] sphere.",
      "See [http://spheresofpower.wikidot.com/armor wild property] for details.",
      "**Table: Size**",
      "||~ Size ||~ Bonus || ",
      "|| Small || +1 || ",
      "You may add the following:",
      "* **One:**First option.",
      "* ",
      "+++++* Subheading",
      "^^**Wiki Note:** Kept cleanly.^^",
      "^^1: Footnote text.^^",
      "^^**Source:** Some Book^^",
      "*Source: Some Book*",
      "----",
      "~~~~~",
      "A <sup>raw</sup><br>tag test.",
    ].join("\n");

    const cleaned = cleanOldSopBody(raw);
    expect(cleaned).toContain(
      "the *Realistic Likeness* (ARG) feat and Light sphere.",
    );
    expect(cleaned).toContain("See wild property for details.");
    expect(cleaned).toContain(
      "**Table: Size**\n\n| Size | Bonus |\n| --- | --- |\n| Small | +1 |",
    );
    expect(cleaned).toContain(
      "You may add the following:\n\n- **One:** First option.",
    );
    expect(cleaned).not.toMatch(/^\*\s*$/m);
    expect(cleaned).toContain("\n\n#### Subheading\n\n");
    expect(cleaned).toContain("**Wiki Note:** Kept cleanly.");
    expect(cleaned).toContain("*(1) Footnote text.*");
    expect(cleaned).not.toContain("Source:");
    expect(cleaned).not.toContain("----");
    expect(cleaned).not.toContain("~~~~~");
    expect(cleaned).not.toContain("<sup>");
    expect(cleaned).not.toContain("<br>");
  });

  it("extracts base abilities, deduplicates multi-tag talents, keeps non-talent prose in overview, and marks mixed-edition entries", () => {
    const raw = [
      "title:Old Alteration",
      "You change forms.",
      "",
      "+* Shapeshift [Core]",
      "Base shapeshift text.",
      "",
      "++++* Blank Form [Core]",
      "Blank form details.",
      "",
      "+* Alteration Talents",
      "++++* ##000000|Size Change [Core]##",
      "Size change body.",
      "",
      "++++* ##000000|Bully##",
      "Bully body.",
      "",
      "+* Transformations",
      "++++* Elemental Transformation, Dedicated (transformation) [Apoc]",
      "Dedicated elemental body.",
      "",
      "+* Archetypes Specializing in Alteration",
      "++* -[[[Old Apex Shifter]]]",
      "Archetype blurb.",
      "",
      "+* Wild Magic",
      "++++* Wild Magic Table",
      "||~ d100 ||~ Effect ||",
      "|| 1 || Wild! ||",
      "",
      "+* Gamemastering",
      "++++* What is harmless?",
      "Harmless rules text.",
    ].join("\n");

    const parsed = parseOldSopSphere(raw, OLD_SPHERE_CONFIGS.alteration);
    expect(parsed.baseTalents.map((t) => t.id)).toEqual(["shapeshift"]);
    expect(parsed.baseTalents[0].bookSlug).toBe("spheres-of-power");
    expect(parsed.baseTalents[0].body).toContain("### Blank Form");

    expect(parsed.basicTalents.map((t) => [t.id, t.bookSlug, t.tags])).toEqual([
      ["size-change", "spheres-of-power", []],
      ["bully", "shapeshifters-handbook", []],
      [
        "elemental-transformation-dedicated",
        "spheres-apocrypha-apex-shifter",
        ["transformation"],
      ],
    ]);

    const sphereMd = renderSphereMarkdown(parsed.sphereEntry);
    expect(sphereMd).toContain("[Shapeshift]");
    expect(sphereMd).toContain("## Gamemastering");
    expect(sphereMd).toContain("### What is harmless?");
    expect(sphereMd).not.toContain("Wild Magic");
    expect(sphereMd).not.toContain("Old Apex Shifter");
    expect(sphereMd).not.toContain("system:");

    const apocMd = renderTalentMarkdown(parsed.basicTalents[2]);
    expect(apocMd).toContain('edition: "original"');
    expect(apocMd).not.toContain("system:");

    const coreMd = renderTalentMarkdown(parsed.basicTalents[0]);
    expect(coreMd).not.toContain("edition:");
    expect(coreMd).not.toContain("system:");
  });
});
