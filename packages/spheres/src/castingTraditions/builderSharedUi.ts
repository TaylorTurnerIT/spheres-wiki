// UI helpers shared between the Casting Tradition Builder and Share Preview.

import {
  type BuilderStore,
  formatIncompatibleName,
  prerequisiteExcerpt,
} from "./builderCoreHelpers";
import type { SharedTraditionPayload } from "./shareLink";
import type { TraditionDiagnostic, TraditionDraft } from "./types";

export type LocationLike = {
  search: string;
  hash: string;
};

export type LocationHydrationResult =
  | { source: "share"; payload: SharedTraditionPayload }
  | { source: "invalid-share" }
  | { source: "legacy"; draft: TraditionDraft }
  | { source: "none" };

const SHARE_HASH_PREFIXES = ["share=", "builder&share=", "v1.", "v1u."];
const LEGACY_SEARCH_KEYS = ["share", "t", "d", "sd", "b", "cam"];
const LEGACY_DRAFT_KEYS = ["d", "sd", "b", "cam"];

export function hasShareTokenInLocation(locationLike: {
  search?: string;
  hash?: string;
}): boolean {
  if (locationLike.search) {
    const params = new URLSearchParams(locationLike.search);
    if (params.get("share")?.trim() || params.get("t")?.trim()) {
      return true;
    }
  }
  const rawHash = (locationLike.hash ?? "").replace(/^#/, "").trim();
  if (!rawHash) return false;
  if (rawHash.startsWith("v1.") || rawHash.startsWith("v1u.")) {
    return true;
  }
  if (rawHash.includes("=")) {
    const hashParams = new URLSearchParams(rawHash);
    if (hashParams.get("share")?.trim() || hashParams.get("t")?.trim()) {
      return true;
    }
  }
  return false;
}

function hasLegacyDraftParams(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  return LEGACY_DRAFT_KEYS.some((key) => Boolean(params.get(key)));
}

/** Format a rule diagnostic into user-facing text using store display names. */
export function formatDiagnosticMessage(
  diag: TraditionDiagnostic,
  store: BuilderStore,
): string {
  if (diag.code === "incompatible-selection" && diag.sourceIds[1]) {
    const first =
      store.drawbacks.find((d) => d.id === diag.sourceIds[0])?.name ??
      store.boons.find((b) => b.id === diag.sourceIds[0])?.name ??
      diag.sourceIds[0];
    const second = formatIncompatibleName(diag.sourceIds[1], store);
    return `${first} is incompatible with ${second}.`;
  }
  if (diag.code === "missing-prerequisite" && diag.sourceIds[0]) {
    const entryId = diag.sourceIds[0];
    const entry =
      store.drawbacks.find((d) => d.id === entryId) ??
      store.boons.find((b) => b.id === entryId);
    if (entry) {
      return `${entry.name} requires ${prerequisiteExcerpt(entry, store)}.`;
    }
  }
  return diag.message;
}

/**
 * Copy text to the clipboard with explicit success and failure feedback.
 * Never reports "Copied!" when clipboard access is unavailable or rejected.
 */
export async function copyTextWithFeedback(
  text: string,
  button: HTMLButtonElement | null,
  options: {
    successLabel?: string;
    errorLabel?: string;
    resetLabel?: string;
    durationMs?: number;
    schedule: (cb: () => void, ms: number) => void;
    signal: AbortSignal;
    onSuccess?: () => void;
    onError?: () => void;
  },
): Promise<boolean> {
  const originalLabel = options.resetLabel ?? button?.textContent ?? "";
  let copied = false;
  try {
    const writer = navigator.clipboard?.writeText;
    if (typeof writer === "function") {
      await writer.call(navigator.clipboard, text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (options.signal.aborted) return false;

  if (copied) {
    if (button) {
      button.textContent = options.successLabel ?? "Copied!";
      options.schedule(() => {
        button.textContent = originalLabel;
      }, options.durationMs ?? 1600);
    }
    options.onSuccess?.();
    return true;
  }

  if (button) {
    button.textContent = options.errorLabel ?? "Copy failed";
    options.schedule(() => {
      button.textContent = originalLabel;
    }, options.durationMs ?? 2000);
  }
  options.onError?.();
  return false;
}

export function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "casting-tradition";
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(blobUrl);
}

/** Bind Markdown/JSON export tabs and the Detailed checkbox using one shared helper. */
export function bindExportFormatControls(
  root: HTMLElement,
  options: {
    tabSelector: string;
    readMode: (tab: HTMLButtonElement) => "md" | "json";
    detailedInput: HTMLInputElement | null;
    signal: AbortSignal;
    onModeChange: (mode: "md" | "json") => void;
    onDetailedChange: (detailed: boolean) => void;
  },
): void {
  const tabs = root.querySelectorAll<HTMLButtonElement>(options.tabSelector);
  tabs.forEach((tab) => {
    tab.addEventListener(
      "click",
      () => {
        tabs.forEach((btn) => {
          btn.classList.remove("active");
          btn.setAttribute("aria-selected", "false");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");
        options.onModeChange(options.readMode(tab));
      },
      { signal: options.signal },
    );
  });

  options.detailedInput?.addEventListener(
    "change",
    () => {
      options.onDetailedChange(Boolean(options.detailedInput?.checked));
    },
    { signal: options.signal },
  );
}

export function hasBuilderActivationIntent(loc: LocationLike): boolean {
  const hash = loc.hash.replace(/^#/, "").trim();
  if (
    hash === "builder" ||
    SHARE_HASH_PREFIXES.some((prefix) => hash.startsWith(prefix))
  ) {
    return true;
  }
  const params = new URLSearchParams(loc.search);
  return LEGACY_SEARCH_KEYS.some((key) => Boolean(params.get(key)));
}

/**
 * Decode a share token or legacy query string from a location snapshot.
 * Returns `null` if aborted while decoding.
 */
export async function hydrateFromLocation(
  locationLike: LocationLike,
  signal: AbortSignal,
): Promise<LocationHydrationResult | null> {
  const hasShare = hasShareTokenInLocation(locationLike);
  const hasLegacy = hasLegacyDraftParams(locationLike.search);
  if (!hasShare && !hasLegacy) {
    return { source: "none" };
  }
  const {
    decodeLegacyUrlParams,
    decodeTraditionShareToken,
    extractShareTokenFromLocation,
  } = await import("./shareLink");
  if (signal.aborted) return null;
  const shareToken = extractShareTokenFromLocation(locationLike);
  if (shareToken) {
    const decoded = await decodeTraditionShareToken(shareToken);
    if (signal.aborted) return null;
    return decoded
      ? { source: "share", payload: decoded }
      : { source: "invalid-share" };
  }
  const legacy = decodeLegacyUrlParams(locationLike.search);
  return legacy ? { source: "legacy", draft: legacy } : { source: "none" };
}
