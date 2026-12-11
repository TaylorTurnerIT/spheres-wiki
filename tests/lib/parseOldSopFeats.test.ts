import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildFeatFilePath,
  cleanFeatBody,
  hasBlockingIssues,
  parseFeatHeading,
  parseOldSopSphereFocusedFeats,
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
