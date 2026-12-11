import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildEntryFilePath,
  buildOutputPlan,
  hasBlockingIssues,
  parseCamField,
  parseOldSopCastingTraditions,
  renderEntryMarkdown,
  writeOutputPlan,
} from "../../scripts/parse-old-sop-traditions.mjs";

const SCRIPT_PATH = path.resolve(
  process.cwd(),
  "scripts/parse-old-sop-traditions.mjs",
);

function stubLinkResolver(target: string): string | null {
  const map: Record<string, string> = {
    "wild magic": "@power:article:wild-magic",
  };
  return map[target.trim().toLowerCase()] ?? null;
}

function writeTestFile(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function getById(
  items: Array<{ id: string; [key: string]: any }>,
  id: string,
): Record<string, any> {
  const found = items.find((item) => item.id === id);
  expect(found).toBeDefined();
  return found as Record<string, any>;
}

const CORE_FIXTURE = [
  "title:Old Casting Traditions",
  "+* Using Casting Traditions",
  "Intro prose that should be skipped cleanly.",
  "",
  "+* Sample Casting Traditions",
  "+++* ##000000|Blood Magic (arcane) [Core]##",
  "Blood mages draw power from vitality.",
  "**Drawbacks:** Draining Casting, Somatic Casting (2), Extended Casting",
  "**Boons:** Fortified Magic",
  "",
  "+++* ##000000|Chaos Tapper##",
  "Primal chaos casters.",
  "**Drawbacks:** Magical Signs, Variant Wild Magic",
  "**Boons:** Wild Surge",
  "",
  "+++* ##000000|Dragon Magic (arcane)##",
  "Draconic casters.",
  "**Drawbacks:** Focused Casting",
  "**Boons:** Bound Creature^^1^^",
  "^^1^^ A user of dragon magic must choose a dragon as their bound creature.",
  "",
  "+++* ##000000|Scion of the Crown##",
  "Royal bloodline casters.",
  "**Drawbacks:** Extended Casting, Focus Casting (a crown or coronet), Skillful Casting (Knowledge: Nobility)",
  "**Boons:** Careful Magic (Drawback), Magical Focus (Drawback)",
  "",
  "+++* ##000000|Water-Magi [Core]##",
  "Moon-blessed water casters.",
  "**Drawbacks:** Somatic Casting (2), Energy Focus (ice blast, Destruction), Focused Weather (precipitation, Weather)",
  "**Boons:** Easy Focus",
  "",
  "+* Drawbacks",
  "++* General Drawbacks",
  "+++* Balancing Drawbacks",
  "Balancing prose to skip.",
  "++* List of General Drawbacks",
  "++++* Draining Casting [Core]",
  "Using magic deals 1 nonlethal damage.",
  "++++* Extended Casting [Core]",
  "Your magic takes longer. This drawback counts as 2 drawbacks when determining the number of spell points gained.",
  "++++* Focus Casting [Core]",
  "Requires a focus.",
  "++++* Magical Signs [Core]",
  "Obvious magical signs.",
  "++++* Skilled Casting [Core]",
  "Tied to a skill.",
  "++++* Somatic Casting [Core]",
  "You must gesture. You may select this drawback twice.",
  "++++* Fey-Infused Magic [Fey HB]",
  "Aversion to cold iron.",
  "++++* Incompatible Energies [S&P]",
  "In addition, if you possess the Alien Source boon, this drawback does not apply against other casters.",
  "++++* Expensive Locus [Apoc]",
  "Requires an expensive locus.",
  "++++* Madness Mantra [Apoc]",
  "Fights for control.",
  "++++* Anemic [Apoc]",
  "Interferes with circulation.",
  "++++* Innate Curse [Apoc]",
  "Grants an oracle curse.",
  "++++* Charged Spells [Apoc]",
  "Prepare charges. This drawback counts as 2 drawbacks for the purposes of determining boons.",
  "**Incompatible:** Diagram Magic",
  "++++* Terrain Casting [Apoc]",
  "Drains terrain.",
  "++++* Diagram Magic",
  "Draw a circle. This counts as 2 drawbacks when determining the number of spell points gained.",
  "++++* Wild Magic [Core]",
  "10% rod of wonder.",
  "++++* Wild Magic, Variant",
  "You have a base [[[wild magic]]] chance of 10%. You may not possess both this drawback and the Wild Magic general drawback found in Spheres of Power.",
  "^^**Wiki Note:** Fully integrated with Wild Magic.^^",
  "++* Sphere-Specific Drawbacks",
  "+++* Alteration",
  "++++* Lycanthropic [Core]",
  "Only target yourself.",
  "++++* Rebound",
  "Backfires on save. You may not select this drawback if you possess the Lycanthropic drawback.",
  "+++* Creation",
  "++++* Down to Earth [Apoc]",
  "Rooted to surface.",
  "+++* Dark",
  "++++* Black Spot [Apoc]",
  "5-ft darkness. You cannot gain this drawback if you possess other drawbacks such as the Penumbra drawback.",
  "++++* Penumbra [Apoc]",
  "No darkness. You cannot gain this drawback if you possess other drawbacks such as the Black Spot drawback.",
  "+++* Destruction",
  "++++* Energy Focus [Core]",
  "Single energy blast.",
  "^^**Wiki Note:** Group note.^^",
  "+++* Enhancement",
  "++++* Constructor",
  "Only create creatures or minds.",
  "+++* Mind",
  "++++* Inward Focus [Apoc]",
  "Cannot use charm effects.",
  "+++* Nature",
  "++++* Limited Nature [Apoc]",
  "Single geomancing ability. You cannot take this drawback if you took the Nature Spirit drawback.",
  "++++* Nature Spirit [Core]",
  "Only (spirit) talents.",
  "+++* Protection",
  "++++* Protected Soul [Core]",
  "Aegis self only.",
  "++++* Second Skin [Abj. HB]",
  "No armor. You may not take this drawback if you have the Protected Soul drawback.",
  "+++* War",
  "++++* Inspirational Caster",
  "Speech check. You can not take this drawback if you took the Skilled Casting drawback as part of your tradition.",
  "+++* Weather",
  "++++* Focused Weather",
  "Single weather category.",
  "",
  "+* Boons",
  "++++* Alien Source [S&P]",
  "Alien power source.",
  "++++* Atmoturgy",
  "Weather caster level bonus.",
  "++++* ##000000|Bound Creature##",
  "A caster must possess the focus drawback to select this boon. You may gain a dragon companion, but this boon instead costs 4 drawbacks.",
  "++++* ##000000|Easy Focus [Core]##",
  "Move action concentration.",
  "++++* ##000000|Fortified Casting [Core]##",
  "You may use your Constitution as your casting ability modifier if it is higher than your usual casting ability modifier. You must possess the Draining Casting drawback to select this boon.",
  "++++* Sanguine Empowerment",
  "Bleed caster level bonus.",
  "++++* ##000000|Wild Surge##",
  "Gain +2 CL by increasing wild magic chance by 100%.",
  "++++* ##000000|Wild Will##",
  "Animals and vermin. This boon may be taken multiple times, each time using a different environmental setting.",
  "",
  "+* Multiple Traditions",
  "Prose-only rules section to ignore.",
].join("\n");

const TECHNOMANCY_FIXTURE = [
  "title:Old Technomancy",
  "You may create magical programs.",
  "++ Sprite",
  "++++ Drain (program)",
  "Ignored sphere talent.",
  "+ Technomancy Advanced Talents",
  "+++ AI Transformation",
  "Ignored advanced talent.",
  "+ New Casting Boons",
  "++++ Techno-Miraculous",
  "Casters fail to dispel your technological magic.",
  "+ New Casting Drawbacks",
  "++++ Exposed Matrix",
  "Visible energy matrix.",
  "++++ Incompatible Energies",
  "Cannot dispel magic. You must possess the Techno-Miraculous boon to select this drawback.",
  "+ New Martial Talents",
  "++ Equipment Sphere",
  "++++ Heavy Weapon Training (Discipline)",
  "Ignored martial talent.",
  "+ Feats",
  "++++ Harmonic Counter",
  "Ignored feat.",
  "+ Casting Traditions",
  "++++ Akashic",
  "Cybernetic armament.",
  "* **Drawbacks:** Exposed Matrix, Incompatible Energies",
  "* **Boons:** Techno-Miraculous",
  "++++ Qlippoth Psionics",
  "* **Drawbacks:** Magical Signs, Incompatible Energies",
  "* **Boons:** Techno-Miraculous",
  "++++ Sajac",
  "* **Martial Training:** Equipment: Armor Training",
  "* **Bonus Sphere:** War",
  "* **Drawbacks:** Inspirational Caster",
  "+ Archetypes Specializing In Technomancy",
  "++ -[[[Technopath]]]",
  "Ignored archetype.",
].join("\n");

function parseFixture() {
  return parseOldSopCastingTraditions(CORE_FIXTURE, TECHNOMANCY_FIXTURE, {
    linkResolver: stubLinkResolver,
  });
}

describe("parseCamField", () => {
  it("parses fixed, choose-one, and highest CAM expressions and rejects invalid text", () => {
    expect(parseCamField("Int")).toEqual({ mode: "fixed", abilities: ["int"] });
    expect(parseCamField("Choose: Int, Wis, or Cha")).toEqual({
      mode: "choose-one",
      abilities: ["int", "wis", "cha"],
    });
    expect(parseCamField("Highest: Wis/Cha")).toEqual({
      mode: "highest",
      abilities: ["wis", "cha"],
    });
    expect(parseCamField("Luck or Grit")).toBeNull();
    expect(parseCamField("")).toBeNull();
  });
});

describe("parseOldSopCastingTraditions routing and metadata", () => {
  it("routes drawbacks across Core, Handbooks, S&P, Apocrypha reuse/split/absorbed, and Wild Magic", () => {
    const parsed = parseFixture();
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.reused.map((r: any) => r.id).sort()).toEqual([
      "anemic",
      "down-to-earth",
      "expensive-locus",
      "innate-curse",
      "madness-mantra",
    ]);

    expect(getById(parsed.drawbacks, "extended-casting")).toMatchObject({
      bookSlug: "spheres-of-power",
      drawbackValue: 2,
    });
    expect(getById(parsed.drawbacks, "somatic-casting").repeat).toEqual({
      max: 2,
    });
    expect(getById(parsed.drawbacks, "fey-infused-magic").bookSlug).toBe(
      "fey-binders-handbook",
    );
    expect(getById(parsed.drawbacks, "second-skin")).toMatchObject({
      bookSlug: "abjurers-handbook",
      sphere: "protection",
      incompatible: ["protected-soul"],
    });
    expect(getById(parsed.drawbacks, "incompatible-energies").bookSlug).toBe(
      "champions-of-the-spheres-study-and-practice",
    );
    expect(getById(parsed.drawbacks, "charged-spells-sop")).toMatchObject({
      bookSlug: "spheres-apocrypha-casting-traditions",
      name: "Charged Spells",
      drawbackValue: 2,
      incompatible: ["diagram-magic"],
      split: true,
    });
    expect(getById(parsed.drawbacks, "inward-focus-sop")).toMatchObject({
      bookSlug: "spheres-apocrypha-cognition-talents",
      name: "Inward Focus",
      sphere: "mind",
      split: true,
    });
    expect(getById(parsed.drawbacks, "black-spot").bookSlug).toBe(
      "spheres-apocrypha-dark-talents",
    );
    expect(getById(parsed.drawbacks, "terrain-casting").bookSlug).toBe(
      "spheres-apocrypha-nature-talents-spirit",
    );
    expect(getById(parsed.drawbacks, "limited-nature")).toMatchObject({
      bookSlug: "spheres-apocrypha-nature-talents-metal-plant-water",
      incompatible: ["nature-spirit"],
    });
    expect(getById(parsed.drawbacks, "rebound")).toMatchObject({
      bookSlug: "shapeshifters-handbook",
      incompatible: ["lycanthropic"],
    });
    expect(getById(parsed.drawbacks, "diagram-magic")).toMatchObject({
      bookSlug: "spheres-of-power-expanded-options",
      drawbackValue: 2,
    });
    expect(getById(parsed.drawbacks, "focused-weather-sop")).toMatchObject({
      name: "Focused Weather",
      bookSlug: "tempestarians-handbook",
      sphere: "weather",
    });
    expect(getById(parsed.drawbacks, "constructor")).toMatchObject({
      name: "Constructor",
      bookSlug: "enhancers-handbook",
      sphere: "enhancement",
    });

    const wildVariant = getById(parsed.drawbacks, "wild-magic-variant");
    expect(wildVariant).toMatchObject({
      bookSlug: "wild-magic",
      incompatible: ["wild-magic"],
    });
    expect(wildVariant.body).toContain(
      "[wild magic](@power:article:wild-magic)",
    );
    expect(wildVariant.body).toContain(
      "**Wiki Note:** Fully integrated with Wild Magic.",
    );
  });

  it("routes boons and Technomancy entries with clean disambiguation and rules", () => {
    const parsed = parseFixture();
    expect(getById(parsed.drawbacks, "exposed-matrix").bookSlug).toBe(
      "arcforge-campaign-setting-spheres-of-influence",
    );
    expect(
      getById(parsed.drawbacks, "incompatible-energies-technomancy"),
    ).toMatchObject({
      name: "Incompatible Energies",
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      requires: { boon: "techno-miraculous" },
    });
    expect(getById(parsed.boons, "techno-miraculous").bookSlug).toBe(
      "arcforge-campaign-setting-spheres-of-influence",
    );
    expect(getById(parsed.boons, "alien-source").bookSlug).toBe(
      "champions-of-the-spheres-study-and-practice",
    );
    expect(getById(parsed.boons, "atmoturgy").bookSlug).toBe(
      "tempestarians-handbook",
    );
    expect(getById(parsed.boons, "sanguine-empowerment").bookSlug).toBe(
      "sanguinists-handbook",
    );
    expect(getById(parsed.boons, "wild-surge-sop")).toMatchObject({
      bookSlug: "wild-magic",
      name: "Wild Surge",
      split: true,
    });
    expect(getById(parsed.boons, "bound-creature")).toMatchObject({
      bookSlug: "spheres-of-power-expanded-options",
      boonCost: 1,
      requires: { drawback: "focus-casting" },
    });
    expect(getById(parsed.boons, "fortified-casting")).toMatchObject({
      bookSlug: "spheres-of-power",
      requires: { drawback: "draining-casting" },
      rules: [{ op: "allow-cam", ability: "con", mode: "if-higher-than-base" }],
    });
    expect(getById(parsed.boons, "wild-will").repeat).toEqual({ min: 1 });
  });

  it("resolves tradition references, sphere drawbacks, notes, and footnotes cleanly", () => {
    const parsed = parseFixture();
    expect(getById(parsed.traditions, "blood-magic")).toMatchObject({
      bookSlug: "spheres-of-power",
      magicType: "arcane",
      drawbacks: [
        { id: "draining-casting" },
        { id: "somatic-casting", count: 2 },
        { id: "extended-casting" },
      ],
      boons: [{ id: "fortified-casting" }],
    });
    expect(getById(parsed.traditions, "chaos-tapper")).toMatchObject({
      bookSlug: "spheres-of-power-expanded-options",
      drawbacks: [{ id: "magical-signs" }, { id: "wild-magic-variant" }],
      boons: [{ id: "wild-surge-sop" }],
    });
    expect(getById(parsed.traditions, "dragon-magic").notes).toEqual([
      "A user of dragon magic must choose a dragon as their bound creature.",
    ]);
    expect(getById(parsed.traditions, "scion-of-the-crown")).toMatchObject({
      boons: [],
      notes: ["Boons (Drawback Feats): Careful Magic, Magical Focus"],
    });
    expect(getById(parsed.traditions, "water-magi").sphereDrawbacks).toEqual([
      { id: "energy-focus", sphere: "destruction", option: "ice blast" },
      { id: "focused-weather-sop", sphere: "weather", option: "precipitation" },
    ]);
    expect(getById(parsed.traditions, "akashic")).toMatchObject({
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      drawbacks: [
        { id: "exposed-matrix" },
        { id: "incompatible-energies-technomancy" },
      ],
      boons: [{ id: "techno-miraculous" }],
    });
    expect(getById(parsed.traditions, "sajac").sphereDrawbacks).toEqual([
      { id: "inspirational-caster", sphere: "war" },
    ]);
  });

  it("renders explicit edition only for mixed-edition/editionless books and never emits system", () => {
    const parsed = parseFixture();
    const abjurerMd = renderEntryMarkdown(
      getById(parsed.drawbacks, "second-skin"),
    );
    expect(abjurerMd).toContain('edition: "original"');
    expect(abjurerMd).not.toContain("system:");

    const spMd = renderEntryMarkdown(
      getById(parsed.drawbacks, "incompatible-energies"),
    );
    expect(spMd).toContain('edition: "original"');
    expect(spMd).not.toContain("system:");

    const splitBoonMd = renderEntryMarkdown(
      getById(parsed.boons, "wild-surge-sop"),
    );
    expect(splitBoonMd).toContain('edition: "original"');
    expect(splitBoonMd).toContain('name: "Wild Surge"');

    const coreMd = renderEntryMarkdown(
      getById(parsed.drawbacks, "extended-casting"),
    );
    expect(coreMd).not.toContain("edition:");
    expect(coreMd).not.toContain("system:");
    expect(coreMd).toContain("drawbackValue: 2");
  });

  it("prepends *Requires reanimate.* on Death reanimate drawbacks without adding a redundant Warp line", () => {
    const reqSource = [
      "+* Drawbacks",
      "++* Sphere-Specific Drawbacks",
      "+++* Death",
      "++++* Death to the Living (requires reanimate)",
      "The only actions undead you reanimate understand are attack, fall, and rise.",
      "++++* Undead Trainer (requires reanimate)",
      "Choose a creature type.",
      "+++* Warp",
      "++++* Bender [Core]",
      "You cannot teleport.",
      "++++* Short Teleport (Requires Warp)",
      "The range of your teleport is limited. You cannot gain this drawback if you have the Bender drawback.",
    ].join("\n");

    const parsed = parseOldSopCastingTraditions(reqSource, "", {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(parsed)).toBe(false);

    const deathToLiving = getById(parsed.drawbacks, "death-to-the-living");
    expect(deathToLiving.body).toMatch(
      /^\*Requires reanimate\.\*\n\nThe only actions undead/,
    );
    expect(renderEntryMarkdown(deathToLiving)).toContain(
      "\n\n*Requires reanimate.*\n\nThe only actions undead",
    );

    const undeadTrainer = getById(parsed.drawbacks, "undead-trainer");
    expect(undeadTrainer.body).toMatch(
      /^\*Requires reanimate\.\*\n\nChoose a creature type\./,
    );

    const shortTeleport = getById(parsed.drawbacks, "short-teleport");
    expect(shortTeleport.body).toMatch(/^The range of your teleport/);
    expect(shortTeleport.body).not.toMatch(/Requires Warp/i);
  });
});

describe("parseOldSopCastingTraditions blocking validation and two-phase writes", () => {
  it("blocks on unexpected sections, unknown citations, unknown spheres, and unparseable CAM fields", () => {
    const badSource = [
      "+* Unexpected Rules Chapter",
      "Should fail.",
      "+* Sample Casting Traditions",
      "+++* Bad Tradition [Unknown Book]",
      "**Casting Ability Modifier:** Potato",
      "**Drawbacks:** Nonexistent Drawback",
      "**Boons:** Nonexistent Boon",
      "+* Drawbacks",
      "++* Sphere-Specific Drawbacks",
      "+++* Void Sphere",
      "++++* Void Drawback",
      "Unknown sphere.",
    ].join("\n");

    const parsed = parseOldSopCastingTraditions(badSource, "", {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(parsed)).toBe(true);
    expect(parsed.unexpectedSections.length).toBeGreaterThan(0);
    expect(parsed.unknownSourceKeys.length).toBeGreaterThan(0);
    expect(parsed.unknownSpheres.length).toBeGreaterThan(0);
    expect(parsed.parseErrors.length).toBeGreaterThan(0);
    expect(parsed.unresolvedRefs.length).toBeGreaterThan(0);
  });

  it("blocks on same-edition or shared disk collisions while ignoring ultimate entries", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-trad-col-"));
    try {
      writeTestFile(
        path.join(tmpDir, "ultimate-spheres-of-power", "_book.yaml"),
        'title: "Ultimate Spheres of Power"\nedition: "ultimate"\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "ultimate-spheres-of-power",
          "power/casting-traditions/drawbacks/general/draining-casting.md",
        ),
        '---\nid: draining-casting\nname: "Draining Casting"\n---\n\nUltimate.\n',
      );

      const minimal = [
        "+* Drawbacks",
        "++* List of General Drawbacks",
        "++++* Draining Casting [Core]",
        "Deals nonlethal damage.",
      ].join("\n");

      const ok = parseOldSopCastingTraditions(minimal, "", {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(hasBlockingIssues(ok)).toBe(false);

      writeTestFile(
        path.join(tmpDir, "neutral-book", "_book.yaml"),
        'title: "Neutral Book"\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "neutral-book",
          "power/casting-traditions/drawbacks/general/draining-casting.md",
        ),
        '---\nid: draining-casting\nname: "Draining Casting"\n---\n\nNeutral.\n',
      );

      const collided = parseOldSopCastingTraditions(minimal, "", {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(hasBlockingIssues(collided)).toBe(true);
      expect(collided.idCollisions).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("writes zero files on CLI failure and writes expected paths on clean input", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-trad-cli-"));
    try {
      const outDir = path.join(tmpDir, "content");
      const badTrad = path.join(tmpDir, "bad-trad.txt");
      const emptyTech = path.join(tmpDir, "empty-tech.txt");
      fs.writeFileSync(
        badTrad,
        [
          "+* Drawbacks",
          "++* List of General Drawbacks",
          "++++* Good Drawback [Core]",
          "Valid text.",
          "+* Stray Unknown Section",
          "Should abort before any writes.",
        ].join("\n"),
      );
      fs.writeFileSync(emptyTech, "");

      const failed = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--traditions",
          badTrad,
          "--technomancy",
          emptyTech,
          "--out",
          outDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(failed.status).not.toBe(0);
      expect(fs.existsSync(outDir)).toBe(false);

      const plan = buildOutputPlan(parseFixture(), outDir);
      expect(writeOutputPlan(plan, "dry-run").written).toBe(plan.length);
      expect(fs.existsSync(outDir)).toBe(false);

      expect(writeOutputPlan(plan, "write").written).toBe(plan.length);
      const splitPath = buildEntryFilePath(outDir, {
        type: "boon",
        id: "wild-surge-sop",
        bookSlug: "wild-magic",
      });
      expect(fs.existsSync(splitPath)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
