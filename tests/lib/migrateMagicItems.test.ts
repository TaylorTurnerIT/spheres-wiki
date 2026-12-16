import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAGIC_ITEM_CATEGORIES } from "@/spheres/lib/magicItemCategories";
import {
  buildMigrationPlan,
  classifyHeading,
  executeMigrationPlan,
  extractCitationKey,
  extractHeadingPrice,
  extractMagicItemSummary,
  extractStatblock,
  inferSectionSlot,
  normalizeItemName,
  parseArticleMarkdown,
  parsePriceValue,
  renderMagicItemMarkdown,
  resolveItemIdentity,
  slugifyItemName,
  VALID_CATEGORIES,
  WAVE2A_ARTICLES,
  WAVE2B_ARTICLES,
} from "../../scripts/migrate-magic-items.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("migrate-magic-items registry alignment", () => {
  it("matches MAGIC_ITEM_CATEGORIES in src/lib/magicItemCategories.ts", () => {
    const registrySlugs = new Set(MAGIC_ITEM_CATEGORIES.map((c) => c.slug));
    expect(VALID_CATEGORIES).toEqual(registrySlugs);
  });

  it("declares exactly the 15 Wave 2A and 9 Wave 2B source articles", () => {
    expect(WAVE2A_ARTICLES).toHaveLength(15);
    expect(WAVE2B_ARTICLES).toHaveLength(9);
  });
});

describe("heading classification", () => {
  const baseConfig = {
    itemDepth: 4,
    keepItems: ["Energy Sword"],
    keepWholeSections: [/^Enhancements for Spellbooks/i],
    keepSubheadings: [/^FAQ:/i, /^Item Variants$/i],
  };

  it("classifies section headings below itemDepth as section", () => {
    expect(
      classifyHeading(
        2,
        "New Weapons",
        { keepWholeSection: false, activeItem: null },
        baseConfig,
      ),
    ).toBe("section");
  });

  it("classifies item headings as extract unless listed in keepItems or keepWholeSection", () => {
    expect(
      classifyHeading(
        4,
        "Alfur Vendi",
        { keepWholeSection: false, activeItem: null },
        baseConfig,
      ),
    ).toBe("extract");
    expect(
      classifyHeading(
        4,
        "Energy Sword",
        { keepWholeSection: false, activeItem: null },
        baseConfig,
      ),
    ).toBe("keep");
    expect(
      classifyHeading(
        4,
        "Assembled",
        { keepWholeSection: true, activeItem: null },
        baseConfig,
      ),
    ).toBe("keep");
  });

  it("keeps item-specific subheadings nested in active items and keeps rules subheadings in article", () => {
    const active = { rawTitle: "Origami Charm" };
    expect(
      classifyHeading(
        5,
        "Origami Charm (CR 1/8)",
        { keepWholeSection: false, activeItem: active },
        baseConfig,
      ),
    ).toBe("nested-in-item");
    expect(
      classifyHeading(
        5,
        "FAQ: Is That Price Correct?",
        { keepWholeSection: false, activeItem: active },
        baseConfig,
      ),
    ).toBe("keep");
    expect(
      classifyHeading(
        5,
        "Item Variants",
        { keepWholeSection: false, activeItem: active },
        baseConfig,
      ),
    ).toBe("keep");
  });
});

describe("statblock extraction and priceValue parsing", () => {
  it("extracts standard bolded Aura, CL, Slot, Price, Weight, and Scaling", () => {
    const body = [
      "**Aura** faint Destruction; **CL** 3rd; **Scaling** wonder",
      "**Slot** belt; **Price** 2,400 gp; **Weight** 3 lbs.",
      "",
      "This bandolier holds explosive grenades.",
      "",
      "**Construction Requirements**",
      "Craft Apparatus, Destruction sphere; **Cost** 1,200 gp",
    ].join("\n");

    expect(extractStatblock(body)).toEqual({
      aura: "faint Destruction",
      casterLevel: "3rd",
      scaling: "wonder",
      slot: "belt",
      price: "2,400 gp",
      priceValue: 2400,
      weight: "3 lbs",
    });
  });

  it("extracts unbolded CL/ML statblocks like Life's Kiss", () => {
    const body = [
      "Price 3,750 gp; Slot none; CL/ML 10th; Aura strong Life or psychometabolism; Addiction Severe; DC 21; Duration 24 hours",
      "Life’s Kiss is an unusual stimulant.",
      "Cost 1,875 gp; Feats Craft Stimulant*; Spells/Powers Life sphere",
    ].join("\n");

    expect(extractStatblock(body)).toEqual({
      price: "3,750 gp",
      priceValue: 3750,
      slot: "none",
      casterLevel: "10th",
      aura: "strong Life or psychometabolism",
    });
  });

  it("extracts bottom special-ability Cost/Price and omits priceValue on +N bonus", () => {
    const body = [
      "This special ability can be placed on implements.",
      "",
      "**Aura** moderate Protection; **CL** 10th; Craft Implement Of Power, Protection sphere; **Cost** +3 bonus",
    ].join("\n");

    expect(extractStatblock(body, { isSpecialAbility: true })).toEqual({
      aura: "moderate Protection",
      casterLevel: "10th",
      price: "+3 bonus",
    });
  });

  it("handles em-dash separators, Caster Level spelling, and bold colons", () => {
    const body = [
      "**Aura** faint Life — **Caster Level** 5th",
      "**Price:** 2650 gp — **Weight** 1/10 lbs.",
    ].join("\n");

    expect(extractStatblock(body)).toEqual({
      aura: "faint Life",
      casterLevel: "5th",
      price: "2650 gp",
      priceValue: 2650,
      weight: "1/10 lbs",
    });
  });

  it("parses numeric priceValue and omits non-numeric, bonus-only, varies, and none", () => {
    expect(parsePriceValue("2,000 gp")).toBe(2000);
    expect(parsePriceValue("+9,150 gp")).toBe(9150);
    expect(parsePriceValue("200 gp (Weapon), 100 gp (Armor/Shield)")).toBe(100);
    expect(
      parsePriceValue("Small 2,000 gp, Medium 4,000 gp, Large 8,000 gp"),
    ).toBe(2000);
    expect(parsePriceValue("4,000 (+2), 16,000 (+4), 36,000 (+6)")).toBe(4000);
    expect(parsePriceValue("27,500 gp (per pair)")).toBe(27500);
    expect(parsePriceValue("6,000 (for a pair) gp")).toBe(6000);

    expect(parsePriceValue("+1 bonus")).toBeUndefined();
    expect(parsePriceValue("+2 (+3 ranged)")).toBeUndefined();
    expect(parsePriceValue("none")).toBeUndefined();
    expect(parsePriceValue("varies")).toBeUndefined();
    expect(parsePriceValue("see below")).toBeUndefined();
    expect(parsePriceValue("- gp")).toBeUndefined();
    expect(parsePriceValue("—")).toBeUndefined();
    expect(parsePriceValue("150 gp per pound")).toBeUndefined();
  });
});

describe("slug/name normalization, citation routing, and disambiguation", () => {
  it("normalizes slugs with NFKD diacritics, slashes, quotes, and stripped suffixes", () => {
    expect(slugifyItemName("Gáe Bulg [High. HB]")).toBe("gae-bulg");
    expect(slugifyItemName("Potion of Enlargement/Reduction")).toBe(
      "potion-of-enlargement-reduction",
    );
    expect(slugifyItemName("Focusing (armor only)")).toBe("focusing");
    expect(slugifyItemName("Gleam of Eternity (Minor Artifact)")).toBe(
      "gleam-of-eternity",
    );
    expect(slugifyItemName("Hallam’s Deterring Top (Deck Item)")).toBe(
      "hallams-deterring-top",
    );
  });

  it("normalizes display names while preserving capitalized qualifiers", () => {
    expect(normalizeItemName("Focusing (armor only)")).toBe(
      "Focusing (Armor only)",
    );
    expect(normalizeItemName("Reflective (shield only)")).toBe(
      "Reflective (Shield only)",
    );
    expect(normalizeItemName("Hallam’s Deterring Top (Deck Item)")).toBe(
      "Hallam's Deterring Top (Deck Item)",
    );
    expect(normalizeItemName("Eclipse Blade (Major Artifact) [Conq. HB]")).toBe(
      "Eclipse Blade",
    );
  });

  it("routes mixed-edition [Key] citations per edition, keeps shared High. HB items editionless, and keeps CoP/TS/MCS in USoP", () => {
    expect(extractCitationKey("Bloodsong [High. HB]")).toEqual({
      citationKey: "High. HB",
      titleWithoutCitation: "Bloodsong",
    });

    // Shared verbatim-identical Highlanders items remain edition-neutral.
    expect(
      resolveItemIdentity(
        "Bloodsong [High. HB]",
        "weapon-special-ability",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({
      id: "bloodsong",
      name: "Bloodsong",
      bookSlug: "highlanders-handbook",
      edition: undefined,
    });

    // Edition-specific Highlanders and Abjurers citations inherit original in Wave 2B.
    expect(
      resolveItemIdentity(
        "Sporran of Rations [High. HB]",
        "marvelous-item",
        "spheres-of-power",
        "original",
      ),
    ).toMatchObject({
      id: "sporran-of-rations",
      name: "Sporran of Rations",
      bookSlug: "highlanders-handbook",
      edition: "original",
    });

    expect(
      resolveItemIdentity(
        "Saving Stone [Abj. HB]",
        "compound",
        "spheres-of-power",
        "original",
      ),
    ).toMatchObject({
      id: "saving-stone",
      name: "Saving Stone",
      bookSlug: "abjurers-handbook",
      edition: "original",
    });

    expect(
      resolveItemIdentity(
        "Chaos Buffer [WM]",
        "armor-special-ability",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({
      id: "chaos-buffer",
      bookSlug: "wild-magic",
      edition: "ultimate",
    });

    expect(
      resolveItemIdentity(
        "Acceleration Dust [CoP]",
        "compound",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({
      id: "acceleration-dust",
      bookSlug: "ultimate-spheres-of-power",
      edition: undefined,
    });

    expect(
      resolveItemIdentity(
        "Basic Wand",
        "spell-engine",
        "spheres-of-power-wiki",
        "original",
      ),
    ).toMatchObject({
      id: "basic-wand",
      bookSlug: "spheres-of-power-wiki",
      edition: "original",
    });

    expect(
      resolveItemIdentity(
        "Mystery Item [UNKNOWN]",
        "marvelous-item",
        "ultimate-spheres-of-power",
      ),
    ).toHaveProperty("error");
  });

  it("applies intra-edition disambiguation for duplicate slugs across categories", () => {
    expect(
      resolveItemIdentity(
        "Attendant",
        "armor-special-ability",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({ id: "attendant-armor", name: "Attendant (Armor)" });

    expect(
      resolveItemIdentity(
        "Attendant",
        "implement-special-ability",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({
      id: "attendant-implement",
      name: "Attendant (Implement)",
    });

    expect(
      resolveItemIdentity(
        "Spell Storing",
        "weapon-special-ability",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({
      id: "spell-storing-weapon",
      name: "Spell Storing (Weapon)",
    });

    expect(
      resolveItemIdentity(
        "Seed Of Life [MCS]",
        "marvelous-item",
        "ultimate-spheres-of-power",
      ),
    ).toMatchObject({
      id: "seed-of-life-mythic",
      name: "Seed of Life (Mythic)",
    });
  });
});

describe("nested subsection retention, summary extraction, and idempotent trimming", () => {
  it("retains Origami Charm creature statblock inside item body and keeps rules in article", () => {
    const md = [
      "---",
      'id: "marvelous-items"',
      'name: "Marvelous Items"',
      "tags: []",
      "---",
      "",
      "## Note: Item Placement",
      "",
      "Items are separated by crafting feat.",
      "",
      "## New Marvelous Items",
      "",
      "#### Origami Charm",
      "",
      "**Aura** faint Creation; **CL** 3rd",
      "**Slot** none; **Price** 200 gp; **Weight** -",
      "",
      "This folded paper figure animates on command.",
      "",
      "##### Origami Charm (CR 1/8)",
      "",
      "XP 50",
      "N Diminutive construct",
      "",
      "---",
    ].join("\n");

    const config = {
      relPath: "ultimate-spheres-of-power/power/articles/marvelous-items.md",
      sourceArticle: "marvelous-items",
      defaultBook: "ultimate-spheres-of-power",
      system: "power",
      defaultCategory: "marvelous-item",
      itemDepth: 4,
    };

    const first = parseArticleMarkdown(md, config);
    expect(first.errors).toEqual([]);
    expect(first.items).toHaveLength(1);
    expect(first.items[0].body).toContain("##### Origami Charm (CR 1/8)");
    expect(first.items[0].body).toContain("N Diminutive construct");
    expect(first.items[0].summary).toBe(
      "This folded paper figure animates on command.",
    );
    expect(first.trimmedArticle).toContain("## Note: Item Placement");
    expect(first.trimmedArticle).not.toContain("## New Marvelous Items");
    expect(first.trimmedArticle).not.toContain("Origami Charm");

    // Idempotency: re-parsing trimmed article extracts 0 items and makes 0 edits.
    const second = parseArticleMarkdown(first.trimmedArticle, config);
    expect(second.items).toEqual([]);
    expect(second.trimmedArticle).toBe(first.trimmedArticle);
  });

  it("retains Summoning Orbs ##### Nth Level subsections inside each item body", () => {
    const md = [
      "---",
      'id: "summoning-orbs"',
      'name: "Summoning Orbs"',
      "tags: []",
      "---",
      "",
      "## Summoning Orbs (Scaling Magic Item)",
      "",
      "Summoning orbs are handheld spheres.",
      "",
      "### Summoning Orb - Primal Wolf",
      "",
      "**Price** 400 gp; **Slot** none; **CL** 2nd; **Weight** 1 lb.; **Aura** faint Conjuration; **Scaling** wonder.",
      "",
      "This orb smells faintly of pine.",
      "",
      "##### 4th Level",
      "",
      "1,600 gp: 1/day, conjure a primal wolf.",
      "",
      "##### 6th Level",
      "",
      "4,800 gp: The canine becomes a dire wolf.",
    ].join("\n");

    const config = {
      relPath: "__built-in__/power/articles/summoning-orbs.md",
      sourceArticle: "summoning-orbs",
      defaultBook: "__built-in__",
      system: "power",
      defaultCategory: "summoning-orb",
      itemDepth: 3,
      defaultTags: ["scaling"],
    };

    const parsed = parseArticleMarkdown(md, config);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].tags).toEqual(["scaling"]);
    expect(parsed.items[0].body).toContain("##### 4th Level");
    expect(parsed.items[0].body).toContain("##### 6th Level");
    expect(parsed.trimmedArticle).toContain(
      "## Summoning Orbs (Scaling Magic Item)",
    );
    expect(parsed.trimmedArticle).not.toContain("Primal Wolf");
  });

  it("extracts plain-text summary skipping statblock lines and flavor quotes", () => {
    const body = [
      "**Aura** strong Destruction; **CL** 20th",
      "**Slot** none; **Price** 690,975 gp; **Weight** 1.6 lbs.",
      "**SP** 10; **Range** as weapon",
      "",
      "“I said I wanted ALL the fire.”",
      "",
      "The **inferno blade** is a *+5 flaming burst* [greatsword](@power:article:weapons).",
    ].join("\n");

    expect(extractMagicItemSummary(body)).toBe(
      "The inferno blade is a +5 flaming burst greatsword.",
    );
  });

  it("renders valid frontmatter without system: and executes two-phase write idempotently", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "magic-items-test-"));
    tempDirs.push(tmpRoot);

    fs.mkdirSync(
      path.join(tmpRoot, "ultimate-spheres-of-power/power/articles"),
      { recursive: true },
    );
    fs.mkdirSync(path.join(tmpRoot, "__built-in__/tags"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, "ultimate-spheres-of-power/_book.yaml"),
      'title: "USoP"\nedition: "ultimate"\n',
    );
    fs.writeFileSync(
      path.join(tmpRoot, "__built-in__/_book.yaml"),
      'title: "Built-in"\n',
    );
    fs.writeFileSync(
      path.join(tmpRoot, "__built-in__/tags/wiki-item.md"),
      '---\nid: "wiki-item"\nlabel: "Wiki Item"\npriority: 5\ndescription: "Wiki"\n---\n',
    );
    fs.writeFileSync(
      path.join(tmpRoot, "ultimate-spheres-of-power/power/articles/wands.md"),
      [
        "---",
        'id: "wands"',
        'name: "Wands"',
        "tags: []",
        "---",
        "",
        "Wands use spell trigger activation.",
        "",
        "## Wiki Items",
        "",
        "Community wands.",
        "",
        "##### Basic Wand",
        "",
        "**Aura** faint any; **CL** 2nd",
        "**Slot** none; **Price** 1,000 gp; **Weight** 2 lbs.",
        "**Description**",
        "Basic Wands grant access to one sphere at CL 2.",
      ].join("\n"),
    );

    const cfg = WAVE2A_ARTICLES.find((a) => a.sourceArticle === "wands");
    const plan1 = buildMigrationPlan([cfg], tmpRoot);
    expect(plan1.errors).toEqual([]);
    expect(plan1.plannedItems).toHaveLength(1);
    const rendered = renderMagicItemMarkdown(plan1.plannedItems[0].item);
    expect(rendered).not.toMatch(/^system:/m);
    expect(rendered).toContain('tags: ["wiki-item"]');

    const res1 = executeMigrationPlan(plan1, { write: true });
    expect(res1).toEqual({
      ok: true,
      itemsChanged: 1,
      articlesChanged: 1,
      errors: [],
    });

    // Re-running dry-run after write must report 0 changes and 0 errors.
    const plan2 = buildMigrationPlan([cfg], tmpRoot);
    const res2 = executeMigrationPlan(plan2, { write: false });
    expect(res2).toEqual({
      ok: true,
      itemsChanged: 0,
      articlesChanged: 0,
      errors: [],
    });
  });
});

describe("Wave 2B Original Power statblocks, mixed depths, reuse, and intro preservation", () => {
  it("parses Original special-ability bottom lines, standalone bold Cost, Scaling lines, and heading prices", () => {
    expect(
      extractStatblock(
        "This armor resists projectiles.\n\nCraft Magic Arms and Armor, Protection sphere; Price +1 bonus",
        { isSpecialAbility: true },
      ),
    ).toEqual({ price: "+1 bonus" });

    expect(
      extractStatblock(
        "Wild magic buffer.\n\nFaint protection; CL 5th; Craft Magic Arms and Armor, Protection sphere; Cost +1,000 gp",
        { isSpecialAbility: true },
      ),
    ).toEqual({
      aura: "Faint protection",
      casterLevel: "5th",
      price: "+1,000 gp",
      priceValue: 1000,
    });

    expect(
      extractStatblock(
        "Crackling storm blade.\n\nConstruction Requirements: Craft Magic Arms and Armor, Weather sphere, Lightning Lord; Cost +2,500 gp, CL: 5th",
        { isSpecialAbility: true },
      ),
    ).toEqual({
      price: "+2,500 gp",
      priceValue: 2500,
      casterLevel: "5th",
    });

    expect(
      extractStatblock(
        "Shadow attacks.\n\nModerate Illusion or Moderate Dark CL: 8th; Price: +2 bonus (melee weapon) or +3 bonus (ranged weapon or ammunition)",
        { isSpecialAbility: true },
      ),
    ).toEqual({
      aura: "Moderate Illusion or Moderate Dark",
      casterLevel: "8th",
      price:
        "+2 bonus (melee weapon) or +3 bonus (ranged weapon or ammunition)",
    });

    expect(
      extractStatblock(
        "A dwarven warhammer.\n\n**Cost: 48,512 GP**\n\n**Construction Requirements**\nCraft Arms and Armor; **Cost** 24,256 GP",
      ),
    ).toEqual({
      price: "48,512 GP",
      priceValue: 48512,
    });

    expect(
      extractStatblock(
        "**Aura** faint Warp; **CL** 3rd;\n**Slot** Wrists; **Weight** 1 lbs.;\n**Scaling** Wonder; **Price** 3,600 gp",
      ),
    ).toEqual({
      aura: "faint Warp",
      casterLevel: "3rd",
      slot: "Wrists",
      weight: "1 lbs",
      scaling: "Wonder",
      price: "3,600 gp",
      priceValue: 3600,
    });

    expect(extractHeadingPrice("Shaded (7,500 gp)")).toBe("7,500 gp");
    expect(inferSectionSlot("Slotless")).toBe("none");
    expect(inferSectionSlot("Neck Slot")).toBe("neck");
    expect(inferSectionSlot("Major Artifacts")).toBeUndefined();
  });

  it("handles mixed heading depths, section tag inheritance, kept mundane armor, and heading prices", () => {
    const md = [
      "---",
      'id: "apparatuses"',
      'name: "Apparatuses"',
      "tags: []",
      "---",
      "",
      "General apparatus rules.",
      "",
      "##### Arcane Orrery",
      "",
      "**Aura** moderate Illusion; **CL** 10",
      "**Slot** none; **Price** 10,000 gp; **Weight** 5",
      "A small leather case.",
      "",
      "### Wiki Apparatuses",
      "",
      "Community apparatuses.",
      "",
      "##### Bangle of the Lamia",
      "",
      "**Price** 8,000 gp; **Slot** wrists; **CL** 2nd; **Aura** faint Alteration",
      "A cursed bangle.",
      "",
      "#### Metamagic Apparatuses",
      "",
      "Metamagic apparatuses grant 3/day metamagic.",
      "",
      "##### Aligned Metamagic Apparatus",
      "",
      "**Slot** none; **Price** 10,000 gp (lesser), 20,000 gp (normal); **Weight** 5 lbs.",
      "Choose an alignment component.",
    ].join("\n");

    const cfg = WAVE2B_ARTICLES.find((a) => a.sourceArticle === "apparatuses");
    const parsed = parseArticleMarkdown(md, cfg);
    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0]).toMatchObject({ id: "arcane-orrery", tags: [] });
    expect(parsed.items[1]).toMatchObject({
      id: "bangle-of-the-lamia",
      tags: ["wiki-item"],
    });
    expect(parsed.items[2]).toMatchObject({
      id: "aligned-metamagic-apparatus",
      tags: ["wiki-item"],
    });
    expect(parsed.trimmedArticle).toContain("### Wiki Apparatuses");
    expect(parsed.trimmedArticle).toContain("#### Metamagic Apparatuses");
    expect(parsed.trimmedArticle).toContain(
      "Metamagic apparatuses grant 3/day metamagic.",
    );
    expect(parsed.trimmedArticle).not.toContain("Aligned Metamagic Apparatus");
  });

  it("extracts Shaded (7,500 gp) price, keeps Dancing Scarves, and infers Major Artifact tags + slots", () => {
    const armorMd = [
      "---",
      'id: "armor"',
      'name: "Armor"',
      "tags: []",
      "---",
      "",
      "## New Armor",
      "",
      "##### Friendly Scarves",
      "",
      "**Aura** moderate enhancement; **CL** 6th; **Slot** armor; **Price** 18,300 gp",
      "Animated scarves.",
      "",
      "###### Dancing Scarves",
      "",
      "Light Armor",
      "**Cost** 150 GP; **Weight** 8 lbs.",
      "Colorful scarves.",
      "",
      "## New Armor and Shield Properties",
      "",
      "##### Shaded (7,500 gp)",
      "",
      "A set of shaded armor lines the wearer in gloom.",
    ].join("\n");

    const armorCfg = WAVE2B_ARTICLES.find((a) => a.sourceArticle === "armor");
    const armorParsed = parseArticleMarkdown(armorMd, armorCfg);
    expect(armorParsed.errors).toEqual([]);
    expect(armorParsed.items).toHaveLength(2);
    expect(armorParsed.items[0].body).not.toContain("Dancing Scarves");
    expect(armorParsed.items[1]).toMatchObject({
      id: "shaded",
      name: "Shaded",
      category: "armor-special-ability",
      tags: ["special-ability"],
      statblock: { price: "7,500 gp", priceValue: 7500 },
    });
    expect(armorParsed.trimmedArticle).toContain("###### Dancing Scarves");

    const marvelMd = [
      "---",
      'id: "marvelous-items"',
      'name: "Marvelous Items"',
      "tags: []",
      "---",
      "",
      "## Slotless",
      "",
      "##### Menhir",
      "",
      "Standing stones.",
      "",
      "## Major Artifacts",
      "",
      "##### Divine Notebook",
      "",
      "**Aura** overwhelming Creation; **CL** 22",
      "**Slot** none; **Weight** 8 lbs.",
      "An artist's sketchbook.",
    ].join("\n");

    const marvelCfg = WAVE2B_ARTICLES.find(
      (a) => a.sourceArticle === "marvelous-items",
    );
    const marvelParsed = parseArticleMarkdown(marvelMd, marvelCfg);
    expect(marvelParsed.errors).toEqual([]);
    expect(marvelParsed.items[0]).toMatchObject({
      id: "menhir",
      statblock: { slot: "none" },
      tags: [],
    });
    expect(marvelParsed.items[1]).toMatchObject({
      id: "divine-notebook",
      tags: ["artifact", "major-artifact"],
    });
  });

  it("preserves Card Sleeve Special Abilities intro and reuses shared Highlanders weapons across editions", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "magic-items-2b-"));
    tempDirs.push(tmpRoot);

    for (const [book, yaml] of [
      ["card-casting-3-volatile-variance", 'title: "CC3"\n'],
      ["ultimate-spheres-of-power", 'title: "USoP"\nedition: "ultimate"\n'],
      ["spheres-of-power", 'title: "SoP"\nedition: "original"\n'],
      ["highlanders-handbook", 'title: "Highlanders"\n'],
    ]) {
      fs.mkdirSync(path.join(tmpRoot, book, "power/articles"), {
        recursive: true,
      });
      fs.writeFileSync(path.join(tmpRoot, book, "_book.yaml"), yaml);
    }
    fs.mkdirSync(path.join(tmpRoot, "__built-in__/tags"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, "__built-in__/_book.yaml"),
      'title: "Built-in"\n',
    );
    for (const tag of ["special-ability", "scaling", "wiki-item"]) {
      fs.writeFileSync(
        path.join(tmpRoot, `__built-in__/tags/${tag}.md`),
        `---\nid: "${tag}"\nlabel: "${tag}"\npriority: 5\ndescription: "${tag}"\n---\n`,
      );
    }

    fs.writeFileSync(
      path.join(
        tmpRoot,
        "card-casting-3-volatile-variance/power/articles/card-sleeves.md",
      ),
      [
        "---",
        'id: "card-sleeves"',
        'name: "Card Sleeves"',
        "tags: []",
        "---",
        "",
        "### Card Sleeve Special Abilities",
        "",
        "The following abilities may only be applied to card sleeves",
        "",
        "#### Cycling",
        "",
        "Play a sleeved card.",
        "**Aura** moderate Mana; **CL** 6th; **Cost** +1 Bonus",
      ].join("\n"),
    );

    fs.writeFileSync(
      path.join(tmpRoot, "ultimate-spheres-of-power/power/articles/weapons.md"),
      [
        "---",
        'id: "weapons"',
        'name: "Weapons"',
        "tags: []",
        "---",
        "",
        "#### Eternal Blade [High. HB]",
        "",
        "**Price** 450 gp; **Slot** none; **CL** 3rd; **Aura** moderate Creation; **Scaling** prize",
        "The life of a highlander’s sword.",
      ].join("\n"),
    );

    fs.writeFileSync(
      path.join(tmpRoot, "spheres-of-power/power/articles/weapons.md"),
      [
        "---",
        'id: "weapons"',
        'name: "Weapons"',
        "tags: []",
        "---",
        "",
        "## Weapons",
        "",
        "#### Eternal Blade [High. HB]",
        "",
        "**Price** 450 gp; **Slot** none; **CL** 3rd; **Aura** moderate Creation; **Scaling** prize",
        "The life of a highlander's sword.",
        "",
        "## New Weapon Properties",
        "",
        "##### Arcing",
        "",
        "Bend ranged shots.",
        "Faint transmutation; CL: 5th; Craft Magical Arms and Armor; Price: +1 Bonus",
      ].join("\n"),
    );

    const configs = [
      WAVE2A_ARTICLES.find((a) => a.sourceArticle === "card-sleeves"),
      WAVE2A_ARTICLES.find((a) => a.sourceArticle === "weapons"),
      WAVE2B_ARTICLES.find((a) => a.sourceArticle === "weapons"),
    ];

    const plan = buildMigrationPlan(configs, tmpRoot);
    expect(plan.errors).toEqual([]);
    const res = executeMigrationPlan(plan, { write: true });
    expect(res.ok).toBe(true);

    // Card sleeves intro is preserved.
    const trimmedCardSleeves = fs.readFileSync(
      path.join(
        tmpRoot,
        "card-casting-3-volatile-variance/power/articles/card-sleeves.md",
      ),
      "utf8",
    );
    expect(trimmedCardSleeves).toContain("### Card Sleeve Special Abilities");
    expect(trimmedCardSleeves).toContain(
      "The following abilities may only be applied to card sleeves",
    );

    // Eternal Blade is written once as edition-neutral and trimmed from Original weapons.md.
    const eternalBlade = fs.readFileSync(
      path.join(
        tmpRoot,
        "highlanders-handbook/power/magic-items/weapon/eternal-blade.md",
      ),
      "utf8",
    );
    expect(eternalBlade).not.toMatch(/^edition:/m);
    const trimmedOrigWeapons = fs.readFileSync(
      path.join(tmpRoot, "spheres-of-power/power/articles/weapons.md"),
      "utf8",
    );
    expect(trimmedOrigWeapons).not.toContain("Eternal Blade");
    expect(trimmedOrigWeapons).not.toContain("Arcing");
  });
});
