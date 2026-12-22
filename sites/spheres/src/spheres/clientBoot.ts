// Browser shell boot for Spheres Wiki layouts.
// Registers `spheresClientEntryPolicy` and `SPHERES_SEARCH_CLIENT_CONFIG` synchronously
// on load and manages DOM preference filtering + lazy import-queue nav across View Transitions.
import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import { mountOncePerPage } from "@spheres-wiki/core/lib/pageLifecycle";
import { initSpheresClientEntryPolicy } from "@/spheres/clientEntryPolicy";
import { applyDomPreferenceFilters } from "@/spheres/lib/preferencesDomClient";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "@/spheres/searchConfig";

const UNVERIFIED_IMPORTS_EVENT = "spheres:unverified-imports-changed";

initSpheresClientEntryPolicy();
registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);

mountOncePerPage("spheres:shell-boot", (ctx) => {
  applyDomPreferenceFilters();

  let cleanupQueueNav: (() => void) | null = null;
  let queueLoading = false;

  const ensureImportQueueNav = () => {
    if (queueLoading || cleanupQueueNav || ctx.signal.aborted) return;
    queueLoading = true;
    void import("@/spheres/lib/importQueueNavClient")
      .then(({ initImportQueueNav }) => {
        if (ctx.signal.aborted) return;
        cleanupQueueNav = initImportQueueNav();
      })
      .catch(() => {
        queueLoading = false;
      });
  };

  if (document.documentElement.dataset.unverifiedImports === "on") {
    ensureImportQueueNav();
  } else {
    document.addEventListener(UNVERIFIED_IMPORTS_EVENT, ensureImportQueueNav, {
      once: true,
      signal: ctx.signal,
    });
  }

  return () => {
    cleanupQueueNav?.();
    cleanupQueueNav = null;
  };
});
