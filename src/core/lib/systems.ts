// Core SSR/SSG system helpers reading from `virtual:wiki-config/site`.
// Client bundles must NOT import this module (use serialized `data-systems` or `systemKey.ts`).
import { wikiSiteConfig } from "virtual:wiki-config/site";
import type { WikiSystemConfig } from "@/core/contracts/wikiConfig";
import { buildSystemIdIndex, systemIdKey } from "./systemKey";

export { buildSystemIdIndex, systemIdKey };

/** Returns getStaticPaths-compatible params for every registered system. */
export function getSystemPaths(): Array<{ params: { system: string } }> {
  return Object.keys(wikiSiteConfig.systems).map((id) => ({
    params: { system: id },
  }));
}

/** Resolves a system id to its registry entry, or undefined if unknown. */
export function resolveSystem(id: string): WikiSystemConfig | undefined {
  return wikiSiteConfig.systems[id];
}

/** Whether classes under `id` generate public routes (false for carrier-only systems like `pf1e`). */
export function isRoutableClassSystem(id: string): boolean {
  return wikiSiteConfig.systems[id]?.routableClasses === true;
}

/**
 * Returns the Pagefind filter value for the given system.
 * Format matches the data-pagefind-filter attribute: "system:<Label>"
 * e.g. "system:Spheres of Power"
 */
export function getSystemSearchFilter(id: string): string {
  const system = wikiSiteConfig.systems[id];
  if (!system) return `system:${id}`;
  return `system:${system.label}`;
}

/**
 * CSS class key for a system id ("champions" → "champ"), from the SYSTEMS
 * registry (V53). Use instead of inline `=== 'champions' ? 'champ'` ternaries.
 */
export function systemCssKey(id: string): string {
  return wikiSiteConfig.systems[id]?.cssKey ?? id;
}

/** Minimal system metadata serialized to `data-systems` for client browse/filter islands. */
export interface ClientSystemSummary {
  readonly route: string;
  readonly shortLabel: string;
  readonly cssKey: string;
}

export function buildClientSystemsMap(): Record<string, ClientSystemSummary> {
  const out: Record<string, ClientSystemSummary> = {};
  for (const [id, cfg] of Object.entries(wikiSiteConfig.systems)) {
    out[id] = {
      route: cfg.route,
      shortLabel: cfg.shortLabel,
      cssKey: cfg.cssKey,
    };
  }
  return out;
}
