// Client-safe preference filter for Casting Tradition Builder stores.
// Build-time serialization lives in `./builderSerialization.ts`.

import type {
  BuilderStore,
  ClientDrawback,
  ClientTradition,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import {
  type ContentPreferences,
  isEntryVisibleForPreferences,
} from "@/spheres/lib/contentPreferences";

type FilterIdSets = {
  rawDrawbackIds: Set<string>;
  rawBoonIds: Set<string>;
  visibleDrawbackIds: Set<string>;
  visibleBoonIds: Set<string>;
  /** Drawbacks hidden only because a Polished rework supersedes them. */
  supersededOnlyDrawbackIds: Set<string>;
};

const SUPERSEDED_TOKEN = "superseded:polished";

function withoutSupersededToken(provenance: string | undefined): string {
  return (provenance ?? "")
    .split(/\s+/)
    .filter((token) => token && token !== SUPERSEDED_TOKEN)
    .join(" ");
}

/**
 * Drawbacks that fail visibility only through `superseded:polished`. Publisher,
 * April Fools and Original exclusions still hide a drawback outright.
 */
function findSupersededOnlyDrawbacks(
  drawbacks: ClientDrawback[],
  prefs: ContentPreferences,
): Set<string> {
  const ids = new Set<string>();
  for (const drawback of drawbacks) {
    const provenance = drawback.provenance ?? "";
    if (
      provenance.split(/\s+/).includes(SUPERSEDED_TOKEN) &&
      !isEntryVisibleForPreferences("power", provenance, prefs) &&
      isEntryVisibleForPreferences(
        "power",
        withoutSupersededToken(provenance),
        prefs,
      )
    ) {
      ids.add(drawback.id);
    }
  }
  return ids;
}

/**
 * Replace each superseded-only sphere drawback of a tradition with its visible
 * Polished counterpart (same canonical id), or drop it when none exists.
 */
function remapSphereDrawbacks(
  tradition: ClientTradition,
  visibleDrawbacks: ClientDrawback[],
  ids: FilterIdSets,
): ClientTradition {
  const sourceRefs = tradition.sphereDrawbacks ?? [];
  if (sourceRefs.length === 0) return tradition;
  const seen = new Set<string>();
  const sphereDrawbacks: typeof sourceRefs = [];
  for (const ref of sourceRefs) {
    const target = ids.supersededOnlyDrawbackIds.has(ref.id)
      ? visibleDrawbacks.find(
          (d) => canonicalSphereId(d.id) === canonicalSphereId(ref.id),
        )?.id
      : ref.id;
    if (target === undefined || seen.has(target)) continue;
    seen.add(target);
    sphereDrawbacks.push(target === ref.id ? ref : { ...ref, id: target });
  }
  return sphereDrawbacks.length > 0
    ? { ...tradition, sphereDrawbacks }
    : { ...tradition, sphereDrawbacks: undefined };
}

function isRefAllowed(
  id: string,
  rawIds: Set<string>,
  visibleIds: Set<string>,
): boolean {
  return !rawIds.has(id) || visibleIds.has(id);
}

function traditionHasNoHiddenReferences(
  tradition: ClientTradition,
  ids: FilterIdSets,
): boolean {
  return (
    tradition.drawbacks.every((ref) =>
      isRefAllowed(ref.id, ids.rawDrawbackIds, ids.visibleDrawbackIds),
    ) &&
    (tradition.sphereDrawbacks ?? []).every(
      (ref) =>
        ids.supersededOnlyDrawbackIds.has(ref.id) ||
        isRefAllowed(ref.id, ids.rawDrawbackIds, ids.visibleDrawbackIds),
    ) &&
    tradition.boons.every((ref) =>
      isRefAllowed(ref.id, ids.rawBoonIds, ids.visibleBoonIds),
    )
  );
}

export function filterBuilderStoreForPreferences(
  rawStore: BuilderStore,
  prefs: ContentPreferences,
): BuilderStore {
  const isVisible = (entry: { provenance?: string }) =>
    isEntryVisibleForPreferences("power", entry.provenance, prefs);
  const drawbacks = rawStore.drawbacks.filter(isVisible);
  const boons = rawStore.boons.filter(isVisible);
  const idSets: FilterIdSets = {
    rawDrawbackIds: new Set(rawStore.drawbacks.map((d) => d.id)),
    rawBoonIds: new Set(rawStore.boons.map((b) => b.id)),
    visibleDrawbackIds: new Set(drawbacks.map((d) => d.id)),
    visibleBoonIds: new Set(boons.map((b) => b.id)),
    supersededOnlyDrawbackIds: findSupersededOnlyDrawbacks(
      rawStore.drawbacks,
      prefs,
    ),
  };
  const traditions = rawStore.traditions
    .filter(
      (tradition) =>
        isVisible(tradition) &&
        traditionHasNoHiddenReferences(tradition, idSets),
    )
    .map((tradition) => remapSphereDrawbacks(tradition, drawbacks, idSets));
  return { drawbacks, boons, traditions };
}
