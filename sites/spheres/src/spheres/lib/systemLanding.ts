import { systemIdKey } from "@spheres-wiki/core/lib/systems";
import { getCanonicalFeatCategory } from "@spheres-wiki/pf1e/lib/featCategories";
import { SYSTEMS, type SystemConfig } from "@/config/site";
import { getArticleHref } from "@/spheres/lib/articleRoutes";
import {
  classifyChildCardProvenance,
  classifyEntryProvenance,
  compactProvenance,
} from "@/spheres/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";
import { canonicalClassId } from "@/spheres/lib/entryIdentity";
import {
  getCanonicalMagicItemCategory,
  getMagicItemCategoryLabel,
  MAGIC_ITEM_CATEGORIES,
} from "@/spheres/lib/magicItemCategories";
import {
  buildPagesIndex,
  type PageIndexEntry,
  type PagesIndexResult,
  type PageTopicId,
} from "@/spheres/lib/pagesIndex";
import { capitalizeFirst, titleCaseSlug } from "@/spheres/lib/textFormat";
import type {
  ArchetypeEntry,
  ArticleEntry,
  BookMeta,
  BoonEntry,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
} from "@/spheres/types";

export interface SystemIndexLink {
  id: string;
  title: string;
  desc: string;
  href: string;
  provenance?: string;
}

interface SystemRulePart {
  label: string;
  partNumber: number;
  href: string;
  provenance?: string;
}

interface SystemRuleItem {
  id: string;
  canonicalId: string;
  label: string;
  href: string;
  gloss?: string;
  provenance?: string;
  parts?: SystemRulePart[];
}

export interface SystemRulesGroup {
  id: string;
  label: string;
  href?: string;
  items: SystemRuleItem[];
}

export interface WildMagicSphereTableLink {
  id: string;
  sphereName: string;
  href: string;
  provenance?: string;
}

interface SystemLandingMaps {
  archetypeMap: ReadonlyMap<string, ArchetypeEntry>;
  articleMap: ReadonlyMap<string, ArticleEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  boonMap: ReadonlyMap<string, BoonEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
  drawbackMap: ReadonlyMap<string, DrawbackEntry>;
  featMap: ReadonlyMap<string, FeatEntry>;
  magicItemMap: ReadonlyMap<string, MagicItemEntry>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
  tagMap: ReadonlyMap<string, TagEntry>;
}

const MAGIC_ITEM_CATEGORY_ARTICLE_IDS = new Set(
  MAGIC_ITEM_CATEGORIES.map((category) => category.defaultArticle),
);

const ROMAN_NUMERALS = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
] as const;

/**
 * Curated flagship article IDs per system and topic, keeping core subsystems
 * first while any newly added articles fall back alphabetically (SPEC V2/V3).
 */
export const FLAGSHIP_ARTICLE_IDS: Readonly<
  Record<string, Partial<Record<PageTopicId, readonly string[]>>>
> = {
  power: {
    "getting-started": [
      "about-advanced-magic",
      "advanced-talents-explanation",
      "divine-traditions",
      "using-polished-spheres",
    ],
    rules: [
      "spellcrafting",
      "rituals",
      "incantations",
      "wild-magic",
      "spellzones",
      "dominion",
      "airship-rules",
    ],
    equipment: [
      "equipment",
      "alchemical-items",
      "magical-items",
      "special-materials",
    ],
    bestiary: ["sphere-bestiary", "sphere-templates"],
  },
  might: {
    "getting-started": [
      "about-legendary-talents",
      "tinker-traditions",
      "using-tinker-sphere",
    ],
    rules: [
      "inventioneering",
      "tinker-packages",
      "martial-sphere-drawbacks",
      "beastmastery-and-taming-intelligent-creatures",
    ],
    equipment: [
      "adventuring-gear",
      "practitioner-weapons",
      "practitioner-magic-items",
      "mastering-gizmos",
    ],
    bestiary: [
      "practitioner-bestiary",
      "ai-and-mechanoids",
      "silvermind",
      "tinker-bestiary",
    ],
  },
  guile: {
    "getting-started": ["about-skill-challenges"],
    rules: ["skill-rules", "reliance", "the-eminent", "vehicles-as-mounts"],
  },
  champions: {
    "getting-started": ["character-roles", "tricks-and-strategies"],
    rules: [
      "oaths",
      "virtues",
      "techniques",
      "aristeia",
      "accrual",
      "organizations",
      "origins",
      "mythic-rules",
      "mythic-spheres",
      "mythic-spheres-2",
      "mythic-spheres-3",
    ],
    bestiary: ["half-aberration"],
  },
};

const EXAMPLE_BUILD_GLOSS: Record<string, string> = {
  power: "sample spherecasters",
  might: "sample practitioners",
  guile: "sample operatives",
  champions: "sample champions",
};

function toRoman(partNumber: number): string {
  return ROMAN_NUMERALS[partNumber - 1] ?? String(partNumber);
}

function formatCategorySummary(labels: string[], suffix = ""): string {
  if (labels.length === 0) return "";
  const tail = suffix ? ` ${suffix}` : "";
  const first = capitalizeFirst(labels[0].toLowerCase());
  if (labels.length === 1) return `${first}${tail}`;
  if (labels.length === 2) {
    return `${first} & ${labels[1].toLowerCase()}${tail}`;
  }
  const [, second, third] = labels;
  if (labels.length === 3) {
    return `${first}, ${second.toLowerCase()} & ${third.toLowerCase()}`;
  }
  return `${first}, ${second.toLowerCase()}, ${third.toLowerCase()} & more`;
}

function topLabelsByCount(
  counts: Map<string, number>,
  labelOf: (key: string) => string,
): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || labelOf(a[0]).localeCompare(labelOf(b[0])))
    .map(([key]) => labelOf(key));
}

function isPreferredDisplayEntry(
  entry: { edition?: PowerEdition; sourceBook: string },
  maps: Pick<SystemLandingMaps, "bookMetaMap">,
): boolean {
  const effectiveEdition =
    entry.edition ?? maps.bookMetaMap.get(entry.sourceBook)?.edition;
  return effectiveEdition !== "original";
}

function classifyArchetypeOrigins(
  system: string,
  maps: Pick<SystemLandingMaps, "archetypeMap" | "classMap">,
): { hasSphere: boolean; hasPf1e: boolean } {
  let hasSphere = false;
  let hasPf1e = false;
  for (const arc of maps.archetypeMap.values()) {
    if (arc.system !== system) continue;
    const canonical = canonicalClassId(arc.className, arc.canonicalClassName);
    const cls =
      maps.classMap.get(systemIdKey(system, arc.className)) ??
      maps.classMap.get(systemIdKey(system, canonical));
    if (cls && SYSTEMS[cls.system]) hasSphere = true;
    else hasPf1e = true;
  }
  return { hasSphere, hasPf1e };
}

function archetypeDescription(
  system: string,
  hasSphere: boolean,
  hasPf1e: boolean,
): string {
  const spherePrefix = system === "champions" ? "Champion" : "Sphere";
  if (hasSphere && hasPf1e) {
    return `${spherePrefix} and Pathfinder archetypes, by class`;
  }
  return hasPf1e
    ? "Pathfinder archetypes, by class"
    : `${spherePrefix} archetypes, by class`;
}

function buildArchetypeIndexLink(
  system: string,
  maps: SystemLandingMaps,
): SystemIndexLink | undefined {
  const { hasSphere, hasPf1e } = classifyArchetypeOrigins(system, maps);
  if (!hasSphere && !hasPf1e) return undefined;
  return {
    id: "archetypes",
    title: "Archetypes",
    desc: archetypeDescription(system, hasSphere, hasPf1e),
    href: `/archetypes/?system=${encodeURIComponent(system)}`,
  };
}

function buildFeatIndexLink(
  system: string,
  maps: SystemLandingMaps,
): SystemIndexLink | undefined {
  const isSuperseded = supersededByPolishedChecker(
    maps.featMap.values(),
    maps.bookMetaMap,
  );
  const counts = new Map<string, number>();
  for (const feat of maps.featMap.values()) {
    if (feat.system !== system) continue;
    if (!isPreferredDisplayEntry(feat, maps) || isSuperseded(feat)) continue;
    const category = getCanonicalFeatCategory(feat, maps.tagMap);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  if (counts.size === 0) return undefined;
  const labels = topLabelsByCount(
    counts,
    (cat) =>
      maps.sphereMap.get(systemIdKey(system, cat))?.name ??
      maps.tagMap.get(cat)?.label ??
      titleCaseSlug(cat),
  );
  return {
    id: "feats",
    title: "Feats",
    desc: formatCategorySummary(labels, "feats"),
    href: `/feats/?system=${encodeURIComponent(system)}`,
  };
}

function findPromotedEquipmentArticle(
  system: string,
  pagesIndex: PagesIndexResult,
): PageIndexEntry | undefined {
  const section = pagesIndex.sections.find((s) => s.system === system);
  const equipmentTopic = section?.topics.find((t) => t.topicId === "equipment");
  if (!equipmentTopic || equipmentTopic.entries.length === 0) return undefined;
  return (
    equipmentTopic.entries.find(
      (entry) => !entry.provenance?.includes("edition:original"),
    ) ?? equipmentTopic.entries[0]
  );
}

function buildMagicItemsOrEquipmentLink(
  system: string,
  maps: SystemLandingMaps,
  pagesIndex: PagesIndexResult,
): SystemIndexLink | undefined {
  const isSuperseded = supersededByPolishedChecker(
    maps.magicItemMap.values(),
    maps.bookMetaMap,
  );
  const counts = new Map<string, number>();
  for (const item of maps.magicItemMap.values()) {
    if (item.system !== system) continue;
    if (!isPreferredDisplayEntry(item, maps) || isSuperseded(item)) continue;
    const category = getCanonicalMagicItemCategory(item);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  if (counts.size > 0) {
    const labels = topLabelsByCount(counts, (cat) =>
      getMagicItemCategoryLabel(cat, true),
    );
    return {
      id: "magic-items",
      title: "Magic Items",
      desc: formatCategorySummary(labels),
      href: `/magic-items/?system=${encodeURIComponent(system)}`,
    };
  }
  const hub = findPromotedEquipmentArticle(system, pagesIndex);
  if (!hub) return undefined;
  return {
    id: hub.id,
    title: hub.name,
    desc: "Tools, kits & gear for operatives",
    href: hub.href,
    ...(hub.provenance ? { provenance: hub.provenance } : {}),
  };
}

function hasSystemTraditionData(
  system: string,
  maps: Pick<SystemLandingMaps, "drawbackMap" | "boonMap">,
): boolean {
  for (const drawback of maps.drawbackMap.values()) {
    if (drawback.system === system) return true;
  }
  for (const boon of maps.boonMap.values()) {
    if (boon.system === system) return true;
  }
  return false;
}

/** Build the horizontal `Indexes` ledger cells for a system landing page. */
export function buildSystemIndexLinks(
  system: string,
  maps: SystemLandingMaps,
  pagesIndex: PagesIndexResult = buildPagesIndex(maps),
): SystemIndexLink[] {
  const links: SystemIndexLink[] = [];
  const archetypes = buildArchetypeIndexLink(system, maps);
  if (archetypes) links.push(archetypes);
  const feats = buildFeatIndexLink(system, maps);
  if (feats) links.push(feats);
  const itemsOrGear = buildMagicItemsOrEquipmentLink(system, maps, pagesIndex);
  if (itemsOrGear) links.push(itemsOrGear);
  if (system === "power" && hasSystemTraditionData(system, maps)) {
    links.push({
      id: "casting-traditions",
      title: "Drawbacks & Boons",
      desc: "Every tradition, drawback & boon, with the builder",
      href: "/power/casting-traditions/",
    });
  }
  links.push({
    id: "all-pages",
    title: "All Pages",
    desc: "Every rules article, table & guide",
    href: `/pages/?system=${encodeURIComponent(system)}`,
  });
  return links;
}

function pagesTopicHref(system: string, topicId: PageTopicId): string {
  return `/pages/?system=${encodeURIComponent(system)}&category=${encodeURIComponent(topicId)}`;
}

function stripSeriesBaseId(id: string): string {
  return id.replace(/(?:-part-\d+|-2)$/, "");
}

function stripPartTitle(name: string): string {
  return name.replace(/\s*\(Part\s+\d+(?:\s+of\s+\d+)?\)\s*$/i, "").trim();
}

function isExcludedRuleEntry(
  entry: PageIndexEntry,
  system: string,
  excludedHrefs: ReadonlySet<string>,
  articleById: Map<string, ArticleEntry>,
): boolean {
  if (excludedHrefs.has(entry.href)) return true;
  const article = articleById.get(entry.id);
  const canonical = article?.canonicalId ?? entry.id;
  if (/-fcbs$/i.test(entry.id) || /-fcbs$/i.test(canonical)) return true;
  if (
    system === "power" &&
    entry.topicId === "equipment" &&
    MAGIC_ITEM_CATEGORY_ARTICLE_IDS.has(stripSeriesBaseId(canonical))
  ) {
    return true;
  }
  return false;
}

interface SeriesInfo {
  key: string;
  partNumber: number;
  label: string;
}

const ID_PART_RE = /^(.+)-part-(\d+)$/;
const TITLE_PART_RE = /^(.+?)\s*\(Part\s+(\d+)(?:\s+of\s+\d+)?\)\s*$/i;

interface SeriesSiblingIndex {
  partBaseKeys: Set<string>;
  titleBaseKeys: Set<string>;
}

function buildSeriesSiblingIndex(
  entries: readonly PageIndexEntry[],
): SeriesSiblingIndex {
  const partBaseKeys = new Set<string>();
  const titleBaseKeys = new Set<string>();
  for (const entry of entries) {
    const provKey = entry.provenance ?? "";
    const idPart = entry.id.match(ID_PART_RE);
    if (idPart) {
      partBaseKeys.add(`${idPart[1]}::${provKey}`);
    }
    const titlePart = entry.name.match(TITLE_PART_RE);
    if (titlePart) {
      titleBaseKeys.add(`${titlePart[1].trim().toLowerCase()}::${provKey}`);
    }
  }
  return { partBaseKeys, titleBaseKeys };
}

function detectSeriesInfo(
  entry: PageIndexEntry,
  siblings: SeriesSiblingIndex,
): SeriesInfo {
  const provKey = entry.provenance ?? "";
  const idPart = entry.id.match(ID_PART_RE);
  if (idPart) {
    const [, baseId, numStr] = idPart;
    return {
      key: `id:${baseId}::${provKey}`,
      partNumber: Number.parseInt(numStr, 10),
      label: stripPartTitle(entry.name),
    };
  }
  if (siblings.partBaseKeys.has(`${entry.id}::${provKey}`)) {
    return {
      key: `id:${entry.id}::${provKey}`,
      partNumber: 1,
      label: stripPartTitle(entry.name),
    };
  }
  const titlePart = entry.name.match(TITLE_PART_RE);
  if (titlePart) {
    const [, baseTitle, numStr] = titlePart;
    return {
      key: `title:${baseTitle.trim().toLowerCase()}::${provKey}`,
      partNumber: Number.parseInt(numStr, 10),
      label: baseTitle.trim(),
    };
  }
  const normalizedTitle = entry.name.trim().toLowerCase();
  if (siblings.titleBaseKeys.has(`${normalizedTitle}::${provKey}`)) {
    return {
      key: `title:${normalizedTitle}::${provKey}`,
      partNumber: 1,
      label: entry.name.trim(),
    };
  }
  return {
    key: `solo:${entry.id}`,
    partNumber: 1,
    label: entry.name,
  };
}

function collapseMultipartSeries(
  entries: readonly PageIndexEntry[],
  articleById: Map<string, ArticleEntry>,
): SystemRuleItem[] {
  const siblings = buildSeriesSiblingIndex(entries);
  const buckets = new Map<
    string,
    Array<{ entry: PageIndexEntry; info: SeriesInfo }>
  >();
  for (const entry of entries) {
    const info = detectSeriesInfo(entry, siblings);
    const list = buckets.get(info.key);
    if (list) list.push({ entry, info });
    else buckets.set(info.key, [{ entry, info }]);
  }

  const items: SystemRuleItem[] = [];
  for (const group of buckets.values()) {
    group.sort((a, b) => a.info.partNumber - b.info.partNumber);
    const primary = group[0];
    const article = articleById.get(primary.entry.id);
    const canonicalId = article?.canonicalId ?? primary.entry.id;
    const item: SystemRuleItem = {
      id: primary.entry.id,
      canonicalId,
      label: primary.info.label,
      href: primary.entry.href,
      ...(primary.entry.provenance
        ? { provenance: primary.entry.provenance }
        : {}),
    };
    if (group.length > 1) {
      item.parts = group.map(({ entry, info }) => ({
        label: toRoman(info.partNumber),
        partNumber: info.partNumber,
        href: entry.href,
        ...(entry.provenance ? { provenance: entry.provenance } : {}),
      }));
    }
    items.push(item);
  }
  return items;
}

function sortRuleItems(
  items: SystemRuleItem[],
  system: string,
  topicId: PageTopicId,
): SystemRuleItem[] {
  const flagship = FLAGSHIP_ARTICLE_IDS[system]?.[topicId] ?? [];
  const rankMap = new Map(flagship.map((id, idx) => [id, idx]));
  return [...items].sort((a, b) => {
    const rA = rankMap.get(a.canonicalId) ?? rankMap.get(a.id) ?? 9999;
    const rB = rankMap.get(b.canonicalId) ?? rankMap.get(b.id) ?? 9999;
    if (rA !== rB) return rA - rB;
    return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  });
}

function buildWildMagicHubItems(
  entries: readonly PageIndexEntry[],
  articleById: Map<string, ArticleEntry>,
): SystemRuleItem[] {
  const hubs = entries.filter((entry) => {
    const canonical = articleById.get(entry.id)?.canonicalId ?? entry.id;
    return canonical === "wild-magic";
  });
  if (hubs.length === 0) {
    return [
      {
        id: "wild-magic",
        canonicalId: "wild-magic",
        label: "Wild Magic",
        href: "/power/articles/wild-magic/",
        gloss: "rules & sphere tables",
      },
    ];
  }
  return hubs.map((hub) => ({
    id: hub.id,
    canonicalId: "wild-magic",
    label: hub.name,
    href: hub.href,
    gloss:
      hub.id === "wild-magic"
        ? "rules & sphere tables"
        : "rules & universal tables",
    ...(hub.provenance ? { provenance: hub.provenance } : {}),
  }));
}

const CLASS_OPTION_FACETS: ReadonlyArray<{
  label: string;
  match: (text: string) => boolean;
}> = [
  { label: "aethership talents", match: (t) => t.includes("aethership") },
  { label: "deific talents", match: (t) => t.includes("deific") },
  {
    label: "talents",
    match: (t) =>
      !t.includes("aethership") &&
      !t.includes("deific") &&
      t.includes("talent"),
  },
  { label: "traits", match: (t) => t.includes("trait") },
  { label: "domains", match: (t) => t.includes("domain") },
  { label: "racial options", match: (t) => t.includes("racial") },
  {
    label: "associated skills",
    match: (t) => t.includes("associated") && t.includes("skill"),
  },
  {
    label: "companions",
    match: (t) => t.includes("companion") || t.includes("familiar"),
  },
  {
    label: "favored class options",
    match: (t) => t.includes("fcb") || t.includes("favored class"),
  },
];

function formatJoinedList(items: readonly string[]): string {
  if (items.length === 0) return "alternate class options";
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(", ")} & ${items[items.length - 1]}`;
}

function describeClassOptions(entries: readonly PageIndexEntry[]): string {
  const text = entries
    .map((e) => `${e.id} ${e.name}`)
    .join(" ")
    .toLowerCase();
  const selected = CLASS_OPTION_FACETS.filter((facet) => facet.match(text))
    .map((facet) => facet.label)
    .slice(0, 4);
  return formatJoinedList(selected);
}

function groupDisplayLabel(
  topicId: PageTopicId,
  items: readonly SystemRuleItem[],
): string {
  if (topicId === "getting-started") {
    const hasTradition = items.some((i) =>
      i.label.toLowerCase().includes("tradition"),
    );
    return hasTradition ? "Guides & Traditions" : "Guides";
  }
  if (topicId === "rules") return "Subsystems";
  if (topicId === "equipment") return "Equipment";
  if (topicId === "bestiary") return "Bestiary & Templates";
  return "Other Articles";
}

function buildExcludedHrefs(
  system: string,
  maps: SystemLandingMaps,
  sysConfig: SystemConfig,
  pagesIndex: PagesIndexResult,
): Set<string> {
  const excluded = new Set<string>();
  for (const guide of sysConfig.guides) {
    excluded.add(guide.href);
    if (guide.originalHref) excluded.add(guide.originalHref);
  }
  const hasMagicItems = [...maps.magicItemMap.values()].some(
    (item) => item.system === system,
  );
  if (!hasMagicItems) {
    const hub = findPromotedEquipmentArticle(system, pagesIndex);
    if (hub) excluded.add(hub.href);
  }
  return excluded;
}

function buildTopicGroup(
  topicId: PageTopicId,
  items: SystemRuleItem[],
  system: string,
): SystemRulesGroup {
  return {
    id: topicId,
    label: groupDisplayLabel(topicId, items),
    href: pagesTopicHref(system, topicId),
    items: sortRuleItems(items, system, topicId),
  };
}

function buildOptionsAndBuildsGroup(
  system: string,
  classOptionsEntries: readonly PageIndexEntry[],
  exampleBuildEntries: readonly PageIndexEntry[],
): SystemRulesGroup | undefined {
  const items: SystemRuleItem[] = [];
  if (classOptionsEntries.length > 0) {
    items.push({
      id: "class-options",
      canonicalId: "class-options",
      label: "Class Options",
      href: pagesTopicHref(system, "class-options"),
      gloss: describeClassOptions(classOptionsEntries),
    });
  }
  if (exampleBuildEntries.length > 0) {
    items.push({
      id: "example-builds",
      canonicalId: "example-builds",
      label: "Example Builds",
      href: pagesTopicHref(system, "example-builds"),
      gloss: EXAMPLE_BUILD_GLOSS[system] ?? "sample characters",
    });
  }
  if (items.length === 0) return undefined;
  if (items.length === 2) {
    return {
      id: "class-options-and-builds",
      label: "Class Options & Builds",
      items,
    };
  }
  const only = items[0];
  return {
    id: only.id,
    label: only.label,
    href: only.href,
    items,
  };
}

const STANDARD_RULE_TOPICS = [
  "getting-started",
  "rules",
  "equipment",
  "bestiary",
  "other",
] as const;

function indexArticlesById(
  system: string,
  articleMap: SystemLandingMaps["articleMap"],
): Map<string, ArticleEntry> {
  const byId = new Map<string, ArticleEntry>();
  for (const article of articleMap.values()) {
    if (article.system === system) byId.set(article.id, article);
  }
  return byId;
}

function collectStandardTopicGroup(
  topicId: (typeof STANDARD_RULE_TOPICS)[number],
  system: string,
  byTopic: Map<PageTopicId, PageIndexEntry[]>,
  excludedHrefs: ReadonlySet<string>,
  articleById: Map<string, ArticleEntry>,
): SystemRulesGroup | undefined {
  const filtered = (byTopic.get(topicId) ?? []).filter(
    (entry) => !isExcludedRuleEntry(entry, system, excludedHrefs, articleById),
  );
  const items = collapseMultipartSeries(filtered, articleById);
  if (topicId === "rules" && system === "power") {
    const wildMagicEntries = byTopic.get("wild-magic") ?? [];
    if (wildMagicEntries.length > 0) {
      items.push(...buildWildMagicHubItems(wildMagicEntries, articleById));
    }
  }
  return items.length > 0 ? buildTopicGroup(topicId, items, system) : undefined;
}

/**
 * Derive the `Rules & Subsystems` groups for a system landing page from
 * `buildPagesIndex()`, excluding guides, FCBs, and category magic item articles,
 * collapsing multipart series onto one row, and folding large families.
 */
export function buildSystemRulesGroups(
  system: string,
  maps: SystemLandingMaps,
  sysConfig: SystemConfig,
  pagesIndex: PagesIndexResult = buildPagesIndex(maps),
): SystemRulesGroup[] {
  const section = pagesIndex.sections.find((s) => s.system === system);
  if (!section) return [];

  const excludedHrefs = buildExcludedHrefs(system, maps, sysConfig, pagesIndex);
  const articleById = indexArticlesById(system, maps.articleMap);
  const byTopic = new Map(section.topics.map((t) => [t.topicId, t.entries]));

  const groups = STANDARD_RULE_TOPICS.flatMap((topicId) => {
    const group = collectStandardTopicGroup(
      topicId,
      system,
      byTopic,
      excludedHrefs,
      articleById,
    );
    return group ? [group] : [];
  });

  const optionsGroup = buildOptionsAndBuildsGroup(
    system,
    byTopic.get("class-options") ?? [],
    byTopic.get("example-builds") ?? [],
  );
  if (optionsGroup) groups.push(optionsGroup);

  return groups;
}

/**
 * Dynamically collect every `wild-magic-*` sphere table article for the
 * canonical Power `wild-magic` hub page, sorted alphabetically by sphere name.
 */
export function buildWildMagicSphereTables(
  maps: Pick<SystemLandingMaps, "articleMap" | "bookMetaMap" | "sphereMap">,
  hubEdition?: PowerEdition,
): WildMagicSphereTableLink[] {
  const candidates: ArticleEntry[] = [];
  const canonicalCounts = new Map<string, number>();
  for (const article of maps.articleMap.values()) {
    if (article.system !== "power") continue;
    const canonical = article.canonicalId ?? article.id;
    if (!article.id.startsWith("wild-magic-") || canonical === "wild-magic") {
      continue;
    }
    candidates.push(article);
    canonicalCounts.set(canonical, (canonicalCounts.get(canonical) ?? 0) + 1);
  }
  const isSuperseded = supersededByPolishedChecker(
    candidates,
    maps.bookMetaMap,
  );
  return candidates
    .map((article) => {
      const canonical = article.canonicalId ?? article.id;
      const sphereSlug = canonical.slice("wild-magic-".length);
      const sphereName =
        maps.sphereMap.get(systemIdKey("power", sphereSlug))?.name ??
        article.name.replace(/\s+Wild Magic Table$/i, "").trim();
      const book = maps.bookMetaMap.get(article.sourceBook);
      const supersededByPolished = isSuperseded(article);
      const rawProvenance =
        (canonicalCounts.get(canonical) ?? 0) > 1
          ? classifyEntryProvenance(book, article.edition, article.system, {
              supersededByPolished,
            })
          : classifyChildCardProvenance(
              book,
              article.edition,
              article.system,
              hubEdition,
              supersededByPolished,
            );
      const provenance = compactProvenance(rawProvenance);
      return {
        id: article.id,
        sphereName,
        href: getArticleHref(article),
        ...(provenance ? { provenance } : {}),
      };
    })
    .sort(
      (a, b) =>
        a.sphereName.localeCompare(b.sphereName) || a.id.localeCompare(b.id),
    );
}
