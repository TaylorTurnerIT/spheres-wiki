/**
 * Ultimate ↔ Original pairing for Power entries. This is the one home of the
 * pairing logic: articles, magic items, spheres, talents, feats, classes,
 * class traits and archetypes all pair through it.
 *
 * Two entries pair when they sit in opposite editions and share a pairing key:
 * `canonicalId ?? id`, plus an optional parent scope. The scope keeps an entry
 * in one parent (a sphere or a class) from pairing with a same-name entry in
 * another parent.
 */
import { resolveEffectivePowerEdition } from "./contentPreferences";
import { canonicalClassId, canonicalSphereId } from "./entryIdentity";
import { getFeatUrl } from "./featCategories";
import { systemIdKey } from "./systems";
import type {
  ArchetypeEntry,
  BookMeta,
  ClassEntry,
  ClassTraitEntry,
  FeatEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "./types";

/** The same entry in the other edition. */
export type EditionCounterpart = {
  edition: PowerEdition;
  label: string;
  /** Root-relative route; pass through `url()` before rendering. */
  href: string;
};

/** One pill of an edition switcher. The current edition has no `href`. */
export type EditionOption = {
  edition: string;
  label: string;
  href?: string;
};

/** The two-edition pill order, fixed so both pages show the same layout. */
const SWITCHER_ORDER: PowerEdition[] = ["ultimate", "original"];

/** Ordered switcher pills for a page and its one counterpart. */
export function counterpartOptions(
  current: PowerEdition,
  counterpart: EditionCounterpart,
): EditionOption[] {
  return SWITCHER_ORDER.map((edition) =>
    edition === current
      ? { edition, label: EDITIONS[edition].label }
      : { edition, label: counterpart.label, href: counterpart.href },
  );
}

/** The page's own edition, and the other edition's page when one exists. */
export type EditionInfo = {
  currentEdition: PowerEdition;
  counterpart?: EditionCounterpart;
};

/** The entry fields that Ultimate and Original pairing reads. */
export type EditionEntry = {
  id: string;
  canonicalId?: string;
  sourceBook: string;
  edition?: PowerEdition;
  system?: string;
};

/** The parent scope of an entry: its canonical sphere or class id. */
export type EditionScope<T> = (entry: T) => string | undefined;

/** How one entry type routes and scopes its edition pairing. */
export type EditionPairing<T> = {
  /** Root-relative route of the entry; pass through `url()`. */
  hrefOf: (entry: T) => string;
  scopeOf?: EditionScope<T>;
};

/** A page cache key changes with its counterpart, because the page shows it. */
export function editionCacheKey(
  collEntry: { digest?: string } | undefined,
  counterpart: EditionCounterpart | undefined,
): { cacheKey?: string } {
  if (!collEntry?.digest) return {};
  const suffix = counterpart ? `:${counterpart.href}` : "";
  return { cacheKey: `${collEntry.digest}${suffix}` };
}

const EDITIONS: Record<
  PowerEdition,
  { label: string; other: PowerEdition; coreBook: string }
> = {
  ultimate: {
    label: "Ultimate",
    other: "original",
    coreBook: "ultimate-spheres-of-power",
  },
  original: {
    label: "Original",
    other: "ultimate",
    coreBook: "spheres-of-power",
  },
};

/** The Power edition of an entry; `undefined` for shared and non-Power ones. */
export function powerEntryEdition(
  entry: EditionEntry,
  bookMetaMap: Map<string, BookMeta>,
): PowerEdition | undefined {
  if (entry.system !== "power") return undefined;
  return resolveEffectivePowerEdition(
    bookMetaMap.get(entry.sourceBook),
    entry.edition,
    entry.system,
  );
}

function editionKey<T extends EditionEntry>(
  edition: PowerEdition,
  entry: T,
  scopeOf?: EditionScope<T>,
): string {
  const scope = scopeOf?.(entry);
  const id = entry.canonicalId ?? entry.id;
  return scope ? `${edition}:${scope}/${id}` : `${edition}:${id}`;
}

/** Core book first, then the unsuffixed id, then id order. */
function compareCounterparts(
  a: EditionEntry,
  b: EditionEntry,
  coreBook: string,
): number {
  return (
    Number(b.sourceBook === coreBook) - Number(a.sourceBook === coreBook) ||
    Number(Boolean(a.canonicalId)) - Number(Boolean(b.canonicalId)) ||
    a.id.localeCompare(b.id)
  );
}

/** Index one preferred Power entry for each (edition, scope, canonical id). */
export function indexPowerEditions<T extends EditionEntry>(
  entries: Iterable<T>,
  bookMetaMap: Map<string, BookMeta>,
  scopeOf?: EditionScope<T>,
): Map<string, T> {
  const index = new Map<string, T>();
  for (const entry of entries) {
    const edition = powerEntryEdition(entry, bookMetaMap);
    if (!edition) continue;
    const key = editionKey(edition, entry, scopeOf);
    const current = index.get(key);
    const { coreBook } = EDITIONS[edition];
    if (!current || compareCounterparts(entry, current, coreBook) < 0) {
      index.set(key, entry);
    }
  }
  return index;
}

/** The preferred candidate of one edition, with the counterpart tie-breaker. */
export function preferredEditionEntry<T extends EditionEntry>(
  candidates: T[],
  edition: PowerEdition,
  bookMetaMap: Map<string, BookMeta>,
): T | undefined {
  const { coreBook } = EDITIONS[edition];
  return candidates
    .filter((entry) => powerEntryEdition(entry, bookMetaMap) === edition)
    .sort((a, b) => compareCounterparts(a, b, coreBook))[0];
}

/** The same entry of the other edition, from an `indexPowerEditions` index. */
function findEditionEntry<T extends EditionEntry>(
  entry: T,
  currentEdition: PowerEdition,
  editionIndex: Map<string, T>,
  scopeOf?: EditionScope<T>,
): { edition: PowerEdition; entry: T } | undefined {
  const edition = EDITIONS[currentEdition].other;
  const other = editionIndex.get(editionKey(edition, entry, scopeOf));
  return other ? { edition, entry: other } : undefined;
}

/** The counterpart link of an entry, from an `indexPowerEditions` index. */
function findEditionCounterpart<T extends EditionEntry>(
  entry: T,
  currentEdition: PowerEdition,
  editionIndex: Map<string, T>,
  hrefOf: (other: T) => string,
  scopeOf?: EditionScope<T>,
): EditionCounterpart | undefined {
  const found = findEditionEntry(entry, currentEdition, editionIndex, scopeOf);
  if (!found) return undefined;
  return {
    edition: found.edition,
    label: EDITIONS[found.edition].label,
    href: hrefOf(found.entry),
  };
}

/**
 * Edition data for every Power entry that has an edition, keyed "system:id".
 * Pass only entries that have a route: an entry without one is no counterpart.
 */
export function buildEditionInfo<T extends EditionEntry & { system: string }>(
  entries: Iterable<T>,
  bookMetaMap: Map<string, BookMeta>,
  { hrefOf, scopeOf }: EditionPairing<T>,
): Map<string, EditionInfo> {
  const all = Array.from(entries);
  const index = indexPowerEditions(all, bookMetaMap, scopeOf);
  const info = new Map<string, EditionInfo>();
  for (const entry of all) {
    const currentEdition = powerEntryEdition(entry, bookMetaMap);
    if (!currentEdition) continue;
    info.set(systemIdKey(entry.system, entry.id), {
      currentEdition,
      counterpart: findEditionCounterpart(
        entry,
        currentEdition,
        index,
        hrefOf,
        scopeOf,
      ),
    });
  }
  return info;
}

/** Look up the edition data that `buildEditionInfo` built for one entry. */
export function getEditionInfo(
  info: Map<string, EditionInfo>,
  entry: { system: string; id: string },
): EditionInfo | undefined {
  return info.get(systemIdKey(entry.system, entry.id));
}

export const SPHERE_PAIRING: EditionPairing<SphereEntry> = {
  hrefOf: (sphere) => `/${sphere.system}/${sphere.id}/`,
};

export const CLASS_PAIRING: EditionPairing<ClassEntry> = {
  hrefOf: (cls) => `/${cls.system}/classes/${cls.id}/`,
};

export const CLASS_TRAIT_PAIRING: EditionPairing<ClassTraitEntry> = {
  scopeOf: (trait) =>
    canonicalClassId(trait.className, trait.canonicalClassName),
  hrefOf: (trait) =>
    `/${trait.system}/classes/${trait.className}/traits/${trait.id}/`,
};

export const ARCHETYPE_PAIRING: EditionPairing<ArchetypeEntry> = {
  scopeOf: (archetype) =>
    canonicalClassId(archetype.className, archetype.canonicalClassName),
  hrefOf: (archetype) =>
    `/${archetype.system}/classes/${archetype.className}/${archetype.id}/`,
};

/** Feats pair by canonical id alone; the feat route comes from its category. */
export function featPairing(
  tagMap: Map<string, TagEntry>,
): EditionPairing<FeatEntry> {
  return { hrefOf: (feat) => getFeatUrl(feat, tagMap) };
}

/** The sphere that a talent's own route lives under. */
function talentHref(talent: TalentEntry, sphereId: string): string {
  return `/${talent.system}/${sphereId}/${talent.id}/`;
}

/** A talent has a route under its sphere, a named dual sphere, or any sphere. */
function talentRoutesTo(talent: TalentEntry, sphereId: string): boolean {
  return (
    talent.sphere === sphereId ||
    talent.dualSphere === sphereId ||
    talent.dualSphere === "any"
  );
}

/**
 * Every sphere of the talent's system whose page lists the talent. With a
 * `{system}:{id}` sphere index, only `dualSphere: "any"` talents scan the
 * full sphere list; other talents resolve their one or two spheres directly.
 */
export function talentRouteSpheres(
  talent: TalentEntry,
  spheres: Iterable<SphereEntry>,
  sphereIndex?: Map<string, SphereEntry>,
): SphereEntry[] {
  if (sphereIndex && talent.dualSphere !== "any") {
    const named = new Set([talent.sphere, talent.dualSphere]);
    return [...named].flatMap((id) => {
      const sphere = id
        ? sphereIndex.get(systemIdKey(talent.system, id))
        : undefined;
      return sphere ? [sphere] : [];
    });
  }
  return Array.from(spheres).filter(
    (sphere) =>
      sphere.system === talent.system && talentRoutesTo(talent, sphere.id),
  );
}

export type TalentEditionIndex = {
  bookMetaMap: Map<string, BookMeta>;
  /** Talents by edition, canonical sphere, and canonical id. */
  talents: Map<string, TalentEntry>;
  /** Spheres by edition and canonical id. */
  spheres: Map<string, SphereEntry>;
  /** "system:id" of every sphere that has a route. */
  sphereKeys: Set<string>;
};

const talentScope: EditionScope<TalentEntry> = (talent) =>
  canonicalSphereId(talent.sphere, talent.canonicalSphere);

/** Build once per `getStaticPaths()`; each talent route then looks itself up. */
export function buildTalentEditionIndex(
  talents: Iterable<TalentEntry>,
  spheres: Iterable<SphereEntry>,
  bookMetaMap: Map<string, BookMeta>,
): TalentEditionIndex {
  const sphereList = Array.from(spheres);
  return {
    bookMetaMap,
    talents: indexPowerEditions(talents, bookMetaMap, talentScope),
    spheres: indexPowerEditions(sphereList, bookMetaMap),
    sphereKeys: new Set(
      sphereList.map((sphere) => systemIdKey(sphere.system, sphere.id)),
    ),
  };
}

/**
 * The other edition's sphere for a route. A talent that spans spheres keeps its
 * counterpart on the matching sphere when the other talent routes there too, and
 * falls back to the other talent's own sphere. `undefined` means no route.
 */
function counterpartSphereId(
  other: TalentEntry,
  route: SphereEntry,
  currentEdition: PowerEdition,
  index: TalentEditionIndex,
): string | undefined {
  const matched = findEditionEntry(route, currentEdition, index.spheres)?.entry;
  const candidates = [matched?.id, other.sphere];
  return candidates.find(
    (sphereId): sphereId is string =>
      sphereId !== undefined &&
      index.sphereKeys.has(systemIdKey(other.system, sphereId)) &&
      talentRoutesTo(other, sphereId),
  );
}

/** Edition data for one talent route (`route` is the sphere in its URL). */
export function talentEditionInfo(
  talent: TalentEntry,
  route: SphereEntry,
  index: TalentEditionIndex,
): EditionInfo | undefined {
  const currentEdition = powerEntryEdition(talent, index.bookMetaMap);
  if (!currentEdition) return undefined;
  const found = findEditionEntry(
    talent,
    currentEdition,
    index.talents,
    talentScope,
  );
  const sphereId =
    found && counterpartSphereId(found.entry, route, currentEdition, index);
  if (!found || !sphereId) return { currentEdition };
  return {
    currentEdition,
    counterpart: {
      edition: found.edition,
      label: EDITIONS[found.edition].label,
      href: talentHref(found.entry, sphereId),
    },
  };
}
