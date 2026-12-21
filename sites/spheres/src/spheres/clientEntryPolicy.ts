// Browser-side `ClientEntryPolicy` implementation for Spheres Wiki.
// Registered once by `SpheresWikiPage.astro` so core & PF1e client modules
// never import `contentPreferences` or `preferencesDomClient` directly.
import {
  type ClientEntryPolicy,
  registerClientEntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import {
  buildPagefindPreferenceFilters,
  type ContentPreferences,
  hasActivePreferenceExclusions,
  isEntryVisibleForPreferences,
  readPreferences,
} from "@/spheres/lib/contentPreferences";
import { applyDomPreferenceFilters } from "@/spheres/lib/preferencesDomClient";

const CONTENT_ONLY_PREF_OPTIONS = { includeUiCookie: false } as const;

let cachedPreferences: ContentPreferences | null = null;
let listenersBound = false;

function invalidatePreferencesCache(): void {
  cachedPreferences = null;
}

function getBrowserStorage(): Storage | undefined {
  try {
    return typeof window !== "undefined" ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function getCachedPreferences(): ContentPreferences {
  if (cachedPreferences === null) {
    cachedPreferences = readPreferences(
      getBrowserStorage(),
      CONTENT_ONLY_PREF_OPTIONS,
    );
  }
  return cachedPreferences;
}

function bindCacheInvalidationListeners(): void {
  if (listenersBound) return;
  if (typeof document === "undefined" && typeof window === "undefined") return;
  listenersBound = true;

  if (typeof document !== "undefined") {
    document.addEventListener(
      "spheres:preferences-applied",
      invalidatePreferencesCache,
    );
    document.addEventListener(
      "spheres:unverified-imports-changed",
      invalidatePreferencesCache,
    );
    document.addEventListener("astro:before-swap", invalidatePreferencesCache);
    document.addEventListener("astro:page-load", invalidatePreferencesCache);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith("pref:")) {
        invalidatePreferencesCache();
      }
    });
  }
}

const spheresClientEntryPolicy: ClientEntryPolicy = {
  isEntryVisible(system?: string, provenance?: string): boolean {
    return isEntryVisibleForPreferences(
      system,
      provenance,
      getCachedPreferences(),
    );
  },
  hasActiveContentFilters(): boolean {
    return hasActivePreferenceExclusions(getCachedPreferences());
  },
  buildSearchFilters(): Record<string, unknown> {
    return buildPagefindPreferenceFilters(getCachedPreferences());
  },
  applyDomFilters(_root?: ParentNode, options?: { notify?: boolean }): void {
    invalidatePreferencesCache();
    applyDomPreferenceFilters(getCachedPreferences(), options);
  },
  onPreferencesApplied(listener: () => void): () => void {
    if (typeof document === "undefined") return () => {};
    document.addEventListener("spheres:preferences-applied", listener);
    return () => {
      document.removeEventListener("spheres:preferences-applied", listener);
    };
  },
};

export function initSpheresClientEntryPolicy(): void {
  invalidatePreferencesCache();
  bindCacheInvalidationListeners();
  registerClientEntryPolicy(spheresClientEntryPolicy);
}
