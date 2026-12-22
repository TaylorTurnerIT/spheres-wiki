import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyArchivePage } from "../../../scripts/converter/core/classifier.mjs";
import { resolveArchiveLocations } from "../../../scripts/converter/core/cli.mjs";
import { loadBookLexicon } from "../../../scripts/converter/core/lexicon.mjs";
import { buildRepoLinkResolver } from "../../../scripts/converter/core/markup.mjs";
import { runConversionPipeline } from "../../../scripts/converter/core/pipeline.mjs";
import {
  parseMagicItemPriceValue,
  parseMagicItemsPage,
  VALID_MAGIC_ITEM_CATEGORIES,
} from "../../../scripts/converter/parsers/magicItems.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const { archiveDir: ARCHIVE_DIR } = resolveArchiveLocations();
const hasArchive = fs.existsSync(ARCHIVE_DIR);

describe("converter/parsers/magicItems", () => {
  const lexicon = loadBookLexicon(CONTENT_DIR);
  const linkResolver = buildRepoLinkResolver(CONTENT_DIR);

  it("extracts magic item statblocks, preserves Spell Points 3, and keeps rules prose in articles", () => {
    const raw = [
      "title:Wands",
      "[[toc]]",
      "Wands use the spell trigger activation method.",
      "",
      "+ Wiki Items",
      "++++ Talisman of the Ancestor's Will [Wiki]",
      "**Aura** moderate Enhancement; **CL** 8th",
      "**Slot** none; **Price** 16,000 gp **Weight** 2 lbs.",
      "**Range** 45 feet **Spell Points** 3",
      "**Description**",
      "As the Talisman of the Ancestor's Might, but with Mental Enhancement (enhance).",
      "**Construction Requirements**",
      "Craft Wand, Enhancement sphere; **Cost** 8,000 gp",
    ].join("\n");

    const cls = classifyArchivePage({ slug: "wands", rawText: raw, lexicon });
    const parsed = parseMagicItemsPage({
      slug: "wands",
      rawText: raw,
      classification: cls,
      lexicon,
      linkResolver,
    });

    expect(parsed.quarantined).toEqual([]);
    const wand = parsed.items.find(
      (i) => i.frontmatter.id === "talisman-of-the-ancestors-will",
    );
    expect(wand).toBeDefined();
    expect(wand?.relPath).toBe(
      "spheres-of-power-wiki/power/magic-items/wand/talisman-of-the-ancestors-will.md",
    );
    expect(wand?.frontmatter).toMatchObject({
      category: "wand",
      slot: "none",
      price: "16,000 gp",
      priceValue: 16000,
      casterLevel: "8th",
      aura: "moderate Enhancement",
      weight: "2 lbs",
      sourceArticle: "wands",
      tags: ["wiki-item"],
    });
    expect(wand?.frontmatter.system).toBeUndefined();
    expect(wand?.meta?.spellPoints).toBe("3");
    expect(wand?.body).toContain("**Spell Points** 3");
    expect(wand?.body).not.toContain("**SP** 1");

    const article = parsed.items.find(
      (i) => i.relPath === "ultimate-spheres-of-power/power/articles/wands.md",
    );
    expect(article).toBeDefined();
    expect(article?.body).toContain(
      "Wands use the spell trigger activation method.",
    );

    const pipe = runConversionPipeline(parsed.items, { write: false });
    expect(pipe.errors).toEqual([]);
    for (const p of pipe.planned) {
      expect(p.artifacts).toEqual([]);
      expect(p.diff?.recall).toBe(1);
    }
  });

  it("parses GP/SP/CP prices and detects special-ability categories cleanly", () => {
    expect(parseMagicItemPriceValue("16,000 gp")).toBe(16000);
    expect(parseMagicItemPriceValue("50 gp (minor), 200 gp (superior)")).toBe(
      50,
    );
    expect(parseMagicItemPriceValue("5 sp")).toBe(0.5);
    expect(parseMagicItemPriceValue("+1 bonus")).toBeUndefined();

    const armorRaw = [
      "title:Armor",
      "[[tabview]]",
      "[[tab Ultimate]]",
      "+ Armor and Shield Special Abilities",
      "+++ Defending Shield [CoP]",
      "**Aura** faint Protection; **CL** 5th; **Price** +1 bonus",
      "**Construction Requirements**",
      "Smith Magical Weapons and Armor; **Cost** +1 bonus",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include sop-template]]",
    ].join("\n");

    const parsed = parseMagicItemsPage({
      slug: "armor",
      rawText: armorRaw,
      classification: classifyArchivePage({
        slug: "armor",
        rawText: armorRaw,
        lexicon,
      }),
      lexicon,
      linkResolver,
    });
    expect(parsed.items).toHaveLength(1);
    const item = parsed.items[0];
    expect(
      VALID_MAGIC_ITEM_CATEGORIES.has(String(item.frontmatter.category)),
    ).toBe(true);
    expect(item.frontmatter.category).toBe("armor-special-ability");
    expect(item.relPath).toBe(
      "ultimate-spheres-of-power/power/magic-items/armor-special-ability/defending-shield.md",
    );
    expect(item.frontmatter.tags).toEqual(["special-ability"]);
  });

  it.skipIf(!hasArchive)(
    "converts golden archive magic-item pages (wands, compounds) with 0 errors and exact Spell Points 3",
    () => {
      const items = ["wands", "compounds"].flatMap((slug) => {
        const rawText = fs.readFileSync(
          path.join(ARCHIVE_DIR, `${slug}.txt`),
          "utf8",
        );
        const cls = classifyArchivePage({ slug, rawText, lexicon });
        return parseMagicItemsPage({
          slug,
          rawText,
          classification: cls,
          lexicon,
          linkResolver,
        }).items;
      });

      const pipe = runConversionPipeline(items, { write: false });
      expect(pipe.errors).toEqual([]);
      const talisman = pipe.planned.find(
        (p) => p.frontmatter.id === "talisman-of-the-ancestors-will",
      );
      expect(talisman?.body).toContain("**Spell Points** 3");
      expect(talisman?.body).not.toContain("**SP** 1");
      for (const p of pipe.planned) {
        expect(p.artifacts).toEqual([]);
        expect(p.diff?.recall).toBeGreaterThanOrEqual(0.99);
      }
    },
  );
});
