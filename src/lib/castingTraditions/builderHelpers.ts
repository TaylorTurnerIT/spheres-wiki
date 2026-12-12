import {
  type ContentPreferences,
  classifyEntryProvenance,
  compactProvenance,
  isEntryVisibleForPreferences,
} from "../contentPreferences";
import { canonicalSphereId } from "../entryIdentity";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  SphereEntry,
  TraditionEntry,
  TraditionPredicate,
} from "../types";
import {
  buildTraditionState,
  calculateAvailableBoonSlots,
  validateTradition,
} from "./rules";
import type {
  TraditionData,
  TraditionDiagnostic,
  TraditionSelection,
} from "./types";

// ── Client-side entry types ─────────────────────────────────────────────────

export type ClientDrawback = {
  id: string;
  name: string;
  drawbackKind: string;
  drawbackValue: number;
  sphere?: string | null;
  spheres?: string[] | null;
  sourceBookTitle: string;
  provenance?: string;
  tags: string[];
  bodyHtml: string;
  bodyPlain: string;
  choices?: unknown;
  requires?: unknown;
  incompatible?: string[] | null;
  rules?: unknown;
  buyoff?: string | null;
};

export type ClientBoon = {
  id: string;
  name: string;
  boonCost: number;
  sourceBookTitle: string;
  provenance?: string;
  tags: string[];
  bodyHtml: string;
  bodyPlain: string;
  choices?: unknown;
  requires?: unknown;
  incompatible?: string[] | null;
  rules?: unknown;
};

export type ClientTradition = {
  id: string;
  name: string;
  traditionKind: string;
  provenance?: string;
  cam: { mode: string; abilities: string[] };
  drawbacks: { id: string; count?: number }[];
  sphereDrawbacks: { id: string }[];
  boons: { id: string }[];
  choices?: unknown;
  choiceSelections?: unknown;
};

export type BuilderStore = {
  drawbacks: ClientDrawback[];
  boons: ClientBoon[];
  traditions: ClientTradition[];
};

export type SelectedIds = {
  drawbacks: string[];
  sphereDrawbacks: string[];
  boons: string[];
};

// ── Serialization ───────────────────────────────────────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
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

// fallow-ignore-next-line complexity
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
  return {
    id: entry.id,
    name: entry.name,
    drawbackKind: entry.drawbackKind,
    drawbackValue: entry.drawbackValue,
    sphere,
    spheres,
    sourceBookTitle:
      bookMetaMap.get(entry.sourceBook)?.title ?? entry.sourceBook,
    ...(provenance ? { provenance } : {}),
    tags: entry.tags ?? [],
    bodyHtml,
    bodyPlain: stripHtml(bodyHtml),
    choices: entry.choices ?? null,
    requires: entry.requires ?? null,
    incompatible: entry.incompatible ?? null,
    rules: entry.rules ?? null,
    buyoff: entry.buyoff ?? null,
  };
}

// fallow-ignore-next-line complexity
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
  return {
    id: entry.id,
    name: entry.name,
    boonCost: entry.boonCost,
    sourceBookTitle:
      bookMetaMap.get(entry.sourceBook)?.title ?? entry.sourceBook,
    ...(provenance ? { provenance } : {}),
    tags: entry.tags ?? [],
    bodyHtml,
    bodyPlain: stripHtml(bodyHtml),
    choices: entry.choices ?? null,
    requires: entry.requires ?? null,
    incompatible: entry.incompatible ?? null,
    rules: entry.rules ?? null,
  };
}

// fallow-ignore-next-line complexity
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
    choices: entry.choices ?? null,
    choiceSelections: entry.choiceSelections ?? null,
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

export function pruneSelectionForStore(
  selection: SelectedIds,
  store: BuilderStore,
): SelectedIds {
  const drawbackIds = new Set(store.drawbacks.map((d) => d.id));
  const boonIds = new Set(store.boons.map((b) => b.id));
  return {
    drawbacks: selection.drawbacks.filter((id) => drawbackIds.has(id)),
    sphereDrawbacks: selection.sphereDrawbacks.filter((id) =>
      drawbackIds.has(id),
    ),
    boons: selection.boons.filter((id) => boonIds.has(id)),
  };
}

export function filterByText<T extends { name: string }>(
  items: T[],
  query: string,
): T[] {
  if (!query) return items;
  const q = query.toLowerCase();
  return items.filter((item) => item.name.toLowerCase().includes(q));
}

// ── Grouping ────────────────────────────────────────────────────────────────

export function groupBySphere(
  drawbacks: ClientDrawback[],
): Map<string, ClientDrawback[]> {
  const groups = new Map<string, ClientDrawback[]>();
  for (const d of drawbacks) {
    const sphere = d.sphere ?? (d.spheres ?? []).join("/") ?? "Other";
    let list = groups.get(sphere);
    if (!list) {
      list = [];
      groups.set(sphere, list);
    }
    list.push(d);
  }
  // Sort each group by name
  for (const [, items] of groups) {
    items.sort((a, b) => a.name.localeCompare(b.name));
  }
  // Sort groups by sphere name
  return new Map(
    [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])),
  );
}

// ── Formatted names ─────────────────────────────────────────────────────────

export function formatIncompatibleName(
  id: string,
  store: BuilderStore,
): string {
  const found =
    store.drawbacks.find((d) => d.id === id) ??
    store.boons.find((b) => b.id === id);
  return found?.name ?? id;
}

export function prerequisiteExcerpt(
  entry: { requires?: TraditionPredicate },
  store: BuilderStore,
): string {
  return predicateExcerpt(entry.requires, store);
}

function leafExcerpt(
  predicate: TraditionPredicate,
  store: BuilderStore,
): string {
  if ("drawback" in predicate) {
    return (
      store.drawbacks.find((d) => d.id === predicate.drawback)?.name ??
      predicate.drawback
    );
  }
  if ("boon" in predicate) {
    return (
      store.boons.find((b) => b.id === predicate.boon)?.name ?? predicate.boon
    );
  }
  if ("choice" in predicate) return `choice: ${predicate.choice}`;
  return "";
}

function predicateExcerpt(
  predicate: TraditionPredicate | undefined,
  store: BuilderStore,
): string {
  if (!predicate) return "";
  if ("drawback" in predicate || "boon" in predicate || "choice" in predicate) {
    return leafExcerpt(predicate, store);
  }
  if ("not" in predicate)
    return `NOT ${predicateExcerpt(predicate.not, store)}`;
  if ("all" in predicate) {
    return predicate.all.map((p) => predicateExcerpt(p, store)).join(" and ");
  }
  if ("any" in predicate) {
    return predicate.any.map((p) => predicateExcerpt(p, store)).join(" or ");
  }
  return "";
}

// ── Selection validation ────────────────────────────────────────────────────

function addEntryToHypothetical(
  hypothetical: TraditionSelection,
  entryId: string,
  kind: "drawback" | "sphere-drawback" | "boon",
): TraditionSelection {
  if (kind === "drawback") {
    return {
      ...hypothetical,
      drawbacks: [...hypothetical.drawbacks, { id: entryId }],
    };
  }
  if (kind === "sphere-drawback") {
    return {
      ...hypothetical,
      sphereDrawbacks: [
        ...(hypothetical.sphereDrawbacks ?? []),
        { id: entryId },
      ],
    };
  }
  return { ...hypothetical, boons: [...hypothetical.boons, { id: entryId }] };
}

function isAlreadySelected(
  hypothetical: TraditionSelection,
  entryId: string,
  kind: "drawback" | "sphere-drawback" | "boon",
): boolean {
  if (kind === "drawback")
    return hypothetical.drawbacks.some((r) => r.id === entryId);
  if (kind === "sphere-drawback")
    return (hypothetical.sphereDrawbacks ?? []).some((r) => r.id === entryId);
  return hypothetical.boons.some((r) => r.id === entryId);
}

export function canSelectEntry(
  entryId: string,
  kind: "drawback" | "sphere-drawback" | "boon",
  selectedIds: SelectedIds,
  store: BuilderStore,
  currentBoonSlots: number,
  _availableBoonSlots: number,
): { allowed: boolean; reason?: string } {
  let hypothetical: TraditionSelection = {
    drawbacks: selectedIds.drawbacks.map((id) => ({ id })),
    sphereDrawbacks: selectedIds.sphereDrawbacks.map((id) => ({ id })),
    boons: selectedIds.boons.map((id) => ({ id })),
  };

  if (isAlreadySelected(hypothetical, entryId, kind)) return { allowed: true };

  hypothetical = addEntryToHypothetical(hypothetical, entryId, kind);

  const traitData: TraditionData = {
    drawbacks: store.drawbacks as any[],
    boons: store.boons as any[],
    traditions: store.traditions as any[],
  };

  const diagnostics = validateTradition(hypothetical, traitData);
  const entryErrors = diagnostics.filter(
    (d) => d.severity === "error" && d.sourceIds.includes(entryId),
  );

  if (entryErrors.length > 0) {
    return { allowed: false, reason: entryErrors[0].message };
  }

  if (kind === "boon") {
    const state = buildTraditionState(hypothetical, traitData);
    const slots = calculateAvailableBoonSlots(state);
    const boon = store.boons.find((b) => b.id === entryId);
    const cost = boon?.boonCost ?? 1;
    if (currentBoonSlots + cost > slots) {
      return {
        allowed: false,
        reason: `Not enough boon slots (need ${cost}, have ${slots} total, ${slots - currentBoonSlots} remaining)`,
      };
    }
  }

  return { allowed: true };
}

// ── Safe-fix eligibility ────────────────────────────────────────────────────

function addMissingIdsToHypothetical(
  missingIds: string[],
  store: BuilderStore,
  ids: SelectedIds,
): SelectedIds | null {
  const result = {
    drawbacks: [...ids.drawbacks],
    sphereDrawbacks: [...ids.sphereDrawbacks],
    boons: [...ids.boons],
  };

  for (const missingId of missingIds) {
    const isDrawback = store.drawbacks.some((d) => d.id === missingId);
    if (isDrawback && !result.drawbacks.includes(missingId)) {
      result.drawbacks.push(missingId);
      continue;
    }
    const isBoon = store.boons.some((b) => b.id === missingId);
    if (!isBoon) continue;

    const totalCost = [...result.boons, missingId].reduce((sum, id) => {
      const b = store.boons.find((bb) => bb.id === id);
      return sum + (b?.boonCost ?? 0);
    }, 0);
    const data: TraditionData = {
      drawbacks: store.drawbacks as any[],
      boons: store.boons as any[],
    };
    const state = buildTraditionState(
      {
        drawbacks: result.drawbacks.map((id) => ({ id })),
        boons: result.boons.map((id) => ({ id })),
      },
      data,
    );
    if (totalCost > calculateAvailableBoonSlots(state)) return null;
    if (!result.boons.includes(missingId)) result.boons.push(missingId);
  }
  return result;
}

export function isSafeFix(
  diagnostic: TraditionDiagnostic,
  store: BuilderStore,
  selectedIds: SelectedIds,
): boolean {
  if (diagnostic.code !== "missing-prerequisite") return false;

  const entryId = diagnostic.sourceIds[0];
  const entry =
    store.drawbacks.find((d) => d.id === entryId) ??
    store.boons.find((b) => b.id === entryId);
  if (!entry?.requires) return false;

  const missingIds = collectRequiredIds(entry.requires as any);
  const hypotheticalIds = addMissingIdsToHypothetical(
    missingIds,
    store,
    selectedIds,
  );
  if (!hypotheticalIds) return false;

  const traitData: TraditionData = {
    drawbacks: store.drawbacks as any[],
    boons: store.boons as any[],
  };
  const selection: TraditionSelection = {
    drawbacks: hypotheticalIds.drawbacks.map((id) => ({ id })),
    sphereDrawbacks: hypotheticalIds.sphereDrawbacks.map((id) => ({ id })),
    boons: hypotheticalIds.boons.map((id) => ({ id })),
  };
  const diagnostics = validateTradition(selection, traitData);
  return diagnostics.filter((d) => d.severity === "error").length === 0;
}

function collectRequiredIds(predicate: TraditionPredicate): string[] {
  const result: string[] = [];
  if ("drawback" in predicate) result.push(predicate.drawback);
  if ("boon" in predicate) result.push(predicate.boon);
  if ("all" in predicate) {
    for (const p of predicate.all) result.push(...collectRequiredIds(p));
  }
  if ("any" in predicate) {
    for (const p of predicate.any) result.push(...collectRequiredIds(p));
  }
  // "not" and "choice" are not actionable as "add to fix"
  return result;
}
