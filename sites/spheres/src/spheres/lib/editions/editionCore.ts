import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import { resolveEffectivePowerEdition } from "@/spheres/lib/contentPreferences";
import type { BookMeta, PowerEdition, SphereEntry } from "@/spheres/types";
import {
  EDITIONS,
  type EditionCounterpart,
  type EditionInfo,
  makeEditionInfo,
  SWITCHER_ORDER,
} from "./editionUi";

/** Canonical runtime list of supported Spheres of Power editions. */
export const POWER_EDITIONS = ["polished", "ultimate", "original"] as const;

/** Narrow an unknown value to a valid {@link PowerEdition}. */
export function isPowerEdition(value: unknown): value is PowerEdition {
  return value === "polished" || value === "ultimate" || value === "original";
}

/**
 * Explicit compatibility mode for Power edition checks:
 * - `"symmetric"`: pairing, counterpart discovery, and item-to-article links
 *   (`polished <-> ultimate`).
 * - `"layered"`: directional inclusion on a host page (`polished -> ultimate`
 *   allowed so a Polished rework can appear on an unchanged Ultimate sphere
 *   page, while `ultimate -> polished` is rejected).
 */
export type EditionCompatibilityMode = "symmetric" | "layered";

/**
 * Compare two effective Power editions under an explicit compatibility mode.
 * Edition-neutral (`undefined`) entries match every edition; `original` is
 * isolated from both `polished` and `ultimate`.
 */
export function arePowerEditionsCompatible(
  entryEdition: PowerEdition | undefined,
  targetEdition: PowerEdition | undefined,
  mode: EditionCompatibilityMode,
): boolean {
  if (
    entryEdition === undefined ||
    targetEdition === undefined ||
    entryEdition === targetEdition
  ) {
    return true;
  }
  if (entryEdition === "polished" && targetEdition === "ultimate") {
    return true;
  }
  return (
    mode === "symmetric" &&
    entryEdition === "ultimate" &&
    targetEdition === "polished"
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
  counterparts: readonly EditionCounterpart[] | undefined,
): { cacheKey?: string } {
  if (!collEntry?.digest) return {};
  const suffix = (counterparts ?? []).map((c) => `:${c.href}`).join("");
  return { cacheKey: `${collEntry.digest}${suffix}` };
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

/**
 * Whether a Power page should emit `<meta name="robots" content="noindex, follow">`
 * and be excluded from `sitemap-*.xml` so search engines default to Ultimate/Polished.
 */
export function isNoindexPowerEdition(
  book?: Pick<BookMeta, "edition"> | null,
  entryEdition?: PowerEdition,
  system?: string | null,
): boolean {
  return (
    resolveEffectivePowerEdition(book, entryEdition, system) === "original"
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
export function findEditionEntry<T extends EditionEntry>(
  entry: T,
  edition: PowerEdition,
  editionIndex: Map<string, T>,
  scopeOf?: EditionScope<T>,
): T | undefined {
  return editionIndex.get(editionKey(edition, entry, scopeOf));
}

/** Every other edition in switcher order. */
export function otherEditions(current: PowerEdition): PowerEdition[] {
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

/**
 * Whether any parent sphere of a talent, feat, or drawback has been replaced by
 * a Polished rework. Uses `.some(...)` intentionally: dual-sphere entries such
 * as `body-double`, `shade`, and `shadowed-brew-usop` reference abilities from
 * both spheres (e.g. `dark-usop` prerequisites), so replacing either parent
 * supersedes the Ultimate entry in Polished mode.
 */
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
 * also qualifies when any of its parent spheres is superseded.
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
