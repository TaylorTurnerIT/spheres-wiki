import type { BrowseDetailTooltip } from "@spheres-wiki/core/lib/browseColumns";
import type { Pf1eMagicItemEntry as MagicItemEntry } from "@/pf1e/types";

type BonusPricingTrackKey = "weapon" | "implement" | "armor" | "card-sleeve";

type BonusPricingTrack = {
  key: BonusPricingTrackKey;
  title: string;
  multiplier: number;
  note: string;
  categories: readonly string[];
};

const BONUS_PRICE_RE = /\+\d+\s+bonus\b/i;
const DEFAULT_NOTE = "Adds to total effective bonus (min +1 base, max +10):";

function buildTrack(
  key: BonusPricingTrackKey,
  title: string,
  multiplier: number,
  categories: readonly string[],
  note = DEFAULT_NOTE,
): BonusPricingTrack {
  return { key, title, multiplier, note, categories };
}

export const BONUS_PRICING_TRACKS: Record<
  BonusPricingTrackKey,
  BonusPricingTrack
> = {
  weapon: buildTrack("weapon", "Weapon Bonus Pricing", 2000, [
    "weapon-special-ability",
    "weapon",
  ]),
  implement: buildTrack("implement", "Implement Bonus Pricing", 2000, [
    "implement-special-ability",
    "implement",
  ]),
  armor: buildTrack("armor", "Armor & Shield Bonus Pricing", 1000, [
    "armor-special-ability",
    "armor",
  ]),
  "card-sleeve": buildTrack("card-sleeve", "Card Sleeve Bonus Pricing", 500, [
    "card-sleeve",
  ]),
};

function formatGp(amount: number): string {
  return `${amount.toLocaleString("en-US")} gp`;
}

function formatBonusPricingText(track: BonusPricingTrack): string {
  const lines = [track.note];
  for (let bonus = 1; bonus <= 5; bonus += 1) {
    const high = bonus + 5;
    const left = `+${bonus}: ${formatGp(track.multiplier * bonus * bonus)}`;
    const right = `+${high}: ${formatGp(track.multiplier * high * high)}`;
    lines.push(`${left} · ${right}`);
  }
  return lines.join("\n");
}

const TOOLTIP_BY_CATEGORY = new Map<string, BrowseDetailTooltip>();

for (const track of Object.values(BONUS_PRICING_TRACKS)) {
  const tooltip: BrowseDetailTooltip = {
    key: `bonus-${track.key}`,
    title: track.title,
    text: formatBonusPricingText(track),
    ariaLabel: `${track.title} table`,
  };
  for (const category of track.categories) {
    TOOLTIP_BY_CATEGORY.set(category, tooltip);
  }
}

/** True when a magic item's price uses a bonus-equivalent modifier (`+1 bonus`, etc.). */
export function hasBonusEquivalentPrice(price: string | undefined): boolean {
  return typeof price === "string" && BONUS_PRICE_RE.test(price);
}

/**
 * Returns the bonus-equivalent pricing table tooltip for an item when its
 * price is expressed as a `+* bonus` and its category has a pricing track.
 */
export function getBonusPricingTooltip(
  item: Pick<MagicItemEntry, "category" | "price">,
): BrowseDetailTooltip | undefined {
  if (!hasBonusEquivalentPrice(item.price)) return undefined;
  return TOOLTIP_BY_CATEGORY.get(item.category);
}
