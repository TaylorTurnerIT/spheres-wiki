import { readPreferences } from "@/spheres/lib/contentPreferences";

export type QueueItemStatus = "pending" | "needs-review" | "validated";
export type QueueChangeType = "new" | "updated";

export interface QueueItemMetrics {
  recall: number;
  changedNumbers: string[];
  changedNegations: string[];
  warnings: string[];
  quarantinedCount: number;
}

export interface ImportQueueManifestItem {
  slug: string;
  title: string;
  category: string;
  system: string | null;
  edition: string | null;
  bookSlug: string | null;
  bookTitle: string | null;
  changeType: QueueChangeType;
  status: QueueItemStatus;
  queuedAt: string | null;
  archiveSha: string | null;
  wikidotUrl: string;
  liveHref: string | null;
  entryCount: number;
  summary: string;
  metrics: QueueItemMetrics;
  reviewNotes: string | null;
  reviewedAt: string | null;
}

export interface ImportQueueManifest {
  schemaVersion: number;
  generatedAt: string;
  queueSha: string | null;
  count: number;
  counts: {
    pending: number;
    needsReview: number;
    validated: number;
  };
  items: ImportQueueManifestItem[];
}

export const UNVERIFIED_IMPORTS_CHANGED_EVENT =
  "spheres:unverified-imports-changed";

const BANNER_ID = "unverified-import-update-banner";
const ACTIVE_STATUSES = new Set<string>(["pending", "needs-review"]);

let manifestCache: Promise<ImportQueueManifest | null> | null = null;
let manifestUrlCache: string | null = null;
let navGeneration = 0;

/** Mirror the opt-in Unverified Imports toggle onto the root HTML element. */
export function syncUnverifiedImportsAttribute(enabled: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (enabled) {
    root.dataset.unverifiedImports = "on";
  } else {
    delete root.dataset.unverifiedImports;
  }
}

/** Notify header nav and queue views that the Unverified Imports setting changed. */
export function dispatchUnverifiedImportsChanged(enabled: boolean): void {
  if (typeof document === "undefined") return;
  document.dispatchEvent(
    new CustomEvent(UNVERIFIED_IMPORTS_CHANGED_EVENT, {
      detail: { enabled },
    }),
  );
}

/** Normalize a pathname for trailing-slash-insensitive route comparisons. */
function normalizePathname(pathname: string): string {
  const clean = String(pathname ?? "").replace(/\/+$/, "");
  return clean || "/";
}

/** Prepend a non-root base prefix to a root-relative path if not already present. */
export function resolveBaseHref(href: string, basePrefix: string): string {
  const cleanBase = basePrefix.replace(/\/+$/, "");
  if (!cleanBase) return href;
  if (href === cleanBase || href.startsWith(`${cleanBase}/`)) return href;
  return `${cleanBase}${href.startsWith("/") ? href : `/${href}`}`;
}

/** Clear the cached import-queue manifest and invalidate in-flight nav updates (used in tests). */
export function resetImportQueueNavCache(): void {
  manifestCache = null;
  manifestUrlCache = null;
  navGeneration += 1;
}

function hideCountBadge(countEl: HTMLElement | null): void {
  if (!countEl) return;
  countEl.textContent = "";
  countEl.hidden = true;
}

function removeUpdateBanner(): void {
  document.getElementById(BANNER_ID)?.remove();
}

function fetchManifestCached(
  manifestUrl: string,
): Promise<ImportQueueManifest | null> {
  if (typeof fetch !== "function") return Promise.resolve(null);
  if (manifestCache && manifestUrlCache === manifestUrl) {
    return manifestCache;
  }
  manifestUrlCache = manifestUrl;
  manifestCache = fetch(manifestUrl, { credentials: "same-origin" })
    .then(async (res) => {
      if (!res.ok) return null;
      return (await res.json()) as ImportQueueManifest;
    })
    .catch(() => {
      if (manifestUrlCache === manifestUrl) {
        manifestCache = null;
        manifestUrlCache = null;
      }
      return null;
    });
  return manifestCache;
}

function findMatchingManifestItem(
  manifest: ImportQueueManifest,
  currentPath: string,
  basePrefix: string,
): ImportQueueManifestItem | undefined {
  return (manifest.items ?? []).find((item) => {
    if (!item.liveHref) return false;
    if (item.status && !ACTIVE_STATUSES.has(item.status)) return false;
    const itemPath = normalizePathname(
      resolveBaseHref(item.liveHref, basePrefix),
    );
    return itemPath === currentPath;
  });
}

function upsertUpdateBanner(previewHref: string): void {
  const contentArea = document.querySelector<HTMLElement>(".content-area");
  if (!contentArea) return;

  let banner = document.getElementById(BANNER_ID);
  if (!banner) {
    banner = document.createElement("div");
    banner.id = BANNER_ID;
    banner.className = "unverified-import-banner";
    banner.setAttribute("role", "status");

    const breadcrumb = contentArea.querySelector(".breadcrumb");
    if (breadcrumb && breadcrumb.parentElement === contentArea) {
      breadcrumb.after(banner);
    } else {
      contentArea.prepend(banner);
    }
  }

  const text = document.createElement("span");
  text.textContent =
    "An unverified auto-imported update for this page is awaiting LLM verification.";

  const link = document.createElement("a");
  link.href = previewHref;
  link.textContent = "Preview in Import Queue";

  banner.replaceChildren(text, link);
}

function applyManifestToNavAndPage(
  manifest: ImportQueueManifest | null,
  countEl: HTMLElement | null,
  queueHref: string,
): void {
  if (!manifest) {
    hideCountBadge(countEl);
    removeUpdateBanner();
    return;
  }

  if (countEl) {
    const count = typeof manifest.count === "number" ? manifest.count : 0;
    if (count > 0) {
      countEl.textContent = String(count);
      countEl.hidden = false;
    } else {
      hideCountBadge(countEl);
    }
  }

  const currentPath = normalizePathname(window.location.pathname);
  const queuePath = normalizePathname(queueHref);
  if (currentPath === queuePath) {
    removeUpdateBanner();
    return;
  }

  const basePrefix = queuePath.replace(/\/import-queue$/, "");
  const match = findMatchingManifestItem(manifest, currentPath, basePrefix);
  if (!match) {
    removeUpdateBanner();
    return;
  }

  upsertUpdateBanner(`${queueHref}?slug=${encodeURIComponent(match.slug)}`);
}

/** Sync the header Import Queue link, count badge, and current-page pending banner. */
async function syncImportQueueNav(): Promise<void> {
  navGeneration += 1;
  const gen = navGeneration;

  const enabled = readPreferences().showUnverifiedImports;
  syncUnverifiedImportsAttribute(enabled);

  const navLink = document.querySelector<HTMLAnchorElement>(
    "[data-unverified-imports-nav]",
  );
  const countEl = document.querySelector<HTMLElement>(
    "[data-unverified-imports-count]",
  );
  if (navLink) navLink.hidden = !enabled;

  if (!enabled) {
    hideCountBadge(countEl);
    removeUpdateBanner();
    return;
  }

  const manifestUrl = navLink?.dataset.importQueueManifest;
  const queueHref =
    navLink?.dataset.importQueueHref ??
    navLink?.getAttribute("href") ??
    "/import-queue/";
  if (!manifestUrl) return;

  const manifest = await fetchManifestCached(manifestUrl);
  if (gen !== navGeneration || !readPreferences().showUnverifiedImports) {
    return;
  }

  applyManifestToNavAndPage(manifest, countEl, queueHref);
}

/** Bind Unverified Imports header/banner sync and return a cleanup callback. */
export function initImportQueueNav(): () => void {
  const controller = new AbortController();
  document.addEventListener(
    UNVERIFIED_IMPORTS_CHANGED_EVENT,
    () => {
      void syncImportQueueNav();
    },
    { signal: controller.signal },
  );
  void syncImportQueueNav();
  return () => {
    navGeneration += 1;
    controller.abort();
  };
}
