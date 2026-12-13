/**
 * Pure rules of the archetype swapper (SPEC V45-V47): which selections
 * conflict, and what a valid selection does to the class features.
 */

export interface SwapFeature {
  featureId: string;
  name: string;
  archetypeId: string;
  level: number | number[];
  replaces: string[];
  alters: string[];
  mutuallyExclusive: boolean;
  classOverrides: Record<string, string>;
}

export type ConflictKind = "replace" | "replace-alter" | "alter" | "override";

export interface ArchetypeConflict {
  kind: ConflictKind;
  /** Base feature id, or the class property for `override` */
  target: string;
  /** Archetype ids; for `replace-alter` the first one replaces */
  first: string;
  second: string;
}

export interface SwapCard<F extends SwapFeature> {
  feature: F;
  /** Base feature card that this feature takes over; null adds a new card */
  slot: string | null;
}

export interface SwapAlteration<F extends SwapFeature> {
  feature: F;
  /** Base feature id that the feature alters */
  targetId: string;
  /** Card that shows the alteration: the base card, or its replacement */
  hostId: string;
  /** True when the feature text is already on the feature's own card */
  reference: boolean;
}

export interface SwapPlan<F extends SwapFeature> {
  /** Base feature id → features that replace it, lowest level first */
  replaced: Map<string, F[]>;
  /** Base feature id → features that alter it, lowest level first */
  altered: Map<string, F[]>;
  cards: SwapCard<F>[];
  /** Replaced base cards that no feature takes over */
  hidden: string[];
  alterations: SwapAlteration<F>[];
  /** Base feature ids that are replaced at some levels only, so their card stays */
  kept: ReadonlySet<string>;
}

type Touch = "replace" | "alter" | "override";

interface Claim {
  feature: SwapFeature;
  touch: Touch;
  target: string;
}

const CONFLICT_ORDER: ConflictKind[] = [
  "replace",
  "replace-alter",
  "alter",
  "override",
];

function claimsOf(feature: SwapFeature): Claim[] {
  const claim =
    (touch: Touch) =>
    (target: string): Claim => ({ feature, touch, target });
  return [
    ...feature.replaces.map(claim("replace")),
    ...feature.alters.map(claim("alter")),
    ...Object.keys(feature.classOverrides).map(claim("override")),
  ];
}

/** Only different archetypes conflict; the features of one stack. */
function isExclusivePair(a: SwapFeature, b: SwapFeature): boolean {
  if (a.archetypeId === b.archetypeId) return false;
  return a.mutuallyExclusive || b.mutuallyExclusive;
}

function sameTarget(a: Claim, b: Claim): boolean {
  if (a.target !== b.target) return false;
  return (a.touch === "override") === (b.touch === "override");
}

function conflictKind(a: Touch, b: Touch): ConflictKind {
  return a === b ? a : "replace-alter";
}

function toConflict(a: Claim, b: Claim): ArchetypeConflict {
  const swap = a.touch === "alter" && b.touch === "replace";
  const [first, second] = swap ? [b, a] : [a, b];
  return {
    kind: conflictKind(a.touch, b.touch),
    target: a.target,
    first: first.feature.archetypeId,
    second: second.feature.archetypeId,
  };
}

function conflictsBetween(
  left: readonly SwapFeature[],
  right: readonly SwapFeature[],
): ArchetypeConflict[] {
  const theirs = right.flatMap(claimsOf);
  return left.flatMap(claimsOf).flatMap((mine) =>
    theirs
      .filter((other) => sameTarget(mine, other))
      .filter((other) => isExclusivePair(mine.feature, other.feature))
      .map((other) => toConflict(mine, other)),
  );
}

/** The most severe conflict among the features of the selected archetypes. */
export function findArchetypeConflict(
  features: readonly SwapFeature[],
): ArchetypeConflict | null {
  const [conflict] = conflictsBetween(features, features).sort(
    (a, b) => CONFLICT_ORDER.indexOf(a.kind) - CONFLICT_ORDER.indexOf(b.kind),
  );
  return conflict ?? null;
}

/** The sentence that the class page shows for a conflict. */
export function describeConflict(
  conflict: ArchetypeConflict,
  archetypeName: (id: string) => string,
  baseName: (id: string) => string,
): string {
  const { kind, target } = conflict;
  const first = archetypeName(conflict.first);
  const second = archetypeName(conflict.second);
  const subject =
    kind === "override"
      ? `class property (${target})`
      : `feature (${baseName(target)})`;
  return kind === "replace-alter"
    ? `Archetype ${first} replaces and ${second} alters the same ${subject}.`
    : `Archetypes ${first} and ${second} both attempt to ${kind} the same ${subject}.`;
}

/** Can `candidateId` join the selected archetypes? */
export function isArchetypeCompatible(
  candidateId: string,
  selectedIds: readonly string[],
  features: readonly SwapFeature[],
): boolean {
  const mine = features.filter((f) => f.archetypeId === candidateId);
  const theirs = features.filter((f) => selectedIds.includes(f.archetypeId));
  return conflictsBetween(mine, theirs).length === 0;
}

export function minLevel(level: number | number[]): number {
  return Array.isArray(level) ? Math.min(...level) : level;
}

function hasLevel(level: number | number[], wanted: number): boolean {
  return Array.isArray(level) ? level.includes(wanted) : level === wanted;
}

/**
 * The replacements to name in the progression table at one level: the ones
 * gained at that level, else the latest one gained before it.
 */
export function pickReplacers<F extends SwapFeature>(
  replacers: readonly F[],
  level: number,
): F[] {
  const exact = replacers.filter((f) => hasLevel(f.level, level));
  if (exact.length > 0) return exact;
  const levels = replacers.map((f) => minLevel(f.level));
  const earlier = levels.filter((value) => value <= level);
  const nearest =
    earlier.length > 0 ? Math.max(...earlier) : Math.min(...levels);
  return replacers.filter((f) => minLevel(f.level) === nearest);
}

function groupByBase<F extends SwapFeature>(
  features: readonly F[],
  baseIds: ReadonlySet<string>,
  idsOf: (feature: F) => string[],
): Map<string, F[]> {
  const groups = new Map<string, F[]>();
  for (const feature of features) {
    for (const id of idsOf(feature).filter((id) => baseIds.has(id))) {
      groups.set(id, [...(groups.get(id) ?? []), feature]);
    }
  }
  return groups;
}

/** A feature needs a card when it replaces something or alters nothing here. */
function needsCard(
  feature: SwapFeature,
  baseIds: ReadonlySet<string>,
): boolean {
  if (feature.replaces.length > 0) return true;
  return !feature.alters.some((id) => baseIds.has(id));
}

const ORDINALS = String.raw`\d+(?:st|nd|rd|th)(?:(?:,? (?:and|or)|,) \d+(?:st|nd|rd|th))*`;
const CARDINALS = String.raw`\d+(?:(?:,? (?:and|or)|,) \d+)*`;

const plainText = (text: string) =>
  text
    .replace(/<[^>]*>/g, " ")
    .replaceAll("’", "'")
    .replace(/\s+/g, " ");

/**
 * The levels of `baseName` that a feature's rules say it replaces, such as
 * "replaces the bonus feat gained at 8th level" or "at level 4". Empty means
 * the whole feature.
 */
export function boundLevels(html: string, baseName: string): number[] {
  const name = plainText(baseName)
    .replace(/ ?\((?:ex|su|sp)\)$/i, "")
    .replace(/s$/i, "")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const atTarget = `\\breplaces\\b[^.;]*?\\b${name}s?(?: ability| class feature)?(?: normally)?(?: (?:gained|selected)(?: by [^.;]*?)?)? at`;
  const patterns = [
    `${atTarget} (${ORDINALS}) levels?`,
    `${atTarget} levels (${CARDINALS})\\b`,
    `${atTarget} level (\\d+)\\b`,
    `\\breplaces\\b[^.;]*?\\b(\\d+(?:st|nd|rd|th))[- ]level ${name}`,
  ];
  const text = plainText(html);
  return patterns
    .flatMap((pattern) => Array.from(text.matchAll(new RegExp(pattern, "gi"))))
    .flatMap((match) => match[1].match(/\d+/g) ?? [])
    .map(Number);
}

/**
 * The base features that stay on the page: every replacer names its levels, and
 * those levels are not all the levels that grant the base feature.
 */
export function partlyReplaced(
  features: readonly (SwapFeature & { html: string })[],
  baseNames: ReadonlyMap<string, string>,
  grantLevels: (id: string) => readonly number[],
): Set<string> {
  const isPartial = ([id, name]: [string, string]) => {
    const bounds = features
      .filter((f) => f.replaces.includes(id))
      .map((f) => boundLevels(f.html, name));
    if (bounds.some((levels) => levels.length === 0)) return false;
    const taken = new Set(bounds.flat());
    return taken.size > 0 && grantLevels(id).some((l) => !taken.has(l));
  };
  return new Set([...baseNames].filter(isPartial).map(([id]) => id));
}

function planCards<F extends SwapFeature>(
  features: readonly F[],
  baseIds: ReadonlySet<string>,
  kept: ReadonlySet<string>,
): SwapCard<F>[] {
  const taken = new Set<string>(kept);
  return features
    .filter((feature) => needsCard(feature, baseIds))
    .map((feature) => {
      const slot =
        feature.replaces.find((id) => baseIds.has(id) && !taken.has(id)) ??
        null;
      if (slot) taken.add(slot);
      return { feature, slot };
    });
}

function alterationsOf<F extends SwapFeature>(
  feature: F,
  baseIds: ReadonlySet<string>,
  replaced: Map<string, F[]>,
  kept: ReadonlySet<string>,
): SwapAlteration<F>[] {
  const hosts = new Set<string>([feature.featureId]);
  const alterations: SwapAlteration<F>[] = [];
  for (const targetId of feature.alters.filter((id) => baseIds.has(id))) {
    const replacer = kept.has(targetId)
      ? undefined
      : replaced.get(targetId)?.[0];
    const hostId = replacer?.featureId ?? targetId;
    if (hosts.has(hostId)) continue;
    hosts.add(hostId);
    alterations.push({
      feature,
      targetId,
      hostId,
      reference: feature.replaces.length > 0,
    });
  }
  return alterations;
}

/** What a conflict-free selection does to the class features `baseIds`. */
export function planArchetypeSwap<F extends SwapFeature>(
  baseIds: ReadonlySet<string>,
  features: readonly F[],
  kept: ReadonlySet<string> = new Set(),
): SwapPlan<F> {
  const ordered = [...features].sort(
    (a, b) => minLevel(a.level) - minLevel(b.level),
  );
  const replaced = groupByBase(ordered, baseIds, (f) => f.replaces);
  const cards = planCards(ordered, baseIds, kept);
  const slots = new Set(cards.map((card) => card.slot));
  return {
    replaced,
    altered: groupByBase(ordered, baseIds, (f) => f.alters),
    cards,
    hidden: [...replaced.keys()].filter(
      (id) => !slots.has(id) && !kept.has(id),
    ),
    alterations: ordered.flatMap((f) =>
      alterationsOf(f, baseIds, replaced, kept),
    ),
    kept,
  };
}
