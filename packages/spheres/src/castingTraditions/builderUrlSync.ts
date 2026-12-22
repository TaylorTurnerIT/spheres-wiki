// Debounced, history.state-preserving hash URL sync for the Casting Tradition
// Builder. Encodes full draft state into `#share=<token>` so custom tradition
// data never leaks into query strings or gets destroyed on edits.

import type { TraditionDraft, UrlSyncState } from "./types";

const STALE_URL_PARAMS = ["d", "sd", "b", "cam", "share", "t"];
const DEFAULT_DEBOUNCE_MS = 300;

export function isEmptyDraft(draft: TraditionDraft): boolean {
  return (
    !draft.name?.trim() &&
    !draft.notes?.trim() &&
    !draft.cam &&
    !draft.camOverride &&
    draft.manualGeneralDrawbackValue === 0 &&
    draft.manualBoonSlots === 0 &&
    !draft.traditionId &&
    !draft.choices &&
    draft.drawbacks.length === 0 &&
    draft.sphereDrawbacks.length === 0 &&
    draft.boons.length === 0
  );
}

export type BuilderUrlSync = {
  schedule: () => void;
  flush: () => void;
  cancel: () => void;
};

export function createBuilderUrlSync(options: {
  root: HTMLElement;
  getDraft: () => TraditionDraft;
  onStateChange: (state: UrlSyncState) => void;
  debounceMs?: number;
}): BuilderUrlSync {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let serial = 0;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const isBuilderVisible = (): boolean => {
    const panel = options.root.closest<HTMLElement>(".tab-panel");
    return !panel?.hidden;
  };

  const writeUrl = async (runSerial: number): Promise<void> => {
    if (!isBuilderVisible()) return;
    const originHref = window.location.href;
    const originPath = window.location.pathname;
    const draft = options.getDraft();
    const empty = isEmptyDraft(draft);
    let token: string | null = null;
    if (!empty) {
      const { draftToSharePayload, encodeTraditionShareToken } = await import(
        "./shareLink"
      );
      token = await encodeTraditionShareToken(draftToSharePayload(draft));
    }
    if (
      runSerial !== serial ||
      !isBuilderVisible() ||
      window.location.pathname !== originPath ||
      window.location.href !== originHref
    ) {
      return;
    }

    const nextUrl = new URL(window.location.href);
    for (const key of STALE_URL_PARAMS) {
      nextUrl.searchParams.delete(key);
    }
    if (token) {
      nextUrl.hash = `share=${encodeURIComponent(token)}`;
    } else {
      nextUrl.hash = "builder";
    }
    window.history.replaceState(window.history.state, "", nextUrl);
    options.onStateChange({ kind: "clean" });
  };

  const commitNow = () => {
    clearTimer();
    const runSerial = ++serial;
    void writeUrl(runSerial);
  };

  return {
    schedule() {
      clearTimer();
      const dueAt = Date.now() + debounceMs;
      options.onStateChange({ kind: "dirty", dueAt });
      timer = setTimeout(commitNow, debounceMs);
    },
    flush() {
      if (timer !== null) {
        commitNow();
      }
    },
    cancel() {
      clearTimer();
      serial += 1;
    },
  };
}
