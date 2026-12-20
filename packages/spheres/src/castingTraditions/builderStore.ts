// Ruleset-agnostic single-flight fetchers for `builder-data.json` and
// `builder-bodies.json`. Not named `*Client.ts` so bundlers treat it as
// side-effect-free except for its in-memory URL request caches.

import type { BuilderBodiesPayload, BuilderStore } from "./builderCoreHelpers";

const EMPTY_STORE: BuilderStore = {
  drawbacks: [],
  boons: [],
  traditions: [],
};

const EMPTY_BODIES: BuilderBodiesPayload = {
  drawbacks: {},
  boons: {},
};

const storeCache = new Map<string, Promise<BuilderStore>>();
const bodiesCache = new Map<string, Promise<BuilderBodiesPayload>>();

export type FetchBuilderStoreOptions = {
  bypassCache?: boolean;
};

/**
 * Fetch and cache a Casting Tradition builder store by URL.
 * Concurrent callers share one in-flight request; failed requests evict their
 * cache slot so Retry recovers cleanly.
 */
export function fetchBuilderStore(
  dataUrl: string | undefined,
  options: FetchBuilderStoreOptions = {},
): Promise<BuilderStore> {
  if (!dataUrl) return Promise.resolve(EMPTY_STORE);
  if (!options.bypassCache) {
    const cached = storeCache.get(dataUrl);
    if (cached) return cached;
  }
  const request = fetch(dataUrl)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Builder data request failed: ${response.status}`);
      }
      return (await response.json()) as BuilderStore;
    })
    .catch((error) => {
      if (storeCache.get(dataUrl) === request) {
        storeCache.delete(dataUrl);
      }
      throw error;
    });
  storeCache.set(dataUrl, request);
  return request;
}

/**
 * Fetch and cache full sanitized entry HTML bodies (`builder-bodies.json`) on demand.
 * Never invoked during cold page load of `/power/casting-traditions/`.
 */
export function fetchBuilderBodies(
  bodiesUrl: string | undefined,
  options: FetchBuilderStoreOptions = {},
): Promise<BuilderBodiesPayload> {
  if (!bodiesUrl) return Promise.resolve(EMPTY_BODIES);
  if (!options.bypassCache) {
    const cached = bodiesCache.get(bodiesUrl);
    if (cached) return cached;
  }
  const request = fetch(bodiesUrl)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Builder bodies request failed: ${response.status}`);
      }
      return (await response.json()) as BuilderBodiesPayload;
    })
    .catch((error) => {
      if (bodiesCache.get(bodiesUrl) === request) {
        bodiesCache.delete(bodiesUrl);
      }
      throw error;
    });
  bodiesCache.set(bodiesUrl, request);
  return request;
}
