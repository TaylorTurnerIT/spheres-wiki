// Search page client: browse-all rendering, sharded summaries, Pagefind
// queries, canonical collapsible EntryCard expansion, TomSelect filters,
// sorting, and URL param sync. Loaded by pages/search/index.astro.

import { getClientEntryPolicy } from "../contracts/entryPolicy";
import {
  formatCrossWikiSearchFallbackUrl,
  getSearchClientConfig,
  registerSearchClientConfig,
  type SearchClientConfig,
} from "../contracts/searchRegistry";
import { escapeHtml } from "./html";
import {
  loadPagefind,
  type PagefindFilterValue,
  type PagefindResultHandle,
  type SearchResult,
} from "./pagefindClient";
import {
  parseSearchTags,
  renderExpandedCardFooter,
  renderSearchCard,
} from "./searchCardRenderer";
import {
  type CompactSearchManifestEntry,
  decodeCompactSearchManifest,
  isCompactSearchManifest,
  SEARCH_SUMMARY_SHARD_SIZE,
} from "./searchManifestDecoder";

type TomSelectModule = typeof import("./tomSelectInit");
let tomSelectModulePromise: Promise<TomSelectModule> | null = null;

function loadTomSelectModule(): Promise<TomSelectModule> {
  tomSelectModulePromise ??= import("./tomSelectInit");
  return tomSelectModulePromise;
}

const PAGE_SIZE = 40;
let lastSearchQuery: string | null = null;

type BrowseSortOrder = "default" | "asc" | "desc";

interface IndexedSearchResult extends SearchResult {
  manifestIndex?: number;
}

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

let browseManifest: IndexedSearchResult[] = [];
let allData: IndexedSearchResult[] = [];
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
let activeSort: BrowseSortOrder = "default";
let tsInstances: Record<string, any> = {};
let browseAll = false;
let tagTemplates: Record<string, string> = Object.create(null);
let tagTemplatesLoaded = false;
let tagLabelById: Record<string, string> = Object.create(null);
let summaryShardCount = 0;
let summaryShardBase = "";
let preferencesHref = "";
let scheduleSearch: (query: string | null, debounce?: boolean) => void =
  () => {};

let browseManifestPromise: Promise<void> | null = null;
const summaryShardPromises = new Map<number, Promise<string[]>>();
const summaryShardValues = new Map<number, string[]>();
const expandedBodyCache = new Map<string, Promise<string>>();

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
  entries: unknown[],
): Promise<IndexedSearchResult[]> {
  const out = new Array<IndexedSearchResult>(entries.length);
  const CHUNK_SIZE = 4000;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const end = Math.min(i + CHUNK_SIZE, entries.length);
    for (let j = i; j < end; j++) {
      out[j] = toManifestSearchResult(
        entries[j] as CompactSearchManifestEntry,
        j,
      );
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

function fetchSummaryShard(shardIdx: number): Promise<string[]> {
  const existing = summaryShardPromises.get(shardIdx);
  if (existing) return existing;
  const base =
    summaryShardBase || `${import.meta.env.BASE_URL}search/summaries/`;
  const promise = (async () => {
    try {
      const r = await fetch(`${base}${shardIdx}.json`);
      if (!r.ok) return [] as string[];
      const data: unknown = await r.json();
      return Array.isArray(data) ? (data as string[]) : [];
    } catch {
      return [] as string[];
    }
  })().then((summaries) => {
    summaryShardValues.set(shardIdx, summaries);
    return summaries;
  });
  summaryShardPromises.set(shardIdx, promise);
  return promise;
}

async function ensureSummariesForBatch(
  entries: readonly IndexedSearchResult[],
): Promise<void> {
  if (summaryShardCount <= 0) return;
  const needed = new Set<number>();
  for (const entry of entries) {
    if (entry.manifestIndex === undefined || entry.excerpt) continue;
    const shard = Math.floor(entry.manifestIndex / SEARCH_SUMMARY_SHARD_SIZE);
    if (
      shard >= 0 &&
      shard < summaryShardCount &&
      !summaryShardValues.has(shard)
    ) {
      needed.add(shard);
    }
  }
  if (needed.size === 0) return;
  await Promise.all([...needed].map(fetchSummaryShard));
}

function summaryForResult(r: IndexedSearchResult): string {
  if (r.meta?.summary) return r.meta.summary;
  if (r.manifestIndex === undefined) return "";
  const shard = Math.floor(r.manifestIndex / SEARCH_SUMMARY_SHARD_SIZE);
  const offset = r.manifestIndex % SEARCH_SUMMARY_SHARD_SIZE;
  return summaryShardValues.get(shard)?.[offset] ?? "";
}

function sanitizeExtractedFragment(root: Element): string {
  const clone = root.cloneNode(true) as Element;
  for (const el of clone.querySelectorAll("script, style")) {
    el.remove();
  }
  return clone.outerHTML;
}

function extractEntryBodyHtml(doc: Document): string {
  const main = doc.querySelector(".content-main");
  if (main) {
    const chunks: string[] = [];
    const prereq = main.querySelector(":scope > .entry-prerequisites-note");
    if (prereq) chunks.push(sanitizeExtractedFragment(prereq));

    const summaryCard = main.querySelector(":scope > .detail-summary-card");
    if (summaryCard) chunks.push(sanitizeExtractedFragment(summaryCard));

    const sphereDesc = main.querySelector(".sphere-description");
    if (sphereDesc) chunks.push(sanitizeExtractedFragment(sphereDesc));

    const directDesc = main.querySelector(":scope > .entry-description");
    const overviewDesc = main.querySelector(
      ".sphere-overview > .entry-description",
    );
    const desc = directDesc ?? overviewDesc;
    if (desc) chunks.push(sanitizeExtractedFragment(desc));

    if (chunks.length > 0) return chunks.join("");
  }

  const articleBody = doc.querySelector(".article-content .content-body");
  if (articleBody) {
    const previewBlocks = Array.from(articleBody.children)
      .filter((el) => el.tagName !== "SCRIPT" && el.tagName !== "STYLE")
      .slice(0, 4)
      .map(sanitizeExtractedFragment)
      .join("");
    if (previewBlocks) {
      return `<div class="entry-description">${previewBlocks}</div>`;
    }
  }

  return "";
}

function loadExpandedCardBody(href: string): Promise<string> {
  const cached = expandedBodyCache.get(href);
  if (cached) return cached;
  const promise = (async () => {
    const res = await fetch(href);
    if (!res.ok) throw new Error(`Entry request failed: ${res.status}`);
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    return extractEntryBodyHtml(doc);
  })().catch((err) => {
    expandedBodyCache.delete(href);
    throw err;
  });
  expandedBodyCache.set(href, promise);
  return promise;
}

function setCardOpenState(card: HTMLElement, open: boolean): void {
  card.dataset.open = String(open);
  const toggle = card.querySelector<HTMLButtonElement>(".entry-card-toggle");
  toggle?.setAttribute("aria-expanded", String(open));
  const body = card.querySelector<HTMLElement>(":scope > .entry-card-body");
  if (!body) return;
  if (open) body.removeAttribute("hidden");
  else body.setAttribute("hidden", "until-found");
}

function getCardHrefAndName(card: HTMLElement): { href: string; name: string } {
  const href =
    card.dataset.entryHref ||
    card
      .querySelector<HTMLAnchorElement>("a.talent-name")
      ?.getAttribute("href") ||
    "";
  const name =
    card.dataset.entryName ||
    card.querySelector(".talent-name")?.textContent?.trim() ||
    "Entry";
  return { href, name };
}

async function toggleSearchCard(card: HTMLElement): Promise<void> {
  const isOpen = card.dataset.open === "true";
  if (isOpen) {
    setCardOpenState(card, false);
    return;
  }

  setCardOpenState(card, true);
  const body = card.querySelector<HTMLElement>(":scope > .entry-card-body");
  if (!body || body.dataset.loaded === "true") return;

  const { href, name } = getCardHrefAndName(card);
  if (!href) return;

  body.innerHTML = `<p class="sp-card-loading">Loading entry…</p>${renderExpandedCardFooter(href, name)}`;
  try {
    const contentHtml = await loadExpandedCardBody(href);
    if (!card.isConnected) return;
    const fallbackNote =
      '<p class="sp-card-error">Open the full page to view this entry.</p>';
    body.innerHTML = `${contentHtml || fallbackNote}${renderExpandedCardFooter(href, name)}`;
    body.dataset.loaded = "true";
  } catch {
    if (!card.isConnected) return;
    body.innerHTML = `<p class="sp-card-error">Could not load entry preview.</p>${renderExpandedCardFooter(href, name)}`;
  }
}

function flashCopyButton(btn: HTMLButtonElement): void {
  const label = btn.querySelector<HTMLElement>(".entry-copy-label");
  const use = btn.querySelector<SVGUseElement>("use");
  const origLabel = label?.textContent ?? "";
  const origHref = use?.getAttribute("href") ?? "";
  btn.dataset.copied = "true";
  if (label) label.textContent = "Copied";
  if (use) use.setAttribute("href", "#ui-check");
  setTimeout(() => {
    delete btn.dataset.copied;
    if (label && origLabel) label.textContent = origLabel;
    if (use && origHref) use.setAttribute("href", origHref);
  }, 1600);
}

function handleCardCopyClick(btn: HTMLButtonElement): void {
  const card = btn.closest<HTMLElement>(".sp-result");
  const linkHref = btn.dataset.spCopyLink;
  let text = "";
  if (linkHref) {
    text = new URL(linkHref, window.location.origin).href;
  } else if (card) {
    const name = btn.dataset.spCopyName ?? "";
    const bodyText =
      card
        .querySelector<HTMLElement>(
          ":scope > .entry-card-body .entry-description",
        )
        ?.textContent?.trim() ??
      card
        .querySelector<HTMLElement>(":scope > .entry-card-preview")
        ?.textContent?.trim() ??
      "";
    text = name && bodyText ? `${name}\n\n${bodyText}` : name || bodyText;
  }
  if (!text || !navigator.clipboard?.writeText) return;
  void navigator.clipboard.writeText(text).then(() => flashCopyButton(btn));
}

function parseSortParam(raw: string | null): BrowseSortOrder {
  return raw === "asc" || raw === "desc" ? raw : "default";
}

function getParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    q: p.get("q") ?? "",
    system: p.get("system") ?? "",
    type: p.get("type") ?? "",
    sphere: p.get("sphere") ?? "",
    tag: p.get("tag") ?? "",
    sort: parseSortParam(p.get("sort")),
  };
}

function pushParams(
  q: string,
  system: string,
  type: string,
  sphere: string,
  tag: string,
  sort: BrowseSortOrder = activeSort,
) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (system) p.set("system", system);
  if (type) p.set("type", type);
  if (sphere) p.set("sphere", sphere);
  if (tag) p.set("tag", tag);
  if (sort !== "default") p.set("sort", sort);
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
    set = new Set(parseSearchTags(rawTags));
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

function sortBrowseResults(
  results: IndexedSearchResult[],
): IndexedSearchResult[] {
  if (activeSort === "default") return results;
  const dir = activeSort === "desc" ? -1 : 1;
  return [...results].sort(
    (a, b) => dir * (a.meta?.title ?? "").localeCompare(b.meta?.title ?? ""),
  );
}

function filterBrowseResults(): {
  results: IndexedSearchResult[];
  allowedCount: number;
} {
  const targetSystem = activeSystem ? systemKeyToMeta(activeSystem) : "";
  const isVisible = createPrefVisibilityCache();
  const results: IndexedSearchResult[] = [];
  let allowedCount = 0;

  for (const r of allData) {
    const meta = r.meta;
    if (!isVisible(meta?.system ?? "", meta?.provenance ?? "")) continue;
    allowedCount += 1;
    if (matchesActiveFacets(meta, targetSystem)) {
      results.push(r);
    }
  }

  return { results: sortBrowseResults(results), allowedCount };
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

function buildActiveFilterSummary(query: string): string {
  const parts: string[] = [];
  if (activeSystem) {
    const label = systemMapByLabel[systemKeyToMeta(activeSystem)]?.label;
    parts.push(label || activeSystem);
  }
  if (activeType) {
    parts.push(
      Object.hasOwn(activeConfig.kindLabels, activeType)
        ? activeConfig.kindLabels[activeType]
        : activeType,
    );
  }
  if (activeSphere) parts.push(`${activeSphere} Sphere`);
  if (activeTag) {
    const label = Object.hasOwn(tagLabelById, activeTag)
      ? tagLabelById[activeTag]
      : activeTag;
    parts.push(`Tag: ${label}`);
  }
  if (query && parts.length > 0) {
    return `Matching “${query}” in ${parts.join(" · ")}.`;
  }
  if (query) return `Matching “${query}”.`;
  if (parts.length > 0) return `Filtered by ${parts.join(" · ")}.`;
  return "Filters are narrowing these results.";
}

function syncClearButton(): void {
  const input = document.getElementById("sp-input") as HTMLInputElement | null;
  const clearBtn = document.getElementById("sp-clear");
  if (clearBtn) {
    clearBtn.hidden = !(input && input.value.length > 0);
  }
}

function syncSortControl(isQueryMode: boolean): void {
  const select = document.getElementById(
    "sp-sort-select",
  ) as HTMLSelectElement | null;
  if (!select) return;
  let relOpt = select.querySelector<HTMLOptionElement>(
    'option[value="relevance"]',
  );
  if (isQueryMode) {
    if (!relOpt) {
      relOpt = document.createElement("option");
      relOpt.value = "relevance";
      relOpt.textContent = "Relevance";
      select.prepend(relOpt);
    }
    select.value = "relevance";
    select.disabled = true;
  } else {
    relOpt?.remove();
    select.disabled = false;
    select.value = activeSort;
  }
}

function syncActiveFilterBar(): void {
  const activeBar = document.getElementById("sp-active-bar");
  const input = document.getElementById("sp-input") as HTMLInputElement | null;
  const query = input?.value.trim() ?? "";
  syncClearButton();
  if (!activeBar) return;
  const active = hasActiveSearchFilters();
  activeBar.hidden = !active;
  const textEl = document.getElementById("sp-active-text");
  if (textEl && active) {
    textEl.textContent = buildActiveFilterSummary(query);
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
  activeSort = "default";
  tsInstances.system?.setValue("", true);
  tsInstances.type?.setValue("", true);
  tsInstances.sphere?.setValue("", true);
  tsInstances.tag?.setValue("", true);
  syncSortControl(false);
  displayCount = PAGE_SIZE;
  pushParams("", "", "", "", "", "default");
  scheduleSearch(null);
  input?.focus();
}

function hasKnownTagTemplate(tagId: string): boolean {
  return Object.hasOwn(tagTemplates, tagId);
}

function resolveTagBadgeHtml(tagId: string, fallbackLabel?: string): string {
  const templateHtml = Object.hasOwn(tagTemplates, tagId)
    ? tagTemplates[tagId]
    : undefined;
  if (templateHtml) return templateHtml;
  const label = fallbackLabel ?? tagId;
  return `<span class="tag-wrapper talent-tag" data-tag="${escapeHtml(tagId)}">${escapeHtml(label)}</span>`;
}

function renderSearchResultCard(
  r: IndexedSearchResult,
  cardIndex: number,
): string {
  const meta = r.meta ?? {};
  return renderSearchCard(
    {
      url: r.url,
      title: meta.title ?? "Untitled",
      system: meta.system ?? "",
      type: meta.type ?? "",
      sphere: meta.sphere ?? "",
      book: meta.book ?? "",
      tier: meta.tier ?? "",
      tags: meta.tags ?? "",
      summary: summaryForResult(r),
      excerptHtml: r.excerpt || undefined,
      cardIndex,
    },
    {
      systemMetaByLabel: systemMapByLabel,
      kindLabels: activeConfig.kindLabels,
      hasTag: hasKnownTagTemplate,
      resolveTagHtml: resolveTagBadgeHtml,
    },
  );
}

function renderEmptyStateHtml(): string {
  const hasFilters = hasActiveSearchFilters();
  const hasPrefs =
    getClientEntryPolicy().hasActiveContentFilters() &&
    Boolean(preferencesHref);
  const resetBtnHtml = hasFilters
    ? `<button type="button" class="btn sp-empty-reset" data-sp-reset>Reset filters</button>`
    : "";
  const prefLinkHtml = hasPrefs
    ? `<a class="btn" href="${escapeHtml(preferencesHref)}">Open Content Preferences</a>`
    : "";
  const fallbackCfg = activeConfig.crossWikiSearchFallback;
  const trimmedQuery = (lastSearchQuery ?? "").trim();
  const fallbackHtml =
    fallbackCfg && trimmedQuery
      ? `<p class="sp-empty-fallback"><a href="${escapeHtml(formatCrossWikiSearchFallbackUrl(fallbackCfg.urlTemplate, trimmedQuery))}" rel="noopener">${escapeHtml(fallbackCfg.label)}</a></p>`
      : "";
  const actionsHtml =
    prefLinkHtml || resetBtnHtml
      ? `<div class="sp-empty-actions">${prefLinkHtml}${resetBtnHtml}</div>`
      : "";
  return `<div class="sp-empty"><p>No results for this query.</p>${fallbackHtml}${actionsHtml}</div>`;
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

  statusEl.classList.remove("loading");
  statusEl.hidden = false;
  statusEl.textContent = formatResultCount(
    filteredTotal,
    total,
    !browseAll && prefsRestricted && hasMore,
  );
  syncActiveFilterBar();
  setLoadMoreBusy(false);

  if (filteredTotal === 0) {
    resultsEl.innerHTML = renderEmptyStateHtml();
    loadMoreEl.hidden = true;
    return;
  }

  const html = showing
    .slice(appendFrom)
    .map((entry, idx) => renderSearchResultCard(entry, appendFrom + idx))
    .join("");

  if (appendFrom > 0) resultsEl.insertAdjacentHTML("beforeend", html);
  else resultsEl.innerHTML = html;

  loadMoreEl.hidden = !hasMore;
}

async function renderBrowsePage(
  serial: number,
  signal: AbortSignal,
  appendFrom = 0,
): Promise<void> {
  const { results } = filterBrowseResults();
  const batch = results.slice(appendFrom, displayCount);
  await ensureSummariesForBatch(batch);
  if (!isCurrentSearch(serial, signal)) return;
  renderResults(appendFrom);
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

type FacetOption = { value: string; text: string };
type FacetKey = "system" | "type" | "sphere" | "tag";

const SEARCH_SELECT_SPECS: ReadonlyArray<{
  id: string;
  key: FacetKey;
  fallback: string;
}> = [
  { id: "sp-system-select", key: "system", fallback: "Any system…" },
  { id: "sp-type-select", key: "type", fallback: "Any type…" },
  { id: "sp-sphere-select", key: "sphere", fallback: "Any sphere…" },
  { id: "sp-tag-select", key: "tag", fallback: "Any tag…" },
];

function buildFacetOptions(
  staticSpheres: string[],
  staticTags: FacetOption[],
): Record<FacetKey, FacetOption[]> {
  return {
    system: Object.values(systemMapByLabel).map((e) => ({
      value: e.key,
      text: e.label,
    })),
    type: activeConfig.kindOrder
      .filter((t) => Object.hasOwn(activeConfig.kindLabels, t))
      .map((t) => ({
        value: t,
        text: activeConfig.kindLabels[t],
      })),
    sphere: staticSpheres.map((s) => ({ value: s, text: s })),
    tag: staticTags,
  };
}

function activeFacetValue(key: FacetKey): string | null {
  if (key === "system") return activeSystem;
  if (key === "type") return activeType;
  if (key === "sphere") return activeSphere;
  return activeTag;
}

function mountTomSelects(
  createTomSelect: TomSelectModule["createTomSelect"],
  facetOptions: Record<FacetKey, FacetOption[]>,
): void {
  Object.values(tsInstances).forEach((ts) => {
    try {
      ts.destroy();
    } catch {}
  });
  tsInstances = {};

  const facetPlaceholder = (id: string, fallback: string) =>
    activeConfig.facets.find((f) => f.id === id)?.placeholder ?? fallback;

  for (const spec of SEARCH_SELECT_SPECS) {
    const ts = createTomSelect(spec.id, {
      maxItems: 1,
      plugins: ["clear_button"],
      placeholder: facetPlaceholder(spec.key, spec.fallback),
      create: false,
      options: facetOptions[spec.key],
      onChange: makeOnChange(spec.key),
    });
    if (ts) {
      tsInstances[spec.key] = ts;
      const current = activeFacetValue(spec.key);
      if (current) ts.setValue(current, true);
    }
  }

  // Swap the server-rendered stand-in wrappers for the real TomSelect
  // controls in the same tick — same geometry, no layout shift (V-CLS).
  for (const spec of SEARCH_SELECT_SPECS) {
    document.getElementById(`${spec.id}-placeholder`)?.remove();
  }
}

function bindLazyTomSelects(
  facetOptions: Record<FacetKey, FacetOption[]>,
  hasActiveFacet: boolean,
  signal: AbortSignal,
): void {
  let mountPromise: Promise<void> | null = null;

  const ensureMounted = (focusKey?: FacetKey): Promise<void> => {
    mountPromise ??= loadTomSelectModule().then(({ createTomSelect }) => {
      if (signal.aborted) return;
      mountTomSelects(createTomSelect, facetOptions);
    });
    if (!focusKey) return mountPromise;
    return mountPromise.then(() => {
      if (signal.aborted) return;
      const inst = tsInstances[focusKey];
      inst?.focus?.();
      inst?.open?.();
    });
  };

  const placeholders = SEARCH_SELECT_SPECS.map((spec) => ({
    spec,
    el: document.getElementById(`${spec.id}-placeholder`),
  })).filter(
    (
      item,
    ): item is {
      spec: (typeof SEARCH_SELECT_SPECS)[number];
      el: HTMLElement;
    } => item.el !== null,
  );

  if (hasActiveFacet || placeholders.length === 0) {
    void ensureMounted();
    return;
  }

  for (const { spec, el } of placeholders) {
    el.addEventListener("pointerenter", () => void ensureMounted(), {
      once: true,
      signal,
    });
    el.addEventListener("focusin", () => void ensureMounted(spec.key), {
      once: true,
      signal,
    });
    el.addEventListener("click", () => void ensureMounted(spec.key), {
      once: true,
      signal,
    });
    const label = document.querySelector<HTMLLabelElement>(
      `label[for="${spec.id}"]`,
    );
    label?.addEventListener(
      "click",
      (event) => {
        if (!document.getElementById(`${spec.id}-placeholder`)) return;
        event.preventDefault();
        void ensureMounted(spec.key);
      },
      { signal },
    );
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
    r.meta?.book ?? "",
    r.url,
  ];
  return fields.some((field) => field.toLowerCase().includes(qLower));
}

function showSearchError(): void {
  const status = requireSearchElement<HTMLElement>("sp-status");
  const results = requireSearchElement<HTMLElement>("sp-results");
  status.classList.remove("loading");
  status.textContent =
    "Search could not be loaded. Change the query or filters to retry.";
  results.innerHTML = `<div class="sp-empty" role="alert"><p>Search could not be loaded.</p><div class="sp-empty-actions"><button type="button" class="btn sp-empty-reset" data-sp-retry>Retry</button></div></div>`;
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
    await renderBrowsePage(searchSerial, signal, renderedCount);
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
  await renderBrowsePage(requestSerial, signal, 0);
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
  syncSortControl(!useManifest);

  statusEl.hidden = false;
  statusEl.classList.add("loading");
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

function bindSortControl(input: HTMLInputElement, signal: AbortSignal): void {
  const sortSelect = document.getElementById(
    "sp-sort-select",
  ) as HTMLSelectElement | null;
  if (!sortSelect) return;
  sortSelect.value = activeSort;
  sortSelect.addEventListener(
    "change",
    () => {
      activeSort = parseSortParam(sortSelect.value);
      displayCount = PAGE_SIZE;
      const query = input.value.trim();
      pushParams(
        query,
        activeSystem ?? "",
        activeType ?? "",
        activeSphere ?? "",
        activeTag ?? "",
        activeSort,
      );
      if (browseAll && resultsSerial === searchSerial) {
        void renderBrowsePage(searchSerial, signal, 0);
      }
    },
    { signal },
  );
}

function bindClearControl(input: HTMLInputElement, signal: AbortSignal): void {
  const clearBtn = document.getElementById("sp-clear");
  if (!clearBtn) return;
  clearBtn.addEventListener(
    "click",
    () => {
      input.value = "";
      displayCount = PAGE_SIZE;
      pushParams(
        "",
        activeSystem ?? "",
        activeType ?? "",
        activeSphere ?? "",
        activeTag ?? "",
      );
      scheduleSearch(null);
      input.focus();
    },
    { signal },
  );
}

const INTERACTIVE_NON_TOGGLE_SELECTOR =
  "a, button:not(.entry-card-toggle), input, select, textarea, summary, label";

function handleResultsClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (!target) return;
  if (target.closest("[data-sp-reset]")) {
    resetAllFilters();
    return;
  }
  if (target.closest("[data-sp-retry]")) {
    scheduleSearch(lastSearchQuery);
    return;
  }
  const copyBtn = target.closest<HTMLButtonElement>(
    "[data-sp-copy-link], [data-sp-copy-text]",
  );
  if (copyBtn) {
    handleCardCopyClick(copyBtn);
    return;
  }
  if (target.closest(INTERACTIVE_NON_TOGGLE_SELECTOR)) return;
  const toggleTarget = target.closest(
    ".entry-card-toggle, .entry-card-summary, .entry-card-preview",
  );
  if (toggleTarget) {
    const card = toggleTarget.closest<HTMLElement>(".entry-card--collapsible");
    if (card) void toggleSearchCard(card);
    return;
  }
  if (
    target.classList.contains("entry-card--collapsible") &&
    target.dataset.open !== "true"
  ) {
    void toggleSearchCard(target);
  }
}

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
  activeSort = "default";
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
  tagLabelById = Object.create(null);
  for (const tag of staticTags) tagLabelById[tag.value] = tag.text;
  summaryShardCount =
    Number.parseInt(dataEl?.dataset.summaryShards ?? "0", 10) || 0;
  summaryShardBase = dataEl?.dataset.summaryBase ?? "";
  preferencesHref = dataEl?.dataset.preferencesHref ?? "";

  tagTemplates = Object.create(null);
  tagTemplatesLoaded = false;

  const facetOptions = buildFacetOptions(staticSpheres, staticTags);
  const validValues = {
    system: new Set(facetOptions.system.map((o) => o.value)),
    type: new Set(facetOptions.type.map((o) => o.value)),
    sphere: new Set(facetOptions.sphere.map((o) => o.value)),
    tag: new Set(facetOptions.tag.map((o) => o.value)),
  };

  // Restore from URL params, rejecting unknown filter keys so TomSelect and
  // query state never diverge.
  const { q, system, type, sphere, tag, sort } = getParams();
  let hadInvalidParam = false;
  const restoreFilter = (key: FacetKey, val: string): string | null => {
    if (!val) return null;
    if (validValues[key].size > 0 && !validValues[key].has(val)) {
      hadInvalidParam = true;
      return null;
    }
    return val;
  };
  activeSystem = restoreFilter("system", system);
  activeType = restoreFilter("type", type);
  activeSphere = restoreFilter("sphere", sphere);
  activeTag = restoreFilter("tag", tag);
  activeSort = sort;
  bindLazyTomSelects(
    facetOptions,
    Boolean(activeSystem || activeType || activeSphere || activeTag),
    signal,
  );
  bindSortControl(input, signal);
  bindClearControl(input, signal);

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
      syncClearButton();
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
          document.querySelector(
            ".sp-result .entry-card-toggle",
          ) as HTMLButtonElement | null
        )?.focus();
      }
    },
    { signal },
  );

  const resultsEl = requireSearchElement<HTMLElement>("sp-results");
  resultsEl.addEventListener("click", handleResultsClick, { signal });

  document
    .getElementById("sp-active-reset")
    ?.addEventListener("click", () => resetAllFilters(), { signal });

  resultsEl.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [
        ...document.querySelectorAll<HTMLButtonElement>(
          ".sp-result .entry-card-toggle",
        ),
      ];
      if (!items.length) return;
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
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
