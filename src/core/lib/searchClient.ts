// Search page client: browse-all rendering, Pagefind queries, TomSelect
// filters, and URL param sync. Loaded by pages/search/index.astro.

import { getClientEntryPolicy } from "@/core/contracts/entryPolicy";
import {
  formatCrossWikiSearchFallbackUrl,
  getSearchClientConfig,
  registerSearchClientConfig,
  type SearchClientConfig,
} from "@/core/contracts/searchRegistry";
import { escapeHtml } from "@/core/lib/html";
import {
  loadPagefind,
  type PagefindFilterValue,
  type PagefindResultHandle,
  type SearchResult,
} from "@/core/lib/pagefindClient";
import {
  type CompactSearchManifestEntry,
  decodeCompactSearchManifest,
  isCompactSearchManifest,
} from "@/core/lib/searchManifestDecoder";
import { createTomSelect } from "@/core/lib/tomSelectInit";

const PAGE_SIZE = 40;
let lastSearchQuery: string | null = null;

function requireSearchElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing search element: #${id}`);
  return element as T;
}

interface SystemEntryMeta {
  label: string;
  key: string;
  cssKey: string;
}

let activeConfig: SearchClientConfig = getSearchClientConfig();
let systemMapByLabel: Record<string, SystemEntryMeta> = {};
let manifestOnlyTypes = new Set<string>();

function applySearchClientConfig(config: SearchClientConfig): void {
  activeConfig = config;
  systemMapByLabel = Object.fromEntries(
    Object.values(config.systems).map((sys) => [
      sys.label,
      { label: sys.cardLabel, key: sys.id, cssKey: sys.cssKey },
    ]),
  );
  manifestOnlyTypes = new Set(config.manifestOnlyTypes);
}

function readSearchPageConfig(dataEl: HTMLElement | null): SearchClientConfig {
  const raw = dataEl?.dataset.config;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as SearchClientConfig;
      if (parsed && typeof parsed === "object" && parsed.systems) {
        registerSearchClientConfig(parsed);
        return parsed;
      }
    } catch {
      // Fall back to registered config.
    }
  }
  return getSearchClientConfig();
}

let browseManifest: SearchResult[] = [];
let allData: SearchResult[] = [];
let resultHandles: PagefindResultHandle[] = [];
let resultCursor = 0;
let pagefindFilteredAny = false;
let resultsSerial: number | null = null;
let loadingPageSerial: number | null = null;
let displayCount = PAGE_SIZE;
let activeSystem: string | null = null;
let activeType: string | null = null;
let activeSphere: string | null = null;
let activeTag: string | null = null;
let tsInstances: Record<string, any> = {};
let browseAll = false;
let tagTemplates: Record<string, string> = Object.create(null);
let tagTemplatesLoaded = false;
let scheduleSearch: (query: string | null, debounce?: boolean) => void =
  () => {};

let browseManifestPromise: Promise<void> | null = null;

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function ensureTagTemplates(): void {
  if (tagTemplatesLoaded) return;
  tagTemplatesLoaded = true;
  document.querySelectorAll("[data-tag-template]").forEach((el) => {
    const key = el.getAttribute("data-tag-template");
    if (key) {
      tagTemplates[key] = el.innerHTML;
    }
  });
}

function toManifestSearchResult(e: CompactSearchManifestEntry): SearchResult {
  return {
    url: e.url,
    meta: {
      title: e.title,
      system: e.system,
      type: e.type,
      sphere: e.sphere ?? "",
      tags: e.tags ?? "",
      subtitle: e.subtitle ?? "",
      provenance: e.provenance ?? "",
    },
    excerpt: "",
  };
}

async function normalizeManifestEntries(
  entries: unknown[],
): Promise<SearchResult[]> {
  const out = new Array<SearchResult>(entries.length);
  const CHUNK_SIZE = 4000;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const end = Math.min(i + CHUNK_SIZE, entries.length);
    for (let j = i; j < end; j++) {
      out[j] = toManifestSearchResult(entries[j] as CompactSearchManifestEntry);
    }
    if (end < entries.length) await yieldToMain();
  }
  return out;
}

async function loadBrowseManifest() {
  if (browseManifest.length > 0) return;
  if (!browseManifestPromise) {
    browseManifestPromise = fetch(`${import.meta.env.BASE_URL}search/data.json`)
      .then((r) => {
        if (!r.ok)
          throw new Error(`Search manifest request failed: ${r.status}`);
        return r.json();
      })
      .then(async (payload: unknown) => {
        if (Array.isArray(payload)) {
          if (payload.length > 4000) await yieldToMain();
          browseManifest = await normalizeManifestEntries(payload);
          return;
        }
        if (isCompactSearchManifest(payload)) {
          browseManifest = decodeCompactSearchManifest(payload).map(
            toManifestSearchResult,
          );
          return;
        }
        throw new Error("Invalid search manifest payload");
      })
      .catch((error: unknown) => {
        browseManifestPromise = null;
        throw error;
      });
  }
  await browseManifestPromise;
}

function getParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    q: p.get("q") ?? "",
    system: p.get("system") ?? "",
    type: p.get("type") ?? "",
    sphere: p.get("sphere") ?? "",
    tag: p.get("tag") ?? "",
  };
}

function pushParams(
  q: string,
  system: string,
  type: string,
  sphere: string,
  tag: string,
) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (system) p.set("system", system);
  if (type) p.set("type", type);
  if (sphere) p.set("sphere", sphere);
  if (tag) p.set("tag", tag);
  const qs = p.toString();
  history.replaceState(
    history.state,
    "",
    qs ? `?${qs}` : window.location.pathname,
  );
}

function systemKeyToMeta(key: string): string {
  return (
    Object.entries(systemMapByLabel).find(([, v]) => v.key === key)?.[0] ?? key
  );
}

function parseTags(raw: string): string[] {
  return raw
    ? raw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];
}

function isAllowedByPrefs(r: SearchResult): boolean {
  return getClientEntryPolicy().isEntryVisible(
    r.meta?.system,
    r.meta?.provenance,
  );
}

const parsedTagSetCache = new Map<string, Set<string>>();

function hasManifestTag(rawTags: string, tag: string): boolean {
  if (!rawTags) return false;
  let set = parsedTagSetCache.get(rawTags);
  if (!set) {
    set = new Set(parseTags(rawTags));
    parsedTagSetCache.set(rawTags, set);
  }
  return set.has(tag);
}

function createPrefVisibilityCache(): (sys: string, prov: string) => boolean {
  const policy = getClientEntryPolicy();
  const cache = new Map<string, boolean>();
  return (sys, prov) => {
    const key = `${sys}\0${prov}`;
    let allowed = cache.get(key);
    if (allowed === undefined) {
      allowed = policy.isEntryVisible(sys, prov);
      cache.set(key, allowed);
    }
    return allowed;
  };
}

function matchesActiveFacets(
  meta: SearchResult["meta"],
  targetSystem: string,
): boolean {
  if (targetSystem && targetSystem !== (meta?.system ?? "")) return false;
  if (activeType && (meta?.type ?? "") !== activeType) return false;
  if (activeSphere && (meta?.sphere ?? "") !== activeSphere) return false;
  if (activeTag && !hasManifestTag(meta?.tags ?? "", activeTag)) return false;
  return true;
}

function filterBrowseResults(): {
  results: SearchResult[];
  allowedCount: number;
} {
  const targetSystem = activeSystem ? systemKeyToMeta(activeSystem) : "";
  const isVisible = createPrefVisibilityCache();
  const results: SearchResult[] = [];
  let allowedCount = 0;

  for (const r of allData) {
    const meta = r.meta;
    if (!isVisible(meta?.system ?? "", meta?.provenance ?? "")) continue;
    allowedCount += 1;
    if (matchesActiveFacets(meta, targetSystem)) {
      results.push(r);
    }
  }

  return { results, allowedCount };
}

function formatResultCount(
  filteredTotal: number,
  total: number,
  approximate: boolean,
): string {
  if (filteredTotal === 0) return "No results found.";
  if (approximate) return `${filteredTotal}+ results`;
  if (filteredTotal === total) {
    return `${total} result${total === 1 ? "" : "s"}`;
  }
  return `${filteredTotal} of ${total} result${total === 1 ? "" : "s"}`;
}

function hasActiveSearchFilters(): boolean {
  const input = document.getElementById("sp-input") as HTMLInputElement | null;
  return Boolean(
    input?.value.trim() ||
      activeSystem ||
      activeType ||
      activeSphere ||
      activeTag,
  );
}

function syncActiveFilterBar(): void {
  const activeBar = document.getElementById("sp-active-bar");
  if (activeBar) {
    activeBar.hidden = !hasActiveSearchFilters();
  }
}

function setLoadMoreBusy(busy: boolean): void {
  const loadMoreEl = document.getElementById(
    "sp-load-more",
  ) as HTMLButtonElement | null;
  if (!loadMoreEl) return;
  loadMoreEl.disabled = busy;
  loadMoreEl.textContent = busy ? "Loading…" : "Load more results";
}

function resetAllFilters(): void {
  const input = document.getElementById("sp-input") as HTMLInputElement | null;
  if (input) input.value = "";
  activeSystem = null;
  activeType = null;
  activeSphere = null;
  activeTag = null;
  tsInstances.system?.setValue("", true);
  tsInstances.type?.setValue("", true);
  tsInstances.sphere?.setValue("", true);
  tsInstances.tag?.setValue("", true);
  displayCount = PAGE_SIZE;
  pushParams("", "", "", "", "");
  scheduleSearch(null);
  input?.focus();
}

function formatSearchSourceLabel(
  type: string,
  sphere: string,
  typeLabel: string,
  sysLabel?: string,
): string {
  if (type === "sphere") return sysLabel ?? "";
  if (sphere) return typeLabel;
  return sysLabel ? `${sysLabel} · ${typeLabel}` : typeLabel;
}

function buildSearchResultTagHtml(
  metaTags: string,
  type: string,
  tier: string,
  sphere: string,
): string {
  let tags = parseTags(metaTags);
  if (type && type !== "sphere" && !tags.includes(type)) {
    tags = [type, ...tags];
  }
  if (tier && !tags.includes(tier)) tags = [tier, ...tags];

  const tagHtml = tags
    .map((t) => {
      const templateHtml = Object.hasOwn(tagTemplates, t)
        ? tagTemplates[t]
        : undefined;
      if (templateHtml) return templateHtml;
      return `<span class="tag-wrapper talent-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</span>`;
    })
    .join("");
  const sphereTagHtml =
    sphere && type !== "sphere"
      ? `<span class="tag-wrapper talent-tag" data-tag="sphere-name" style="--tag-clr: var(--clr-ns)">${escapeHtml(sphere)}</span>`
      : "";
  return `${sphereTagHtml}${tagHtml}`;
}

function resolveSearchResultMeta(r: SearchResult) {
  const meta = r.meta ?? {};
  const system = meta.system ?? "";
  const type = meta.type ?? "";
  const sphere = meta.sphere ?? "";
  const sysEntry = Object.hasOwn(systemMapByLabel, system)
    ? systemMapByLabel[system]
    : undefined;
  const typeLabel = Object.hasOwn(activeConfig.kindLabels, type)
    ? activeConfig.kindLabels[type]
    : type;
  return {
    title: meta.title ?? "Untitled",
    sourceLabel: formatSearchSourceLabel(
      type,
      sphere,
      typeLabel,
      sysEntry?.label,
    ),
    headerTagHtml: buildSearchResultTagHtml(
      meta.tags ?? "",
      type,
      meta.tier ?? "",
      sphere,
    ),
    sysClass: sysEntry?.cssKey ? ` ${escapeHtml(sysEntry.cssKey)}` : "",
  };
}

function renderSearchResultCard(r: SearchResult): string {
  const { title, sourceLabel, headerTagHtml, sysClass } =
    resolveSearchResultMeta(r);
  const sourceHtml = sourceLabel
    ? `<span class="talent-source">${escapeHtml(sourceLabel)}</span>`
    : "";
  const tagsHtml = headerTagHtml
    ? `<div class="talent-header-bottom">${headerTagHtml}</div>`
    : "";
  const excerptHtml = r.excerpt
    ? `<div class="sp-result-excerpt">${r.excerpt}</div>`
    : "";

  return `<a href="${escapeHtml(r.url)}" class="sp-result accent-card${sysClass}">
      <div class="talent-header">
        <div class="talent-header-top">
          <span class="talent-name">${escapeHtml(title)}</span>
          ${sourceHtml}
        </div>
        ${tagsHtml}
      </div>
      ${excerptHtml}
    </a>`;
}

function renderResults(appendFrom = 0) {
  const browseFiltered = browseAll ? filterBrowseResults() : null;
  const results = browseFiltered ? browseFiltered.results : allData;
  const resultsEl = requireSearchElement<HTMLElement>("sp-results");
  const statusEl = requireSearchElement<HTMLElement>("sp-status");
  const loadMoreEl = requireSearchElement<HTMLButtonElement>("sp-load-more");

  const hasMore = browseAll
    ? results.length > displayCount
    : resultCursor < resultHandles.length;
  const prefsRestricted = pagefindFilteredAny;
  const total = browseFiltered
    ? browseFiltered.allowedCount
    : prefsRestricted
      ? allData.length
      : resultHandles.length;
  const filteredTotal = browseAll ? results.length : total;
  const showing = browseAll ? results.slice(0, displayCount) : results;

  ensureTagTemplates();

  statusEl.className = "sp-status";
  statusEl.hidden = false;
  statusEl.textContent = formatResultCount(
    filteredTotal,
    total,
    !browseAll && prefsRestricted && hasMore,
  );
  syncActiveFilterBar();
  setLoadMoreBusy(false);

  if (filteredTotal === 0) {
    const resetBtnHtml = hasActiveSearchFilters()
      ? `<button type="button" class="btn sp-empty-reset" data-sp-reset>Reset filters</button>`
      : "";
    const fallbackCfg = activeConfig.crossWikiSearchFallback;
    const trimmedQuery = (lastSearchQuery ?? "").trim();
    const fallbackHtml =
      fallbackCfg && trimmedQuery
        ? `<p class="sp-empty-fallback"><a href="${escapeHtml(formatCrossWikiSearchFallbackUrl(fallbackCfg.urlTemplate, trimmedQuery))}" rel="noopener">${escapeHtml(fallbackCfg.label)}</a></p>`
        : "";
    resultsEl.innerHTML = `<div class="sp-empty"><p>No results for this query.</p>${fallbackHtml}${resetBtnHtml}</div>`;
    loadMoreEl.hidden = true;
    return;
  }

  const html = showing.slice(appendFrom).map(renderSearchResultCard).join("");

  if (appendFrom > 0) resultsEl.insertAdjacentHTML("beforeend", html);
  else resultsEl.innerHTML = html;

  loadMoreEl.hidden = !hasMore;
}

function makeOnChange(key: string) {
  return (val: string) => {
    const input = document.getElementById("sp-input") as HTMLInputElement;
    if (key === "system") activeSystem = val || null;
    if (key === "type") activeType = val || null;
    if (key === "sphere") activeSphere = val || null;
    if (key === "tag") activeTag = val || null;
    displayCount = PAGE_SIZE;
    const query = input.value.trim();
    pushParams(
      query,
      activeSystem ?? "",
      activeType ?? "",
      activeSphere ?? "",
      activeTag ?? "",
    );

    scheduleSearch(query.length >= 2 ? query : null);
  };
}

function initTomSelects(
  staticSpheres: string[],
  staticTags: { value: string; text: string }[],
) {
  Object.values(tsInstances).forEach((ts) => {
    try {
      ts.destroy();
    } catch {}
  });
  tsInstances = {};

  const makeTs = (
    id: string,
    key: string,
    placeholder: string,
    opts: { value: string; text: string }[],
  ) => {
    const ts = createTomSelect(id, {
      maxItems: 1,
      plugins: ["clear_button"],
      placeholder,
      create: false,
      options: opts,
      onChange: makeOnChange(key),
    });
    if (ts) tsInstances[key] = ts;
  };

  const systemOpts = Object.values(systemMapByLabel).map((e) => ({
    value: e.key,
    text: e.label,
  }));
  const typeOpts = activeConfig.kindOrder
    .filter((t) => Object.hasOwn(activeConfig.kindLabels, t))
    .map((t) => ({
      value: t,
      text: activeConfig.kindLabels[t],
    }));
  const sphereOpts = staticSpheres.map((s) => ({ value: s, text: s }));

  const facetPlaceholder = (id: string, fallback: string) =>
    activeConfig.facets.find((f) => f.id === id)?.placeholder ?? fallback;

  makeTs(
    "sp-system-select",
    "system",
    facetPlaceholder("system", "Any system…"),
    systemOpts,
  );
  makeTs(
    "sp-type-select",
    "type",
    facetPlaceholder("type", "Any type…"),
    typeOpts,
  );
  makeTs(
    "sp-sphere-select",
    "sphere",
    facetPlaceholder("sphere", "Any sphere…"),
    sphereOpts,
  );
  makeTs(
    "sp-tag-select",
    "tag",
    facetPlaceholder("tag", "Any tag…"),
    staticTags,
  );

  // Swap the server-rendered stand-in wrappers for the real TomSelect
  // controls in the same tick — same geometry, no layout shift (V-CLS).
  for (const id of [
    "sp-system-select",
    "sp-type-select",
    "sp-sphere-select",
    "sp-tag-select",
  ]) {
    document.getElementById(`${id}-placeholder`)?.remove();
  }
}

let searchSerial = 0;

function isCurrentSearch(serial: number, signal: AbortSignal): boolean {
  return !signal.aborted && serial === searchSerial;
}

function nativeFilters(): Record<string, PagefindFilterValue> {
  const filters: Record<string, PagefindFilterValue> = {
    ...(getClientEntryPolicy().buildSearchFilters() as Record<
      string,
      PagefindFilterValue
    >),
  };
  if (activeSystem) filters.system = systemKeyToMeta(activeSystem);
  if (activeType) filters.type = activeType;
  if (activeSphere) filters.sphere = activeSphere;
  if (activeTag) filters.tags = activeTag;
  return filters;
}

function matchesManifestQuery(r: SearchResult, qLower: string): boolean {
  const fields = [
    r.meta?.title ?? "",
    r.meta?.sphere ?? "",
    r.meta?.tags ?? "",
    r.meta?.subtitle ?? "",
    r.url,
  ];
  return fields.some((field) => field.toLowerCase().includes(qLower));
}

function showSearchError(): void {
  const status = requireSearchElement<HTMLElement>("sp-status");
  const results = requireSearchElement<HTMLElement>("sp-results");
  status.className = "sp-status";
  status.textContent =
    "Search could not be loaded. Change the query or filters to retry.";
  results.innerHTML = `<div class="sp-empty" role="alert"><p>Search could not be loaded.</p><button type="button" class="btn sp-empty-reset" data-sp-retry>Retry</button></div>`;
  setLoadMoreBusy(false);
  requireSearchElement<HTMLElement>("sp-load-more").hidden = true;
}

async function fetchQueryBatch(
  serial: number,
  signal: AbortSignal,
): Promise<boolean> {
  const page = resultHandles.slice(resultCursor, resultCursor + PAGE_SIZE);
  if (page.length === 0) return false;
  const data = await Promise.all(page.map((result) => result.data()));
  if (!isCurrentSearch(serial, signal)) return false;
  resultCursor += page.length;
  const allowed = data.filter(isAllowedByPrefs);
  if (allowed.length < data.length) pagefindFilteredAny = true;
  allData.push(...allowed);
  return true;
}

function isPagefindFilterActive(): boolean {
  return (
    getClientEntryPolicy().hasActiveContentFilters() || pagefindFilteredAny
  );
}

function needsMoreQueryMatches(targetCount: number): boolean {
  return (
    isPagefindFilterActive() &&
    allData.length < targetCount &&
    resultCursor < resultHandles.length
  );
}

async function loadQueryUntilTarget(
  serial: number,
  signal: AbortSignal,
  targetCount: number,
): Promise<void> {
  let loaded = await fetchQueryBatch(serial, signal);
  while (loaded && needsMoreQueryMatches(targetCount)) {
    loaded = await fetchQueryBatch(serial, signal);
  }
}

async function appendQueryPage(
  serial: number,
  signal: AbortSignal,
): Promise<void> {
  if (!isCurrentSearch(serial, signal) || loadingPageSerial === serial) return;
  loadingPageSerial = serial;
  const renderedCount = allData.length;
  try {
    await loadQueryUntilTarget(serial, signal, renderedCount + PAGE_SIZE);
    if (isCurrentSearch(serial, signal)) renderResults(renderedCount);
  } catch {
    if (isCurrentSearch(serial, signal)) showSearchError();
  } finally {
    if (loadingPageSerial === serial) loadingPageSerial = null;
  }
}

async function loadMore(signal: AbortSignal): Promise<void> {
  if (signal.aborted || resultsSerial !== searchSerial) return;
  setLoadMoreBusy(true);
  if (browseAll) {
    const renderedCount = displayCount;
    displayCount += PAGE_SIZE;
    renderResults(renderedCount);
  } else {
    await appendQueryPage(searchSerial, signal);
  }
}

async function runManifestSearch(
  query: string | null,
  requestSerial: number,
  signal: AbortSignal,
): Promise<void> {
  // Keep initial SSR cards visible during query === null so the page does not collapse (measured CLS 0.12).
  try {
    await loadBrowseManifest();
  } catch {
    if (isCurrentSearch(requestSerial, signal)) showSearchError();
    return;
  }
  if (!isCurrentSearch(requestSerial, signal)) return;
  if (query === null) {
    allData = browseManifest;
  } else {
    const qLower = query.trim().toLowerCase();
    allData = browseManifest.filter((r) => matchesManifestQuery(r, qLower));
  }
  displayCount = PAGE_SIZE;
  resultsSerial = requestSerial;
  renderResults();
}

async function search(query: string | null, signal: AbortSignal) {
  const requestSerial = ++searchSerial;
  if (signal.aborted) return;
  lastSearchQuery = query;
  const statusEl = requireSearchElement<HTMLElement>("sp-status");
  const resultsEl = requireSearchElement<HTMLElement>("sp-results");
  const useManifest =
    query === null ||
    (activeType !== null && manifestOnlyTypes.has(activeType));
  browseAll = useManifest;
  resultsSerial = null;
  loadingPageSerial = null;

  statusEl.hidden = false;
  statusEl.className = "sp-status loading";
  statusEl.textContent = query === null ? "Loading" : "Searching";
  syncActiveFilterBar();
  if (query !== null) {
    resultsEl.innerHTML = "";
    requireSearchElement<HTMLElement>("sp-load-more").hidden = true;
  }

  if (useManifest) {
    await runManifestSearch(query, requestSerial, signal);
    return;
  }

  const filters = nativeFilters();
  try {
    const pagefind = await loadPagefind();
    if (!isCurrentSearch(requestSerial, signal)) return;
    const result = await pagefind.search(query, { filters });
    if (!isCurrentSearch(requestSerial, signal)) return;
    resultHandles = result.results;
    resultCursor = 0;
    pagefindFilteredAny = false;
    allData = [];
    resultsSerial = requestSerial;
    await appendQueryPage(requestSerial, signal);
  } catch {
    if (isCurrentSearch(requestSerial, signal)) showSearchError();
  }
}

let cleanupSearchPage = () => {};

document.addEventListener("astro:before-swap", () => {
  cleanupSearchPage();
  cleanupSearchPage = () => {};
});

document.addEventListener("astro:page-load", () => {
  cleanupSearchPage();
  const input = document.getElementById("sp-input") as HTMLInputElement;
  if (!input) {
    scheduleSearch = () => {};
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let fastFollowTimer: ReturnType<typeof setTimeout> | null = null;
  let observer: IntersectionObserver | null = null;
  let cancelInitialBrowse = () => {};

  scheduleSearch = (query, debounce = false) => {
    cancelInitialBrowse();
    if (debounceTimer) clearTimeout(debounceTimer);
    // Invalidate requests at input time, before the next debounce expires.
    searchSerial += 1;
    resultsSerial = null;
    if (debounce) {
      debounceTimer = setTimeout(() => void search(query, signal), 220);
    } else {
      void search(query, signal);
    }
  };

  // Reset state on each navigation
  activeSystem = null;
  activeType = null;
  activeSphere = null;
  activeTag = null;
  allData = [];
  resultHandles = [];
  resultCursor = 0;
  pagefindFilteredAny = false;
  browseAll = false;

  // Read static build-time data
  const dataEl = document.getElementById("sp-data") as HTMLElement | null;
  applySearchClientConfig(readSearchPageConfig(dataEl));
  const staticSpheres: string[] = JSON.parse(dataEl?.dataset.spheres ?? "[]");
  const staticTags: { value: string; text: string }[] = JSON.parse(
    dataEl?.dataset.tags ?? "[]",
  );

  tagTemplates = Object.create(null);
  tagTemplatesLoaded = false;

  initTomSelects(staticSpheres, staticTags);

  // Restore from URL params, rejecting unknown filter keys so TomSelect and
  // query state never diverge.
  const { q, system, type, sphere, tag } = getParams();
  let hadInvalidParam = false;
  const restoreFilter = (
    key: "system" | "type" | "sphere" | "tag",
    val: string,
  ): string | null => {
    if (!val) return null;
    const ts = tsInstances[key];
    if (ts?.options && !Object.hasOwn(ts.options, val)) {
      hadInvalidParam = true;
      return null;
    }
    ts?.setValue(val, true);
    return val;
  };
  activeSystem = restoreFilter("system", system);
  activeType = restoreFilter("type", type);
  activeSphere = restoreFilter("sphere", sphere);
  activeTag = restoreFilter("tag", tag);
  if (hadInvalidParam) {
    pushParams(
      q,
      activeSystem ?? "",
      activeType ?? "",
      activeSphere ?? "",
      activeTag ?? "",
    );
  }

  const unsubscribePrefs = getClientEntryPolicy().onPreferencesApplied(() => {
    if (signal.aborted) return;
    const val = input.value.trim();
    scheduleSearch(val.length >= 2 ? val : null);
  });
  signal.addEventListener("abort", unsubscribePrefs, { once: true });

  if (q) {
    input.value = q;
    syncActiveFilterBar();
    void search(q, signal);
  } else {
    syncActiveFilterBar();
    // Defer the browse-all render past the load window: the six
    // server-rendered cards hold the page stable, and rendering the full
    // list during load dominated TBT (measured 549ms vs 300 budget).
    const initialSerial = searchSerial;
    const initialBrowse = () => {
      if (
        signal.aborted ||
        searchSerial !== initialSerial ||
        input.value.trim()
      )
        return;
      void search(null, signal);
    };
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(initialBrowse, {
        timeout: 2000,
      });
      cancelInitialBrowse = () => window.cancelIdleCallback(handle);
    } else {
      const handle = setTimeout(initialBrowse, 200);
      cancelInitialBrowse = () => clearTimeout(handle);
    }
  }

  input.addEventListener(
    "input",
    () => {
      const val = input.value.trim();
      pushParams(
        val,
        activeSystem ?? "",
        activeType ?? "",
        activeSphere ?? "",
        activeTag ?? "",
      );
      scheduleSearch(val.length >= 2 ? val : null, val.length >= 2);
    },
    { signal },
  );

  input.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        (
          document.querySelector(".sp-result") as HTMLAnchorElement | null
        )?.focus();
      }
    },
    { signal },
  );

  const resultsEl = requireSearchElement<HTMLElement>("sp-results");
  resultsEl.addEventListener(
    "click",
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-sp-reset]")) {
        resetAllFilters();
        return;
      }
      if (target?.closest("[data-sp-retry]")) {
        scheduleSearch(lastSearchQuery);
      }
    },
    { signal },
  );

  document
    .getElementById("sp-active-reset")
    ?.addEventListener("click", () => resetAllFilters(), { signal });

  resultsEl.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [
        ...document.querySelectorAll<HTMLAnchorElement>(".sp-result"),
      ];
      if (!items.length) return;
      const idx = items.indexOf(document.activeElement as HTMLAnchorElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        (items[idx + 1] ?? items[0]).focus();
      } else {
        e.preventDefault();
        if (idx <= 0) input.focus();
        else items[idx - 1].focus();
      }
    },
    { signal },
  );

  const loadMoreEl = document.getElementById(
    "sp-load-more",
  ) as HTMLButtonElement | null;
  if (loadMoreEl) {
    loadMoreEl.addEventListener(
      "click",
      () => {
        if (!loadMoreEl.hidden && !loadMoreEl.disabled) {
          void loadMore(signal);
        }
      },
      { signal },
    );
    observer = new IntersectionObserver(
      (entries) => {
        if (signal.aborted) return;
        if (entries[0].isIntersecting && !loadMoreEl.hidden) {
          const serial = searchSerial;
          void loadMore(signal).then(() => {
            if (!isCurrentSearch(serial, signal)) return;
            // Recheck after layout when a short page still leaves the sentinel visible.
            if (fastFollowTimer) clearTimeout(fastFollowTimer);
            fastFollowTimer = setTimeout(() => {
              if (!isCurrentSearch(serial, signal)) return;
              if (
                !loadMoreEl.hidden &&
                loadMoreEl.getBoundingClientRect().top <
                  window.innerHeight + 800
              ) {
                void loadMore(signal);
              }
            }, 50);
          });
        }
      },
      { rootMargin: "800px" },
    );
    observer.observe(loadMoreEl);
  }

  cleanupSearchPage = () => {
    searchSerial += 1;
    controller.abort();
    cancelInitialBrowse();
    scheduleSearch = () => {};
    if (debounceTimer) clearTimeout(debounceTimer);
    if (fastFollowTimer) clearTimeout(fastFollowTimer);
    observer?.disconnect();
    Object.values(tsInstances).forEach((ts) => {
      try {
        ts.destroy();
      } catch {}
    });
    tsInstances = {};
  };
});
