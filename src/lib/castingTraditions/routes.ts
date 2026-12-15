import type { BoonEntry, DrawbackEntry, TraditionEntry } from "@/lib/types";

type DrawbackTabSlug = "general-drawbacks" | "sphere-drawbacks";
type TraditionTabSlug = "standard" | "custom";

const DRAWBACK_KIND_LABELS: Record<DrawbackEntry["drawbackKind"], string> = {
  general: "General Drawback",
  sphere: "Sphere-Specific Drawback",
  "dual-sphere": "Dual-Sphere Drawback",
};

const TRADITION_KIND_LABELS: Record<TraditionEntry["traditionKind"], string> = {
  standard: "Standard Tradition",
  custom: "Custom Tradition",
  card: "Card Tradition",
  variant: "Variant Tradition",
};

/** Canonical detail route path for a drawback entry. */
export function drawbackDetailPath(
  entry: Pick<DrawbackEntry, "system" | "id">,
): string {
  return `/${entry.system}/casting-traditions/drawbacks/${entry.id}/`;
}

/** Canonical detail route path for a boon entry. */
export function boonDetailPath(
  entry: Pick<BoonEntry, "system" | "id">,
): string {
  return `/${entry.system}/casting-traditions/boons/${entry.id}/`;
}

/** Canonical detail route path for a casting tradition entry. */
export function traditionDetailPath(
  entry: Pick<TraditionEntry, "system" | "id">,
): string {
  return `/${entry.system}/casting-traditions/traditions/${entry.id}/`;
}

/** Tab anchor slug on `/power/casting-traditions/` for a drawback. */
export function drawbackTabSlug(
  entry: Pick<DrawbackEntry, "drawbackKind">,
): DrawbackTabSlug {
  return entry.drawbackKind === "general"
    ? "general-drawbacks"
    : "sphere-drawbacks";
}

/** Human-readable category label for a drawback kind. */
export function drawbackCategoryLabel(
  entry: Pick<DrawbackEntry, "drawbackKind">,
): string {
  return DRAWBACK_KIND_LABELS[entry.drawbackKind];
}

/** Tab anchor slug on `/power/casting-traditions/` for a tradition. */
export function traditionTabSlug(
  entry: Pick<TraditionEntry, "traditionKind">,
): TraditionTabSlug {
  return entry.traditionKind === "standard" ? "standard" : "custom";
}

/** Human-readable category label for a tradition kind. */
export function traditionCategoryLabel(
  entry: Pick<TraditionEntry, "traditionKind">,
): string {
  return TRADITION_KIND_LABELS[entry.traditionKind];
}

/** Format a tradition's Casting Ability Modifier rule cleanly. */
export function formatTraditionCam(cam: TraditionEntry["cam"]): string {
  const abilities = cam.abilities.map((a) => a.toUpperCase()).join("/");
  return cam.mode === "fixed" ? abilities : `Choose: ${abilities}`;
}

/** Format a boon's slot cost cleanly. */
export function formatBoonCost(boonCost: number): string {
  return `${boonCost} slot${boonCost !== 1 ? "s" : ""}`;
}

/** Build display metadata rows for a casting tradition card or detail page. */
export function buildTraditionMetadata(
  tradition: Pick<TraditionEntry, "magicType" | "cam">,
  includeMagicType = false,
): Record<string, string> {
  return {
    ...(includeMagicType && tradition.magicType
      ? { "Magic Type": tradition.magicType }
      : {}),
    "Casting Ability Modifier": formatTraditionCam(tradition.cam),
  };
}

/** Build display metadata rows for a drawback detail page. */
export function buildDrawbackMetadata(
  drawback: Pick<DrawbackEntry, "drawbackKind" | "buyoff" | "repeat">,
): Record<string, string> {
  return {
    Type: drawbackCategoryLabel(drawback),
    ...(drawback.buyoff ? { Buyoff: drawback.buyoff } : {}),
    ...(drawback.repeat?.max && drawback.repeat.max > 1
      ? { "Max Repeat": String(drawback.repeat.max) }
      : {}),
  };
}

type RefLink = { name: string; href: string };

/** Build clickable Drawbacks / Sphere Drawbacks / Boons lists for one tradition detail page. */
export function buildTraditionDetailEntryLists(
  tradition: Pick<TraditionEntry, "drawbacks" | "sphereDrawbacks" | "boons">,
  drawbackRefs: ReadonlyMap<string, RefLink>,
  boonRefs: ReadonlyMap<string, RefLink>,
): { label: string; items: { name: string; href?: string }[] }[] {
  const resolve = (
    refs: { id: string }[] | undefined,
    index: ReadonlyMap<string, RefLink>,
  ) =>
    (refs ?? []).map((ref) => {
      const target = index.get(ref.id);
      return target
        ? { name: target.name, href: target.href }
        : { name: ref.id };
    });

  const sections: [string, { name: string; href?: string }[]][] = [
    ["Drawbacks", resolve(tradition.drawbacks, drawbackRefs)],
    ["Sphere Drawbacks", resolve(tradition.sphereDrawbacks, drawbackRefs)],
    ["Boons", resolve(tradition.boons, boonRefs)],
  ];
  return sections
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}
