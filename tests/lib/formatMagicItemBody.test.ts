import { formatMagicItemBody } from "@spheres-wiki/pf1e/lib/formatMagicItemBody";
import { describe, expect, it } from "vitest";

describe("formatMagicItemBody", () => {
  it("keeps consecutive stat lines stacked with hard breaks and promotes Description / Construction Requirements", () => {
    const raw = [
      "**Aura** moderate Enhancement; **CL** 6th",
      "**Slot** none; **Price** 9,000 gp **Weight** 2 lbs.",
      "**Range** 40 feet **Spell Points** 3",
      "**Description**",
      "Lightening Wands are popular with construction crews.",
      "**Construction Requirements**",
      "Craft Wand, Enhancement sphere; **Cost** 4,500 gp",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "**Aura** moderate Enhancement; **CL** 6th  ",
        "**Slot** none; **Price** 9,000 gp **Weight** 2 lbs.  ",
        "**Range** 40 feet **Spell Points** 3",
        "",
        "### Description",
        "",
        "Lightening Wands are popular with construction crews.",
        "",
        "### Construction Requirements",
        "",
        "Craft Wand, Enhancement sphere; **Cost** 4,500 gp",
      ].join("\n"),
    );
  });

  it("separates inline statlines, prose paragraphs, and trailing Cost lines on stimulants", () => {
    const raw = [
      "**Price** 680 gp; **Slot** none; CL/ML 6th; **Aura** faint Mana; **Duration** 1 hour",
      "First paragraph of lore.",
      "Second paragraph of mechanics.",
      "**Cost** 340 gp; **Feats** Craft Stimulant*",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "**Price** 680 gp; **Slot** none; CL/ML 6th; **Aura** faint Mana; **Duration** 1 hour",
        "",
        "First paragraph of lore.",
        "",
        "Second paragraph of mechanics.",
        "",
        "**Cost** 340 gp; **Feats** Craft Stimulant*",
      ].join("\n"),
    );
  });

  it("separates unbolded stat/cost lines (e.g. lifes-kiss)", () => {
    const raw = [
      "Price 3,750 gp; Slot none; CL/ML 10th; Aura strong Life",
      "Life’s Kiss is an unusual stimulant.",
      "Cost 1,875 gp; Feats Craft Stimulant*",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "Price 3,750 gp; Slot none; CL/ML 10th; Aura strong Life",
        "",
        "Life’s Kiss is an unusual stimulant.",
        "",
        "Cost 1,875 gp; Feats Craft Stimulant*",
      ].join("\n"),
    );
  });

  it("separates footnotes after Construction Requirements", () => {
    const raw = [
      "**Construction Requirements**",
      "Craft Marvelous Item, favored element class feature; **Cost** 1,000 gp",
      "<sup>For information on power charms, see Steelforge.</sup>",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "### Construction Requirements",
        "",
        "Craft Marvelous Item, favored element class feature; **Cost** 1,000 gp",
        "",
        "<sup>For information on power charms, see Steelforge.</sup>",
      ].join("\n"),
    );
  });

  it("formats creature statblocks with hard breaks inside sections and blank lines between sections", () => {
    const raw = [
      "**Primal Bear**",
      "N Medium animal (extraplanar)",
      "**Init** +2; **Perception** +0",
      "",
      "**Defense**",
      "**AC** 16, **touch** 12, **flat-footed** 14 (+2 Dex, +4 natural)",
      "**hp** 30 (4d10+8)",
      "**Fort** +6, **Ref** +6, **Will** +1",
      "",
      "**Martial**",
      "**Tradition** None; **PAM** Wis",
      "**Wrestling Sphere** - **DC** 12, **Talents** Powerslam",
      " . powerslam (attack of opportunity action)",
      " . snag +6 touch (swift action)",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "**Primal Bear**  ",
        "N Medium animal (extraplanar)  ",
        "**Init** +2; **Perception** +0",
        "",
        "**Defense**  ",
        "**AC** 16, **touch** 12, **flat-footed** 14 (+2 Dex, +4 natural)  ",
        "**hp** 30 (4d10+8)  ",
        "**Fort** +6, **Ref** +6, **Will** +1",
        "",
        "**Martial**  ",
        "**Tradition** None; **PAM** Wis  ",
        "**Wrestling Sphere** - **DC** 12, **Talents** Powerslam  ",
        ". powerslam (attack of opportunity action)  ",
        ". snag +6 touch (swift action)",
      ].join("\n"),
    );
  });

  it("keeps Special Abilities lines stacked with hard breaks inside the section", () => {
    const raw = [
      "**Special Abilities**",
      "**Altered Size** Companion changes size by one category",
      "**Evasion (Ex)** No damage on successful Reflex save.",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "**Special Abilities**  ",
        "**Altered Size** Companion changes size by one category  ",
        "**Evasion (Ex)** No damage on successful Reflex save.",
      ].join("\n"),
    );
  });

  it("promotes Construction, Destruction, and Resonance headings and strips trailing source", () => {
    const raw = [
      "**Construction**",
      "Craft Wondrous Item; **Cost** 500 gp",
      "**Destruction**",
      "Drop into Mount Doom.",
      "*Source: Core Rulebook*",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(
      [
        "### Construction",
        "",
        "Craft Wondrous Item; **Cost** 500 gp",
        "",
        "### Destruction",
        "",
        "Drop into Mount Doom.",
      ].join("\n"),
    );
  });

  it("preserves markdown tables and lists without breaking rows", () => {
    const raw = [
      "| d20 | Result |",
      "| --- | --- |",
      "| 1 | Effect |",
      "",
      "- first item",
      "- second item",
    ].join("\n");

    expect(formatMagicItemBody(raw)).toBe(raw);
  });

  it("is idempotent across repeated passes", () => {
    const raw = [
      "**Aura** faint Protection; **CL** 5th",
      "**Slot** none; **Price** 2,500 gp; **Weight** 0.1 lbs.",
      "**Description**",
      "This gemstone glows faintly.",
      "**Construction Requirements**",
      "Distill Compound, Protection sphere; **Cost** 1,250 gp",
    ].join("\n");

    const once = formatMagicItemBody(raw);
    expect(formatMagicItemBody(once)).toBe(once);
  });
});
