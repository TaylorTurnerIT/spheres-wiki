// Browser shell boot for Spheres Wiki layouts.
// Registers `spheresClientEntryPolicy` and `SPHERES_SEARCH_CLIENT_CONFIG` synchronously
// on load and manages DOM preference filtering + lazy import-queue nav across View Transitions.
import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import { mountOncePerPage } from "@spheres-wiki/core/lib/pageLifecycle";
import { initSpheresClientEntryPolicy } from "@/spheres/clientEntryPolicy";
import { applyDomPreferenceFilters } from "@/spheres/lib/preferencesDomClient";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "@/spheres/searchConfig";

const CUSTOM_THEME_EVENT = "spheres:custom-theme-change";
const UNVERIFIED_IMPORTS_EVENT = "spheres:unverified-imports-changed";
const SHELL_SWAP_SYNC_KEY = "__spheresPrefBeforeSwapRuntime";

initSpheresClientEntryPolicy();
registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);

if (typeof document !== "undefined" && typeof window !== "undefined") {
  const win = window as unknown as Record<string, unknown>;
  if (!win[SHELL_SWAP_SYNC_KEY]) {
    win[SHELL_SWAP_SYNC_KEY] = true;
    document.addEventListener("astro:before-swap", (event) => {
      const newDoc = (event as Event & { newDocument?: Document }).newDocument;
      if (newDoc) {
        applyDomPreferenceFilters(undefined, { doc: newDoc, notify: false });
      }
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) applyDomPreferenceFilters();
    });
    window.addEventListener("storage", () => {
      applyDomPreferenceFilters();
    });
    document.addEventListener(CUSTOM_THEME_EVENT, () => {
      void Promise.all([
        import("@spheres-wiki/core/theme/themeRuntime"),
        import("@/spheres/lib/heroLogoPalette"),
      ])
        .then(
          ([
            { readSavedCustomTheme, saveCustomTheme },
            { deriveHeroLogoVars },
          ]) => {
            const saved = readSavedCustomTheme();
            if (!saved) return;
            const derived = deriveHeroLogoVars(saved.tokens);
            if (
              JSON.stringify(saved.heroLogoVars ?? {}) !==
              JSON.stringify(derived)
            ) {
              saveCustomTheme({ ...saved, heroLogoVars: derived });
            }
            if (document.documentElement.dataset.theme === "custom") {
              for (const [name, value] of Object.entries(derived)) {
                document.documentElement.style.setProperty(name, value);
              }
            }
          },
        )
        .catch(() => {});
    });
  }
}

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
