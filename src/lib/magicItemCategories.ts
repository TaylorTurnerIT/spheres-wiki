/**
 * Magic item category registry, routes, and the links between magic items,
 * their rules articles, and their Ultimate or Original counterparts.
 */
import {
  type ArticleEditionCounterpart,
  findEditionCounterpart,
  getArticleHref,
  indexPowerEditions,
  powerEntryEdition,
  preferredEditionEntry,
} from "./articleRoutes";
import { systemIdKey } from "./systems";
import type {
  ArticleEntry,
  BookMeta,
  MagicItemEntry,
  PowerEdition,
} from "./types";

export type MagicItemCategory = {
  slug: string;
  singular: string;
  plural: string;
  /** Rules article for items that set no `sourceArticle`. */
  defaultArticle: string;
};

function category(
  slug: string,
  singular: string,
  plural: string,
  defaultArticle: string,
): MagicItemCategory {
  return { slug, singular, plural, defaultArticle };
}

/** Canonical categories in display order. */
export const MAGIC_ITEM_CATEGORIES: readonly MagicItemCategory[] = [
  category("apparatus", "Apparatus", "Apparatuses", "apparatuses"),
  category("charm", "Charm", "Charms", "charms"),
  category("compound", "Compound", "Compounds", "compounds"),
  category("implement", "Implement", "Implements", "implements"),
  category(
    "implement-special-ability",
    "Implement Special Ability",
    "Implement Special Abilities",
    "implements",
  ),
  category(
    "marvelous-item",
    "Marvelous Item",
    "Marvelous Items",
    "marvelous-items",
  ),
  category("armor", "Armor & Shield", "Armor & Shields", "armor"),
  category(
    "armor-special-ability",
    "Armor & Shield Special Ability",
    "Armor & Shield Special Abilities",
    "armor",
  ),
  category("weapon", "Magic Weapon", "Weapons", "weapons"),
  category(
    "weapon-special-ability",
    "Weapon Special Ability",
    "Weapon Special Abilities",
    "weapons",
  ),
  category("wand", "Wand", "Wands", "wands"),
  category("scroll", "Scroll", "Scrolls", "scrolls"),
  category("spell-engine", "Spell Engine", "Spell Engines", "spell-engines"),
  category(
    "summoning-orb",
    "Summoning Orb",
    "Summoning Orbs",
    "summoning-orbs",
  ),
  category("stimulant", "Stimulant", "Stimulants", "stimulants"),
  category("card-sleeve", "Card Sleeve", "Card Sleeves", "card-sleeves"),
];

const CATEGORY_BY_SLUG = new Map(
  MAGIC_ITEM_CATEGORIES.map((entry, priority) => [
    entry.slug,
    { ...entry, priority },
  ]),
);

export function getCanonicalMagicItemCategory(
  item: Pick<MagicItemEntry, "category">,
): string {
  return item.category || "marvelous-item";
}

export function getMagicItemCategoryLabel(
  slug: string,
  plural = false,
): string {
  const known = CATEGORY_BY_SLUG.get(slug);
  if (known) return plural ? known.plural : known.singular;
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function getMagicItemCategoryPriority(slug: string): number {
  return CATEGORY_BY_SLUG.get(slug)?.priority ?? 999;
}

/** Root-relative detail route; pass through `url()` before rendering. */
export function getMagicItemUrl(
  item: Pick<MagicItemEntry, "system" | "category" | "id">,
): string {
  return `/${item.system}/magic-items/${getCanonicalMagicItemCategory(item)}/${item.id}/`;
}

/** Root-relative catalog route filtered to one category. */
export function getMagicItemCategoryBrowseUrl(slug: string): string {
  return `/magic-items/?category=${encodeURIComponent(slug)}`;
}

export type MagicItemEdition = {
  currentEdition: PowerEdition;
  counterpart?: ArticleEditionCounterpart;
};

/**
 * Edition data for every Power item that has an edition, keyed "system:id".
 * Items pair across editions by canonical id, with the same tie-breaker as
 * articles.
 */
export function buildMagicItemEditionCounterparts(
  items: Iterable<MagicItemEntry>,
  bookMetaMap: Map<string, BookMeta>,
): Map<string, MagicItemEdition> {
  const all = Array.from(items);
  const index = indexPowerEditions(all, bookMetaMap);
  const editions = new Map<string, MagicItemEdition>();
  for (const item of all) {
    const currentEdition = powerEntryEdition(item, bookMetaMap);
    if (!currentEdition) continue;
    editions.set(systemIdKey(item.system, item.id), {
      currentEdition,
      counterpart: findEditionCounterpart(
        item,
        currentEdition,
        index,
        getMagicItemUrl,
      ),
    });
  }
  return editions;
}

/** The article id that lists this item: explicit first, then by category. */
function rulesArticleId(item: MagicItemEntry): string | undefined {
  return (
    item.sourceArticle ??
    CATEGORY_BY_SLUG.get(getCanonicalMagicItemCategory(item))?.defaultArticle
  );
}

/** A shared entry matches both editions. */
function editionsMatch(a?: PowerEdition, b?: PowerEdition): boolean {
  return !a || !b || a === b;
}

function addToGroup<T>(groups: Map<string, T[]>, key: string, value: T): void {
  const group = groups.get(key);
  if (group) group.push(value);
  else groups.set(key, [value]);
}

/**
 * Index keys for an article: its own id and its canonical id. A systemless
 * article has none, because every item belongs to a system.
 */
function articleKeys({ system, id, canonicalId }: ArticleEntry): string[] {
  if (!system) return [];
  return [...new Set([id, canonicalId ?? id])].map((key) =>
    systemIdKey(system, key),
  );
}

export type MagicItemRulesArticleIndex = {
  /** Keyed "system:id", for every id that an article answers to. */
  articles: Map<string, ArticleEntry[]>;
  bookMetaMap: Map<string, BookMeta>;
};

/** Build once per `getStaticPaths()`; each item then looks up its article. */
export function buildMagicItemRulesArticleIndex(
  articles: Iterable<ArticleEntry>,
  bookMetaMap: Map<string, BookMeta>,
): MagicItemRulesArticleIndex {
  const byId = new Map<string, ArticleEntry[]>();
  for (const article of articles) {
    for (const key of articleKeys(article)) addToGroup(byId, key, article);
  }
  return { articles: byId, bookMetaMap };
}

/**
 * Root-relative route of the item's rules article. An item with an edition
 * links to an article of that edition, then to a shared one, and never to the
 * other edition. A shared item prefers a shared article, then the article that
 * owns the unsuffixed id.
 */
export function getMagicItemRulesArticleHref(
  item: MagicItemEntry,
  { articles, bookMetaMap }: MagicItemRulesArticleIndex,
): string | undefined {
  const wanted = rulesArticleId(item);
  if (!wanted) return undefined;
  const edition = powerEntryEdition(item, bookMetaMap);
  const candidates = (
    articles.get(systemIdKey(item.system, wanted)) ?? []
  ).filter((article) =>
    editionsMatch(edition, powerEntryEdition(article, bookMetaMap)),
  );
  const match =
    (edition && preferredEditionEntry(candidates, edition, bookMetaMap)) ||
    candidates.find((article) => !powerEntryEdition(article, bookMetaMap)) ||
    candidates.find((article) => article.id === wanted);
  return match ? getArticleHref(match) : undefined;
}

function compareMagicItems(a: MagicItemEntry, b: MagicItemEntry): number {
  return (
    getMagicItemCategoryPriority(getCanonicalMagicItemCategory(a)) -
      getMagicItemCategoryPriority(getCanonicalMagicItemCategory(b)) ||
    getCanonicalMagicItemCategory(a).localeCompare(
      getCanonicalMagicItemCategory(b),
    ) ||
    a.name.localeCompare(b.name) ||
    a.id.localeCompare(b.id)
  );
}

export type ArticleMagicItemsIndex = {
  /** Keyed "system:rules article id". */
  items: Map<string, MagicItemEntry[]>;
  bookMetaMap: Map<string, BookMeta>;
};

/** Build once per `getStaticPaths()`; each article then looks up its items. */
export function buildArticleMagicItemsIndex(
  magicItems: Iterable<MagicItemEntry>,
  bookMetaMap: Map<string, BookMeta>,
): ArticleMagicItemsIndex {
  const items = new Map<string, MagicItemEntry[]>();
  for (const item of magicItems) {
    const wanted = rulesArticleId(item);
    if (wanted) addToGroup(items, systemIdKey(item.system, wanted), item);
  }
  return { items, bookMetaMap };
}

/** The items that a rules article lists, grouped by category, then by name. */
export function getMagicItemsForArticle(
  article: ArticleEntry,
  { items, bookMetaMap }: ArticleMagicItemsIndex,
): MagicItemEntry[] {
  const articleEdition = powerEntryEdition(article, bookMetaMap);
  return articleKeys(article)
    .flatMap((key) => items.get(key) ?? [])
    .filter((item) =>
      editionsMatch(articleEdition, powerEntryEdition(item, bookMetaMap)),
    )
    .sort(compareMagicItems);
}
