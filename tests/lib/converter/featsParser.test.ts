import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import { parseFeatsPage } from "../../../scripts/converter/parsers/feats.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

describe("converter/parsers/feats", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it("preserves multi-paragraph benefits, prerequisites, tags, and skips cross-reference stubs", () => {
    const raw = [
      "title:Drawback Feats",
      "[[tabview]]",
      "[[tab Ultimate]]",
      "+ Drawback Feats",
      "+++ Spellbound Rebuke (Drawback) [DRS]",
      "^^**Source:** [https://www.drivethrurpg.com/en/product/574642/diamond-spheres-erudition-esoterica Diamond Spheres: Erudition & Esoterica]^^",
      "",
      "//The material that your magic is composed of is naturally volatile once destroyed.//",
      "",
      "**Prerequisites:** Substantial Magic drawback.",
      "",
      "**Benefit:** Whenever a magic object you have created is destroyed, it deals 1d6 damage.",
      "",
      "If the sphere effect affected an area, this damage is dealt to all creatures within 5 feet.",
      "",
      "**Normal:** Destroyed magic objects deal no damage.",
      "",
      "**Special:** You may take this feat only once.",
      "",
      "+++ Stub Pointer (Drawback)",
      "See the [[[proxy-feats | Proxy]]] section.",
      "[[/tab]]",
      "[[tab Original]]",
      "[[include old-drawback-feats]]",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include sop-template]]",
    ].join("\n");

    const cls = classifyArchivePage({
      slug: "drawback-feats",
      rawText: raw,
      lexicon,
    });
    const parsed = parseFeatsPage({
      slug: "drawback-feats",
      rawText: raw,
      classification: cls,
      lexicon,
      linkResolver,
    });

    expect(parsed.quarantined).toEqual([]);
    expect(parsed.items).toHaveLength(1);
    const feat = parsed.items[0];
    expect(feat.relPath).toBe(
      "diamond-spheres-erudition-and-esoterica/power/feats/drawback/spellbound-rebuke.md",
    );
    expect(feat.frontmatter.system).toBeUndefined();
    expect(feat.frontmatter.tags).toEqual(["drawback"]);
    expect(feat.meta?.prerequisites).toBe("Substantial Magic drawback.");
    expect(feat.body).toContain(
      "If the sphere effect affected an area, this damage is dealt to all creatures within 5 feet.",
    );
    expect(feat.body).toContain(
      "**Normal:** Destroyed magic objects deal no damage.",
    );
    expect(feat.body).toContain(
      "**Special:** You may take this feat only once.",
    );

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
    expect(pipe.planned[0].artifacts).toEqual([]);
    expect(pipe.planned[0].diff?.recall).toBe(1);
  });

  it("extracts dualSphere, sphere tags, bracket ability tags, and Might/Guile/Champions routing", () => {
    const dualRaw = [
      "title:Dual Sphere Feats",
      "[[include sop-template]]",
      "++++ Animate Tornado (Dual Sphere)",
      "**Prerequisites:** Enhancement sphere, Weather sphere, Animate Object, Tornado Lord.",
      "**Benefits:** You may animate a tornado.",
    ].join("\n");

    const dualRes = parseFeatsPage({
      slug: "dual-sphere-feats",
      rawText: dualRaw,
      classification: classifyArchivePage({
        slug: "dual-sphere-feats",
        rawText: dualRaw,
        lexicon,
      }),
      lexicon,
      linkResolver,
    });
    expect(dualRes.items).toHaveLength(1);
    expect(dualRes.items[0].frontmatter).toMatchObject({
      id: "animate-tornado",
      sphere: "enhancement",
      dualSphere: "weather",
    });

    const guileRaw = [
      "title:Operative Feats",
      "[[include sog-template]]",
      "+ ##4B0092|Operative Feats##",
      "++++ Nebulous Preparation [Plan]",
      "**Prerequisites:** Study sphere.",
      "**Benefit:** Prepare formulas quickly.",
    ].join("\n");
    const guileRes = parseFeatsPage({
      slug: "operative-feats",
      rawText: guileRaw,
      classification: classifyArchivePage({
        slug: "operative-feats",
        rawText: guileRaw,
        lexicon,
      }),
      lexicon,
      linkResolver,
    });
    expect(guileRes.items).toHaveLength(1);
    expect(guileRes.items[0].relPath).toBe(
      "spheres-of-guile/guile/feats/operative/nebulous-preparation.md",
    );
    expect(guileRes.items[0].frontmatter.tags).toEqual(["operative", "plan"]);
  });

  it("routes skybourne-feats racial entries to racial/ and strips Style without emitting skybourne/", () => {
    const raw = [
      "title:Skybourne Feats",
      "[[tabview]]",
      "[[tab Player's Guide to Skybourne]]",
      "**Source:** [https://www.drivethrurpg.com/en/product/173399/the-player-s-guide-to-skybourne The Player's Guide to Skybourne]",
      "++++ Alraun Nose (General, Racial)",
      "**Prerequisites:** Plant subtype.",
      "**Benefit:** Gain scent.",
      "++++ Tentacle Novice (Combat, Style)",
      "**Prerequisites:** Two tentacles.",
      "**Benefit:** Bonus to grapple.",
      "++++ Skyforge Crafter (Item Creation)",
      "**Prerequisites:** Caster level 3rd.",
      "**Benefit:** Craft skybourne items.",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");

    const parsed = parseFeatsPage({
      slug: "skybourne-feats",
      rawText: raw,
      classification: classifyArchivePage({
        slug: "skybourne-feats",
        rawText: raw,
        lexicon,
        contentDir: CONTENT_DIR,
      }),
      lexicon,
      contentDir: CONTENT_DIR,
      linkResolver,
    });

    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0].relPath).toBe(
      "players-guide-to-skybourne/power/feats/racial/alraun-nose.md",
    );
    expect(parsed.items[0].frontmatter.tags).toEqual(["general", "racial"]);
    expect(parsed.items[1].relPath).toBe(
      "players-guide-to-skybourne/power/feats/combat/tentacle-novice.md",
    );
    expect(parsed.items[1].frontmatter.tags).toEqual(["combat"]);
    expect(parsed.items[2].relPath).toBe(
      "players-guide-to-skybourne/power/feats/item-creation/skyforge-crafter.md",
    );
    expect(parsed.items[2].frontmatter.tags).toEqual(["item-creation"]);
  });

  it.skipIf(!hasArchive)(
    "converts golden archive feat pages (drawback-feats, chance-feats) with 0 errors and >=99% recall",
    () => {
      const items = ["drawback-feats", "chance-feats"].flatMap((slug) => {
        const rawText = fs.readFileSync(
          path.join(ARCHIVE_DIR, `${slug}.txt`),
          "utf8",
        );
        const cls = classifyArchivePage({ slug, rawText, lexicon });
        return parseFeatsPage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          linkResolver,
        }).items;
      });

      const pipe = runConversionPipeline(items, { write: false });
      expect(pipe.errors).toEqual([]);
      const rebuke = pipe.planned.find(
        (p) => p.frontmatter.id === "spellbound-rebuke",
      );
      expect(rebuke).toBeDefined();
      expect(rebuke?.body).toContain(
        "If the sphere effect affected an area, this damage is dealt to all creatures within 5 feet",
      );
      for (const item of pipe.planned) {
        expect(item.artifacts).toEqual([]);
        expect(item.diff?.recall).toBeGreaterThanOrEqual(0.99);
      }
    },
  );

  it("isolates mythic vs non-mythic categories, disambiguates colliding mythic IDs, and bolds Special/Normal", () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "spheres-feats-test-"),
    );
    try {
      const write = (rel: string, text: string) => {
        const fp = path.join(tmpDir, rel);
        fs.mkdirSync(path.dirname(fp), { recursive: true });
        fs.writeFileSync(fp, text, "utf8");
      };
      write("alienists-handbook/_book.yaml", 'title: "Alienist\'s Handbook"\n');
      write(
        "alienists-handbook/power/feats/mythic/dream-strike.md",
        '---\nid: "dream-strike"\nname: "Dream Strike"\n---\n',
      );
      write(
        "alienists-handbook/power/feats/general/mind-leap.md",
        '---\nid: "mind-leap"\nname: "Mind Leap"\n---\n',
      );
      const tmpLexicon = loadBookLexicon(tmpDir);
      const tmpResolver = buildRepoLinkResolver(tmpDir);

      const generalRaw = [
        "title:General Feats",
        "++++ Dream Strike [Alienist HB]",
        "**Prerequisites:** Caster level 5th.",
        "Normal: Takes a standard action.",
        "Special: Applies only in dreams.",
        "[[include sop-template]]",
      ].join("\n");
      const genRes = parseFeatsPage({
        slug: "general-feats",
        rawText: generalRaw,
        classification: classifyArchivePage({
          slug: "general-feats",
          rawText: generalRaw,
          lexicon: tmpLexicon,
        }),
        lexicon: tmpLexicon,
        contentDir: tmpDir,
        linkResolver: tmpResolver,
      });
      expect(genRes.items).toHaveLength(1);
      expect(genRes.items[0].relPath).toBe(
        "alienists-handbook/power/feats/general/dream-strike.md",
      );
      expect(genRes.items[0].frontmatter.tags).toEqual(["general"]);
      expect(genRes.items[0].body).toContain(
        "**Normal:** Takes a standard action.",
      );
      expect(genRes.items[0].body).toContain(
        "**Special:** Applies only in dreams.",
      );

      const mythicRes = parseFeatsPage({
        slug: "mythic-feats",
        rawText: [
          "title:Mythic Feats",
          "++++ Mind Leap (Mythic) [Alienist HB]",
          "**Benefit:** Teleport twice.",
        ].join("\n"),
        classification: {
          system: "power",
          edition: "ultimate",
          defaultBook: "ultimate-spheres-of-power",
        },
        lexicon: tmpLexicon,
        contentDir: tmpDir,
        linkResolver: tmpResolver,
      });
      expect(mythicRes.items).toHaveLength(1);
      expect(mythicRes.items[0].relPath).toBe(
        "alienists-handbook/power/feats/mythic/mind-leap-mythic.md",
      );
      expect(mythicRes.items[0].frontmatter.id).toBe("mind-leap-mythic");
      expect(mythicRes.items[0].frontmatter.tags).toEqual(["mythic"]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
