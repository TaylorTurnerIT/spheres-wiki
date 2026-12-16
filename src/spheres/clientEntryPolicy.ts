// Browser-side `ClientEntryPolicy` implementation for Spheres Wiki.
// Registered once by `SpheresWikiPage.astro` so core & PF1e client modules
// never import `contentPreferences` or `preferencesDomClient` directly.
import {
  type ClientEntryPolicy,
  registerClientEntryPolicy,
} from "@/core/contracts/entryPolicy";
import {
  buildPagefindPreferenceFilters,
  hasActivePreferenceExclusions,
  isEntryVisibleForPreferences,
  readPreferences,
} from "@/spheres/lib/contentPreferences";
import { applyDomPreferenceFilters } from "@/spheres/lib/preferencesDomClient";

const spheresClientEntryPolicy: ClientEntryPolicy = {
  isEntryVisible(system?: string, provenance?: string): boolean {
    return isEntryVisibleForPreferences(system, provenance, readPreferences());
  },
  hasActiveContentFilters(): boolean {
    return hasActivePreferenceExclusions(readPreferences());
  },
  buildSearchFilters(): Record<string, unknown> {
    return buildPagefindPreferenceFilters(readPreferences());
  },
  applyDomFilters(_root?: ParentNode, options?: { notify?: boolean }): void {
    applyDomPreferenceFilters(undefined, options);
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
  registerClientEntryPolicy(spheresClientEntryPolicy);
}
