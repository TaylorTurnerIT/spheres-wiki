/**
 * Lightweight safe URL and same-origin fetch boundaries for client-side search,
 * browse, and catalog modules. Pure/side-effect free on import.
 */

// biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally rejects ASCII control chars in URLs
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/**
 * Validate that a URL string is safe for `href` navigation.
 * Rejects control characters, protocol-relative prefixes, backslash tricks,
 * and every scheme other than `http:` and `https:`.
 */
export function isSafeHref(raw: string): boolean {
  if (typeof raw !== "string" || CONTROL_CHAR_RE.test(raw)) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("\\\\") ||
    trimmed.startsWith("/\\") ||
    trimmed.startsWith("\\/")
  ) {
    return false;
  }
  if (SCHEME_RE.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  return true;
}

/** Return a trimmed safe href, or `fallback` when empty or unsafe. */
export function sanitizeHref(
  raw: string | null | undefined,
  fallback = "#",
): string {
  if (typeof raw !== "string" || !isSafeHref(raw)) return fallback;
  return raw.trim();
}

function resolveBaseUrl(baseHref?: string): URL | null {
  const candidate =
    baseHref ?? (typeof window !== "undefined" ? window.location.href : "");
  if (!candidate || CONTROL_CHAR_RE.test(candidate)) return null;
  try {
    const base = new URL(candidate);
    if (base.protocol !== "http:" && base.protocol !== "https:") return null;
    return base;
  } catch {
    return null;
  }
}

/** Return true iff `raw` is a safe `http:`/`https:` URL sharing the base origin and protocol. */
export function isSameOriginUrl(raw: string, baseHref?: string): boolean {
  if (!isSafeHref(raw)) return false;
  const base = resolveBaseUrl(baseHref);
  if (!base) return false;
  try {
    const parsed = new URL(raw.trim(), base);
    return parsed.protocol === base.protocol && parsed.origin === base.origin;
  } catch {
    return false;
  }
}

/** Fetch response text from a verified same-origin URL, blocking cross-origin redirects. */
export async function fetchSameOriginText(
  rawUrl: string,
  options?: { signal?: AbortSignal; baseHref?: string },
): Promise<string> {
  if (!isSameOriginUrl(rawUrl, options?.baseHref)) {
    throw new Error(`Blocked cross-origin or unsafe URL: ${rawUrl}`);
  }
  const response = await fetch(rawUrl.trim(), {
    credentials: "same-origin",
    redirect: "follow",
    signal: options?.signal,
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  if (response.url && !isSameOriginUrl(response.url, options?.baseHref)) {
    throw new Error(`Blocked cross-origin redirect: ${response.url}`);
  }
  return response.text();
}
