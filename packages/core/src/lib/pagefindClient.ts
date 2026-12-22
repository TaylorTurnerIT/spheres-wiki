import { type AsyncState, createSingleFlightLoader } from "./asyncState";

export interface SearchResult {
  url: string;
  meta: Record<string, string>;
  excerpt: string;
}

export interface PagefindResultHandle {
  data(): Promise<SearchResult>;
}

interface PagefindCompoundFilter {
  none?: string[];
  any?: string[];
  all?: string[];
  not?: string[];
}

export type PagefindFilterValue = string | string[] | PagefindCompoundFilter;

export interface PagefindClient {
  options(options: { excerptLength: number }): Promise<void>;
  init(): Promise<void>;
  search(
    query: string,
    options?: { filters?: Record<string, PagefindFilterValue> },
  ): Promise<{ results: PagefindResultHandle[] }>;
}

const pagefindLoader = createSingleFlightLoader<PagefindClient>(async () => {
  const client = (await import(
    /* @vite-ignore */ `${import.meta.env.BASE_URL}pagefind/pagefind.js`
  )) as PagefindClient;
  await client.options({ excerptLength: 30 });
  await client.init();
  return client;
});

/** Share initialization across concurrent callers and retry after transient failures. */
export function loadPagefind(): Promise<PagefindClient> {
  return pagefindLoader.load();
}

/** Expose current Pagefind loader typestate (`idle | loading | loaded | failed`). */
export function getPagefindState(): AsyncState<PagefindClient> {
  return pagefindLoader.getState();
}
