import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildClassFilePath,
  buildFeatureFilePath,
  buildOutputPlan,
  buildTraitFilePath,
  convertWikidotBlockTables,
  findBodyArtifacts,
  OLD_CLASS_CONFIGS,
  parseClassSkillsLine,
  parseOldSopClass,
  parseOldTechnomancyIncanterOption,
  parseProgressionTable,
  parseTraitHeading,
  REUSED_EXISTING_CLASSES,
  renderClassFeatureMarkdown,
  renderClassMarkdown,
  renderClassTraitMarkdown,
  scanExistingOriginalClassIds,
  writeOutputPlan,
} from "../../scripts/parse-old-sop-classes.mjs";

const SCRIPT_PATH = path.resolve(
  process.cwd(),
  "scripts/parse-old-sop-classes.mjs",
);

function stubLinkResolver(target: string): string | null {
  const map: Record<string, string> = {
    armor: "@power:article:armor",
    weapons: "@power:article:weapons",
    dark: "@power:sphere:dark",
    destruction: "@power:sphere:destruction",
    creation: "@power:sphere:creation",
    technician: "@might:class:technician",
    "sphere-bestiary": "@power:article:sphere-bestiary",
    "sphere bestiary": "@power:article:sphere-bestiary",
    feats: "/feats/",
  };
  return map[target.trim().toLowerCase()] ?? null;
}

const BAB_MULTIPLIER: Record<"full" | "3/4" | "half", number> = {
  full: 1,
  "3/4": 0.75,
  half: 0.5,
};

function formatLevelOrdinal(lvl: number): string {
  const special: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd" };
  return special[lvl] ?? `${lvl}th`;
}

function computeSaveVal(lvl: number, mode: "good" | "poor"): number {
  return mode === "good" ? 2 + Math.floor(lvl / 2) : Math.floor(lvl / 3);
}

const DEFAULT_SPECIALS: Record<number, string> = {
  1: "Casting, spell pool, summon equipment",
  2: "Arsenal trick",
  3: "Armor training",
};

function buildTwentyLevelTable({
  bab = "full",
  fort = "good",
  ref = "poor",
  will = "poor",
  extraHeader = "",
  casterHeader = "Caster Level",
  talentsHeader = "Magic Talents",
  specials = DEFAULT_SPECIALS,
}: {
  bab?: "full" | "3/4" | "half";
  fort?: "good" | "poor";
  ref?: "good" | "poor";
  will?: "good" | "poor";
  extraHeader?: string;
  casterHeader?: string;
  talentsHeader?: string;
  specials?: Record<number, string>;
} = {}): string {
  const babMult = BAB_MULTIPLIER[bab];
  const extraCol = extraHeader ? ` ||~ ${extraHeader}` : "";
  const header = `||~ Level ||~ Base Attack Bonus ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special${extraCol} ||~ ${casterHeader} ||~ ${talentsHeader} ||`;

  const rows = [header];
  for (let lvl = 1; lvl <= 20; lvl += 1) {
    const extraVal = extraHeader ? ` || +${Math.ceil(lvl / 4)}` : "";
    const spec = specials[lvl] ?? "";
    rows.push(
      `|| ${formatLevelOrdinal(lvl)} || +${Math.floor(lvl * babMult)} || +${computeSaveVal(lvl, fort)} || +${computeSaveVal(lvl, ref)} || +${computeSaveVal(lvl, will)} || ${spec} ${extraVal} || +${Math.floor(lvl / 2)} || ${Math.floor(lvl / 2)} ||`,
    );
  }
  return rows.join("\n");
}

function writeTestFile(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

describe("parse-old-sop-classes helpers", () => {
  it("parses class skill lines and strips ability scores cleanly", () => {
    const skills = parseClassSkillsLine(
      "The armorist’s class skills are Climb (Str), Knowledge (Arcana; Int), Knowledge (Nobility; Int), Ride (Dex), and Use Magic Device (Cha).",
    );
    expect(skills).toEqual([
      "Climb",
      "Knowledge (arcana)",
      "Knowledge (nobility)",
      "Ride",
      "Use Magic Device",
    ]);
  });

  it("converts Wikidot [[table]]/[[row]]/[[hcell]]/[[cell]] blocks into pipe tables", () => {
    const raw = [
      "[[table]]",
      "[[row]][[hcell]]Level[[/hcell]][[hcell]]Bonus[[/hcell]][[/row]]",
      "[[row]][[cell]]1st[[/cell]][[cell]]+1[[/cell]][[/row]]",
      "[[/table]]",
    ].join("\n");
    expect(convertWikidotBlockTables(raw)).toBe(
      "|| ~ Level || ~ Bonus ||\n|| 1st || +1 ||",
    );
  });

  it("parses trait headings with color tags, ability types, requires, and citations", () => {
    const parsed = parseTraitHeading(
      "##000000|Ethereal Equipment (Su) (Requires Armorist 8) [Core]##",
    );
    expect(parsed).toEqual({
      name: "Ethereal Equipment",
      slug: "ethereal-equipment",
      sourceKey: "Core",
      unknownBrackets: [],
      requires: "Armorist 8",
      tags: ["supernatural"],
    });
  });

  it("detects malformed progression tables", () => {
    const errors: string[] = [];
    const tableLines = [
      "||~ Level ||~ Base Attack Bonus ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||",
      "|| 1st || +1 || +2 || +0 || +0 || Casting ||",
    ];
    parseProgressionTable(tableLines, errors);
    expect(errors.some((e) => e.includes("missing level 2 row"))).toBe(true);
  });

  it("flags leaked artifacts while allowing valid game descriptor brackets", () => {
    expect(
      findBodyArtifacts(
        "Immune to enchantment [charm] and enchantment [compulsion] effects.",
      ),
    ).toEqual([]);
    expect(findBodyArtifacts("See [[[Dark]]] and [Core]")).toEqual([
      "raw Wikidot link [[[...]]]",
      "leaked citation bracket",
    ]);
    expect(
      findBodyArtifacts("See http://spheresofpower.wikidot.com/armor"),
    ).toContain("wikidot.com link");
  });
});

function assertArmoristMarkdownAndPaths(
  tmpDir: string,
  parsed: ReturnType<typeof parseOldSopClass>,
  trickFeat: Record<string, any>,
  abjurist: Record<string, any>,
) {
  const abjuristMd = renderClassTraitMarkdown(abjurist);
  expect(abjuristMd).toContain('edition: "original"');
  expect(abjuristMd).not.toContain("system:");

  const classMd = renderClassMarkdown(parsed.classEntry);
  expect(classMd).not.toContain("system:");
  expect(classMd).toContain('babProgression: "full"');

  const featMd = renderClassFeatureMarkdown(trickFeat);
  expect(featMd).toContain("isTraitContainer: true");
  expect(featMd).not.toContain("system:");

  expect(buildClassFilePath(tmpDir, parsed.classEntry)).toContain(
    path.join("spheres-of-power", "power", "classes", "armorist.md"),
  );
  expect(buildFeatureFilePath(tmpDir, trickFeat)).toContain(
    path.join(
      "spheres-of-power",
      "power",
      "class-features",
      "armorist",
      "armorist-arsenal-trick.md",
    ),
  );
  expect(buildTraitFilePath(tmpDir, abjurist)).toContain(
    path.join(
      "abjurers-handbook",
      "power",
      "class-traits",
      "armorist",
      "armorist-abjurist.md",
    ),
  );
}

function requireById(
  items: Array<Record<string, any>>,
  id: string,
): Record<string, any> {
  const found = items.find((item) => item.id === id);
  expect(found, `missing item ${id}`).toBeDefined();
  return found as Record<string, any>;
}

function assertArmoristFeaturesAndTraits(
  tmpDir: string,
  parsed: ReturnType<typeof parseOldSopClass>,
) {
  const features = parsed.features as Array<Record<string, any>>;
  const summonFeat = requireById(features, "armorist-summon-equipment-su");
  expect(summonFeat.level).toBe(1);
  const trickFeat = requireById(features, "armorist-arsenal-trick");
  expect(trickFeat.level).toBe(2);
  expect(trickFeat.isTraitContainer).toBe(true);

  expect(parsed.reusedCsTraits).toEqual(["armorist-champion"]);
  expect(parsed.traits.map((t) => t.id)).toEqual([
    "armorist-abjurist",
    "armorist-wild",
  ]);

  const abjurist = requireById(parsed.traits, "armorist-abjurist");
  expect(abjurist.bookSlug).toBe("abjurers-handbook");
  expect(abjurist.edition).toBe("original");
  expect(abjurist.body).toBe("Add abjuring properties.");

  const wild = requireById(parsed.traits, "armorist-wild");
  expect(wild.bookSlug).toBe("spheres-of-power");
  expect(wild.edition).toBeUndefined();
  expect(wild.body).toBe(
    "Add [wild](@power:article:armor) and enchantment [charm] effects.",
  );

  assertArmoristMarkdownAndPaths(tmpDir, parsed, trickFeat, abjurist);
}

describe("parseOldSopClass", () => {
  it("parses starred and standard headings, extra table columns, book routing, [CS] reuse, and omits appendix sections", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-cls-"));
    try {
      writeTestFile(
        path.join(
          tmpDir,
          "champions-of-the-spheres/power/class-traits/armorist/armorist-champion.md",
        ),
        '---\nid: "armorist-champion"\nname: "Champion"\ntags: []\nfeatureId: "armorist-arsenal-trick"\n---\n\nExisting.\n',
      );

      const raw = [
        "title:Old Armorist",
        '[[div class="noselect" style="float:right"]]**Spheres of Power**[[/div]]Armorists conjure magical arms.',
        "",
        "**Alignment:** Any",
        "**Hit Die:** d10",
        "**Starting Wealth:** 5d6 x 10 gp (average 175 gp).",
        "**Class Skills:** The armorist’s class skills are Climb (Str), Knowledge (Arcana; Int), and Swim (Str).",
        "**Skill Ranks Per Level:** 2 + Int modifier.",
        "",
        "+ Class Features",
        buildTwentyLevelTable({
          bab: "full",
          fort: "good",
          ref: "poor",
          will: "poor",
          extraHeader: "Max Bonus",
        }),
        "",
        "++ Weapon and Armor Proficiency",
        "Proficient with simple weapons.",
        "",
        "++* Summon Equipment (Su)",
        "Conjure a weapon as a move action.",
        "",
        "At 5th level, conjure armor too.",
        "",
        "++* Arsenal Trick",
        "At second level, gain an arsenal trick.",
        "",
        "++++ Abjurist",
        "Add abjuring properties. ^^Source: The Abjurer's Handbook^^",
        "",
        "++++* ##000000|Wild [Core]##",
        "Add [http://spheresofpower.wikidot.com/armor wild] and enchantment [charm] effects.",
        "",
        "++++* ##00c000|Champion## [CS]",
        "Gain a Champion feat.",
        "",
        "++ Armor Training (Ex)",
        "Starting at 3rd level, reduce armor check penalty.",
        "",
        "----",
        "+* Feats",
        "++++* Scathing Shadow Mark (Surreal)",
        "**Benefit:** Ignored feat section.",
        "",
        "+* Favored Class Bonuses",
        "++++* Aasimar",
        "Ignored FCB section.",
        "",
        "+* Archetypes",
        "++* -[[[Old Blaster]]]",
        "Ignored archetype section.",
      ].join("\n");

      const parsed = parseOldSopClass(raw, OLD_CLASS_CONFIGS.armorist, {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });

      expect(parsed.errors).toEqual([]);
      expect(parsed.classEntry.babProgression).toBe("full");
      expect(parsed.classEntry.fortSaveProgression).toBe("good");
      expect(parsed.classEntry.refSaveProgression).toBe("poor");
      expect(parsed.classEntry.willSaveProgression).toBe("poor");
      const classTable = parsed.classEntry.classTable as unknown as {
        extraHeaders: string[];
        extraRowData: Record<number, string[]>;
      };
      expect(classTable.extraHeaders).toEqual(["Max Bonus"]);
      expect(classTable.extraRowData[1]).toEqual(["+1"]);
      expect(parsed.skippedSections).toEqual([
        "Feats",
        "Favored Class Bonuses",
        "Archetypes",
      ]);

      assertArmoristFeaturesAndTraits(tmpDir, parsed);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("routes Bear, Blood, Wild Magic, Worldwalker, EO2/Gen. HB reuse, and [CS] Tinker traits accurately", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-attr-"));
    try {
      writeTestFile(
        path.join(
          tmpDir,
          "expanded-options-2/power/class-traits/armorist/armorist-customized-bond.md",
        ),
        '---\nid: "armorist-customized-bond"\nname: "Customized Bond"\ntags: []\nfeatureId: "armorist-arsenal-trick"\n---\n\nExisting.\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "generals-handbook/power/class-traits/armorist/armorist-share-armory.md",
        ),
        '---\nid: "armorist-share-armory"\nname: "Share Armory"\ntags: []\nfeatureId: "armorist-arsenal-trick"\n---\n\nExisting.\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "champions-of-the-spheres/power/class-traits/hedgewitch/hedgewitch-champion.md",
        ),
        '---\nid: "hedgewitch-champion"\nname: "Champion"\ntags: []\nfeatureId: "hedgewitch-secret"\n---\n\nExisting.\n',
      );

      const armoristRaw = [
        "title:Old Armorist",
        "Intro.",
        "**Alignment:** Any",
        "**Hit Die:** d10",
        "**Starting Wealth:** 5d6 x 10 gp.",
        "**Class Skills:** The armorist’s class skills are Climb (Str).",
        "**Skill Ranks Per Level:** 2 + Int modifier.",
        "",
        "+* Class Features",
        buildTwentyLevelTable({}),
        "++* Arsenal Trick",
        "At 2nd level, gain an arsenal trick.",
        "++++* ##000000|Chaotic Armament##",
        "Add [[[armor | chaos buffer]]] to armor.",
        "++++* Customized Bond",
        "Gain Customized Bond.",
        "++++* Share Armory",
        "Share equipment with cohort.",
      ].join("\n");

      const armoristParsed = parseOldSopClass(
        armoristRaw,
        OLD_CLASS_CONFIGS.armorist,
        { contentDir: tmpDir, linkResolver: stubLinkResolver },
      );
      expect(armoristParsed.errors).toEqual([]);
      expect(armoristParsed.reusedTraits).toEqual([
        { id: "armorist-customized-bond", bookSlug: "expanded-options-2" },
        { id: "armorist-share-armory", bookSlug: "generals-handbook" },
      ]);
      const chaotic = requireById(
        armoristParsed.traits,
        "armorist-chaotic-armament",
      );
      expect(chaotic.bookSlug).toBe("wild-magic");
      expect(chaotic.edition).toBe("original");
      expect(renderClassTraitMarkdown(chaotic)).toContain(
        'edition: "original"',
      );

      const hedgewitchRaw = [
        "title:Old Hedgewitch",
        "Intro.",
        "**Alignment:** Any",
        "**Hit Die:** d8",
        "**Starting Wealth:** 3d6 x 10 gp.",
        "**Class Skills:** The hedgewitch’s class skills are Craft (Int).",
        "**Skill Ranks Per Level:** 6 + Int modifier.",
        "",
        "+* Class Features",
        buildTwentyLevelTable({
          bab: "3/4",
          fort: "poor",
          ref: "poor",
          will: "good",
          specials: { 1: "Casting, traditions", 2: "Secret" },
        }),
        "++* Traditions",
        "Choose two traditions.",
        "++++* ##00c000|Tinker [CS]##",
        "Gain gadgets as the ##993300|[[[technician]]]##.",
        "++* Secret",
        "At 2nd level, gain a secret.",
        "++++* Amateur Dreamwalker",
        "Gain dreamwalker benefit.",
        "++++* ##00c000|Amateur Tinker [CS]##",
        "Gain tinker benefit.",
        "++++* ##00c000|Champion [CS]##",
        "Gain Champion feat.",
      ].join("\n");

      const hwParsed = parseOldSopClass(
        hedgewitchRaw,
        OLD_CLASS_CONFIGS.hedgewitch,
        { contentDir: tmpDir, linkResolver: stubLinkResolver },
      );
      expect(hwParsed.errors).toEqual([]);
      expect(hwParsed.reusedCsTraits).toEqual(["hedgewitch-champion"]);

      const tinker = requireById(hwParsed.traits, "hedgewitch-tinker");
      expect(tinker.bookSlug).toBe("champions-of-the-spheres");
      expect(tinker.edition).toBe("original");
      expect(tinker.body).toBe(
        "Gain gadgets as the [technician](@might:class:technician).",
      );
      expect(renderClassTraitMarkdown(tinker)).toContain('edition: "original"');

      const amateurTinker = requireById(
        hwParsed.traits,
        "hedgewitch-amateur-tinker",
      );
      expect(amateurTinker.bookSlug).toBe("champions-of-the-spheres");
      expect(amateurTinker.edition).toBe("original");

      const amateurDreamwalker = requireById(
        hwParsed.traits,
        "hedgewitch-amateur-dreamwalker",
      );
      expect(amateurDreamwalker.bookSlug).toBe("worldwalkers-handbook");
      expect(amateurDreamwalker.edition).toBeUndefined();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("routes Worldwalker, Fey Binder, Abjurer, Sanguinist, and Bear Sphere sources on Incanter", () => {
    const incanterRaw = [
      "title:Old Incanter",
      "The Incanter is a pure caster.",
      "**Alignment:** Any",
      "**Hit Die:** d6",
      "**Starting Wealth:** 3d6 x 10 gp.",
      "**Class Skills:** The incanter’s class skills are Craft (Int), Knowledge (all; Int), and Spellcraft (Int).",
      "**Skill Ranks Per Level:** 2 + Int modifier.",
      "",
      "+* Class Features",
      buildTwentyLevelTable({
        bab: "half",
        fort: "poor",
        ref: "poor",
        will: "good",
        casterHeader: "Base Caster Level",
        specials: { 1: "Casting, specializations, spell pool" },
      }),
      "",
      "++* Incanter Specializations",
      "At 1st level, choose specializations.",
      "",
      "**Fey Servant (2 Specialization Points) [Fey HB]**",
      "Gain a fey familiar.",
      "",
      "**Master of Mysteries (2 Specialization Points)**",
      "^^Source: The Abjurer's Handbook^^",
      "Tune to the environment.",
      "",
      "++++* [[[Bear]]]",
      "**Bear Companion (Su):** Gain a bear companion.",
      "",
      "++++* [[[Blood]]]",
      "**Hemorrhagic Magic (Su):** Add bleed damage.",
      "",
      "++++* [[[Fallen Fey]]] [Fey HB]",
      "**Fey Skin (Ex):** Gain DR/cold iron.",
      "",
      "++++* [[[Protection]]] [Core]",
      "**Resistance (Ex):** Gain resistance 5.",
      "",
      "+++++* Protection Sub-Specialization: Lattice Weaver",
      "^^Source: The Abjurer's Handbook^^",
      "Form a force crystal lattice.",
    ].join("\n");

    const parsed = parseOldSopClass(incanterRaw, OLD_CLASS_CONFIGS.incanter, {
      linkResolver: stubLinkResolver,
    });

    expect(parsed.errors).toEqual([]);
    const feyServant = requireById(
      parsed.traits,
      "incanter-fey-servant-2-specialization-points",
    );
    expect(feyServant.bookSlug).toBe("fey-binders-handbook");
    expect(feyServant.edition).toBeUndefined();

    const masterMyst = requireById(
      parsed.traits,
      "incanter-master-of-mysteries-2-specialization-points",
    );
    expect(masterMyst.bookSlug).toBe("abjurers-handbook");
    expect(masterMyst.edition).toBe("original");

    const bearSpec = requireById(
      parsed.traits,
      "incanter-sphere-specialization-bear",
    );
    expect(bearSpec.bookSlug).toBe("the-bear-sphere");
    expect(bearSpec.edition).toBe("original");

    const bloodSpec = requireById(
      parsed.traits,
      "incanter-sphere-specialization-blood",
    );
    expect(bloodSpec.bookSlug).toBe("sanguinists-handbook");
    expect(bloodSpec.edition).toBeUndefined();

    const fallenFey = requireById(
      parsed.traits,
      "incanter-sphere-specialization-fallen-fey",
    );
    expect(fallenFey.bookSlug).toBe("fey-binders-handbook");

    const lattice = requireById(
      parsed.traits,
      "incanter-protection-sub-specialization-lattice-weaver",
    );
    expect(lattice.bookSlug).toBe("abjurers-handbook");
    expect(lattice.edition).toBe("original");
    expect(lattice.featureId).toBe("incanter-list-of-sphere-specializations");
  });

  it("fails validation on unexpected sections, unknown citations, unexpected [CS] traits, and same-edition collisions", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-fail-"));
    try {
      writeTestFile(
        path.join(tmpDir, "other-original-book/_book.yaml"),
        'title: "Other Original"\nedition: "original"\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "other-original-book/power/class-traits/armorist/armorist-dup-trick.md",
        ),
        '---\nid: "armorist-dup-trick"\nname: "Dup Trick"\ntags: []\nfeatureId: "armorist-arsenal-trick"\n---\n\nExisting.\n',
      );

      const existingIds = scanExistingOriginalClassIds(tmpDir);
      expect(existingIds.has("class-trait:armorist-dup-trick")).toBe(true);

      const badRaw = [
        "title:Old Armorist",
        "Intro.",
        "**Alignment:** Any",
        "**Hit Die:** d10",
        "**Starting Wealth:** 5d6 x 10 gp.",
        "**Class Skills:** The armorist’s class skills are Climb (Str).",
        "**Skill Ranks Per Level:** 2 + Int modifier.",
        "",
        "+* Class Features",
        buildTwentyLevelTable({}),
        "++* Arsenal Trick",
        "At 2nd level, choose tricks.",
        "++++* Mystery Trick [UnknownBook]",
        "Unknown citation.",
        "++++* Unexpected CS Trick [CS]",
        "Not in allowlist.",
        "++++* Dup Trick",
        "Collides with existing Original trait.",
        "",
        "+* Weird Mystery Appendix",
        "Should fail validation.",
      ].join("\n");

      const parsed = parseOldSopClass(badRaw, OLD_CLASS_CONFIGS.armorist, {
        contentDir: tmpDir,
        existingIds,
        linkResolver: stubLinkResolver,
      });

      expect(parsed.unexpectedSections).toEqual(["Weird Mystery Appendix"]);
      expect(parsed.unknownCitations.length).toBeGreaterThanOrEqual(2);
      expect(parsed.idCollisions.length).toBe(1);
      expect(parsed.errors.length).toBeGreaterThanOrEqual(4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("refuses to write into protected books and supports idempotent dry-run/write CLI runs", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-cli-"));
    try {
      expect(() =>
        writeOutputPlan(
          [
            {
              bookSlug: "champions-of-the-spheres",
              filePath: path.join(tmpRoot, "bad.md"),
              content: "---\n---\n",
            },
          ],
          "write",
        ),
      ).toThrow(/Refusing to write to protected book/);

      const archiveDir = path.join(tmpRoot, "archive");
      const outDir = path.join(tmpRoot, "content");
      fs.mkdirSync(archiveDir, { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });

      const elemRaw = [
        "title:Old Elementalist",
        "Elementalists command elemental magic.",
        "**Alignment:** Any",
        "**Hit Die:** d8",
        "**Starting Wealth:** 3d6 x 10 gp.",
        "**Class Skills:** The elementalist’s class skills are Fly (Dex), Spellcraft (Int).",
        "**Skill Ranks Per Level:** 4 + Int modifier.",
        "",
        "+* Class Features",
        buildTwentyLevelTable({
          bab: "3/4",
          fort: "good",
          ref: "good",
          will: "good",
          casterHeader: "Base Caster Level",
          specials: { 1: "Casting, spell pool" },
        }),
        "",
        "++* Casting",
        "Combine spheres and talents.",
      ].join("\n");

      writeTestFile(path.join(archiveDir, "old-elementalist.txt"), elemRaw);

      // Dry-run writes zero files
      const dryRun = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--dry-run",
          "--classes",
          "elementalist",
          "--archive",
          archiveDir,
          "--out",
          outDir,
        ],
        { encoding: "utf8" },
      );
      expect(dryRun.status).toBe(0);
      expect(fs.readdirSync(outDir)).toEqual([]);

      // First write creates files
      const firstWrite = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--write",
          "--classes",
          "elementalist",
          "--archive",
          archiveDir,
          "--out",
          outDir,
        ],
        { encoding: "utf8" },
      );
      expect(firstWrite.status).toBe(0);
      expect(firstWrite.stdout).toContain("written=2 unchanged=0");

      // Second write is idempotent
      const secondWrite = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--write",
          "--classes",
          "elementalist",
          "--archive",
          archiveDir,
          "--out",
          outDir,
        ],
        { encoding: "utf8" },
      );
      expect(secondWrite.status).toBe(0);
      expect(secondWrite.stdout).toContain("written=0 unchanged=2");

      // Direct writeOutputPlan check
      const parsed = parseOldSopClass(elemRaw, OLD_CLASS_CONFIGS.elementalist, {
        contentDir: outDir,
        linkResolver: stubLinkResolver,
      });
      const plan = buildOutputPlan(parsed, outDir);
      expect(writeOutputPlan(plan, "dry-run")).toEqual({
        written: 2,
        unchanged: 0,
      });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("parses Wave 6A-2 Mageknight Abjurer/CS routing, Shifter reuses, Wraith tables/paths/URLs, and refuses protected books", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-w6a2-"));
    try {
      for (const rel of [
        "champions-of-the-spheres/power/class-traits/shifter/shifter-champion.md",
        "spheres-apocrypha-apex-shifter/power/class-traits/shifter/shifter-accommodating-form.md",
      ]) {
        writeTestFile(
          path.join(tmpDir, rel),
          '---\nid: "stub"\nname: "Stub"\ntags: []\nfeatureId: "shifter-bestial-trait"\n---\n\nExisting.\n',
        );
      }

      for (const protectedBook of [
        "spheres-apocrypha-apex-shifter",
        "spheres-of-origin",
        "woodfaring-adventures",
        "arcforge-players-compendium",
      ]) {
        expect(() =>
          writeOutputPlan(
            [
              {
                bookSlug: protectedBook,
                filePath: path.join(tmpDir, "blocked.md"),
                content: "---\n---\n",
              },
            ],
            "write",
          ),
        ).toThrow(/Refusing to write to protected book/);
      }

      const mkRaw = [
        "title:Old Mageknight",
        "Mageknights mix magic and blade.",
        "**Alignment:** Any",
        "**Hit Die:** d10",
        "**Starting Wealth:** 5d6 x 10 gp.",
        "**Class Skills:** The mageknight’s class skills are Climb (Str), Spellcraft (Int).",
        "**Skill Ranks Per Level:** 2 + Int modifier.",
        "",
        "+* Class Features",
        buildTwentyLevelTable({
          bab: "full",
          fort: "good",
          ref: "poor",
          will: "good",
          specials: { 1: "Casting", 2: "Mystic combat" },
        }),
        "++* Mystic Combat (Su)",
        "At 2nd level, gain a mystic combat.",
        "++++* ##000000|Elemental Defense (requires Mystic Defense class feature)##",
        "Gain elemental resistance. ^^Source: The Abjurer's Handbook^^",
        "++++* ##00c000|Champion [CS]##",
        "Gain a Champion feat.",
        "++++* ##00c000|Combat Talent [CS]##",
        "Gain a combat talent.",
      ].join("\n");

      const mkParsed = parseOldSopClass(mkRaw, OLD_CLASS_CONFIGS.mageknight, {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(mkParsed.errors).toEqual([]);
      expect(mkParsed.classEntry.willSaveProgression).toBe("good");
      const elemDef = requireById(
        mkParsed.traits,
        "mageknight-elemental-defense",
      );
      expect(elemDef.bookSlug).toBe("abjurers-handbook");
      expect(elemDef.edition).toBe("original");
      const mkChamp = requireById(mkParsed.traits, "mageknight-champion");
      expect(mkChamp.bookSlug).toBe("champions-of-the-spheres");
      expect(mkChamp.edition).toBe("original");
      const mkCt = requireById(mkParsed.traits, "mageknight-combat-talent");
      expect(mkCt.bookSlug).toBe("champions-of-the-spheres");
      expect(mkCt.edition).toBe("original");

      const shifterRaw = [
        "title:Old Shifter",
        "Shifters transform.",
        "**Alignment:** Any non-lawful",
        "**Hit Die:** d8",
        "**Starting Wealth:** 3d6 x 10 gp.",
        "**Class Skills:** The shifter’s class skills are Climb (Str).",
        "**Skill Ranks Per Level:** 4 + Int modifier.",
        "",
        "+* Class Features",
        buildTwentyLevelTable({
          bab: "3/4",
          fort: "good",
          ref: "good",
          will: "poor",
          specials: { 1: "Casting", 2: "Bestial trait" },
        }),
        "++* Bestial Trait",
        "At 2nd level, gain a bestial trait.",
        "++++* Accommodating Form [Apoc]",
        "Reuse apex shifter.",
        "++++* ##00c000|Champion [CS]##",
        "Reuse champions.",
        "++++* ##000000|Home in the Underground (Ex) (Requires shifter 6) [Core]##",
        "You gain a 15 ft burrow speed.",
      ].join("\n");

      const shParsed = parseOldSopClass(shifterRaw, OLD_CLASS_CONFIGS.shifter, {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(shParsed.errors).toEqual([]);
      expect(shParsed.reusedTraits).toEqual([
        {
          id: "shifter-accommodating-form",
          bookSlug: "spheres-apocrypha-apex-shifter",
        },
        { id: "shifter-champion", bookSlug: "champions-of-the-spheres" },
      ]);
      expect(shParsed.traits.map((t) => t.id)).toEqual([
        "shifter-home-in-the-underground",
      ]);

      const wraithRaw = [
        "title:Old Wraith",
        "Wraiths fade into ether.",
        "**Alignment:** Any",
        "**Hit Die:** d8",
        "**Starting Wealth:** 3d6 x 10 gp.",
        "**Class Skills:** Bluff (Cha), Knowledge (arcana) (Int).",
        "**Skill Ranks Per Level:** 4+Int modifier",
        "",
        "+* Class Features",
        buildTwentyLevelTable({
          bab: "3/4",
          fort: "poor",
          ref: "good",
          will: "good",
          specials: {
            1: "Casting, wraith form, Haunt path",
            2: "Possession",
            3: "Wraith haunt",
          },
        }).replace("Ref Save", "Reflex Save"),
        "++* Wraith Form (Su)",
        "At 1st level, become incorporeal.",
        "++++* Quick Notes on Incorporeality",
        "* Gain deflection bonus.",
        "++* Possession (Su)",
        "At 2nd level, possess a host.",
        "||~ Host ||~ Wraith ||",
        "|| Str || Int ||",
        "||||= Use both proficiencies ||",
        "++* Wraith Haunts",
        "At 3rd level, gain a haunt.",
        "++++* Object Ride",
        "Possess an object.",
        "__Errata:__ Speak normally. ^^[http://www.giantitp.com/forums/showsinglepost.php?p=23492429&postcount=559 Source]^^",
        "+* Haunt Paths",
        "+++* Path of the Anima",
        "Control elements.",
        "||~ Class Level ||~ Maximum Elemental Size ||",
        "|| 2nd || Small ||",
        "|| 20th || Greater ||",
        "+* Appendix",
        "++++* Incorporeal",
        "Ignored SRD appendix.",
      ].join("\n");

      const wrParsed = parseOldSopClass(wraithRaw, OLD_CLASS_CONFIGS.wraith, {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(wrParsed.errors).toEqual([]);
      expect(wrParsed.classEntry.bookSlug).toBe("the-wraith");
      expect(wrParsed.skippedSections).toEqual(["Appendix"]);
      const wraithForm = requireById(
        wrParsed.features,
        "wraith-wraith-form-su",
      );
      expect(wraithForm.isTraitContainer).toBe(false);
      expect(wraithForm.body).toContain("Quick Notes on Incorporeality");
      const possession = requireById(wrParsed.features, "wraith-possession-su");
      expect(possession.body).toContain("|  | Use both proficiencies |");
      const objRide = requireById(wrParsed.traits, "wraith-object-ride");
      expect(objRide.body).toContain(
        "([Source](http://www.giantitp.com/forums/showsinglepost.php?p=23492429&postcount=559))",
      );
      const anima = requireById(wrParsed.traits, "wraith-path-of-the-anima");
      expect(anima.featureId).toBe("wraith-list-of-haunt-paths");
      expect(anima.body).toContain("| Class Level | Maximum Elemental Size |");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("parses 5-level and 10-level prestige classes with plain numerals, Requirements, extra columns, and Technomancy option", () => {
    const wakingRaw = [
      "title:Old Waking Sleeper",
      "**Alignment:** Rarely neutral.",
      "**Hit Die:** d10",
      "**Class Skills:** Acrobatics (Dex), Knowledge (Nobility) (Int)",
      "**Skill Ranks at Each Level:** 4 + Int modifier",
      "+* Requirements",
      "To qualify, fulfill all criteria.",
      "**Base Attack Bonus:** +3",
      "+* Class Features",
      "||~ Level ||~ BAB ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||",
      "|| 1 || +1 || +0 || +1 || +1 || Recall ||",
      "|| 2 || +2 || +1 || +1 || +1 || Catatonia ||",
      "|| 3 || +3 || +1 || +2 || +2 || Deep conditioning ||",
      "|| 4 || +4 || +1 || +2 || +2 || Regimented thought ||",
      "|| 5 || +5 || +2 || +3 || +3 || Perfect clarity ||",
      "++* Recall (Ex)",
      "Enter recall.",
      "++* Perfect Clarity (Ex)",
      "At level 5, master combat.",
    ].join("\n");

    const wsParsed = parseOldSopClass(
      wakingRaw,
      OLD_CLASS_CONFIGS["waking-sleeper"],
      { linkResolver: stubLinkResolver },
    );
    expect(wsParsed.errors).toEqual([]);
    expect(wsParsed.classEntry.isPrestige).toBe(true);
    expect(wsParsed.classEntry.maxLevel).toBe(5);
    expect(wsParsed.classEntry.tags).toEqual(["prestige"]);
    expect(wsParsed.classEntry.babProgression).toBe("full");
    expect(wsParsed.classEntry.fortSaveProgression).toBe("poor");
    expect(wsParsed.classEntry.refSaveProgression).toBe("good");
    expect(wsParsed.classEntry.willSaveProgression).toBe("good");
    expect(wsParsed.classEntry.body).toContain("### Requirements");
    const wsMd = renderClassMarkdown(wsParsed.classEntry);
    expect(wsMd).toContain("isPrestige: true");
    expect(wsMd).toContain("maxLevel: 5");
    expect(wsMd).not.toContain("startingWealth:");

    const archRaw = [
      "title:Old Spheres Archwizard",
      "Mighty arcane masters.",
      "**Alignment:** Any.",
      "**Hit Die:** d6.",
      "**Requirements**",
      "To qualify, fulfill all criteria.",
      "* **Skills:** Spellcraft 15 ranks.",
      "**Becoming An Archwizard:** Complete a quest.",
      "**Class Skills:** The archwizard’s class skills (and the key ability for each skill) are Knowledge (all) (Int), and Spellcraft (Int).",
      "**Skill Ranks at Each Level:** 2 + Int modifier.",
      "+ Class Features",
      "||~ Level ||~ BAB ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||~ Magic Talents ||",
      "|| 1 || +0 || +0 || +0 || +1 || Forgo Materials || +1 level of spherecasting class ||",
      "|| 2 || +1 || +1 || +1 || +1 || Arcane Servant || +1 level of spherecasting class ||",
      "|| 3 || +1 || +1 || +1 || +2 || Detect Expertise || +1 level of spherecasting class ||",
      "|| 4 || +2 || +1 || +1 || +2 || Spell Echo || +1 level of spherecasting class ||",
      "|| 5 || +2 || +2 || +2 || +3 || Epic Crafter || +1 level of spherecasting class ||",
      "|| 6 || +3 || +2 || +2 || +3 || Overcome Drawback || +1 level of spherecasting class ||",
      "|| 7 || +3 || +2 || +2 || +4 || Shaped Area || +1 level of spherecasting class ||",
      "|| 8 || +4 || +3 || +3 || +4 || Selective Targets || +1 level of spherecasting class ||",
      "|| 9 || +4 || +3 || +3 || +5 || Bypass Spell Resistance || +1 level of spherecasting class ||",
      "|| 10 || +5 || +3 || +3 || +5 || Archwizardry || +1 level of spherecasting class ||",
      "++ Forgo Materials",
      "No mundane components.",
      "++ Archwizardry (Ex)",
      "At 10th level, cast 2 talents.",
    ].join("\n");

    const archParsed = parseOldSopClass(
      archRaw,
      OLD_CLASS_CONFIGS["spheres-archwizard"],
      { linkResolver: stubLinkResolver },
    );
    expect(archParsed.errors).toEqual([]);
    expect(archParsed.classEntry.bookSlug).toBe("spheres-of-power-wiki");
    expect(archParsed.classEntry.edition).toBe("original");
    expect(renderClassMarkdown(archParsed.classEntry)).toContain(
      'edition: "original"',
    );
    const archFeatures = archParsed.features as Array<{
      id: string;
      name: string;
      edition?: string;
      level: number | number[];
      tags?: string[];
      body?: string;
    }>;
    expect(archFeatures.length).toBeGreaterThan(0);
    expect(archFeatures.every((f) => f.edition === "original")).toBe(true);
    expect(renderClassFeatureMarkdown(archFeatures[0])).toContain(
      'edition: "original"',
    );
    expect(archParsed.classEntry.classTable?.extraHeaders).toEqual([
      "Magic Talents",
    ]);
    expect(archParsed.classEntry.body).toContain("### Requirements");
    expect(archParsed.classEntry.body).toContain("**Becoming An Archwizard:**");

    expect(REUSED_EXISTING_CLASSES["forest-lord"].bookSlug).toBe(
      "woodfaring-adventures",
    );
    expect(REUSED_EXISTING_CLASSES.tempestarii.bookSlug).toBe(
      "woodfaring-adventures",
    );

    const techRaw = [
      "title:Old Technomancy",
      "++ Incanter Sphere Specialization",
      "++++ Technomancy",
      "**Irrepressible Sprites (Su):** Resist interference.",
      "**Unified Energy (Su):** At 8th level, spend charges.",
      "----",
      "++ Prodigy Imbue Sequence",
      "++++ Technomancy",
      "Ignored Champions option.",
    ].join("\n");

    const techParsed = parseOldTechnomancyIncanterOption(techRaw, {
      linkResolver: stubLinkResolver,
    });
    expect(techParsed.errors).toEqual([]);
    expect(techParsed.trait?.id).toBe(
      "incanter-sphere-specialization-technomancy",
    );
    expect(techParsed.trait?.bookSlug).toBe(
      "arcforge-campaign-setting-spheres-of-influence",
    );
    expect(techParsed.trait?.body).toContain("**Unified Energy (Su):**");
    expect(techParsed.trait?.body).not.toContain("Prodigy");
  });

  it("validates all 17 Wave 6A-1 and Wave 6A-2 archive sources, Woodfaring reuses, and Technomancy cleanly when present", () => {
    const archiveDir = "/tmp/spheresofpower-wikidot-archive/pages";
    const contentDir = path.resolve(process.cwd(), "sites/spheres/src/content");
    if (!fs.existsSync(path.join(archiveDir, "old-armorist.txt"))) return;

    const existingIds = scanExistingOriginalClassIds(contentDir);
    for (const config of Object.values(OLD_CLASS_CONFIGS)) {
      const raw = fs.readFileSync(
        path.join(archiveDir, config.sourceFile),
        "utf8",
      );
      const parsed = parseOldSopClass(raw, config, {
        contentDir,
        existingIds,
      });
      expect(parsed.errors, `${config.id} errors`).toEqual([]);
      expect(parsed.unexpectedSections).toEqual([]);
      expect(parsed.unknownCitations).toEqual([]);
      expect(parsed.unmappedFeatureIds).toEqual([]);
      expect(parsed.bodyArtifacts).toEqual([]);
      expect(parsed.idCollisions).toEqual([]);
    }

    for (const [id, info] of Object.entries(REUSED_EXISTING_CLASSES)) {
      expect(
        fs.existsSync(
          path.join(contentDir, info.bookSlug, "power", "classes", `${id}.md`),
        ),
      ).toBe(true);
    }

    const techRaw = fs.readFileSync(
      path.join(archiveDir, "old-technomancy.txt"),
      "utf8",
    );
    const techParsed = parseOldTechnomancyIncanterOption(techRaw, {
      linkContentDir: contentDir,
    });
    expect(techParsed.errors).toEqual([]);
    expect(techParsed.trait?.id).toBe(
      "incanter-sphere-specialization-technomancy",
    );
  });
});
