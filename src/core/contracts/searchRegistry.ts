// Public EntryKindRegistry and SearchClientConfig contracts for @spheres-wiki/core.
// Replaces duplicated entry-kind wiring across search, quick-search, tag browse,
// tag detail, and /pages/ indexes with one serializable descriptor registry.
import type { WikiSystemConfig } from "./wikiConfig";

export type EntryKindIndexMode = "page" | "manifest-only";

export interface SearchClientSystemMeta {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly cssKey: string;
  readonly route: string;
  readonly sphereLabel: string;
}

export interface SearchClientKindMeta {
  readonly id: string;
  readonly label: string;
  readonly pluralLabel?: string;
  readonly order: number;
  readonly indexMode: EntryKindIndexMode;
  readonly quickMax?: number;
}

export interface SearchClientFacetMeta {
  readonly id: string;
  readonly label: string;
  readonly placeholder: string;
}

export interface SearchClientConfig {
  readonly systems: Readonly<Record<string, SearchClientSystemMeta>>;
  readonly kinds: readonly SearchClientKindMeta[];
  readonly kindLabels: Readonly<Record<string, string>>;
  readonly kindOrder: readonly string[];
  readonly manifestOnlyTypes: readonly string[];
  readonly facets: readonly SearchClientFacetMeta[];
}

/** @public Build-time entry-kind descriptor contract for Gate 2 search/tag extraction. */
export interface EntryKindDescriptor<
  TEntry = Record<string, unknown>,
  TMaps = unknown,
> {
  readonly id: string;
  readonly label: string;
  readonly pluralLabel?: string;
  readonly order: number;
  readonly indexMode: EntryKindIndexMode;
  readonly quickMax?: number;
  readonly getEntries: (maps: TMaps) => Iterable<TEntry>;
  readonly getHref: (entry: TEntry, maps: TMaps) => string;
}

export function buildSearchClientConfig(
  systems: Readonly<Record<string, WikiSystemConfig>>,
  kinds: readonly SearchClientKindMeta[],
  facets: readonly SearchClientFacetMeta[] = [],
): SearchClientConfig {
  const sortedKinds = [...kinds].sort((a, b) => a.order - b.order);
  const systemMeta: Record<string, SearchClientSystemMeta> = {};
  for (const [id, cfg] of Object.entries(systems)) {
    systemMeta[id] = {
      id,
      label: cfg.label,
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
  };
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
