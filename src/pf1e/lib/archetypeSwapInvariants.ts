// Formal algebraic invariant verifier for the PF1e Archetype Swapper (#279).
// Exhaustively verifies conflict symmetry, pairwise-to-subset soundness,
// slot uniqueness, base-feature conservation, alteration host validity, and
// permutation invariance across conflict-free archetype subsets.

import {
  findArchetypeConflict,
  isArchetypeCompatible,
  partlyReplaced,
  planArchetypeSwap,
  type SwapFeature,
  type SwapPlan,
} from "@/pf1e/lib/archetypeSwap";

/** @public Kind of algebraic invariant violation detected by the swap verifier. */
export type SwapInvariantViolationKind =
  | "compatibility-asymmetry"
  | "pairwise-false-negative"
  | "duplicate-slot-claim"
  | "base-partition-violation"
  | "dangling-alteration-host"
  | "permutation-non-invariance";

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
}

/** @public Verification report returned by `verifyArchetypeSwapInvariants`. */
export interface SwapInvariantReport {
  readonly classId: string;
  readonly checkedPairs: number;
  readonly checkedSubsets: number;
  readonly violations: readonly SwapInvariantViolation[];
}

function sameStringSet(a: Iterable<string>, b: Iterable<string>): boolean {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) return false;
  for (const item of setA) {
    if (!setB.has(item)) return false;
  }
  return true;
}

function checkPlanInvariants<F extends SwapFeature>(
  classId: string,
  subset: readonly string[],
  baseIds: ReadonlySet<string>,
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

  for (const alt of plan.alterations) {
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

  return violations;
}

function enumerateCompatibleSubsets(
  archetypeIds: readonly string[],
  compatEdges: ReadonlyMap<string, ReadonlySet<string>>,
  maxSubsetSize: number,
  maxSubsets: number,
): string[][] {
  const subsets: string[][] = [];
  const n = archetypeIds.length;

  function dfs(start: number, current: string[]): void {
    if (subsets.length >= maxSubsets) return;
    if (current.length > 0) subsets.push([...current]);
    if (current.length >= maxSubsetSize) return;
    for (let i = start; i < n && subsets.length < maxSubsets; i++) {
      const candidate = archetypeIds[i];
      const ok = current.every((existing) =>
        compatEdges.get(existing)?.has(candidate),
      );
      if (ok) {
        current.push(candidate);
        dfs(i + 1, current);
        current.pop();
      }
    }
  }

  dfs(0, []);
  return subsets;
}

function checkPairwiseSymmetry(input: SwapInvariantInput): {
  compatEdges: Map<string, Set<string>>;
  checkedPairs: number;
  violations: SwapInvariantViolation[];
} {
  const compatEdges = new Map<string, Set<string>>();
  for (const id of input.archetypeIds) compatEdges.set(id, new Set());
  const violations: SwapInvariantViolation[] = [];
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
      if (ab && ba) {
        compatEdges.get(a)?.add(b);
        compatEdges.get(b)?.add(a);
      }
    }
  }

  return { compatEdges, checkedPairs, violations };
}

/**
 * Exhaustively verify algebraic archetype swap invariants over all compatible
 * subsets up to `maxSubsetSize` (bounded by `maxSubsets` for huge classes).
 */
export function verifyArchetypeSwapInvariants(
  input: SwapInvariantInput,
): SwapInvariantReport {
  const maxSubsetSize = input.maxSubsetSize ?? 3;
  const maxSubsets = input.maxSubsets ?? 250;
  const { compatEdges, checkedPairs, violations } =
    checkPairwiseSymmetry(input);
  const subsets = enumerateCompatibleSubsets(
    input.archetypeIds,
    compatEdges,
    maxSubsetSize,
    maxSubsets,
  );

  for (const subset of subsets) {
    const selectedSet = new Set(subset);
    const selectedFeatures = input.features.filter((f) =>
      selectedSet.has(f.archetypeId),
    );
    const conflict = findArchetypeConflict(selectedFeatures, input.baseNames);
    if (conflict) {
      violations.push({
        classId: input.classId,
        kind: "pairwise-false-negative",
        subset,
        detail: `Pairwise-compatible subset still conflicted on "${conflict.target}" (${conflict.kind}).`,
      });
      continue;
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
    violations.push(
      ...checkPlanInvariants(input.classId, subset, input.baseIds, forward),
    );

    if (selectedFeatures.length > 1) {
      const reversed = planArchetypeSwap(
        input.baseIds,
        [...selectedFeatures].reverse(),
        kept,
        input.baseLevels,
      );
      const invariantSets =
        sameStringSet(forward.replaced.keys(), reversed.replaced.keys()) &&
        sameStringSet(forward.altered.keys(), reversed.altered.keys()) &&
        sameStringSet(forward.hidden, reversed.hidden) &&
        sameStringSet(forward.kept, reversed.kept);
      if (!invariantSets) {
        violations.push({
          classId: input.classId,
          kind: "permutation-non-invariance",
          subset,
          detail: "Reversing feature input order changed swap partition sets.",
        });
      }
    }
  }

  return {
    classId: input.classId,
    checkedPairs,
    checkedSubsets: subsets.length,
    violations,
  };
}
