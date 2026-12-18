// Ruleset-agnostic client helpers for the Casting/Martial Tradition Builder.
// Zero dependencies on `@/pf1e/`, `@/config/`, or site preference policies.

import {
  buildTraditionState,
  calculateAvailableBoonSlots,
  type TraditionRulesConfig,
  validateTradition,
} from "./rules";
import type {
  AbilityScore,
  TraditionData,
  TraditionDiagnostic,
  TraditionPredicate,
  TraditionSelection,
} from "./types";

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
  snippet?: string;
  bodyHtml?: string;
  bodyPlain?: string;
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
  snippet?: string;
  bodyHtml?: string;
  bodyPlain?: string;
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

export type BuilderBodiesPayload = {
  drawbacks: Record<string, string>;
  boons: Record<string, string>;
};

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function resolveEntrySnippet(
  entry: Pick<
    ClientDrawback | ClientBoon,
    "snippet" | "bodyPlain" | "bodyHtml"
  >,
  maxLen = 200,
): string {
  if (entry.snippet) return entry.snippet.slice(0, maxLen);
  if (entry.bodyPlain) return entry.bodyPlain.slice(0, maxLen);
  if (entry.bodyHtml) return stripHtml(entry.bodyHtml).slice(0, maxLen);
  return "";
}

export function hydrateBuilderStoreBodies(
  store: BuilderStore,
  bodies: BuilderBodiesPayload,
): void {
  for (const drawback of store.drawbacks) {
    const html = bodies.drawbacks[drawback.id];
    if (typeof html === "string") {
      drawback.bodyHtml = html;
    }
  }
  for (const boon of store.boons) {
    const html = bodies.boons[boon.id];
    if (typeof html === "string") {
      boon.bodyHtml = html;
    }
  }
}

export type SelectedIds = {
  drawbacks: string[];
  sphereDrawbacks: string[];
  boons: string[];
};

export const SAVED_TRADITIONS_STORAGE_KEY =
  "spheres-wiki:saved-casting-traditions";
export const SAVED_TRADITIONS_SCHEMA_VERSION = 1;
export const MAX_TRADITION_NAME_LENGTH = 200;
const MAX_TRADITION_NOTES_LENGTH = 1000;

export type SavedTraditionRecord = {
  id: string;
  name: string;
  notes?: string;
  v: number;
  ts: number;
  traditionId?: string;
  choices?: Record<string, string[]>;
  drawbacks: string[];
  sphereDrawbacks: string[];
  boons: string[];
  cam?: AbilityScore;
  camOverride: boolean;
  manualGDV: number;
  manualBoonSlots: number;
};

const VALID_CAMS = new Set<AbilityScore>([
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
]);

export function parseValidCam(raw: unknown): AbilityScore | undefined {
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase() as AbilityScore;
  return VALID_CAMS.has(normalized) ? normalized : undefined;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function toNonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
}

function sanitizeChoices(value: unknown): Record<string, string[]> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const cleaned: Record<string, string[]> = {};
  for (const [key, rawOptions] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const cleanKey = key.trim();
    if (!cleanKey) continue;
    const opts = toStringArray(rawOptions);
    if (opts.length > 0) cleaned[cleanKey] = opts;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function resolveSavedTraditionId(
  rawTraditionId: unknown,
  store?: BuilderStore,
): string | undefined {
  if (typeof rawTraditionId !== "string") return undefined;
  const trimmed = rawTraditionId.trim().slice(0, 128);
  if (!trimmed) return undefined;
  if (store && !store.traditions.some((t) => t.id === trimmed)) {
    return undefined;
  }
  return trimmed;
}

function finiteNumberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function sanitizeTraditionNotes(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.replace(/\r\n?/g, "\n").trim();
  return trimmed ? trimmed.slice(0, MAX_TRADITION_NOTES_LENGTH) : undefined;
}

function sanitizeSavedName(raw: unknown): string {
  if (typeof raw !== "string") return "Unnamed Tradition";
  const trimmed = raw.trim();
  return trimmed
    ? trimmed.slice(0, MAX_TRADITION_NAME_LENGTH)
    : "Unnamed Tradition";
}

export function sanitizeSavedTraditionRecord(
  raw: unknown,
  store?: BuilderStore,
): SavedTraditionRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.id !== "string" || !rec.id.trim()) return null;

  const rawIds: SelectedIds = {
    drawbacks: toStringArray(rec.drawbacks),
    sphereDrawbacks: toStringArray(rec.sphereDrawbacks),
    boons: toStringArray(rec.boons),
  };
  const selected = store ? pruneSelectionForStore(rawIds, store) : rawIds;
  const cam = parseValidCam(rec.cam);
  const notes = sanitizeTraditionNotes(rec.notes);
  const traditionId = resolveSavedTraditionId(rec.traditionId, store);
  const choices = sanitizeChoices(rec.choices);

  return {
    id: rec.id.trim().slice(0, 128),
    name: sanitizeSavedName(rec.name),
    ...(notes ? { notes } : {}),
    v: finiteNumberOr(rec.v, SAVED_TRADITIONS_SCHEMA_VERSION),
    ts: finiteNumberOr(rec.ts, Date.now()),
    ...(traditionId ? { traditionId } : {}),
    ...(choices ? { choices } : {}),
    drawbacks: selected.drawbacks,
    sphereDrawbacks: selected.sphereDrawbacks,
    boons: selected.boons,
    ...(cam ? { cam } : {}),
    camOverride: rec.camOverride === true,
    manualGDV: toNonNegativeInt(rec.manualGDV),
    manualBoonSlots: toNonNegativeInt(rec.manualBoonSlots),
  };
}

export function loadSavedTraditionsFromStorage(
  storage: Pick<Storage, "getItem"> = localStorage,
): SavedTraditionRecord[] {
  try {
    const raw = storage.getItem(SAVED_TRADITIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeSavedTraditionRecord(item))
      .filter((item): item is SavedTraditionRecord => item !== null);
  } catch {
    return [];
  }
}

export function saveSavedTraditionsToStorage(
  records: SavedTraditionRecord[],
  storage: Pick<Storage, "setItem"> = localStorage,
): boolean {
  try {
    storage.setItem(SAVED_TRADITIONS_STORAGE_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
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
  for (const [, items] of groups) {
    items.sort((a, b) => a.name.localeCompare(b.name));
  }
  return new Map(
    [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])),
  );
}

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
  rulesConfig?: TraditionRulesConfig,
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

  const diagnostics = validateTradition(hypothetical, traitData, rulesConfig);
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

export function addDrawbackIdToSelection(
  ids: SelectedIds,
  drawback: Pick<ClientDrawback, "id" | "drawbackKind">,
): void {
  const bucket =
    drawback.drawbackKind === "general" ? ids.drawbacks : ids.sphereDrawbacks;
  if (!bucket.includes(drawback.id)) bucket.push(drawback.id);
}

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
    const drawback = store.drawbacks.find((d) => d.id === missingId);
    if (drawback) {
      addDrawbackIdToSelection(result, drawback);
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
        sphereDrawbacks: result.sphereDrawbacks.map((id) => ({ id })),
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
  rulesConfig?: TraditionRulesConfig,
): boolean {
  if (diagnostic.code !== "missing-prerequisite") return false;

  const entryId = diagnostic.sourceIds[0];
  const entry =
    store.drawbacks.find((d) => d.id === entryId) ??
    store.boons.find((b) => b.id === entryId);
  if (!entry?.requires) return false;

  const missingIds = collectRequiredIds(entry.requires as TraditionPredicate);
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
  const diagnostics = validateTradition(selection, traitData, rulesConfig);
  return diagnostics.filter((d) => d.severity === "error").length === 0;
}

export function collectRequiredIds(predicate: TraditionPredicate): string[] {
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
