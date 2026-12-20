/**
 * Safe URL and History helpers preserving Astro View Transitions `history.state`.
 * Side-effect free on import.
 */

interface UpdateUrlOptions {
  params?: URLSearchParams | Record<string, string | null | undefined>;
  hash?: string | null;
  clearHash?: boolean;
  pathname?: string;
}

function normalizeHash(
  hash: string | null | undefined,
  clearHash?: boolean,
): string {
  if (clearHash || hash === null) return "";
  if (hash === undefined) {
    return typeof window !== "undefined" ? window.location.hash : "";
  }
  const trimmed = hash.trim();
  if (!trimmed || trimmed === "#") return "";
  return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

function toSearchString(params: UpdateUrlOptions["params"]): string {
  if (params === undefined) {
    return typeof window !== "undefined" ? window.location.search : "";
  }
  const search =
    params instanceof URLSearchParams ? params : new URLSearchParams();
  if (!(params instanceof URLSearchParams)) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== null && value !== undefined && value !== "") {
        search.set(key, value);
      }
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

function buildUpdatedUrl(options: UpdateUrlOptions): string {
  const pathname =
    options.pathname ??
    (typeof window !== "undefined" ? window.location.pathname : "/");
  const search = toSearchString(options.params);
  const hash = normalizeHash(options.hash, options.clearHash);
  return `${pathname}${search}${hash}`;
}

/**
 * Call `history.replaceState` while always preserving `history.state`
 * (required by Astro View Transitions). Skips no-op updates.
 */
export function replaceUrlPreservingState(nextUrl: string): void {
  if (typeof window === "undefined") return;
  const resolved = nextUrl.startsWith("#")
    ? `${window.location.pathname}${window.location.search}${nextUrl}`
    : nextUrl.startsWith("?")
      ? `${window.location.pathname}${nextUrl}`
      : nextUrl;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (resolved === current) return;
  try {
    window.history.replaceState(window.history.state, "", resolved);
  } catch {
    // Ignore history rate-limit / SecurityError in restricted environments.
  }
}

/** Update query parameters and/or hash while preserving `history.state`. */
export function syncQueryAndHash(options: UpdateUrlOptions): void {
  replaceUrlPreservingState(buildUpdatedUrl(options));
}

/** Decode a URI component without throwing `URIError` on malformed input. */
export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
