import {
  BONUS_PRICING_TRACKS,
  getBonusPricingTooltip,
  hasBonusEquivalentPrice,
} from "@spheres-wiki/pf1e/lib/magicItemBonusPricing";
import { describe, expect, it } from "vitest";

describe("hasBonusEquivalentPrice", () => {
  it("matches simple and compound bonus-equivalent prices case-insensitively", () => {
    for (const price of [
      "+1 bonus",
      "+1 Bonus",
      "+2 bonus",
      "+3 bonus",
      "+4 bonus",
      "+2 bonus (melee weapon) or +3 bonus (ranged weapon or ammunition)",
      "+1 bonus (normal), +3 bonus (greater)",
      "+3 bonus (+4 for firearms)",
    ]) {
      expect(hasBonusEquivalentPrice(price), price).toBe(true);
    }
  });

  it("excludes flat gp prices, non-bonus strings, and undefined", () => {
    for (const price of [
      "+1,000 gp",
      "+18,000 gp",
      "2,000 gp",
      "500 gp",
      "Artifact",
      "varies",
      "",
      undefined,
    ]) {
      expect(hasBonusEquivalentPrice(price), String(price)).toBe(false);
    }
  });
});

describe("getBonusPricingTooltip", () => {
  it("exposes all four pricing tracks", () => {
    expect(Object.keys(BONUS_PRICING_TRACKS)).toEqual([
      "weapon",
      "implement",
      "armor",
      "card-sleeve",
    ]);
  });

  it("builds two-column +1..+10 tables for weapon, implement, armor, and card-sleeve", () => {
    const weapon = getBonusPricingTooltip({
      category: "weapon-special-ability",
      price: "+3 bonus (+4 for firearms)",
    });
    expect(weapon).toMatchObject({
      key: "bonus-weapon",
      title: "Weapon Bonus Pricing",
      ariaLabel: "Weapon Bonus Pricing table",
    });
    expect(weapon?.text).toBe(
      [
        "Adds to total effective bonus (min +1 base, max +10):",
        "+1: 2,000 gp · +6: 72,000 gp",
        "+2: 8,000 gp · +7: 98,000 gp",
        "+3: 18,000 gp · +8: 128,000 gp",
        "+4: 32,000 gp · +9: 162,000 gp",
        "+5: 50,000 gp · +10: 200,000 gp",
      ].join("\n"),
    );

    expect(
      getBonusPricingTooltip({ category: "weapon", price: "+1 bonus" }),
    ).toEqual(weapon);

    const implement = getBonusPricingTooltip({
      category: "implement-special-ability",
      price: "+1 Bonus",
    });
    expect(implement).toMatchObject({
      key: "bonus-implement",
      title: "Implement Bonus Pricing",
    });
    expect(implement?.text).toContain("+1: 2,000 gp · +6: 72,000 gp");
    expect(implement?.text).toContain("+5: 50,000 gp · +10: 200,000 gp");
    expect(
      getBonusPricingTooltip({ category: "implement", price: "+2 bonus" }),
    ).toEqual(implement);

    const armor = getBonusPricingTooltip({
      category: "armor-special-ability",
      price: "+2 bonus",
    });
    expect(armor).toMatchObject({
      key: "bonus-armor",
      title: "Armor & Shield Bonus Pricing",
    });
    expect(armor?.text).toContain("+1: 1,000 gp · +6: 36,000 gp");
    expect(armor?.text).toContain("+5: 25,000 gp · +10: 100,000 gp");
    expect(
      getBonusPricingTooltip({ category: "armor", price: "+1 bonus" }),
    ).toEqual(armor);

    const cardSleeve = getBonusPricingTooltip({
      category: "card-sleeve",
      price: "+1 Bonus",
    });
    expect(cardSleeve).toMatchObject({
      key: "bonus-card-sleeve",
      title: "Card Sleeve Bonus Pricing",
    });
    expect(cardSleeve?.text).toContain("+1: 500 gp · +6: 18,000 gp");
    expect(cardSleeve?.text).toContain("+5: 12,500 gp · +10: 50,000 gp");
  });

  it("returns undefined for flat gp add-ons and categories without bonus tracks", () => {
    expect(
      getBonusPricingTooltip({
        category: "weapon-special-ability",
        price: "+1,000 gp",
      }),
    ).toBeUndefined();
    expect(
      getBonusPricingTooltip({
        category: "marvelous-item",
        price: "+1 bonus",
      }),
    ).toBeUndefined();
    expect(
      getBonusPricingTooltip({
        category: "charm",
        price: "2,000 gp",
      }),
    ).toBeUndefined();
  });
});
