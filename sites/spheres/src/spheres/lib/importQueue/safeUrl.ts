import {
  hasControlChars,
  isSafeRootRelativePath,
} from "@/spheres/lib/importQueue/schema";

const HTTP_SCHEME_RE = /^https?:\/\//i;
const MAILTO_SCHEME_RE = /^mailto:/i;

/** Verified Wikidot hostnames allowed for outbound source links. */
const ALLOWED_WIKIDOT_HOSTS: ReadonlySet<string> = new Set([
  "spheresofpower.wikidot.com",
]);

/** Return true for well-formed http/https URLs without control characters. */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed) || !HTTP_SCHEME_RE.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/** Return true for safe href values inside sanitized import-queue markup. */
export function isSafeQueueHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;
  if (trimmed.startsWith("#")) return true;
  if (trimmed.startsWith("/")) return isSafeRootRelativePath(trimmed);
  if (HTTP_SCHEME_RE.test(trimmed)) return isSafeHttpUrl(trimmed);
  if (MAILTO_SCHEME_RE.test(trimmed)) {
    try {
      return new URL(trimmed).protocol === "mailto:";
    } catch {
      return false;
    }
  }
  return false;
}

/** Allow only HTTPS URLs on verified Wikidot hosts with no credentials or custom ports. */
export function safeWikidotUrl(raw: string | null | undefined): string | null {
  if (!raw || hasControlChars(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username !== "" || parsed.password !== "") return null;
    if (parsed.port !== "") return null;
    if (!ALLOWED_WIKIDOT_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Prepend a non-root base prefix to a root-relative path if not already present. */
export function resolveBaseHref(href: string, basePrefix: string): string {
  const cleanBase = basePrefix.replace(/\/+$/, "");
  if (!cleanBase) return href;
  if (href === cleanBase || href.startsWith(`${cleanBase}/`)) return href;
  return `${cleanBase}${href.startsWith("/") ? href : `/${href}`}`;
}

/** Resolve a validated root-relative live page path against the site base URL. */
export function resolveLivePageUrl(
  liveHref: string | null | undefined,
  baseUrl: string,
): string | null {
  if (!isSafeRootRelativePath(liveHref)) return null;
  return resolveBaseHref(liveHref, baseUrl.replace(/\/+$/, ""));
}
