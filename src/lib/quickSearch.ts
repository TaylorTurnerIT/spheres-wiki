// src/lib/quickSearch.ts
// Unified quick-search client logic powering both header and hero search bars.
// Features categorized results, 32px icon/avatar alignment, relevance scoring,
// full keyboard navigation, and global '/' shortcut.

import {
  type ContentPreferences,
  isEntryVisibleForPreferences,
  readPreferences,
} from "@/lib/contentPreferences";
import {
  detectEntryType,
  groupSearchResults,
  type HeaderSearchItem,
  renderResultsPanel,
} from "@/lib/headerSearchClient";

const classImages = import.meta.glob<{ default: { src: string } }>(
  "../assets/class-images/*.png",
  { eager: true },
);
const classImageMap: Record<string, string> = Object.fromEntries(
  Object.entries(classImages).map(([p, mod]) => [
    p.split("/").pop()?.split(".")[0] ?? "",
    mod.default.src,
  ]),
);

let pagefind: any;
let pagefindReady = false;
let browseManifest: any[] = [];
let browseManifestPromise: Promise<void> | null = null;
let searchSerial = 0;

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

async function getPagefind(): Promise<any> {
  if (pagefind) return pagefind;
  try {
    pagefind = await import(
      /* @vite-ignore */ `${import.meta.env.BASE_URL}pagefind/pagefind.js`
    );
    await pagefind.options({ excerptLength: 20 });
    await pagefind.init();
    return pagefind;
  } catch {
    return null;
  } finally {
    pagefindReady = true;
  }
}

async function loadBrowseManifest(): Promise<void> {
  if (browseManifest.length > 0) return;
  if (!browseManifestPromise) {
    browseManifestPromise = fetch(`${import.meta.env.BASE_URL}search/data.json`)
      .then((r) => {
        if (!r.ok) {
          throw new Error(`Search manifest request failed: ${r.status}`);
        }
        return r.json();
      })
      .then((entries: any[]) => {
        if (Array.isArray(entries)) {
          browseManifest = entries;
        }
      })
      .catch(() => {
        browseManifestPromise = null;
      });
  }
  await browseManifestPromise;
}

// fallow-ignore-next-line complexity
function handleSearchKeydown(
  e: KeyboardEvent,
  input: HTMLInputElement,
  resultsDiv: HTMLElement,
  selectedIndex: number,
  updateSelection: (idx: number) => void,
  setExpanded: (expanded: boolean) => void,
): void {
  if (e.key === "Escape") {
    setExpanded(false);
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (resultsDiv.hidden) {
      setExpanded(true);
    } else {
      updateSelection(selectedIndex + 1);
    }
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
    const items = [
      ...resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item"),
    ];
    if (selectedIndex >= 0 && items[selectedIndex]) {
      window.location.href = items[selectedIndex].href;
      return;
    }
    const q = input.value.trim();
    if (q.length >= 2) {
      window.location.href = `${import.meta.env.BASE_URL}search/?q=${encodeURIComponent(q)}`;
    }
  }
}

function matchesManifestEntry(entry: any, qLower: string): boolean {
  return (
    (entry.title || "").toLowerCase().includes(qLower) ||
    (entry.sphere || "").toLowerCase().includes(qLower) ||
    (entry.subtitle || "").toLowerCase().includes(qLower) ||
    (entry.tags || "").toLowerCase().includes(qLower)
  );
}

function toManifestSearchItem(entry: any): HeaderSearchItem {
  const tagList = entry.tags
    ? entry.tags
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];
  return {
    url: entry.url,
    title: entry.title,
    type: entry.type,
    sphere: entry.sphere,
    system: entry.system,
    icon: entry.icon,
    subtitle: entry.subtitle,
    tags: tagList,
    tier: entry.tier,
    provenance: entry.provenance,
  };
}

// fallow-ignore-next-line complexity
function queryBrowseManifest(
  query: string,
  seenUrls: Set<string>,
  prefs: ContentPreferences,
): HeaderSearchItem[] {
  if (browseManifest.length === 0) return [];
  const qLower = query.toLowerCase();
  const items: HeaderSearchItem[] = [];

  for (const entry of browseManifest) {
    if (!isEntryVisibleForPreferences(entry.system, entry.provenance, prefs)) {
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

// fallow-ignore-next-line complexity
function toPagefindSearchItem(r: any): HeaderSearchItem {
  const meta = r.meta || {};
  const type = detectEntryType(meta.type, r.url);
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

// fallow-ignore-next-line complexity
async function queryPagefind(
  query: string,
  seenUrls: Set<string>,
  signal: AbortSignal,
  serial: number,
  prefs: ContentPreferences,
): Promise<{ items: HeaderSearchItem[]; total: number }> {
  const pf = await getPagefind();
  if (!pf || signal.aborted || serial !== searchSerial) {
    return { items: [], total: 0 };
  }
  try {
    const search = await pf.search(query);
    if (signal.aborted || serial !== searchSerial) {
      return { items: [], total: 0 };
    }
    const top = search.results.slice(0, 20);
    const rawData = await Promise.all(top.map((r: any) => r.data()));
    if (signal.aborted || serial !== searchSerial) {
      return { items: [], total: 0 };
    }
    const items: HeaderSearchItem[] = [];
    let hiddenByPrefs = 0;
    for (const r of rawData) {
      if (r.url.endsWith("#overview") || seenUrls.has(r.url)) continue;
      const item = toPagefindSearchItem(r);
      if (!isEntryVisibleForPreferences(item.system, item.provenance, prefs)) {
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
    };
  } catch {
    return { items: [], total: 0 };
  }
}

export interface QuickSearchOptions {
  input: HTMLInputElement;
  resultsDiv: HTMLElement;
  iconBtn?: HTMLButtonElement | null;
  signal: AbortSignal;
}

// fallow-ignore-next-line complexity
export function attachQuickSearch({
  input,
  resultsDiv,
  iconBtn,
  signal,
}: QuickSearchOptions): void {
  ensureNarrowSearchStyles();
  const sphereIconTemplates = Object.fromEntries(
    [
      ...document.querySelectorAll<HTMLTemplateElement>(
        "template[data-sphere-icon-template]",
      ),
    ].map((template) => [
      template.dataset.sphereIconTemplate ?? "",
      template.innerHTML,
    ]),
  );
  let selectedIndex = -1;
  let totalItems = 0;

  function setExpanded(expanded: boolean) {
    input.setAttribute("aria-expanded", String(expanded));
    if (resultsDiv) resultsDiv.hidden = !expanded;
    if (!expanded) {
      selectedIndex = -1;
    }
  }

  function updateSelection(idx: number) {
    const items = [
      ...resultsDiv.querySelectorAll<HTMLAnchorElement>(".search-panel-item"),
    ];
    totalItems = items.length;
    if (totalItems === 0) {
      selectedIndex = -1;
      return;
    }
    if (idx < 0) idx = 0;
    if (idx >= totalItems) idx = totalItems - 1;
    selectedIndex = idx;

    items.forEach((item, i) => {
      const isSelected = i === selectedIndex;
      item.classList.toggle("is-selected", isSelected);
      item.setAttribute("aria-selected", String(isSelected));
      if (isSelected) {
        item.scrollIntoView({ block: "nearest" });
      }
    });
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
      void getPagefind();
      void loadBrowseManifest();
      if (input.value.trim().length >= 2) {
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
      );
    },
    { signal },
  );

  input.addEventListener(
    "input",
    async (e) => {
      const query = (e.target as HTMLInputElement).value.trim();
      const serial = ++searchSerial;
      if (query.length < 2) {
        resultsDiv.innerHTML = "";
        totalItems = 0;
        selectedIndex = -1;
        setExpanded(false);
        return;
      }

      if (!pagefindReady || browseManifest.length === 0) {
        resultsDiv.innerHTML = `<div class="search-panel-empty search-panel-loading" role="status">Searching…</div>`;
        totalItems = 0;
        selectedIndex = -1;
        setExpanded(true);
      }

      await Promise.all([getPagefind(), loadBrowseManifest()]);
      if (signal.aborted || serial !== searchSerial) return;

      const prefs = readPreferences();
      const seenUrls = new Set<string>();
      const manifestItems = queryBrowseManifest(query, seenUrls, prefs);
      const { items: pfItems, total: totalPfMatches } = await queryPagefind(
        query,
        seenUrls,
        signal,
        serial,
        prefs,
      );
      if (signal.aborted || serial !== searchSerial) return;

      const searchItems = [...manifestItems, ...pfItems];
      const groups = groupSearchResults(searchItems, query);
      const totalCount = Math.max(searchItems.length, totalPfMatches);
      const { html, totalRendered } = renderResultsPanel(
        groups,
        classImageMap,
        query,
        totalCount,
        sphereIconTemplates,
      );

      resultsDiv.innerHTML = html;
      totalItems = totalRendered;
      selectedIndex = totalRendered > 0 ? 0 : -1;
      setExpanded(true);
    },
    { signal },
  );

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

function isEditableTarget(target: HTMLElement | null): boolean {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

const DEDICATED_PAGE_SEARCH_SELECTORS = [
  "#sp-input",
  "#browse-search",
  ".browse-search-input",
  "#pages-search-input",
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

function isPrintableSearchKey(e: KeyboardEvent): boolean {
  return (
    e.key.length === 1 &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.isComposing &&
    e.key !== " " &&
    e.key !== "/"
  );
}

function isPlainSlashKey(e: KeyboardEvent): boolean {
  return e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
}

function isGlobalShortcutBlocked(e: KeyboardEvent): boolean {
  if (e.defaultPrevented) return true;
  if (document.querySelector('[aria-modal="true"]') !== null) return true;
  return (
    isEditableTarget(e.target as HTMLElement | null) ||
    isEditableTarget(document.activeElement as HTMLElement | null)
  );
}

export function attachHomeTypeToSearch(signal: AbortSignal): void {
  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (!isPrintableSearchKey(e) || isGlobalShortcutBlocked(e)) return;

      const targetInput = getActiveSearchInput();
      if (!targetInput) return;

      e.preventDefault();
      targetInput.focus();
      const nextValue = targetInput.value + e.key;
      targetInput.value = nextValue;
      targetInput.setSelectionRange?.(nextValue.length, nextValue.length);
      targetInput.dispatchEvent(new Event("input", { bubbles: true }));
    },
    { signal },
  );
}

export function attachGlobalSearchShortcut(signal: AbortSignal): void {
  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (!isPlainSlashKey(e) || isGlobalShortcutBlocked(e)) return;
      const targetInput = getActiveSearchInput();
      if (!targetInput) return;
      e.preventDefault();
      targetInput.focus();
      targetInput.select();
    },
    { signal },
  );
}
