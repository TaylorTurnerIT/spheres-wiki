import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import { parseSpherePage } from "../../../scripts/converter/parsers/sphere.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

const GOLDEN_SPHERES = [
  "alchemy",
  "artifice",
  "barroom",
  "creation",
  "divination",
  "equipment-sphere",
  "faction",
  "technomancy",
  "warp",
];

function findById(
  items: Array<{
    relPath: string;
    frontmatter: Record<string, unknown>;
    body: string;
  }>,
  id: string,
  suffix?: string,
) {
  return items.find(
    (item) =>
      item.frontmatter.id === id && (!suffix || item.relPath.endsWith(suffix)),
  );
}

function assertGoldenPowerSpheres(
  all: Array<{
    relPath: string;
    frontmatter: Record<string, unknown>;
    body: string;
  }>,
  byPath: Map<
    string,
    { relPath: string; frontmatter: Record<string, unknown>; body: string }
  >,
) {
  const corp = findById(all, "corp-criadhach");
  expect(corp?.relPath).toBe(
    "diabolists-handbook/power/spheres/creation/talents/corp-criadhach.md",
  );
  expect(corp?.frontmatter.edition).toBeUndefined();
  expect(corp?.body).toContain("**Uncanny Reflection:");
  expect(corp?.body).toContain("| d% | Behavior |");

  const createGap = findById(all, "create-gap");
  expect(createGap?.body).toContain("**Addendum:**");

  const wildMagicWarp = findById(all, "wild-magic-warp");
  expect(wildMagicWarp?.relPath).toBe(
    "ultimate-spheres-of-power/power/articles/wild-magic-warp.md",
  );

  const techCompendium = byPath.get(
    "arcforge-players-compendium/power/spheres/technomancy/technomancy.md",
  );
  const techInfluence = byPath.get(
    "arcforge-campaign-setting-spheres-of-influence/power/spheres/technomancy/technomancy.md",
  );
  expect(techCompendium?.frontmatter.edition).toBe("ultimate");
  expect(techInfluence?.frontmatter.edition).toBeUndefined();
}

function assertGoldenSpheres(
  byPath: Map<
    string,
    { relPath: string; frontmatter: Record<string, unknown>; body: string }
  >,
) {
  const all = [...byPath.values()];

  const artifice = findById(all, "artifice", "/artifice.md");
  expect(artifice?.body).toContain("**Maintenance:**");

  const armorExpert = findById(all, "armor-expert");
  expect(armorExpert?.relPath).toBe(
    "highlanders-handbook/might/spheres/equipment/talents/armor-expert.md",
  );
  expect(armorExpert?.body).toContain("**Associated Feat:** Armor Focus.");

  const socialClout = findById(all, "social-clout");
  expect(socialClout?.body).toContain("| Up to 2 | Up to 200 (village) |");

  const warPaint = all.find(
    (item) =>
      item.relPath.includes("/alchemy/talents/") &&
      item.body.includes("**Normal:**"),
  );
  expect(warPaint).toBeDefined();

  assertGoldenPowerSpheres(all, byPath);
}

describe("converter/parsers/sphere — inline fixtures", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it("parses a mixed-edition Power sphere with base, basic, advanced, feats, and wild magic", () => {
    const raw = [
      "title:Sample Power",
      "[[tabview]]",
      "[[tab Ultimate]]",
      "You bend reality with ease. Additional overview rule prose.",
      "",
      "++ Warp Reality",
      "You gain a reality-bending action.",
      "",
      "++ Sample Power Talents",
      "++++ Instilled Twist [instill]",
      "Instill a twist.",
      "++++ Mass Twist [mass]",
      "Affect multiple creatures.",
      "",
      "++ Blast Talents",
      "++++ Fire Bolt (blast type) [range]",
      "Hurl fire at medium range.",
      "",
      "++ Advanced Sample Power Talents",
      "++++ Reality Break [DbH]",
      "**Prerequisites:** Sample Power sphere, caster level 10th.",
      "Break reality.",
      "",
      "+ Sample Power Feats",
      "++++ Dual Twist (Dual Sphere)",
      "**Prerequisites:** Sample Power sphere, Life sphere.",
      "**Benefit:** Combine twists with healing.",
      "",
      "+ Wild Magic",
      "||~ d100 ||~ Effect ||",
      "|| 1 || Gravity reverses for 1 round. ||",
      "[[/tab]]",
      "[[tab Original]]",
      "[[include old-sample-power]]",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include sop-template]]",
    ].join("\n");

    const parsed = parseSpherePage({
      slug: "sample-power",
      rawText: raw,
      classification: {
        category: "sphere",
        system: "power",
        edition: "ultimate",
        defaultBook: "ultimate-spheres-of-power",
      },
      lexicon,
      contentDir: CONTENT_DIR,
      linkResolver,
    });

    expect(parsed.skippedTabs).toEqual([
      { title: "Original", includeTarget: "old-sample-power" },
    ]);
    expect(parsed.quarantined).toEqual([]);

    const overview = findById(parsed.items, "sample-power", "/sample-power.md");
    expect(overview?.frontmatter.description).toBe(
      "You bend reality with ease.",
    );
    expect(overview?.frontmatter.system).toBeUndefined();
    expect(overview?.body).toContain("Additional overview rule prose.");
    expect(overview?.body).toContain("[Warp Reality]");
    expect(overview?.frontmatter.sectionDefinitions).toHaveLength(2);

    const base = findById(parsed.items, "warp-reality");
    expect(base?.frontmatter.tier).toBe("base");

    const fireBolt = findById(parsed.items, "fire-bolt");
    expect(fireBolt?.frontmatter.tags).toEqual(["blast-type", "range"]);

    const realityBreak = findById(parsed.items, "reality-break");
    expect(realityBreak?.relPath).toBe(
      "diabolists-handbook/power/spheres/sample-power/talents/reality-break.md",
    );
    expect(realityBreak?.frontmatter.tier).toBe("advanced");
    expect(realityBreak?.frontmatter.edition).toBeUndefined();

    const dualFeat = findById(parsed.items, "dual-twist");
    expect(dualFeat?.relPath).toBe(
      "ultimate-spheres-of-power/power/feats/sample-power/dual-twist.md",
    );
    expect(dualFeat?.frontmatter.dualSphere).toBe("life");
    expect(dualFeat?.frontmatter.sphere).toBe("sample-power");

    const wildMagic = findById(parsed.items, "wild-magic-sample-power");
    expect(wildMagic?.relPath).toBe(
      "ultimate-spheres-of-power/power/articles/wild-magic-sample-power.md",
    );
    expect(
      runConversionPipeline(parsed.items, { write: false }).errors,
    ).toEqual([]);
  });

  it("parses Might packages, DTRPG citations, multi-paren tags, requires, and tails", () => {
    const raw = [
      "title:Sample Might",
      "Training in Sample Might grants package mastery.",
      "",
      "+ Sample Might Packages",
      "++++ Alpha Package",
      "You gain alpha training. **Associated Feat:** Power Attack.",
      "",
      "+ Sample Might Talents",
      "++++ Toxic Brew (mutagen, toxin) [Apoc]",
      "^^**Source:** [https://www.drivethrurpg.com/product/285370/x Spheres Apocrypha: Alchemical Formulae]^^",
      "Create a potent toxin. **Normal:** Poisons take 1 minute.",
      "++++ Sand Step (requires dirt or sand) [strike]",
      "Step across sand. **Addendum:** Leaves no tracks.",
      "",
      "++++ Unresolved Talent [Apoc]",
      "Missing source line should quarantine.",
      "",
      "+ Legendary Talents",
      "++++ Titan Leap [shout]",
      "Jump across chasms.",
      "[[include som-template]]",
    ].join("\n");

    const parsed = parseSpherePage({
      slug: "sample-might",
      rawText: raw,
      classification: {
        category: "sphere",
        system: "might",
        edition: null,
        defaultBook: "spheres-of-might",
      },
      lexicon,
      contentDir: CONTENT_DIR,
      linkResolver,
    });

    expect(parsed.quarantined).toHaveLength(1);
    expect(parsed.quarantined[0].id).toBe("unresolved-talent");

    const alphaPkg = findById(parsed.items, "alpha-package");
    expect(alphaPkg?.frontmatter.tier).toBe("base");
    expect(alphaPkg?.frontmatter.tags).toContain("package");
    expect(alphaPkg?.body).toContain("**Associated Feat:** Power Attack.");

    const toxicBrew = findById(parsed.items, "toxic-brew");
    expect(toxicBrew?.relPath).toBe(
      "spheres-apocrypha-alchemical-formulae/might/spheres/sample-might/talents/toxic-brew.md",
    );
    expect(toxicBrew?.frontmatter.tags).toEqual(["mutagen", "toxin"]);
    expect(toxicBrew?.body).toContain("**Normal:** Poisons take 1 minute.");

    const sandStep = findById(parsed.items, "sand-step");
    expect(sandStep?.frontmatter.requires).toBe("dirt or sand");
    expect(sandStep?.body).toContain("*Requires dirt or sand.*");
    expect(sandStep?.body).toContain("**Addendum:** Leaves no tracks.");

    const titanLeap = findById(parsed.items, "titan-leap");
    expect(titanLeap?.frontmatter.tier).toBe("advanced");
    expect(titanLeap?.frontmatter.tags).toEqual(["shout"]);
    expect(
      runConversionPipeline(parsed.items, { write: false }).errors,
    ).toEqual([]);
  });

  it("parses Guile Maintenance rules, bracket tags, drawbacks, full tables, and multi-book tabs", () => {
    const raw = [
      "title:Sample Guile",
      "[[tabview]]",
      "[[tab Players Compendium]]",
      "^^**Source:** [https://www.drivethrurpg.com/en/product/519037/x Arcforge Players Compendium]^^",
      "Operatives plan carefully.",
      "++ Sample Guile Talent Types",
      "**Maintenance:** Maintain flourishes daily.",
      "++ Sample Guile Talents",
      "++++ Clever Plan [plan] [utility]",
      "^^**Wiki Note:** Kept note.^^",
      "||~ Ranks ||~ Bonus ||",
      "|| 1–2 || +1 ||",
      "|| 3–4 || +2 ||",
      "++++ Duplicate Stub",
      "++++ [[[Clever Plan]]]",
      "+ Drawbacks",
      "++++ Reckless Plan",
      "You cannot take 10.",
      "[[/tab]]",
      "[[tab Spheres of Influence]]",
      "^^**Source:** [https://www.drivethrurpg.com/product/271823/x Arcforge Campaign Setting: Spheres of Influence]^^",
      "Original edition Guile variant.",
      "++ Sample Guile Talents",
      "++++ Clever Plan [stance]",
      "Original stance plan.",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include sog-template]]",
    ].join("\n");

    const parsed = parseSpherePage({
      slug: "sample-guile",
      rawText: raw,
      classification: {
        category: "sphere",
        system: "guile",
        edition: null,
        defaultBook: "spheres-of-guile",
      },
      lexicon,
      contentDir: CONTENT_DIR,
      linkResolver,
    });

    const overview = parsed.items.find(
      (i) =>
        i.relPath ===
        "arcforge-players-compendium/guile/spheres/sample-guile/sample-guile.md",
    );
    expect(overview?.body).toContain(
      "**Maintenance:** Maintain flourishes daily.",
    );

    const cleverPlan = parsed.items.find(
      (i) =>
        i.relPath ===
        "arcforge-players-compendium/guile/spheres/sample-guile/talents/clever-plan.md",
    );
    expect(cleverPlan?.frontmatter.tags).toEqual(["plan", "utility"]);
    expect(cleverPlan?.body).toContain("**Wiki Note:** Kept note.");
    expect(cleverPlan?.body).toContain("| 1–2 | +1 |");

    const inflPlan = parsed.items.find(
      (i) =>
        i.relPath ===
        "arcforge-campaign-setting-spheres-of-influence/guile/spheres/sample-guile/talents/clever-plan.md",
    );
    expect(inflPlan).toBeDefined();
    expect(inflPlan?.frontmatter.edition).toBeUndefined();

    const drawback = findById(parsed.items, "reckless-plan");
    expect(drawback?.relPath).toBe(
      "arcforge-players-compendium/guile/casting-traditions/drawbacks/spheres/sample-guile/reckless-plan.md",
    );
    expect(
      runConversionPipeline(parsed.items, { write: false }).errors,
    ).toEqual([]);
  });

  it.skipIf(!hasArchive)(
    "converts golden tricky archive sphere pages with zero leaks and >=99% token recall",
    () => {
      const allItems = GOLDEN_SPHERES.flatMap((slug) => {
        const rawText = fs.readFileSync(
          path.join(ARCHIVE_DIR, `${slug}.txt`),
          "utf8",
        );
        const cls = classifyArchivePage({ slug, rawText, lexicon });
        expect(cls.category).toBe("sphere");
        return parseSpherePage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          contentDir: CONTENT_DIR,
          linkResolver,
        }).items;
      });

      const seenKeys = new Set<string>();
      const deduped = allItems.filter((item) => {
        const parts = item.relPath.split("/");
        const key = parts.includes("feats")
          ? `feat:${parts[0]}:${parts[1]}:${item.frontmatter.edition ?? ""}:${item.frontmatter.id}`
          : item.relPath;
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
        return true;
      });
      const result = runConversionPipeline(deduped, { write: false });
      expect(result.errors).toEqual([]);
      for (const item of result.planned) {
        expect(item.artifacts).toEqual([]);
        expect(item.diff?.recall).toBeGreaterThanOrEqual(0.99);
        expect(item.diff?.changedNegations).toEqual([]);
      }
      assertGoldenSpheres(new Map(result.planned.map((p) => [p.relPath, p])));
    },
  );

  it("routes delegating [Apoc] citations to a unique existing book on disk while still quarantining unported ones", () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "spheres-apoc-fallback-"),
    );
    try {
      const write = (rel: string, text: string) => {
        const fp = path.join(tmpDir, rel);
        fs.mkdirSync(path.dirname(fp), { recursive: true });
        fs.writeFileSync(fp, text, "utf8");
      };
      write("spheres-of-might/_book.yaml", 'title: "Spheres of Might"\n');
      write(
        "spheres-apocrypha-racial-martial-talents/_book.yaml",
        'title: "Spheres Apocrypha: Racial Martial Talents"\n',
      );
      write(
        "spheres-apocrypha-racial-martial-talents/might/spheres/open-hand/talents/aquatic-stalker.md",
        '---\nid: "aquatic-stalker"\nname: "Aquatic Stalker"\ntier: "basic"\ntags: []\n---\n\nOld text.\n',
      );
      const tmpLexicon = loadBookLexicon(tmpDir);
      const parsed = parseSpherePage({
        slug: "open-hand",
        rawText: [
          "title:Open Hand",
          "+ Open Hand Talents",
          "++++ Aquatic Stalker [Apoc]",
          "You may trip swimming creatures. **Associated Feat:** Sea Hunter.",
          "++++ Brand New Talent [Apoc]",
          "No file on disk should quarantine.",
          "[[include som-template]]",
        ].join("\n"),
        classification: {
          category: "sphere",
          system: "might",
          edition: null,
          defaultBook: "spheres-of-might",
        },
        lexicon: tmpLexicon,
        contentDir: tmpDir,
        linkResolver: buildRepoLinkResolver(tmpDir),
      });
      expect(parsed.quarantined).toHaveLength(1);
      expect(parsed.quarantined[0].id).toBe("brand-new-talent");
      const ported = findById(parsed.items, "aquatic-stalker");
      expect(ported?.relPath).toBe(
        "spheres-apocrypha-racial-martial-talents/might/spheres/open-hand/talents/aquatic-stalker.md",
      );
      expect(ported?.body).toContain("**Associated Feat:** Sea Hunter.");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("reuses existing feat category directories and preserves on-disk catalog tags on sphere cross-listings", () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "spheres-feat-dedup-"),
    );
    try {
      const write = (rel: string, text: string) => {
        const fp = path.join(tmpDir, rel);
        fs.mkdirSync(path.dirname(fp), { recursive: true });
        fs.writeFileSync(fp, text, "utf8");
      };
      write(
        "ultimate-spheres-of-power/_book.yaml",
        'title: "Ultimate Spheres of Power"\n',
      );
      write(
        "expanded-spheres-barons-lost-apocrypha/_book.yaml",
        'title: "Expanded Spheres: Baron\'s Lost Apocrypha"\n',
      );
      write(
        "diamond-spheres-erudition-and-esoterica/_book.yaml",
        'title: "Diamond Spheres: Erudition & Esoterica"\nbuyUrl: "https://www.drivethrurpg.com/en/product/574642/diamond-spheres-erudition-esoterica"\n',
      );
      write(
        "__built-in__/tags/admixture.md",
        "---\nid: admixture\nname: Admixture\n---\n",
      );
      write(
        "__built-in__/tags/general.md",
        "---\nid: general\nname: General\n---\n",
      );
      write(
        "expanded-spheres-barons-lost-apocrypha/power/feats/admixture/primal-admixture.md",
        "---\nid: primal-admixture\nname: Primal Admixture\nsphere: destruction\ntags:\n  - admixture\ntier: feat\n---\n\nExisting admixture feat.\n",
      );
      write(
        "diamond-spheres-erudition-and-esoterica/power/feats/nature/mage-of-spore-and-fungus.md",
        "---\nid: mage-of-spore-and-fungus\nname: Mage of Spore and Fungus\nsphere: nature\ntags:\n  - general\ntier: feat\n---\n\nExisting general feat.\n",
      );

      const tmpLexicon = loadBookLexicon(tmpDir);
      const parsed = parseSpherePage({
        slug: "nature-2",
        rawText: [
          "title:nature-2",
          "++ Feats",
          "++++ Primal Admixture (Admixture) [3PP]",
          "^^**Source:** Expanded Spheres: Baron's Lost Apocrypha^^",
          "**Prerequisites:** Destruction sphere (Admixture), Nature sphere.",
          "**Benefit:** Combine destructive blasts with geomancing.",
          "++++ Mage of Spore and Fungus [DRS]",
          "^^**Source:** [https://www.drivethrurpg.com/en/product/574642/diamond-spheres-erudition-esoterica Diamond Spheres: Erudition & Esoterica]^^",
          "**Prerequisites:** Nature sphere ((plant) package).",
          "**Benefit:** Use fungi in place of plants.",
          "++ Wild Magic",
          "||~ d% ||~ Effect ||",
          "|| 1-100 || Sprout flowers. ||",
          "[[include sop-template]]",
        ].join("\n"),
        classification: {
          category: "sphere",
          system: "power",
          edition: null,
          defaultBook: "ultimate-spheres-of-power",
        },
        lexicon: tmpLexicon,
        contentDir: tmpDir,
        linkResolver: buildRepoLinkResolver(tmpDir),
      });

      const primal = findById(parsed.items, "primal-admixture");
      expect(primal?.relPath).toBe(
        "expanded-spheres-barons-lost-apocrypha/power/feats/admixture/primal-admixture.md",
      );
      expect(primal?.frontmatter.sphere).toBe("destruction");
      expect(primal?.frontmatter.tags).toEqual(["admixture"]);

      const spore = findById(parsed.items, "mage-of-spore-and-fungus");
      expect(spore?.relPath).toBe(
        "diamond-spheres-erudition-and-esoterica/power/feats/nature/mage-of-spore-and-fungus.md",
      );
      expect(spore?.frontmatter.tags).toEqual(["general"]);

      const wildMagic = findById(parsed.items, "wild-magic-nature");
      expect(wildMagic?.frontmatter.name).toBe("Nature Wild Magic Table");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
