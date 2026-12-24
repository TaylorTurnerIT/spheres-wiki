/**
 * Pure rules of the archetype swapper (SPEC V45-V47): which selections
 * conflict, and what a valid selection does to the class features.
 */

export interface SwapFeature {
  featureId: string;
  name: string;
  /** Optional standalone detail URL for this archetype feature or ACF */
  href?: string;
  archetypeId: string;
  level: number | number[];
  replaces: string[];
  alters: string[];
  mutuallyExclusive: boolean;
  nonExclusiveTargets?: string[];
  compatibleWith?: string[];
  classOverrides: Record<string, string>;
  /** Optional rendered rules HTML used for level-bound conflict checks */
  html?: string;
}

export const CLASS_OVERRIDE_LABELS: Readonly<Record<string, string>> = {
  alignment: "alignment",
  hitDie: "hit die",
  startingWealth: "starting wealth",
  classSkills: "class skills",
  skillRanks: "skill ranks",
  babProgression: "base attack bonus",
  fortSaveProgression: "Fortitude save",
  refSaveProgression: "Reflex save",
  willSaveProgression: "Will save",
  savingThrows: "saving throws",
};

/** Human-readable label for a `classOverrides` property key. */
export function classOverrideLabel(key: string): string {
  return CLASS_OVERRIDE_LABELS[key] ?? key;
}

type ConflictKind = "replace" | "replace-alter" | "alter" | "override";

interface ArchetypeConflict {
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

function isExclusiveClaim(claim: Claim): boolean {
  if (!claim.feature.mutuallyExclusive) return false;
  return !claim.feature.nonExclusiveTargets?.includes(claim.target);
}

/** Only different archetypes conflict, and only when both claims are exclusive. */
function isExclusivePair(a: Claim, b: Claim): boolean {
  if (a.feature.archetypeId === b.feature.archetypeId) return false;
  if (
    a.feature.compatibleWith?.includes(b.feature.archetypeId) ||
    b.feature.compatibleWith?.includes(a.feature.archetypeId)
  ) {
    return false;
  }
  return isExclusiveClaim(a) && isExclusiveClaim(b);
}

function sameTarget(a: Claim, b: Claim): boolean {
  if (a.target !== b.target) return false;
  return (a.touch === "override") === (b.touch === "override");
}

function disjointBoundReplace(
  a: Claim,
  b: Claim,
  baseNames?: ReadonlyMap<string, string>,
): boolean {
  if (a.touch !== "replace" || b.touch !== "replace") return false;
  const baseName = baseNames?.get(a.target);
  if (!baseName || !a.feature.html || !b.feature.html) return false;
  const levelsA = boundLevels(a.feature.html, baseName);
  const levelsB = boundLevels(b.feature.html, baseName);
  if (levelsA.length === 0 || levelsB.length === 0) return false;
  return !levelsA.some((level) => levelsB.includes(level));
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

function indexClaimsByTarget(claims: readonly Claim[]): Map<string, Claim[]> {
  const byTarget = new Map<string, Claim[]>();
  for (const claim of claims) {
    const bucket = byTarget.get(claim.target);
    if (bucket) bucket.push(claim);
    else byTarget.set(claim.target, [claim]);
  }
  return byTarget;
}

function claimsConflict(
  mine: Claim,
  other: Claim,
  baseNames?: ReadonlyMap<string, string>,
): boolean {
  if (!sameTarget(mine, other)) return false;
  if (!isExclusivePair(mine, other)) return false;
  return !disjointBoundReplace(mine, other, baseNames);
}

function forEachSelfConflictPair(
  claims: readonly Claim[],
  baseNames: ReadonlyMap<string, string> | undefined,
  onConflict: (conflict: ArchetypeConflict) => boolean,
): void {
  for (let i = 0; i < claims.length; i++) {
    const mine = claims[i];
    for (let j = i + 1; j < claims.length; j++) {
      const other = claims[j];
      if (!claimsConflict(mine, other, baseNames)) continue;
      if (onConflict(toConflict(mine, other))) return;
    }
  }
}

function forEachConflictPair(
  left: readonly SwapFeature[],
  right: readonly SwapFeature[],
  baseNames: ReadonlyMap<string, string> | undefined,
  onConflict: (conflict: ArchetypeConflict) => boolean,
): void {
  const leftClaims = left.flatMap(claimsOf);
  if (left === right) {
    forEachSelfConflictPair(leftClaims, baseNames, onConflict);
    return;
  }
  const rightByTarget = indexClaimsByTarget(right.flatMap(claimsOf));
  for (const mine of leftClaims) {
    const candidates = rightByTarget.get(mine.target);
    if (!candidates) continue;
    for (const other of candidates) {
      if (!claimsConflict(mine, other, baseNames)) continue;
      if (onConflict(toConflict(mine, other))) return;
    }
  }
}

function conflictsBetween(
  left: readonly SwapFeature[],
  right: readonly SwapFeature[],
  baseNames?: ReadonlyMap<string, string>,
): ArchetypeConflict[] {
  const conflicts: ArchetypeConflict[] = [];
  forEachConflictPair(left, right, baseNames, (conflict) => {
    conflicts.push(conflict);
    return false;
  });
  return conflicts;
}

function hasConflictBetween(
  left: readonly SwapFeature[],
  right: readonly SwapFeature[],
  baseNames?: ReadonlyMap<string, string>,
): boolean {
  let found = false;
  forEachConflictPair(left, right, baseNames, () => {
    found = true;
    return true;
  });
  return found;
}

/** The most severe conflict among the features of the selected archetypes. */
export function findArchetypeConflict(
  features: readonly SwapFeature[],
  baseNames?: ReadonlyMap<string, string>,
): ArchetypeConflict | null {
  const [conflict] = conflictsBetween(features, features, baseNames).sort(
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
      ? `class property (${classOverrideLabel(target)})`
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
  baseNames?: ReadonlyMap<string, string>,
): boolean {
  const selectedSet = new Set(selectedIds);
  const mine = features.filter((f) => f.archetypeId === candidateId);
  const theirs = features.filter((f) => selectedSet.has(f.archetypeId));
  return !hasConflictBetween(mine, theirs, baseNames);
}

export function minLevel(level: number | number[]): number {
  return Array.isArray(level) ? Math.min(...level) : level;
}

function hasLevel(level: number | number[], wanted: number): boolean {
  return Array.isArray(level) ? level.includes(wanted) : level === wanted;
}

function nearestLevelFor(level: number | number[], wanted: number): number {
  const levels = Array.isArray(level) ? level : [level];
  const earlier = levels.filter((value) => value <= wanted);
  return earlier.length > 0 ? Math.max(...earlier) : Math.min(...levels);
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
  const anchored = replacers.map((f) => ({
    feature: f,
    rank: nearestLevelFor(f.level, level),
  }));
  const earlier = anchored.filter((item) => item.rank <= level);
  const target =
    earlier.length > 0
      ? Math.max(...earlier.map((item) => item.rank))
      : Math.min(...anchored.map((item) => item.rank));
  return anchored
    .filter((item) => item.rank === target)
    .map((item) => item.feature);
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

const WORD_ORDINALS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
};

const WORD_ORDINAL_PATTERN = Object.keys(WORD_ORDINALS).join("|");
const SINGLE_ORDINAL = String.raw`(?:\d+(?:st|nd|rd|th)|${WORD_ORDINAL_PATTERN})`;
const ORDINALS = `${SINGLE_ORDINAL}(?:(?:,? (?:and|or)|,) ${SINGLE_ORDINAL})*`;
const HYPHEN_ORDINALS = `${SINGLE_ORDINAL}-?(?:(?:,? (?:and|or)|,) ${SINGLE_ORDINAL}-?)*`;
const CARDINALS = String.raw`\d+(?:(?:,? (?:and|or)|,) \d+)*`;
const REPLACES_CLAUSE_RE = /\breplaces\b((?:(?! - )[^.;—–])*)/gi;
const LEVEL_NUMBER_RE = new RegExp(
  `\\d+|\\b(?:${WORD_ORDINAL_PATTERN})\\b`,
  "gi",
);
const BOUND_LEVEL_PATTERNS_CACHE = new Map<string, readonly RegExp[]>();

export const SHORT_BASE_ALIASES: Record<string, readonly string[]> = {
  "bestial trait": ["bestial talent"],
  "combat feat": ["bonus feat", "bonus combat feat"],
  "magic talent": ["bonus talent", "talent"],
  "reaper cult": ["cult"],
};

const plainText = (text: string) =>
  text
    .replace(/<[^>]*>/g, " ")
    .replaceAll("’", "'")
    .replace(/\s+/g, " ");

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function targetNamePattern(baseName: string): string {
  const stripped = plainText(baseName)
    .replace(/ ?\((?:ex|su|sp)\)$/i, "")
    .replace(/s$/i, "");
  const aliases = SHORT_BASE_ALIASES[stripped.toLowerCase()] ?? [];
  const variants = [stripped, ...aliases].map(escapeRegex);
  return variants.length > 1 ? `(?:${variants.join("|")})` : variants[0];
}

function compiledBoundLevelPatterns(baseName: string): readonly RegExp[] {
  const cached = BOUND_LEVEL_PATTERNS_CACHE.get(baseName);
  if (cached) return cached;
  const name = targetNamePattern(baseName);
  const atTarget = `\\b${name}s?(?: ability| class feature)?(?: normally)?(?: (?:gained|selected|chosen)(?: by [^.;]*?)?)? at`;
  const compiled = [
    `${atTarget} (${ORDINALS}) levels?`,
    `${atTarget} levels (${CARDINALS})\\b`,
    `${atTarget} level (\\d+)\\b`,
    `\\b(${HYPHEN_ORDINALS})[- ]level ${name}`,
  ].map((pattern) => new RegExp(pattern, "gi"));
  BOUND_LEVEL_PATTERNS_CACHE.set(baseName, compiled);
  return compiled;
}

function extractLevelNumbers(segment: string): number[] {
  return (segment.match(LEVEL_NUMBER_RE) ?? [])
    .map((token) => WORD_ORDINALS[token.toLowerCase()] ?? Number(token))
    .filter((value) => Number.isFinite(value));
}

function extractLevelsFromClause(
  clause: string,
  patterns: readonly RegExp[],
): number[] {
  return patterns
    .flatMap((pattern) => Array.from(clause.matchAll(pattern)))
    .flatMap((match) => extractLevelNumbers(match[1]));
}

/**
 * The levels of `baseName` that a feature's rules say it replaces, such as
 * "replaces the bonus feat gained at 8th level", "at first level",
 * "4th- and 8th-level bonus feats", or "at level 4". Empty means the whole feature.
 */
export function boundLevels(html: string, baseName: string): number[] {
  const patterns = compiledBoundLevelPatterns(baseName);
  const text = plainText(html);
  const clauses = Array.from(
    text.matchAll(REPLACES_CLAUSE_RE),
    (match) => match[1],
  );
  const seen = new Set<number>();
  const levels: number[] = [];
  for (const clause of clauses) {
    for (const level of extractLevelsFromClause(clause, patterns)) {
      if (!seen.has(level)) {
        seen.add(level);
        levels.push(level);
      }
    }
  }
  return levels;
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

function pickSlot(
  replaces: readonly string[],
  baseIds: ReadonlySet<string>,
  taken: ReadonlySet<string>,
  baseLevels?: ReadonlyMap<string, number>,
): string | null {
  const candidates = replaces.filter((id) => baseIds.has(id) && !taken.has(id));
  if (candidates.length === 0) return null;
  if (!baseLevels) return candidates[0];
  return [...candidates].sort(
    (a, b) => (baseLevels.get(a) ?? 99) - (baseLevels.get(b) ?? 99),
  )[0];
}

function planCards<F extends SwapFeature>(
  features: readonly F[],
  baseIds: ReadonlySet<string>,
  kept: ReadonlySet<string>,
  baseLevels?: ReadonlyMap<string, number>,
): SwapCard<F>[] {
  const taken = new Set<string>(kept);
  return features
    .filter((feature) => needsCard(feature, baseIds))
    .map((feature) => {
      const slot = pickSlot(feature.replaces, baseIds, taken, baseLevels);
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

/** Return unique features by `featureId` in deterministic `(minLevel, featureId)` order. */
export function orderUniqueSwapFeatures<F extends SwapFeature>(
  features: readonly F[],
): F[] {
  const seen = new Set<string>();
  const unique: F[] = [];
  for (const feature of features) {
    if (seen.has(feature.featureId)) continue;
    seen.add(feature.featureId);
    unique.push(feature);
  }
  return unique.sort(
    (a, b) =>
      minLevel(a.level) - minLevel(b.level) ||
      a.featureId.localeCompare(b.featureId),
  );
}

/** What a conflict-free selection does to the class features `baseIds`. */
export function planArchetypeSwap<F extends SwapFeature>(
  baseIds: ReadonlySet<string>,
  features: readonly F[],
  kept: ReadonlySet<string> = new Set(),
  baseLevels?: ReadonlyMap<string, number>,
): SwapPlan<F> {
  const ordered = orderUniqueSwapFeatures(features);
  const replaced = groupByBase(ordered, baseIds, (f) => f.replaces);
  const cards = planCards(ordered, baseIds, kept, baseLevels);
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
