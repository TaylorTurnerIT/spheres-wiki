import { publisherSlug } from "@spheres-wiki/core/lib/bookCuration";
import type { PagefindFilterValue } from "@spheres-wiki/core/lib/pagefindClient";
import {
  type CardView,
  CONTENT_SCALE_STEPS,
  compactProvenance,
  DEFAULT_CARD_VIEW,
  DEFAULT_CONTENT_SCALE,
  DEFAULT_SHOW_RECENT_HISTORY,
  normalizeCardView,
  normalizeContentScale,
  readStoredCardView,
  readStoredContentScale,
  readStoredShowRecentHistory,
  syncSharedUiCookie,
} from "@spheres-wiki/core/lib/preferencesUi";
import {
  SHARED_UI_COOKIE_DOMAIN,
  SPHERES_SYSTEM_ALIASES,
  SPHERES_SYSTEM_IDS,
} from "@/spheres/lib/preferenceConstants";
import type { BookMeta, PowerEdition } from "@/spheres/types";

/**
 * Neutral publisher-based content filtering and reading preferences (#90, #109).
 *
 * Classification policy:
 * 1. Unknown / missing book metadata, built-in (`__built-in__`, `__system__`),
 *    or base Pathfinder rules (`Paizo`): `"core"` — always visible.
 * 2. Otherwise emits whitespace-separated neutral filter tokens:
 *    - `"pub:<publisherSlug>"`
 *    - `"april-fools"` when `/-04-01$/.test(publishedDate)`
 *    - `"edition:polished"`, `"edition:ultimate"` or `"edition:original"` when
 *      effective edition is set and `system` is undefined or `"power"`
 *    - `"superseded:polished"` when a Polished rework replaces this Ultimate entry
 *      (hidden in Polished mode unless the rework's publisher is hidden)
 */
type ContentProvenance = string;

export type SphereCardView = CardView;

export interface ContentPreferences {
  hiddenPublishers: string[];
  showAprilFools: boolean;
  powerEdition: PowerEdition;
  contentScale: number;
  sphereCardView: SphereCardView;
  showRecentHistory: boolean;
  showUnverifiedImports: boolean;
}

const PREF_STORAGE_PREFIX = "pref:";

export const PREF_KEYS = {
  hiddenPublishers: `${PREF_STORAGE_PREFIX}hidden-publishers`,
  showAprilFools: `${PREF_STORAGE_PREFIX}show-april-fools`,
  powerEdition: `${PREF_STORAGE_PREFIX}power-edition`,
  contentScale: `${PREF_STORAGE_PREFIX}content-scale`,
  sphereCardView: `${PREF_STORAGE_PREFIX}sphere-card-view`,
  showRecentHistory: `${PREF_STORAGE_PREFIX}show-recent-history`,
  showUnverifiedImports: `${PREF_STORAGE_PREFIX}show-unverified-imports`,
} as const;

export {
  CONTENT_SCALE_STEPS,
  compactProvenance,
  DEFAULT_CONTENT_SCALE,
  normalizeContentScale,
};

/** Default initial state for collapsible talent and feat cards on sphere pages. */
export const DEFAULT_SPHERE_CARD_VIEW: SphereCardView = DEFAULT_CARD_VIEW;

/** Validate a stored or requested sphere card view (`"compact"` or default `"full"`). */
export const normalizeSphereCardView = normalizeCardView;

/** Edition shown when no `pref:power-edition` key is stored. */
export const DEFAULT_POWER_EDITION: PowerEdition = "polished";

const LEGACY_PREF_KINDS = ["polished", "third-party", "april-fools"] as const;
const LEGACY_SYSTEM_ENTRIES = SPHERES_SYSTEM_IDS.flatMap((system) =>
  LEGACY_PREF_KINDS.map((kind) => ({
    key: `${PREF_STORAGE_PREFIX}${system}-${kind}`,
    kind,
  })),
);
const LEGACY_POWER_KEYS = [
  `${PREF_STORAGE_PREFIX}power-original`,
  `${PREF_STORAGE_PREFIX}power-ultimate`,
] as const;
const LEGACY_PATTERN = /^pref:.*-(polished|third-party|april-fools)$/;
/** Publisher of the Diamond-Polished reworks; hiding it restores Ultimate entries. */
export const DRS_PUBLISHER_SLUG = "diamond-recreational-studios";
const LEGACY_DRS_SLUG = DRS_PUBLISHER_SLUG;
const LEGACY_THIRD_PARTY_SLUGS = [
  "studio-m",
  "lost-spheres-publishing",
  "legendary-games",
] as const;

type ReadableStorage = Pick<Storage, "getItem"> &
  Partial<Pick<Storage, "setItem" | "removeItem" | "length" | "key">>;

interface LegacyPreferenceSummary {
  hasLegacy: boolean;
  hideAprilFools: boolean;
  hideDrs: boolean;
  hideThirdParty: boolean;
  powerOriginal: boolean;
}

const NON_POWER_SYSTEMS = new Set(["might", "guile", "champions", "pf1e"]);

function normalizeSystemId(
  system: string | null | undefined,
): string | undefined {
  const trimmed = system?.trim().toLowerCase();
  if (!trimmed) return undefined;
  return SPHERES_SYSTEM_ALIASES.get(trimmed) ?? trimmed;
}

function isCoreBook(slug: string, publisher: string): boolean {
  return (
    slug === "__built-in__" ||
    publisher === "__system__" ||
    publisher === "Paizo" ||
    publisher === "" ||
    publisher === "Unknown"
  );
}

/** Token for an Ultimate entry that a Polished rework replaces. */
const SUPERSEDED_POLISHED_TOKEN = "superseded:polished";

/** Resolve an entry's effective Power edition (`undefined` for non-Power systems). */
export function resolveEffectivePowerEdition(
  book?: Pick<BookMeta, "edition"> | null,
  entryEdition?: PowerEdition,
  system?: string | null,
  options?: { allowSystemless?: boolean },
): PowerEdition | undefined {
  const normalizedSystem = normalizeSystemId(system);
  if (normalizedSystem === undefined) {
    return options?.allowSystemless
      ? (entryEdition ?? book?.edition)
      : undefined;
  }
  if (normalizedSystem !== "power") {
    return undefined;
  }
  return entryEdition ?? book?.edition;
}

/**
 * Classify an entry's book, optional per-entry edition override, and system into
 * `"core"` or space-separated neutral filter tokens.
 * Non-Power systems never receive `edition:*` tokens.
 */
export function classifyEntryProvenance(
  book?: Pick<
    BookMeta,
    "slug" | "publisher" | "publishedDate" | "edition"
  > | null,
  entryEdition?: PowerEdition,
  system?: string | null,
  options?: { omitEdition?: boolean; supersededByPolished?: boolean },
): ContentProvenance {
  if (!book) return "core";
  const slug = (book.slug ?? "").trim().toLowerCase();
  const publisher = (book.publisher ?? "").trim();
  const publishedDate = (book.publishedDate ?? "").trim();

  if (isCoreBook(slug, publisher)) return "core";

  const pubSlug = publisherSlug(publisher);
  if (!pubSlug) return "core";

  const tokens = [`pub:${pubSlug}`];
  if (/-04-01$/.test(publishedDate)) {
    tokens.push("april-fools");
  }
  if (!options?.omitEdition) {
    const effectiveEdition = resolveEffectivePowerEdition(
      book,
      entryEdition,
      system,
    );
    if (effectiveEdition) {
      tokens.push(`edition:${effectiveEdition}`);
    }
  }
  const normalizedSystem = normalizeSystemId(system);
  if (options?.supersededByPolished && normalizedSystem === "power") {
    tokens.push(SUPERSEDED_POLISHED_TOKEN);
  }
  return tokens.join(" ");
}

/**
 * Classify provenance for an intrinsic child card (sphere base ability, class
 * trait, or archetype trait) rendered on an owning page. Omits `edition:*` when
 * the child belongs to the same effective Power edition as its owner so direct-
 * linked pages stay coherent in the opposite edition while preserving publisher
 * and April Fools filters. Cross-edition children retain their `edition:*` token.
 */
export function classifyChildCardProvenance(
  childBook:
    | Pick<BookMeta, "slug" | "publisher" | "publishedDate" | "edition">
    | null
    | undefined,
  childEdition: PowerEdition | undefined,
  system: string | null | undefined,
  ownerEdition: PowerEdition | undefined,
  supersededByPolished = false,
): ContentProvenance {
  const effectiveChild = resolveEffectivePowerEdition(
    childBook,
    childEdition,
    system,
  );
  const sameEdition =
    effectiveChild !== undefined && effectiveChild === ownerEdition;
  return classifyEntryProvenance(childBook, childEdition, system, {
    omitEdition: sameEdition,
    supersededByPolished,
  });
}

/** Classify a book's metadata into `"core"` or space-separated neutral filter tokens. */
export function classifyBookProvenance(
  book?: Pick<
    BookMeta,
    "slug" | "publisher" | "publishedDate" | "edition"
  > | null,
): ContentProvenance {
  if (!book) return "core";
  return classifyEntryProvenance(book, undefined, "power");
}

/** Build the default content preferences (all publishers visible, Polished Power, 100% scale, full sphere cards, recent history on, unverified imports off). */
export function buildDefaultPreferences(): ContentPreferences {
  return {
    hiddenPublishers: [],
    showAprilFools: true,
    powerEdition: DEFAULT_POWER_EDITION,
    contentScale: DEFAULT_CONTENT_SCALE,
    sphereCardView: DEFAULT_SPHERE_CARD_VIEW,
    showRecentHistory: DEFAULT_SHOW_RECENT_HISTORY,
    showUnverifiedImports: false,
  };
}

function resolveStorage<T extends object>(storage?: T | null): T | null {
  if (storage !== undefined) return storage;
  try {
    return typeof globalThis.localStorage !== "undefined"
      ? (globalThis.localStorage as unknown as T)
      : null;
  } catch {
    return null;
  }
}

function applyLegacyKind(
  summary: LegacyPreferenceSummary,
  kind: (typeof LEGACY_PREF_KINDS)[number],
  val: string,
): void {
  if (val !== "false") return;
  if (kind === "april-fools") summary.hideAprilFools = true;
  else if (kind === "polished") summary.hideDrs = true;
  else summary.hideThirdParty = true;
}

function readLegacyPreferences(
  store: ReadableStorage,
): LegacyPreferenceSummary {
  const summary: LegacyPreferenceSummary = {
    hasLegacy: false,
    hideAprilFools: false,
    hideDrs: false,
    hideThirdParty: false,
    powerOriginal: false,
  };
  const orig = store.getItem(LEGACY_POWER_KEYS[0]);
  const ult = store.getItem(LEGACY_POWER_KEYS[1]);
  if (orig !== null || ult !== null) summary.hasLegacy = true;
  if (orig === "true") summary.powerOriginal = true;

  for (const entry of LEGACY_SYSTEM_ENTRIES) {
    const val = store.getItem(entry.key);
    if (val === null) continue;
    summary.hasLegacy = true;
    applyLegacyKind(summary, entry.kind, val);
  }
  return summary;
}

function buildLegacyHiddenPublishers(
  legacy: LegacyPreferenceSummary,
): string[] {
  const hidden: string[] = [];
  if (legacy.hideDrs) hidden.push(LEGACY_DRS_SLUG);
  if (legacy.hideThirdParty) hidden.push(...LEGACY_THIRD_PARTY_SLUGS);
  return hidden;
}

function applyLegacyFields(
  store: ReadableStorage,
  prefs: ContentPreferences,
  legacy: LegacyPreferenceSummary,
): void {
  if (store.getItem(PREF_KEYS.hiddenPublishers) === null) {
    prefs.hiddenPublishers = buildLegacyHiddenPublishers(legacy);
  }
  if (
    store.getItem(PREF_KEYS.showAprilFools) === null &&
    legacy.hideAprilFools
  ) {
    prefs.showAprilFools = false;
  }
  if (store.getItem(PREF_KEYS.powerEdition) === null && legacy.powerOriginal) {
    prefs.powerEdition = "original";
  }
}

function persistMigratedPreferences(
  store: ReadableStorage,
  prefs: ContentPreferences,
): void {
  if (
    typeof store.setItem !== "function" ||
    typeof store.removeItem !== "function"
  ) {
    return;
  }
  const rwStore = store as Pick<Storage, "setItem" | "removeItem"> &
    Partial<Pick<Storage, "length" | "key">>;
  savePreferences(prefs, rwStore);
  removeLegacyPreferenceKeys(rwStore);
}

function migrateLegacyPreferences(
  store: ReadableStorage,
  prefs: ContentPreferences,
): void {
  const legacy = readLegacyPreferences(store);
  if (!legacy.hasLegacy) return;
  applyLegacyFields(store, prefs, legacy);
  persistMigratedPreferences(store, prefs);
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

/** Options for {@link readPreferences}. */
interface ReadPreferencesOptions {
  /**
   * Whether to fall back to the cross-subdomain `sw_ui` cookie (`document.cookie`)
   * for UI layout prefs (`contentScale`, `sphereCardView`). Disable on hot filter
   * paths that only inspect content visibility rules to avoid repeated cookie IPC.
   */
  includeUiCookie?: boolean;
}

let cachedPrefs: ContentPreferences | null = null;
let cachedWithUiCookie = false;
let cacheFlushScheduled = false;
let legacyMigrationChecked = false;
let legacyCheckedLength = -1;
let cacheInvalidationBound = false;

function clonePreferences(prefs: ContentPreferences): ContentPreferences {
  return {
    ...prefs,
    hiddenPublishers: [...prefs.hiddenPublishers],
  };
}

function invalidatePreferencesCache(resetLegacyCheck = false): void {
  cachedPrefs = null;
  cachedWithUiCookie = false;
  if (resetLegacyCheck) {
    legacyMigrationChecked = false;
    legacyCheckedLength = -1;
  }
}

function scheduleCacheMicrotaskFlush(): void {
  if (cacheFlushScheduled || typeof queueMicrotask !== "function") return;
  cacheFlushScheduled = true;
  queueMicrotask(() => {
    cacheFlushScheduled = false;
    cachedPrefs = null;
    cachedWithUiCookie = false;
  });
}

function ensureCacheInvalidationListeners(): void {
  if (cacheInvalidationBound) return;
  cacheInvalidationBound = true;
  if (typeof window !== "undefined") {
    window.addEventListener("storage", () => {
      invalidatePreferencesCache(true);
    });
  }
  if (typeof document !== "undefined") {
    const clear = () => invalidatePreferencesCache(true);
    document.addEventListener("spheres:preferences-applied", clear);
    document.addEventListener("spheres:unverified-imports-changed", clear);
    document.addEventListener("astro:before-swap", () => {
      invalidatePreferencesCache(false);
    });
  }
}

function readPreferencesFromStore(
  store: ReadableStorage,
  includeUiPrefs: boolean,
  includeUiCookie: boolean,
  checkLegacy: boolean,
): ContentPreferences {
  const prefs = buildDefaultPreferences();
  try {
    const storeLength = typeof store.length === "number" ? store.length : -1;
    if (storeLength === 0 && !includeUiCookie) {
      return prefs;
    }
    if (storeLength !== 0) {
      prefs.hiddenPublishers = parseHiddenPublishers(
        store.getItem(PREF_KEYS.hiddenPublishers),
      );
      if (store.getItem(PREF_KEYS.showAprilFools) === "false") {
        prefs.showAprilFools = false;
      }
      const storedEdition = store.getItem(PREF_KEYS.powerEdition);
      if (storedEdition === "original" || storedEdition === "ultimate") {
        prefs.powerEdition = storedEdition;
      }
      prefs.showUnverifiedImports =
        store.getItem(PREF_KEYS.showUnverifiedImports) === "true";
    }
    if (includeUiPrefs) {
      const needsCookieFallback =
        includeUiCookie &&
        (storeLength === 0 ||
          store.getItem(PREF_KEYS.contentScale) === null ||
          store.getItem(PREF_KEYS.sphereCardView) === null ||
          store.getItem(PREF_KEYS.showRecentHistory) === null);
      const cookieString =
        needsCookieFallback && typeof document !== "undefined"
          ? document.cookie
          : "";
      prefs.contentScale = readStoredContentScale(store, cookieString);
      prefs.sphereCardView = readStoredCardView(store, cookieString);
      prefs.showRecentHistory = readStoredShowRecentHistory(
        store,
        cookieString,
      );
    }
    if (checkLegacy && storeLength !== 0) {
      migrateLegacyPreferences(store, prefs);
    }
  } catch {
    // Ignore storage access failures in restricted environments.
  }
  return prefs;
}

/** Read the active preference state from storage, migrating legacy `pref:*` keys if present. */
export function readPreferences(
  storage?: ReadableStorage | null,
  options: ReadPreferencesOptions = {},
): ContentPreferences {
  const store = resolveStorage<ReadableStorage>(storage);
  if (!store) return buildDefaultPreferences();

  const useDefaultCache = storage === undefined;
  const includeUiPrefs = options.includeUiCookie !== false;
  const includeUiCookie = includeUiPrefs && useDefaultCache;

  if (useDefaultCache) {
    ensureCacheInvalidationListeners();
    if (cachedPrefs && (!includeUiPrefs || cachedWithUiCookie)) {
      return clonePreferences(cachedPrefs);
    }
    const storeLength = typeof store.length === "number" ? store.length : -1;
    const shouldCheckLegacy =
      !legacyMigrationChecked ||
      (storeLength >= 0 && storeLength !== legacyCheckedLength);
    const prefs = readPreferencesFromStore(
      store,
      includeUiPrefs,
      includeUiCookie,
      shouldCheckLegacy,
    );
    legacyMigrationChecked = true;
    legacyCheckedLength =
      typeof store.length === "number" ? store.length : storeLength;
    cachedPrefs = clonePreferences(prefs);
    cachedWithUiCookie = includeUiPrefs;
    scheduleCacheMicrotaskFlush();
    return prefs;
  }

  return readPreferencesFromStore(store, includeUiPrefs, false, true);
}

/** Persist non-default preferences and remove keys that match defaults. */
export function savePreferences(
  prefs: ContentPreferences,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  const store =
    resolveStorage<Pick<Storage, "setItem" | "removeItem">>(storage);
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

    if (prefs.powerEdition === DEFAULT_POWER_EDITION) {
      store.removeItem(PREF_KEYS.powerEdition);
    } else {
      store.setItem(PREF_KEYS.powerEdition, prefs.powerEdition);
    }

    const scale = normalizeContentScale(prefs.contentScale);
    if (scale === DEFAULT_CONTENT_SCALE) {
      store.removeItem(PREF_KEYS.contentScale);
    } else {
      store.setItem(PREF_KEYS.contentScale, String(scale));
    }

    const sphereCardView = normalizeSphereCardView(prefs.sphereCardView);
    if (sphereCardView === DEFAULT_SPHERE_CARD_VIEW) {
      store.removeItem(PREF_KEYS.sphereCardView);
    } else {
      store.setItem(PREF_KEYS.sphereCardView, sphereCardView);
    }

    if (prefs.showRecentHistory) {
      store.removeItem(PREF_KEYS.showRecentHistory);
    } else {
      store.setItem(PREF_KEYS.showRecentHistory, "false");
    }

    if (prefs.showUnverifiedImports) {
      store.setItem(PREF_KEYS.showUnverifiedImports, "true");
    } else {
      store.removeItem(PREF_KEYS.showUnverifiedImports);
    }

    if (storage === undefined) {
      syncSharedUiCookie(
        {
          scale,
          cardView: sphereCardView,
          showRecentHistory: prefs.showRecentHistory,
        },
        SHARED_UI_COOKIE_DOMAIN,
      );
      invalidatePreferencesCache(false);
    }
  } catch {
    // Ignore storage access failures in restricted environments.
  }
}

type ResettableStorage = Pick<Storage, "removeItem"> &
  Partial<Pick<Storage, "length" | "key">>;

function collectExtraLegacyKeys(store: ResettableStorage): string[] {
  if (typeof store.length !== "number" || typeof store.key !== "function") {
    return [];
  }
  const activeKeys = new Set<string>(Object.values(PREF_KEYS));
  const extraKeys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && !activeKeys.has(k) && LEGACY_PATTERN.test(k)) extraKeys.push(k);
  }
  return extraKeys;
}

function removeLegacyPreferenceKeys(store: ResettableStorage): void {
  for (const key of LEGACY_POWER_KEYS) store.removeItem(key);
  for (const entry of LEGACY_SYSTEM_ENTRIES) store.removeItem(entry.key);
  for (const key of collectExtraLegacyKeys(store)) store.removeItem(key);
}

/** Clear all active and legacy `pref:*` keys from storage and return defaults. */
export function resetAllPreferences(
  storage?: ResettableStorage | null,
): ContentPreferences {
  const store = resolveStorage<ResettableStorage>(storage);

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
  if (storage === undefined) {
    syncSharedUiCookie(
      {
        scale: DEFAULT_CONTENT_SCALE,
        cardView: DEFAULT_CARD_VIEW,
        showRecentHistory: DEFAULT_SHOW_RECENT_HISTORY,
      },
      SHARED_UI_COOKIE_DOMAIN,
    );
    invalidatePreferencesCache(true);
  }
  return buildDefaultPreferences();
}

/** Return true if any content exclusion preference is active. */
export function hasActivePreferenceExclusions(
  prefs: ContentPreferences,
): boolean {
  return (
    prefs.hiddenPublishers.length > 0 ||
    !prefs.showAprilFools ||
    prefs.powerEdition !== DEFAULT_POWER_EDITION
  );
}

function isEditionTokenVisible(
  token: string,
  prefs: ContentPreferences,
  ignoreEdition: boolean,
): boolean {
  if (ignoreEdition) return true;
  const mode = prefs.powerEdition;
  switch (token) {
    case "edition:polished":
      return mode === "polished";
    case "edition:ultimate":
      // Polished mode layers the reworks over the Ultimate corpus.
      return mode === "polished" || mode === "ultimate";
    case "edition:original":
    case "original":
      return mode === "original";
    case SUPERSEDED_POLISHED_TOKEN:
      // Hiding the rework publisher restores the plain Ultimate entry.
      return !(
        mode === "polished" &&
        !prefs.hiddenPublishers.includes(DRS_PUBLISHER_SLUG)
      );
    default:
      return true;
  }
}

function isTokenVisible(
  token: string,
  prefs: ContentPreferences,
  ignoreEdition = false,
): boolean {
  if (token === "april-fools") return prefs.showAprilFools;
  if (
    token === "original" ||
    token === SUPERSEDED_POLISHED_TOKEN ||
    token.startsWith("edition:")
  ) {
    return isEditionTokenVisible(token, prefs, ignoreEdition);
  }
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
  system: string | null | undefined,
  filterToken: string | null | undefined,
  prefs: ContentPreferences,
): boolean {
  const trimmed = filterToken?.trim() ?? "";
  if (!trimmed || trimmed === "core") {
    return true;
  }
  const normalizedSystem = normalizeSystemId(system);
  const ignoreEdition =
    normalizedSystem !== undefined && NON_POWER_SYSTEMS.has(normalizedSystem);
  return trimmed
    .split(/\s+/)
    .every((token) => isTokenVisible(token, prefs, ignoreEdition));
}

/**
 * Build native Pagefind compound visibility filters matching the active
 * content preferences so excluded publishers, April Fools items, and inactive
 * Power editions are pruned before fetching result chunks.
 */
export function buildPagefindPreferenceFilters(
  prefs: ContentPreferences,
): Record<string, PagefindFilterValue> {
  const filters: Record<string, PagefindFilterValue> = {};
  if (prefs.hiddenPublishers.length > 0) {
    filters.publisher = { none: [...prefs.hiddenPublishers] };
  }
  if (!prefs.showAprilFools) {
    filters.aprilFools = { none: ["true"] };
  }
  const drsHidden = prefs.hiddenPublishers.includes(DRS_PUBLISHER_SLUG);
  if (prefs.powerEdition === "original") {
    filters.edition = { none: ["ultimate", "polished"] };
  } else if (prefs.powerEdition === "ultimate") {
    filters.edition = { none: ["original", "polished"] };
  } else {
    filters.edition = { none: ["original"] };
    if (!drsHidden) {
      filters.superseded = { none: ["polished"] };
    }
  }
  return filters;
}
