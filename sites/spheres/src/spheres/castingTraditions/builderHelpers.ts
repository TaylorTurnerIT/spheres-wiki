import {
  type BuilderStore,
  type ClientBoon,
  type ClientDrawback,
  type ClientTradition,
  stripHtml,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import {
  type ContentPreferences,
  classifyEntryProvenance,
  compactProvenance,
  isEntryVisibleForPreferences,
} from "@/spheres/lib/contentPreferences";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  SphereEntry,
  TraditionEntry,
} from "@/spheres/types";

export {
  addDrawbackIdToSelection,
  type BuilderStore,
  type ClientBoon,
  type ClientDrawback,
  type ClientTradition,
  canSelectEntry,
  filterByText,
  formatIncompatibleName,
  groupBySphere,
  isSafeFix,
  loadSavedTraditionsFromStorage,
  parseValidCam,
  prerequisiteExcerpt,
  pruneSelectionForStore,
  SAVED_TRADITIONS_STORAGE_KEY,
  type SavedTraditionRecord,
  type SelectedIds,
  sanitizeSavedTraditionRecord,
  saveSavedTraditionsToStorage,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";

// ── Serialization ───────────────────────────────────────────────────────────

const BUILDER_SNIPPET_LIMIT = 200;

function toSnippet(bodyHtml: string): string | undefined {
  const plain = stripHtml(bodyHtml);
  return plain ? plain.slice(0, BUILDER_SNIPPET_LIMIT) : undefined;
}

function powerEntryProvenance(
  entry: Pick<
    DrawbackEntry | BoonEntry | TraditionEntry,
    "sourceBook" | "edition"
  >,
  bookMetaMap: Map<string, BookMeta>,
  supersededByPolished = false,
): string | undefined {
  return compactProvenance(
    classifyEntryProvenance(
      bookMetaMap.get(entry.sourceBook),
      entry.edition,
      "power",
      { supersededByPolished },
    ),
  );
}

type SphereCanonicalLookup = Map<
  string,
  Pick<SphereEntry, "id" | "canonicalId">
>;

function resolveCanonicalSphere(
  sphereId: string,
  explicitCanonical: string | undefined,
  sphereById?: SphereCanonicalLookup,
): string {
  const sphere = sphereById?.get(sphereId);
  return canonicalSphereId(
    sphere?.id ?? sphereId,
    explicitCanonical ?? sphere?.canonicalId,
  );
}

function normalizeDrawbackSpheres(
  entry: DrawbackEntry,
  sphereById?: SphereCanonicalLookup,
): {
  sphere: string | null;
  spheres: string[] | null;
} {
  const sphere = entry.sphere
    ? resolveCanonicalSphere(entry.sphere, entry.canonicalSphere, sphereById)
    : null;
  const spheres = entry.spheres
    ? entry.spheres.map((id) =>
        resolveCanonicalSphere(id, undefined, sphereById),
      )
    : null;
  return { sphere, spheres };
}

export function serializeDrawback(
  entry: DrawbackEntry,
  bodyHtml: string,
  bookMetaMap: Map<string, BookMeta>,
  sphereById?: SphereCanonicalLookup,
  supersededByPolished?: boolean,
): ClientDrawback {
  const provenance = powerEntryProvenance(
    entry,
    bookMetaMap,
    supersededByPolished,
  );
  const { sphere, spheres } = normalizeDrawbackSpheres(entry, sphereById);
  const snippet = toSnippet(bodyHtml);
  return {
    id: entry.id,
    name: entry.name,
    drawbackKind: entry.drawbackKind,
    drawbackValue: entry.drawbackValue,
    ...(sphere ? { sphere } : {}),
    ...(spheres ? { spheres } : {}),
    sourceBookTitle:
      bookMetaMap.get(entry.sourceBook)?.title ?? entry.sourceBook,
    ...(provenance ? { provenance } : {}),
    tags: entry.tags ?? [],
    ...(snippet ? { snippet } : {}),
    ...(entry.choices ? { choices: entry.choices } : {}),
    ...(entry.requires ? { requires: entry.requires } : {}),
    ...(entry.incompatible ? { incompatible: entry.incompatible } : {}),
    ...(entry.rules ? { rules: entry.rules } : {}),
    ...(entry.buyoff ? { buyoff: entry.buyoff } : {}),
  };
}

export function serializeBoon(
  entry: BoonEntry,
  bodyHtml: string,
  bookMetaMap: Map<string, BookMeta>,
  supersededByPolished?: boolean,
): ClientBoon {
  const provenance = powerEntryProvenance(
    entry,
    bookMetaMap,
    supersededByPolished,
  );
  const snippet = toSnippet(bodyHtml);
  return {
    id: entry.id,
    name: entry.name,
    boonCost: entry.boonCost,
    sourceBookTitle:
      bookMetaMap.get(entry.sourceBook)?.title ?? entry.sourceBook,
    ...(provenance ? { provenance } : {}),
    tags: entry.tags ?? [],
    ...(snippet ? { snippet } : {}),
    ...(entry.choices ? { choices: entry.choices } : {}),
    ...(entry.requires ? { requires: entry.requires } : {}),
    ...(entry.incompatible ? { incompatible: entry.incompatible } : {}),
    ...(entry.rules ? { rules: entry.rules } : {}),
  };
}

export function serializeTradition(
  entry: TraditionEntry,
  bookMetaMap: Map<string, BookMeta>,
  supersededByPolished?: boolean,
): ClientTradition {
  const provenance = powerEntryProvenance(
    entry,
    bookMetaMap,
    supersededByPolished,
  );
  return {
    id: entry.id,
    name: entry.name,
    traditionKind: entry.traditionKind,
    ...(provenance ? { provenance } : {}),
    cam: entry.cam,
    drawbacks: entry.drawbacks ?? [],
    sphereDrawbacks: entry.sphereDrawbacks ?? [],
    boons: entry.boons ?? [],
    ...(entry.choices ? { choices: entry.choices } : {}),
    ...(entry.choiceSelections
      ? { choiceSelections: entry.choiceSelections }
      : {}),
  };
}

// ── Filtering ───────────────────────────────────────────────────────────────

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
  const seen = new Set<string>();
  const sphereDrawbacks: { id: string }[] = [];
  for (const ref of tradition.sphereDrawbacks) {
    const target = ids.supersededOnlyDrawbackIds.has(ref.id)
      ? visibleDrawbacks.find(
          (d) => canonicalSphereId(d.id) === canonicalSphereId(ref.id),
        )?.id
      : ref.id;
    if (target === undefined || seen.has(target)) continue;
    seen.add(target);
    sphereDrawbacks.push(target === ref.id ? ref : { ...ref, id: target });
  }
  return { ...tradition, sphereDrawbacks };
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
    tradition.sphereDrawbacks.every(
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
