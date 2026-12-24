// Global View Transition preloader and mount controller for RecentJumpStrip.
// Mounted from Base.astro so cold-entry navigations into `/` or `/search/`
// (e.g. landing on `/power/` then clicking Home) preload JS + CSS during
// `astro:before-preparation` and populate `event.newDocument` synchronously
// during `astro:before-swap` before the View Transition captures its snapshot.

import { ensureStylesheet, isStylesheetPending } from "./loadStylesheet";

type RecentJumpStripModule = typeof import("./recentJumpStrip");

interface TransitionBeforePreparationLike extends Event {
  defaultPrevented: boolean;
  loader?: () => Promise<void>;
  newDocument?: Document;
  signal?: AbortSignal;
}

interface TransitionBeforeSwapLike extends Event {
  newDocument?: Document;
}

const RUNTIME_KEY = "__spheresRecentJumpStripRuntime";
const PREPARE_TIMEOUT_MS = 220;

let cleanupStrips = () => {};
let stripMod: RecentJumpStripModule | null = null;
let stripModPromise: Promise<RecentJumpStripModule> | null = null;
let mountedNode: HTMLElement | null = null;

function hasStoredRecent(): boolean {
  if (typeof document !== "undefined") {
    if (document.documentElement.dataset.hasRecent === "true") return true;
  }
  try {
    if (localStorage.getItem("pref:show-recent-history") === "false") {
      return false;
    }
    const raw = localStorage.getItem("spheres-wiki-recent-pages");
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return (
      Array.isArray(parsed) &&
      parsed.some(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof (item as { path?: unknown }).path === "string" &&
          (item as { path: string }).path.length > 0,
      )
    );
  } catch {
    return false;
  }
}

function loadStripModule(): Promise<RecentJumpStripModule> {
  if (!stripModPromise) {
    stripModPromise = import("./recentJumpStrip")
      .then((mod) => {
        stripMod = mod;
        return mod;
      })
      .catch((err) => {
        stripModPromise = null;
        throw err;
      });
  }
  return stripModPromise;
}

function readStripCssHref(strips: NodeListOf<HTMLElement>): string {
  for (const strip of strips) {
    const href = strip.dataset.cssHref;
    if (href) return href;
  }
  return "";
}

function canMountSynchronously(cssHref: string): boolean {
  if (!stripMod) return false;
  if (!cssHref) return true;
  if (isStylesheetPending(cssHref)) return false;
  const links = document.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]',
  );
  for (const link of links) {
    if (link.getAttribute("href") === cssHref && link.sheet) return true;
  }
  return false;
}

function mountStrips(targetDoc: Document, fromSwap: boolean): void {
  const strips = targetDoc.querySelectorAll<HTMLElement>(
    "[data-recent-jump-strip]",
  );
  if (strips.length === 0) return;
  if (
    !fromSwap &&
    mountedNode &&
    mountedNode.isConnected &&
    mountedNode === strips[0]
  ) {
    return;
  }

  cleanupStrips();
  const controller = new AbortController();
  const { signal } = controller;
  const cssHref = readStripCssHref(strips);
  let loaded = false;

  const attachAll = (mod: RecentJumpStripModule, immediate: boolean) => {
    if (signal.aborted) return;
    mountedNode = strips[0];
    for (const strip of strips) {
      mod.attachRecentJumpStrip(strip, signal, undefined, { immediate });
    }
  };

  const mount = (immediate: boolean) => {
    if (loaded || signal.aborted) return;
    loaded = true;
    if (canMountSynchronously(cssHref) && stripMod) {
      attachAll(stripMod, immediate);
      return;
    }
    void Promise.all([
      loadStripModule(),
      cssHref ? ensureStylesheet(cssHref) : Promise.resolve(true),
    ])
      .then(([mod, cssLoaded]) => {
        if (cssLoaded) attachAll(mod, immediate);
      })
      .catch(() => {});
  };

  if (hasStoredRecent()) {
    mount(true);
  } else if (!fromSwap) {
    document.addEventListener(
      "spheres:recent-pages-changed",
      () => mount(false),
      {
        once: true,
        signal,
      },
    );
  }

  cleanupStrips = () => {
    mountedNode = null;
    controller.abort();
  };
}

/**
 * Install singleton listeners so `RecentJumpStrip` preloads JS + CSS before
 * swap from any origin route and mounts synchronously without opacity pop-in.
 */
export function initRecentJumpStripRuntime(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const win = window as unknown as Record<string, unknown>;
  if (win[RUNTIME_KEY]) return;
  win[RUNTIME_KEY] = true;

  document.addEventListener("astro:before-preparation", (rawEvent) => {
    const event = rawEvent as TransitionBeforePreparationLike;
    if (typeof event.loader !== "function" || !hasStoredRecent()) return;
    const originalLoader = event.loader;
    event.loader = async () => {
      await originalLoader();
      if (
        event.defaultPrevented ||
        event.signal?.aborted ||
        !event.newDocument
      ) {
        return;
      }
      const strips = event.newDocument.querySelectorAll<HTMLElement>(
        "[data-recent-jump-strip]",
      );
      if (strips.length === 0) return;
      const cssHref = readStripCssHref(strips);
      await Promise.race([
        Promise.all([
          loadStripModule().catch(() => {}),
          cssHref ? ensureStylesheet(cssHref) : Promise.resolve(true),
        ]),
        new Promise<void>((resolve) => setTimeout(resolve, PREPARE_TIMEOUT_MS)),
      ]);
    };
  });

  document.addEventListener("astro:before-swap", (rawEvent) => {
    cleanupStrips();
    cleanupStrips = () => {};
    const newDoc = (rawEvent as TransitionBeforeSwapLike).newDocument;
    if (!newDoc || !hasStoredRecent()) return;
    const strips = newDoc.querySelectorAll<HTMLElement>(
      "[data-recent-jump-strip]",
    );
    if (strips.length === 0) return;
    const cssHref = readStripCssHref(strips);
    if (canMountSynchronously(cssHref)) {
      mountStrips(newDoc, true);
    }
  });

  document.addEventListener("astro:after-swap", () => {
    const strips = document.querySelectorAll<HTMLElement>(
      "[data-recent-jump-strip]",
    );
    if (strips.length === 0) return;
    if (mountedNode && mountedNode === strips[0] && stripMod) {
      for (const strip of strips) {
        stripMod.trimOverflowingHeroChips(strip);
      }
      return;
    }
    const cssHref = readStripCssHref(strips);
    if (canMountSynchronously(cssHref)) {
      mountStrips(document, true);
    }
  });

  document.addEventListener("astro:page-load", () => {
    mountStrips(document, false);
  });

  mountStrips(document, false);
}
