import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildFeatFilePath,
  CATEGORY_FEAT_CONFIGS,
  cleanFeatBody,
  DUAL_SPHERE_APOC_BOOKS,
  hasBlockingIssues,
  parseFeatHeading,
  parseOldSopCategoryFeats,
  parseOldSopDualSphereFeats,
  parseOldSopItemCreationFeats,
  parseOldSopProtokinesisFeats,
  parseOldSopRacialFeats,
  parseOldSopSphereFocusedFeats,
  parseOldSopTechnomancyFeats,
  parseOldSopWave5c2a,
  parseOldSopWave5c2b1,
  parseTaggedFeatHeading,
  renderFeatMarkdown,
} from "../../scripts/parse-old-sop-feats.mjs";

const SCRIPT_PATH = path.resolve(
  process.cwd(),
  "scripts/parse-old-sop-feats.mjs",
);

function stubLinkResolver(target: string): string | null {
  const map: Record<string, string> = {
    alteration: "@power:sphere:alteration",
    protection: "@power:sphere:protection",
    rituals: "@power:article:rituals",
    "sphere bestiary": "@power:article:sphere-bestiary",
  };
  return map[target.trim().toLowerCase()] ?? null;
}

function featMapById(feats: Array<{ id: string; [key: string]: any }>) {
  return new Map(feats.map((feat) => [feat.id, feat]));
}

function getFeat(byId: Map<string, any>, id: string) {
  const feat = byId.get(id);
  expect(feat).toBeDefined();
  return feat;
}

function writeTestFile(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

const ROUTING_FIXTURE = [
  "title:Old Sphere-Focused Feats",
  "Intro prose to ignore with [[[dual-sphere-feats | Dual Spheres]]].",
  "",
  "----",
  "[[# alteration-feats]]",
  "++* ##000000|Alteration##",
  "++++* Transformation (Su)",
  "**Benefit:** See the [[[Alteration]]] page.",
  "----",
  "++ ##000000|Enhancement##",
  "++++ Mounted Magician [Core]",
  "**Benefit:** Mount shares enhancement.",
  "++++ Animated Arsenal",
  "**Benefit:** Weapon slam.",
  "----",
  "++ ##000000|Fallen Fey##",
  "++++ Enchanting Performance [Fey HB]",
  "**Benefit:** Use performance.",
  "----",
  "++ ##000000|Protection##",
  "++++ Protective Reserve [Abj. HB]",
  "**Benefit:** Choose an (aegis) talent from the [[[Protection]]] sphere.",
  "----",
  "++ ##000000|Light##",
  "++++ Afterglow [Apoc]",
  "**Benefit:** Cause them to glow.",
  "----",
  "++ ##000000|Nature##",
  "++++ Group Spirit [Apoc]",
  "**Benefit:** Grant spirit.",
  "++++ Heat Absorption [Apoc]",
  "**Benefit:** Heal from fire.",
  "++++ Terrain Strider [Apoc]",
  "**Benefit:** Resist terrain.",
  "----",
  "++ ##000000|Weather##",
  "++++ Tornado Companion",
  "**Benefit:** Select a tornado. (See [[[Sphere Bestiary]]])",
].join("\n");

const DUPLICATES_FIXTURE = [
  "++ ##000000|Dark##",
  "++++ Dark Comedy",
  "**Prerequisites:** Dark sphere, Mind sphere.",
  "",
  "**Benefit:** Your mental manipulations tap into shadowed depths.",
  "++++ Extradimensional Shadow",
  "**Prerequisites:** Dark sphere, Warp sphere.",
  "**Benefit:** You deepen your shadow.",
  "^^**Wiki Note:** Despite some similarities to Dual Sphere feats, it was not published with that tag.^^",
  "++++ Event Horizon",
  "**Prerequisites:** Dark sphere, Telekinesis sphere, Gravity Well.",
  "**Benefit:** You may use the Gravity Well talent.",
  "++ ##000000|Mind##",
  "++++ Dark Comedy",
  "**Prerequisites:** Dark sphere, Mind sphere.",
  "",
  "Your mental manipulations tap into shadowed depths.",
  "++ ##000000|Telekinesis##",
  "++++ Event Horizon",
  "**Prerequisites:** Dark sphere, Telekinesis sphere, Gravity Well.",
  "**Benefit:** You may use the Gravity Well talent.",
  "++ ##000000|Warp##",
  "++++ Extradimensional Shadow",
  "**Prerequisites:** Dark sphere, Warp sphere.",
  "**Benefit:** You deepen your shadow.",
  "^^**Wiki Note:**^^ Despite some similarities to Dual Sphere feats, it was not published with that tag.",
].join("\n");

describe("parse-old-sop-feats headings and body cleaning", () => {
  it("strips (Su) on Transformation while flagging unknown heading tags", () => {
    expect(parseFeatHeading("Transformation (Su)")).toEqual({
      name: "Transformation",
      id: "transformation",
      sourceKey: null,
      unknownTags: [],
      unknownBrackets: [],
    });

    expect(parseFeatHeading("Mounted Magician [Core]")).toEqual({
      name: "Mounted Magician",
      id: "mounted-magician",
      sourceKey: "Core",
      unknownTags: [],
      unknownBrackets: [],
    });

    const badTag = parseFeatHeading("Weird Feat (Unknown)");
    expect(badTag.unknownTags).toEqual(["Unknown"]);
  });

  it("converts Destruction tables, superscripts, footnotes, Wiki Notes, and bare Benefit labels cleanly", () => {
    const raw = [
      "**Benefit:** Does not stack with Realistic Likeness^^ARG^^.",
      "",
      "||~ Geomancing Talent ||~ Blast Type Categories ||",
      "|| Air Geomancing || Air ||",
      "|| Earth Geomancing || Crystal, Stone || ",
      "",
      "Benefit: Bare benefit line.",
      "",
      "The anchoring object receives no damage.^^1^^",
      "",
      "^^1^^ OGL reference for Akashic Mysteries.",
      "",
      "^^**Wiki Note:**^^ Preserved cleanly.",
    ].join("\n");

    const cleaned = cleanFeatBody(raw, {
      linkResolver: stubLinkResolver,
      unmappedLinks: new Set(),
    });
    expect(cleaned).toContain("Realistic Likeness (ARG).");
    expect(cleaned).toContain(
      "| Geomancing Talent | Blast Type Categories |\n| --- | --- |\n| Air Geomancing | Air |\n| Earth Geomancing | Crystal, Stone |",
    );
    expect(cleaned).toContain("**Benefit:** Bare benefit line.");
    expect(cleaned).toContain("receives no damage. (1)");
    expect(cleaned).toContain("*(1) OGL reference for Akashic Mysteries.*");
    expect(cleaned).toContain("**Wiki Note:** Preserved cleanly.");
    expect(cleaned).not.toContain("^^");
  });
});

describe("parse-old-sop-feats routing and frontmatter", () => {
  it("routes citations and unmarked feats to exact books and resolves inline links", () => {
    const parsed = parseOldSopSphereFocusedFeats(ROUTING_FIXTURE, {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(parsed)).toBe(false);

    const byId = featMapById(parsed.feats);
    const expectedBooks: Array<[string, string]> = [
      ["transformation", "shapeshifters-handbook"],
      ["mounted-magician", "spheres-of-power"],
      ["animated-arsenal", "enhancers-handbook"],
      ["enchanting-performance", "fey-binders-handbook"],
      ["protective-reserve", "abjurers-handbook"],
      ["afterglow", "spheres-apocrypha-light-talents"],
      ["group-spirit", "spheres-apocrypha-nature-talents-spirit"],
      ["heat-absorption", "spheres-apocrypha-nature-talents-fire"],
      ["terrain-strider", "spheres-apocrypha-nature-talents-metal-plant-water"],
      ["tornado-companion", "tempestarians-handbook"],
    ];
    for (const [id, bookSlug] of expectedBooks) {
      expect(getFeat(byId, id).bookSlug).toBe(bookSlug);
    }

    expect(getFeat(byId, "transformation").body).toContain(
      "[Alteration](@power:sphere:alteration)",
    );
    expect(getFeat(byId, "protective-reserve").body).toContain(
      "[Protection](@power:sphere:protection)",
    );
    expect(getFeat(byId, "tornado-companion").body).toContain(
      "[Sphere Bestiary](@power:article:sphere-bestiary)",
    );
  });

  it("emits explicit edition only for mixed-edition abjurers-handbook and omits system", () => {
    const parsed = parseOldSopSphereFocusedFeats(ROUTING_FIXTURE, {
      linkResolver: stubLinkResolver,
    });
    const byId = featMapById(parsed.feats);

    const abjurerMd = renderFeatMarkdown(getFeat(byId, "protective-reserve"));
    expect(abjurerMd).toContain('edition: "original"');
    expect(abjurerMd).not.toContain("system:");
    expect(abjurerMd).toContain("tier: feat");

    const coreMd = renderFeatMarkdown(getFeat(byId, "mounted-magician"));
    expect(coreMd).not.toContain("edition:");
    expect(coreMd).not.toContain("system:");
    expect(coreMd).toContain("sphere: enhancement");
  });
});

describe("parse-old-sop-feats deduplication and blocking checks", () => {
  it("deduplicates the 3 cross-listed feats to canonical spheres", () => {
    const parsed = parseOldSopSphereFocusedFeats(DUPLICATES_FIXTURE, {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.deduplicated).toBe(3);
    expect(parsed.feats).toHaveLength(3);

    const byId = featMapById(parsed.feats);
    const darkComedy = getFeat(byId, "dark-comedy");
    expect(darkComedy).toMatchObject({
      sphere: "dark",
      bookSlug: "nyctomancers-handbook",
    });
    expect(darkComedy.body).toContain("**Benefit:** Your mental manipulations");

    const extraShadow = getFeat(byId, "extradimensional-shadow");
    expect(extraShadow).toMatchObject({
      sphere: "warp",
      bookSlug: "worldwalkers-handbook",
      tags: [],
    });
    expect(extraShadow.body).toContain(
      "**Wiki Note:** Despite some similarities to Dual Sphere feats, it was not published with that tag.",
    );
    expect(extraShadow.body).not.toContain("^^");

    expect(getFeat(byId, "event-horizon")).toMatchObject({
      sphere: "telekinesis",
      bookSlug: "telekinetics-handbook",
    });
  });

  it("blocks when duplicate occurrences have mismatched mechanical text", () => {
    const mismatched = DUPLICATES_FIXTURE.replace(
      "You may use the Gravity Well talent.",
      "You may use a completely different Gravity Well talent.",
    );
    const badParsed = parseOldSopSphereFocusedFeats(mismatched, {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(badParsed)).toBe(true);
    expect(badParsed.duplicateMismatches).toHaveLength(1);
  });

  it("blocks on same-edition or non-mythic shared disk collisions while ignoring ultimate and shared mythic feats", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-feats-"));
    try {
      writeTestFile(
        path.join(tmpDir, "ultimate-book", "_book.yaml"),
        'title: "Ultimate Book"\nedition: "ultimate"\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "ultimate-book",
          "power",
          "feats",
          "blood",
          "reservoir.md",
        ),
        '---\nid: "reservoir"\nname: "Reservoir"\n---\n\nBody.\n',
      );
      writeTestFile(
        path.join(tmpDir, "mythic-book", "_book.yaml"),
        'title: "Mythic Book"\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "mythic-book",
          "power",
          "feats",
          "mythic",
          "transformation.md",
        ),
        '---\nid: "transformation"\nname: "Transformation"\ntags:\n  - mythic\n---\n\nMythic body.\n',
      );

      const okSource = [
        "++ ##000000|Alteration##",
        "++++* Transformation (Su)",
        "**Benefit:** Transform.",
        "++ ##000000|Blood##",
        "++++ Reservoir",
        "**Benefit:** Blood points.",
      ].join("\n");

      const okParsed = parseOldSopSphereFocusedFeats(okSource, {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(hasBlockingIssues(okParsed)).toBe(false);

      writeTestFile(
        path.join(tmpDir, "shared-book", "_book.yaml"),
        'title: "Shared Book"\n',
      );
      writeTestFile(
        path.join(
          tmpDir,
          "shared-book",
          "power",
          "feats",
          "blood",
          "reservoir.md",
        ),
        '---\nid: "reservoir"\nname: "Reservoir"\ntags: []\n---\n\nShared body.\n',
      );

      const colliding = parseOldSopSphereFocusedFeats(okSource, {
        contentDir: tmpDir,
        linkResolver: stubLinkResolver,
      });
      expect(hasBlockingIssues(colliding)).toBe(true);
      expect(colliding.idCollisions).toHaveLength(1);
      expect(colliding.idCollisions[0]).toContain("reservoir");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces two-phase CLI validation with zero files written on any blocking error", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-feats-cli-"));
    try {
      const outDir = path.join(tmpDir, "content");
      const badSource = path.join(tmpDir, "bad.txt");
      fs.writeFileSync(
        badSource,
        [
          "++ ##000000|Alteration##",
          "++++ Valid Feat",
          "**Benefit:** Works fine.",
          "++ ##000000|Unknown Sphere##",
          "++++ Bad Section Feat [Unknown HB]",
          "**Benefit:** Should block before any write.",
        ].join("\n"),
      );

      const failed = spawnSync(
        process.execPath,
        [SCRIPT_PATH, "--source", badSource, "--out", outDir, "--write"],
        { encoding: "utf8" },
      );
      expect(failed.status).not.toBe(0);
      expect(fs.existsSync(outDir)).toBe(false);

      const goodSource = path.join(tmpDir, "good.txt");
      fs.writeFileSync(
        goodSource,
        [
          "++ ##000000|Alteration##",
          "++++ Wild Casting",
          "**Benefit:** Cast in any form.",
        ].join("\n"),
      );

      const passed = spawnSync(
        process.execPath,
        [SCRIPT_PATH, "--source", goodSource, "--out", outDir, "--write"],
        { encoding: "utf8" },
      );
      expect(passed.status).toBe(0);
      const writtenPath = buildFeatFilePath(outDir, {
        id: "wild-casting",
        sphere: "alteration",
        bookSlug: "shapeshifters-handbook",
      });
      expect(fs.existsSync(writtenPath)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

const DUAL_SPHERE_FIXTURE = [
  "title:Old Dual Sphere Feats",
  "Intro prose with [[[Admixture feats]]].",
  "----",
  "++ Alteration",
  "++++* Bioluminescent Transformation (Dual Sphere)",
  "**Benefit:** Glow when transformed.",
  "++++* Spirit Form (Dual Sphere) [Apoc]",
  "**Benefit:** Become a nature spirit.",
  "++ Dark",
  "++++* Shadow Cage (Dual Sphere) [Abj. HB]",
  "**Benefit:** Add darkness to a ward.",
  "++ Destruction",
  "++++* Illusionary Admixture (Admixture) (Dual Sphere)",
  "**Benefit:** Nonlethal illusionary blast.",
  "++++* Primal Blast (Dual Sphere) [Apoc]",
  "**Benefit:** Match geomancing to blast.",
  "",
  "||~ Geomancing Package ||~ Blast Type Category ||",
  "|| Earth || Crystal, Stone ||",
  "|| Fire || Fire ||",
  "^^Other blast types may be used.^^",
  "++ Illusion",
  "++++* Illusionary Admixture (Admixture) (Dual Sphere)",
  "**Benefit:** Nonlethal illusionary blast.",
  "++ Light",
  "++++* Bioluminescent Transformation (Dual Sphere)",
  "**Benefit:** Glow when transformed.",
  "++++* Combat Dual Test (Combat, Dual Sphere)",
  "**Benefit:** Strike with light and war.",
  "++ Nature",
  "++++* Spirit Form (Dual Sphere) [Apoc]",
  "**Benefit:** Become a nature spirit.",
  "++++* Primal Blast (Dual Sphere) [Apoc]",
  "**Benefit:** Match geomancing to blast.",
  "",
  "||~ Geomancing Package ||~ Blast Type Category ||",
  "|| Earth || Crystal, Stone ||",
  "|| Fire || Fire ||",
  "^^Other blast types may be used.^^",
  "++ Protection",
  "++++* Defensive Vigilance (Dual Sphere)",
  "**Benefit:** Ward your allies.",
  "++++* Shadow Cage (Dual Sphere) [Abj. HB]",
  "**Benefit:** Add darkness to a ward.",
  "++ War",
  "++++* Combat Dual Test (Combat, Dual Sphere)",
  "**Benefit:** Strike with light and war.",
  "++++* Defensive Vigilance (Dual Sphere)",
  "**Benefit:** Ward your allies.",
].join("\n");

const TEST_PUBLISHED_DATES = new Map([
  ["shapeshifters-handbook", "2016-10-18"],
  ["illuminators-handbook", "2017-07-04"],
  ["destroyers-handbook", "2016-02-02"],
  ["tricksters-handbook", "2018-10-24"],
  ["battlemages-handbook", "2017-02-06"],
]);

const TEST_USOP_META = new Map([
  [
    "bioluminescent-transformation",
    { sphere: "light", dualSphere: "alteration" },
  ],
  ["spirit-form", { sphere: "nature", dualSphere: "alteration" }],
  ["shadow-cage", { sphere: "protection", dualSphere: "dark" }],
  ["primal-blast", { sphere: "nature", dualSphere: "destruction" }],
  ["defensive-vigilance", { sphere: "war", dualSphere: "protection" }],
]);

describe("parse-old-sop-feats dual sphere feats", () => {
  it("deduplicates paired occurrences, matches USoP primary sphere, routes books, converts tables, and sets explicit edition on Abj. HB", () => {
    const parsed = parseOldSopDualSphereFeats(DUAL_SPHERE_FIXTURE, {
      linkResolver: stubLinkResolver,
      usopMeta: TEST_USOP_META,
      publishedDates: TEST_PUBLISHED_DATES,
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.deduplicated).toBe(7);
    expect(parsed.feats).toHaveLength(7);

    const byId = featMapById(parsed.feats);

    // USoP primary sphere match + later handbook publishedDate routing.
    expect(getFeat(byId, "bioluminescent-transformation")).toMatchObject({
      sphere: "light",
      dualSphere: "alteration",
      bookSlug: "illuminators-handbook",
      tags: [],
    });

    // Protection is not in PRIMARY_HANDBOOK_BY_SPHERE, so unmarked Protection+War routes to battlemages-handbook.
    expect(getFeat(byId, "defensive-vigilance")).toMatchObject({
      sphere: "war",
      dualSphere: "protection",
      bookSlug: "battlemages-handbook",
      tags: [],
    });

    // [Abj. HB] routes to abjurers-handbook with explicit edition: "original".
    const shadowCage = getFeat(byId, "shadow-cage");
    expect(shadowCage).toMatchObject({
      sphere: "protection",
      dualSphere: "dark",
      bookSlug: "abjurers-handbook",
    });
    const shadowCageMd = renderFeatMarkdown(shadowCage);
    expect(shadowCageMd).toContain("sphere: protection");
    expect(shadowCageMd).toContain("dualSphere: dark");
    expect(shadowCageMd).toContain('edition: "original"');
    expect(shadowCageMd).not.toContain("dual-sphere");
    expect(shadowCageMd).not.toContain("system:");

    // [Apoc] routes to verified Nature Apocrypha books and converts Wikidot tables + superscript notes.
    expect(DUAL_SPHERE_APOC_BOOKS["spirit-form"]).toBe(
      "spheres-apocrypha-nature-talents-spirit",
    );
    expect(getFeat(byId, "spirit-form")).toMatchObject({
      sphere: "nature",
      dualSphere: "alteration",
      bookSlug: "spheres-apocrypha-nature-talents-spirit",
    });
    const primalBlast = getFeat(byId, "primal-blast");
    expect(primalBlast).toMatchObject({
      sphere: "nature",
      dualSphere: "destruction",
      bookSlug: "spheres-apocrypha-nature-talents-metal-plant-water",
    });
    expect(primalBlast.body).toContain(
      "| Geomancing Package | Blast Type Category |\n| --- | --- |\n| Earth | Crystal, Stone |\n| Fire | Fire |",
    );
    expect(primalBlast.body).toContain("Other blast types may be used.");
    expect(primalBlast.body).not.toContain("^^");

    // Non-USoP feat falls back to archive sphere order and preserves non-Dual Sphere tags.
    expect(getFeat(byId, "illusionary-admixture")).toMatchObject({
      sphere: "destruction",
      dualSphere: "illusion",
      bookSlug: "tricksters-handbook",
      tags: ["admixture"],
    });
    expect(getFeat(byId, "combat-dual-test")).toMatchObject({
      sphere: "light",
      dualSphere: "war",
      bookSlug: "illuminators-handbook",
      tags: ["combat"],
    });
  });

  it("blocks when paired dual-sphere occurrences disagree mechanically or lack a pair", () => {
    const mismatched = DUAL_SPHERE_FIXTURE.replace(
      "Glow when transformed.",
      "Glow much brighter when transformed.",
    );
    const badPair = parseOldSopDualSphereFeats(mismatched, {
      linkResolver: stubLinkResolver,
      usopMeta: TEST_USOP_META,
      publishedDates: TEST_PUBLISHED_DATES,
    });
    expect(hasBlockingIssues(badPair)).toBe(true);
    expect(badPair.duplicateMismatches).toHaveLength(1);

    const unpaired = [
      "++ Alteration",
      "++++* Lonely Dual (Dual Sphere)",
      "**Benefit:** Only listed once.",
    ].join("\n");
    const badCount = parseOldSopDualSphereFeats(unpaired, {
      linkResolver: stubLinkResolver,
      usopMeta: new Map(),
      publishedDates: TEST_PUBLISHED_DATES,
    });
    expect(hasBlockingIssues(badCount)).toBe(true);
    expect(badCount.idCollisions).toHaveLength(1);
  });
});

describe("parse-old-sop-feats handbook category feats", () => {
  it("parses [Companion] and [Combat, Companion] bracket tokens as tags rather than citations", () => {
    const raw = [
      "title:Old Companion Feats",
      "Intro prose.",
      "++++* Armory [Companion]",
      "**Benefit:** Extra weapon.",
      "++++* Hungry [Combat, Companion]",
      "**Benefit:** Free swallow whole.",
      "++++* Web Mastery [Combat, Companion]",
      "**Prerequisites:** Conjuration sphere, Web Spinner.",
      "**Benefit:** More webs.",
    ].join("\n");

    const parsed = parseOldSopCategoryFeats(raw, "companion", {
      linkResolver: stubLinkResolver,
      usopMeta: new Map([
        ["armory", { sphere: "conjuration" }],
        ["hungry", { sphere: undefined }],
        ["web-mastery", { sphere: "alteration" }],
      ]),
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    const byId = featMapById(parsed.feats);

    expect(getFeat(byId, "armory")).toMatchObject({
      sphere: "conjuration",
      folder: "companion",
      bookSlug: "conjurers-handbook",
      tags: ["companion"],
    });
    expect(getFeat(byId, "hungry").sphere).toBeUndefined();
    expect(getFeat(byId, "hungry").tags).toEqual(["combat", "companion"]);
    expect(getFeat(byId, "web-mastery")).toMatchObject({
      sphere: "conjuration",
      tags: ["combat", "companion"],
    });

    const badBracket = parseTaggedFeatHeading("Mystery [Unknown Token]", {
      bracketTagsMode: true,
      allowedBracketTags: CATEGORY_FEAT_CONFIGS.companion.allowedBracketTags,
    });
    expect(badBracket.unknownTags).toEqual(["Unknown Token"]);
  });

  it("skips [High. HB] squadron feats while preserving unmarked War squadron feats", () => {
    const raw = [
      "title:Old Squadron Feats",
      "----",
      "++++* Battlefield Tactics (Squadron)",
      "**Benefit:** Give actions.",
      "++++* Infantry Formation (Squadron) [High. HB]",
      "**Benefit:** Shared highlander feat.",
      "++++* Troop Commander (Squadron) [High. HB]",
      "**Benefit:** Shared highlander feat.",
    ].join("\n");

    const parsed = parseOldSopCategoryFeats(raw, "squadron", {
      linkResolver: stubLinkResolver,
      usopMeta: new Map([["battlefield-tactics", { sphere: "war" }]]),
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.skippedByCitation).toBe(2);
    expect(parsed.feats).toHaveLength(1);
    expect(parsed.feats[0]).toMatchObject({
      id: "battlefield-tactics",
      sphere: "war",
      folder: "squadron",
      bookSlug: "battlemages-handbook",
      tags: ["squadron"],
    });
  });

  it("merges multi-tags across proxy, surreal, chance, and emits explicit edition on wild-magic", () => {
    const proxyRaw = [
      "++++* Mystic Choreography (Drawback, Proxy)",
      "**Benefit:** Component by proxy.",
      "++++* Suffer By Proxy (Drawback)",
      "**Benefit:** Nonlethal by proxy.",
      "++++* Proxy Counterspell (Proxy)",
      "**Benefit:** Counterspell by proxy.",
      "++++* Maintain Proxy",
      "**Benefit:** Keep proxy.",
    ].join("\n");
    const proxyParsed = parseOldSopCategoryFeats(proxyRaw, "proxy", {
      linkResolver: stubLinkResolver,
      usopMeta: new Map([
        ["mystic-choreography", { sphere: "enhancement" }],
        ["suffer-by-proxy", { sphere: "enhancement" }],
        ["proxy-counterspell", { sphere: undefined }],
        ["maintain-proxy", { sphere: undefined }],
      ]),
    });
    expect(hasBlockingIssues(proxyParsed)).toBe(false);
    const proxyById = featMapById(proxyParsed.feats);
    expect(getFeat(proxyById, "mystic-choreography")).toMatchObject({
      sphere: "enhancement",
      bookSlug: "enhancers-handbook",
      folder: "proxy",
      tags: ["drawback", "proxy"],
    });
    expect(getFeat(proxyById, "suffer-by-proxy")).toMatchObject({
      sphere: "enhancement",
      bookSlug: "enhancers-handbook",
      folder: "proxy",
      tags: ["drawback", "proxy"],
    });
    expect(getFeat(proxyById, "proxy-counterspell")).toMatchObject({
      bookSlug: "enhancers-handbook",
      tags: ["counterspell", "proxy"],
    });
    expect(getFeat(proxyById, "maintain-proxy")).toMatchObject({
      bookSlug: "enhancers-handbook",
      tags: ["proxy"],
    });

    const surrealRaw = [
      "++++* Shadowstuff Armament (Combat) (Surreal)",
      "**Benefit:** Create shadow gear.",
    ].join("\n");
    const surrealParsed = parseOldSopCategoryFeats(surrealRaw, "surreal", {
      linkResolver: stubLinkResolver,
      usopMeta: new Map(),
    });
    expect(hasBlockingIssues(surrealParsed)).toBe(false);
    expect(surrealParsed.feats[0].tags).toEqual(["combat", "surreal"]);

    const wildRaw = [
      "++++* Blood Dampening (Wild Magic)",
      "**Benefit:** Negate wild magic.",
      "++++* Energy Shift (Wild Magic)",
      "**Benefit:** Shift blast energy.",
    ].join("\n");
    const wildParsed = parseOldSopCategoryFeats(wildRaw, "wild-magic", {
      linkResolver: stubLinkResolver,
      usopMeta: new Map([
        ["blood-dampening", { sphere: undefined }],
        ["energy-shift", { sphere: "destruction" }],
      ]),
    });
    expect(hasBlockingIssues(wildParsed)).toBe(false);
    const bloodMd = renderFeatMarkdown(wildParsed.feats[0]);
    expect(bloodMd).toContain('edition: "original"');
    expect(bloodMd).not.toContain("sphere:");
    expect(bloodMd).not.toContain("system:");
    const energyMd = renderFeatMarkdown(wildParsed.feats[1]);
    expect(energyMd).toContain('edition: "original"');
    expect(energyMd).toContain("sphere: destruction");
  });

  it("verifies cross-listed Illusionary Admixture parity and blocks two-phase Wave 5C-2A CLI writes on mismatch", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-wave5c2a-"));
    try {
      const archiveDir = path.join(tmpDir, "archive");
      const outDir = path.join(tmpDir, "content");
      fs.mkdirSync(archiveDir, { recursive: true });

      const minimalDual = [
        "++ Destruction",
        "++++* Illusionary Admixture (Admixture) (Dual Sphere)",
        "**Benefit:** Nonlethal illusionary blast.",
        "++ Illusion",
        "++++* Illusionary Admixture (Admixture) (Dual Sphere)",
        "**Benefit:** Nonlethal illusionary blast.",
      ].join("\n");
      fs.writeFileSync(
        path.join(archiveDir, "old-dual-sphere-feats.txt"),
        minimalDual,
      );

      type CategoryKey = keyof typeof CATEGORY_FEAT_CONFIGS;
      const categorySamples: Record<CategoryKey, string> = {
        admixture: [
          "++++* Auspicious Admixture (Admixture)",
          "**Benefit:** Word blast.",
          "++++* Illusionary Admixture (Admixture) (Dual Sphere)",
          "**Benefit:** Nonlethal illusionary blast.",
        ].join("\n"),
        anathema: "++++* Anathema (Anathema)\n**Benefit:** Blast evil.",
        chance: "++++* Channel Luck (Chance, Channeling)\n**Benefit:** Luck.",
        companion: "++++* Armory [Companion]\n**Benefit:** Extra weapon.",
        necrosis: "++++* Cold Heart (Necrosis)\n**Benefit:** Cold resist.",
        proxy: "++++* Maintain Proxy\n**Benefit:** Keep proxy.",
        surreal: "++++* Surreal Strike (Surreal)\n**Benefit:** Shadowmark.",
        squadron: "++++* Close Formation (Squadron)\n**Benefit:** Aid +2.",
        "wild-magic": "++++* Careful Caster (Wild Magic)\n**Benefit:** Reduce.",
      };
      for (const [key, body] of Object.entries(categorySamples) as Array<
        [CategoryKey, string]
      >) {
        fs.writeFileSync(
          path.join(archiveDir, CATEGORY_FEAT_CONFIGS[key].sourceFile),
          body,
        );
      }

      const okParsed = parseOldSopWave5c2a(archiveDir, {
        linkResolver: stubLinkResolver,
        usopMeta: new Map(),
        publishedDates: TEST_PUBLISHED_DATES,
      });
      expect(hasBlockingIssues(okParsed)).toBe(false);
      expect(okParsed.feats).toHaveLength(10);
      expect(okParsed.deduplicated).toBe(2);

      // Corrupt cross-listed Illusionary Admixture in old-admixture-feats.txt -> CLI must abort with 0 files written.
      fs.writeFileSync(
        path.join(archiveDir, "old-admixture-feats.txt"),
        categorySamples.admixture.replace(
          "Nonlethal illusionary blast.",
          "Lethal altered blast.",
        ),
      );
      const failed = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--wave5c2a",
          "--archive",
          archiveDir,
          "--out",
          outDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(failed.status).not.toBe(0);
      expect(fs.existsSync(outDir)).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

const RACIAL_FIXTURE = [
  "title:Old Racial Feats",
  "Intro prose.",
  "----",
  "++++* Abundant Adrenaline (Combat, Racial) [Construct]",
  "**Prerequisites:** Construct type or subtype.",
  "**Benefit:** Take an extra swift action.",
  "++++* Alraun Nose (Racial) [Plant]",
  "**Prerequisites:** Plant subtype.",
  "**Benefit:** You gain the scent ability.",
  "++++* Cuazaj Breath, Expanded (Combat, Racial) [Cuazaj]",
  "**Benefit:** Breath cone doubles.",
].join("\n");

const ITEM_CREATION_FIXTURE = [
  "title:Old Item Creation Feats",
  "Intro prose.",
  "----",
  "+++* Capture Spell (replaces Scribe Scroll) (item creation)",
  "**Prerequisites:** Caster level 1st.",
  "Create scrolls.",
  "+++* Craft Rituals (item creation)",
  "**Benefit:** You may research [[[rituals]]].",
  "+++* Craft Spell Engine (replaces Craft Wand) (item creation)",
  "**Table: Wand Pricing**",
  "||~ Caster Level ||~ Price (gp) ||",
  "|| 2 (base wand) || 1,000 ||",
  "+++* Forge Charm (replaces Forge Ring) (item creation)",
  "**Table: Charm Bonuses**",
  "||~ Charm ||~ Required Base Sphere ||",
  "|| AC bonus (other) || Various^^1^^ ||",
  "^^**1:** Luck bonuses use Fate as a base sphere.^^",
  "+++* Prepare Consumable",
  "**Benefit:** Create consumables for one sphere.",
  "+++* Smith Magical Weapons and Armor (replaces Craft Magical Arms or Armor) (item creation)",
  "Table: Magical Weapon and Armor Pricing",
  "||~ Weapon Bonus ||~ Base Price (gp) ||",
  "|| +1 || 2,000 ||",
  "**Table: Weapons Special Qualities**",
  "||~ Weapon Special Quality ||~ Cost ||~ Sphere ||",
  "|| Adaptive || +1 bonus || Creation ||",
  "**Table: Armor Special Qualities**",
  "||~ Armor/Shield Special Quality ||~ Cost ||~ Sphere ||",
  "|| Benevolent || +1 bonus || War ||",
  "++++* Versatile Crafter",
  "**Benefit:** Bypass missing sphere.",
  "++++* Wand Charger",
  "**Benefit:** Recharge a wand.",
].join("\n");

const PROTOKINESIS_FIXTURE = [
  "title:Old Protokinesis Feats",
  "Intro prose.",
  "----",
  "++* Class Features",
  "||~ Class ||~ Class Feature ||",
  "|| Alchemist || Discovery ||",
  "----",
  "++* Feats",
  "++++* Aggressive Mind Limb (combat, Protokinesis) [Apoc]",
  "**Benefit:** Attack with mind limb.",
  "++++* Counterweight (Protokinesis)",
  "**Benefit:** Stand on thin surfaces.",
  "++++* Equal and Opposite (combat, Protokinesis) [Apoc]",
  "**Benefit:** Opposed bull rush.",
  "++++* Improved Force Shield (combat, Protokinesis) [Apoc]",
  "**Benefit:** Shield bonus increases to +3.",
  "++++* Kinetic Juggler (Protokinesis) [Apoc]",
  "**Benefit:** Float weapon.",
  "++++* Poltergeist’s Fingers (Protokinesis) [Apoc]",
  "**Benefit:** Steal maneuver.",
  "++++* Remote Jostle (Combat, Protokinesis) [Apoc]",
  "**Benefit:** Batter foe.",
  "++++* Telekinetic Fist (Combat, Protokinesis) [Apoc]",
  "**Benefit:** Reach +5 ft.",
  "++++* Telekinetic Trigger (Protokinesis) [Apoc]",
  "**Benefit:** Activate held items.",
].join("\n");

const TECHNOMANCY_FIXTURE = [
  "+ New Casting Drawbacks",
  "++++ Exposed Matrix",
  "Visible matrix.",
  "----",
  "+ Feats",
  "++++ Artificer’s Healing (Dual Sphere)",
  "You restore “life” to your damaged devices",
  "**Prerequisites:** Life Sphere^^SOP^^, Technomancy Sphere",
  "",
  "**Benefit:** Heal damaged objects.",
  "++++ Harmonic Counter",
  "Miracles both magical and mechanical buckle before your might",
  "",
  "**Prerequisite:** Counterspell^^SoP^^",
  "",
  "**Benefit:** Counter technological equipment.",
  "++++ Heavy Wielding",
  "**Prerequisites:** Strength 15",
  "**Benefit:** Wield two-handed weapon one-handed.",
  "++++ Program Puppeteer (Dual Sphere)",
  "Your sprites enable you to manipulate artificial minds",
  "**Prerequisites:** Mind Sphere^^SOP^^, Technomancy Sphere",
  "",
  "**Benefit:** Affect sprite-hosted constructs.",
  "----",
  "+ Casting Traditions",
  "++++ Akashic",
  "Ignore tradition text.",
].join("\n");

describe("parse-old-sop-feats Wave 5C-2B-1 (racial, item creation, protokinesis, technomancy)", () => {
  it("strips race brackets on racial feats, maps tags, emits explicit edition, and blocks unknown brackets", () => {
    const parsed = parseOldSopRacialFeats(RACIAL_FIXTURE, {
      linkResolver: stubLinkResolver,
      usopMeta: new Map([["alraun-nose", { sphere: "nature" }]]),
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.feats).toHaveLength(3);

    const byId = featMapById(parsed.feats);
    const adrenaline = getFeat(byId, "abundant-adrenaline");
    expect(adrenaline).toMatchObject({
      name: "Abundant Adrenaline",
      bookSlug: "players-guide-to-skybourne",
      folder: "racial",
      tags: ["combat", "racial"],
    });
    expect(adrenaline.name).not.toContain("[");

    const adrenalineMd = renderFeatMarkdown(adrenaline);
    expect(adrenalineMd).toContain('edition: "original"');
    expect(adrenalineMd).not.toContain("system:");
    expect(adrenalineMd).not.toContain("[Construct]");

    const alraunNose = getFeat(byId, "alraun-nose");
    expect(alraunNose).toMatchObject({
      name: "Alraun Nose",
      sphere: "nature",
      tags: ["racial"],
    });

    const badBracket = parseOldSopRacialFeats(
      "++++* Mystery Feat (Racial) [UnknownRace]\n**Benefit:** Nope.",
      { linkResolver: stubLinkResolver, usopMeta: new Map() },
    );
    expect(hasBlockingIssues(badBracket)).toBe(true);
    expect(badBracket.unknownSourceKeys).toHaveLength(1);
  });

  it("parses +++* and ++++* item creation feats, preserves replaces clauses, tables, footnotes, and routing", () => {
    const parsed = parseOldSopItemCreationFeats(ITEM_CREATION_FIXTURE, {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.feats).toHaveLength(8);

    const byId = featMapById(parsed.feats);

    const capture = getFeat(byId, "capture-spell");
    expect(capture).toMatchObject({
      name: "Capture Spell",
      bookSlug: "spheres-of-power",
      folder: "item-creation",
      tags: ["item-creation"],
    });
    expect(capture.body.startsWith("*Replaces Scribe Scroll.*\n\n")).toBe(true);
    const captureMd = renderFeatMarkdown(capture);
    expect(captureMd).not.toContain("edition:");
    expect(captureMd).not.toContain("system:");

    expect(getFeat(byId, "craft-rituals").body).toContain(
      "[rituals](@power:article:rituals)",
    );

    const engine = getFeat(byId, "craft-spell-engine");
    expect(engine.body).toContain("*Replaces Craft Wand.*");
    expect(engine.body).toContain(
      "| Caster Level | Price (gp) |\n| --- | --- |\n| 2 (base wand) | 1,000 |",
    );

    const charm = getFeat(byId, "forge-charm");
    expect(charm.body).toContain("*Replaces Forge Ring.*");
    expect(charm.body).toContain("| AC bonus (other) | Various (1) |");
    expect(charm.body).toContain("**1:** Luck bonuses use Fate");
    expect(charm.body).not.toContain("^^");
    expect(charm.body).not.toContain("||");

    const smith = getFeat(byId, "smith-magical-weapons-and-armor");
    expect(smith.name).toBe("Smith Magical Weapons and Armor");
    expect(smith.body).toContain("*Replaces Craft Magical Arms or Armor.*");
    expect(smith.body).toContain("| Adaptive | +1 bonus | Creation |");
    expect(smith.body).toContain("| Benevolent | +1 bonus | War |");

    expect(getFeat(byId, "prepare-consumable")).toMatchObject({
      folder: "item-creation",
      tags: [],
    });
    expect(getFeat(byId, "versatile-crafter")).toMatchObject({
      folder: "item-creation",
      tags: ["item-creation"],
    });
    expect(getFeat(byId, "wand-charger")).toMatchObject({
      folder: "general",
      tags: ["general"],
    });
  });

  it("splits protokinesis feats between telekinetics-handbook and spheres-apocrypha-protokinesis-feats while skipping 7 reused Apoc feats", () => {
    const parsed = parseOldSopProtokinesisFeats(PROTOKINESIS_FIXTURE, {
      linkResolver: stubLinkResolver,
      usopMeta: new Map(),
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.skippedByCitation).toBe(7);
    expect(parsed.feats).toHaveLength(2);

    const byId = featMapById(parsed.feats);
    const counterweight = getFeat(byId, "counterweight");
    expect(counterweight).toMatchObject({
      bookSlug: "telekinetics-handbook",
      folder: "protokinesis",
      tags: ["protokinesis"],
    });
    expect(renderFeatMarkdown(counterweight)).not.toContain("edition:");

    const improved = getFeat(byId, "improved-force-shield");
    expect(improved).toMatchObject({
      bookSlug: "spheres-apocrypha-protokinesis-feats",
      folder: "protokinesis",
      sphere: "telekinesis",
      tags: ["combat", "protokinesis"],
    });
    const improvedMd = renderFeatMarkdown(improved);
    expect(improvedMd).toContain('edition: "original"');
    expect(improvedMd).toContain("sphere: telekinesis");
    expect(improvedMd).not.toContain("system:");

    const unmappedApoc = parseOldSopProtokinesisFeats(
      "++* Feats\n++++* Mystery Kinetic (Protokinesis) [Apoc]\n**Benefit:** Nope.",
      { linkResolver: stubLinkResolver, usopMeta: new Map() },
    );
    expect(hasBlockingIssues(unmappedApoc)).toBe(true);
    expect(unmappedApoc.unknownSourceKeys).toHaveLength(1);
  });

  it("parses technomancy feats, disambiguates harmonic-counter-technomancy, and strips SOP/SoP superscripts", () => {
    const parsed = parseOldSopTechnomancyFeats(TECHNOMANCY_FIXTURE, {
      linkResolver: stubLinkResolver,
    });
    expect(hasBlockingIssues(parsed)).toBe(false);
    expect(parsed.feats).toHaveLength(4);

    const byId = featMapById(parsed.feats);

    const healing = getFeat(byId, "artificers-healing");
    expect(healing).toMatchObject({
      name: "Artificer's Healing",
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      folder: "technomancy",
      sphere: "technomancy",
      dualSphere: "life",
      tags: [],
    });
    expect(healing.body).toContain(
      "**Prerequisites:** Life Sphere, Technomancy Sphere",
    );
    expect(healing.body).not.toContain("^^");
    expect(renderFeatMarkdown(healing)).not.toContain("edition:");

    const harmonic = getFeat(byId, "harmonic-counter-technomancy");
    expect(harmonic).toMatchObject({
      id: "harmonic-counter-technomancy",
      name: "Harmonic Counter",
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      folder: "counterspell",
      tags: ["counterspell"],
    });
    expect(harmonic.body).toContain("**Prerequisite:** Counterspell");
    expect(harmonic.body).not.toContain("^^");

    expect(getFeat(byId, "heavy-wielding")).toMatchObject({
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      folder: "general",
      tags: ["general"],
    });

    const puppeteer = getFeat(byId, "program-puppeteer");
    expect(puppeteer).toMatchObject({
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      folder: "technomancy",
      sphere: "technomancy",
      dualSphere: "mind",
      tags: [],
    });
    expect(puppeteer.body).toContain(
      "**Prerequisites:** Mind Sphere, Technomancy Sphere",
    );
  });

  it("runs combined Wave 5C-2B-1 batch and enforces two-phase CLI write safety", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "old-sop-wave5c2b1-"));
    try {
      const archiveDir = path.join(tmpDir, "archive");
      const outDir = path.join(tmpDir, "content");
      fs.mkdirSync(archiveDir, { recursive: true });
      fs.writeFileSync(
        path.join(archiveDir, "old-racial-feats.txt"),
        RACIAL_FIXTURE,
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-item-creation-feats.txt"),
        ITEM_CREATION_FIXTURE,
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-protokinesis-feats.txt"),
        PROTOKINESIS_FIXTURE,
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-technomancy.txt"),
        TECHNOMANCY_FIXTURE,
      );

      const batch = parseOldSopWave5c2b1(archiveDir, {
        linkResolver: stubLinkResolver,
        usopMeta: new Map(),
      });
      expect(hasBlockingIssues(batch)).toBe(false);
      expect(batch.feats).toHaveLength(17);
      expect(batch.skippedByCitation).toBe(7);

      // Corrupt one file -> --wave5c2b1 --write must abort with 0 files written.
      fs.writeFileSync(
        path.join(archiveDir, "old-racial-feats.txt"),
        `${RACIAL_FIXTURE}\n++++* Bad Race (Racial) [Martian]\n**Benefit:** Bad.`,
      );
      const failed = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--wave5c2b1",
          "--archive",
          archiveDir,
          "--out",
          outDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(failed.status).not.toBe(0);
      expect(fs.existsSync(outDir)).toBe(false);

      // Restore valid archive -> --wave5c2b1 --write succeeds and emits expected paths.
      fs.writeFileSync(
        path.join(archiveDir, "old-racial-feats.txt"),
        RACIAL_FIXTURE,
      );
      const passed = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          "--wave5c2b1",
          "--archive",
          archiveDir,
          "--out",
          outDir,
          "--write",
        ],
        { encoding: "utf8" },
      );
      expect(passed.status).toBe(0);
      expect(
        fs.existsSync(
          buildFeatFilePath(outDir, {
            id: "harmonic-counter-technomancy",
            folder: "counterspell",
            bookSlug: "arcforge-campaign-setting-spheres-of-influence",
          }),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          buildFeatFilePath(outDir, {
            id: "improved-force-shield",
            folder: "protokinesis",
            bookSlug: "spheres-apocrypha-protokinesis-feats",
          }),
        ),
      ).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
