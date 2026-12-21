/**
 * Async data loaders and bounded LRU cache for `/search/`:
 * - Browse manifest loader (`AsyncState`, chunked v2 decode, retryable)
 * - Summary shard loaders (per-shard `AsyncState`, retryable on failure)
 * - Bounded LRU cache of sanitized expanded EntryCard `DocumentFragment`s
 */

import { createSingleFlightLoader } from "./asyncState";
import { fetchSameOriginText, isSameOriginUrl } from "./safeDom";
import type { CompactSearchManifestEntry } from "./searchManifestDecoder";
import type { IndexedSearchResult } from "./searchQueryState";

const SEARCH_SUMMARY_SHARD_SIZE = 1000;
const MANIFEST_CHUNK_SIZE = 2000;
const MAX_EXPANDED_BODY_CACHE = 40;

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function toManifestSearchResult(
  e: CompactSearchManifestEntry,
  manifestIndex: number,
): IndexedSearchResult {
  return {
    url: e.url,
    manifestIndex,
    meta: {
      title: e.title,
      system: e.system,
      type: e.type,
      sphere: e.sphere ?? "",
      tags: e.tags ?? "",
      subtitle: e.subtitle ?? "",
      book: e.book ?? "",
      provenance: e.provenance ?? "",
    },
    excerpt: "",
  };
}

async function normalizeManifestEntries(
  entries: readonly CompactSearchManifestEntry[],
): Promise<IndexedSearchResult[]> {
  const out = new Array<IndexedSearchResult>(entries.length);
  for (let i = 0; i < entries.length; i += MANIFEST_CHUNK_SIZE) {
    const end = Math.min(i + MANIFEST_CHUNK_SIZE, entries.length);
    for (let j = i; j < end; j++) {
      out[j] = toManifestSearchResult(entries[j], j);
    }
    if (end < entries.length) await yieldToMain();
  }
  return out;
}

let manifestDecoderPromise: Promise<
  typeof import("./searchManifestDecoder")
> | null = null;
let safeHtmlPromise: Promise<typeof import("./safeHtml")> | null = null;

function loadManifestDecoder(): Promise<
  typeof import("./searchManifestDecoder")
> {
  manifestDecoderPromise ??= import("./searchManifestDecoder");
  return manifestDecoderPromise;
}

function loadSafeHtml(): Promise<typeof import("./safeHtml")> {
  safeHtmlPromise ??= import("./safeHtml");
  return safeHtmlPromise;
}

const manifestLoader = createSingleFlightLoader<IndexedSearchResult[]>(
  async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}search/data.json`);
    if (!res.ok) {
      throw new Error(`Search manifest request failed: ${res.status}`);
    }
    const payload: unknown = await res.json();
    if (Array.isArray(payload)) {
      return normalizeManifestEntries(payload as CompactSearchManifestEntry[]);
    }
    if (
      payload &&
      typeof payload === "object" &&
      (payload as { v?: unknown }).v === 2
    ) {
      const decoder = await loadManifestDecoder();
      if (decoder.isCompactSearchManifest(payload)) {
        const decoded = await decoder.decodeCompactSearchManifestChunked(
          payload,
          {
            chunkSize: MANIFEST_CHUNK_SIZE,
            yieldFn: yieldToMain,
          },
        );
        return normalizeManifestEntries(decoded);
      }
    }
    throw new Error("Invalid search manifest payload");
  },
);

export function loadBrowseManifest(): Promise<IndexedSearchResult[]> {
  return manifestLoader.load();
}

interface ShardLoaderEntry {
  loader: ReturnType<typeof createSingleFlightLoader<string[]>>;
  base: string;
}

const summaryShards = new Map<number, ShardLoaderEntry>();

function getOrCreateShardLoader(
  shardIdx: number,
  base: string,
): ShardLoaderEntry {
  const existing = summaryShards.get(shardIdx);
  if (existing && existing.base === base) return existing;
  const loader = createSingleFlightLoader<string[]>(async () => {
    const url = `${base}${shardIdx}.json`;
    if (!isSameOriginUrl(url)) {
      throw new Error(`Blocked cross-origin summary shard URL: ${url}`);
    }
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) {
      throw new Error(`Summary shard ${shardIdx} failed: ${r.status}`);
    }
    const data: unknown = await r.json();
    if (!Array.isArray(data)) {
      throw new Error(`Invalid summary shard payload for shard ${shardIdx}`);
    }
    return data.map((item) => (typeof item === "string" ? item : ""));
  });
  const entry: ShardLoaderEntry = { loader, base };
  summaryShards.set(shardIdx, entry);
  return entry;
}

/**
 * Fetch summaries for entries missing excerpts. Failed shards remain in
 * `failed` state (never cached as empty arrays) so subsequent calls retry.
 */
export async function ensureSummariesForBatch(
  entries: readonly IndexedSearchResult[],
  summaryShardCount: number,
  summaryShardBase: string,
): Promise<void> {
  if (summaryShardCount <= 0) return;
  const base =
    summaryShardBase || `${import.meta.env.BASE_URL}search/summaries/`;
  const needed = new Set<number>();

  for (const entry of entries) {
    if (entry.manifestIndex === undefined || entry.excerpt) continue;
    const shard = Math.floor(entry.manifestIndex / SEARCH_SUMMARY_SHARD_SIZE);
    if (shard < 0 || shard >= summaryShardCount) continue;
    const existing = summaryShards.get(shard);
    if (
      existing &&
      existing.base === base &&
      existing.loader.getState().status === "loaded"
    ) {
      continue;
    }
    needed.add(shard);
  }
  if (needed.size === 0) return;

  await Promise.allSettled(
    [...needed].map((shard) =>
      getOrCreateShardLoader(shard, base).loader.load(),
    ),
  );
}

export function summaryForResult(r: IndexedSearchResult): string {
  if (r.meta?.summary) return r.meta.summary;
  if (r.manifestIndex === undefined) return "";
  const shard = Math.floor(r.manifestIndex / SEARCH_SUMMARY_SHARD_SIZE);
  const offset = r.manifestIndex % SEARCH_SUMMARY_SHARD_SIZE;
  const state = summaryShards.get(shard)?.loader.getState();
  if (state?.status !== "loaded") return "";
  return state.data[offset] ?? "";
}

/** Bounded LRU cache storing detached sanitized `DocumentFragment` templates. */
export class LruAsyncCache<T> {
  private readonly maxEntries: number;
  private readonly map = new Map<string, Promise<T>>();

  constructor(maxEntries: number) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get(key: string): Promise<T> | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    // Refresh recency order.
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: string, value: Promise<T>): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    }
    this.map.set(key, value);
    while (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      this.map.delete(oldestKey);
    }
  }

  deleteIfSame(key: string, value: Promise<T>): void {
    if (this.map.get(key) === value) {
      this.map.delete(key);
    }
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }
}

const expandedBodyCache = new LruAsyncCache<DocumentFragment>(
  MAX_EXPANDED_BODY_CACHE,
);

function extractSanitizedEntryBody(
  doc: Document,
  sanitizeHtmlFragment: (
    input: Element | DocumentFragment | string,
  ) => DocumentFragment,
): DocumentFragment {
  const output = document.createDocumentFragment();
  const main = doc.querySelector(".content-main");
  if (main) {
    const prereq = main.querySelector(":scope > .entry-prerequisites-note");
    if (prereq) output.appendChild(sanitizeHtmlFragment(prereq));

    const summaryCard = main.querySelector(":scope > .detail-summary-card");
    if (summaryCard) output.appendChild(sanitizeHtmlFragment(summaryCard));

    const sphereDesc = main.querySelector(".sphere-description");
    if (sphereDesc) output.appendChild(sanitizeHtmlFragment(sphereDesc));

    const directDesc = main.querySelector(":scope > .entry-description");
    const overviewDesc = main.querySelector(
      ".sphere-overview > .entry-description",
    );
    const desc = directDesc ?? overviewDesc;
    if (desc) output.appendChild(sanitizeHtmlFragment(desc));

    if (output.childNodes.length > 0) return output;
  }

  const articleBody = doc.querySelector(".article-content .content-body");
  if (articleBody) {
    const wrapper = document.createElement("div");
    wrapper.className = "entry-description";
    const previewBlocks = Array.from(articleBody.children)
      .filter((el) => el.tagName !== "SCRIPT" && el.tagName !== "STYLE")
      .slice(0, 4);
    for (const block of previewBlocks) {
      wrapper.appendChild(sanitizeHtmlFragment(block));
    }
    if (wrapper.childNodes.length > 0) {
      output.appendChild(wrapper);
      return output;
    }
  }

  return output;
}

/**
 * Fetch a same-origin entry page, sanitize its preview sections into a
 * `DocumentFragment`, cache it in a bounded LRU cache, and return a clone.
 */
export async function loadExpandedCardBody(
  href: string,
): Promise<DocumentFragment> {
  let promise = expandedBodyCache.get(href);
  if (!promise) {
    const created = (async () => {
      const html = await fetchSameOriginText(href);
      const { sanitizeHtmlFragment } = await loadSafeHtml();
      const doc = new DOMParser().parseFromString(html, "text/html");
      return extractSanitizedEntryBody(doc, sanitizeHtmlFragment);
    })();
    promise = created;
    expandedBodyCache.set(href, created);
    created.catch(() => {
      expandedBodyCache.deleteIfSame(href, created);
    });
  }
  const template = await promise;
  return template.cloneNode(true) as DocumentFragment;
}
