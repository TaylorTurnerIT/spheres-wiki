/**
 * Inject a same-origin stylesheet `<link rel="stylesheet">` into `document.head`
 * on demand for lazy-loaded interactive chrome (e.g. theme modal, quick-search
 * dropdown, recent jump strip).
 *
 * Returns a promise that settles once the stylesheet has loaded (so callers can
 * wait before revealing DOM and avoid unstyled flashes/resizing), and preserves
 * injected links across Astro View Transitions so subsequent navigations never
 * strip and re-fetch them.
 */

const LAZY_ATTR = "data-lazy-stylesheet";
const PERSIST_HOOK_KEY = Symbol.for("spheres-wiki:lazy-stylesheet-persist");
const FALLBACK_TIMEOUT_MS = 1500;

const loadedHrefs = new Set<string>();
const pendingHrefs = new Map<string, Promise<boolean>>();

function ensureBeforeSwapPersistence(): void {
  if (typeof document === "undefined" || typeof globalThis === "undefined") {
    return;
  }
  const host = globalThis as typeof globalThis & {
    [PERSIST_HOOK_KEY]?: boolean;
  };
  if (host[PERSIST_HOOK_KEY]) return;
  host[PERSIST_HOOK_KEY] = true;

  document.addEventListener("astro:before-swap", (event) => {
    const newDoc = (event as Event & { newDocument?: Document }).newDocument;
    if (!newDoc?.head) return;
    for (const link of document.head.querySelectorAll<HTMLLinkElement>(
      `link[rel="stylesheet"][${LAZY_ATTR}="true"]`,
    )) {
      const href = link.getAttribute("href");
      if (!href) continue;
      const existsInNext = [
        ...newDoc.head.querySelectorAll<HTMLLinkElement>(
          'link[rel="stylesheet"]',
        ),
      ].some((candidate) => candidate.getAttribute("href") === href);
      if (existsInNext) continue;
      const clone = newDoc.createElement("link");
      clone.rel = "stylesheet";
      clone.setAttribute("href", href);
      clone.setAttribute(LAZY_ATTR, "true");
      newDoc.head.appendChild(clone);
    }
  });
}

function findHeadStylesheet(href: string): HTMLLinkElement | null {
  for (const link of document.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]',
  )) {
    if (link.getAttribute("href") === href) return link;
  }
  return null;
}

export function isStylesheetLoaded(href: string): boolean {
  if (!href) return true;
  if (typeof document === "undefined") return false;
  const existing = findHeadStylesheet(href);
  if (existing?.sheet) {
    loadedHrefs.add(href);
    pendingHrefs.delete(href);
    return true;
  }
  return loadedHrefs.has(href);
}

export function isStylesheetPending(href: string): boolean {
  if (!href || typeof document === "undefined") return false;
  const existing = findHeadStylesheet(href);
  if (existing?.sheet) {
    loadedHrefs.add(href);
    pendingHrefs.delete(href);
    return false;
  }
  return pendingHrefs.has(href);
}

export function ensureStylesheet(href: string): Promise<boolean> {
  if (!href || typeof document === "undefined") return Promise.resolve(true);
  ensureBeforeSwapPersistence();

  const existing = findHeadStylesheet(href);
  if (existing) {
    if (existing.sheet || loadedHrefs.has(href)) {
      loadedHrefs.add(href);
      pendingHrefs.delete(href);
      return Promise.resolve(true);
    }
    const inFlight = pendingHrefs.get(href);
    if (inFlight) return inFlight;
  }

  const link = existing ?? document.createElement("link");
  if (!existing) {
    link.rel = "stylesheet";
    link.setAttribute("href", href);
    link.setAttribute(LAZY_ATTR, "true");
  }

  let settled = false;
  const promise = new Promise<boolean>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (markLoaded: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      link.removeEventListener("load", onLoad);
      link.removeEventListener("error", onError);
      pendingHrefs.delete(href);
      if (markLoaded) {
        loadedHrefs.add(href);
      } else if (
        !link.sheet &&
        (!existing || link.getAttribute(LAZY_ATTR) === "true")
      ) {
        link.remove();
      }
      resolve(markLoaded);
    };
    const onLoad = () => finish(true);
    const onError = () => finish(false);
    link.addEventListener("load", onLoad, { once: true });
    link.addEventListener("error", onError, { once: true });
    timer = setTimeout(() => finish(Boolean(link.sheet)), FALLBACK_TIMEOUT_MS);
    if (!existing) {
      document.head.appendChild(link);
    }
    if (link.sheet) {
      finish(true);
    }
  });

  if (!settled) {
    pendingHrefs.set(href, promise);
  }
  return promise;
}
