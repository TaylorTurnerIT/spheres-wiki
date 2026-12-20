// Formal algebraic invariant verifier for the PF1e Archetype Swapper (#277, #279).
// Exhaustively verifies conflict-graph reflexivity and symmetry, maximal
// independent sets (MIS), downward closure, pairwise-vs-joint conflict
// soundness, slot uniqueness, base-feature conservation, alteration host
// validity, and swap algebra idempotence / associativity / commutativity /
// DOM invertibility.

import {
  findArchetypeConflict,
  isArchetypeCompatible,
  partlyReplaced,
  planArchetypeSwap,
  type SwapFeature,
  type SwapPlan,
} from "./archetypeSwap";
import {
  applyArchetypeSwap,
  type RenderedSwapFeature,
  snapshotClassPage,
} from "./archetypeSwapDom";
import { tableLevels } from "./archetypeSwapTable";

/** @public Kind of algebraic or DOM invariant violation detected by the swap verifier. */
export type SwapInvariantViolationKind =
  | "reflexivity-violation"
  | "compatibility-asymmetry"
  | "conflict-graph-asymmetry"
  | "pairwise-false-negative"
  | "maximal-set-unsound"
  | "maximal-set-incomplete"
  | "downward-closure-violation"
  | "upward-conflict-violation"
  | "duplicate-slot-claim"
  | "base-partition-violation"
  | "dangling-alteration-host"
  | "feature-visibility-violation"
  | "idempotence-violation"
  | "associativity-violation"
  | "permutation-non-invariance"
  | "dom-invertibility-violation"
  | "dom-idempotence-violation"
  | "dom-permutation-non-invariance"
  | "dom-associativity-violation"
  | "dom-slot-placement-violation";

/** @public Single formal invariant violation counterexample. */
export interface SwapInvariantViolation {
  readonly classId: string;
  readonly kind: SwapInvariantViolationKind;
  readonly subset: readonly string[];
  readonly detail: string;
}

/** @public Input specification for formal archetype swap verification. */
export interface SwapInvariantInput {
  readonly classId: string;
  readonly baseIds: ReadonlySet<string>;
  readonly baseNames: ReadonlyMap<string, string>;
  readonly baseLevels: ReadonlyMap<string, number>;
  readonly grantLevels: (id: string) => readonly number[];
  readonly archetypeIds: readonly string[];
  readonly features: readonly (SwapFeature & { html: string })[];
  readonly maxSubsetSize?: number;
  readonly maxSubsets?: number;
  readonly maxMaximalSets?: number;
  readonly maxUpwardClosurePairs?: number;
  readonly maxUpwardClosureThirds?: number;
}

/** @public Truncation and sampling accounting for bounded verification passes. */
export interface SwapInvariantTruncation {
  readonly upwardClosurePairsTotal: number;
  readonly upwardClosurePairsChecked: number;
  readonly upwardClosureThirdsTotal: number;
  readonly upwardClosureThirdsChecked: number;
  readonly upwardClosureTruncated: boolean;
  readonly subsetsTruncated: boolean;
  readonly maximalSetsTruncated: boolean;
  readonly downwardClosureSampledCliques: number;
  readonly anyTruncated: boolean;
}

/** @public Verification report returned by `verifyArchetypeSwapInvariants`. */
export interface SwapInvariantReport {
  readonly classId: string;
  readonly checkedPairs: number;
  readonly checkedSubsets: number;
  readonly checkedMaximalSets: number;
  readonly truncation: SwapInvariantTruncation;
  readonly violations: readonly SwapInvariantViolation[];
}

/** @public Input specification for DOM-level archetype swap invariant verification. */
export interface SwapDomInvariantInput {
  readonly classId: string;
  readonly root: HTMLElement;
  readonly features: readonly RenderedSwapFeature[];
  readonly archetypeName: (id: string) => string;
  readonly subsets: readonly (readonly string[])[];
}

type FullSwapFeature = SwapFeature & { html: string };

function sameStringSet(a: Iterable<string>, b: Iterable<string>): boolean {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) return false;
  for (const item of setA) {
    if (!setB.has(item)) return false;
  }
  return true;
}

function groupFeaturesByArchetype(
  features: readonly FullSwapFeature[],
): Map<string, FullSwapFeature[]> {
  const map = new Map<string, FullSwapFeature[]>();
  for (const feature of features) {
    const group = map.get(feature.archetypeId) ?? [];
    group.push(feature);
    map.set(feature.archetypeId, group);
  }
  return map;
}

function collectFeatures(
  subset: readonly string[],
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
  reverseEachGroup = false,
): FullSwapFeature[] {
  const out: FullSwapFeature[] = [];
  for (const id of subset) {
    const group = byArchetype.get(id) ?? [];
    out.push(...(reverseEachGroup ? [...group].reverse() : group));
  }
  return out;
}

function canonicalPlanSignature<F extends SwapFeature>(
  plan: SwapPlan<F>,
): string {
  const serializeMap = (map: ReadonlyMap<string, readonly F[]>) =>
    [...map.entries()].map(([key, list]) => [
      key,
      list.map((f) => f.featureId),
    ]);
  return JSON.stringify({
    cards: plan.cards.map((c) => [c.feature.featureId, c.slot]),
    replaced: serializeMap(plan.replaced),
    altered: serializeMap(plan.altered),
    hidden: plan.hidden,
    kept: [...plan.kept].sort(),
    alterations: plan.alterations.map((a) => [
      a.feature.featureId,
      a.targetId,
      a.hostId,
      a.reference,
    ]),
  });
}

function checkBasePartition<F extends SwapFeature>(
  classId: string,
  subset: readonly string[],
  baseIds: ReadonlySet<string>,
  claimedSlots: ReadonlySet<string>,
  hiddenSet: ReadonlySet<string>,
  plan: SwapPlan<F>,
  violations: SwapInvariantViolation[],
): void {
  for (const id of baseIds) {
    const inSlotted = claimedSlots.has(id);
    const inKept = plan.kept.has(id);
    const inHidden = hiddenSet.has(id);
    if ((inSlotted && inHidden) || (inKept && inHidden)) {
      violations.push({
        classId,
        kind: "base-partition-violation",
        subset,
        detail: `Base feature "${id}" is both visible/kept and hidden.`,
      });
    }
    if (plan.replaced.has(id) && !inSlotted && !inKept && !inHidden) {
      violations.push({
        classId,
        kind: "base-partition-violation",
        subset,
        detail: `Replaced base feature "${id}" vanished from slot/kept/hidden partition.`,
      });
    }
  }
}

function checkPlanInvariants<F extends SwapFeature>(
  classId: string,
  subset: readonly string[],
  baseIds: ReadonlySet<string>,
  selectedFeatures: readonly F[],
  plan: SwapPlan<F>,
): SwapInvariantViolation[] {
  const violations: SwapInvariantViolation[] = [];
  const claimedSlots = new Set<string>();
  const renderedFeatureIds = new Set<string>();

  for (const card of plan.cards) {
    renderedFeatureIds.add(card.feature.featureId);
    if (!card.slot) continue;
    if (claimedSlots.has(card.slot)) {
      violations.push({
        classId,
        kind: "duplicate-slot-claim",
        subset,
        detail: `Base slot "${card.slot}" claimed by multiple replacement cards.`,
      });
    }
    claimedSlots.add(card.slot);
  }

  const hiddenSet = new Set(plan.hidden);
  checkBasePartition(
    classId,
    subset,
    baseIds,
    claimedSlots,
    hiddenSet,
    plan,
    violations,
  );

  const shownIds = new Set<string>(renderedFeatureIds);
  for (const alt of plan.alterations) {
    shownIds.add(alt.feature.featureId);
    const validBaseHost = baseIds.has(alt.hostId) && !hiddenSet.has(alt.hostId);
    const validCardHost = renderedFeatureIds.has(alt.hostId);
    if (!validBaseHost && !validCardHost) {
      violations.push({
        classId,
        kind: "dangling-alteration-host",
        subset,
        detail: `Alteration "${alt.feature.featureId}" targets missing or hidden host "${alt.hostId}".`,
      });
    }
  }

  for (const f of selectedFeatures) {
    if (!shownIds.has(f.featureId)) {
      violations.push({
        classId,
        kind: "feature-visibility-violation",
        subset,
        detail: `Archetype feature "${f.featureId}" is missing from both cards and alterations.`,
      });
    }
  }

  return violations;
}

function checkReflexivity(
  input: SwapInvariantInput,
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
  violations: SwapInvariantViolation[],
): void {
  for (const id of input.archetypeIds) {
    const own = byArchetype.get(id) ?? [];
    if (!isArchetypeCompatible(id, [], input.features, input.baseNames)) {
      violations.push({
        classId: input.classId,
        kind: "reflexivity-violation",
        subset: [id],
        detail: `Archetype "${id}" is incompatible with empty selection.`,
      });
    }
    if (!isArchetypeCompatible(id, [id], input.features, input.baseNames)) {
      violations.push({
        classId: input.classId,
        kind: "reflexivity-violation",
        subset: [id],
        detail: `Archetype "${id}" conflicts with itself.`,
      });
    }
    const selfConflict = findArchetypeConflict(own, input.baseNames);
    if (selfConflict) {
      violations.push({
        classId: input.classId,
        kind: "reflexivity-violation",
        subset: [id],
        detail: `Single archetype "${id}" has internal conflict on "${selfConflict.target}".`,
      });
    }
  }
}

interface UpwardClosureStats {
  readonly pairsTotal: number;
  readonly pairsChecked: number;
  readonly thirdsTotal: number;
  readonly thirdsChecked: number;
}

function checkUpwardConflictClosure(
  input: SwapInvariantInput,
  conflictPairs: readonly (readonly [string, string])[],
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
  violations: SwapInvariantViolation[],
): UpwardClosureStats {
  const maxPairs = input.maxUpwardClosurePairs ?? 25;
  const maxThirds = input.maxUpwardClosureThirds ?? 12;
  const samplePairs = conflictPairs.slice(0, maxPairs);
  const sampleThirds = input.archetypeIds.slice(0, maxThirds);
  for (const [a, b] of samplePairs) {
    for (const c of sampleThirds) {
      if (c === a || c === b) continue;
      const joint = collectFeatures([a, b, c], byArchetype);
      const conflict = findArchetypeConflict(joint, input.baseNames);
      const stillBlocksA = !isArchetypeCompatible(
        a,
        [b, c],
        input.features,
        input.baseNames,
      );
      const stillBlocksB = !isArchetypeCompatible(
        b,
        [a, c],
        input.features,
        input.baseNames,
      );
      if (!conflict || !stillBlocksA || !stillBlocksB) {
        violations.push({
          classId: input.classId,
          kind: "upward-conflict-violation",
          subset: [a, b, c],
          detail: `Adding "${c}" cleared conflict between "${a}" and "${b}".`,
        });
      }
    }
  }
  return {
    pairsTotal: conflictPairs.length,
    pairsChecked: samplePairs.length,
    thirdsTotal: input.archetypeIds.length,
    thirdsChecked: sampleThirds.length,
  };
}

function checkPairwiseSymmetry(
  input: SwapInvariantInput,
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
): {
  compatEdges: Map<string, Set<string>>;
  checkedPairs: number;
  upwardClosure: UpwardClosureStats;
  violations: SwapInvariantViolation[];
} {
  const compatEdges = new Map<string, Set<string>>();
  for (const id of input.archetypeIds) compatEdges.set(id, new Set());
  const violations: SwapInvariantViolation[] = [];
  checkReflexivity(input, byArchetype, violations);

  const conflictPairs: Array<[string, string]> = [];
  let checkedPairs = 0;

  for (let i = 0; i < input.archetypeIds.length; i++) {
    for (let j = i + 1; j < input.archetypeIds.length; j++) {
      const a = input.archetypeIds[i];
      const b = input.archetypeIds[j];
      checkedPairs += 1;
      const ab = isArchetypeCompatible(a, [b], input.features, input.baseNames);
      const ba = isArchetypeCompatible(b, [a], input.features, input.baseNames);
      if (ab !== ba) {
        violations.push({
          classId: input.classId,
          kind: "compatibility-asymmetry",
          subset: [a, b],
          detail: `isArchetypeCompatible("${a}", ["${b}"])=${ab} !== reverse=${ba}.`,
        });
      }
      const confAB = findArchetypeConflict(
        collectFeatures([a, b], byArchetype),
        input.baseNames,
      );
      const confBA = findArchetypeConflict(
        collectFeatures([b, a], byArchetype),
        input.baseNames,
      );
      const pairMatches =
        (confAB === null) === ab &&
        (confBA === null) === ba &&
        confAB?.kind === confBA?.kind;
      if (!pairMatches) {
        violations.push({
          classId: input.classId,
          kind: "conflict-graph-asymmetry",
          subset: [a, b],
          detail: `findArchetypeConflict disagrees with isArchetypeCompatible or order for ("${a}", "${b}").`,
        });
      }
      if (ab && ba) {
        compatEdges.get(a)?.add(b);
        compatEdges.get(b)?.add(a);
      } else {
        conflictPairs.push([a, b]);
      }
    }
  }

  const upwardClosure = checkUpwardConflictClosure(
    input,
    conflictPairs,
    byArchetype,
    violations,
  );
  return { compatEdges, checkedPairs, upwardClosure, violations };
}

interface BoundedEnumerationResult<T> {
  readonly items: T[];
  readonly truncated: boolean;
}

function findMaximalIndependentSets(
  archetypeIds: readonly string[],
  compatEdges: ReadonlyMap<string, ReadonlySet<string>>,
  maxMaximalSets: number,
): BoundedEnumerationResult<string[]> {
  const cliques: string[][] = [];
  let truncated = false;
  if (archetypeIds.length === 0) return { items: cliques, truncated };

  function bronKerbosch(r: string[], p: Set<string>, x: Set<string>): void {
    if (truncated) return;
    if (p.size === 0 && x.size === 0) {
      if (r.length === 0) return;
      if (cliques.length >= maxMaximalSets) {
        truncated = true;
        return;
      }
      cliques.push([...r]);
      return;
    }
    const pivot = p.values().next().value ?? x.values().next().value;
    const pivotNeighbors = pivot
      ? (compatEdges.get(pivot) ?? new Set<string>())
      : new Set<string>();
    for (const v of [...p]) {
      if (truncated) return;
      if (pivotNeighbors.has(v)) continue;
      const neighbors = compatEdges.get(v) ?? new Set<string>();
      const nextP = new Set([...p].filter((u) => neighbors.has(u)));
      const nextX = new Set([...x].filter((u) => neighbors.has(u)));
      r.push(v);
      bronKerbosch(r, nextP, nextX);
      r.pop();
      p.delete(v);
      x.add(v);
    }
  }

  bronKerbosch([], new Set(archetypeIds), new Set());
  return { items: cliques, truncated };
}

function enumerateCompatibleSubsets(
  archetypeIds: readonly string[],
  compatEdges: ReadonlyMap<string, ReadonlySet<string>>,
  maxSubsetSize: number,
  maxSubsets: number,
): BoundedEnumerationResult<string[]> {
  const subsets: string[][] = [];
  let truncated = false;
  const n = archetypeIds.length;

  function dfs(start: number, current: string[]): void {
    if (truncated) return;
    if (current.length > 0) {
      if (subsets.length >= maxSubsets) {
        truncated = true;
        return;
      }
      subsets.push([...current]);
    }
    if (current.length >= maxSubsetSize) return;
    for (let i = start; i < n; i++) {
      const candidate = archetypeIds[i];
      const ok = current.every((existing) =>
        compatEdges.get(existing)?.has(candidate),
      );
      if (ok) {
        current.push(candidate);
        dfs(i + 1, current);
        current.pop();
        if (truncated) return;
      }
    }
  }

  dfs(0, []);
  return { items: subsets, truncated };
}

function subsetsForDownwardClosure(mis: readonly string[]): string[][] {
  if (mis.length <= 1) return [];
  const subsets: string[][] = [];
  if (mis.length <= 6) {
    const total = 1 << mis.length;
    for (let mask = 1; mask < total - 1; mask++) {
      subsets.push(mis.filter((_, idx) => (mask & (1 << idx)) !== 0));
    }
    return subsets;
  }
  for (let i = 0; i < mis.length; i++) {
    subsets.push(mis.filter((_, idx) => idx !== i));
    for (let j = i + 1; j < mis.length; j++) {
      subsets.push([mis[i], mis[j]]);
    }
  }
  return subsets;
}

function allPermutationsOfThree(items: readonly string[]): string[][] {
  const [a, b, c] = items;
  return [
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ];
}

function archetypeOrderPermutations(subset: readonly string[]): string[][] {
  if (subset.length <= 1) return [];
  if (subset.length === 2) return [[subset[1], subset[0]]];
  if (subset.length === 3) return allPermutationsOfThree(subset);
  return [[...subset].reverse(), [...subset.slice(1), subset[0]]];
}

function featuresOfPlan<F extends SwapFeature>(plan: SwapPlan<F>): F[] {
  const seen = new Set<string>();
  const features: F[] = [];
  const add = (feature: F) => {
    if (seen.has(feature.featureId)) return;
    seen.add(feature.featureId);
    features.push(feature);
  };
  for (const card of plan.cards) add(card.feature);
  for (const alt of plan.alterations) add(alt.feature);
  return features;
}

function checkPlanProjection<F extends SwapFeature>(
  subPlan: SwapPlan<F>,
  fullPlan: SwapPlan<F>,
  label: string,
): string | null {
  for (const id of subPlan.replaced.keys()) {
    if (!fullPlan.replaced.has(id)) {
      return `${label} replaced "${id}", which disappeared in the full plan.`;
    }
    if (!subPlan.kept.has(id) && fullPlan.kept.has(id)) {
      return `${label} fully replaced "${id}", but full plan reverted it to kept.`;
    }
  }
  for (const id of subPlan.altered.keys()) {
    if (!fullPlan.altered.has(id)) {
      return `${label} altered "${id}", which disappeared in the full plan.`;
    }
  }
  return null;
}

function checkConflictAssociativity(
  input: SwapInvariantInput,
  subset: readonly string[],
  partA: readonly FullSwapFeature[],
  partB: readonly FullSwapFeature[],
  partC: readonly FullSwapFeature[],
): string | null {
  if (findArchetypeConflict([...partA, ...partB], input.baseNames)) {
    return "Sub-group (A + B) conflicted despite conflict-free full subset.";
  }
  if (findArchetypeConflict([...partB, ...partC], input.baseNames)) {
    return "Sub-group (B + C) conflicted despite conflict-free full subset.";
  }
  const compatAWithBC = isArchetypeCompatible(
    subset[0],
    subset.slice(1),
    input.features,
    input.baseNames,
  );
  const compatCWithAB = isArchetypeCompatible(
    subset[2],
    [subset[0], subset[1], ...subset.slice(3)],
    input.features,
    input.baseNames,
  );
  if (!compatAWithBC || !compatCWithAB) {
    return "Grouped compatibility check disagreed between A+(B+C) and (A+B)+C.";
  }
  return null;
}

function checkAssociativity(
  input: SwapInvariantInput,
  subset: readonly string[],
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
  fullPlan: SwapPlan<FullSwapFeature>,
  expectedKept: ReadonlySet<string>,
  expectedSignature: string,
  violations: SwapInvariantViolation[],
): void {
  if (subset.length < 3) return;
  const partA = collectFeatures([subset[0]], byArchetype);
  const partB = collectFeatures([subset[1]], byArchetype);
  const partC = collectFeatures(subset.slice(2), byArchetype);

  const conflictError = checkConflictAssociativity(
    input,
    subset,
    partA,
    partB,
    partC,
  );
  if (conflictError) {
    violations.push({
      classId: input.classId,
      kind: "associativity-violation",
      subset,
      detail: conflictError,
    });
    return;
  }

  const ab = [...partA, ...partB];
  const bc = [...partB, ...partC];
  const keptAB = partlyReplaced(ab, input.baseNames, input.grantLevels);
  const keptBC = partlyReplaced(bc, input.baseNames, input.grantLevels);
  const planAB = planArchetypeSwap(input.baseIds, ab, keptAB, input.baseLevels);
  const planBC = planArchetypeSwap(input.baseIds, bc, keptBC, input.baseLevels);

  const projError =
    checkPlanProjection(planAB, fullPlan, "(A + B)") ??
    checkPlanProjection(planBC, fullPlan, "(B + C)");
  if (projError) {
    violations.push({
      classId: input.classId,
      kind: "associativity-violation",
      subset,
      detail: projError,
    });
    return;
  }

  const leftAssoc = [...featuresOfPlan(planAB), ...partC];
  const rightAssoc = [...partA, ...featuresOfPlan(planBC)];
  const keptLeft = partlyReplaced(
    leftAssoc,
    input.baseNames,
    input.grantLevels,
  );
  const keptRight = partlyReplaced(
    rightAssoc,
    input.baseNames,
    input.grantLevels,
  );
  const sigLeft = canonicalPlanSignature(
    planArchetypeSwap(input.baseIds, leftAssoc, keptLeft, input.baseLevels),
  );
  const sigRight = canonicalPlanSignature(
    planArchetypeSwap(input.baseIds, rightAssoc, keptRight, input.baseLevels),
  );

  if (
    !sameStringSet(keptLeft, expectedKept) ||
    !sameStringSet(keptRight, expectedKept) ||
    sigLeft !== expectedSignature ||
    sigRight !== expectedSignature
  ) {
    violations.push({
      classId: input.classId,
      kind: "associativity-violation",
      subset,
      detail:
        "Staged composition plan(A+B)+C and A+plan(B+C) diverged from plan(A+B+C).",
    });
  }
}

function checkAlgebraOnSubset(
  input: SwapInvariantInput,
  subset: readonly string[],
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
): SwapInvariantViolation[] {
  const selectedFeatures = collectFeatures(subset, byArchetype);
  const conflict = findArchetypeConflict(selectedFeatures, input.baseNames);
  if (conflict) {
    return [
      {
        classId: input.classId,
        kind: "pairwise-false-negative",
        subset,
        detail: `Pairwise-compatible subset still conflicted on "${conflict.target}" (${conflict.kind}).`,
      },
    ];
  }

  const kept = partlyReplaced(
    selectedFeatures,
    input.baseNames,
    input.grantLevels,
  );
  const forward = planArchetypeSwap(
    input.baseIds,
    selectedFeatures,
    kept,
    input.baseLevels,
  );
  const violations = checkPlanInvariants(
    input.classId,
    subset,
    input.baseIds,
    selectedFeatures,
    forward,
  );
  const sig = canonicalPlanSignature(forward);

  const dupFeatures = [...selectedFeatures, ...selectedFeatures];
  const keptDup = partlyReplaced(
    dupFeatures,
    input.baseNames,
    input.grantLevels,
  );
  const sigDup = canonicalPlanSignature(
    planArchetypeSwap(input.baseIds, dupFeatures, keptDup, input.baseLevels),
  );
  if (!sameStringSet(keptDup, kept) || sigDup !== sig) {
    violations.push({
      classId: input.classId,
      kind: "idempotence-violation",
      subset,
      detail: "Duplicating selected archetype features changed the swap plan.",
    });
  }

  for (const perm of archetypeOrderPermutations(subset)) {
    const permuted = collectFeatures(perm, byArchetype, true);
    const keptPerm = partlyReplaced(
      permuted,
      input.baseNames,
      input.grantLevels,
    );
    const sigPerm = canonicalPlanSignature(
      planArchetypeSwap(input.baseIds, permuted, keptPerm, input.baseLevels),
    );
    if (!sameStringSet(keptPerm, kept) || sigPerm !== sig) {
      violations.push({
        classId: input.classId,
        kind: "permutation-non-invariance",
        subset,
        detail: `Reordering subset to [${perm.join(", ")}] changed the swap plan.`,
      });
      break;
    }
  }

  checkAssociativity(
    input,
    subset,
    byArchetype,
    forward,
    kept,
    sig,
    violations,
  );
  return violations;
}

function checkMisMembershipAndClosure(
  input: SwapInvariantInput,
  mis: readonly string[],
  byArchetype: ReadonlyMap<string, readonly FullSwapFeature[]>,
  violations: SwapInvariantViolation[],
): boolean {
  const misSet = new Set(mis);
  const misFeatures = collectFeatures(mis, byArchetype);

  if (findArchetypeConflict(misFeatures, input.baseNames)) {
    violations.push({
      classId: input.classId,
      kind: "maximal-set-unsound",
      subset: mis,
      detail: "Maximal pairwise-compatible clique has a joint conflict.",
    });
    return false;
  }

  for (const member of mis) {
    const rest = mis.filter((id) => id !== member);
    if (!isArchetypeCompatible(member, rest, input.features, input.baseNames)) {
      violations.push({
        classId: input.classId,
        kind: "maximal-set-unsound",
        subset: mis,
        detail: `Member "${member}" reports incompatible with remaining MIS members.`,
      });
    }
  }

  for (const outsider of input.archetypeIds) {
    if (misSet.has(outsider)) continue;
    const compat = isArchetypeCompatible(
      outsider,
      mis,
      input.features,
      input.baseNames,
    );
    const extendedConflict = findArchetypeConflict(
      [...misFeatures, ...(byArchetype.get(outsider) ?? [])],
      input.baseNames,
    );
    if (compat || !extendedConflict) {
      violations.push({
        classId: input.classId,
        kind: "maximal-set-incomplete",
        subset: [...mis, outsider],
        detail: `Outsider "${outsider}" can still extend maximal independent set.`,
      });
    }
  }

  const downwardClosureSampled = mis.length > 6;
  for (const sub of subsetsForDownwardClosure(mis)) {
    if (
      findArchetypeConflict(
        collectFeatures(sub, byArchetype),
        input.baseNames,
      ) !== null
    ) {
      violations.push({
        classId: input.classId,
        kind: "downward-closure-violation",
        subset: sub,
        detail: "Subset of compatible maximal set reported a conflict.",
      });
      break;
    }
  }

  return downwardClosureSampled;
}

/**
 * Exhaustively verify algebraic archetype swap invariants over all compatible
 * subsets up to `maxSubsetSize` and all maximal independent sets (MIS).
 *
 * @public
 */
export function verifyArchetypeSwapInvariants(
  input: SwapInvariantInput,
): SwapInvariantReport {
  const maxSubsetSize = input.maxSubsetSize ?? 3;
  const maxSubsets = input.maxSubsets ?? 250;
  const maxMaximalSets = input.maxMaximalSets ?? 500;
  const byArchetype = groupFeaturesByArchetype(input.features);
  const { compatEdges, checkedPairs, upwardClosure, violations } =
    checkPairwiseSymmetry(input, byArchetype);
  const subsetResult = enumerateCompatibleSubsets(
    input.archetypeIds,
    compatEdges,
    maxSubsetSize,
    maxSubsets,
  );
  const subsets = subsetResult.items;
  const subsetKeys = new Set(subsets.map((s) => [...s].sort().join("\0")));

  for (const subset of subsets) {
    violations.push(...checkAlgebraOnSubset(input, subset, byArchetype));
  }

  const maximalResult = findMaximalIndependentSets(
    input.archetypeIds,
    compatEdges,
    maxMaximalSets,
  );
  const maximalSets = maximalResult.items;
  let downwardClosureSampledCliques = 0;
  for (const mis of maximalSets) {
    const misKey = [...mis].sort().join("\0");
    if (checkMisMembershipAndClosure(input, mis, byArchetype, violations)) {
      downwardClosureSampledCliques += 1;
    }
    if (!subsetKeys.has(misKey)) {
      violations.push(...checkAlgebraOnSubset(input, mis, byArchetype));
    }
  }

  const upwardClosureTruncated =
    upwardClosure.pairsChecked < upwardClosure.pairsTotal ||
    upwardClosure.thirdsChecked < upwardClosure.thirdsTotal;
  const truncation: SwapInvariantTruncation = {
    upwardClosurePairsTotal: upwardClosure.pairsTotal,
    upwardClosurePairsChecked: upwardClosure.pairsChecked,
    upwardClosureThirdsTotal: upwardClosure.thirdsTotal,
    upwardClosureThirdsChecked: upwardClosure.thirdsChecked,
    upwardClosureTruncated,
    subsetsTruncated: subsetResult.truncated,
    maximalSetsTruncated: maximalResult.truncated,
    downwardClosureSampledCliques,
    anyTruncated:
      upwardClosureTruncated ||
      subsetResult.truncated ||
      maximalResult.truncated ||
      downwardClosureSampledCliques > 0,
  };

  return {
    classId: input.classId,
    checkedPairs,
    checkedSubsets: subsets.length,
    checkedMaximalSets: maximalSets.length,
    truncation,
    violations,
  };
}

function captureDomSignature(root: ParentNode): string {
  const serializeAll = (selector: string) =>
    Array.from(root.querySelectorAll<HTMLElement>(selector), (el) => ({
      id: el.id,
      cls: el.className,
      hidden: el.hidden,
      display: el.style.display,
      html: el.innerHTML,
    }));
  return JSON.stringify({
    cards: serializeAll(".class-feature"),
    vals: serializeAll('[id^="class-val-"]'),
    table: serializeAll(".class-progression-table"),
    toc: serializeAll(".toc-list"),
    mobileToc: serializeAll(".sphere-mobile-toc-body"),
  });
}

function hasLeakedSwapArtifacts(root: ParentNode): boolean {
  return (
    root.querySelector(
      ".dynamic-archetype-feature, .archetype-annotation, .archetype-modification-block, .override-text, .class-override-note, .toc-altered-badge",
    ) !== null
  );
}

function groupRenderedByArchetype(
  features: readonly RenderedSwapFeature[],
): Map<string, RenderedSwapFeature[]> {
  const map = new Map<string, RenderedSwapFeature[]>();
  for (const feature of features) {
    const list = map.get(feature.archetypeId) ?? [];
    list.push(feature);
    map.set(feature.archetypeId, list);
  }
  return map;
}

function collectRendered(
  subset: readonly string[],
  byArchetype: ReadonlyMap<string, readonly RenderedSwapFeature[]>,
  reverseEach = false,
): RenderedSwapFeature[] {
  const out: RenderedSwapFeature[] = [];
  for (const id of subset) {
    const list = byArchetype.get(id) ?? [];
    out.push(...(reverseEach ? [...list].reverse() : list));
  }
  return out;
}

function parseDataLevel(raw: string | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "number" && Number.isFinite(parsed)) {
      return [parsed];
    }
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (value): value is number =>
          typeof value === "number" && Number.isFinite(value),
      );
    }
  } catch {
    return [];
  }
  return [];
}

interface DomBaseSnapshot {
  readonly baseIds: ReadonlySet<string>;
  readonly baseNames: ReadonlyMap<string, string>;
  readonly baseLevels: ReadonlyMap<string, number>;
  readonly baseNodeById: ReadonlyMap<string, HTMLElement>;
  readonly grantLevels: (id: string) => readonly number[];
}

function captureDomBaseSnapshot(root: ParentNode): DomBaseSnapshot {
  const baseCards = Array.from(
    root.querySelectorAll<HTMLElement>(
      ".class-feature:not(.dynamic-archetype-feature)",
    ),
  );
  const baseNames = new Map(
    baseCards.map((card) => [card.id, card.dataset.name ?? card.id]),
  );
  const parsedById = new Map<string, number[]>();
  const baseLevels = new Map<string, number>();
  const baseNodeById = new Map<string, HTMLElement>();
  for (const card of baseCards) {
    const levels = parseDataLevel(card.dataset.level);
    parsedById.set(card.id, levels);
    baseLevels.set(card.id, levels.length > 0 ? Math.min(...levels) : 99);
    baseNodeById.set(card.id, card);
  }
  const listed = tableLevels(root, baseNames);
  return {
    baseIds: new Set(baseNames.keys()),
    baseNames,
    baseLevels,
    baseNodeById,
    grantLevels: (id: string) => listed.get(id) ?? parsedById.get(id) ?? [],
  };
}

function checkDomSlotPlacement(
  classId: string,
  subset: readonly string[],
  selected: readonly RenderedSwapFeature[],
  base: DomBaseSnapshot,
  violations: SwapInvariantViolation[],
): void {
  const kept = partlyReplaced(selected, base.baseNames, base.grantLevels);
  const plan = planArchetypeSwap(base.baseIds, selected, kept, base.baseLevels);
  for (const { feature, slot } of plan.cards) {
    if (!slot) continue;
    const node = base.baseNodeById.get(slot);
    if (
      !node ||
      node.id !== feature.featureId ||
      node.style.display === "none"
    ) {
      violations.push({
        classId,
        kind: "dom-slot-placement-violation",
        subset,
        detail: `Expected "${feature.featureId}" to occupy base slot "${slot}", but found "${node?.id ?? "missing"}".`,
      });
    }
  }
  for (const id of plan.hidden) {
    const node = base.baseNodeById.get(id);
    if (node && node.style.display !== "none") {
      violations.push({
        classId,
        kind: "dom-slot-placement-violation",
        subset,
        detail: `Expected replaced base feature "${id}" to be hidden.`,
      });
    }
  }
  for (const id of plan.kept) {
    const node = base.baseNodeById.get(id);
    if (!node || node.id !== id || node.style.display === "none") {
      violations.push({
        classId,
        kind: "dom-slot-placement-violation",
        subset,
        detail: `Expected partially replaced base feature "${id}" to remain visible in place.`,
      });
    }
  }
}

function checkDomAssociativity(
  input: SwapDomInvariantInput,
  subset: readonly string[],
  selected: readonly RenderedSwapFeature[],
  firstSig: string,
  restore: () => void,
  byArchetype: ReadonlyMap<string, readonly RenderedSwapFeature[]>,
  base: DomBaseSnapshot,
  violations: SwapInvariantViolation[],
): void {
  if (subset.length < 3) return;
  const partA = collectRendered([subset[0]], byArchetype);
  const partB = collectRendered([subset[1]], byArchetype);
  const partC = collectRendered(subset.slice(2), byArchetype);

  // Staged apply/restore cycles catch order-dependent restore leaks.
  applyArchetypeSwap(input.root, partA, input.archetypeName);
  restore();
  applyArchetypeSwap(input.root, [...partA, ...partB], input.archetypeName);
  restore();
  applyArchetypeSwap(input.root, selected, input.archetypeName);
  const leftSeqSig = captureDomSignature(input.root);
  restore();

  applyArchetypeSwap(input.root, partC, input.archetypeName);
  restore();
  applyArchetypeSwap(input.root, [...partB, ...partC], input.archetypeName);
  restore();
  applyArchetypeSwap(input.root, selected, input.archetypeName);
  const rightSeqSig = captureDomSignature(input.root);
  restore();

  // Plan-grouped composition executes intermediate plans for (A+B) and (B+C).
  const ab = [...partA, ...partB];
  const bc = [...partB, ...partC];
  const planAB = planArchetypeSwap(
    base.baseIds,
    ab,
    partlyReplaced(ab, base.baseNames, base.grantLevels),
    base.baseLevels,
  );
  const planBC = planArchetypeSwap(
    base.baseIds,
    bc,
    partlyReplaced(bc, base.baseNames, base.grantLevels),
    base.baseLevels,
  );
  applyArchetypeSwap(
    input.root,
    [...featuresOfPlan(planAB), ...partC],
    input.archetypeName,
  );
  const leftPlanSig = captureDomSignature(input.root);
  restore();
  applyArchetypeSwap(
    input.root,
    [...partA, ...featuresOfPlan(planBC)],
    input.archetypeName,
  );
  const rightPlanSig = captureDomSignature(input.root);
  restore();

  if (
    leftSeqSig !== firstSig ||
    rightSeqSig !== firstSig ||
    leftPlanSig !== firstSig ||
    rightPlanSig !== firstSig
  ) {
    violations.push({
      classId: input.classId,
      kind: "dom-associativity-violation",
      subset,
      detail:
        "DOM swap diverged under staged apply/restore or plan-grouped (A+B)+C vs A+(B+C).",
    });
  }
}

function checkDomSubset(
  input: SwapDomInvariantInput,
  subset: readonly string[],
  beforeHtml: string,
  restore: () => void,
  byArchetype: ReadonlyMap<string, readonly RenderedSwapFeature[]>,
  base: DomBaseSnapshot,
  violations: SwapInvariantViolation[],
): void {
  const selected = collectRendered(subset, byArchetype);
  applyArchetypeSwap(input.root, selected, input.archetypeName);
  checkDomSlotPlacement(input.classId, subset, selected, base, violations);
  const firstSig = captureDomSignature(input.root);
  restore();

  if (
    input.root.innerHTML !== beforeHtml ||
    hasLeakedSwapArtifacts(input.root)
  ) {
    violations.push({
      classId: input.classId,
      kind: "dom-invertibility-violation",
      subset,
      detail: "Restoring after archetype swap did not recover exact base DOM.",
    });
    return;
  }

  // Idempotence: second apply cycle and duplicated feature array must match.
  applyArchetypeSwap(input.root, selected, input.archetypeName);
  const secondSig = captureDomSignature(input.root);
  restore();
  applyArchetypeSwap(
    input.root,
    [...selected, ...selected],
    input.archetypeName,
  );
  const dupSig = captureDomSignature(input.root);
  restore();
  if (secondSig !== firstSig || dupSig !== firstSig) {
    violations.push({
      classId: input.classId,
      kind: "dom-idempotence-violation",
      subset,
      detail: "Repeated or duplicated DOM swap application diverged.",
    });
  }

  for (const perm of archetypeOrderPermutations(subset)) {
    applyArchetypeSwap(
      input.root,
      collectRendered(perm, byArchetype, true),
      input.archetypeName,
    );
    const permSig = captureDomSignature(input.root);
    restore();
    if (permSig !== firstSig) {
      violations.push({
        classId: input.classId,
        kind: "dom-permutation-non-invariance",
        subset,
        detail: `DOM swap diverged for permutation [${perm.join(", ")}].`,
      });
      break;
    }
  }

  checkDomAssociativity(
    input,
    subset,
    selected,
    firstSig,
    restore,
    byArchetype,
    base,
    violations,
  );
}

/**
 * Verify DOM-level exact invertibility, slot placement, idempotence,
 * commutativity, and associativity of `applyArchetypeSwap` + `snapshotClassPage`
 * over legal subsets.
 *
 * @public
 */
export function verifyArchetypeSwapDomInvariants(
  input: SwapDomInvariantInput,
): readonly SwapInvariantViolation[] {
  const beforeHtml = input.root.innerHTML;
  const base = captureDomBaseSnapshot(input.root);
  const restore = snapshotClassPage(input.root);
  const byArchetype = groupRenderedByArchetype(input.features);
  const violations: SwapInvariantViolation[] = [];

  for (const subset of input.subsets) {
    if (subset.length === 0) continue;
    checkDomSubset(
      input,
      subset,
      beforeHtml,
      restore,
      byArchetype,
      base,
      violations,
    );
  }

  return violations;
}
