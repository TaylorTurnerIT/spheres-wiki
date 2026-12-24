const DEFAULT_PRELOAD_TIMEOUT_MS = 220;
const MAX_PINNED_IMAGES = 8;
const MAX_EAGER_IMAGES = 80;
const RUNTIME_KEY = "__spheresTransitionImagePreloadRuntime";

type MediaWindow = Pick<Window, "matchMedia">;

interface TransitionBeforePreparationLike extends Event {
  defaultPrevented: boolean;
  loader?: () => Promise<void>;
  newDocument?: Document;
  signal?: AbortSignal;
}

export interface PriorityImageUrls {
  preloadUrls: string[];
  eagerUrls: string[];
}

export interface PreloadDocumentImagesOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  win?: MediaWindow;
}

interface PriorityImageEntry {
  url: string;
  srcset: string | null;
  sizes: string | null;
  crossOrigin: string | null;
}

const pinnedImages = new Map<string, HTMLImageElement>();

function normalizeCrossOrigin(raw: string | null): string | null {
  if (raw === null) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "use-credentials") return "use-credentials";
  return "anonymous";
}

function matchesMedia(media: string | null, win?: MediaWindow): boolean {
  const trimmed = media?.trim();
  if (!trimmed) return true;
  if (!win || typeof win.matchMedia !== "function") return true;
  try {
    return win.matchMedia(trimmed).matches;
  } catch {
    return true;
  }
}

function makeImageDedupeKey(
  url: string,
  srcset: string | null,
  sizes: string | null,
): string {
  return srcset ? `${url}|${srcset}|${sizes ?? ""}` : url;
}

function firstSrcsetUrl(srcset: string | null): string {
  return srcset?.split(",")[0]?.trim().split(/\s+/)[0] || "";
}

function collectPreloadLinkEntries(
  doc: Document,
  seen: Set<string>,
  win?: MediaWindow,
): PriorityImageEntry[] {
  const entries: PriorityImageEntry[] = [];
  for (const link of doc.querySelectorAll<HTMLLinkElement>(
    'link[rel="preload"][as="image"]',
  )) {
    const href = link.getAttribute("href")?.trim() ?? "";
    const srcset = link.getAttribute("imagesrcset")?.trim() || null;
    const sizes = link.getAttribute("imagesizes")?.trim() || null;
    const dedupeKey = makeImageDedupeKey(href, srcset, sizes);
    if ((!href && !srcset) || seen.has(dedupeKey)) continue;
    if (!matchesMedia(link.getAttribute("media"), win)) continue;
    seen.add(dedupeKey);
    entries.push({
      url: href || firstSrcsetUrl(srcset),
      srcset,
      sizes,
      crossOrigin: normalizeCrossOrigin(link.getAttribute("crossorigin")),
    });
  }
  return entries;
}

function collectEagerImgEntries(
  doc: Document,
  seen: Set<string>,
): PriorityImageEntry[] {
  const entries: PriorityImageEntry[] = [];
  for (const img of doc.querySelectorAll<HTMLImageElement>(
    'img[loading="eager"][src], img[fetchpriority="high"][src]',
  )) {
    if (entries.length >= MAX_EAGER_IMAGES) break;
    const src = img.getAttribute("src")?.trim();
    if (!src) continue;
    const srcset = img.getAttribute("srcset")?.trim() || null;
    const sizes = img.getAttribute("sizes")?.trim() || null;
    const dedupeKey = makeImageDedupeKey(src, srcset, sizes);
    if (seen.has(dedupeKey) || seen.has(src)) continue;
    seen.add(dedupeKey);
    entries.push({
      url: src,
      srcset,
      sizes,
      crossOrigin: normalizeCrossOrigin(img.getAttribute("crossorigin")),
    });
  }
  return entries;
}

function collectPriorityImages(
  doc: Document,
  win?: MediaWindow,
): {
  preloadEntries: PriorityImageEntry[];
  eagerEntries: PriorityImageEntry[];
} {
  const seen = new Set<string>();
  return {
    preloadEntries: collectPreloadLinkEntries(doc, seen, win),
    eagerEntries: collectEagerImgEntries(doc, seen),
  };
}

/**
 * Collect matching `<link rel="preload" as="image">` hrefs and eager/high-priority
 * `<img>` sources from an incoming Astro View Transition document.
 */
export function collectPriorityImageUrls(
  doc: Document,
  win?: MediaWindow,
): PriorityImageUrls {
  const { preloadEntries, eagerEntries } = collectPriorityImages(doc, win);
  return {
    preloadUrls: preloadEntries.map((entry) => entry.url),
    eagerUrls: eagerEntries.map((entry) => entry.url),
  };
}

function pinImage(key: string, img: HTMLImageElement): void {
  if (!pinnedImages.has(key) && pinnedImages.size >= MAX_PINNED_IMAGES) {
    const oldest = pinnedImages.keys().next().value;
    if (oldest !== undefined) pinnedImages.delete(oldest);
  }
  pinnedImages.set(key, img);
}

function decodeSingleImage(
  entry: PriorityImageEntry,
  pin: boolean,
): Promise<void> {
  const cacheKey = `${entry.crossOrigin ?? ""}\0${entry.url}\0${entry.srcset ?? ""}\0${entry.sizes ?? ""}`;
  if (pin) {
    const cached = pinnedImages.get(cacheKey);
    if (cached?.complete && cached.naturalWidth > 0) {
      return Promise.resolve();
    }
  }
  if (typeof Image === "undefined") return Promise.resolve();

  const img = new Image();
  img.decoding = "sync";
  if (entry.crossOrigin !== null) {
    img.crossOrigin = entry.crossOrigin;
  }
  if (entry.sizes) {
    img.sizes = entry.sizes;
  }
  if (entry.srcset) {
    img.srcset = entry.srcset;
  }
  if (entry.url) {
    img.src = entry.url;
  }
  if (pin) pinImage(cacheKey, img);

  if (img.complete && img.naturalWidth > 0) {
    return typeof img.decode === "function"
      ? img.decode().catch(() => {})
      : Promise.resolve();
  }

  if (typeof img.decode === "function") {
    return img.decode().catch(() => {});
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    img.addEventListener("load", finish, { once: true });
    img.addEventListener("error", finish, { once: true });
  });
}

/**
 * Keep matching `<link rel="preload" as="image">` assets (such as the home
 * hero CSS mask) decoded in memory across soft View Transition navigations.
 */
export function pinDocumentPreloadImages(
  doc: Document = document,
  win: MediaWindow | undefined = typeof window !== "undefined"
    ? window
    : undefined,
): void {
  const { preloadEntries } = collectPriorityImages(doc, win);
  for (const entry of preloadEntries) {
    void decodeSingleImage(entry, true);
  }
}

/**
 * Fetch and decode priority images from `doc` before the View Transition DOM
 * swap, bounded by `timeoutMs` and cancelled immediately if `signal` aborts.
 */
export async function preloadDocumentImages(
  doc: Document,
  options: PreloadDocumentImagesOptions = {},
): Promise<void> {
  const { signal, timeoutMs = DEFAULT_PRELOAD_TIMEOUT_MS } = options;
  if (signal?.aborted) return;

  const win =
    options.win ?? (typeof window !== "undefined" ? window : undefined);
  const { preloadEntries, eagerEntries } = collectPriorityImages(doc, win);
  if (preloadEntries.length === 0 && eagerEntries.length === 0) return;

  const decodeAll = Promise.all([
    ...preloadEntries.map((entry) => decodeSingleImage(entry, true)),
    ...eagerEntries.map((entry) => decodeSingleImage(entry, false)),
  ]).then(() => {});

  if (timeoutMs <= 0) {
    await decodeAll;
    return;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
    if (signal) {
      onAbort = () => resolve();
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });

  try {
    await Promise.race([decodeAll, gate]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Install the singleton `astro:before-preparation` hook so Astro View
 * Transitions preload and decode above-the-fold images before snapshotting.
 */
export function initTransitionImagePreload(
  options: { timeoutMs?: number } = {},
): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  pinDocumentPreloadImages(document, window);

  const win = window as unknown as Record<string, unknown>;
  if (win[RUNTIME_KEY]) return;
  win[RUNTIME_KEY] = true;

  document.addEventListener("astro:before-preparation", (rawEvent) => {
    const event = rawEvent as TransitionBeforePreparationLike;
    if (typeof event.loader !== "function") return;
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
      await preloadDocumentImages(event.newDocument, {
        signal: event.signal,
        timeoutMs: options.timeoutMs,
      });
    };
  });
}
