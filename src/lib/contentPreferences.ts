import { SYSTEMS } from "@/config/site";
import { publisherSlug } from "@/lib/bookCuration";
import type { BookMeta } from "@/lib/types";

/**
 * Neutral publisher-based content filtering and reading preferences (#90, #109).
 *
 * Classification policy:
 * 1. Unknown / missing book metadata, built-in (`__built-in__`, `__system__`),
 *    or base Pathfinder rules (`Paizo`): `"core"` — always visible.
 * 2. Otherwise emits whitespace-separated neutral filter tokens:
 *    - `"pub:<publisherSlug>"`
 *    - `"april-fools"` when `/-04-01$/.test(publishedDate)`
 *    - `"original"` when `book.edition === "original"`
 */
export type ContentProvenance = string;

export interface ContentPreferences {
  hiddenPublishers: string[];
  showAprilFools: boolean;
  powerEdition: "ultimate" | "original";
  contentScale: number;
}

export const PREF_STORAGE_PREFIX = "pref:";

export const PREF_KEYS = {
  hiddenPublishers: `${PREF_STORAGE_PREFIX}hidden-publishers`,
  showAprilFools: `${PREF_STORAGE_PREFIX}show-april-fools`,
  powerEdition: `${PREF_STORAGE_PREFIX}power-edition`,
  contentScale: `${PREF_STORAGE_PREFIX}content-scale`,
} as const;

export const CONTENT_SCALE_STEPS = [
  85, 90, 95, 100, 105, 110, 115, 120, 125,
] as const;

export const DEFAULT_CONTENT_SCALE = 100;

const LEGACY_PREF_KINDS = ["polished", "third-party", "april-fools"] as const;
const LEGACY_PATTERN = /^pref:.*-(polished|third-party|april-fools)$/;

/** Validate a stored or requested content scale percentage (85..125 step 5). */
export function normalizeContentScale(raw: unknown): number {
  const str = typeof raw === "number" ? String(raw) : String(raw ?? "").trim();
  if (!/^\d+$/.test(str)) return DEFAULT_CONTENT_SCALE;
  const parsed = Number.parseInt(str, 10);
  return (CONTENT_SCALE_STEPS as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_CONTENT_SCALE;
}

/** Classify a book's metadata into `"core"` or space-separated neutral filter tokens. */
export function classifyBookProvenance(
  book?: Pick<
    BookMeta,
    "slug" | "publisher" | "publishedDate" | "edition"
  > | null,
): ContentProvenance {
  if (!book) return "core";
  const slug = (book.slug ?? "").trim().toLowerCase();
  const publisher = (book.publisher ?? "").trim();
  const publishedDate = (book.publishedDate ?? "").trim();

  if (
    slug === "__built-in__" ||
    publisher === "__system__" ||
    publisher === "Paizo" ||
    publisher === "" ||
    publisher === "Unknown"
  ) {
    return "core";
  }

  const pubSlug = publisherSlug(publisher);
  if (!pubSlug) return "core";

  const tokens = [`pub:${pubSlug}`];
  if (/-04-01$/.test(publishedDate)) {
    tokens.push("april-fools");
  }
  if (book.edition === "original") {
    tokens.push("original");
  }
  return tokens.join(" ");
}

/** Build the default content preferences (all publishers visible, Ultimate Power, 100% scale). */
export function buildDefaultPreferences(): ContentPreferences {
  return {
    hiddenPublishers: [],
    showAprilFools: true,
    powerEdition: "ultimate",
    contentScale: DEFAULT_CONTENT_SCALE,
  };
}

function getStorage(
  storage?: Pick<Storage, "getItem"> | null,
): Pick<Storage, "getItem"> | null {
  if (storage !== undefined) return storage;
  return typeof globalThis.localStorage !== "undefined"
    ? globalThis.localStorage
    : null;
}

function parseHiddenPublishers(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const slug = item.trim();
      if (slug) seen.add(slug);
    }
    return [...seen];
  } catch {
    return [];
  }
}

/** Read the active preference state from storage, falling back cleanly to defaults. */
export function readPreferences(
  storage?: Pick<Storage, "getItem"> | null,
): ContentPreferences {
  const prefs = buildDefaultPreferences();
  const store = getStorage(storage);
  if (!store) return prefs;

  try {
    prefs.hiddenPublishers = parseHiddenPublishers(
      store.getItem(PREF_KEYS.hiddenPublishers),
    );
    if (store.getItem(PREF_KEYS.showAprilFools) === "false") {
      prefs.showAprilFools = false;
    }
    if (store.getItem(PREF_KEYS.powerEdition) === "original") {
      prefs.powerEdition = "original";
    }
    prefs.contentScale = normalizeContentScale(
      store.getItem(PREF_KEYS.contentScale),
    );
  } catch {
    // Ignore storage access failures in restricted environments.
  }
  return prefs;
}

/** Persist non-default preferences and remove keys that match defaults. */
export function savePreferences(
  prefs: ContentPreferences,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage
        : null;
  if (!store) return;

  try {
    if (prefs.hiddenPublishers.length === 0) {
      store.removeItem(PREF_KEYS.hiddenPublishers);
    } else {
      store.setItem(
        PREF_KEYS.hiddenPublishers,
        JSON.stringify(prefs.hiddenPublishers),
      );
    }

    if (prefs.showAprilFools) {
      store.removeItem(PREF_KEYS.showAprilFools);
    } else {
      store.setItem(PREF_KEYS.showAprilFools, "false");
    }

    if (prefs.powerEdition === "ultimate") {
      store.removeItem(PREF_KEYS.powerEdition);
    } else {
      store.setItem(PREF_KEYS.powerEdition, "original");
    }

    const scale = normalizeContentScale(prefs.contentScale);
    if (scale === DEFAULT_CONTENT_SCALE) {
      store.removeItem(PREF_KEYS.contentScale);
    } else {
      store.setItem(PREF_KEYS.contentScale, String(scale));
    }
  } catch {
    // Ignore storage access failures in restricted environments.
  }
}

type ResettableStorage = Pick<Storage, "removeItem"> &
  Partial<Pick<Storage, "length" | "key">>;

function removeLegacyPreferenceKeys(store: ResettableStorage): void {
  store.removeItem(`${PREF_STORAGE_PREFIX}power-original`);
  store.removeItem(`${PREF_STORAGE_PREFIX}power-ultimate`);
  for (const system of Object.keys(SYSTEMS)) {
    for (const kind of LEGACY_PREF_KINDS) {
      store.removeItem(`${PREF_STORAGE_PREFIX}${system}-${kind}`);
    }
  }
  if (typeof store.length !== "number" || typeof store.key !== "function") {
    return;
  }
  const extraKeys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && LEGACY_PATTERN.test(k)) extraKeys.push(k);
  }
  for (const k of extraKeys) store.removeItem(k);
}

/** Clear all active and legacy `pref:*` keys from storage and return defaults. */
export function resetAllPreferences(
  storage?: ResettableStorage | null,
): ContentPreferences {
  const store =
    storage !== undefined
      ? storage
      : typeof globalThis.localStorage !== "undefined"
        ? globalThis.localStorage
        : null;

  if (store) {
    try {
      for (const key of Object.values(PREF_KEYS)) {
        store.removeItem(key);
      }
      removeLegacyPreferenceKeys(store);
    } catch {
      // Ignore storage access failures in restricted environments.
    }
  }
  return buildDefaultPreferences();
}

/** Return true if any content exclusion preference is active. */
export function hasActivePreferenceExclusions(
  prefs: ContentPreferences,
): boolean {
  return prefs.hiddenPublishers.length > 0 || !prefs.showAprilFools;
}

function isTokenVisible(token: string, prefs: ContentPreferences): boolean {
  if (token === "april-fools") return prefs.showAprilFools;
  if (token === "original") return prefs.powerEdition === "original";
  if (token.startsWith("pub:")) {
    const slug = token.slice(4);
    return !slug || !prefs.hiddenPublishers.includes(slug);
  }
  return true;
}

/**
 * Evaluate whether an entry with `filterToken` should be visible
 * under the active preference state. Missing or `"core"` tokens always fail open.
 */
export function isEntryVisibleForPreferences(
  _system: string | null | undefined,
  filterToken: string | null | undefined,
  prefs: ContentPreferences,
): boolean {
  const trimmed = filterToken?.trim() ?? "";
  if (!trimmed || trimmed === "core") {
    return true;
  }
  return trimmed.split(/\s+/).every((token) => isTokenVisible(token, prefs));
}

/** Compact filter token for serialized payloads (omits `"core"` / empty). */
export function compactProvenance(
  provenance: string | null | undefined,
): string | undefined {
  const trimmed = provenance?.trim() ?? "";
  return !trimmed || trimmed === "core" ? undefined : trimmed;
}
