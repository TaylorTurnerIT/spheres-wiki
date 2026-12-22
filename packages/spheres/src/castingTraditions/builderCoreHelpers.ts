// Ruleset-agnostic client helpers for the Casting/Martial Tradition Builder.
// Zero dependencies on `@/pf1e/`, `@/config/`, or site preference policies.

import {
  clampManualAdjustment,
  MAX_MANUAL_ADJUSTMENT,
  summarizeTradition,
  type TraditionRulesConfig,
} from "./rules";
import type {
  AbilityScore,
  BoonRuleData,
  DrawbackRuleData,
  EntryBodyFields,
  EntryRef,
  TraditionDiagnostic,
  TraditionDraft,
  TraditionPredicate,
  TraditionRuleData,
  TraditionSelection,
  TraditionSummary,
} from "./types";

export { clampManualAdjustment, MAX_MANUAL_ADJUSTMENT };

export type ClientDrawback = DrawbackRuleData & {
  sourceBookTitle: string;
  provenance?: string;
  tags?: string[];
};

export type ClientBoon = BoonRuleData & {
  sourceBookTitle: string;
  provenance?: string;
  tags?: string[];
};

export type ClientTradition = TraditionRuleData & {
  provenance?: string;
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

export function resolveEntrySnippet(
  entry: EntryBodyFields,
  maxLen = 200,
): string {
  if (entry.snippet) return entry.snippet.slice(0, maxLen);
  const plain = getEntryPlainText(entry);
  return plain ? plain.slice(0, maxLen) : "";
}

export function hydrateBuilderStoreBodies(
  store: BuilderStore,
  bodies: BuilderBodiesPayload,
): void {
  for (const drawback of store.drawbacks) {
    const html = bodies.drawbacks[drawback.id];
    if (typeof html === "string") {
      drawback.bodyHtml = html;
      plainTextCache.delete(drawback);
    }
  }
  for (const boon of store.boons) {
    const html = bodies.boons[boon.id];
    if (typeof html === "string") {
      boon.bodyHtml = html;
      plainTextCache.delete(boon);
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
export const MAX_TRADITION_NOTES_LENGTH = 1000;
export const MAX_ID_LENGTH = 128;
export const MAX_OPTION_LENGTH = 160;
export const MAX_ARRAY_ITEMS = 64;
export const MAX_CHOICE_KEYS = 32;
export const MAX_CHOICE_OPTIONS = 32;
export const MAX_ENTRY_REPEAT_COUNT = 99;
export const MAX_SAVED_RECORDS = 200;
export const FORBIDDEN_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const MAX_FIX_CANDIDATES = 16;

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
  drawbackRefs?: EntryRef[];
  sphereDrawbackRefs?: EntryRef[];
  boonRefs?: EntryRef[];
  cam?: AbilityScore;
  camOverride: boolean;
  manualGDV: number;
  manualBoonSlots: number;
};

export type SafePrerequisiteFixResult =
  | {
      safe: true;
      addedIds: string[];
      nextSelection: TraditionSelection;
      summary: TraditionSummary;
    }
  | { safe: false };

const VALID_CAMS = new Set<AbilityScore>([
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
]);

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: " ",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  mdash: "—",
  ndash: "–",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: "…",
};

const plainTextCache = new WeakMap<EntryBodyFields, string>();

function decodeHtmlEntity(match: string, entity: string): string {
  if (entity.startsWith("#x") || entity.startsWith("#X")) {
    const code = Number.parseInt(entity.slice(2), 16);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : match;
  }
  if (entity.startsWith("#")) {
    const code = Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : match;
  }
  return Object.hasOwn(NAMED_HTML_ENTITIES, entity)
    ? NAMED_HTML_ENTITIES[entity]
    : match;
}

/**
 * Convert sanitized HTML body markup to readable plain text.
 * Preserves block breaks as newlines and decodes `&amp;` last to avoid double-unescaping.
 */
export function stripBodyHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) =>
      entity === "amp" ? full : decodeHtmlEntity(full, entity),
    )
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Return plain text for an entry, lazily deriving and caching from `bodyHtml` when omitted. */
export function getEntryPlainText(entry: EntryBodyFields): string {
  if (typeof entry.bodyPlain === "string" && entry.bodyPlain.length > 0) {
    return entry.bodyPlain;
  }
  if (typeof entry.bodyHtml !== "string" || entry.bodyHtml.length === 0) {
    return "";
  }
  const cached = plainTextCache.get(entry);
  if (cached !== undefined) return cached;
  const derived = stripBodyHtml(entry.bodyHtml);
  plainTextCache.set(entry, derived);
  return derived;
}

export function generateLocalId(prefix = "tradition"): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function parseValidCam(raw: unknown): AbilityScore | undefined {
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase() as AbilityScore;
  return VALID_CAMS.has(normalized) ? normalized : undefined;
}

export function sanitizeOptionalId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, MAX_ID_LENGTH);
  return trimmed || undefined;
}

function sanitizeOptionalOption(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, MAX_OPTION_LENGTH);
  return trimmed || undefined;
}

export function sanitizeIdList(
  raw: unknown,
  maxItems = MAX_ARRAY_ITEMS,
): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (result.length >= maxItems) break;
    const id = sanitizeOptionalId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

export function entryRefHasMetadata(ref: EntryRef): boolean {
  const count = ref.count ?? 1;
  return (
    (Number.isFinite(count) && Math.trunc(count) > 1) ||
    Boolean(ref.option?.trim()) ||
    Boolean(ref.sphere?.trim())
  );
}

function entryRefKey(ref: EntryRef): string {
  const count =
    typeof ref.count === "number" && Number.isFinite(ref.count)
      ? Math.min(MAX_ENTRY_REPEAT_COUNT, Math.max(1, Math.trunc(ref.count)))
      : 1;
  return `${ref.id}|${count}|${ref.option ?? ""}|${ref.sphere ?? ""}`;
}

function sanitizeSingleEntryRef(raw: unknown): EntryRef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = sanitizeOptionalId(rec.id);
  if (!id || FORBIDDEN_KEYS.has(id)) return null;
  const ref: EntryRef = { id };
  if (typeof rec.count === "number" && Number.isFinite(rec.count)) {
    const count = Math.min(
      MAX_ENTRY_REPEAT_COUNT,
      Math.max(1, Math.trunc(rec.count)),
    );
    if (count > 1) ref.count = count;
  }
  const option = sanitizeOptionalOption(rec.option);
  if (option) ref.option = option;
  const sphere = sanitizeOptionalId(rec.sphere);
  if (sphere && !FORBIDDEN_KEYS.has(sphere)) ref.sphere = sphere;
  return ref;
}

export function sanitizeEntryRefs(
  raw: unknown,
  maxItems = MAX_ARRAY_ITEMS,
): EntryRef[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: EntryRef[] = [];
  for (const item of raw) {
    if (result.length >= maxItems) break;
    const ref = sanitizeSingleEntryRef(item);
    if (!ref) continue;
    const key = entryRefKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(ref);
  }
  return result;
}

export function mergeEntryRefMetadata(
  ids: string[],
  refs: readonly EntryRef[] | undefined,
): EntryRef[] {
  if (!refs || refs.length === 0) return ids.map((id) => ({ id }));
  const allowed = new Set(ids);
  const byId = new Map<string, EntryRef[]>();
  for (const ref of refs) {
    if (!allowed.has(ref.id)) continue;
    const list = byId.get(ref.id);
    if (list) list.push({ ...ref });
    else byId.set(ref.id, [{ ...ref }]);
  }
  return ids.flatMap((id) => byId.get(id) ?? [{ id }]);
}

export function sanitizeChoices(
  value: unknown,
): Record<string, string[]> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const cleaned: Record<string, string[]> = {};
  let count = 0;
  for (const [key, rawOptions] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (count >= MAX_CHOICE_KEYS) break;
    const cleanKey = sanitizeOptionalId(key);
    if (!cleanKey || FORBIDDEN_KEYS.has(cleanKey)) continue;
    const opts = sanitizeIdList(rawOptions, MAX_CHOICE_OPTIONS);
    if (opts.length === 0) continue;
    cleaned[cleanKey] = opts;
    count += 1;
  }
  return count > 0 ? cleaned : undefined;
}

function resolveSavedTraditionId(
  rawTraditionId: unknown,
  store?: BuilderStore,
): string | undefined {
  const trimmed = sanitizeOptionalId(rawTraditionId);
  if (!trimmed) return undefined;
  if (store && !store.traditions.some((t) => t.id === trimmed)) {
    return undefined;
  }
  return trimmed;
}

function sanitizeVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return SAVED_TRADITIONS_SCHEMA_VERSION;
  }
  return Math.max(0, Math.trunc(value));
}

function sanitizeTimestamp(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return Date.now();
  }
  return value;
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

function filterRefsForIds(
  rawRefs: unknown,
  allowedIds: string[],
): EntryRef[] | undefined {
  const allowed = new Set(allowedIds);
  const refs = sanitizeEntryRefs(rawRefs).filter(
    (ref) => allowed.has(ref.id) && entryRefHasMetadata(ref),
  );
  return refs.length > 0 ? refs : undefined;
}

export function sanitizeSavedTraditionRecord(
  raw: unknown,
  store?: BuilderStore,
): SavedTraditionRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = sanitizeOptionalId(rec.id);
  if (!id) return null;

  const rawIds: SelectedIds = {
    drawbacks: sanitizeIdList(rec.drawbacks),
    sphereDrawbacks: sanitizeIdList(rec.sphereDrawbacks),
    boons: sanitizeIdList(rec.boons),
  };
  const selected = store ? pruneSelectionForStore(rawIds, store) : rawIds;
  const drawbackRefs = filterRefsForIds(rec.drawbackRefs, selected.drawbacks);
  const sphereDrawbackRefs = filterRefsForIds(
    rec.sphereDrawbackRefs,
    selected.sphereDrawbacks,
  );
  const boonRefs = filterRefsForIds(rec.boonRefs, selected.boons);
  const cam = parseValidCam(rec.cam);
  const notes = sanitizeTraditionNotes(rec.notes);
  const traditionId = resolveSavedTraditionId(rec.traditionId, store);
  const choices = sanitizeChoices(rec.choices);

  return {
    id,
    name: sanitizeSavedName(rec.name),
    ...(notes ? { notes } : {}),
    v: sanitizeVersion(rec.v),
    ts: sanitizeTimestamp(rec.ts),
    ...(traditionId ? { traditionId } : {}),
    ...(choices ? { choices } : {}),
    drawbacks: selected.drawbacks,
    sphereDrawbacks: selected.sphereDrawbacks,
    boons: selected.boons,
    ...(drawbackRefs ? { drawbackRefs } : {}),
    ...(sphereDrawbackRefs ? { sphereDrawbackRefs } : {}),
    ...(boonRefs ? { boonRefs } : {}),
    ...(cam ? { cam } : {}),
    camOverride: rec.camOverride === true,
    manualGDV: clampManualAdjustment(rec.manualGDV),
    manualBoonSlots: clampManualAdjustment(rec.manualBoonSlots),
  };
}

export function loadSavedTraditionsFromStorage(
  storage: Pick<Storage, "getItem"> = localStorage,
): SavedTraditionRecord[] {
  try {
    const raw = storage.getItem(SAVED_TRADITIONS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const results: SavedTraditionRecord[] = [];
    for (const item of parsed) {
      if (results.length >= MAX_SAVED_RECORDS) break;
      const sanitized = sanitizeSavedTraditionRecord(item);
      if (sanitized) results.push(sanitized);
    }
    return results;
  } catch {
    return [];
  }
}

export function saveSavedTraditionsToStorage(
  records: SavedTraditionRecord[],
  storage: Pick<Storage, "setItem"> = localStorage,
): boolean {
  try {
    const capped = records.slice(0, MAX_SAVED_RECORDS);
    storage.setItem(SAVED_TRADITIONS_STORAGE_KEY, JSON.stringify(capped));
    return true;
  } catch {
    return false;
  }
}

export function draftToSelection(draft: TraditionDraft): TraditionSelection {
  return {
    ...(draft.traditionId ? { traditionId: draft.traditionId } : {}),
    ...(draft.name ? { name: draft.name } : {}),
    ...(draft.notes ? { notes: draft.notes } : {}),
    ...(draft.cam ? { cam: draft.cam } : {}),
    ...(draft.camOverride ? { camOverride: true } : {}),
    ...(draft.manualGeneralDrawbackValue > 0
      ? { manualGeneralDrawbackValue: draft.manualGeneralDrawbackValue }
      : {}),
    ...(draft.manualBoonSlots > 0
      ? { manualBoonSlots: draft.manualBoonSlots }
      : {}),
    drawbacks: draft.drawbacks.map((ref) => ({ ...ref })),
    sphereDrawbacks: draft.sphereDrawbacks.map((ref) => ({ ...ref })),
    boons: draft.boons.map((ref) => ({ ...ref })),
    ...(draft.choices
      ? {
          choices: Object.fromEntries(
            Object.entries(draft.choices).map(([k, v]) => [k, [...v]]),
          ),
        }
      : {}),
  };
}

export function selectionToDraft(
  selection: TraditionSelection,
): TraditionDraft {
  return {
    ...(selection.traditionId ? { traditionId: selection.traditionId } : {}),
    ...(selection.name ? { name: selection.name } : {}),
    ...(selection.notes ? { notes: selection.notes } : {}),
    ...(selection.cam ? { cam: selection.cam } : {}),
    camOverride: selection.camOverride === true,
    manualGeneralDrawbackValue: clampManualAdjustment(
      selection.manualGeneralDrawbackValue,
    ),
    manualBoonSlots: clampManualAdjustment(selection.manualBoonSlots),
    drawbacks: selection.drawbacks.map((ref) => ({ ...ref })),
    sphereDrawbacks: (selection.sphereDrawbacks ?? []).map((ref) => ({
      ...ref,
    })),
    boons: selection.boons.map((ref) => ({ ...ref })),
    ...(selection.choices
      ? {
          choices: Object.fromEntries(
            Object.entries(selection.choices).map(([k, v]) => [k, [...v]]),
          ),
        }
      : {}),
  };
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

export function addDrawbackIdToSelection(
  ids: SelectedIds,
  drawback: Pick<ClientDrawback, "id" | "drawbackKind">,
): void {
  const bucket =
    drawback.drawbackKind === "general" ? ids.drawbacks : ids.sphereDrawbacks;
  if (!bucket.includes(drawback.id)) bucket.push(drawback.id);
}

function dedupeBranches(branches: string[][]): string[][] {
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const branch of branches) {
    if (out.length >= MAX_FIX_CANDIDATES) break;
    const unique = [...new Set(branch)];
    const sig = [...unique].sort().join("|");
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(unique);
  }
  return out;
}

function crossProductBranches(left: string[][], right: string[][]): string[][] {
  const combined: string[][] = [];
  for (const base of left) {
    for (const extra of right) {
      if (combined.length >= MAX_FIX_CANDIDATES) break;
      combined.push([...base, ...extra]);
    }
  }
  return dedupeBranches(combined);
}

function combineAllPrerequisiteBranches(
  predicates: TraditionPredicate[],
): string[][] {
  let acc: string[][] = [[]];
  for (const child of predicates) {
    const childBranches = computePrerequisiteFixCandidates(child);
    if (childBranches.length === 0) return [];
    acc = crossProductBranches(acc, childBranches);
  }
  return acc;
}

function computePrerequisiteFixCandidates(
  predicate: TraditionPredicate,
): string[][] {
  if ("drawback" in predicate) return [[predicate.drawback]];
  if ("boon" in predicate) return [[predicate.boon]];
  // "not" and "choice" cannot be satisfied by adding drawback/boon IDs; keep empty branch
  // so post-condition checks can still evaluate enclosing `all` clauses.
  if ("not" in predicate || "choice" in predicate) return [[]];
  if ("any" in predicate) {
    return dedupeBranches(
      predicate.any.flatMap(computePrerequisiteFixCandidates),
    );
  }
  if ("all" in predicate) {
    return combineAllPrerequisiteBranches(predicate.all);
  }
  return [];
}

function diagnosticKey(d: TraditionDiagnostic): string {
  return `${d.code}|${d.sourceIds.join(",")}`;
}

function isSelectedIdsInput(
  input: SelectedIds | TraditionSelection,
): input is SelectedIds {
  const first =
    input.drawbacks[0] ?? input.sphereDrawbacks?.[0] ?? input.boons[0];
  return first === undefined || typeof first === "string";
}

function normalizeSelectionInput(
  input: SelectedIds | TraditionSelection,
): TraditionSelection {
  if (
    "camOverride" in input ||
    "manualGeneralDrawbackValue" in input ||
    "manualBoonSlots" in input ||
    "traditionId" in input ||
    "choices" in input
  ) {
    return {
      ...input,
      drawbacks: input.drawbacks.map((r) => ({ ...r })),
      sphereDrawbacks: (input.sphereDrawbacks ?? []).map((r) => ({ ...r })),
      boons: input.boons.map((r) => ({ ...r })),
    };
  }
  if (isSelectedIdsInput(input)) {
    return {
      drawbacks: input.drawbacks.map((id) => ({ id })),
      sphereDrawbacks: input.sphereDrawbacks.map((id) => ({ id })),
      boons: input.boons.map((id) => ({ id })),
    };
  }
  return {
    ...input,
    drawbacks: input.drawbacks.map((r) => ({ ...r })),
    sphereDrawbacks: (input.sphereDrawbacks ?? []).map((r) => ({ ...r })),
    boons: input.boons.map((r) => ({ ...r })),
  };
}

function applyBranchToSelection(
  base: TraditionSelection,
  branchIds: string[],
  store: BuilderStore,
): {
  nextSelection: TraditionSelection;
  addedIds: string[];
  addedBoon: boolean;
} | null {
  const drawbacks = base.drawbacks.map((r) => ({ ...r }));
  const sphereDrawbacks = (base.sphereDrawbacks ?? []).map((r) => ({ ...r }));
  const boons = base.boons.map((r) => ({ ...r }));
  const addedIds: string[] = [];
  let addedBoon = false;

  for (const id of branchIds) {
    const drawback = store.drawbacks.find((d) => d.id === id);
    if (drawback) {
      const target =
        drawback.drawbackKind === "general" ? drawbacks : sphereDrawbacks;
      if (!target.some((r) => r.id === id)) {
        target.push({ id });
        addedIds.push(id);
      }
      continue;
    }
    const boon = store.boons.find((b) => b.id === id);
    if (!boon) return null;
    if (!boons.some((r) => r.id === id)) {
      boons.push({ id });
      addedIds.push(id);
      addedBoon = true;
    }
  }

  return {
    nextSelection: { ...base, drawbacks, sphereDrawbacks, boons },
    addedIds,
    addedBoon,
  };
}

function isCandidateBranchSafe(
  targetEntryId: string,
  baselineErrors: Set<string>,
  baselineDeficit: number,
  candidateSummary: TraditionSummary,
  addedBoon: boolean,
): boolean {
  const stillMissing = candidateSummary.diagnostics.some(
    (d) =>
      d.severity === "error" &&
      d.code === "missing-prerequisite" &&
      d.sourceIds[0] === targetEntryId,
  );
  if (stillMissing) return false;

  const hasNewError = candidateSummary.diagnostics.some(
    (d) => d.severity === "error" && !baselineErrors.has(diagnosticKey(d)),
  );
  if (hasNewError) return false;

  if (addedBoon) {
    const candidateDeficit = Math.max(
      0,
      candidateSummary.usedBoonSlots - candidateSummary.totalBoonSlots,
    );
    if (candidateDeficit > baselineDeficit) return false;
  }

  return true;
}

/**
 * Find the smallest prerequisite-fix branch that resolves `diagnostic` against
 * the active filtered `store` without introducing new errors or worsening boon deficit.
 * Respects GM overrides, choices, `any`/`all` predicates, and unrelated pre-existing errors.
 */
export function findSafePrerequisiteFix(
  diagnostic: TraditionDiagnostic,
  selection: TraditionSelection,
  store: BuilderStore,
  rulesConfig?: TraditionRulesConfig,
): SafePrerequisiteFixResult {
  if (diagnostic.code !== "missing-prerequisite") return { safe: false };
  const entryId = diagnostic.sourceIds[0];
  if (!entryId) return { safe: false };
  const entry =
    store.drawbacks.find((d) => d.id === entryId) ??
    store.boons.find((b) => b.id === entryId);
  if (!entry?.requires) return { safe: false };

  const baseline = summarizeTradition(selection, store, rulesConfig);
  const baselineErrors = new Set(
    baseline.diagnostics
      .filter((d) => d.severity === "error")
      .map(diagnosticKey),
  );
  const baselineDeficit = Math.max(
    0,
    baseline.usedBoonSlots - baseline.totalBoonSlots,
  );

  const candidates = computePrerequisiteFixCandidates(entry.requires).sort(
    (a, b) => a.length - b.length,
  );

  for (const branch of candidates) {
    const applied = applyBranchToSelection(selection, branch, store);
    if (!applied) continue;
    const candidateSummary = summarizeTradition(
      applied.nextSelection,
      store,
      rulesConfig,
    );
    if (
      isCandidateBranchSafe(
        entryId,
        baselineErrors,
        baselineDeficit,
        candidateSummary,
        applied.addedBoon,
      )
    ) {
      return {
        safe: true,
        addedIds: applied.addedIds,
        nextSelection: applied.nextSelection,
        summary: candidateSummary,
      };
    }
  }

  return { safe: false };
}

export function isSafeFix(
  diagnostic: TraditionDiagnostic,
  store: BuilderStore,
  selectedIdsOrSelection: SelectedIds | TraditionSelection,
  rulesConfig?: TraditionRulesConfig,
): boolean {
  const selection = normalizeSelectionInput(selectedIdsOrSelection);
  return findSafePrerequisiteFix(diagnostic, selection, store, rulesConfig)
    .safe;
}
