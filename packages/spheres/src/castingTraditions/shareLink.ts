import {
  clampManualAdjustment,
  entryRefHasMetadata,
  FORBIDDEN_KEYS,
  MAX_ARRAY_ITEMS,
  MAX_ENTRY_REPEAT_COUNT,
  MAX_ID_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_TRADITION_NAME_LENGTH,
  mergeEntryRefMetadata,
  parseValidCam,
  SAVED_TRADITIONS_SCHEMA_VERSION,
  type SavedTraditionRecord,
  sanitizeChoices,
  sanitizeEntryRefs,
  sanitizeIdList,
  sanitizeOptionalId,
  sanitizeTraditionNotes,
} from "./builderCoreHelpers";
import type {
  AbilityScore,
  EntryRef,
  TraditionDraft,
  TraditionSelection,
} from "./types";

const TOKEN_PREFIX_DEFLATE = "v1.";
const TOKEN_PREFIX_RAW = "v1u.";
const MAX_TOKEN_LENGTH = 8192;
const MAX_DECOMPRESSED_BYTES = 32768;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const RECOGNIZED_WIRE_KEYS = [
  "n",
  "nt",
  "c",
  "o",
  "g",
  "s",
  "t",
  "d",
  "sd",
  "b",
  "dr",
  "sdr",
  "br",
  "ch",
] as const;

export type SharedTraditionPayload = {
  name?: string;
  notes?: string;
  cam?: AbilityScore;
  camOverride: boolean;
  manualGDV: number;
  manualBoonSlots: number;
  traditionId?: string;
  choices?: Record<string, string[]>;
  drawbacks: string[];
  sphereDrawbacks: string[];
  boons: string[];
  drawbackRefs?: EntryRef[];
  sphereDrawbackRefs?: EntryRef[];
  boonRefs?: EntryRef[];
};

type CompactWireEntryRef = {
  i: string;
  k?: number;
  o?: string;
  sp?: string;
};

type CompactWirePayload = {
  n?: string;
  nt?: string;
  c?: AbilityScore;
  o?: 1;
  g?: number;
  s?: number;
  t?: string;
  d?: string[];
  sd?: string[];
  b?: string[];
  dr?: CompactWireEntryRef[];
  sdr?: CompactWireEntryRef[];
  br?: CompactWireEntryRef[];
  ch?: Record<string, string[]>;
};

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decodeBase64Url(encoded: string): Uint8Array | null {
  if (!encoded || !BASE64URL_RE.test(encoded)) return null;
  const remainder = encoded.length % 4;
  if (remainder === 1) return null;
  const padding = remainder === 0 ? "" : "=".repeat(4 - remainder);
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + padding;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function concatUint8Arrays(chunks: Uint8Array[], total: number): Uint8Array {
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function runByteTransform(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  maxOutputBytes: number,
): Promise<Uint8Array | null> {
  const writer = stream.writable.getWriter();
  let writeFailed = false;
  const writePromise = writer
    .write(bytes as BufferSource)
    .then(() => writer.close())
    .catch(() => {
      writeFailed = true;
    });

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxOutputBytes) {
        await reader.cancel().catch(() => undefined);
        await writer.abort().catch(() => undefined);
        await writePromise;
        return null;
      }
      chunks.push(value);
    }
    await writePromise;
    return writeFailed ? null : concatUint8Arrays(chunks, total);
  } catch {
    await reader.cancel().catch(() => undefined);
    await writePromise;
    return null;
  }
}

async function compressDeflateRaw(
  bytes: Uint8Array,
): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== "function") return null;
  try {
    return await runByteTransform(
      bytes,
      new CompressionStream("deflate-raw"),
      MAX_DECOMPRESSED_BYTES,
    );
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(
  bytes: Uint8Array,
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== "function") return null;
  try {
    return await runByteTransform(
      bytes,
      new DecompressionStream("deflate-raw"),
      MAX_DECOMPRESSED_BYTES,
    );
  } catch {
    return null;
  }
}

function sanitizeOptionalName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, MAX_TRADITION_NAME_LENGTH);
  return trimmed || undefined;
}

function refWireKey(ref: EntryRef): string {
  return `${ref.id}|${ref.count ?? 1}|${ref.option ?? ""}|${ref.sphere ?? ""}`;
}

function encodeWireRefs(
  ids: string[],
  rawRefs: readonly EntryRef[] | undefined,
): CompactWireEntryRef[] | undefined {
  if (!rawRefs || rawRefs.length === 0) return undefined;
  const allowed = new Set(ids);
  const refs = sanitizeEntryRefs(rawRefs).filter(
    (ref) => allowed.has(ref.id) && entryRefHasMetadata(ref),
  );
  if (refs.length === 0) return undefined;
  return refs.map((ref) => ({
    i: ref.id,
    ...(ref.count && ref.count > 1 ? { k: ref.count } : {}),
    ...(ref.option ? { o: ref.option } : {}),
    ...(ref.sphere ? { sp: ref.sphere } : {}),
  }));
}

function parseWireCount(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  const count = Math.min(MAX_ENTRY_REPEAT_COUNT, Math.max(1, Math.trunc(raw)));
  return count > 1 ? count : undefined;
}

function parseWireOption(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  return raw.trim().slice(0, MAX_OPTION_LENGTH) || undefined;
}

function parseWireSphere(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const sphere = raw.trim().slice(0, MAX_ID_LENGTH);
  return sphere && !FORBIDDEN_KEYS.has(sphere) ? sphere : undefined;
}

function decodeSingleWireRef(
  item: unknown,
  allowed: Set<string>,
): EntryRef | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  const id = sanitizeOptionalId(rec.i);
  if (!id || FORBIDDEN_KEYS.has(id) || !allowed.has(id)) return null;

  const ref: EntryRef = { id };
  const count = parseWireCount(rec.k);
  if (count) ref.count = count;
  const option = parseWireOption(rec.o);
  if (option) ref.option = option;
  const sphere = parseWireSphere(rec.sp);
  if (sphere) ref.sphere = sphere;

  return entryRefHasMetadata(ref) ? ref : null;
}

function decodeWireRefs(
  raw: unknown,
  allowedIds: string[],
): EntryRef[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const allowed = new Set(allowedIds);
  const seen = new Set<string>();
  const result: EntryRef[] = [];

  for (const item of raw) {
    if (result.length >= MAX_ARRAY_ITEMS) break;
    const ref = decodeSingleWireRef(item, allowed);
    if (!ref) continue;
    const key = refWireKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(ref);
  }

  return result.length > 0 ? result : undefined;
}

function toCompactWirePayload(
  payload: SharedTraditionPayload,
): CompactWirePayload {
  const name = sanitizeOptionalName(payload.name);
  const notes = sanitizeTraditionNotes(payload.notes);
  const cam = parseValidCam(payload.cam);
  const traditionId = sanitizeOptionalId(payload.traditionId);
  const drawbacks = sanitizeIdList(payload.drawbacks);
  const sphereDrawbacks = sanitizeIdList(payload.sphereDrawbacks);
  const boons = sanitizeIdList(payload.boons);
  const drawbackRefs = encodeWireRefs(drawbacks, payload.drawbackRefs);
  const sphereDrawbackRefs = encodeWireRefs(
    sphereDrawbacks,
    payload.sphereDrawbackRefs,
  );
  const boonRefs = encodeWireRefs(boons, payload.boonRefs);
  const choices = sanitizeChoices(payload.choices);
  const manualGDV = clampManualAdjustment(payload.manualGDV);
  const manualBoonSlots = clampManualAdjustment(payload.manualBoonSlots);

  const wire: CompactWirePayload = {};
  if (name && name !== "Unnamed Tradition") wire.n = name;
  if (notes) wire.nt = notes;
  if (cam) wire.c = cam;
  if (payload.camOverride) wire.o = 1;
  if (manualGDV > 0) wire.g = manualGDV;
  if (manualBoonSlots > 0) wire.s = manualBoonSlots;
  if (traditionId) wire.t = traditionId;
  if (drawbacks.length > 0) wire.d = drawbacks;
  if (sphereDrawbacks.length > 0) wire.sd = sphereDrawbacks;
  if (boons.length > 0) wire.b = boons;
  if (drawbackRefs) wire.dr = drawbackRefs;
  if (sphereDrawbackRefs) wire.sdr = sphereDrawbackRefs;
  if (boonRefs) wire.br = boonRefs;
  if (choices) wire.ch = choices;

  if (Object.keys(wire).length === 0) {
    wire.n = "Unnamed Tradition";
  }
  return wire;
}

function fromWireObject(raw: unknown): SharedTraditionPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const hasKnownKey = RECOGNIZED_WIRE_KEYS.some((key) =>
    Object.hasOwn(rec, key),
  );
  if (!hasKnownKey) return null;

  const name = sanitizeOptionalName(rec.n);
  const notes = sanitizeTraditionNotes(rec.nt);
  const cam = parseValidCam(rec.c);
  const traditionId = sanitizeOptionalId(rec.t);
  const choices = sanitizeChoices(rec.ch);
  const drawbacks = sanitizeIdList(rec.d);
  const sphereDrawbacks = sanitizeIdList(rec.sd);
  const boons = sanitizeIdList(rec.b);
  const drawbackRefs = decodeWireRefs(rec.dr, drawbacks);
  const sphereDrawbackRefs = decodeWireRefs(rec.sdr, sphereDrawbacks);
  const boonRefs = decodeWireRefs(rec.br, boons);

  return {
    ...(name ? { name } : {}),
    ...(notes ? { notes } : {}),
    ...(cam ? { cam } : {}),
    camOverride: rec.o === 1 || rec.o === true,
    manualGDV: clampManualAdjustment(rec.g),
    manualBoonSlots: clampManualAdjustment(rec.s),
    ...(traditionId ? { traditionId } : {}),
    ...(choices ? { choices } : {}),
    drawbacks,
    sphereDrawbacks,
    boons,
    ...(drawbackRefs ? { drawbackRefs } : {}),
    ...(sphereDrawbackRefs ? { sphereDrawbackRefs } : {}),
    ...(boonRefs ? { boonRefs } : {}),
  };
}

/** Encode a custom Casting Tradition into a compact, URL-safe reversible token. */
export async function encodeTraditionShareToken(
  payload: SharedTraditionPayload,
): Promise<string> {
  const wire = toCompactWirePayload(payload);
  const jsonBytes = new TextEncoder().encode(JSON.stringify(wire));
  const rawToken = `${TOKEN_PREFIX_RAW}${encodeBase64Url(jsonBytes)}`;
  const compressed = await compressDeflateRaw(jsonBytes);
  if (!compressed) return rawToken;
  const compressedToken = `${TOKEN_PREFIX_DEFLATE}${encodeBase64Url(compressed)}`;
  return compressedToken.length < rawToken.length ? compressedToken : rawToken;
}

/** Decode and strictly sanitize a share token (`v1.` deflated or `v1u.` raw). */
export async function decodeTraditionShareToken(
  rawToken: string,
): Promise<SharedTraditionPayload | null> {
  const token = rawToken.trim();
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;

  let jsonBytes: Uint8Array | null = null;
  if (token.startsWith(TOKEN_PREFIX_DEFLATE)) {
    const encoded = token.slice(TOKEN_PREFIX_DEFLATE.length);
    const compressed = decodeBase64Url(encoded);
    if (!compressed) return null;
    jsonBytes = await decompressDeflateRaw(compressed);
  } else if (token.startsWith(TOKEN_PREFIX_RAW)) {
    const encoded = token.slice(TOKEN_PREFIX_RAW.length);
    const decoded = decodeBase64Url(encoded);
    if (!decoded || decoded.byteLength > MAX_DECOMPRESSED_BYTES) return null;
    jsonBytes = decoded;
  } else {
    return null;
  }

  if (!jsonBytes) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(jsonBytes);
    return fromWireObject(JSON.parse(text));
  } catch {
    return null;
  }
}

function normalizeBasePath(basePath: string): string {
  if (!basePath) return "/";
  return basePath.endsWith("/") ? basePath : `${basePath}/`;
}

/** Build the canonical share preview URL (hash-based so custom data stays client-side). */
export function buildTraditionShareUrl(
  token: string,
  origin: string,
  basePath = "/",
  sharePath = "power/casting-traditions/share/",
): string {
  const base = normalizeBasePath(basePath);
  const cleanShare = sharePath.replace(/^\/+/, "");
  return `${origin.replace(/\/$/, "")}${base}${cleanShare}#${token}`;
}

/** Build the hash-based Builder hydration URL so custom data stays strictly client-side. */
export function buildBuilderShareUrl(token: string, basePath = "/"): string {
  const base = normalizeBasePath(basePath);
  return `${base}power/casting-traditions/#share=${encodeURIComponent(token)}`;
}

function tryDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Extract a share token from `#v1...`, `#share=...`, `#builder&share=...`, `?share=...`, or `?t=...`. */
export function extractShareTokenFromLocation(locationLike: {
  hash?: string;
  search?: string;
}): string | null {
  const rawHash = (locationLike.hash ?? "").replace(/^#/, "").trim();
  if (rawHash) {
    const decodedHash = tryDecodeUriComponent(rawHash);
    if (
      decodedHash.startsWith(TOKEN_PREFIX_DEFLATE) ||
      decodedHash.startsWith(TOKEN_PREFIX_RAW)
    ) {
      return decodedHash;
    }
    if (rawHash.includes("=")) {
      const hashParams = new URLSearchParams(rawHash);
      const fromHash = hashParams.get("share") ?? hashParams.get("t");
      if (fromHash?.trim()) return fromHash.trim();
    }
  }

  const rawSearch = locationLike.search ?? "";
  if (rawSearch) {
    const searchParams = new URLSearchParams(rawSearch);
    const fromSearch = searchParams.get("share") ?? searchParams.get("t");
    if (fromSearch?.trim()) return fromSearch.trim();
  }

  return null;
}

/** Parse legacy `?d=&sd=&b=&cam=` query parameters into a sanitized `TraditionDraft`. */
export function decodeLegacyUrlParams(search: string): TraditionDraft | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const d = params.get("d");
  const sd = params.get("sd");
  const b = params.get("b");
  const cam = params.get("cam");
  if (!d && !sd && !b && !cam) return null;

  const parsedCam = parseValidCam(cam);
  return {
    ...(parsedCam ? { cam: parsedCam } : {}),
    camOverride: false,
    manualGeneralDrawbackValue: 0,
    manualBoonSlots: 0,
    drawbacks: d ? sanitizeIdList(d.split(",")).map((id) => ({ id })) : [],
    sphereDrawbacks: sd
      ? sanitizeIdList(sd.split(",")).map((id) => ({ id }))
      : [],
    boons: b ? sanitizeIdList(b.split(",")).map((id) => ({ id })) : [],
  };
}

function splitRefsForShare(refs: readonly EntryRef[]): {
  ids: string[];
  metaRefs?: EntryRef[];
} {
  const sanitized = sanitizeEntryRefs(refs);
  const ids: string[] = [];
  const seen = new Set<string>();
  const metaRefs: EntryRef[] = [];
  for (const ref of sanitized) {
    if (!seen.has(ref.id)) {
      seen.add(ref.id);
      ids.push(ref.id);
    }
    if (entryRefHasMetadata(ref)) metaRefs.push(ref);
  }
  return { ids, metaRefs: metaRefs.length > 0 ? metaRefs : undefined };
}

export function draftToSharePayload(
  draft: TraditionDraft,
): SharedTraditionPayload {
  const d = splitRefsForShare(draft.drawbacks);
  const sd = splitRefsForShare(draft.sphereDrawbacks);
  const b = splitRefsForShare(draft.boons);
  const name = sanitizeOptionalName(draft.name);
  const notes = sanitizeTraditionNotes(draft.notes);
  const cam = parseValidCam(draft.cam);
  const traditionId = sanitizeOptionalId(draft.traditionId);
  const choices = sanitizeChoices(draft.choices);

  return {
    ...(name ? { name } : {}),
    ...(notes ? { notes } : {}),
    ...(cam ? { cam } : {}),
    camOverride: draft.camOverride === true,
    manualGDV: clampManualAdjustment(draft.manualGeneralDrawbackValue),
    manualBoonSlots: clampManualAdjustment(draft.manualBoonSlots),
    ...(traditionId ? { traditionId } : {}),
    ...(choices ? { choices } : {}),
    drawbacks: d.ids,
    sphereDrawbacks: sd.ids,
    boons: b.ids,
    ...(d.metaRefs ? { drawbackRefs: d.metaRefs } : {}),
    ...(sd.metaRefs ? { sphereDrawbackRefs: sd.metaRefs } : {}),
    ...(b.metaRefs ? { boonRefs: b.metaRefs } : {}),
  };
}

export function sharedTraditionToDraft(
  shared: SharedTraditionPayload,
): TraditionDraft {
  return {
    ...(shared.traditionId ? { traditionId: shared.traditionId } : {}),
    ...(shared.name ? { name: shared.name } : {}),
    ...(shared.notes ? { notes: shared.notes } : {}),
    ...(shared.cam ? { cam: shared.cam } : {}),
    camOverride: shared.camOverride === true,
    manualGeneralDrawbackValue: clampManualAdjustment(shared.manualGDV),
    manualBoonSlots: clampManualAdjustment(shared.manualBoonSlots),
    drawbacks: mergeEntryRefMetadata(shared.drawbacks, shared.drawbackRefs),
    sphereDrawbacks: mergeEntryRefMetadata(
      shared.sphereDrawbacks,
      shared.sphereDrawbackRefs,
    ),
    boons: mergeEntryRefMetadata(shared.boons, shared.boonRefs),
    ...(shared.choices
      ? {
          choices: Object.fromEntries(
            Object.entries(shared.choices).map(([k, v]) => [k, [...v]]),
          ),
        }
      : {}),
  };
}

export function sharedTraditionToSelection(
  shared: SharedTraditionPayload,
): TraditionSelection {
  return {
    ...(shared.traditionId ? { traditionId: shared.traditionId } : {}),
    ...(shared.name ? { name: shared.name } : {}),
    ...(shared.notes ? { notes: shared.notes } : {}),
    ...(shared.cam ? { cam: shared.cam } : {}),
    ...(shared.camOverride ? { camOverride: true } : {}),
    ...(shared.manualGDV
      ? { manualGeneralDrawbackValue: shared.manualGDV }
      : {}),
    ...(shared.manualBoonSlots
      ? { manualBoonSlots: shared.manualBoonSlots }
      : {}),
    drawbacks: mergeEntryRefMetadata(shared.drawbacks, shared.drawbackRefs),
    sphereDrawbacks: mergeEntryRefMetadata(
      shared.sphereDrawbacks,
      shared.sphereDrawbackRefs,
    ),
    boons: mergeEntryRefMetadata(shared.boons, shared.boonRefs),
    ...(shared.choices ? { choices: shared.choices } : {}),
  };
}

export function sharedTraditionToSavedRecord(
  shared: SharedTraditionPayload,
  id: string,
  ts = Date.now(),
): SavedTraditionRecord {
  const notes = sanitizeTraditionNotes(shared.notes);
  return {
    id,
    name: shared.name?.trim() || "Unnamed Tradition",
    ...(notes ? { notes } : {}),
    v: SAVED_TRADITIONS_SCHEMA_VERSION,
    ts,
    ...(shared.traditionId ? { traditionId: shared.traditionId } : {}),
    ...(shared.choices ? { choices: shared.choices } : {}),
    drawbacks: [...shared.drawbacks],
    sphereDrawbacks: [...shared.sphereDrawbacks],
    boons: [...shared.boons],
    ...(shared.drawbackRefs?.length
      ? { drawbackRefs: shared.drawbackRefs.map((r) => ({ ...r })) }
      : {}),
    ...(shared.sphereDrawbackRefs?.length
      ? { sphereDrawbackRefs: shared.sphereDrawbackRefs.map((r) => ({ ...r })) }
      : {}),
    ...(shared.boonRefs?.length
      ? { boonRefs: shared.boonRefs.map((r) => ({ ...r })) }
      : {}),
    ...(shared.cam ? { cam: shared.cam } : {}),
    camOverride: shared.camOverride,
    manualGDV: shared.manualGDV,
    manualBoonSlots: shared.manualBoonSlots,
  };
}

function stableChoiceSignature(
  choices: Record<string, string[]> | undefined,
): string {
  if (!choices) return "";
  return JSON.stringify(
    Object.keys(choices)
      .sort()
      .map((key) => [key, choices[key]]),
  );
}

function refListSignature(
  ids: string[],
  refs: readonly EntryRef[] | undefined,
): string {
  return JSON.stringify(
    mergeEntryRefMetadata(ids, refs).map((ref) => [
      ref.id,
      ref.count ?? 1,
      ref.option ?? "",
      ref.sphere ?? "",
    ]),
  );
}

/** Check whether two saved tradition records hold identical tradition content. */
export function isSameSavedTraditionContent(
  a: SavedTraditionRecord,
  b: SavedTraditionRecord,
): boolean {
  return (
    a.name === b.name &&
    (a.notes ?? "") === (b.notes ?? "") &&
    (a.cam ?? "") === (b.cam ?? "") &&
    a.camOverride === b.camOverride &&
    a.manualGDV === b.manualGDV &&
    a.manualBoonSlots === b.manualBoonSlots &&
    (a.traditionId ?? "") === (b.traditionId ?? "") &&
    refListSignature(a.drawbacks, a.drawbackRefs) ===
      refListSignature(b.drawbacks, b.drawbackRefs) &&
    refListSignature(a.sphereDrawbacks, a.sphereDrawbackRefs) ===
      refListSignature(b.sphereDrawbacks, b.sphereDrawbackRefs) &&
    refListSignature(a.boons, a.boonRefs) ===
      refListSignature(b.boons, b.boonRefs) &&
    stableChoiceSignature(a.choices) === stableChoiceSignature(b.choices)
  );
}
