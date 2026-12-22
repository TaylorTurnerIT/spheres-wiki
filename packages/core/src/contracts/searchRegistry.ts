// Public EntryKindRegistry and SearchClientConfig contracts for @spheres-wiki/core.
// Replaces duplicated entry-kind wiring across search, quick-search, tag browse,
// tag detail, and /pages/ indexes with one serializable descriptor registry.
import type { WikiSystemConfig } from "./wikiConfig";

type EntryKindIndexMode = "page" | "manifest-only";

interface SearchClientSystemMeta {
  readonly id: string;
  readonly label: string;
  readonly cardLabel: string;
  readonly shortLabel: string;
  readonly cssKey: string;
  readonly route: string;
  readonly sphereLabel: string;
}

export interface SearchClientKindMeta {
  readonly id: string;
  readonly label: string;
  readonly pluralLabel?: string;
  /** Uppercase quick-search dropdown section heading (e.g. "SPHERES"). */
  readonly quickLabel?: string;
  readonly order: number;
  readonly indexMode: EntryKindIndexMode;
  /** Maximum results shown in the quick-search dropdown (omit to hide from quick groups). */
  readonly quickMax?: number;
  /** Include this entry kind in the quick-search JSON manifest. */
  readonly includeInQuickManifest?: boolean;
  /** Include this entry kind in `/tags/` system collection. */
  readonly includeInTagBrowse?: boolean;
  /** Include this entry kind in `/tags/[tag]/` detail tables. */
  readonly includeInTagDetail?: boolean;
}

export interface SearchClientFacetMeta {
  readonly id: string;
  readonly label: string;
  readonly placeholder: string;
}

/** @public Zero-result cross-wiki search fallback link configuration. */
export interface CrossWikiSearchFallback {
  /** Link label shown when local search returns zero results. */
  readonly label: string;
  /** URL template containing `{query}` placeholder (URL-encoded automatically). */
  readonly urlTemplate: string;
}

export interface SearchClientConfig {
  readonly systems: Readonly<Record<string, SearchClientSystemMeta>>;
  readonly kinds: readonly SearchClientKindMeta[];
  readonly kindLabels: Readonly<Record<string, string>>;
  readonly kindOrder: readonly string[];
  readonly manifestOnlyTypes: readonly string[];
  readonly facets: readonly SearchClientFacetMeta[];
  /** Optional zero-result handoff link to a sibling/network search page. */
  readonly crossWikiSearchFallback?: CrossWikiSearchFallback;
}

interface EntryManifestFields {
  readonly url: string;
  readonly title: string;
  readonly system: string;
  readonly sphere?: string;
  readonly tags?: string;
  readonly icon?: string;
  readonly subtitle?: string;
  readonly book?: string;
  readonly summary?: string;
  readonly image?: string;
}

/** @public Build-time entry-kind descriptor contract for Gate 2/4 search & tag extraction. */
export interface EntryKindDescriptor<TEntry = any, TStore = any>
  extends SearchClientKindMeta {
  readonly getEntries: (store: TStore) => Iterable<TEntry>;
  readonly getHref: (entry: TEntry, store: TStore) => string;
  readonly getSystem?: (entry: TEntry) => string | undefined;
  readonly getScopeKey?: (entry: TEntry) => string | undefined;
  readonly getCascadeIds?: (store: TStore) => ReadonlySet<string> | undefined;
  readonly getManifestFields?: (
    entry: TEntry,
    store: TStore,
  ) => EntryManifestFields | null;
  readonly getSphereId?: (entry: TEntry) => string | undefined;
  readonly getItemCategory?: (
    entry: TEntry,
  ) => { readonly label: string; readonly tagId: string } | undefined;
}

export function buildSearchClientConfig(
  systems: Readonly<Record<string, WikiSystemConfig>>,
  kinds: readonly SearchClientKindMeta[],
  facets: readonly SearchClientFacetMeta[] = [],
  options?: {
    readonly cardLabelOverrides?: Readonly<Record<string, string>>;
    readonly crossWikiSearchFallback?: CrossWikiSearchFallback;
  },
): SearchClientConfig {
  const sortedKinds = [...kinds].sort((a, b) => a.order - b.order);
  const systemMeta: Record<string, SearchClientSystemMeta> = {};
  for (const [id, cfg] of Object.entries(systems)) {
    systemMeta[id] = {
      id,
      label: cfg.label,
      cardLabel: options?.cardLabelOverrides?.[id] ?? cfg.label,
      shortLabel: cfg.shortLabel,
      cssKey: cfg.cssKey,
      route: cfg.route,
      sphereLabel: cfg.sphereLabel,
    };
  }

  const kindLabels: Record<string, string> = {};
  const kindOrder: string[] = [];
  const manifestOnlyTypes: string[] = [];
  for (const kind of sortedKinds) {
    kindLabels[kind.id] = kind.label;
    kindOrder.push(kind.id);
    if (kind.indexMode === "manifest-only") {
      manifestOnlyTypes.push(kind.id);
    }
  }

  return {
    systems: systemMeta,
    kinds: sortedKinds,
    kindLabels,
    kindOrder,
    manifestOnlyTypes,
    facets,
    ...(options?.crossWikiSearchFallback
      ? { crossWikiSearchFallback: options.crossWikiSearchFallback }
      : {}),
  };
}

/**
 * Format a cross-wiki zero-result search fallback URL safely.
 *
 * @public
 */
export function formatCrossWikiSearchFallbackUrl(
  urlTemplate: string,
  query: string,
): string {
  return urlTemplate.replaceAll("{query}", encodeURIComponent(query.trim()));
}

export function resolveSystemGroupLabel(
  config: SearchClientConfig,
  system?: string,
  fallback = "Sphere",
): string {
  const sysKey = (system || "").toLowerCase();
  if (!sysKey) return fallback;
  const match = Object.values(config.systems).find(
    (cfg) => sysKey.includes(cfg.id) || sysKey.includes(cfg.cssKey),
  );
  return match?.sphereLabel ?? fallback;
}

const EMPTY_SEARCH_CLIENT_CONFIG: SearchClientConfig = {
  systems: {},
  kinds: [],
  kindLabels: {},
  kindOrder: [],
  manifestOnlyTypes: [],
  facets: [],
};

let activeSearchClientConfig: SearchClientConfig = EMPTY_SEARCH_CLIENT_CONFIG;

export function registerSearchClientConfig(config: SearchClientConfig): void {
  activeSearchClientConfig = config;
}

export function getSearchClientConfig(): SearchClientConfig {
  return activeSearchClientConfig;
}

/**
 * Resolves `SearchClientConfig` from the nearest or document `[data-search-config]`
 * attribute, registering it as the active client config when present.
 *
 * @public
 */
export function resolveSearchClientConfig(
  anchor?: HTMLElement | null,
): SearchClientConfig {
  if (typeof document !== "undefined") {
    const host =
      anchor?.closest<HTMLElement>("[data-search-config]") ??
      document.querySelector<HTMLElement>("[data-search-config]");
    const raw = host?.dataset.searchConfig;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as SearchClientConfig;
        if (parsed && typeof parsed === "object" && parsed.systems) {
          registerSearchClientConfig(parsed);
          return parsed;
        }
      } catch {
        // Ignore malformed config attribute.
      }
    }
  }
  return getSearchClientConfig();
}
