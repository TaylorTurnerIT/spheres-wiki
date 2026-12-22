// Client controller for `/power/casting-traditions/share/`.
// Uses the shared single-flight store fetcher, shared export/clipboard helpers,
// an async serial guard for rapid navigations, and a WeakMap root mount guard.

import { hydrateBuilderStoreBodies } from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import {
  createRootMountGuard,
  createScheduler,
} from "@spheres-wiki/spheres/castingTraditions/builderDom";
import {
  bindExportFormatControls,
  copyTextWithFeedback,
  downloadTextFile,
  hydrateFromLocation,
  slugifyFilename,
} from "@spheres-wiki/spheres/castingTraditions/builderSharedUi";
import {
  fetchBuilderBodies,
  fetchBuilderStore,
} from "@spheres-wiki/spheres/castingTraditions/builderStore";
import {
  exportTraditionJson,
  exportTraditionMarkdown,
} from "@spheres-wiki/spheres/castingTraditions/export";
import {
  buildBuilderShareUrl,
  buildTraditionShareUrl,
  extractShareTokenFromLocation,
  type SharedTraditionPayload,
} from "@spheres-wiki/spheres/castingTraditions/shareLink";
import {
  buildSharedTraditionModel,
  type PreviewModel,
  saveSharedTraditionToStorage,
} from "@/spheres/castingTraditions/sharePreviewModel";
import {
  renderBreakdown,
  renderNotes,
  renderNotices,
  renderSummary,
  showStatusMessage,
} from "@/spheres/castingTraditions/sharePreviewRender";
import { readPreferences } from "@/spheres/lib/contentPreferences";

export { buildSharedTraditionModel, saveSharedTraditionToStorage };

type ViewState = "loading" | "error" | "fetch-error" | "preview";

function queryPreviewElements(root: HTMLElement) {
  return {
    loading: root.querySelector<HTMLElement>("[data-st-loading]"),
    error: root.querySelector<HTMLElement>("[data-st-error]"),
    errorTitle: root.querySelector<HTMLElement>("[data-st-error-title]"),
    errorDesc: root.querySelector<HTMLElement>("[data-st-error-desc]"),
    fetchError: root.querySelector<HTMLElement>("[data-st-fetch-error]"),
    retryBtn: root.querySelector<HTMLButtonElement>("[data-st-retry-btn]"),
    preview: root.querySelector<HTMLElement>("[data-st-preview]"),
    title: root.querySelector<HTMLElement>("[data-st-title]"),
    status: root.querySelector<HTMLElement>("[data-st-status]"),
    summary: root.querySelector<HTMLElement>("[data-st-summary]"),
    notesSection: root.querySelector<HTMLElement>("[data-st-notes-section]"),
    notesBody: root.querySelector<HTMLElement>("[data-st-notes-body]"),
    notices: root.querySelector<HTMLElement>("[data-st-notices]"),
    breakdown: root.querySelector<HTMLElement>("[data-st-breakdown]"),
    saveBtn: root.querySelector<HTMLButtonElement>("[data-st-save-btn]"),
    openBuilderLink: root.querySelector<HTMLAnchorElement>(
      "[data-st-open-builder]",
    ),
    copyLinkBtn: root.querySelector<HTMLButtonElement>(
      "[data-st-copy-link-btn]",
    ),
    exportOutput: root.querySelector<HTMLTextAreaElement>(
      "[data-st-export-output]",
    ),
    detailedCheck: root.querySelector<HTMLInputElement>(
      "[data-st-detailed-export]",
    ),
    copyExportBtn: root.querySelector<HTMLButtonElement>(
      "[data-st-copy-export-btn]",
    ),
    downloadMdBtn: root.querySelector<HTMLButtonElement>(
      "[data-st-download-md-btn]",
    ),
    downloadJsonBtn: root.querySelector<HTMLButtonElement>(
      "[data-st-download-json-btn]",
    ),
  };
}

export function initSharedTraditionPage(
  root: HTMLElement | null = document.querySelector<HTMLElement>(
    "[data-shared-tradition-page]",
  ),
): () => void {
  if (!root) return () => {};

  const controller = new AbortController();
  const { signal } = controller;
  const { schedule } = createScheduler(signal);
  const el = queryPreviewElements(root);

  const dataUrl = root.dataset.builderDataSrc ?? "";
  const bodiesUrl = root.dataset.builderBodiesSrc ?? "";
  const basePath = root.dataset.baseUrl ?? "/";
  const builderUrl =
    root.dataset.builderUrl ?? "/power/casting-traditions/#builder";

  let activeToken = "";
  let inFlightToken = "";
  let activeShared: SharedTraditionPayload | null = null;
  let activeModel: PreviewModel | null = null;
  let exportMode: "md" | "json" = "md";
  let detailedExport = false;
  let renderSerial = 0;

  const setViewState = (state: ViewState) => {
    if (el.loading) el.loading.hidden = state !== "loading";
    if (el.error) el.error.hidden = state !== "error";
    if (el.fetchError) el.fetchError.hidden = state !== "fetch-error";
    if (el.preview) el.preview.hidden = state !== "preview";
  };

  const showDecodeError = (title: string, desc: string) => {
    if (el.errorTitle) el.errorTitle.textContent = title;
    if (el.errorDesc) el.errorDesc.textContent = desc;
    setViewState("error");
  };

  const updateExportOutput = () => {
    if (!el.exportOutput || !activeModel) return;
    el.exportOutput.value =
      exportMode === "md"
        ? exportTraditionMarkdown(
            activeModel.selection,
            activeModel.store,
            detailedExport,
          )
        : exportTraditionJson(activeModel.selection, activeModel.store);
  };

  const renderCurrentLocation = async (bypassCache = false) => {
    const serial = ++renderSerial;
    if (signal.aborted) return;
    if (el.status) {
      el.status.hidden = true;
      el.status.replaceChildren();
    }
    if (el.saveBtn) el.saveBtn.textContent = "Save to My Traditions";

    const loc = {
      search: window.location.search,
      hash: window.location.hash,
    };
    const token = extractShareTokenFromLocation(loc);
    if (!token) {
      activeToken = "";
      activeShared = null;
      activeModel = null;
      showDecodeError(
        "No Shared Tradition Found",
        "This link does not include an encoded custom casting tradition. Build a custom tradition in the Builder to generate a shareable link.",
      );
      return;
    }

    setViewState("loading");
    inFlightToken = token;
    const hydrated = await hydrateFromLocation(loc, signal);
    if (signal.aborted || serial !== renderSerial || !hydrated) return;
    if (hydrated.source !== "share") {
      activeToken = "";
      inFlightToken = "";
      activeShared = null;
      activeModel = null;
      showDecodeError(
        "Invalid or Truncated Share Link",
        "This shared casting tradition link could not be decoded. Ask the sender to copy the full share link again, or create a new tradition in the Builder.",
      );
      return;
    }

    let rawStore: Awaited<ReturnType<typeof fetchBuilderStore>>;
    try {
      const [fetchedStore, fetchedBodies] = await Promise.all([
        fetchBuilderStore(dataUrl, { bypassCache }),
        bodiesUrl
          ? fetchBuilderBodies(bodiesUrl, { bypassCache })
          : Promise.resolve(null),
      ]);
      if (fetchedBodies) hydrateBuilderStoreBodies(fetchedStore, fetchedBodies);
      rawStore = fetchedStore;
    } catch {
      if (!signal.aborted && serial === renderSerial) {
        inFlightToken = "";
        setViewState("fetch-error");
      }
      return;
    }
    if (signal.aborted || serial !== renderSerial) return;

    inFlightToken = "";
    activeToken = token;
    activeShared = hydrated.payload;
    activeModel = buildSharedTraditionModel(
      hydrated.payload,
      rawStore,
      readPreferences(),
    );

    if (el.title) el.title.textContent = activeModel.displayName;
    document.title = `${activeModel.displayName} — Shared Casting Tradition — Spheres Wiki`;
    if (el.openBuilderLink) {
      el.openBuilderLink.href = buildBuilderShareUrl(token, basePath);
    }
    if (el.summary) renderSummary(el.summary, activeModel, basePath);
    renderNotes(el.notesSection, el.notesBody, hydrated.payload.notes);
    renderNotices(el.notices, activeModel, basePath);
    renderBreakdown(el.breakdown, activeModel, basePath);
    updateExportOutput();
    setViewState("preview");
  };

  el.saveBtn?.addEventListener(
    "click",
    () => {
      if (!activeShared || !el.saveBtn) return;
      const result = saveSharedTraditionToStorage(activeShared);
      if (result.status === "saved") {
        el.saveBtn.textContent = "Saved!";
        showStatusMessage(
          el.status,
          `"${activeModel?.displayName ?? "Tradition"}" was saved to My Traditions in this browser.`,
          { label: "Open Builder", href: builderUrl },
        );
      } else if (result.status === "already-saved") {
        el.saveBtn.textContent = "Already Saved";
        showStatusMessage(
          el.status,
          `"${activeModel?.displayName ?? "Tradition"}" is already saved in My Traditions.`,
          { label: "Open Builder", href: builderUrl },
        );
      } else {
        showStatusMessage(
          el.status,
          "Unable to save to browser storage. Check storage permissions or space and try again.",
        );
      }
    },
    { signal },
  );

  el.copyLinkBtn?.addEventListener(
    "click",
    () => {
      if (!activeToken) return;
      const shareUrl = buildTraditionShareUrl(
        activeToken,
        window.location.origin,
        basePath,
      );
      void copyTextWithFeedback(shareUrl, el.copyLinkBtn, {
        successLabel: "Link Copied!",
        errorLabel: "Copy failed",
        resetLabel: "Copy Share Link",
        durationMs: 1800,
        schedule,
        signal,
        onSuccess: () =>
          showStatusMessage(el.status, "Share link copied to clipboard."),
        onError: () =>
          showStatusMessage(
            el.status,
            "Could not copy automatically. Copy the URL from your browser address bar.",
          ),
      });
    },
    { signal },
  );

  bindExportFormatControls(root, {
    tabSelector: "[data-st-export-tab]",
    readMode: (tab) => (tab.dataset.stExportTab === "json" ? "json" : "md"),
    detailedInput: el.detailedCheck,
    signal,
    onModeChange: (mode) => {
      exportMode = mode;
      updateExportOutput();
    },
    onDetailedChange: (detailed) => {
      detailedExport = detailed;
      updateExportOutput();
    },
  });

  el.copyExportBtn?.addEventListener(
    "click",
    () => {
      if (!el.exportOutput) return;
      void copyTextWithFeedback(el.exportOutput.value, el.copyExportBtn, {
        successLabel: "Copied!",
        errorLabel: "Copy failed",
        durationMs: 1500,
        schedule,
        signal,
        onError: () =>
          showStatusMessage(
            el.status,
            "Could not copy automatically. Select and copy the export text manually.",
          ),
      });
    },
    { signal },
  );

  el.downloadMdBtn?.addEventListener(
    "click",
    () => {
      if (!activeModel) return;
      const content = exportTraditionMarkdown(
        activeModel.selection,
        activeModel.store,
        detailedExport,
      );
      downloadTextFile(
        `${slugifyFilename(activeModel.displayName)}.md`,
        content,
        "text/markdown;charset=utf-8",
      );
    },
    { signal },
  );

  el.downloadJsonBtn?.addEventListener(
    "click",
    () => {
      if (!activeModel) return;
      const content = exportTraditionJson(
        activeModel.selection,
        activeModel.store,
      );
      downloadTextFile(
        `${slugifyFilename(activeModel.displayName)}.json`,
        content,
        "application/json;charset=utf-8",
      );
    },
    { signal },
  );

  el.retryBtn?.addEventListener(
    "click",
    () => void renderCurrentLocation(true),
    { signal },
  );
  window.addEventListener(
    "hashchange",
    () => {
      const nextToken = extractShareTokenFromLocation({
        search: window.location.search,
        hash: window.location.hash,
      });
      if (
        nextToken &&
        (nextToken === activeToken || nextToken === inFlightToken)
      ) {
        return;
      }
      void renderCurrentLocation(false);
    },
    { signal },
  );
  document.addEventListener(
    "spheres:preferences-applied",
    () => {
      if (activeShared) void renderCurrentLocation(false);
    },
    { signal },
  );

  void renderCurrentLocation(false);

  return () => {
    renderSerial += 1;
    controller.abort();
  };
}

const shareMountGuard = createRootMountGuard();
let shareInstalled = false;

/**
 * Install Astro View Transition and initial load listeners for the Share
 * Preview page. Idempotent and guarantees at most one init per root element.
 */
export function installSharedTraditionPage(): void {
  const mount = () => {
    const root = document.querySelector<HTMLElement>(
      "[data-shared-tradition-page]",
    );
    if (!root) {
      shareMountGuard.unmount();
      return;
    }
    shareMountGuard.mount(root, () => initSharedTraditionPage(root));
  };

  if (!shareInstalled) {
    shareInstalled = true;
    document.addEventListener("astro:before-swap", () => {
      shareMountGuard.unmount();
    });
    document.addEventListener("astro:page-load", mount);
  }
  if (document.readyState !== "loading") {
    mount();
  } else {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  }
}
