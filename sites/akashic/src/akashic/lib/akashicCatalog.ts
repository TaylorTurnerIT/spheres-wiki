import type {
  CoreBookMeta,
  CoreTagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { resolveEntryStore } from "@/akashic/entryStore";
import { CHAKRA_SLOTS } from "@/config/site";

export interface AkashicVeilEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  slots: string[];
  classes: string[];
  descriptors: string[];
  veilKind: string;
  veilSet?: string;
  savingThrow?: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicClassEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  hitDie?: number;
  alignment?: string;
  startingWealth?: string;
  skillRanks?: number;
  maxLevel?: number;
  isPrestige?: boolean;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicArchetypeEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  className: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicFeatEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  category?: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicManeuverEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  discipline: string;
  level: number;
  maneuverKind: string;
  initiationAction?: string;
  range?: string;
  target?: string;
  duration?: string;
  requires?: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicInvestitureEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  requires?: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicMagicItemEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  category: string;
  price?: string;
  slot?: string;
  casterLevel?: string;
  aura?: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicArticleEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export interface AkashicConstellationEntry {
  id: string;
  name: string;
  system: string;
  sourceBook: string;
  cosmology?: string;
  forms: string[];
  alignment?: string;
  tags: string[];
  summary?: string;
  body?: string;
}

export const VEIL_KIND_LABELS: Readonly<Record<string, string>> = {
  standard: "Standard",
  trinity: "Trinity",
  lunar: "Lunar",
  title: "Title",
  brand: "Brand",
  storm: "Storm",
  dao: "Dao",
  minor: "Minor",
  enhanced: "Enhanced",
};

const CLASS_VEIL_ALIASES: Readonly<Record<string, readonly string[]>> = {
  vizier: ["Vizier"],
  daevic: ["Daevic"],
  guru: ["Guru"],
  rajah: ["Rajah"],
  zodiac: ["Lunar", "Zodiac"],
  eclipse: ["Eclipse"],
  nexus: ["Nexus"],
  radiant: ["Radiant"],
  "black-templar": ["Black Templar"],
  amplifier: ["Amplifier"],
  "stormbound-original": ["Stormbound"],
  "helmsman-original": ["Helmsman"],
  weaver: ["Weaver"],
  crux: ["Crux"],
};

const SLOT_LABEL_MAP = new Map<string, string>(
  CHAKRA_SLOTS.map((slot) => [slot.id, slot.label]),
);

const SLOT_ORDER_MAP = new Map<string, number>(
  CHAKRA_SLOTS.map((slot, index) => [slot.id, index]),
);

export function formatSlotLabel(slotId: string): string {
  return SLOT_LABEL_MAP.get(slotId) ?? capitalizeLabel(slotId);
}

export function capitalizeLabel(value: string): string {
  return value
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function sortByName<T extends { name: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function buildAkashicTagMap(
  books: ReadonlyMap<string, CoreBookMeta>,
): Map<string, CoreTagEntry> {
  const map = new Map<string, CoreTagEntry>();
  const addTag = (id: string, label: string, priority: number, desc = "") => {
    map.set(id, {
      id,
      type: "tag",
      label,
      description: desc,
      priority,
      sourceBook: books.has("akashic-mysteries")
        ? "akashic-mysteries"
        : "__built-in__",
    });
  };
  for (const [kind, label] of Object.entries(VEIL_KIND_LABELS)) {
    addTag(kind, label, 10, `${label} veil tradition.`);
  }
  for (const [idx, slot] of CHAKRA_SLOTS.entries()) {
    addTag(slot.id, slot.label, 20 + idx, slot.description);
  }
  addTag("feat", "Feat", 5, "Akashic or essence-interacting feat.");
  addTag("akashic", "Akashic", 6, "Feat with the Akashic descriptor.");
  addTag("combat", "Combat", 7, "Combat feat.");
  addTag("psionic", "Psionic", 8, "Psionic feat.");
  addTag("maneuver", "Maneuver", 5, "Martial maneuver.");
  addTag("radiant-dawn", "Radiant Dawn", 6, "Radiant Dawn martial discipline.");
  addTag("strike", "Strike", 10, "Offensive maneuver.");
  addTag("boost", "Boost", 11, "Swift-action enhancement maneuver.");
  addTag("counter", "Counter", 12, "Immediate-action defensive maneuver.");
  addTag("stance", "Stance", 13, "Continuous martial stance.");
  addTag("investiture", "Investiture", 5, "Settlement kingdom investiture.");
  addTag("kingdom", "Kingdom", 6, "Kingdom-building option.");
  addTag("magic-item", "Magic Item", 5, "Akashic magic item or property.");
  addTag("weapons", "Weapon Property", 10, "Weapon special ability.");
  addTag("wondrous-item", "Wondrous Item", 11, "Akashic wondrous item.");
  addTag("archetype", "Archetype", 5, "Class archetype.");
  addTag("constellation", "Constellation", 5, "Zodiac constellation.");
  return map;
}

export async function loadAkashicCatalog() {
  const store = await resolveEntryStore();
  const veils = sortByName([
    ...store.of("veil").values(),
  ] as unknown as AkashicVeilEntry[]);
  const classes = sortByName([
    ...store.of("class").values(),
  ] as unknown as AkashicClassEntry[]);
  const archetypes = sortByName([
    ...store.of("archetype").values(),
  ] as unknown as AkashicArchetypeEntry[]);
  const feats = sortByName([
    ...store.of("feat").values(),
  ] as unknown as AkashicFeatEntry[]);
  const maneuvers = [
    ...store.of("maneuver").values(),
  ] as unknown as AkashicManeuverEntry[];
  const investitures = sortByName([
    ...store.of("investiture").values(),
  ] as unknown as AkashicInvestitureEntry[]);
  const magicItems = sortByName([
    ...store.of("magic-item").values(),
  ] as unknown as AkashicMagicItemEntry[]);
  const articles = sortByName([
    ...store.of("article").values(),
  ] as unknown as AkashicArticleEntry[]);
  const constellations = sortByName([
    ...store.of("constellation").values(),
  ] as unknown as AkashicConstellationEntry[]);

  const slotCounts: Record<string, number> = {};
  for (const slot of CHAKRA_SLOTS) slotCounts[slot.id] = 0;
  for (const veil of veils) {
    for (const slotId of veil.slots) {
      slotCounts[slotId] = (slotCounts[slotId] ?? 0) + 1;
    }
  }

  const tagMap = buildAkashicTagMap(store.books);
  return {
    store,
    books: store.books,
    tagMap,
    veils,
    classes,
    archetypes,
    feats,
    maneuvers,
    investitures,
    magicItems,
    articles,
    constellations,
    slotCounts,
  };
}

export function getVeilsForClass(
  veils: readonly AkashicVeilEntry[],
  classId: string,
): AkashicVeilEntry[] {
  const aliases = new Set(
    (CLASS_VEIL_ALIASES[classId] ?? [capitalizeLabel(classId)]).map((c) =>
      c.toLowerCase(),
    ),
  );
  return sortByName(
    veils.filter((veil) =>
      veil.classes.some((cls) => aliases.has(cls.toLowerCase())),
    ),
  );
}

export function groupVeilsBySlot(
  veils: readonly AkashicVeilEntry[],
): Array<{ slotId: string; label: string; veils: AkashicVeilEntry[] }> {
  const groups = new Map<string, AkashicVeilEntry[]>();
  for (const veil of veils) {
    const slotIds = veil.slots.length > 0 ? veil.slots : ["minor"];
    for (const slotId of slotIds) {
      const list = groups.get(slotId) ?? [];
      list.push(veil);
      groups.set(slotId, list);
    }
  }
  return [...groups.entries()]
    .sort(
      ([a], [b]) =>
        (SLOT_ORDER_MAP.get(a) ?? 99) - (SLOT_ORDER_MAP.get(b) ?? 99) ||
        a.localeCompare(b),
    )
    .map(([slotId, list]) => ({
      slotId,
      label: formatSlotLabel(slotId),
      veils: sortByName(list),
    }));
}

export function groupVeilsBySet(
  veils: readonly AkashicVeilEntry[],
): Array<{ setName: string; id: string; veils: AkashicVeilEntry[] }> {
  const groups = new Map<string, AkashicVeilEntry[]>();
  for (const veil of veils) {
    if (!veil.veilSet) continue;
    const list = groups.get(veil.veilSet) ?? [];
    list.push(veil);
    groups.set(veil.veilSet, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([setName, list]) => ({
      setName,
      id: setName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, ""),
      veils: sortByName(list),
    }));
}

export function buildVeilMetadata(
  veil: AkashicVeilEntry,
): Record<string, string> {
  const meta: Record<string, string> = {};
  if (veil.slots.length > 0) {
    meta.Slots = veil.slots.map(formatSlotLabel).join(", ");
  }
  if (veil.classes.length > 0) {
    meta.Classes = veil.classes.join(", ");
  }
  if (veil.descriptors.length > 0) {
    meta.Descriptors = veil.descriptors.join(", ");
  }
  if (veil.savingThrow) {
    meta["Saving Throw"] = veil.savingThrow;
  }
  meta.Kind = VEIL_KIND_LABELS[veil.veilKind] ?? capitalizeLabel(veil.veilKind);
  if (veil.veilSet) {
    meta["Veil Set"] = veil.veilSet;
  }
  return meta;
}

export function buildVeilTagIds(veil: AkashicVeilEntry): string[] {
  const tags = [veil.veilKind, ...veil.slots];
  return [...new Set(tags)];
}

export function getBookTitle(
  books: ReadonlyMap<string, CoreBookMeta>,
  slug: string,
): string | null {
  return books.get(slug)?.title ?? null;
}

export function articleHref(article: { id: string; system: string }): string {
  if (article.id === "veilweaving-rules") return "/rules/";
  return `/rules/${article.id}/`;
}

export function classNameToId(className: string): string | null {
  const slug = className
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug === "lunar") return "zodiac";
  if (slug in CLASS_VEIL_ALIASES) return slug;
  return null;
}
