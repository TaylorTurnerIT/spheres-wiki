// Core quick-search client logic powering header and hero search bars.
// Decoupled from site config and preferences via `SearchClientConfig` + `ClientEntryPolicy`.

import { getClientEntryPolicy } from "../contracts/entryPolicy";
import {
  resolveSearchClientConfig,
  type SearchClientConfig,
} from "../contracts/searchRegistry";
import searchDropdownCssUrl from "../styles/components/search-dropdown.css?url";
import {
  createSerialTaskRunner,
  createSingleFlightLoader,
  hasOwnKey,
} from "./asyncState";
import {
  decodeQuickManifestEntries,
  detectEntryType,
  groupSearchResults,
  type HeaderSearchItem,
  renderRecentResultsPanel,
  renderResultsPanel,
  renderSearchErrorPanel,
} from "./headerSearchClient";
import { escapeHtml } from "./html";
import { ensureStylesheet } from "./loadStylesheet";
import {
  loadPagefind,
  type PagefindClient,
  type PagefindFilterValue,
} from "./pagefindClient";
import { ensureQuickSearchSprites } from "./quickSearchSprites";
import {
  clearRecentInStorage,
  RECENT_PAGES_CHANGED_EVENT,
  readRecentPages,
  togglePinInStorage,
} from "./recentPages";
import { isSafeHref, sanitizeHref } from "./safeDom";
import {
  bindGlobalSearchShortcut,
  isEditableBlocked,
  isModalOpen,
} from "./searchShortcuts";

interface QuickSphereIconEntry {
  src: string;
  inset?: boolean;
}

interface QuickManifestEntry {
  url: string;
  title?: string;
  type?: string;
  sphere?: string;
  system?: string;
  icon?: string;
  subtitle?: string;
  tags?: string;
  tier?: string;
  provenance?: string;
}

interface QuickManifestPayload {
  v?: number;
  s?: readonly string[];
  entries: unknown[];
  sphereIcons?: Record<string, QuickSphereIconEntry>;
  vectorIcons?: string[];
  classImages?: Record<string, string>;
}

interface LoadedQuickManifest {
  entries: QuickManifestEntry[];
  classImages: Record<string, string>;
  sphereIconTemplates: Record<string, string>;
}

const QUICK_SEARCH_DEBOUNCE_MS = 180;
const QUICK_MANIFEST_PROMISE_KEY = "__spheresQuickManifestPromise";
const VECTOR_ICON_NAME_RE = /^[a-z0-9-]+$/i;

type QuickSearchWarmupWindow = typeof window & {
  [QUICK_MANIFEST_PROMISE_KEY]?: Promise<unknown> | null;
};

function hasWindowManifestPromise(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as QuickSearchWarmupWindow)[QUICK_MANIFEST_PROMISE_KEY],
  );
}

function consumeWindowManifestPromise(): Promise<unknown> | null {
  if (typeof window === "undefined") return null;
  const win = window as QuickSearchWarmupWindow;
  const promise = win[QUICK_MANIFEST_PROMISE_KEY] ?? null;
  if (promise) {
    win[QUICK_MANIFEST_PROMISE_KEY] = null;
  }
  return promise;
}

function readSearchConfigFromDom(input: HTMLInputElement): SearchClientConfig {
  return resolveSearchClientConfig(input);
}

function buildSphereIconTemplatesFromPayload(
  payload: QuickManifestPayload,
): Record<string, string> {
  const templates: Record<string, string> = Object.create(null);
  for (const [name, icon] of Object.entries(payload.sphereIcons ?? {})) {
    if (!icon?.src) continue;
    const safeSrc = sanitizeHref(icon.src, "");
    if (!safeSrc) continue;
    const cls = icon.inset
      ? "search-panel-sphere-icon sphere-icon-img--inset"
      : "search-panel-sphere-icon";
    templates[name] =
      `<img class="${cls}" src="${escapeHtml(safeSrc)}" alt="" width="32" height="32" loading="lazy" decoding="async" />`;
  }
  for (const name of payload.vectorIcons ?? []) {
    if (
      !name ||
      !VECTOR_ICON_NAME_RE.test(name) ||
      hasOwnKey(templates, name)
    ) {
      continue;
    }
    templates[name] =
      `<svg class="search-panel-sphere-icon" width="32" height="32" aria-hidden="true"><use href="#si-${escapeHtml(name)}"/></svg>`;
  }
  return templates;
}

function sanitizeClassImageMap(
  raw: Record<string, string> | undefined,
): Record<string, string> {
  const clean: Record<string, string> = Object.create(null);
  if (!raw || typeof raw !== "object") return clean;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") continue;
    const safeSrc = sanitizeHref(value, "");
    if (safeSrc) clean[key] = safeSrc;
  }
  return clean;
}

function parseQuickManifestPayload(payload: unknown): LoadedQuickManifest {
  if (Array.isArray(payload)) {
    return {
      entries: payload as QuickManifestEntry[],
      classImages: Object.create(null),
      sphereIconTemplates: Object.create(null),
    };
  }
  if (
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as QuickManifestPayload).entries)
  ) {
    const typed = payload as QuickManifestPayload;
    return {
      entries: decodeQuickManifestEntries(typed),
      classImages: sanitizeClassImageMap(typed.classImages),
      sphereIconTemplates: buildSphereIconTemplatesFromPayload(typed),
    };
  }
  throw new Error("Invalid search manifest payload");
}

const quickManifestLoader = createSingleFlightLoader<LoadedQuickManifest>(
  async () => {
    const warmedPromise = consumeWindowManifestPromise();
    const payload: unknown = warmedPromise
      ? await warmedPromise
      : await fetch(
          `${import.meta.env.BASE_URL}search/quick-manifest.json`,
        ).then((res) => {
          if (!res.ok) {
            throw new Error(`Search manifest request failed: ${res.status}`);
          }
          return res.json();
        });
    return parseQuickManifestPayload(payload);
  },
);

function getLoadedManifest(): LoadedQuickManifest | null {
  const state = quickManifestLoader.getState();
  return state.status === "loaded" ? state.data : null;
}

function ensureNarrowSearchStyles(): void {
  if (
    typeof document === "undefined" ||
    document.getElementById("quick-search-narrow-styles")
  ) {
    return;
  }
  const style = document.createElement("style");
  style.id = "quick-search-narrow-styles";
  style.textContent =
    "@media (max-width: 420px) { .search-panel-footer { flex-wrap: wrap; gap: 6px 10px; } .search-panel-hints { display: none; } }";
  document.head.appendChild(style);
}

async function fetchPagefind(): Promise<{
  client: PagefindClient | null;
  ok: boolean;
}> {
  try {
    const client = await loadPagefind();
    return { client, ok: true };
  } catch {
    return { client: null, ok: false };
  }
}

async function loadBrowseManifest(): Promise<boolean> {
  try {
    await quickManifestLoader.load();
    return true;
  } catch {
    return false;
  }
}

function handleSearchEnter(
  input: HTMLInputElement,
  resultsDiv: HTMLElement,
  selectedIndex: number,
): void {
  const items = [
    ...resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item"),
  ];
  if (selectedIndex >= 0 && items[selectedIndex]) {
    const targetHref = items[selectedIndex].getAttribute("href") ?? "";
    if (isSafeHref(targetHref)) {
      window.location.href = targetHref;
    }
    return;
  }
  const q = input.value.trim();
  if (q.length >= 2) {
    window.location.href = `${import.meta.env.BASE_URL}search/?q=${encodeURIComponent(q)}`;
  }
}

function handleSearchKeydown(
  e: KeyboardEvent,
  input: HTMLInputElement,
  resultsDiv: HTMLElement,
  selectedIndex: number,
  updateSelection: (idx: number) => void,
  setExpanded: (expanded: boolean) => void,
  onOpenEmpty?: () => boolean,
): void {
  if (e.key === "Escape") {
    setExpanded(false);
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (resultsDiv.hidden) {
      if (input.value.trim().length === 0 && onOpenEmpty?.()) {
        updateSelection(0);
      } else if (resultsDiv.children.length > 0) {
        setExpanded(true);
      }
      return;
    }
    updateSelection(selectedIndex + 1);
    return;
  }
  if (e.key === "ArrowUp") {
    e.preventDefault();
    if (!resultsDiv.hidden) {
      updateSelection(selectedIndex - 1);
    }
    return;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    handleSearchEnter(input, resultsDiv, selectedIndex);
  }
}

function matchesManifestEntry(
  entry: QuickManifestEntry,
  qLower: string,
): boolean {
  return (
    (entry.title || "").toLowerCase().includes(qLower) ||
    (entry.sphere || "").toLowerCase().includes(qLower) ||
    (entry.subtitle || "").toLowerCase().includes(qLower) ||
    (entry.tags || "").toLowerCase().includes(qLower)
  );
}

function toManifestSearchItem(entry: QuickManifestEntry): HeaderSearchItem {
  const tagList = entry.tags
    ? entry.tags
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];
  return {
    url: entry.url,
    title: entry.title || "Untitled",
    type: entry.type || "other",
    sphere: entry.sphere,
    system: entry.system,
    icon: entry.icon,
    subtitle: entry.subtitle,
    tags: tagList,
    tier: entry.tier,
    provenance: entry.provenance,
  };
}

function createVisibilityMemo(): (sys?: string, prov?: string) => boolean {
  const policy = getClientEntryPolicy();
  const cache = new Map<string, boolean>();
  return (sys, prov) => {
    const key = `${sys ?? ""}\0${prov ?? ""}`;
    let allowed = cache.get(key);
    if (allowed === undefined) {
      allowed = policy.isEntryVisible(sys, prov);
      cache.set(key, allowed);
    }
    return allowed;
  };
}

function queryBrowseManifest(
  query: string,
  seenUrls: Set<string>,
  isVisible: (sys?: string, prov?: string) => boolean,
): HeaderSearchItem[] {
  const manifest = getLoadedManifest();
  if (!manifest || manifest.entries.length === 0) return [];
  const qLower = query.toLowerCase();
  const items: HeaderSearchItem[] = [];

  for (const entry of manifest.entries) {
    if (!isVisible(entry.system, entry.provenance)) {
      seenUrls.add(entry.url);
      continue;
    }
    if (matchesManifestEntry(entry, qLower)) {
      items.push(toManifestSearchItem(entry));
      seenUrls.add(entry.url);
    }
  }
  return items;
}

function toPagefindSearchItem(
  r: any,
  config: SearchClientConfig,
): HeaderSearchItem {
  const meta = r.meta || {};
  const type = detectEntryType(meta.type, r.url, config);
  const tags = meta.tags
    ? meta.tags
        .split(",")
        .map((t: string) => t.trim())
        .filter(Boolean)
    : [];
  return {
    url: r.url,
    title: meta.title || "Untitled",
    type,
    sphere: meta.sphere,
    system: meta.system,
    tier: meta.tier,
    tags,
    provenance: meta.provenance,
    icon: meta.icon,
    subtitle: meta.subtitle,
  };
}

async function queryPagefind(
  query: string,
  seenUrls: Set<string>,
  signal: AbortSignal,
  isCurrent: () => boolean,
  config: SearchClientConfig,
  isVisible: (sys?: string, prov?: string) => boolean,
): Promise<{ items: HeaderSearchItem[]; total: number; ok: boolean }> {
  const { client: pf, ok } = await fetchPagefind();
  if (!pf || signal.aborted || !isCurrent()) {
    return { items: [], total: 0, ok };
  }
  const policy = getClientEntryPolicy();
  try {
    const filters = policy.buildSearchFilters() as Record<
      string,
      PagefindFilterValue
    >;
    const search = await pf.search(query, { filters });
    if (signal.aborted || !isCurrent()) {
      return { items: [], total: 0, ok: true };
    }
    const top = search.results.slice(0, 20);
    const rawData = await Promise.all(top.map((r: any) => r.data()));
    if (signal.aborted || !isCurrent()) {
      return { items: [], total: 0, ok: true };
    }
    const items: HeaderSearchItem[] = [];
    let hiddenByPrefs = 0;
    for (const r of rawData) {
      if (r.url.endsWith("#overview") || seenUrls.has(r.url)) continue;
      const item = toPagefindSearchItem(r, config);
      if (!isVisible(item.system, item.provenance)) {
        seenUrls.add(r.url);
        hiddenByPrefs += 1;
        continue;
      }
      items.push(item);
      seenUrls.add(r.url);
    }
    return {
      items,
      total: Math.max(items.length, search.results.length - hiddenByPrefs),
      ok: true,
    };
  } catch {
    return { items: [], total: 0, ok: false };
  }
}

function syncInputActiveDescendant(
  input: HTMLInputElement,
  activeItem?: HTMLAnchorElement | null,
): void {
  if (activeItem?.id) {
    input.setAttribute("aria-activedescendant", activeItem.id);
  } else {
    input.removeAttribute("aria-activedescendant");
  }
}

function clearPanelSelection(
  input: HTMLInputElement,
  resultsDiv: HTMLElement,
): void {
  resultsDiv
    .querySelectorAll<HTMLAnchorElement>(".search-panel-item")
    .forEach((item) => {
      item.classList.remove("is-selected");
      item.setAttribute("aria-selected", "false");
    });
  syncInputActiveDescendant(input, null);
}

function isFocusInsideSearch(
  relatedTarget: EventTarget | null,
  input: HTMLInputElement,
  resultsDiv: HTMLElement,
  iconBtn?: HTMLButtonElement | null,
): boolean {
  if (!(relatedTarget instanceof Node)) return false;
  return (
    input.contains(relatedTarget) ||
    resultsDiv.contains(relatedTarget) ||
    Boolean(iconBtn?.contains(relatedTarget))
  );
}

interface QuickSearchOptions {
  input: HTMLInputElement;
  resultsDiv: HTMLElement;
  iconBtn?: HTMLButtonElement | null;
  signal: AbortSignal;
  config?: SearchClientConfig;
}

export function preloadQuickSearchStyles(): Promise<void> {
  return ensureStylesheet(searchDropdownCssUrl);
}

export function attachQuickSearch({
  input,
  resultsDiv,
  iconBtn,
  signal,
  config: explicitConfig,
}: QuickSearchOptions): void {
  ensureStylesheet(searchDropdownCssUrl);
  ensureNarrowSearchStyles();
  const resolveConfig = () => explicitConfig ?? readSearchConfigFromDom(input);
  const optionIdPrefix = resultsDiv.id || input.id || "qs";
  const sphereIconTemplates: Record<string, string> = Object.create(null);
  for (const template of document.querySelectorAll<HTMLTemplateElement>(
    "template[data-sphere-icon-template]",
  )) {
    const key = template.dataset.sphereIconTemplate ?? "";
    if (key) sphereIconTemplates[key] = template.innerHTML;
  }
  const serialRunner = createSerialTaskRunner();
  let selectedIndex = -1;
  let totalItems = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pointerInResults = false;

  const mergeSphereTemplates = (): Record<string, string> => {
    const manifest = getLoadedManifest();
    const merged: Record<string, string> = Object.create(null);
    if (manifest) {
      Object.assign(merged, manifest.sphereIconTemplates);
    }
    Object.assign(merged, sphereIconTemplates);
    return merged;
  };

  const clearDebounce = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };
  signal.addEventListener("abort", () => {
    serialRunner.invalidate();
    pointerInResults = false;
    clearDebounce();
    setExpanded(false);
  });

  function setExpanded(expanded: boolean) {
    input.setAttribute("aria-expanded", String(expanded));
    if (resultsDiv) resultsDiv.hidden = !expanded;
    if (!expanded) {
      selectedIndex = -1;
      clearPanelSelection(input, resultsDiv);
      return;
    }
    const items = [
      ...resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item"),
    ];
    totalItems = items.length;
    const active = selectedIndex >= 0 ? items[selectedIndex] : undefined;
    syncInputActiveDescendant(input, active);
  }

  function updateSelection(idx: number) {
    const items = [
      ...resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item"),
    ];
    totalItems = items.length;
    if (totalItems === 0) {
      selectedIndex = -1;
      syncInputActiveDescendant(input, null);
      return;
    }
    if (idx < 0) idx = 0;
    if (idx >= totalItems) idx = totalItems - 1;
    selectedIndex = idx;

    let activeItem: HTMLAnchorElement | undefined;
    items.forEach((item, i) => {
      const isSelected = i === selectedIndex;
      item.classList.toggle("is-selected", isSelected);
      item.setAttribute("aria-selected", String(isSelected));
      if (isSelected) {
        activeItem = item;
        item.scrollIntoView({ block: "nearest" });
      }
    });
    syncInputActiveDescendant(input, activeItem);
  }

  function showQuickSearchPanel(html: string, renderedCount: number): void {
    ensureQuickSearchSprites();
    resultsDiv.innerHTML = html;
    totalItems = renderedCount;
    selectedIndex = renderedCount > 0 ? 0 : -1;
    setExpanded(true);
  }

  function showEmptyRecentPanel(preserveSelection = false): boolean {
    if (input.value.trim().length > 0) return false;
    const recentItems = readRecentPages();
    if (recentItems.length === 0) {
      resultsDiv.innerHTML = "";
      totalItems = 0;
      selectedIndex = -1;
      setExpanded(false);
      return false;
    }
    ensureQuickSearchSprites();
    const prevIdx = preserveSelection ? selectedIndex : -1;
    const manifest = getLoadedManifest();
    const { html, totalRendered } = renderRecentResultsPanel(
      recentItems,
      manifest?.classImages ?? {},
      mergeSphereTemplates(),
      optionIdPrefix,
      resolveConfig(),
    );
    resultsDiv.innerHTML = html;
    totalItems = totalRendered;
    selectedIndex = prevIdx >= 0 && prevIdx < totalRendered ? prevIdx : -1;
    setExpanded(true);
    if (selectedIndex >= 0) {
      updateSelection(selectedIndex);
    }
    return true;
  }

  setExpanded(!resultsDiv.hidden);
  if (hasWindowManifestPromise()) {
    void loadBrowseManifest();
  }

  function showLoadingStatus(): void {
    resultsDiv.innerHTML = `<div class="search-panel-empty search-panel-loading" role="status">Searching…</div>`;
    totalItems = 0;
    selectedIndex = -1;
    setExpanded(true);
  }

  function clearResultsPanel(): void {
    resultsDiv.innerHTML = "";
    totalItems = 0;
    selectedIndex = -1;
    setExpanded(false);
  }

  function renderSearchItems(
    query: string,
    searchItems: HeaderSearchItem[],
    totalCount: number,
    config: SearchClientConfig,
  ): void {
    const groups = groupSearchResults(searchItems, query, config);
    const manifest = getLoadedManifest();
    const { html, totalRendered } = renderResultsPanel(
      groups,
      manifest?.classImages ?? {},
      query,
      totalCount,
      mergeSphereTemplates(),
      optionIdPrefix,
      config,
    );
    showQuickSearchPanel(html, totalRendered);
  }

  async function runPagefindFallback(
    query: string,
    serial: number,
    config: SearchClientConfig,
    manifestPromise: Promise<boolean>,
    wasManifestRendered: () => boolean,
    markComplete: () => void,
  ): Promise<void> {
    const isCurrent = () => serialRunner.isLatest(serial);
    const [{ ok: pfInitOk }, manifestOk] = await Promise.all([
      fetchPagefind(),
      manifestPromise,
    ]);
    if (signal.aborted || !isCurrent()) return;

    const isVisible = createVisibilityMemo();
    const seenUrls = new Set<string>();
    const manifestItems = queryBrowseManifest(query, seenUrls, isVisible);
    const pfResponse = pfInitOk
      ? await queryPagefind(
          query,
          seenUrls,
          signal,
          isCurrent,
          config,
          isVisible,
        )
      : { items: [], total: 0, ok: false };
    if (signal.aborted || !isCurrent()) return;

    markComplete();
    const searchItems = [...manifestItems, ...pfResponse.items];
    if (!manifestOk && !pfResponse.ok && searchItems.length === 0) {
      showQuickSearchPanel(renderSearchErrorPanel(query), 0);
      return;
    }

    const totalCount = Math.max(searchItems.length, pfResponse.total);
    if (
      wasManifestRendered() &&
      pfResponse.items.length === 0 &&
      totalCount <= manifestItems.length
    ) {
      return;
    }

    renderSearchItems(query, searchItems, totalCount, config);
  }

  function startQuickSearch(query: string, serial: number): void {
    const config = resolveConfig();
    let manifestRendered = false;
    let pagefindFinished = false;
    let manifestPromise: Promise<boolean>;

    const loadedManifest = getLoadedManifest();
    if (loadedManifest && loadedManifest.entries.length > 0) {
      const isVisible = createVisibilityMemo();
      const manifestItems = queryBrowseManifest(
        query,
        new Set<string>(),
        isVisible,
      );
      if (manifestItems.length > 0) {
        renderSearchItems(query, manifestItems, manifestItems.length, config);
        manifestRendered = true;
      } else {
        showLoadingStatus();
      }
      manifestPromise = Promise.resolve(true);
    } else {
      showLoadingStatus();
      manifestPromise = loadBrowseManifest().then((manifestOk) => {
        if (
          signal.aborted ||
          !serialRunner.isLatest(serial) ||
          pagefindFinished ||
          !manifestOk
        ) {
          return manifestOk;
        }
        const isVisible = createVisibilityMemo();
        const manifestItems = queryBrowseManifest(
          query,
          new Set<string>(),
          isVisible,
        );
        if (manifestItems.length > 0) {
          renderSearchItems(query, manifestItems, manifestItems.length, config);
          manifestRendered = true;
        }
        return manifestOk;
      });
    }

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!signal.aborted && serialRunner.isLatest(serial)) {
        void runPagefindFallback(
          query,
          serial,
          config,
          manifestPromise,
          () => manifestRendered,
          () => {
            pagefindFinished = true;
          },
        );
      }
    }, QUICK_SEARCH_DEBOUNCE_MS);
  }

  iconBtn?.addEventListener(
    "click",
    () => {
      const q = input.value.trim();
      window.location.href =
        q.length >= 2
          ? `${import.meta.env.BASE_URL}search/?q=${encodeURIComponent(q)}`
          : `${import.meta.env.BASE_URL}search/`;
    },
    { signal },
  );

  input.addEventListener(
    "focus",
    () => {
      void fetchPagefind();
      void loadBrowseManifest().then((loaded) => {
        if (
          loaded &&
          !signal.aborted &&
          !resultsDiv.hidden &&
          input.value.trim().length === 0
        ) {
          showEmptyRecentPanel(true);
        }
      });
      const trimmed = input.value.trim();
      if (trimmed.length >= 2) {
        if (
          selectedIndex < 0 &&
          resultsDiv.querySelector(".search-panel-item")
        ) {
          updateSelection(0);
        }
        setExpanded(true);
      } else if (trimmed.length === 0) {
        showEmptyRecentPanel(false);
      }
    },
    { signal },
  );

  input.addEventListener(
    "click",
    () => {
      if (resultsDiv.hidden && input.value.trim().length === 0) {
        showEmptyRecentPanel(false);
      }
    },
    { signal },
  );

  input.addEventListener(
    "spheres:quick-search-open",
    () => {
      const trimmed = input.value.trim();
      if (trimmed.length === 0) {
        showEmptyRecentPanel(false);
      } else if (
        trimmed.length >= 2 &&
        resultsDiv.querySelector(".search-panel-item")
      ) {
        setExpanded(true);
      }
    },
    { signal },
  );

  input.addEventListener(
    "keydown",
    (e) => {
      handleSearchKeydown(
        e,
        input,
        resultsDiv,
        selectedIndex,
        updateSelection,
        setExpanded,
        () => showEmptyRecentPanel(false),
      );
    },
    { signal },
  );

  input.addEventListener(
    "input",
    (e) => {
      const query = (e.target as HTMLInputElement).value.trim();
      const serial = serialRunner.next();
      clearDebounce();
      if (query.length === 0) {
        if (document.activeElement === input) {
          showEmptyRecentPanel(false);
        } else {
          clearResultsPanel();
        }
        return;
      }
      if (query.length < 2) {
        clearResultsPanel();
        return;
      }

      startQuickSearch(query, serial);
    },
    { signal },
  );

  resultsDiv.addEventListener(
    "pointerdown",
    () => {
      pointerInResults = true;
    },
    { signal },
  );
  const clearPointerInResults = () => {
    pointerInResults = false;
  };
  window.addEventListener("pointerup", clearPointerInResults, { signal });
  window.addEventListener("pointercancel", clearPointerInResults, { signal });

  const handleFocusOut = (e: FocusEvent) => {
    if (pointerInResults) return;
    if (!isFocusInsideSearch(e.relatedTarget, input, resultsDiv, iconBtn)) {
      setExpanded(false);
    }
  };
  input.addEventListener("focusout", handleFocusOut, { signal });
  resultsDiv.addEventListener("focusout", handleFocusOut, { signal });

  resultsDiv.addEventListener(
    "mousemove",
    (e) => {
      const item = (e.target as HTMLElement).closest(
        ".search-panel-item",
      ) as HTMLAnchorElement | null;
      if (!item) return;
      const idx = parseInt(item.dataset.idx || "-1", 10);
      if (idx >= 0 && idx !== selectedIndex) {
        updateSelection(idx);
      }
    },
    { signal },
  );

  resultsDiv.addEventListener(
    "click",
    (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-recent-clear]")) {
        e.preventDefault();
        e.stopPropagation();
        clearRecentInStorage();
        resultsDiv.innerHTML = "";
        totalItems = 0;
        selectedIndex = -1;
        setExpanded(false);
        input.focus({ preventScroll: true });
        return;
      }
      const pinBtn = target.closest<HTMLElement>("[data-recent-pin]");
      if (pinBtn) {
        e.preventDefault();
        e.stopPropagation();
        const path = pinBtn.dataset.recentPin;
        if (path) {
          togglePinInStorage(path);
          showEmptyRecentPanel(true);
          input.focus({ preventScroll: true });
        }
      }
    },
    { signal },
  );

  document.addEventListener(
    RECENT_PAGES_CHANGED_EVENT,
    () => {
      if (!resultsDiv.hidden && input.value.trim().length === 0) {
        showEmptyRecentPanel(true);
      }
    },
    { signal },
  );

  document.addEventListener(
    "click",
    (e) => {
      if (
        !input.contains(e.target as Node) &&
        !resultsDiv.contains(e.target as Node)
      ) {
        setExpanded(false);
      }
    },
    { signal },
  );
}

const DEDICATED_PAGE_SEARCH_SELECTORS = [
  "#sp-input",
  "#browse-search",
  ".browse-search-input",
] as const;

function isHiddenByStyle(el: HTMLElement): boolean {
  if (typeof getComputedStyle !== "function") return false;
  const style = getComputedStyle(el);
  return style.display === "none" || style.visibility === "hidden";
}

function isSearchInputVisible(input: HTMLInputElement | null): boolean {
  if (!input?.isConnected || input.disabled) return false;
  if (input.closest("[hidden]") !== null || input.offsetParent === null) {
    return false;
  }
  if (isHiddenByStyle(input)) return false;
  const anchor = input.closest<HTMLElement>(".header-search-anchor");
  return !anchor || !isHiddenByStyle(anchor);
}

function getDedicatedPageSearchInput(): HTMLInputElement | null {
  for (const selector of DEDICATED_PAGE_SEARCH_SELECTORS) {
    const input = document.querySelector<HTMLInputElement>(selector);
    if (isSearchInputVisible(input)) return input;
  }
  return null;
}

function getActiveSearchInput(): HTMLInputElement | null {
  const dedicated = getDedicatedPageSearchInput();
  if (dedicated) return dedicated;

  const heroInput = document.getElementById(
    "hero-search-input",
  ) as HTMLInputElement | null;
  const headerInput = document.getElementById(
    "page-search",
  ) as HTMLInputElement | null;
  const headerAnchor = document.querySelector<HTMLElement>(
    ".header-search-anchor",
  );

  const preferHero =
    heroInput !== null && !headerAnchor?.classList.contains("is-scrolled-in");
  const candidates = preferHero
    ? [heroInput, headerInput]
    : [headerInput, heroInput];
  return (
    candidates.find((candidate) => isSearchInputVisible(candidate)) ?? null
  );
}

function isPrintableSearchKey(event: KeyboardEvent): boolean {
  return (
    event.key.length === 1 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.isComposing &&
    event.key !== " " &&
    event.key !== "/"
  );
}

export function attachHomeTypeToSearch(signal: AbortSignal): void {
  if (typeof window === "undefined") return;
  window.addEventListener(
    "keydown",
    (rawEvent) => {
      const event = rawEvent as KeyboardEvent;
      if (
        event.defaultPrevented ||
        isModalOpen() ||
        !isPrintableSearchKey(event) ||
        isEditableBlocked(event)
      ) {
        return;
      }
      const targetInput = getActiveSearchInput();
      if (!targetInput) return;

      event.preventDefault();
      targetInput.focus();
      const nextValue = targetInput.value + event.key;
      targetInput.value = nextValue;
      targetInput.setSelectionRange?.(nextValue.length, nextValue.length);
      targetInput.dispatchEvent(new Event("input", { bubbles: true }));
    },
    { signal },
  );
}

export function attachGlobalSearchShortcut(signal: AbortSignal): void {
  bindGlobalSearchShortcut({
    signal,
    getTargetInput: getActiveSearchInput,
    onFocus(targetInput) {
      targetInput.dispatchEvent(new CustomEvent("spheres:quick-search-open"));
    },
  });
}
