import type { BoonEntry, DrawbackEntry, TraditionEntry } from "@/spheres/types";

type DrawbackTabAnchor = "general-drawbacks" | "sphere-specific-drawbacks";
type TraditionTabAnchor = "standard-traditions" | "custom-traditions";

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

/** Deferred heading anchor on `/power/casting-traditions/` for a drawback. */
export function drawbackTabAnchor(
  entry: Pick<DrawbackEntry, "drawbackKind">,
): DrawbackTabAnchor {
  return entry.drawbackKind === "general"
    ? "general-drawbacks"
    : "sphere-specific-drawbacks";
}

/** Human-readable category label for a drawback kind. */
export function drawbackCategoryLabel(
  entry: Pick<DrawbackEntry, "drawbackKind">,
): string {
  return DRAWBACK_KIND_LABELS[entry.drawbackKind];
}

/** Deferred heading anchor on `/power/casting-traditions/` for a tradition. */
export function traditionTabAnchor(
  entry: Pick<TraditionEntry, "traditionKind">,
): TraditionTabAnchor {
  return entry.traditionKind === "standard"
    ? "standard-traditions"
    : "custom-traditions";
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

function capitalizeLabel(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

/** Build display metadata rows for a casting tradition card or detail page. */
export function buildTraditionMetadata(
  tradition: Pick<TraditionEntry, "magicType" | "cam">,
  includeMagicType = false,
): Record<string, string> {
  return {
    ...(includeMagicType && tradition.magicType
      ? { "Magic Type": capitalizeLabel(tradition.magicType) }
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
    ...(drawback.buyoff ? { Buyoff: capitalizeLabel(drawback.buyoff) } : {}),
    ...(drawback.repeat?.max && drawback.repeat.max > 1
      ? { "Max Repeat": String(drawback.repeat.max) }
      : {}),
  };
}

type RefLink = { name: string; href: string };

/** Resolve entry IDs against a `{ name, href }` index, preserving unknown IDs as plain labels. */
export function resolveEntryRefLinks(
  refs: readonly { id: string }[] | undefined,
  index: ReadonlyMap<string, RefLink>,
): { name: string; href?: string }[] {
  return (refs ?? []).map((ref) => {
    const target = index.get(ref.id);
    return target ? { name: target.name, href: target.href } : { name: ref.id };
  });
}

/** Build clickable Drawbacks / Sphere Drawbacks / Boons lists for a casting tradition. */
export function buildTraditionDetailEntryLists(
  tradition: Pick<TraditionEntry, "drawbacks" | "sphereDrawbacks" | "boons">,
  drawbackRefs: ReadonlyMap<string, RefLink>,
  boonRefs: ReadonlyMap<string, RefLink>,
): { label: string; items: { name: string; href?: string }[] }[] {
  const sections: [string, { name: string; href?: string }[]][] = [
    ["Drawbacks", resolveEntryRefLinks(tradition.drawbacks, drawbackRefs)],
    [
      "Sphere Drawbacks",
      resolveEntryRefLinks(tradition.sphereDrawbacks, drawbackRefs),
    ],
    ["Boons", resolveEntryRefLinks(tradition.boons, boonRefs)],
  ];
  return sections
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}
