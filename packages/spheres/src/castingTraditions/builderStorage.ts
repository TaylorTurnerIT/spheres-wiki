// Saved tradition persistence, dropdown management, and catalog backup
// import/export for the Casting Tradition Builder.

import {
  type BuilderStore,
  entryRefHasMetadata,
  generateLocalId,
  loadSavedTraditionsFromStorage,
  MAX_SAVED_RECORDS,
  mergeEntryRefMetadata,
  SAVED_TRADITIONS_SCHEMA_VERSION,
  type SavedTraditionRecord,
  sanitizeSavedTraditionRecord,
  sanitizeTraditionNotes,
  saveSavedTraditionsToStorage,
} from "./builderCoreHelpers";
import { type BuilderDom, setSelectOptions } from "./builderDom";
import { pruneChoicesForSelection } from "./rules";
import type { EntryRef, SaveStatus, TraditionDraft } from "./types";

function extractMetadataRefs(
  refs: readonly EntryRef[],
): EntryRef[] | undefined {
  const meta = refs.filter(entryRefHasMetadata).map((ref) => ({ ...ref }));
  return meta.length > 0 ? meta : undefined;
}

function buildSavedRecord(
  draft: TraditionDraft,
  id: string,
  name: string,
): SavedTraditionRecord {
  const notes = sanitizeTraditionNotes(draft.notes);
  const drawbackRefs = extractMetadataRefs(draft.drawbacks);
  const sphereDrawbackRefs = extractMetadataRefs(draft.sphereDrawbacks);
  const boonRefs = extractMetadataRefs(draft.boons);
  return {
    id,
    name,
    ...(notes ? { notes } : {}),
    v: SAVED_TRADITIONS_SCHEMA_VERSION,
    ts: Date.now(),
    ...(draft.traditionId ? { traditionId: draft.traditionId } : {}),
    ...(draft.choices ? { choices: draft.choices } : {}),
    drawbacks: [...new Set(draft.drawbacks.map((ref) => ref.id))],
    sphereDrawbacks: [...new Set(draft.sphereDrawbacks.map((ref) => ref.id))],
    boons: [...new Set(draft.boons.map((ref) => ref.id))],
    ...(drawbackRefs ? { drawbackRefs } : {}),
    ...(sphereDrawbackRefs ? { sphereDrawbackRefs } : {}),
    ...(boonRefs ? { boonRefs } : {}),
    ...(draft.cam ? { cam: draft.cam } : {}),
    camOverride: draft.camOverride,
    manualGDV: draft.manualGeneralDrawbackValue,
    manualBoonSlots: draft.manualBoonSlots,
  };
}

export function populateSavedDropdown(
  dom: BuilderDom,
  selectId?: string,
): void {
  const sel = dom.savedTraditions;
  if (!sel) return;
  const saved = loadSavedTraditionsFromStorage();
  setSelectOptions(
    sel,
    "— Load saved tradition —",
    saved.map((record) => ({
      value: record.id,
      label: `${record.name} (${new Date(record.ts).toLocaleDateString()})`,
    })),
  );
  if (selectId) sel.value = selectId;
}

export function manualSaveTradition(
  dom: BuilderDom,
  draft: TraditionDraft,
): SaveStatus {
  const name = draft.name?.trim() || "Unnamed Tradition";
  const saved = loadSavedTraditionsFromStorage();
  const selectedId = dom.savedTraditions?.value ?? "";
  let activeId: string;

  if (selectedId && saved.some((record) => record.id === selectedId)) {
    const update = confirm(
      `"${name}" is already selected.\n\nOK = Update existing\nCancel = Save as new`,
    );
    if (update) {
      const idx = saved.findIndex((record) => record.id === selectedId);
      if (idx !== -1) {
        saved[idx] = buildSavedRecord(draft, saved[idx].id, name);
      }
      activeId = selectedId;
    } else {
      activeId = generateLocalId("tradition");
      saved.push(buildSavedRecord(draft, activeId, name));
    }
  } else {
    activeId = generateLocalId("tradition");
    saved.push(buildSavedRecord(draft, activeId, name));
  }

  if (saved.length > MAX_SAVED_RECORDS) {
    return {
      kind: "error",
      message: `Saved catalog limit reached (${MAX_SAVED_RECORDS}). Delete an older tradition first.`,
    };
  }
  const ok = saveSavedTraditionsToStorage(saved);
  populateSavedDropdown(dom, ok ? activeId : undefined);
  return ok
    ? { kind: "saved", label: "Saved" }
    : { kind: "error", message: "Save failed" };
}

function pruneRefs(refs: EntryRef[], allowed: Set<string>): EntryRef[] {
  return refs.filter((ref) => allowed.has(ref.id));
}

export function loadSavedTraditionDraft(
  id: string,
  store: BuilderStore,
): TraditionDraft | null {
  const record = loadSavedTraditionsFromStorage().find(
    (item) => item.id === id,
  );
  if (!record) return null;

  const drawbackIds = new Set(store.drawbacks.map((d) => d.id));
  const boonIds = new Set(store.boons.map((b) => b.id));
  const drawbacks = pruneRefs(
    mergeEntryRefMetadata(record.drawbacks, record.drawbackRefs),
    drawbackIds,
  );
  const sphereDrawbacks = pruneRefs(
    mergeEntryRefMetadata(record.sphereDrawbacks, record.sphereDrawbackRefs),
    drawbackIds,
  );
  const boons = pruneRefs(
    mergeEntryRefMetadata(record.boons, record.boonRefs),
    boonIds,
  );
  const traditionId =
    record.traditionId &&
    store.traditions.some((t) => t.id === record.traditionId)
      ? record.traditionId
      : undefined;
  const prunedChoices = pruneChoicesForSelection(
    record.choices,
    { traditionId, drawbacks, sphereDrawbacks, boons },
    store,
  );

  return {
    ...(traditionId ? { traditionId } : {}),
    name: record.name,
    ...(record.notes ? { notes: record.notes } : {}),
    ...(record.cam ? { cam: record.cam } : {}),
    camOverride: record.camOverride,
    manualGeneralDrawbackValue: record.manualGDV,
    manualBoonSlots: record.manualBoonSlots,
    drawbacks,
    sphereDrawbacks,
    boons,
    ...(prunedChoices ? { choices: prunedChoices } : {}),
  };
}

export function deleteSelectedSavedTradition(dom: BuilderDom): boolean {
  const id = dom.savedTraditions?.value ?? "";
  if (!id || !confirm("Delete this saved tradition? This cannot be undone.")) {
    return false;
  }
  const saved = loadSavedTraditionsFromStorage().filter((s) => s.id !== id);
  const ok = saveSavedTraditionsToStorage(saved);
  populateSavedDropdown(dom);
  return ok;
}

export function exportBackupCatalog(): string | null {
  const saved = loadSavedTraditionsFromStorage();
  if (saved.length === 0) return "No saved traditions to export.";
  const blob = new Blob(
    [
      JSON.stringify(
        {
          schemaVersion: SAVED_TRADITIONS_SCHEMA_VERSION,
          traditions: saved,
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = `casting-traditions-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(blobUrl);
  return null;
}

function mergeImportedRecord(
  rawTrad: unknown,
  store: BuilderStore,
  existing: SavedTraditionRecord[],
  existingIds: Set<string>,
): SavedTraditionRecord[] {
  const sanitized = sanitizeSavedTraditionRecord(rawTrad, store);
  if (!sanitized) return existing;
  if (existingIds.has(sanitized.id)) {
    if (
      !confirm(
        `Saved tradition "${sanitized.name}" already exists. Overwrite it?`,
      )
    ) {
      return existing;
    }
    return [...existing.filter((item) => item.id !== sanitized.id), sanitized];
  }
  if (existing.length >= MAX_SAVED_RECORDS) return existing;
  existingIds.add(sanitized.id);
  return [...existing, sanitized];
}

export async function importBackupCatalog(
  file: File,
  dom: BuilderDom,
  store: BuilderStore,
): Promise<SaveStatus> {
  try {
    const text = await file.text();
    const parsed: unknown = JSON.parse(text);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      !Array.isArray((parsed as Record<string, unknown>).traditions)
    ) {
      return { kind: "error", message: "Invalid catalog file." };
    }
    const traditions = (parsed as { traditions: unknown[] }).traditions;
    const merge = confirm(
      "Merge imported traditions with existing saved traditions?\n\nOK = Merge\nCancel = Replace all",
    );
    let existing: SavedTraditionRecord[] = merge
      ? loadSavedTraditionsFromStorage()
      : [];
    const existingIds = new Set(existing.map((item) => item.id));
    for (const rawTrad of traditions) {
      existing = mergeImportedRecord(rawTrad, store, existing, existingIds);
    }
    const ok = saveSavedTraditionsToStorage(existing);
    populateSavedDropdown(dom);
    return ok
      ? { kind: "saved", label: "Imported" }
      : { kind: "error", message: "Import failed" };
  } catch {
    return { kind: "error", message: "Invalid catalog file." };
  }
}
