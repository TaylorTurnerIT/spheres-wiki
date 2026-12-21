// Universal display preferences for @spheres-wiki/core.
// Owns reading scale and collapsible card density, with optional first-party
// root-domain cookie mirroring so display settings stay synchronized across
// partner subdomains.

import type { CoreCardView } from "../contracts/entryPolicy";

export type CardView = CoreCardView;

export const CONTENT_SCALE_STEPS = [
  85, 90, 95, 100, 105, 110, 115, 120, 125,
] as const;

export const DEFAULT_CONTENT_SCALE = 100;
export const DEFAULT_CARD_VIEW: CardView = "full";
export const DEFAULT_SHOW_RECENT_HISTORY = true;

/** @public Storage keys for universal reading-display preferences. */
export const UI_PREF_KEYS = {
  contentScale: "pref:content-scale",
  cardView: "pref:sphere-card-view",
  showRecentHistory: "pref:show-recent-history",
} as const;

/** @public First-party shared cookie name for cross-subdomain UI preferences. */
export const SHARED_UI_COOKIE_NAME = "sw_ui";

/** @public Parsed payload stored in the shared UI cookie. */
export interface SharedUiCookiePayload {
  scale?: number;
  cardView?: CardView;
  theme?: string;
  showRecentHistory?: boolean;
}

type ReadableStorage = Pick<Storage, "getItem">;

/** Validate a stored or requested content scale percentage (85..125 step 5). */
export function normalizeContentScale(raw: unknown): number {
  const str = typeof raw === "number" ? String(raw) : String(raw ?? "").trim();
  if (!/^\d+$/.test(str)) return DEFAULT_CONTENT_SCALE;
  const parsed = Number.parseInt(str, 10);
  return (CONTENT_SCALE_STEPS as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_CONTENT_SCALE;
}

/** Validate a stored or requested collapsible card view (`"compact"` or default `"full"`). */
export function normalizeCardView(raw: unknown): CardView {
  return String(raw ?? "").trim() === "compact" ? "compact" : "full";
}

/** Validate a stored or requested recent history visibility preference (default `true`). */
export function normalizeShowRecentHistory(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  return String(raw ?? "").trim() !== "false";
}

/** @public Parse the lightweight first-party shared UI cookie if present. */
export function readSharedUiCookie(
  cookieString: string | undefined = typeof document !== "undefined"
    ? document.cookie
    : undefined,
): SharedUiCookiePayload {
  if (!cookieString) return {};
  const parts = cookieString.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${SHARED_UI_COOKIE_NAME}=`)) continue;
    const rawValue = trimmed.slice(SHARED_UI_COOKIE_NAME.length + 1);
    try {
      const parsed = JSON.parse(decodeURIComponent(rawValue)) as Record<
        string,
        unknown
      >;
      const out: SharedUiCookiePayload = {};
      if (parsed.scale !== undefined) {
        out.scale = normalizeContentScale(parsed.scale);
      }
      if (parsed.cardView !== undefined) {
        out.cardView = normalizeCardView(parsed.cardView);
      }
      if (typeof parsed.theme === "string" && parsed.theme.trim()) {
        out.theme = parsed.theme.trim();
      }
      if (typeof parsed.showRecentHistory === "boolean") {
        out.showRecentHistory = parsed.showRecentHistory;
      }
      return out;
    } catch {
      return {};
    }
  }
  return {};
}

/** @public Resolve the cookie domain when running on a shared multi-wiki root domain. */
export function resolveSharedCookieDomain(
  hostname: string | undefined = typeof location !== "undefined"
    ? location.hostname
    : undefined,
  rootDomain?: string,
): string | null {
  const cleanRoot = rootDomain?.trim().toLowerCase();
  if (!hostname || !cleanRoot) return null;
  const host = hostname.toLowerCase();
  if (host === cleanRoot || host.endsWith(`.${cleanRoot}`)) {
    return `.${cleanRoot}`;
  }
  return null;
}

function buildSharedCookieHeader(
  value: string,
  domain: string | null,
  maxAgeSeconds: number,
): string {
  const domainPart = domain ? `; Domain=${domain}` : "";
  const securePart = domain ? "; Secure" : "";
  return `${SHARED_UI_COOKIE_NAME}=${value}; Path=/${domainPart}; Max-Age=${maxAgeSeconds}; SameSite=Lax${securePart}`;
}

/** @public Format a Set-Cookie string for universal UI preferences on a shared root domain. */
export function formatSharedUiCookie(
  payload: SharedUiCookiePayload,
  domain: string | null,
  maxAgeSeconds = 60 * 60 * 24 * 365,
): string {
  return buildSharedCookieHeader(
    encodeURIComponent(JSON.stringify(payload)),
    domain,
    maxAgeSeconds,
  );
}

/** @public Format an expiring Set-Cookie string that deletes the shared UI cookie. */
export function formatExpiredSharedUiCookie(domain: string | null): string {
  return buildSharedCookieHeader("", domain, 0);
}

function hasRawSharedUiCookie(cookieString: string | undefined): boolean {
  if (!cookieString) return false;
  return cookieString
    .split(";")
    .some((part) => part.trim().startsWith(`${SHARED_UI_COOKIE_NAME}=`));
}

function applyPatchField<K extends keyof SharedUiCookiePayload>(
  target: SharedUiCookiePayload,
  key: K,
  value: SharedUiCookiePayload[K] | undefined,
  isDefault: boolean,
): void {
  if (value === undefined) return;
  if (isDefault) delete target[key];
  else target[key] = value;
}

function mergeSharedUiPayload(
  existing: SharedUiCookiePayload,
  patch: Partial<SharedUiCookiePayload>,
): SharedUiCookiePayload {
  const merged: SharedUiCookiePayload = { ...existing };
  applyPatchField(
    merged,
    "scale",
    patch.scale,
    patch.scale === DEFAULT_CONTENT_SCALE,
  );
  applyPatchField(
    merged,
    "cardView",
    patch.cardView,
    patch.cardView === DEFAULT_CARD_VIEW,
  );
  const cleanTheme = patch.theme?.trim();
  applyPatchField(
    merged,
    "theme",
    cleanTheme,
    !cleanTheme || cleanTheme === "system",
  );
  applyPatchField(
    merged,
    "showRecentHistory",
    patch.showRecentHistory,
    patch.showRecentHistory === DEFAULT_SHOW_RECENT_HISTORY,
  );
  return merged;
}

/**
 * Merge a partial UI preference update into the shared first-party cookie when
 * running on a host matching `rootDomain`. Expires the cookie with `Max-Age=0`
 * when no non-default fields remain. No-op on localhost or when unset.
 */
export function syncSharedUiCookie(
  patch: Partial<SharedUiCookiePayload>,
  rootDomain?: string,
): void {
  if (typeof document === "undefined") return;
  const domain = resolveSharedCookieDomain(undefined, rootDomain);
  if (!domain) return;
  const rawCookie = document.cookie;
  const hadCookie = hasRawSharedUiCookie(rawCookie);
  const merged = mergeSharedUiPayload(readSharedUiCookie(rawCookie), patch);
  let nextCookie: string | null = null;
  if (Object.keys(merged).length === 0) {
    if (hadCookie) {
      nextCookie = formatExpiredSharedUiCookie(domain);
    }
  } else {
    nextCookie = formatSharedUiCookie(merged, domain);
  }
  if (nextCookie !== null) {
    document.cookie = nextCookie;
  }
}

/** Compact filter token for serialized payloads (omits `"core"` / empty). */
export function compactProvenance(
  provenance: string | null | undefined,
): string | undefined {
  const trimmed = provenance?.trim() ?? "";
  return !trimmed || trimmed === "core" ? undefined : trimmed;
}

function resolveReadableStorage(
  storage?: ReadableStorage | null,
): ReadableStorage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function readStoredUiPref<T>(
  key: string,
  normalize: (raw: unknown) => T,
  fallbackFromCookie: (cookie: SharedUiCookiePayload) => T | undefined,
  defaultValue: T,
  storage?: ReadableStorage | null,
  cookieString?: string,
): T {
  const store = resolveReadableStorage(storage);
  if (store) {
    try {
      const stored = store.getItem(key);
      if (stored !== null) return normalize(stored);
    } catch {
      // Storage unavailable
    }
  }
  const fromCookie = readSharedUiCookie(cookieString);
  return fallbackFromCookie(fromCookie) ?? defaultValue;
}

/**
 * @public Read a saved theme preference from storage (treating empty or
 * whitespace-only values as unset) with shared-cookie fallback.
 */
export function readStoredTheme(
  storageKey: string,
  storage?: ReadableStorage | null,
  cookieString?: string,
): string | null {
  const store = resolveReadableStorage(storage);
  if (store) {
    try {
      const stored = store.getItem(storageKey);
      const trimmed = typeof stored === "string" ? stored.trim() : "";
      if (trimmed) return trimmed;
    } catch {
      // Storage unavailable
    }
  }
  const fromCookie = readSharedUiCookie(cookieString).theme;
  return fromCookie ? fromCookie.trim() || null : null;
}

/** Read content scale from storage with optional shared-cookie fallback. */
export function readStoredContentScale(
  storage?: ReadableStorage | null,
  cookieString?: string,
): number {
  return readStoredUiPref(
    UI_PREF_KEYS.contentScale,
    normalizeContentScale,
    (cookie) => cookie.scale,
    DEFAULT_CONTENT_SCALE,
    storage,
    cookieString,
  );
}

/** Read default card view from storage with optional shared-cookie fallback. */
export function readStoredCardView(
  storage?: ReadableStorage | null,
  cookieString?: string,
): CardView {
  return readStoredUiPref(
    UI_PREF_KEYS.cardView,
    normalizeCardView,
    (cookie) => cookie.cardView,
    DEFAULT_CARD_VIEW,
    storage,
    cookieString,
  );
}

/** Read recent history strip visibility from storage with optional shared-cookie fallback. */
export function readStoredShowRecentHistory(
  storage?: ReadableStorage | null,
  cookieString?: string,
): boolean {
  return readStoredUiPref(
    UI_PREF_KEYS.showRecentHistory,
    normalizeShowRecentHistory,
    (cookie) => cookie.showRecentHistory,
    DEFAULT_SHOW_RECENT_HISTORY,
    storage,
    cookieString,
  );
}
