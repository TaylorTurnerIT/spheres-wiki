import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildRepoLinkResolver,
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
});
