import {
  readPreferences,
  savePreferences,
} from "@/spheres/lib/contentPreferences";
import { filterQueueItems } from "@/spheres/lib/importQueue/filters";
import {
  type PageElements,
  populateDynamicFilters,
  queryElements,
  renderPreviewPayload,
  renderQueueCards,
  resetDisabledState,
  setStatusMessage,
  showListMode,
  showPreviewMode,
  updateSummaryCounts,
} from "@/spheres/lib/importQueue/render";
import { sanitizeQueueHtml } from "@/spheres/lib/importQueue/sanitize";
import {
  type ImportQueueManifest,
  isSafeQueueSlug,
  parseImportQueueItemPayload,
  parseImportQueueManifest,
} from "@/spheres/lib/importQueue/schema";
import {
  dispatchUnverifiedImportsChanged,
  syncUnverifiedImportsAttribute,
  UNVERIFIED_IMPORTS_CHANGED_EVENT,
} from "@/spheres/lib/importQueueNavClient";

export type { ImportQueueItemPayload } from "@/spheres/lib/importQueue/schema";
export { filterQueueItems, isSafeQueueSlug, sanitizeQueueHtml };

interface ControllerState {
  manifestData: ImportQueueManifest | null;
  generation: number;
}

async function fetchValidatedJson<T>(
  urlStr: string,
  validate: (raw: unknown) => T | null,
): Promise<T | null> {
  if (typeof fetch !== "function") return null;
  try {
    const res = await fetch(urlStr, { credentials: "same-origin" });
    if (!res.ok) return null;
    return validate(await res.json());
  } catch {
    return null;
  }
}

function toggleUnverifiedImportsPref(enabled: boolean): void {
  const prefs = readPreferences();
  prefs.showUnverifiedImports = enabled;
  savePreferences(prefs);
  syncUnverifiedImportsAttribute(enabled);
  dispatchUnverifiedImportsChanged(enabled);
}

function updateUrlSlug(slug: string | null): void {
  const nextUrl = new URL(window.location.href);
  if (slug) nextUrl.searchParams.set("slug", slug);
  else nextUrl.searchParams.delete("slug");
  history.pushState(null, "", nextUrl.toString());
}

function createController(els: PageElements): () => void {
  const controller = new AbortController();
  const manifestUrl =
    els.root.dataset.manifestUrl ?? "/import-queue/manifest.json";
  const rawItemsBase = els.root.dataset.itemsBaseUrl ?? "/import-queue/items/";
  const itemsBaseUrl = rawItemsBase.endsWith("/")
    ? rawItemsBase
    : `${rawItemsBase}/`;
  const baseUrl = els.root.dataset.baseUrl ?? "/";
  const state: ControllerState = { manifestData: null, generation: 0 };

  const isActive = (gen: number) =>
    !controller.signal.aborted &&
    gen === state.generation &&
    readPreferences().showUnverifiedImports;

  const openSlug = (slug: string) => {
    if (!isSafeQueueSlug(slug)) return;
    updateUrlSlug(slug);
    syncFromLocation();
  };

  const ensureManifestLoaded = async (gen: number) => {
    if (state.manifestData) {
      renderQueueCards(els, state.manifestData, openSlug);
      return;
    }
    setStatusMessage(els.statusBox, "Loading unverified import queue…");
    const data = await fetchValidatedJson(
      manifestUrl,
      parseImportQueueManifest,
    );
    if (!isActive(gen)) return;
    if (!data) {
      els.listEl?.replaceChildren();
      setStatusMessage(
        els.statusBox,
        "Could not load the import queue manifest.",
        true,
      );
      return;
    }
    state.manifestData = data;
    updateSummaryCounts(els, data);
    populateDynamicFilters(els, data.items);
    renderQueueCards(els, data, openSlug);
  };

  const loadPreview = async (slug: string, gen: number) => {
    showPreviewMode(els);
    els.entriesEl?.replaceChildren();
    setStatusMessage(els.statusBox, "Loading queued item preview…");
    const itemUrl = `${itemsBaseUrl}${encodeURIComponent(slug)}.json`;
    const payload = await fetchValidatedJson(
      itemUrl,
      parseImportQueueItemPayload,
    );
    if (!isActive(gen)) return;
    if (!payload || payload.slug !== slug) {
      showListMode(els);
      setStatusMessage(
        els.statusBox,
        `Could not load preview for "${slug}".`,
        true,
      );
      return;
    }
    setStatusMessage(els.statusBox, "");
    renderPreviewPayload(els, payload, baseUrl);
  };

  const syncFromLocation = () => {
    state.generation += 1;
    const gen = state.generation;
    const enabled = readPreferences().showUnverifiedImports;
    syncUnverifiedImportsAttribute(enabled);
    if (els.gate) els.gate.hidden = enabled;
    if (els.workspace) els.workspace.hidden = !enabled;
    if (!enabled) {
      resetDisabledState(els);
      return;
    }
    const slug = new URLSearchParams(window.location.search).get("slug");
    if (slug !== null && slug !== "") {
      if (!isSafeQueueSlug(slug)) {
        showListMode(els);
        setStatusMessage(els.statusBox, "Invalid queue item slug.", true);
        return;
      }
      void loadPreview(slug, gen);
      return;
    }
    showListMode(els);
    void ensureManifestLoaded(gen);
  };

  const onFilterChange = () =>
    renderQueueCards(els, state.manifestData, openSlug);
  const opts = { signal: controller.signal };
  els.enableBtn?.addEventListener(
    "click",
    () => toggleUnverifiedImportsPref(true),
    opts,
  );
  els.disableBtn?.addEventListener(
    "click",
    () => toggleUnverifiedImportsPref(false),
    opts,
  );
  els.backBtn?.addEventListener(
    "click",
    () => {
      updateUrlSlug(null);
      syncFromLocation();
    },
    opts,
  );
  els.searchInput?.addEventListener("input", onFilterChange, opts);
  els.systemSelect?.addEventListener("change", onFilterChange, opts);
  els.categorySelect?.addEventListener("change", onFilterChange, opts);
  els.statusSelect?.addEventListener("change", onFilterChange, opts);
  els.changeSelect?.addEventListener("change", onFilterChange, opts);
  window.addEventListener("popstate", syncFromLocation, opts);
  document.addEventListener(
    UNVERIFIED_IMPORTS_CHANGED_EVENT,
    syncFromLocation,
    opts,
  );

  syncFromLocation();
  return () => {
    state.generation += 1;
    controller.abort();
  };
}

let cleanupImportQueuePage = () => {};

/** Initialize the `/import-queue/` page controller if present in the DOM. */
export function initImportQueuePage(): () => void {
  cleanupImportQueuePage();
  const root = document.querySelector<HTMLElement>("[data-import-queue-page]");
  if (!root) {
    cleanupImportQueuePage = () => {};
    return cleanupImportQueuePage;
  }
  cleanupImportQueuePage = createController(queryElements(root));
  return cleanupImportQueuePage;
}

const runtimeKey = "__spheresWikiImportQueuePageRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };
if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", () => {
    cleanupImportQueuePage();
    cleanupImportQueuePage = () => {};
  });
  document.addEventListener("astro:page-load", () => {
    initImportQueuePage();
  });
}
