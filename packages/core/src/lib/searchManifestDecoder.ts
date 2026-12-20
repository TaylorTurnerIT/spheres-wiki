// Client-safe decoder for the compact /search/data.json payload.
// Kept separate from `searchManifest.ts` so client scripts never pull build-time code.

export const SEARCH_SUMMARY_SHARD_SIZE = 1000;

export interface CompactSearchManifestEntry {
  url: string;
  title: string;
  system: string;
  type: string;
  sphere?: string;
  tags?: string;
  provenance?: string;
  subtitle?: string;
  book?: string;
}

type CompactContextTuple =
  | readonly [number, number, number, number, number]
  | readonly [number, number, number, number, number, number];

export interface CompactSearchManifest {
  readonly v: 2;
  readonly sys: readonly string[];
  readonly tp: readonly string[];
  readonly sph: readonly string[];
  readonly prov: readonly string[];
  readonly sub: readonly string[];
  readonly bk?: readonly string[];
  readonly pfx: readonly string[];
  readonly sfx?: readonly string[];
  readonly tagIds: readonly string[];
  readonly tagCombos: readonly (readonly number[])[];
  readonly ctx: readonly CompactContextTuple[];
  readonly c: {
    readonly ctx: readonly number[];
    readonly tag: readonly number[];
    readonly sub: readonly number[];
    readonly title: readonly string[];
    readonly slug: readonly (string | number)[];
  };
}

/** Canonical slug derived from an entry title for URL elision. */
export function slugifyManifestTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function hasCompactDicts(p: Record<string, unknown>): boolean {
  return (
    Array.isArray(p.sys) &&
    Array.isArray(p.tp) &&
    Array.isArray(p.sph) &&
    Array.isArray(p.prov) &&
    Array.isArray(p.sub) &&
    (p.bk === undefined || Array.isArray(p.bk)) &&
    Array.isArray(p.pfx) &&
    (p.sfx === undefined || Array.isArray(p.sfx)) &&
    Array.isArray(p.tagIds) &&
    Array.isArray(p.tagCombos) &&
    Array.isArray(p.ctx)
  );
}

/** Type guard verifying the structural integrity of a v2 compact manifest payload. */
export function isCompactSearchManifest(
  payload: unknown,
): payload is CompactSearchManifest {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return false;
  }
  const p = payload as Record<string, unknown>;
  if (p.v !== 2 || !hasCompactDicts(p)) return false;
  if (!p.c || typeof p.c !== "object" || Array.isArray(p.c)) return false;
  const c = p.c as Record<string, unknown>;
  if (
    !Array.isArray(c.ctx) ||
    !Array.isArray(c.tag) ||
    !Array.isArray(c.sub) ||
    !Array.isArray(c.title) ||
    !Array.isArray(c.slug)
  ) {
    return false;
  }
  const len = c.title.length;
  return (
    c.ctx.length === len &&
    c.tag.length === len &&
    c.slug.length === len &&
    c.sub.length % 2 === 0
  );
}

function resolveTagCombos(
  tagIds: readonly string[],
  tagCombos: readonly (readonly number[])[],
): string[] {
  return tagCombos.map((combo) =>
    combo
      .map((idx) => tagIds[idx] ?? "")
      .filter(Boolean)
      .join(", "),
  );
}

function resolveSparseSubtitles(
  subDict: readonly string[],
  sparsePairs: readonly number[],
): Map<number, string> {
  const out = new Map<number, string>();
  for (let i = 0; i < sparsePairs.length; i += 2) {
    const rowIdx = sparsePairs[i];
    const subIdx = sparsePairs[i + 1];
    const value = subDict[subIdx];
    if (value !== undefined) out.set(rowIdx, value);
  }
  return out;
}

function attachOptionalFields(
  entry: CompactSearchManifestEntry,
  index: number,
  manifest: CompactSearchManifest,
  tagComboStrings: readonly string[],
  subtitles: ReadonlyMap<number, string>,
  sphIdx: number,
  provIdx: number,
  bkIdx: number,
): void {
  const sphere = sphIdx >= 0 ? manifest.sph[sphIdx] : undefined;
  if (sphere) entry.sphere = sphere;

  const tagIdx = manifest.c.tag[index];
  const tags = tagIdx >= 0 ? tagComboStrings[tagIdx] : "";
  if (tags) entry.tags = tags;

  const provenance = provIdx >= 0 ? manifest.prov[provIdx] : undefined;
  if (provenance) entry.provenance = provenance;

  const subtitle = subtitles.get(index);
  if (subtitle) entry.subtitle = subtitle;

  const book = bkIdx >= 0 ? manifest.bk?.[bkIdx] : undefined;
  if (book) entry.book = book;
}

function decodeSlugValue(
  rawSlug: unknown,
  title: string,
  sfx: readonly string[] | undefined,
): string {
  if (rawSlug === 0) return slugifyManifestTitle(title);
  if (typeof rawSlug === "number") {
    const suffix = sfx?.[rawSlug - 1];
    if (typeof suffix !== "string") {
      throw new Error("Invalid search manifest payload");
    }
    return `${slugifyManifestTitle(title)}${suffix}`;
  }
  if (typeof rawSlug === "string") return rawSlug;
  throw new Error("Invalid search manifest payload");
}

function decodeRow(
  index: number,
  manifest: CompactSearchManifest,
  tagComboStrings: readonly string[],
  subtitles: ReadonlyMap<number, string>,
): CompactSearchManifestEntry {
  const tuple = manifest.ctx[manifest.c.ctx[index]];
  if (!tuple) throw new Error("Invalid search manifest payload");
  const [pfxIdx, sysIdx, tpIdx, sphIdx, provIdx, bkIdx = -1] = tuple;
  const title = manifest.c.title[index];
  const system = manifest.sys[sysIdx];
  const type = manifest.tp[tpIdx];
  const rawSlug = manifest.c.slug[index];
  if (
    typeof title !== "string" ||
    typeof system !== "string" ||
    typeof type !== "string"
  ) {
    throw new Error("Invalid search manifest payload");
  }
  const pfx = pfxIdx >= 0 ? (manifest.pfx[pfxIdx] ?? "") : "";
  const slug = decodeSlugValue(rawSlug, title, manifest.sfx);
  const url = pfx ? `${pfx}${slug}/` : slug;
  const entry: CompactSearchManifestEntry = { url, title, system, type };
  attachOptionalFields(
    entry,
    index,
    manifest,
    tagComboStrings,
    subtitles,
    sphIdx,
    provIdx,
    bkIdx,
  );
  return entry;
}

/** Decode a v2 compact manifest payload back into standard manifest entries. */
export function decodeCompactSearchManifest(
  payload: unknown,
): CompactSearchManifestEntry[] {
  if (!isCompactSearchManifest(payload)) {
    throw new Error("Invalid search manifest payload");
  }
  const tagComboStrings = resolveTagCombos(payload.tagIds, payload.tagCombos);
  const subtitles = resolveSparseSubtitles(payload.sub, payload.c.sub);
  const len = payload.c.title.length;
  const entries = new Array<CompactSearchManifestEntry>(len);
  for (let i = 0; i < len; i++) {
    entries[i] = decodeRow(i, payload, tagComboStrings, subtitles);
  }
  return entries;
}

interface ChunkedDecodeOptions {
  chunkSize?: number;
  yieldFn?: () => Promise<void>;
  signal?: AbortSignal;
}

const DEFAULT_DECODE_CHUNK_SIZE = 2000;

function defaultYieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Decode a v2 compact manifest payload in chunks, yielding between chunks so
 * large manifests do not block the browser main thread.
 */
export async function decodeCompactSearchManifestChunked(
  payload: unknown,
  options: ChunkedDecodeOptions = {},
): Promise<CompactSearchManifestEntry[]> {
  if (!isCompactSearchManifest(payload)) {
    throw new Error("Invalid search manifest payload");
  }
  const chunkSize = Math.max(
    1,
    Math.floor(options.chunkSize ?? DEFAULT_DECODE_CHUNK_SIZE),
  );
  const yieldFn = options.yieldFn ?? defaultYieldToMain;
  const { signal } = options;

  const tagComboStrings = resolveTagCombos(payload.tagIds, payload.tagCombos);
  const subtitles = resolveSparseSubtitles(payload.sub, payload.c.sub);
  const len = payload.c.title.length;
  const entries = new Array<CompactSearchManifestEntry>(len);

  for (let start = 0; start < len; start += chunkSize) {
    if (signal?.aborted) {
      throw new DOMException("Manifest decode aborted", "AbortError");
    }
    const end = Math.min(start + chunkSize, len);
    for (let i = start; i < end; i++) {
      entries[i] = decodeRow(i, payload, tagComboStrings, subtitles);
    }
    if (end < len) {
      await yieldFn();
    }
  }
  return entries;
}
