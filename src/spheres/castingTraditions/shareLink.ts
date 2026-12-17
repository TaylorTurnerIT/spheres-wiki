import {
  MAX_TRADITION_NAME_LENGTH,
  parseValidCam,
  SAVED_TRADITIONS_SCHEMA_VERSION,
  type SavedTraditionRecord,
  sanitizeTraditionNotes,
} from "@/spheres/castingTraditions/builderHelpers";
import type { TraditionSelection } from "@/spheres/castingTraditions/types";
import type { AbilityScore } from "@/spheres/types";

const TOKEN_PREFIX_DEFLATE = "v1.";
const TOKEN_PREFIX_RAW = "v1u.";
const MAX_TOKEN_LENGTH = 8192;
const MAX_DECOMPRESSED_BYTES = 32768;
const MAX_ID_LENGTH = 128;
const MAX_ARRAY_ITEMS = 64;
const MAX_CHOICE_KEYS = 32;
const MAX_CHOICE_OPTIONS = 32;
const MAX_MANUAL_ADJUSTMENT = 99;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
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

function sanitizeOptionalId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, MAX_ID_LENGTH);
  return trimmed || undefined;
}

function sanitizeIdList(raw: unknown, maxItems = MAX_ARRAY_ITEMS): string[] {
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

function sanitizeChoiceMap(raw: unknown): Record<string, string[]> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const result: Record<string, string[]> = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_CHOICE_KEYS) break;
    const cleanKey = sanitizeOptionalId(key);
    if (!cleanKey || FORBIDDEN_KEYS.has(cleanKey)) continue;
    const options = sanitizeIdList(value, MAX_CHOICE_OPTIONS);
    if (options.length === 0) continue;
    result[cleanKey] = options;
    count += 1;
  }
  return count > 0 ? result : undefined;
}

function clampAdjustment(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  return Math.min(MAX_MANUAL_ADJUSTMENT, Math.max(0, Math.trunc(raw)));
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
  const choices = sanitizeChoiceMap(payload.choices);
  const manualGDV = clampAdjustment(payload.manualGDV);
  const manualBoonSlots = clampAdjustment(payload.manualBoonSlots);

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
  const choices = sanitizeChoiceMap(rec.ch);

  return {
    ...(name ? { name } : {}),
    ...(notes ? { notes } : {}),
    ...(cam ? { cam } : {}),
    camOverride: rec.o === 1 || rec.o === true,
    manualGDV: clampAdjustment(rec.g),
    manualBoonSlots: clampAdjustment(rec.s),
    ...(traditionId ? { traditionId } : {}),
    ...(choices ? { choices } : {}),
    drawbacks: sanitizeIdList(rec.d),
    sphereDrawbacks: sanitizeIdList(rec.sd),
    boons: sanitizeIdList(rec.b),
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

/** Build the Builder hydration URL so a shared tradition can be edited in place. */
export function buildBuilderShareUrl(token: string, basePath = "/"): string {
  const base = normalizeBasePath(basePath);
  return `${base}power/casting-traditions/?share=${encodeURIComponent(token)}#builder`;
}

function tryDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Extract a share token from either `#v1...` / `#share=...` or `?share=...` / `?t=...`. */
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
    drawbacks: shared.drawbacks.map((id) => ({ id })),
    sphereDrawbacks: shared.sphereDrawbacks.map((id) => ({ id })),
    boons: shared.boons.map((id) => ({ id })),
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
    JSON.stringify(a.drawbacks) === JSON.stringify(b.drawbacks) &&
    JSON.stringify(a.sphereDrawbacks) === JSON.stringify(b.sphereDrawbacks) &&
    JSON.stringify(a.boons) === JSON.stringify(b.boons) &&
    stableChoiceSignature(a.choices) === stableChoiceSignature(b.choices)
  );
}
