/**
 * Polished ↔ Ultimate ↔ Original pairing for Power entries. This is the one
 * home of the pairing logic: articles, magic items, spheres, talents, feats,
 * classes, class traits and archetypes all pair through it.
 *
 * Two entries pair when they sit in different editions and share a pairing key:
 * `canonicalId ?? id`, plus an optional parent scope. The scope keeps an entry
 * in one parent (a sphere or a class) from pairing with a same-name entry in
 * another parent. An Ultimate entry that has a Polished counterpart is
 * "superseded by Polished": Polished mode hides it behind that rework.
 */

import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import {
  archetypeFeatureDetailPath,
  classFeatureDetailPath,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import { getFeatUrl } from "@spheres-wiki/pf1e/lib/featCategories";
import {
  boonDetailPath,
  drawbackDetailPath,
  traditionDetailPath,
} from "@/spheres/castingTraditions/routes";
import { resolveEffectivePowerEdition } from "@/spheres/lib/contentPreferences";
import {
  canonicalClassId,
  canonicalSphereId,
} from "@/spheres/lib/entryIdentity";
import type {
  ArchetypeEntry,
  BookMeta,
  BoonEntry,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  DrawbackEntry,
  FeatEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
  TalentEntry,
  TraditionEntry,
} from "@/spheres/types";

/** The same entry in the other edition. */
type EditionCounterpart = {
  edition: PowerEdition;
  label: string;
  /** Root-relative route; pass through `url()` before rendering. */
  href: string;
};

/** One pill of an edition switcher. The current edition has no `href`. */
type EditionOption = {
  edition: string;
  label: string;
  href?: string;
};

/** The pill order, fixed so every edition page shows the same layout. */
const SWITCHER_ORDER: readonly PowerEdition[] = [
  "polished",
  "ultimate",
  "original",
];

/**
 * Ordered switcher pills for a page and its counterparts. Only editions that
 * exist for the entry appear: the current edition plus each counterpart.
 */
export function counterpartOptions(
  current: PowerEdition,
  counterparts: readonly EditionCounterpart[],
): EditionOption[] {
  return SWITCHER_ORDER.flatMap((edition): EditionOption[] => {
    if (edition === current) {
      return [{ edition, label: EDITIONS[edition].label }];
    }
    const counterpart = counterparts.find((c) => c.edition === edition);
    return counterpart
      ? [{ edition, label: counterpart.label, href: counterpart.href }]
      : [];
  });
}

/** The page's own edition, and the other editions' pages that exist. */
export type EditionInfo = {
  currentEdition: PowerEdition;
  /** Other editions of this entry, in `SWITCHER_ORDER`. */
  counterparts: EditionCounterpart[];
  /** Pills for the editions that exist, current edition included. */
  options: EditionOption[];
  hasPolishedCounterpart: boolean;
};

/** Build the edition data of one page from its counterparts. */
export function makeEditionInfo(
  currentEdition: PowerEdition,
  counterparts: EditionCounterpart[],
): EditionInfo {
  const ordered = SWITCHER_ORDER.flatMap((edition) =>
    counterparts.filter((c) => c.edition === edition),
  );
  return {
    currentEdition,
    counterparts: ordered,
    options: counterpartOptions(currentEdition, ordered),
    hasPolishedCounterpart: ordered.some((c) => c.edition === "polished"),
  };
}

/** A reading-mode notice: viewing one edition while another mode is active. */
type EditionMismatchNotice = {
  /** The reading preference that makes the notice show. */
  mode: PowerEdition;
  /** The page to switch to. */
  target: EditionCounterpart;
};

/**
 * The notices an edition page offers, one per reading mode that differs from
 * the page. A mode offers its own edition when a counterpart exists. Polished
 * mode on an Original page falls back to Ultimate. Polished mode on an
 * Ultimate page offers a notice only when a Polished rework exists, so
 * unchanged Ultimate pages stay quiet in the default mode.
 */
export function editionMismatchNotices(
  info: EditionInfo,
): EditionMismatchNotice[] {
  const find = (edition: PowerEdition) =>
    info.counterparts.find((c) => c.edition === edition);
  return SWITCHER_ORDER.flatMap((mode) => {
    if (mode === info.currentEdition) return [];
    const polishedFromOriginal =
      mode === "polished" && info.currentEdition === "original";
    const target = polishedFromOriginal
      ? (find("polished") ?? find("ultimate"))
      : find(mode);
    return target ? [{ mode, target }] : [];
  });
}

/** Whether a page needs edition UI: a switcher, or the Polished callout. */
export function hasEditionUi(info: EditionInfo | undefined): boolean {
  return (
    info !== undefined &&
    (info.counterparts.length > 0 || info.currentEdition === "polished")
  );
}

/** The entry fields that Polished, Ultimate and Original pairing reads. */
type EditionEntry = {
  id: string;
  canonicalId?: string;
  sourceBook: string;
  edition?: PowerEdition;
  system?: string;
  type?: string;
  /** The parent sphere id of a talent, feat or drawback. */
  sphere?: string;
  /** The second sphere of a dual-sphere feat. */
  dualSphere?: string;
  /** Every sphere of a dual-sphere drawback. */
  spheres?: string[];
};

/** The parent scope of an entry: its canonical sphere or class id. */
type EditionScope<T> = (entry: T) => string | undefined;

/** How one entry type routes and scopes its edition pairing. */
type EditionPairing<T> = {
  /** Root-relative route of the entry; pass through `url()`. */
  hrefOf: (entry: T) => string;
  scopeOf?: EditionScope<T>;
};

/** A page cache key changes with its counterpart, because the page shows it. */
export function editionCacheKey(
  collEntry: { digest?: string } | undefined,
  counterparts: readonly EditionCounterpart[] | undefined,
): { cacheKey?: string } {
  if (!collEntry?.digest) return {};
  const suffix = (counterparts ?? []).map((c) => `:${c.href}`).join("");
  return { cacheKey: `${collEntry.digest}${suffix}` };
}

const EDITIONS: Record<
  PowerEdition,
  { name: string; label: string; coreBook?: string }
> = {
  polished: { name: "Diamond-Polished Spheres", label: "Polished" },
  ultimate: {
    name: "Ultimate Spheres of Power",
    label: "Ultimate",
    coreBook: "ultimate-spheres-of-power",
  },
  original: {
    name: "Original Spheres of Power",
    label: "Original",
    coreBook: "spheres-of-power",
  },
};

/** Display name and pill label of an edition. */
export function editionLabels(edition: PowerEdition): {
  name: string;
  label: string;
} {
  return EDITIONS[edition];
}

/** The Power edition of an entry; `undefined` for shared and non-Power ones. */
export function powerEntryEdition(
  entry: EditionEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): PowerEdition | undefined {
  if (entry.system !== "power") return undefined;
  return resolveEffectivePowerEdition(
    bookMetaMap.get(entry.sourceBook),
    entry.edition,
    entry.system,
  );
}

/** The edition-independent pairing key: parent scope plus canonical id. */
function pairingKey<T extends EditionEntry>(
  entry: T,
  scopeOf?: EditionScope<T>,
): string {
  const scope = scopeOf?.(entry);
  const id = entry.canonicalId ?? entry.id;
  return scope ? `${scope}/${id}` : id;
}

function editionKey<T extends EditionEntry>(
  edition: PowerEdition,
  entry: T,
  scopeOf?: EditionScope<T>,
): string {
  return `${edition}:${pairingKey(entry, scopeOf)}`;
}

/** Core book first, then the unsuffixed id, then id order. */
function compareCounterparts(
  a: EditionEntry,
  b: EditionEntry,
  coreBook: string | undefined,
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
  bookMetaMap: ReadonlyMap<string, BookMeta>,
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
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): T | undefined {
  const { coreBook } = EDITIONS[edition];
  return candidates
    .filter((entry) => powerEntryEdition(entry, bookMetaMap) === edition)
    .sort((a, b) => compareCounterparts(a, b, coreBook))[0];
}

/** The same entry of one other edition, from an `indexPowerEditions` index. */
function findEditionEntry<T extends EditionEntry>(
  entry: T,
  edition: PowerEdition,
  editionIndex: Map<string, T>,
  scopeOf?: EditionScope<T>,
): T | undefined {
  return editionIndex.get(editionKey(edition, entry, scopeOf));
}

/** Every other edition in switcher order. */
function otherEditions(current: PowerEdition): PowerEdition[] {
  return SWITCHER_ORDER.filter((edition) => edition !== current);
}

/** The counterpart links of an entry, from an `indexPowerEditions` index. */
function findEditionCounterparts<T extends EditionEntry>(
  entry: T,
  currentEdition: PowerEdition,
  editionIndex: Map<string, T>,
  hrefOf: (other: T) => string,
  scopeOf?: EditionScope<T>,
): EditionCounterpart[] {
  return otherEditions(currentEdition).flatMap((edition) => {
    const other = findEditionEntry(entry, edition, editionIndex, scopeOf);
    return other
      ? [{ edition, label: EDITIONS[edition].label, href: hrefOf(other) }]
      : [];
  });
}

/**
 * Edition data for every Power entry that has an edition, keyed "system:id".
 * Pass only entries that have a route: an entry without one is no counterpart.
 */
export function buildEditionInfo<T extends EditionEntry & { system: string }>(
  entries: Iterable<T>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  { hrefOf, scopeOf }: EditionPairing<T>,
): Map<string, EditionInfo> {
  const all = Array.from(entries);
  const index = indexPowerEditions(all, bookMetaMap, scopeOf);
  const info = new Map<string, EditionInfo>();
  for (const entry of all) {
    const currentEdition = powerEntryEdition(entry, bookMetaMap);
    if (!currentEdition) continue;
    info.set(
      systemIdKey(entry.system, entry.id),
      makeEditionInfo(
        currentEdition,
        findEditionCounterparts(entry, currentEdition, index, hrefOf, scopeOf),
      ),
    );
  }
  return info;
}

/**
 * Pairing keys of every entry that has a Polished edition. Pass the entries of
 * one type (and one parent scope policy); the keys are edition-independent.
 */
export function buildSupersededByPolishedKeys<T extends EditionEntry>(
  entries: Iterable<T>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  scopeOf?: EditionScope<T>,
): Set<string> {
  const keys = new Set<string>();
  for (const entry of entries) {
    if (powerEntryEdition(entry, bookMetaMap) === "polished") {
      keys.add(pairingKey(entry, scopeOf));
    }
  }
  return keys;
}

/** Entry types whose parent sphere can be superseded as a whole. */
const SPHERE_CHILD_TYPES: ReadonlySet<string> = new Set([
  "talent",
  "feat",
  "drawback",
]);

/**
 * The id of every Power sphere that a Polished sphere replaces (such as
 * `dark-usop`). Pass it to the checkers below so the children of a replaced
 * sphere are superseded too, even when no Polished entry shares their id.
 */
export function supersededSphereIdsByPolished(
  spheres: Iterable<SphereEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): Set<string> {
  const all = Array.from(spheres);
  const isSuperseded = supersededByPolishedChecker(all, bookMetaMap);
  return new Set(all.filter(isSuperseded).map((sphere) => sphere.id));
}

/** Every parent sphere id of an entry: its sphere, dual sphere and spheres. */
function parentSphereIds(entry: EditionEntry): string[] {
  return [entry.sphere, entry.dualSphere, ...(entry.spheres ?? [])].filter(
    (id): id is string => id !== undefined,
  );
}

/** Whether the entry is a child of a sphere that a Polished sphere replaces. */
function hasSupersededParentSphere(
  entry: EditionEntry,
  supersededSphereIds: ReadonlySet<string> | undefined,
): boolean {
  if (!supersededSphereIds || !SPHERE_CHILD_TYPES.has(entry.type ?? "")) {
    return false;
  }
  return parentSphereIds(entry).some((id) => supersededSphereIds.has(id));
}

/**
 * Whether a Polished rework replaces this entry. Ultimate and edition-neutral
 * Power entries qualify; a neutral entry with a Polished counterpart in the
 * same scope would otherwise duplicate it in Polished mode. A sphere child
 * also qualifies when its whole parent sphere is superseded.
 */
function isSupersededByPolished<T extends EditionEntry>(
  entry: T,
  keys: ReadonlySet<string>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  scopeOf?: EditionScope<T>,
  supersededSphereIds?: ReadonlySet<string>,
): boolean {
  if (entry.system !== "power") return false;
  const edition = powerEntryEdition(entry, bookMetaMap);
  if (edition === "polished" || edition === "original") return false;
  return (
    hasSupersededParentSphere(entry, supersededSphereIds) ||
    keys.has(pairingKey(entry, scopeOf))
  );
}

/**
 * A checker for one entry type: is an Ultimate or edition-neutral Power entry
 * replaced by a Polished rework? Built once per list or page from every entry
 * of that type. `supersededSphereIds` (from `supersededSphereIdsByPolished`)
 * cascades a replaced parent sphere onto its talents, feats and drawbacks.
 */
export function supersededByPolishedChecker<T extends EditionEntry>(
  entries: Iterable<T>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  scopeOf?: EditionScope<T>,
  supersededSphereIds?: ReadonlySet<string>,
): (entry: T) => boolean {
  const keys = buildSupersededByPolishedKeys(entries, bookMetaMap, scopeOf);
  return (entry) =>
    isSupersededByPolished(
      entry,
      keys,
      bookMetaMap,
      scopeOf,
      supersededSphereIds,
    );
}

/**
 * `{system}:{id}` keys of the entries that a Polished rework replaces. Keys
 * carry the system so a same-id entry in another system is never hidden.
 */
export function supersededKeysByPolished<T extends EditionEntry>(
  entries: Iterable<T>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  scopeOf?: EditionScope<T>,
  supersededSphereIds?: ReadonlySet<string>,
): Set<string> {
  const all = Array.from(entries);
  const isSuperseded = supersededByPolishedChecker(
    all,
    bookMetaMap,
    scopeOf,
    supersededSphereIds,
  );
  return new Set(all.filter(isSuperseded).map(supersededEntryKey));
}

/** The key that `supersededKeysByPolished` sets hold for one entry. */
export function supersededEntryKey(entry: {
  system?: string;
  id: string;
}): string {
  return systemIdKey(entry.system ?? "", entry.id);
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

export const CLASS_FEATURE_PAIRING: EditionPairing<ClassFeatureEntry> = {
  scopeOf: (feature) =>
    canonicalClassId(feature.className, feature.canonicalClassName),
  hrefOf: classFeatureDetailPath,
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

type ArchetypeFeaturePairingRecord = {
  id: string;
  canonicalId?: string;
  system: string;
  sourceBook: string;
  edition?: PowerEdition;
  className: string;
  canonicalClassName?: string;
  archetypeId: string;
  canonicalArchetypeId?: string;
  isAlternateClassFeature?: boolean;
};

/** Archetype features pair within their canonical class and archetype (or ACF) scope. */
export const ARCHETYPE_FEATURE_PAIRING: EditionPairing<ArchetypeFeaturePairingRecord> =
  {
    scopeOf: (feature) => {
      const cls = canonicalClassId(
        feature.className,
        feature.canonicalClassName,
      );
      if (feature.isAlternateClassFeature) return `${cls}:acf`;
      const arc = canonicalClassId(
        feature.archetypeId,
        feature.canonicalArchetypeId,
      );
      return `${cls}:${arc}`;
    },
    hrefOf: (feature) => archetypeFeatureDetailPath(feature, feature.className),
  };

/** Drawbacks pair within their kind/sphere scope so general and sphere drawbacks never cross-pair. */
export const DRAWBACK_PAIRING: EditionPairing<DrawbackEntry> = {
  scopeOf: (drawback) => {
    if (drawback.drawbackKind === "sphere" && drawback.sphere) {
      return canonicalSphereId(drawback.sphere, drawback.canonicalSphere);
    }
    if (drawback.drawbackKind === "dual-sphere") {
      return (drawback.spheres ?? [])
        .map((s) => canonicalSphereId(s))
        .sort()
        .join("+");
    }
    return "general";
  },
  hrefOf: drawbackDetailPath,
};

export const BOON_PAIRING: EditionPairing<BoonEntry> = {
  hrefOf: boonDetailPath,
};

export const TRADITION_PAIRING: EditionPairing<TraditionEntry> = {
  hrefOf: traditionDetailPath,
};

/** Feats pair by canonical id alone; the feat route comes from its category. */
export function featPairing(
  tagMap: ReadonlyMap<string, TagEntry>,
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
  sphereIndex?: ReadonlyMap<string, SphereEntry>,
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

type TalentEditionIndex = {
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  /** Talents by edition, canonical sphere, and canonical id. */
  talents: Map<string, TalentEntry>;
  /** Spheres by edition and canonical id. */
  spheres: Map<string, SphereEntry>;
  /** "system:id" of every sphere that has a route. */
  sphereKeys: Set<string>;
};

/** A talent pairs within its canonical sphere. */
export const TALENT_SCOPE: EditionScope<TalentEntry> = (talent) =>
  canonicalSphereId(talent.sphere, talent.canonicalSphere);

/** Build once per `getStaticPaths()`; each talent route then looks itself up. */
export function buildTalentEditionIndex(
  talents: Iterable<TalentEntry>,
  spheres: Iterable<SphereEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): TalentEditionIndex {
  const sphereList = Array.from(spheres);
  return {
    bookMetaMap,
    talents: indexPowerEditions(talents, bookMetaMap, TALENT_SCOPE),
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
  edition: PowerEdition,
  index: TalentEditionIndex,
): string | undefined {
  const matched = findEditionEntry(route, edition, index.spheres);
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
  const counterparts = otherEditions(currentEdition).flatMap((edition) => {
    const other = findEditionEntry(
      talent,
      edition,
      index.talents,
      TALENT_SCOPE,
    );
    const sphereId = other && counterpartSphereId(other, route, edition, index);
    return other && sphereId
      ? [
          {
            edition,
            label: EDITIONS[edition].label,
            href: talentHref(other, sphereId),
          },
        ]
      : [];
  });
  return makeEditionInfo(currentEdition, counterparts);
}
