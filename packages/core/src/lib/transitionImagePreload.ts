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

const pinnedImages = new Map<string, HTMLImageElement>();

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

/**
 * Collect matching `<link rel="preload" as="image">` hrefs and eager/high-priority
 * `<img>` sources from an incoming Astro View Transition document.
 */
export function collectPriorityImageUrls(
  doc: Document,
  win?: MediaWindow,
): PriorityImageUrls {
  const seen = new Set<string>();
  const preloadUrls: string[] = [];
  const eagerUrls: string[] = [];

  for (const link of doc.querySelectorAll<HTMLLinkElement>(
    'link[rel="preload"][as="image"][href]',
  )) {
    const href = link.getAttribute("href")?.trim();
    if (!href || seen.has(href)) continue;
    if (!matchesMedia(link.getAttribute("media"), win)) continue;
    seen.add(href);
    preloadUrls.push(href);
  }

  for (const img of doc.querySelectorAll<HTMLImageElement>(
    'img[loading="eager"][src], img[fetchpriority="high"][src]',
  )) {
    if (eagerUrls.length >= MAX_EAGER_IMAGES) break;
    const src = img.getAttribute("src")?.trim();
    if (!src || seen.has(src)) continue;
    seen.add(src);
    eagerUrls.push(src);
  }

  return { preloadUrls, eagerUrls };
}

function pinImage(src: string, img: HTMLImageElement): void {
  if (!pinnedImages.has(src) && pinnedImages.size >= MAX_PINNED_IMAGES) {
    const oldest = pinnedImages.keys().next().value;
    if (oldest !== undefined) pinnedImages.delete(oldest);
  }
  pinnedImages.set(src, img);
}

function decodeSingleImage(src: string, pin: boolean): Promise<void> {
  if (pin) {
    const cached = pinnedImages.get(src);
    if (cached?.complete && cached.naturalWidth > 0) {
      return Promise.resolve();
    }
  }
  if (typeof Image === "undefined") return Promise.resolve();

  const img = new Image();
  img.decoding = "sync";
  img.src = src;
  if (pin) pinImage(src, img);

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
  const { preloadUrls } = collectPriorityImageUrls(doc, win);
  for (const url of preloadUrls) {
    void decodeSingleImage(url, true);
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
  const { preloadUrls, eagerUrls } = collectPriorityImageUrls(doc, win);
  if (preloadUrls.length === 0 && eagerUrls.length === 0) return;

  const decodeAll = Promise.all([
    ...preloadUrls.map((url) => decodeSingleImage(url, true)),
    ...eagerUrls.map((url) => decodeSingleImage(url, false)),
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
