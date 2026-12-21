// Pure data model and storage helpers for the Shared Casting Tradition preview.
// Consumes `summarizeTradition()` as the single source of truth so GM overrides,
// choice-granted boons, and EntryRef metadata never drift from Builder/Export.

import {
  type BuilderStore,
  type ClientBoon,
  type ClientDrawback,
  type ClientTradition,
  generateLocalId,
  loadSavedTraditionsFromStorage,
  type SavedTraditionRecord,
  saveSavedTraditionsToStorage,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { formatDiagnosticMessage } from "@spheres-wiki/spheres/castingTraditions/builderSharedUi";
import { summarizeTradition } from "@spheres-wiki/spheres/castingTraditions/rules";
import {
  isSameSavedTraditionContent,
  type SharedTraditionPayload,
  sharedTraditionToSavedRecord,
  sharedTraditionToSelection,
} from "@spheres-wiki/spheres/castingTraditions/shareLink";
import type {
  EntryRef,
  TraditionSelection,
  TraditionSummary,
} from "@spheres-wiki/spheres/castingTraditions/types";
import {
  type ContentPreferences,
  isEntryVisibleForPreferences,
} from "@/spheres/lib/contentPreferences";

type ResolvedPreviewItem<T> = {
  ref: EntryRef;
  entry: T;
};

export type PreviewModel = {
  displayName: string;
  selection: TraditionSelection;
  store: BuilderStore;
  summary: TraditionSummary;
  baseTradition?: ClientTradition;
  generalDrawbacks: ClientDrawback[];
  sphereDrawbacks: ClientDrawback[];
  boons: ClientBoon[];
  generalDrawbackItems: ResolvedPreviewItem<ClientDrawback>[];
  sphereDrawbackItems: ResolvedPreviewItem<ClientDrawback>[];
  boonItems: ResolvedPreviewItem<ClientBoon>[];
  missingIds: string[];
  hiddenByPreferencesCount: number;
  rawGdv: number;
  totalGdv: number;
  rawBoonSlots: number;
  totalBoonSlots: number;
  usedBoonSlots: number;
  unspentGdv: number;
  bonusSpellPoints: string | null;
  diagnostics: Array<{ severity: string; message: string }>;
};

type SaveResult = {
  status: "saved" | "already-saved" | "error";
  record?: SavedTraditionRecord;
};

function collectMissingIds(
  ids: readonly string[],
  known: ReadonlyMap<string, unknown>,
  missing: string[],
): void {
  for (const id of ids) {
    if (!known.has(id) && !missing.includes(id)) missing.push(id);
  }
}

function resolveWithMeta<T extends { id: string }>(
  items: ReadonlyArray<{ ref: EntryRef; entry: { id: string } }>,
  byId: ReadonlyMap<string, T>,
): ResolvedPreviewItem<T>[] {
  const out: ResolvedPreviewItem<T>[] = [];
  for (const { ref, entry } of items) {
    const full = byId.get(entry.id);
    if (full) out.push({ ref, entry: full });
  }
  return out;
}

export function buildSharedTraditionModel(
  shared: SharedTraditionPayload,
  rawStore: BuilderStore,
  prefs: ContentPreferences,
): PreviewModel {
  const drawbackById = new Map(rawStore.drawbacks.map((d) => [d.id, d]));
  const boonById = new Map(rawStore.boons.map((b) => [b.id, b]));
  const missingIds: string[] = [];

  collectMissingIds(shared.drawbacks, drawbackById, missingIds);
  collectMissingIds(shared.sphereDrawbacks, drawbackById, missingIds);
  collectMissingIds(shared.boons, boonById, missingIds);

  const selection = sharedTraditionToSelection(shared);
  const summary = summarizeTradition(selection, rawStore);
  const generalDrawbackItems = resolveWithMeta(
    summary.state.drawbacks,
    drawbackById,
  );
  const sphereDrawbackItems = resolveWithMeta(
    summary.state.sphereDrawbacks,
    drawbackById,
  );
  const boonItems = resolveWithMeta(summary.state.boons, boonById);
  const generalDrawbacks = generalDrawbackItems.map((item) => item.entry);
  const sphereDrawbacks = sphereDrawbackItems.map((item) => item.entry);
  const boons = boonItems.map((item) => item.entry);
  const baseTradition = shared.traditionId
    ? rawStore.traditions.find((t) => t.id === shared.traditionId)
    : undefined;

  const hiddenByPreferencesCount = [
    ...generalDrawbacks,
    ...sphereDrawbacks,
    ...boons,
  ].filter(
    (entry) => !isEntryVisibleForPreferences("power", entry.provenance, prefs),
  ).length;

  const diagnostics = summary.diagnostics.map((d) => ({
    severity: d.severity,
    message: formatDiagnosticMessage(d, rawStore),
  }));

  return {
    displayName: shared.name?.trim() || "Unnamed Tradition",
    selection,
    store: rawStore,
    summary,
    baseTradition,
    generalDrawbacks,
    sphereDrawbacks,
    boons,
    generalDrawbackItems,
    sphereDrawbackItems,
    boonItems,
    missingIds,
    hiddenByPreferencesCount,
    rawGdv: summary.rawGeneralDrawbackValue,
    totalGdv: summary.totalGeneralDrawbackValue,
    rawBoonSlots: summary.rawBoonSlots,
    totalBoonSlots: summary.totalBoonSlots,
    usedBoonSlots: summary.usedBoonSlots,
    unspentGdv: summary.unspentGeneralDrawbackValue,
    bonusSpellPoints: summary.bonusSpellPoints,
    diagnostics,
  };
}

export function saveSharedTraditionToStorage(
  shared: SharedTraditionPayload,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): SaveResult {
  const existing = loadSavedTraditionsFromStorage(storage);
  const candidate = sharedTraditionToSavedRecord(
    shared,
    generateLocalId("shared"),
  );
  const duplicate = existing.find((rec) =>
    isSameSavedTraditionContent(rec, candidate),
  );
  if (duplicate) {
    return { status: "already-saved", record: duplicate };
  }
  const ok = saveSavedTraditionsToStorage([...existing, candidate], storage);
  return ok ? { status: "saved", record: candidate } : { status: "error" };
}
