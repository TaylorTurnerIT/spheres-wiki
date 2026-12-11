import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRepoLinkResolver,
  cleanOldSopBody,
  OLD_SPHERE_CONFIGS,
  parseOldSopAdvancedTalents,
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

  it("prefers explicit citations over default handbook book and flags conflicting explicit citations when merging duplicates", () => {
    const raw = [
      "title:Old Dark",
      "Intro.",
      "",
      "+* Darkness [Core]",
      "Base darkness.",
      "",
      "+* Blot Talents",
      "++++* ##000000|Umbral Burst (blot, shadow)##",
      "Shadow burst body.",
      "",
      "++++* ##000000|Conflict Talent (blot) [Core]##",
      "Conflict body.",
      "",
      "+* Shadow Talents",
      "++++* ##000000|Umbral Burst (blot, shadow) [Apoc]##",
      "Shadow burst body.",
      "",
      "++++* ##000000|Conflict Talent (shadow) [Apoc]##",
      "Conflict body.",
    ].join("\n");

    const parsed = parseOldSopSphere(raw, OLD_SPHERE_CONFIGS.dark);
    const umbral = parsed.basicTalents.find((t) => t.id === "umbral-burst");
    expect(umbral?.bookSlug).toBe("spheres-apocrypha-dark-talents");
    expect(umbral?.tags).toEqual(["blot", "shadow"]);

    expect(
      parsed.flagged.some((msg) =>
        msg.includes(
          'Conflicting explicit citations for duplicate talent "Conflict Talent"',
        ),
      ),
    ).toBe(true);
  });

  it("allows known boilerplate skipped sections and flags unexpected unknown sections", () => {
    const raw = [
      "title:Old Blood",
      "Intro.",
      "",
      "+* Blood Control",
      "Base blood.",
      "",
      "+* Old Blood Feats",
      "Feat link.",
      "",
      "+* Archetypes Specializing in Blood",
      "Archetypes.",
      "",
      "+* Wild Magic",
      "Wild magic table.",
      "",
      "+* Surprise Rules Section",
      "Unexpected content that must not be silently dropped.",
    ].join("\n");

    const parsed = parseOldSopSphere(raw, OLD_SPHERE_CONFIGS.blood);
    expect(parsed.skippedSections).toEqual([
      "Old Blood Feats",
      "Archetypes Specializing in Blood",
      "Wild Magic",
      "Surprise Rules Section",
    ]);
    expect(parsed.unexpectedSections).toEqual(["Surprise Rules Section"]);
    expect(
      parsed.flagged.some((msg) =>
        msg.includes('Unexpected skipped section "Surprise Rules Section"'),
      ),
    ).toBe(true);
  });

  it("converts blockquoted Wikidot tables (> || ... ||) and headings (> ++++* ...) cleanly", () => {
    const raw = [
      "> +++* Expanded Options for Animated Objects",
      "> ",
      "> ++++* Objects of Exceptional Size",
      "> This variant expands animated objects:",
      "> ",
      "> ||~ Caster Level ||~ Size ||~ Hit Dice ||~ \u00a0Maximum Construction Points || ",
      "> || 30 || Colossal+ || 16d10+100 || 7 || ",
      "> || 36 || Colossal++ || 19d10+120 || 8 || ",
      "> || 42 || Colossal+++ || 22d10+150 || 9 || ",
      "> ",
      "> ++++* Other Materials",
      "> Trailing quote.",
    ].join("\n");

    const cleaned = cleanOldSopBody(raw);
    expect(cleaned).toContain("> ### Expanded Options for Animated Objects");
    expect(cleaned).toContain("> #### Objects of Exceptional Size");
    expect(cleaned).toContain(
      "| Caster Level | Size | Hit Dice | Maximum Construction Points |\n| --- | --- | --- | --- |\n| 30 | Colossal+ | 16d10+100 | 7 |\n| 36 | Colossal++ | 19d10+120 | 8 |\n| 42 | Colossal+++ | 22d10+150 | 9 |",
    );
    expect(cleaned).toContain("> #### Other Materials");
    expect(cleaned).not.toContain("> ||");
    expect(cleaned).not.toContain("> +++");
  });

  it("converts Wikidot numbered lists, underline markup, anchor lines, list-to-text breaks, and row-header-only tables", () => {
    const raw = [
      "Choose one:",
      "# blind 1 round",
      "# deaf 2d4 rounds",
      "**Harrow Deck Motifs:**",
      "* __The Chariot:__ The Cricket or the Teamster",
      "**Destruction**",
      "* Branding Taboo",
      "[[# advanced-fallen-fey-talents]]",
      "||~ Acid || Acid Blast, Adhesive Blast || ",
      "||~ Air || Air Blast, Gale Blast || ",
    ].join("\n");

    const cleaned = cleanOldSopBody(raw);
    expect(cleaned).toContain("1. blind 1 round\n2. deaf 2d4 rounds");
    expect(cleaned).toContain("- **The Chariot:** The Cricket or the Teamster");
    expect(cleaned).toContain(
      "- **The Chariot:** The Cricket or the Teamster\n\n**Destruction**",
    );
    expect(cleaned).not.toContain("__The Chariot:__");
    expect(cleaned).not.toContain("[[#");
    expect(cleaned).toContain(
      "|  |  |\n| --- | --- |\n| **Acid** | Acid Blast, Adhesive Blast |\n| **Air** | Air Blast, Gale Blast |",
    );
  });

  it("parses sensory multi-tag parens, sectionIdOverrides, baseOverviewH2Headings, and advancedTalentSections", () => {
    expect(parseOldSopHeading("Illusion (sensory: sight) [Core]")).toEqual({
      name: "Illusion",
      id: "illusion",
      sourceKey: "Core",
      tags: ["sensory", "sight"],
    });
    expect(
      parseOldSopHeading(
        "##000000|Illusionary Odor (sensory: taste & smell) [Core]##",
      ),
    ).toEqual({
      name: "Illusionary Odor",
      id: "illusionary-odor",
      sourceKey: "Core",
      tags: ["sensory", "taste-smell"],
    });

    const rawFate = [
      "title:Old Fate",
      "You command cosmic forces.",
      "",
      "+* Word [Core]",
      "Base word.",
      "",
      "+* Consecration [Core]",
      "Base consecration.",
      "----",
      "++* Motifs",
      "Motif rules.",
      "",
      "+* Consecration Talents",
      "++++* ##000000|Judgment (consecration) [Core]##",
      "Consecration judgment.",
      "",
      "+* Motif Talents",
      "++++* ##000000|Judgment (motif)##",
      "Motif judgment.",
      "",
      "+* Word Talents",
      "++++* ##000000|Curse (word, curse) [Core]##",
      "Fate curse.",
    ].join("\n");

    const fateParsed = parseOldSopSphere(rawFate, OLD_SPHERE_CONFIGS.fate);
    expect(fateParsed.citationConflicts).toEqual([]);
    expect(fateParsed.sphereEntry.body).toContain("## Motifs\n\nMotif rules.");
    expect(
      fateParsed.baseTalents.find((t) => t.id === "consecration")?.body,
    ).not.toContain("Motif rules.");
    expect(
      fateParsed.basicTalents.map((t) => [t.id, t.bookSlug, t.tags]),
    ).toEqual([
      ["judgment", "spheres-of-power", ["consecration"]],
      ["judgment-motif", "auspicians-handbook", ["motif"]],
      ["curse-fate", "spheres-of-power", ["curse", "word"]],
    ]);

    const rawFey = [
      "title:Old Fallen Fey",
      "In its original publication in Skybourne, Fallen Fey was limited to elves.",
      "",
      "+* Fey-Link",
      "Base fey-link.",
      "",
      "+* Fallen Fey Advanced Talents",
      "^^**Why aren't these with the other Advanced Talents?** Page is full.^^",
      "",
      "++++* Blinding Beauty (fey-blessing)",
      "**Prerequisites:** 10th caster or higher.",
      "",
      "Blinding beauty body.",
    ].join("\n");

    const feyParsed = parseOldSopSphere(
      rawFey,
      OLD_SPHERE_CONFIGS["fallen-fey"],
    );
    expect(feyParsed.sphereEntry.description).toBe("");
    expect(feyParsed.sphereEntry.body).toContain(
      "In its original publication in Skybourne",
    );
    expect(feyParsed.sphereEntry.body).not.toContain("Page is full");
    expect(feyParsed.advancedTalents).toHaveLength(1);
    expect(feyParsed.advancedTalents[0]).toMatchObject({
      id: "blinding-beauty",
      tier: "advanced",
      bookSlug: "fey-binders-handbook",
      tags: ["fey-blessing"],
    });
  });

  it("resolves verifiable Wikidot [[[...]]] links to spheres, classes, archetypes, and articles and reports unmapped links without dead links", () => {
    const raw = [
      "title:Old Blood",
      "Intro.",
      "",
      "+* Blood Control",
      "See the [[[Duelist]]] sphere, [[[Alchemy]]] sphere, [[[Light]]] sphere, [[[eliciter]]], [[[Anathema feats]]], [[[Champion Feats]]], [[[Spheres of Might]]], [[[Sphere Bestiary]]], and [[[Nonexistent Wiki Page]]].",
    ].join("\n");

    const resolver = buildRepoLinkResolver();
    expect(resolver("Duelist")).toBe("@might:sphere:duelist");
    expect(resolver("Alchemy")).toBe("@might:sphere:alchemy");
    expect(resolver("Light")).toBe("@power:sphere:light");
    expect(resolver("eliciter")).toBe("@power:class:eliciter");
    expect(resolver("Spellvampire")).toBe("@power:archetype:spellvampire");
    expect(resolver("Anathema feats")).toBe("/tags/anathema/");
    expect(resolver("Champion Feats")).toBe("/feats/");
    expect(resolver("Spheres of Might")).toBe("/might/");
    expect(resolver("Sphere Bestiary")).toBe("@power:article:sphere-bestiary");
    expect(resolver("Nonexistent Wiki Page")).toBeNull();

    const parsed = parseOldSopSphere(raw, OLD_SPHERE_CONFIGS.blood);
    const body = parsed.baseTalents[0].body;
    expect(body).toContain("[Duelist](@might:sphere:duelist)");
    expect(body).toContain("[Alchemy](@might:sphere:alchemy)");
    expect(body).toContain("[Light](@power:sphere:light)");
    expect(body).toContain("[eliciter](@power:class:eliciter)");
    expect(body).toContain("[Anathema feats](/tags/anathema/)");
    expect(body).toContain("[Champion Feats](/feats/)");
    expect(body).toContain("[Spheres of Might](/might/)");
    expect(body).toContain("[Sphere Bestiary](@power:article:sphere-bestiary)");
    expect(body).toContain("and Nonexistent Wiki Page.");
    expect(body).not.toContain("[Nonexistent Wiki Page](");
    expect(parsed.unmappedLinks).toEqual(["Nonexistent Wiki Page"]);
  });

  it("writes zero files under --write when any sphere has an unexpected skipped section or conflicting explicit citation", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "parse-old-sop-"));
    try {
      const archiveDir = path.join(tmpRoot, "archive");
      const outUnexpected = path.join(tmpRoot, "out-unexpected");
      const outConflict = path.join(tmpRoot, "out-conflict");
      fs.mkdirSync(archiveDir, { recursive: true });
      fs.mkdirSync(outUnexpected, { recursive: true });
      fs.mkdirSync(outConflict, { recursive: true });

      const validAlteration = [
        "title:Old Alteration",
        "Intro.",
        "",
        "+* Shapeshift [Core]",
        "Base shapeshift.",
      ].join("\n");
      const badBlood = [
        "title:Old Blood",
        "Intro.",
        "",
        "+* Blood Control",
        "Base blood.",
        "",
        "+* Unexpected Rules Heading",
        "Must fail before writing any sphere.",
      ].join("\n");
      const conflictDark = [
        "title:Old Dark",
        "Intro.",
        "",
        "+* Darkness [Core]",
        "Base darkness.",
        "",
        "+* Blot Talents",
        "++++* Conflict Talent (blot) [Core]",
        "Body.",
        "",
        "+* Shadow Talents",
        "++++* Conflict Talent (shadow) [Apoc]",
        "Body.",
      ].join("\n");

      fs.writeFileSync(
        path.join(archiveDir, "old-alteration.txt"),
        validAlteration,
      );
      fs.writeFileSync(path.join(archiveDir, "old-blood.txt"), badBlood);
      fs.writeFileSync(path.join(archiveDir, "old-dark.txt"), conflictDark);

      const scriptPath = path.resolve("scripts/parse-old-sop.mjs");

      const unexpectedRes = spawnSync(
        process.execPath,
        [
          scriptPath,
          "--write",
          "--archive",
          archiveDir,
          "--out",
          outUnexpected,
          "alteration",
          "blood",
        ],
        { encoding: "utf8" },
      );
      expect(unexpectedRes.status).not.toBe(0);
      expect(fs.readdirSync(outUnexpected)).toEqual([]);

      const conflictRes = spawnSync(
        process.execPath,
        [
          scriptPath,
          "--write",
          "--archive",
          archiveDir,
          "--out",
          outConflict,
          "alteration",
          "dark",
        ],
        { encoding: "utf8" },
      );
      expect(conflictRes.status).not.toBe(0);
      expect(fs.readdirSync(outConflict)).toEqual([]);

      const outUnknownKey = path.join(tmpRoot, "out-unknown-key");
      fs.mkdirSync(outUnknownKey, { recursive: true });
      const unknownKeyLight = [
        "title:Old Light",
        "Intro.",
        "",
        "+* Glow [Core]",
        "Base glow.",
        "",
        "+* Light Sphere Talents",
        "++++* Mystery Glow [MysteryHB]",
        "Mystery glow body.",
      ].join("\n");
      fs.writeFileSync(path.join(archiveDir, "old-light.txt"), unknownKeyLight);

      const unknownKeyRes = spawnSync(
        process.execPath,
        [
          scriptPath,
          "--write",
          "--archive",
          archiveDir,
          "--out",
          outUnknownKey,
          "alteration",
          "light",
        ],
        { encoding: "utf8" },
      );
      expect(unknownKeyRes.status).not.toBe(0);
      expect(unknownKeyRes.stderr).toContain("unmapped source key");
      expect(fs.readdirSync(outUnknownKey)).toEqual([]);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("extracts (requires ...) heading parens cleanly without corrupting titles or dropping requirement text", () => {
    expect(
      parseOldSopHeading(
        "##000000|Air Ball (air, spirit) (requires air) [Apoc]##",
      ),
    ).toEqual({
      name: "Air Ball",
      id: "air-ball",
      sourceKey: "Apoc",
      tags: ["air", "spirit"],
      headingRequires: ["requires air"],
    });

    expect(
      parseOldSopHeading(
        "##000000|Foundation (earth, spirit) (requires dirt, sand, or stone) [Apoc]##",
      ),
    ).toEqual({
      name: "Foundation",
      id: "foundation",
      sourceKey: "Apoc",
      tags: ["earth", "spirit"],
      headingRequires: ["requires dirt, sand, or stone"],
    });

    const rawNature = [
      "title:Old Nature",
      "You command the terrain.",
      "",
      "+* Geomancing [Core]",
      "Base geomancing.",
      "",
      "++* Air [Apoc]",
      "Air package text.",
      "",
      "++* Spirit [Core]",
      "Spirit talent overview.",
      "",
      "+* Air Talents",
      "++++* ##000000|Absorbing Inhalation (air, spirit)##",
      "Inhale clouds.",
      "",
      "++++* ##000000|Air Ball (air, spirit) (requires air) [Apoc]##",
      "Create a rideable sphere of air.",
      "",
      "+* Plantlife Talents",
      "++++* ##000000|Plantlord (plantlife) [Apoc]##",
      "Larger branches.",
      "",
      "+* Spirit Talents",
      "++++* ##000000|Absorbing Inhalation (air, spirit) [Apoc]##",
      "Inhale clouds.",
    ].join("\n");

    const parsed = parseOldSopSphere(rawNature, OLD_SPHERE_CONFIGS.nature);
    expect(parsed.unknownSourceKeys).toEqual([]);
    expect(parsed.flagged).toEqual([]);
    expect(parsed.baseTalents[0].body).toContain("### Air");
    expect(parsed.baseTalents[0].body).not.toContain("[Apoc]");
    expect(parsed.sphereEntry.body).toContain(
      "## Spirit\n\nSpirit talent overview.",
    );

    const airBall = parsed.basicTalents.find((t) => t.id === "air-ball");
    expect(airBall).toMatchObject({
      name: "Air Ball",
      bookSlug: "spheres-apocrypha-nature-package-air",
      tags: ["air", "spirit"],
    });
    expect(airBall?.body).toBe(
      "*Requires air.*\n\nCreate a rideable sphere of air.",
    );

    const inhaling = parsed.basicTalents.find(
      (t) => t.id === "absorbing-inhalation",
    );
    expect(inhaling?.bookSlug).toBe("spheres-apocrypha-nature-package-air");

    const plantlord = parsed.basicTalents.find((t) => t.id === "plantlord");
    expect(plantlord?.tags).toEqual(["plant"]);
    expect(plantlord?.bookSlug).toBe(
      "spheres-apocrypha-nature-talents-metal-plant-water",
    );
  });

  it("routes [Abj. HB], [3PP], and mixed-edition books cleanly and unwraps linked section headings", () => {
    const rawProtection = [
      "title:Old Protection",
      "Preserve allies.",
      "",
      "+* Ward [Core]",
      "Base ward.",
      "",
      "+* Aegis [Core]",
      "Base aegis.",
      "",
      "+* Aegis Talents",
      "++++* ##000000|Ablating (aegis)## [Abj. HB]",
      "Ablating body.",
      "",
      "++++* ##000000|Resistance (aegis) [Core]##",
      "Resistance body.",
    ].join("\n");

    const prot = parseOldSopSphere(
      rawProtection,
      OLD_SPHERE_CONFIGS.protection,
    );
    expect(prot.unknownSourceKeys).toEqual([]);
    const ablating = prot.basicTalents.find((t) => t.id === "ablating");
    expect(ablating?.bookSlug).toBe("abjurers-handbook");
    expect(renderTalentMarkdown(ablating)).toContain('edition: "original"');
    expect(prot.basicTalents.map((t) => t.id)).toContain(
      "resistance-protection",
    );

    const rawTelekinesis = [
      "title:Old Telekinesis",
      "Move objects.",
      "",
      "+* Telekinesis [Core]",
      "Base telekinesis.",
      "",
      "+* Telekinesis Talents",
      "++++* Mindtalons [3PP]",
      "^^Source: [[[City of 7 Seraphs]]]^^",
      "Generate telekinetic claws.",
      "",
      "+* [http://spheresofpower.wikidot.com/old-protokinesis-feats Old Protokinesis Feats]",
      "Link to protokinesis feats.",
    ].join("\n");

    const tk = parseOldSopSphere(
      rawTelekinesis,
      OLD_SPHERE_CONFIGS.telekinesis,
    );
    expect(tk.unknownSourceKeys).toEqual([]);
    expect(tk.unexpectedSections).toEqual([]);
    const mindtalons = tk.basicTalents.find((t) => t.id === "mindtalons");
    expect(mindtalons?.bookSlug).toBe("city-of-seven-seraphs");
    expect(mindtalons?.body).toBe("Generate telekinetic claws.");

    const rawMind = [
      "title:Old Mind",
      "Alter minds. Additional note.",
      "",
      "||~ Col A ||~ Col B ||~ Col C ||~ Col D ||~ Col E ||",
      "|| 1 || 2 || 3 || 4 || 5 ||",
      "",
      "+* Charm [Core]",
      "Base charm.",
      "",
      "+* Cognition [Apoc]",
      "Cognition overview.",
      "",
      "+* Mind Talents",
      "++++* Share Cognition [Apoc]",
      "Share cognition body.",
      "",
      "+* [*http://spheresofpower.wikidot.com/old-advanced-talents#advanced-mind-talents Old Advanced Mind Talents]",
      "Preamble skipped.",
      "",
      "++++* Epiphany (Cognition) [Apoc]",
      "Epiphany body.",
    ].join("\n");

    const mind = parseOldSopSphere(rawMind, OLD_SPHERE_CONFIGS.mind);
    expect(mind.unknownSourceKeys).toEqual([]);
    expect(mind.unexpectedSections).toEqual([]);
    expect(mind.sphereEntry.body).toContain(
      "## Cognition\n\nCognition overview.",
    );
    expect(mind.sphereEntry.body).not.toContain("[Apoc]");
    expect(mind.sphereEntry.body).toContain(
      "| Col A | Col B | Col C | Col D | Col E |\n| --- | --- | --- | --- | --- |\n| 1 | 2 | 3 | 4 | 5 |",
    );
    expect(mind.advancedTalents).toHaveLength(1);
    expect(mind.advancedTalents[0]).toMatchObject({
      id: "epiphany-sop",
      bookSlug: "spheres-apocrypha-cognition-talents",
    });
    expect(renderTalentMarkdown(mind.advancedTalents[0])).toContain(
      'edition: "original"',
    );
    expect(renderTalentMarkdown(mind.basicTalents[0])).toContain(
      'edition: "original"',
    );
  });

  it("extracts leading (requires ...) prefixes from talent bodies into *Requires ...* paragraphs", () => {
    const rawNature = [
      "title:Old Nature",
      "You command the terrain.",
      "",
      "+* Geomancing [Core]",
      "Base geomancing.",
      "",
      "+* Air Talents",
      "++++* ##000000|Wind Blades (air, geomancing) [Apoc]##",
      "(requires air) As a concentration effect, you may create harsh winds.",
    ].join("\n");

    const parsed = parseOldSopSphere(rawNature, OLD_SPHERE_CONFIGS.nature);
    const windBlades = parsed.basicTalents.find((t) => t.id === "wind-blades");
    expect(windBlades?.bookSlug).toBe("spheres-apocrypha-nature-package-air");
    expect(windBlades?.body).toBe(
      "*Requires air.*\n\nAs a concentration effect, you may create harsh winds.",
    );
  });

  it("preserves non-boilerplate Wiki Notes from configured skipped sections like Advanced Life Talents", () => {
    const rawLife = [
      "title:Old Life",
      "You wield the powers of life.",
      "",
      "+* Invigorate [Core]",
      "Base invigorate.",
      "",
      "+* Cure [Core]",
      "Base cure.",
      "",
      "+* Restore [Core]",
      "Base restore.",
      "",
      "+* [*http://spheresofpower.wikidot.com/advanced-talents#advanced-life-talents Advanced Life Talents]",
      "Click the header above to visit the Advanced Talents page.",
      "",
      "The Spheres of Power Wiki recommends allowing the Advanced Life Talents even if no other Advanced Talents are permitted.",
    ].join("\n");

    const parsed = parseOldSopSphere(rawLife, OLD_SPHERE_CONFIGS.life);
    expect(parsed.unexpectedSections).toEqual([]);
    expect(parsed.sphereEntry.body).toContain(
      "**Wiki Note:** The Spheres of Power Wiki recommends allowing the Advanced Life Talents even if no other Advanced Talents are permitted.",
    );
    expect(parsed.sphereEntry.body).not.toContain("Click the header above");
  });

  it("parses Batch 4 Time, War, and Warp tags, base/overview splits, and Player's Guide links cleanly", () => {
    const rawTime = [
      "title:Old Time",
      "You can alter the flow of time itself.",
      "",
      "+* Alter Time [Core]",
      "Base alter time.",
      "",
      "++++* Haste [Core]",
      "Haste body.",
      "",
      "++++* Slow [Core]",
      "Slow body.",
      "",
      "+* Time Talents",
      "++++* ##000000|Age (time) [Core]##",
      "Age body.",
      "",
      "**Table: Age Categories**",
      "||~ Age Category ||~ Physical Penalties ||",
      "|| Child || -2 ||",
    ].join("\n");

    const time = parseOldSopSphere(rawTime, OLD_SPHERE_CONFIGS.time);
    expect(time.unexpectedSections).toEqual([]);
    expect(time.baseTalents.map((t) => t.id)).toEqual(["alter-time"]);
    expect(time.baseTalents[0].body).toContain("### Haste");
    expect(time.baseTalents[0].body).toContain("### Slow");
    expect(time.basicTalents[0]).toMatchObject({
      id: "age",
      bookSlug: "spheres-of-power",
      tags: ["time"],
    });
    expect(time.basicTalents[0].body).toContain(
      "**Table: Age Categories**\n\n| Age Category | Physical Penalties |",
    );

    const rawWar = [
      "title:Old War",
      "You can alter a battlefield. The War sphere has four ability types.",
      "",
      "**Totems** grant bonuses.",
      "",
      "+* Totem [Core]",
      "Base totem.",
      "",
      "+* Mandate",
      "Some talents are marked (mandate).",
      "",
      "+* Momentum",
      "Some talents are marked (momentum).",
      "",
      "+* Rally [Core]",
      "Base rally.",
      "",
      "+* Mandate Talents",
      "++++* ##000000|Adroitness (mandate)##",
      "Adroitness body.",
      "",
      "+* Momentum Talents",
      "++++* ##000000|Aggressive Momentum (momentum)##",
      "Aggressive body.",
      "",
      "+* Rally Talents",
      "++++* ##000000|Absorb (rally) [Core]##",
      "Absorb body.",
      "",
      "++++* ##000000|Revitalize (rally) [Core]##",
      "Revitalize body.",
      "",
      "+* Totem Talents",
      "++++* ##000000|Blood Totem (totem) [Core]##",
      "Blood totem body.",
      "",
      "+* Player's Guide",
      "++++* The Channeler",
      "See [[[soul weaver]]], [[[feats | Channel Resolve]]], and [[[casting traditions | Strenuous drawback]]].",
    ].join("\n");

    const war = parseOldSopSphere(rawWar, OLD_SPHERE_CONFIGS.war);
    expect(war.unexpectedSections).toEqual([]);
    expect(war.unmappedLinks).toEqual([]);
    expect(war.sphereEntry.description).toBe("You can alter a battlefield.");
    expect(war.sphereEntry.body).toContain("**Totems** grant bonuses.");
    expect(war.sphereEntry.body).toContain("## Mandate");
    expect(war.sphereEntry.body).toContain("## Momentum");
    expect(war.sphereEntry.body).toContain(
      "[soul weaver](@power:class:soul-weaver)",
    );
    expect(war.sphereEntry.body).toContain("[Channel Resolve](/feats/)");
    expect(war.sphereEntry.body).toContain(
      "[Strenuous drawback](/power/casting-traditions/)",
    );
    expect(war.baseTalents.map((t) => t.id)).toEqual(["totem", "rally"]);
    expect(war.basicTalents.map((t) => [t.id, t.tags, t.bookSlug])).toEqual([
      ["adroitness", ["mandate"], "battlemages-handbook"],
      ["aggressive-momentum", ["momentum"], "battlemages-handbook"],
      ["absorb", ["rally"], "spheres-of-power"],
      ["revitalize-war", ["rally"], "spheres-of-power"],
      ["blood-totem", ["totem"], "spheres-of-power"],
    ]);

    const rawWarp = [
      "title:Old Warp",
      "You can twist space to your whim.",
      "",
      "+* Teleport [Core]",
      "Base teleport.",
      "",
      "+* Bend Space [Core]",
      "Talents marked (space) bend space.",
      "",
      "+* Space Talents",
      "++++* Blink (space)",
      "Blink body.",
      "",
      "+* [*http://spheresofpower.wikidot.com/sphere-focused-feats#warp-feats Warp Feats]",
      "Feats link.",
    ].join("\n");

    const warp = parseOldSopSphere(rawWarp, OLD_SPHERE_CONFIGS.warp);
    expect(warp.unexpectedSections).toEqual([]);
    expect(warp.baseTalents.map((t) => t.id)).toEqual(["teleport"]);
    expect(warp.sphereEntry.body).toContain("## Bend Space");
    expect(warp.basicTalents[0]).toMatchObject({
      id: "blink",
      tags: ["space"],
      bookSlug: "worldwalkers-handbook",
    });
  });

  it("handles Weather multi-tag suffixes, inline [Core] subheadings, footnotes, and H2 overview splits cleanly", () => {
    const rawWeather = [
      "title:Old Weather",
      "You can command the weather to do your bidding.",
      "",
      "**Wiki Note:** Expanded by The Tempestarian's Handbook.",
      "",
      "+* Control Weather [Core]",
      "Base weather.",
      "",
      "++* Wind [Core]",
      "**Light Wind**",
      "A gentle breeze.",
      "",
      "||~ Severity Level ||~ Wind Speed ||",
      "|| 1 || 0-10 mph ||",
      "^^1^^ Siege footnote.",
      "^^2^^ Checked footnote.",
      "",
      "**Duststorm [Core]**",
      "Duststorm text.",
      "",
      "//Mist [Core]//",
      "Mist text.",
      "",
      "++* Ash",
      "Ash rules.",
      "",
      "++* Additional Talent Types",
      "+++* Mantle",
      "Mantle rules.",
      "+++* Shroud",
      "Shroud rules.",
      "++++* Shroud Additional Effects",
      "* **Aridity:** -4 Con.",
      "",
      "+* Mantle Talents",
      "++++* Barometric Mantle (mantle, all)",
      "Barometric body.",
      "++++* Desiccant (mantle, aridity)",
      "Desiccant body.",
      "++++* Lightning Rod (mantle, storm)",
      "Lightning body.",
      "",
      "+* Shroud Talents",
      "++++* Crackling Arc (shroud, precipitation)",
      "Arc body.",
      "++++* Intensified Weather (shroud)",
      "Intensified body.",
      "",
      "+* Wild Magic",
      "Wild table.",
      "",
      "+* GM Advice",
      "Advice prose.",
    ].join("\n");

    const weather = parseOldSopSphere(rawWeather, OLD_SPHERE_CONFIGS.weather);
    expect(weather.unexpectedSections).toEqual([]);
    expect(weather.sphereEntry.description).toBe(
      "You can command the weather to do your bidding.",
    );
    expect(weather.sphereEntry.body).toContain(
      "**Wiki Note:** Expanded by The Tempestarian's Handbook.",
    );
    expect(weather.sphereEntry.body).toContain("## Ash\n\nAsh rules.");
    expect(weather.sphereEntry.body).toContain(
      "## Additional Talent Types\n\n### Mantle\n\nMantle rules.\n\n### Shroud\n\nShroud rules.\n\n#### Shroud Additional Effects",
    );
    expect(weather.sphereEntry.body).toContain("## GM Advice\n\nAdvice prose.");

    const cw = weather.baseTalents[0].body;
    expect(cw).toContain("**Light Wind**\n\nA gentle breeze.");
    expect(cw).toContain("*(1) Siege footnote.*\n\n*(2) Checked footnote.*");
    expect(cw).toContain("**Duststorm**\n\nDuststorm text.");
    expect(cw).toContain("*Mist*\n\nMist text.");
    expect(cw).not.toContain("[Core]");
    expect(cw).not.toContain("Ash rules.");

    expect(weather.basicTalents.map((t) => [t.id, t.tags])).toEqual([
      ["barometric-mantle", ["all", "mantle"]],
      ["desiccant", ["aridity", "mantle"]],
      ["lightning-rod", ["mantle", "storm"]],
      ["crackling-arc", ["precipitation", "shroud"]],
      ["intensified-weather", ["shroud"]],
    ]);
  });

  it("parses Old Technomancy leading H2 sections, prose Sprite base header, H3 advanced talent, and skips non-talent sections", () => {
    const rawTech = [
      "title:Old Technomancy",
      "**Wiki Note:** First published in Arcforge Campaign Setting: Spheres of Influence.",
      "----",
      "You may create magical programs which can alter the functions of technology.",
      "",
      "++ Sprite",
      "Generate a sprite inside a host.",
      "",
      "++++ Drain (program)",
      "Drain body.",
      "",
      "++++ Interfere (program)",
      "Interfere body.",
      "",
      "++++ Power (program)",
      "Power body.",
      "",
      "++++ Transfer (program)",
      "Transfer body.",
      "",
      "++ Technomancy Talents",
      "++++ Charge Vampirism",
      "Charge vampirism body.",
      "",
      "++ Program Talents",
      "++++ Boost (program)",
      "Boost body.",
      "",
      "++ Alternate Divination",
      "++++ Divine Techonology",
      "Detect technology.",
      "",
      "++ Incanter Sphere Specialization",
      "++++ Technomancy",
      "Incanter features.",
      "",
      "+ Technomancy Advanced Talents",
      "+++ AI Transformation",
      "**Prerequisite:** Technomancy sphere, 10th caster level or higher",
      "AI body.",
      "",
      "++++ Autopilot (program)",
      "Autopilot body.",
      "",
      "+ New Martial Talents",
      "++ Equipment Sphere",
      "++++ Heavy Weapon Training (Discipline)",
      "Heavy weapons.",
      "",
      "+ Feats",
      "++++ Artificer’s Healing (Dual Sphere)",
      "Heal objects.",
      "",
      "+ Casting Traditions",
      "++++ Akashic",
      "Akashic tradition.",
      "",
      "+ Archetypes Specializing In Technomancy",
      "++ -[[[Technopath]]]",
      "Technopath blurb.",
    ].join("\n");

    const tech = parseOldSopSphere(rawTech, OLD_SPHERE_CONFIGS.technomancy);
    expect(tech.unexpectedSections).toEqual([]);
    expect(tech.unknownSourceKeys).toEqual([]);
    expect(tech.sphereEntry.description).toBe(
      "You may create magical programs which can alter the functions of technology.",
    );
    expect(tech.sphereEntry.body).not.toContain("Wiki Note");
    expect(tech.sphereEntry.body).toContain(
      "## Sprite\n\nGenerate a sprite inside a host.\n\n[Drain]\n\n[Interfere]\n\n[Power]\n\n[Transfer]",
    );
    expect(tech.sphereEntry.body).toContain(
      "## Alternate Divination\n\n### Divine Techonology\n\nDetect technology.",
    );
    expect(tech.baseTalents.map((t) => [t.id, t.tags])).toEqual([
      ["drain", ["program"]],
      ["interfere", ["program"]],
      ["power", ["program"]],
      ["transfer", ["program"]],
    ]);
    expect(tech.basicTalents.map((t) => [t.id, t.tags])).toEqual([
      ["charge-vampirism", []],
      ["boost", ["program"]],
    ]);
    expect(tech.advancedTalents.map((t) => [t.id, t.tags])).toEqual([
      ["ai-transformation", []],
      ["autopilot", ["program"]],
    ]);
    expect(tech.skippedSections).toEqual([
      "Incanter Sphere Specialization",
      "New Martial Talents",
      "Feats",
      "Casting Traditions",
      "Archetypes Specializing In Technomancy",
    ]);
  });

  it("parses Old Advanced Talents book routing, tags, mixed-edition marking, and ID disambiguation", () => {
    const rawAdvanced = [
      "title:Old Advanced Talents",
      "Intro paragraph ignored.",
      "",
      "**Wiki Note:** GM permission note.",
      "",
      "----",
      "[[# advanced-conjuration-talents]]",
      "+ Advanced Conjuration Talents",
      "",
      "++++ ##000000|Greater Earth Creature [Companion]##",
      "Earth glide body.",
      "",
      "++++ ##000000|Greater Healing (form)##",
      "Fast healing body.",
      "----",
      "+ Advanced Creation Talents",
      "++++ ##000000|Ooze Originator (create)##",
      "Ooze body.",
      "----",
      "+ Advanced Dark Talents",
      "++++ ##000000|Eternal Darkness [Apoc]##",
      "Eternal darkness body.",
      "----",
      "+ Advanced Fallen Fey Talents",
      "[http://spheresofpower.wikidot.com/fallen-fey#advanced-fallen-fey-talents Click here]",
      "----",
      "+ Advanced Light Talents",
      "++++ ##000000|Daylight (light)## [Core]",
      "Bright light body.",
      "----",
      "+ Advanced Mind Talents",
      "++++ ##000000|Insanity (mind)## [Core]",
      "Instantaneous confusion.",
      "----",
      "+ Advanced Nature Talents",
      "++++ ##000000|Eternal Steel (metal, plantlife, geomancing)##",
      "Eternal steel body.",
      "",
      "++++ ##000000|Phoenix Resurgence (fire, spirit) [Apoc]##",
      "Phoenix body.",
      "",
      "++++ ##000000|Whispering Wind (air, geomancing) [Apoc]##",
      "**Prerequisite:** Nature sphere, CL 1st or higher. (requires air)",
      "",
      "Send a message on the wind.",
      "",
      "++++ ##000000|Wildfire (fire) [Apoc]##",
      "Wildfire body.",
      "----",
      "+ Advanced Protection Talents",
      "++++ ##000000|Subtlety (aegis)## [Abj. HB]",
      "Subtlety body.",
    ].join("\n");

    const parsed = parseOldSopAdvancedTalents(rawAdvanced);
    expect(parsed.unexpectedSections).toEqual([]);
    expect(parsed.unknownSourceKeys).toEqual([]);
    expect(parsed.unknownTags).toEqual([]);
    expect(parsed.idCollisions).toEqual([]);
    expect(parsed.citationConflicts).toEqual([]);
    expect(parsed.skippedSections).toEqual(["Advanced Fallen Fey Talents"]);
    expect(parsed.talents).toHaveLength(11);

    const byId = new Map(parsed.talents.map((t) => [t.id, t]));
    expect(byId.get("greater-earth-creature")).toMatchObject({
      name: "Greater Earth Creature",
      tier: "advanced",
      sphere: "conjuration",
      bookSlug: "conjurers-handbook",
      tags: ["companion"],
    });
    expect(byId.get("greater-healing-conjuration")).toMatchObject({
      name: "Greater Healing",
      sphere: "conjuration",
      bookSlug: "conjurers-handbook",
      tags: ["form"],
    });
    expect(byId.get("ooze-originator")).toMatchObject({
      name: "Ooze Originator",
      sphere: "creation",
      bookSlug: "creators-handbook",
      tags: ["create"],
    });
    expect(byId.get("eternal-darkness")).toMatchObject({
      sphere: "dark",
      bookSlug: "spheres-apocrypha-dark-talents",
    });
    expect(byId.get("daylight-light")).toMatchObject({
      name: "Daylight",
      sphere: "light",
      bookSlug: "spheres-of-power",
      tags: ["light"],
    });
    expect(byId.get("insanity")).toMatchObject({
      name: "Insanity",
      sphere: "mind",
      bookSlug: "spheres-of-power",
      tags: [],
    });
    expect(byId.get("eternal-steel")).toMatchObject({
      sphere: "nature",
      bookSlug: "geomancers-handbook",
      tags: ["geomancing", "metal", "plant"],
    });
    expect(byId.get("phoenix-resurgence")).toMatchObject({
      bookSlug: "spheres-apocrypha-nature-talents-fire",
    });
    expect(byId.get("wildfire")).toMatchObject({
      bookSlug: "spheres-apocrypha-nature-talents-fire",
    });
    expect(byId.get("whispering-wind")).toMatchObject({
      bookSlug: "spheres-apocrypha-nature-package-air",
      body: "**Prerequisite:** Nature sphere, CL 1st or higher. (requires air)\n\nSend a message on the wind.",
    });

    const subtlety = byId.get("subtlety-protection");
    expect(subtlety).toMatchObject({
      name: "Subtlety",
      sphere: "protection",
      bookSlug: "abjurers-handbook",
      tags: ["aegis"],
    });
    expect(renderTalentMarkdown(subtlety)).toContain('edition: "original"');
    expect(renderTalentMarkdown(byId.get("daylight-light"))).not.toContain(
      "edition:",
    );
  });

  it("preserves Old Advanced Talents mixed table headers, notes, and wiki links cleanly", () => {
    const rawAdvanced = [
      "+ Advanced Destruction Talents",
      "++++ ##000000|Calamity (blast shape)## [Core]",
      "Blast body.",
      "",
      "^^**Errata:** Anyone in the area of effect may make a Reflex save for half damage.^^",
      "",
      "++++ ##000000|Penetrating Blast##",
      "Ignores resistance.",
      "",
      "^^**Wiki Note:** Per author, immunity acts as Resistance 40.^^",
      "----",
      "+ Advanced Fate Talents",
      "++++ ##000000|Geas (curse)## [Core]",
      "Broken by the Break Enchantment [[[Life]]] talent.",
      "----",
      "+ Advanced Illusion Talents",
      "++++ Expand Illusion",
      "|| CL ||~ Illusion Maximum Size ||~ Maximum Size in cubes || ",
      "|| 1st || Medium || 5-ft. cube || ",
      "|| 3rd || Large || 10-ft. cube || ",
      "----",
      "+ Advanced Mind Talents",
      "++++ ##000000|Zeitgeist (cloud)##",
      "Affect communities.",
      "",
      "//Note:// GMs should wait until PCs arrive.",
    ].join("\n");

    const parsed = parseOldSopAdvancedTalents(rawAdvanced);
    expect(parsed.unmappedLinks).toEqual([]);
    const byId = new Map(parsed.talents.map((t) => [t.id, t]));

    expect(byId.get("calamity")).toMatchObject({
      bookSlug: "spheres-of-power",
      body: "Blast body.\n\n**Errata:** Anyone in the area of effect may make a Reflex save for half damage.",
    });
    expect(byId.get("penetrating-blast")).toMatchObject({
      bookSlug: "destroyers-handbook",
      body: "Ignores resistance.\n\n**Wiki Note:** Per author, immunity acts as Resistance 40.",
    });
    expect(byId.get("geas")).toMatchObject({
      bookSlug: "spheres-of-power",
      body: "Broken by the Break Enchantment [Life](@power:sphere:life) talent.",
    });
    expect(byId.get("expand-illusion")).toMatchObject({
      bookSlug: "tricksters-handbook",
      body: [
        "| CL | Illusion Maximum Size | Maximum Size in cubes |",
        "| --- | --- | --- |",
        "| 1st | Medium | 5-ft. cube |",
        "| 3rd | Large | 10-ft. cube |",
      ].join("\n"),
    });
    expect(byId.get("zeitgeist")).toMatchObject({
      bookSlug: "mentalists-handbook",
      body: "Affect communities.\n\n*Note:* GMs should wait until PCs arrive.",
    });
  });

  it("writes zero files under --advanced --write when validation finds unexpected sections, unknown citations/tags, or ID collisions", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "parse-old-adv-"));
    const scriptPath = path.resolve("scripts/parse-old-sop.mjs");
    try {
      const cases = [
        {
          name: "unexpected-section",
          raw: "+ Advanced Mystery Talents\n++++ Foo\nBody.\n",
          errMatch: "unexpected section",
        },
        {
          name: "unknown-citation",
          raw: "+ Advanced Dark Talents\n++++ Shadow Test [UnknownHB]\nBody.\n",
          errMatch: "unmapped source key",
        },
        {
          name: "unknown-tag",
          raw: "+ Advanced Dark Talents\n++++ Shadow Test (nonexistent)\nBody.\n",
          errMatch: "unknown tag",
        },
        {
          name: "internal-collision",
          raw: [
            "+ Advanced Dark Talents",
            "++++ Shared Talent",
            "Body one.",
            "+ Advanced Light Talents",
            "++++ Shared Talent",
            "Body two.",
          ].join("\n"),
          errMatch: "ID collision",
        },
      ];

      for (const tc of cases) {
        const archiveDir = path.join(tmpRoot, `arch-${tc.name}`);
        const outDir = path.join(tmpRoot, `out-${tc.name}`);
        fs.mkdirSync(archiveDir, { recursive: true });
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(
          path.join(archiveDir, "old-advanced-talents.txt"),
          tc.raw,
        );
        const res = spawnSync(
          process.execPath,
          [
            scriptPath,
            "--advanced",
            "--write",
            "--archive",
            archiveDir,
            "--out",
            outDir,
          ],
          { encoding: "utf8" },
        );
        expect(res.status, tc.name).not.toBe(0);
        expect(res.stderr, tc.name).toContain(tc.errMatch);
        expect(fs.readdirSync(outDir), tc.name).toEqual([]);
      }

      // Existing non-ultimate disk file collision must also block before writing.
      const archiveDisk = path.join(tmpRoot, "arch-disk");
      const outDisk = path.join(tmpRoot, "out-disk");
      const existingFile = path.join(
        outDisk,
        "gravecallers-handbook",
        "power",
        "spheres",
        "death",
        "talents",
        "corpse-forge.md",
      );
      fs.mkdirSync(archiveDisk, { recursive: true });
      fs.mkdirSync(path.dirname(existingFile), { recursive: true });
      fs.writeFileSync(
        existingFile,
        '---\nid: "corpse-forge"\nname: "Corpse Forge"\ntier: advanced\ntags: []\n---\n\nExisting.\n',
      );
      fs.writeFileSync(
        path.join(archiveDisk, "old-advanced-talents.txt"),
        "+ Advanced Death Talents\n++++ Corpse Forge\nOriginal corpse forge.\n",
      );
      const diskRes = spawnSync(
        process.execPath,
        [
          scriptPath,
          "--advanced",
          "--write",
          "--archive",
          archiveDisk,
          "--out",
          outDisk,
        ],
        { encoding: "utf8" },
      );
      expect(diskRes.status).not.toBe(0);
      expect(diskRes.stderr).toContain("ID collision");
      expect(
        fs.existsSync(
          path.join(
            outDisk,
            "necromancers-handbook",
            "power",
            "spheres",
            "death",
            "talents",
            "corpse-forge.md",
          ),
        ),
      ).toBe(false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
