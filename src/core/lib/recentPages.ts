// Local-only Recent & Pinned page persistence and viewport-responsive slicing.
// Zero external requests, zero analytics; stores only page path/title/system/kind/pin in localStorage.

import {
  getSearchClientConfig,
  resolveSearchClientConfig,
  type SearchClientConfig,
} from "@/core/contracts/searchRegistry";

export const RECENT_PAGES_STORAGE_KEY = "spheres-wiki-recent-pages";
export const RECENT_PAGES_CHANGED_EVENT = "spheres:recent-pages-changed";
export const MAX_RECENT_PAGES = 12;

export interface RecentPageItem {
  path: string;
  title: string;
  system?: string;
  cssKey?: string;
  kind?: string;
  pinned: boolean;
  visitedAt: number;
}

interface RecentPageVisitInput {
  path: string;
  title: string;
  system?: string;
  cssKey?: string;
  kind?: string;
  visitedAt?: number;
}

const EXCLUDED_RELATIVE_PATHS = new Set([
  "/",
  "/search/",
  "/404/",
  "/404.html",
  "/import-queue/",
]);

const KIND_DISPLAY_FALLBACKS: Readonly<Record<string, string>> = {
  hub: "Index",
  system: "System",
  tag: "Tag",
  "magic-item": "Magic Item",
  "class-trait": "Trait",
};

/**
 * Normalizes a pathname by stripping query/hash fragments, collapsing duplicate
 * slashes, and enforcing a trailing slash for directory routes.
 */
export function normalizeRecentPath(rawPath: string): string {
  const trimmed = rawPath.trim().split(/[?#]/)[0] ?? "";
  if (!trimmed) return "/";
  const collapsed = `/${trimmed.replace(/^\/+/, "").replace(/\/{2,}/g, "/")}`;
  if (collapsed === "/" || collapsed.endsWith("/")) return collapsed;
  if (/\.[a-z0-9]{1,8}$/i.test(collapsed)) return collapsed;
  return `${collapsed}/`;
}

function stripBasePath(path: string, baseUrl: string): string {
  const normalizedBase = normalizeRecentPath(baseUrl || "/");
  if (normalizedBase === "/") return path;
  if (path === normalizedBase) return "/";
  if (path.startsWith(normalizedBase)) {
    return `/${path.slice(normalizedBase.length)}`;
  }
  return path;
}

/**
 * Returns false for home, search, 404, import queue, and internal tab fragments
 * so Quick-Jump only tracks actual content and hub destinations.
 */
export function isTrackableRecentPath(rawPath: string, baseUrl = "/"): boolean {
  const normalized = normalizeRecentPath(rawPath);
  const rel = stripBasePath(normalized, baseUrl);
  if (EXCLUDED_RELATIVE_PATHS.has(rel)) return false;
  if (rel.includes("/casting-traditions/tabs/")) return false;
  return true;
}

/**
 * Sorts pinned items first, then most recently visited items descending.
 */
function sortRecentPages(items: readonly RecentPageItem[]): RecentPageItem[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (b.visitedAt !== a.visitedAt) return b.visitedAt - a.visitedAt;
    return a.path.localeCompare(b.path);
  });
}

/**
 * Records or refreshes a visited page, deduplicating by normalized path,
 * preserving existing pin state, keeping pinned items first, and capping at `maxItems`.
 */
export function addVisit(
  items: readonly RecentPageItem[],
  visit: RecentPageVisitInput,
  maxItems = MAX_RECENT_PAGES,
): RecentPageItem[] {
  const normalizedPath = normalizeRecentPath(visit.path);
  const cleanTitle = visit.title.trim();
  if (!cleanTitle || maxItems <= 0) return [...items];

  const existing = items.find(
    (item) => normalizeRecentPath(item.path) === normalizedPath,
  );
  const visitedAt =
    typeof visit.visitedAt === "number" && Number.isFinite(visit.visitedAt)
      ? visit.visitedAt
      : Date.now();

  const updated: RecentPageItem = {
    path: normalizedPath,
    title: cleanTitle,
    pinned: existing?.pinned ?? false,
    visitedAt,
    ...(visit.system ? { system: visit.system } : {}),
    ...(visit.cssKey ? { cssKey: visit.cssKey } : {}),
    ...(visit.kind ? { kind: visit.kind } : {}),
  };

  const remaining = items.filter(
    (item) => normalizeRecentPath(item.path) !== normalizedPath,
  );
  return sortRecentPages([updated, ...remaining]).slice(0, maxItems);
}

/**
 * Toggles the pinned flag for `targetPath` and re-sorts pinned-first.
 */
export function togglePin(
  items: readonly RecentPageItem[],
  targetPath: string,
): RecentPageItem[] {
  const normalizedTarget = normalizeRecentPath(targetPath);
  let changed = false;
  const next = items.map((item) => {
    if (normalizeRecentPath(item.path) !== normalizedTarget) return item;
    changed = true;
    return { ...item, pinned: !item.pinned };
  });
  return changed ? sortRecentPages(next) : [...items];
}

/**
 * Clears recent pages (and pinned items unless `keepPinned` is true).
 */
export function clearRecent(
  items: readonly RecentPageItem[] = [],
  options: { keepPinned?: boolean } = {},
): RecentPageItem[] {
  if (options.keepPinned) {
    return sortRecentPages(items.filter((item) => item.pinned));
  }
  return [];
}

/**
 * Returns the maximum number of Quick-Jump strip chips to display for `viewportWidth`:
 * 6 on wide desktop (>= 1024px), 4 on tablet/medium (>= 640px), 2 on mobile (< 640px).
 */
export function getMaxVisibleRecentPages(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return 2;
  if (viewportWidth >= 1024) return 6;
  if (viewportWidth >= 640) return 4;
  return 2;
}

/**
 * Returns the visible slice of recent/pinned pages up to viewport capacity N.
 * Returns `[]` when 0 pages visited, or `m` items when `0 < m < N`.
 */
export function getVisibleRecentPages(
  items: readonly RecentPageItem[],
  viewportWidth: number,
): RecentPageItem[] {
  if (items.length === 0) return [];
  const limit = getMaxVisibleRecentPages(viewportWidth);
  return sortRecentPages(items).slice(0, limit);
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function sanitizeStoredItem(raw: unknown): RecentPageItem | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.path !== "string" ||
    typeof candidate.title !== "string"
  ) {
    return null;
  }
  const title = candidate.title.trim();
  if (!title) return null;
  const path = normalizeRecentPath(candidate.path);
  const visitedAt =
    typeof candidate.visitedAt === "number" &&
    Number.isFinite(candidate.visitedAt)
      ? candidate.visitedAt
      : 0;
  return {
    path,
    title,
    pinned: candidate.pinned === true,
    visitedAt,
    ...(typeof candidate.system === "string" && candidate.system
      ? { system: candidate.system }
      : {}),
    ...(typeof candidate.cssKey === "string" && candidate.cssKey
      ? { cssKey: candidate.cssKey }
      : {}),
    ...(typeof candidate.kind === "string" && candidate.kind
      ? { kind: candidate.kind }
      : {}),
  };
}

/**
 * Reads and validates persisted recent/pinned pages from localStorage.
 */
export function readRecentPages(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): RecentPageItem[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_PAGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deduped = new Map<string, RecentPageItem>();
    for (const entry of parsed) {
      const sanitized = sanitizeStoredItem(entry);
      if (sanitized && !deduped.has(sanitized.path)) {
        deduped.set(sanitized.path, sanitized);
      }
    }
    return sortRecentPages([...deduped.values()]).slice(0, MAX_RECENT_PAGES);
  } catch {
    return [];
  }
}

function notifyRecentPagesChanged(): void {
  if (typeof document === "undefined") return;
  document.dispatchEvent(new CustomEvent(RECENT_PAGES_CHANGED_EVENT));
}

/**
 * Writes recent/pinned pages to localStorage (or removes the key when empty)
 * and broadcasts `spheres:recent-pages-changed`.
 */
export function writeRecentPages(
  items: readonly RecentPageItem[],
  storage: Pick<Storage, "setItem" | "removeItem"> | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    if (items.length === 0) {
      storage.removeItem(RECENT_PAGES_STORAGE_KEY);
    } else {
      storage.setItem(
        RECENT_PAGES_STORAGE_KEY,
        JSON.stringify(items.slice(0, MAX_RECENT_PAGES)),
      );
    }
    notifyRecentPagesChanged();
  } catch {
    // Ignore storage quota or private-browsing write errors.
  }
}

export function recordVisitInStorage(
  visit: RecentPageVisitInput,
  storage: Storage | null = defaultStorage(),
): RecentPageItem[] {
  const next = addVisit(readRecentPages(storage), visit);
  writeRecentPages(next, storage);
  return next;
}

export function togglePinInStorage(
  targetPath: string,
  storage: Storage | null = defaultStorage(),
): RecentPageItem[] {
  const next = togglePin(readRecentPages(storage), targetPath);
  writeRecentPages(next, storage);
  return next;
}

export function clearRecentInStorage(
  storage: Storage | null = defaultStorage(),
  options: { keepPinned?: boolean } = {},
): RecentPageItem[] {
  const next = clearRecent(readRecentPages(storage), options);
  writeRecentPages(next, storage);
  return next;
}

function readDomPagefindMeta(doc: Document): Record<string, string> {
  const meta: Record<string, string> = {};
  doc.querySelectorAll<HTMLElement>("[data-pagefind-meta]").forEach((el) => {
    const raw = el.getAttribute("data-pagefind-meta") ?? "";
    const colonIdx = raw.indexOf(":");
    if (colonIdx <= 0) return;
    const key = raw.slice(0, colonIdx).trim();
    const val = raw.slice(colonIdx + 1).trim();
    if (key && val && !(key in meta)) {
      meta[key] = val;
    }
  });
  return meta;
}

function inferHubKindFromPath(
  relPath: string,
  config: SearchClientConfig,
): string | undefined {
  const segments = relPath.split("/").filter(Boolean);
  if (segments.length === 1 && Object.hasOwn(config.systems, segments[0])) {
    return "system";
  }
  if (segments[0] === "tags" && segments.length >= 2) {
    return "tag";
  }
  if (
    segments.length === 1 &&
    [
      "feats",
      "magic-items",
      "archetypes",
      "prestige-classes",
      "tags",
      "pages",
      "store",
      "recent-changes",
    ].includes(segments[0])
  ) {
    return "hub";
  }
  return undefined;
}

function extractHeadingTitle(doc: Document): string {
  const heading = doc.querySelector<HTMLElement>(
    ".content-area h1.page-title, main h1",
  );
  const headingText = heading?.textContent?.replace(/\s+/g, " ").trim();
  if (headingText) return headingText;
  const docTitle = doc.title?.split(" — ")[0]?.trim() ?? "";
  return docTitle;
}

function resolveSystemFromDom(
  doc: Document,
  config: SearchClientConfig,
): { system?: string; cssKey?: string } {
  const contentArea = doc.querySelector<HTMLElement>(
    ".content-area[data-system]",
  );
  const rawSystem = contentArea?.dataset.system?.trim();
  if (!rawSystem) return {};
  const sysMeta = config.systems[rawSystem];
  return {
    system: rawSystem,
    cssKey: sysMeta?.cssKey ?? rawSystem,
  };
}

/**
 * Extracts normalized visit metadata from the active DOM when on a trackable
 * content or hub page, or returns `null` if the route should be skipped.
 */
export function extractPageVisitMetadata(
  doc: Document = document,
  pathname: string = typeof location !== "undefined" ? location.pathname : "/",
  config: SearchClientConfig = getSearchClientConfig(),
  baseUrl: string = import.meta.env?.BASE_URL ?? "/",
): RecentPageVisitInput | null {
  if (!isTrackableRecentPath(pathname, baseUrl)) return null;
  if (doc.querySelector('meta[name="robots"][content*="noindex"]')) return null;

  const meta = readDomPagefindMeta(doc);
  const title = meta.title || extractHeadingTitle(doc);
  if (!title) return null;

  const normalizedPath = normalizeRecentPath(pathname);
  const relPath = stripBasePath(normalizedPath, baseUrl);
  const { system, cssKey } = resolveSystemFromDom(doc, config);
  const kind = meta.type || inferHubKindFromPath(relPath, config);

  return {
    path: normalizedPath,
    title,
    ...(system ? { system } : {}),
    ...(cssKey ? { cssKey } : {}),
    ...(kind ? { kind } : {}),
  };
}

/**
 * Records the current page visit in localStorage if it is a trackable page.
 */
export function recordCurrentPageVisit(
  config?: SearchClientConfig,
): RecentPageItem[] | null {
  if (typeof document === "undefined" || typeof location === "undefined") {
    return null;
  }
  const resolvedConfig = config ?? resolveSearchClientConfig();
  const visit = extractPageVisitMetadata(
    document,
    location.pathname,
    resolvedConfig,
  );
  if (!visit) return null;
  return recordVisitInStorage(visit);
}

/**
 * Formats a human-readable short kind label (e.g. "Sphere", "Class", "Index").
 */
export function formatRecentKindLabel(
  kind: string | undefined,
  config: SearchClientConfig = getSearchClientConfig(),
): string {
  if (!kind) return "";
  const configured = config.kindLabels[kind];
  if (configured) return configured;
  if (KIND_DISPLAY_FALLBACKS[kind]) return KIND_DISPLAY_FALLBACKS[kind];
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}
