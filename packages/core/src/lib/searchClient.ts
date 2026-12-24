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
import {
  type AsyncState,
  createSerialTaskRunner,
  hasOwnKey,
} from "./asyncState";
import {
  flashCopyButton,
  isCollapsibleCardOpen,
  resolveCollapsibleToggleTarget,
  setCollapsibleCardOpen,
} from "./entryCardClient";
import { escapeHtml } from "./html";
import type {
  PagefindFilterValue,
  PagefindResultHandle,
  SearchResult,
} from "./pagefindClient";
import { sanitizeHref } from "./safeDom";
import {
  renderExpandedCardFooter,
  renderSearchCard,
} from "./searchCardRenderer";
import {
  ensureSummariesForBatch,
  loadBrowseManifest,
  loadExpandedCardBody,
  summaryForResult,
} from "./searchDataStore";
import {
  type BrowseSortOrder,
  buildActiveFilterSummary,
  buildSearchParams,
  createParsedTagMatcher,
  type FilteredBrowseResults,
  filterAndSortBrowseResults,
  formatResultCount,
  type IndexedSearchResult,
  matchesManifestQuery,
  parseSearchParams,
  parseSortParam,
  resolveSystemLabelByKey,
  type SearchFacetState,
  type SearchSystemMeta,
  toEffectiveQuery,
} from "./searchQueryState";
import { syncQueryAndHash } from "./urlSync";

type TomSelectModule = typeof import("./tomSelectInit");
let tomSelectModulePromise: Promise<TomSelectModule> | null = null;
type PagefindModule = typeof import("./pagefindClient");
let pagefindModulePromise: Promise<PagefindModule> | null = null;

function loadTomSelectModule(): Promise<TomSelectModule> {
  tomSelectModulePromise ??= import("./tomSelectInit");
  return tomSelectModulePromise;
}

function loadPagefindModule(): Promise<PagefindModule> {
  pagefindModulePromise ??= import("./pagefindClient");
  return pagefindModulePromise;
}

const PAGE_SIZE = 40;
let lastSearchQuery: string | null = null;

function requireSearchElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing search element: #${id}`);
  return element as T;
}

let activeConfig: SearchClientConfig = getSearchClientConfig();
let systemMapByLabel = new Map<string, SearchSystemMeta>();
let systemRecordForCards: Record<string, SearchSystemMeta> =
  Object.create(null);
let manifestOnlyTypes = new Set<string>();

function applySearchClientConfig(config: SearchClientConfig): void {
  activeConfig = config;
  systemMapByLabel = new Map();
  systemRecordForCards = Object.create(null);
  for (const sys of Object.values(config.systems)) {
    const meta: SearchSystemMeta = {
      label: sys.cardLabel,
      key: sys.id,
      cssKey: sys.cssKey,
    };
    systemMapByLabel.set(sys.label, meta);
    systemRecordForCards[sys.label] = meta;
  }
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

const serialRunner = createSerialTaskRunner();
const hasManifestTag = createParsedTagMatcher();

let allData: IndexedSearchResult[] = [];
let resultHandles: PagefindResultHandle[] = [];
let resultCursor = 0;
let pagefindFilteredAny = false;
let resultsSerial: number | null = null;
let pageLoadState: AsyncState<number> = { status: "idle" };
let displayCount = PAGE_SIZE;
let activeSystem: string | null = null;
let activeType: string | null = null;
let activeSphere: string | null = null;
let activeTag: string | null = null;
let activeSort: BrowseSortOrder = "default";
let tsInstances: Record<string, any> = Object.create(null);
let browseAll = false;
let tagTemplates = new Map<string, string>();
let tagTemplatesLoaded = false;
let tagLabelById = new Map<string, string>();
let summaryShardCount = 0;
let summaryShardBase = "";
let preferencesHref = "";
let scheduleSearch: (query: string | null, debounce?: boolean) => void =
  () => {};

function currentFacets(): SearchFacetState {
  return {
    system: activeSystem,
    type: activeType,
    sphere: activeSphere,
    tag: activeTag,
  };
}

function ensureTagTemplates(): void {
  if (tagTemplatesLoaded) return;
  tagTemplatesLoaded = true;
  document.querySelectorAll("[data-tag-template]").forEach((el) => {
    const key = el.getAttribute("data-tag-template");
    if (key) {
      tagTemplates.set(key, el.innerHTML);
    }
  });
}

function isLoadMoreInFlight(serial: number): boolean {
  return pageLoadState.status === "loading" && pageLoadState.serial === serial;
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

function setCardStatusMessage(
  body: HTMLElement,
  className: string,
  text: string,
  href: string,
  name: string,
): void {
  const p = document.createElement("p");
  p.className = className;
  p.textContent = text;
  body.replaceChildren(p);
  body.insertAdjacentHTML("beforeend", renderExpandedCardFooter(href, name));
}

async function toggleSearchCard(card: HTMLElement): Promise<void> {
  if (isCollapsibleCardOpen(card)) {
    setCollapsibleCardOpen(card, false);
    return;
  }

  setCollapsibleCardOpen(card, true);
  const body = card.querySelector<HTMLElement>(":scope > .entry-card-body");
  if (!body || body.dataset.loaded === "true") return;

  const { href, name } = getCardHrefAndName(card);
  if (!href) return;

  setCardStatusMessage(body, "sp-card-loading", "Loading entry…", href, name);
  try {
    const fragment = await loadExpandedCardBody(href);
    if (!card.isConnected) return;
    if (fragment.childNodes.length > 0) {
      body.replaceChildren(fragment);
      body.insertAdjacentHTML(
        "beforeend",
        renderExpandedCardFooter(href, name),
      );
    } else {
      setCardStatusMessage(
        body,
        "sp-card-error",
        "Open the full page to view this entry.",
        href,
        name,
      );
    }
    body.dataset.loaded = "true";
  } catch {
    if (!card.isConnected) return;
    setCardStatusMessage(
      body,
      "sp-card-error",
      "Could not load entry preview.",
      href,
      name,
    );
  }
}

function handleCardCopyClick(btn: HTMLButtonElement): void {
  const card = btn.closest<HTMLElement>(".sp-result");
  const linkHref = btn.dataset.spCopyLink;
  let text = "";
  if (linkHref) {
    const safeLink = sanitizeHref(linkHref, "");
    if (!safeLink) return;
    text = new URL(safeLink, window.location.origin).href;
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

function pushParams(
  q: string,
  facets: SearchFacetState = currentFacets(),
  sort: BrowseSortOrder = activeSort,
): void {
  const params = buildSearchParams(q, facets, sort);
  syncQueryAndHash({ params, clearHash: true });
}

function filterBrowseResults(): FilteredBrowseResults {
  const policy = getClientEntryPolicy();
  return filterAndSortBrowseResults(
    allData,
    currentFacets(),
    activeSort,
    systemMapByLabel,
    (sys, prov) => policy.isEntryVisible(sys, prov),
    hasManifestTag,
  );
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
    textEl.textContent = buildActiveFilterSummary(
      query,
      currentFacets(),
      systemMapByLabel,
      activeConfig.kindLabels,
      tagLabelById,
    );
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
  pushParams("", currentFacets(), "default");
  scheduleSearch(null);
  input?.focus();
}

function hasKnownTagTemplate(tagId: string): boolean {
  return tagTemplates.has(tagId);
}

function resolveTagBadgeHtml(tagId: string, fallbackLabel?: string): string {
  const templateHtml = tagTemplates.get(tagId);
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
      systemMetaByLabel: systemRecordForCards,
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
  const safePrefsHref = sanitizeHref(preferencesHref, "");
  const prefLinkHtml =
    hasPrefs && safePrefsHref
      ? `<a class="btn" href="${escapeHtml(safePrefsHref)}">Open Content Preferences</a>`
      : "";
  const fallbackCfg = activeConfig.crossWikiSearchFallback;
  const trimmedQuery = (lastSearchQuery ?? "").trim();
  const fallbackHref =
    fallbackCfg && trimmedQuery
      ? sanitizeHref(
          formatCrossWikiSearchFallbackUrl(
            fallbackCfg.urlTemplate,
            trimmedQuery,
          ),
          "",
        )
      : "";
  const fallbackHtml =
    fallbackCfg && fallbackHref
      ? `<p class="sp-empty-fallback"><a href="${escapeHtml(fallbackHref)}" rel="noopener">${escapeHtml(fallbackCfg.label)}</a></p>`
      : "";
  const actionsHtml =
    prefLinkHtml || resetBtnHtml
      ? `<div class="sp-empty-actions">${prefLinkHtml}${resetBtnHtml}</div>`
      : "";
  return `<div class="sp-empty"><p>No results for this query.</p>${fallbackHtml}${actionsHtml}</div>`;
}

function renderResults(
  appendFrom = 0,
  prefiltered?: FilteredBrowseResults | null,
): void {
  const browseFiltered = browseAll
    ? (prefiltered ?? filterBrowseResults())
    : null;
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

  resultsEl.removeAttribute("aria-busy");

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

function isCurrentSearch(serial: number, signal: AbortSignal): boolean {
  return !signal.aborted && serialRunner.isLatest(serial);
}

async function renderBrowsePage(
  serial: number,
  signal: AbortSignal,
  appendFrom = 0,
  targetCount = displayCount,
): Promise<boolean> {
  if (!isCurrentSearch(serial, signal)) return false;
  const filtered = filterBrowseResults();
  if (appendFrom > 0 && appendFrom >= filtered.results.length) {
    displayCount = filtered.results.length;
    renderResults(appendFrom, filtered);
    return true;
  }
  const nextCount = Math.min(targetCount, filtered.results.length);
  const batch = filtered.results.slice(appendFrom, nextCount);
  await ensureSummariesForBatch(batch, summaryShardCount, summaryShardBase);
  if (!isCurrentSearch(serial, signal)) return false;
  displayCount = nextCount;
  renderResults(appendFrom, filtered);
  return true;
}

function makeOnChange(key: string) {
  return (val: string) => {
    const input = document.getElementById("sp-input") as HTMLInputElement;
    if (key === "system") activeSystem = val || null;
    if (key === "type") activeType = val || null;
    if (key === "sphere") activeSphere = val || null;
    if (key === "tag") activeTag = val || null;
    displayCount = PAGE_SIZE;
    const rawQuery = input.value.trim();
    pushParams(rawQuery);
    scheduleSearch(toEffectiveQuery(rawQuery));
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
    system: [...systemMapByLabel.values()].map((e) => ({
      value: e.key,
      text: e.label,
    })),
    type: activeConfig.kindOrder
      .filter((t) => hasOwnKey(activeConfig.kindLabels, t))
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
  tsInstances = Object.create(null);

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

function nativeFilters(): Record<string, PagefindFilterValue> {
  const filters: Record<string, PagefindFilterValue> = {
    ...(getClientEntryPolicy().buildSearchFilters() as Record<
      string,
      PagefindFilterValue
    >),
  };
  if (activeSystem) {
    filters.system = resolveSystemLabelByKey(systemMapByLabel, activeSystem);
  }
  if (activeType) filters.type = activeType;
  if (activeSphere) filters.sphere = activeSphere;
  if (activeTag) filters.tags = activeTag;
  return filters;
}

function showSearchError(): void {
  const status = requireSearchElement<HTMLElement>("sp-status");
  const results = requireSearchElement<HTMLElement>("sp-results");
  status.classList.remove("loading");
  status.textContent =
    "Search could not be loaded. Change the query or filters to retry.";
  results.removeAttribute("aria-busy");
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
  const policy = getClientEntryPolicy();
  const allowed = data.filter((entry: SearchResult) =>
    policy.isEntryVisible(entry.meta?.system, entry.meta?.provenance),
  );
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
  if (!isCurrentSearch(serial, signal) || isLoadMoreInFlight(serial)) return;
  pageLoadState = { status: "loading", serial };
  const renderedCount = allData.length;
  try {
    await loadQueryUntilTarget(serial, signal, renderedCount + PAGE_SIZE);
    if (isCurrentSearch(serial, signal)) {
      renderResults(renderedCount);
      pageLoadState = { status: "loaded", data: allData.length, serial };
    }
  } catch (error) {
    if (isCurrentSearch(serial, signal)) {
      pageLoadState = { status: "failed", error, serial };
      showSearchError();
    }
  }
}

async function appendBrowsePage(
  serial: number,
  signal: AbortSignal,
): Promise<void> {
  if (!isCurrentSearch(serial, signal) || isLoadMoreInFlight(serial)) return;
  pageLoadState = { status: "loading", serial };
  const renderedCount = displayCount;
  const targetCount = renderedCount + PAGE_SIZE;
  try {
    const completed = await renderBrowsePage(
      serial,
      signal,
      renderedCount,
      targetCount,
    );
    if (completed && isCurrentSearch(serial, signal)) {
      pageLoadState = { status: "loaded", data: displayCount, serial };
    }
  } catch (error) {
    if (isCurrentSearch(serial, signal)) {
      pageLoadState = { status: "failed", error, serial };
      showSearchError();
    }
  }
}

async function loadMore(signal: AbortSignal): Promise<void> {
  if (
    signal.aborted ||
    resultsSerial === null ||
    !serialRunner.isLatest(resultsSerial) ||
    isLoadMoreInFlight(resultsSerial)
  ) {
    return;
  }
  const activeSerial = resultsSerial;
  setLoadMoreBusy(true);
  if (browseAll) {
    await appendBrowsePage(activeSerial, signal);
  } else {
    await appendQueryPage(activeSerial, signal);
  }
}

async function runManifestSearch(
  query: string | null,
  requestSerial: number,
  signal: AbortSignal,
): Promise<void> {
  // Keep initial SSR cards visible during query === null so the page does not collapse (measured CLS 0.12).
  let manifest: IndexedSearchResult[];
  try {
    manifest = await loadBrowseManifest();
  } catch (error) {
    if (isCurrentSearch(requestSerial, signal)) {
      pageLoadState = { status: "failed", error, serial: requestSerial };
      showSearchError();
    }
    return;
  }
  if (!isCurrentSearch(requestSerial, signal)) return;
  if (query === null) {
    allData = manifest;
  } else {
    const qLower = query.trim().toLowerCase();
    allData = manifest.filter((r) => matchesManifestQuery(r, qLower));
  }
  displayCount = PAGE_SIZE;
  resultsSerial = requestSerial;
  pageLoadState = { status: "loading", serial: requestSerial };
  try {
    const completed = await renderBrowsePage(
      requestSerial,
      signal,
      0,
      PAGE_SIZE,
    );
    if (completed && isCurrentSearch(requestSerial, signal)) {
      pageLoadState = {
        status: "loaded",
        data: displayCount,
        serial: requestSerial,
      };
    }
  } catch (error) {
    if (isCurrentSearch(requestSerial, signal)) {
      pageLoadState = { status: "failed", error, serial: requestSerial };
      showSearchError();
    }
  }
}

async function search(
  query: string | null,
  signal: AbortSignal,
  options: { silentStatus?: boolean } = {},
) {
  const requestSerial = serialRunner.next();
  if (signal.aborted) return;
  lastSearchQuery = query;
  const statusEl = requireSearchElement<HTMLElement>("sp-status");
  const resultsEl = requireSearchElement<HTMLElement>("sp-results");
  const useManifest =
    query === null ||
    (activeType !== null && manifestOnlyTypes.has(activeType));
  browseAll = useManifest;
  resultsSerial = null;
  pageLoadState = { status: "idle" };
  syncSortControl(!useManifest);

  if (!options.silentStatus) {
    statusEl.hidden = false;
    statusEl.classList.add("loading");
    statusEl.textContent = query === null ? "Loading" : "Searching";
  }
  syncActiveFilterBar();
  if (query !== null) {
    resultsEl.setAttribute("aria-busy", "true");
    requireSearchElement<HTMLElement>("sp-load-more").hidden = true;
  }

  if (useManifest) {
    await runManifestSearch(query, requestSerial, signal);
    return;
  }

  const filters = nativeFilters();
  try {
    const { loadPagefind } = await loadPagefindModule();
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
  } catch (error) {
    if (isCurrentSearch(requestSerial, signal)) {
      pageLoadState = { status: "failed", error, serial: requestSerial };
      showSearchError();
    }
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
      pushParams(input.value.trim());
      if (
        browseAll &&
        resultsSerial !== null &&
        serialRunner.isLatest(resultsSerial)
      ) {
        void renderBrowsePage(resultsSerial, signal, 0, PAGE_SIZE);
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
      pushParams("");
      scheduleSearch(null);
      input.focus();
    },
    { signal },
  );
}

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
  const toggleAction = resolveCollapsibleToggleTarget(target);
  if (toggleAction) {
    void toggleSearchCard(toggleAction.card);
  }
}

function restoreInitialSearchParams(
  facetOptions: Record<FacetKey, FacetOption[]>,
): { q: string; effectiveInitialQuery: string | null } {
  const validValues = {
    system: new Set(facetOptions.system.map((o) => o.value)),
    type: new Set(facetOptions.type.map((o) => o.value)),
    sphere: new Set(facetOptions.sphere.map((o) => o.value)),
    tag: new Set(facetOptions.tag.map((o) => o.value)),
  };
  const { q, system, type, sphere, tag, sort } = parseSearchParams(
    window.location.search,
  );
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

  const effectiveInitialQuery = toEffectiveQuery(q);
  if (q && !effectiveInitialQuery) {
    hadInvalidParam = true;
  }
  if (hadInvalidParam) {
    pushParams(effectiveInitialQuery ?? "");
  }
  return { q, effectiveInitialQuery };
}

function scheduleDeferredInitialBrowse(
  input: HTMLInputElement,
  signal: AbortSignal,
): () => void {
  // Defer the browse-all render past the load window: the six
  // server-rendered cards hold the page stable, and rendering the full
  // list during load dominated TBT (measured 549ms vs 300 budget).
  const initialSerial = serialRunner.next();
  const initialBrowse = () => {
    if (
      signal.aborted ||
      !serialRunner.isLatest(initialSerial) ||
      toEffectiveQuery(input.value) !== null
    ) {
      return;
    }
    void search(null, signal, { silentStatus: true });
  };
  if ("requestIdleCallback" in window) {
    const handle = window.requestIdleCallback(initialBrowse, {
      timeout: 2000,
    });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = setTimeout(initialBrowse, 200);
  return () => clearTimeout(handle);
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
    serialRunner.invalidate();
    resultsSerial = null;
    pageLoadState = { status: "idle" };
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
  resultsSerial = null;
  pageLoadState = { status: "idle" };

  // Read static build-time data
  const dataEl = document.getElementById("sp-data") as HTMLElement | null;
  applySearchClientConfig(readSearchPageConfig(dataEl));
  const staticSpheres: string[] = JSON.parse(dataEl?.dataset.spheres ?? "[]");
  const staticTags: { value: string; text: string }[] = JSON.parse(
    dataEl?.dataset.tags ?? "[]",
  );
  tagLabelById = new Map();
  for (const tag of staticTags) tagLabelById.set(tag.value, tag.text);
  summaryShardCount =
    Number.parseInt(dataEl?.dataset.summaryShards ?? "0", 10) || 0;
  summaryShardBase = dataEl?.dataset.summaryBase ?? "";
  preferencesHref = dataEl?.dataset.preferencesHref ?? "";

  tagTemplates = new Map();
  tagTemplatesLoaded = false;

  const facetOptions = buildFacetOptions(staticSpheres, staticTags);
  const { q, effectiveInitialQuery } = restoreInitialSearchParams(facetOptions);
  bindLazyTomSelects(
    facetOptions,
    Boolean(activeSystem || activeType || activeSphere || activeTag),
    signal,
  );
  bindSortControl(input, signal);
  bindClearControl(input, signal);

  const unsubscribePrefs = getClientEntryPolicy().onPreferencesApplied(() => {
    if (signal.aborted) return;
    scheduleSearch(toEffectiveQuery(input.value));
  });
  signal.addEventListener("abort", unsubscribePrefs, { once: true });

  if (effectiveInitialQuery) {
    input.value = effectiveInitialQuery;
    syncActiveFilterBar();
    void search(effectiveInitialQuery, signal);
  } else {
    if (q) input.value = "";
    syncActiveFilterBar();
    cancelInitialBrowse = scheduleDeferredInitialBrowse(input, signal);
  }

  input.addEventListener(
    "input",
    () => {
      const rawVal = input.value.trim();
      const effectiveQuery = toEffectiveQuery(rawVal);
      syncClearButton();
      pushParams(effectiveQuery ?? "");
      scheduleSearch(effectiveQuery, effectiveQuery !== null);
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
        if (
          entries[0].isIntersecting &&
          !loadMoreEl.hidden &&
          resultsSerial !== null &&
          serialRunner.isLatest(resultsSerial) &&
          !isLoadMoreInFlight(resultsSerial)
        ) {
          const serial = resultsSerial;
          void loadMore(signal).then(() => {
            if (!isCurrentSearch(serial, signal)) return;
            // Recheck after layout when a short page still leaves the sentinel visible.
            if (fastFollowTimer) clearTimeout(fastFollowTimer);
            fastFollowTimer = setTimeout(() => {
              if (
                !isCurrentSearch(serial, signal) ||
                isLoadMoreInFlight(serial)
              ) {
                return;
              }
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
    serialRunner.invalidate();
    resultsSerial = null;
    pageLoadState = { status: "idle" };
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
    tsInstances = Object.create(null);
  };
});
