// src/lib/searchData.ts
// Metadata dictionary and helpers for search UI, quick-search panel, and SSR cards.

import { resolveSystemGroupLabel } from "@/core/contracts/searchRegistry";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "@/spheres/searchConfig";

export const SEARCH_TYPE_LABELS: Record<string, string> = {
  ...SPHERES_SEARCH_CLIENT_CONFIG.kindLabels,
};

export const SEARCH_TYPE_ORDER: readonly string[] =
  SPHERES_SEARCH_CLIENT_CONFIG.kindOrder;

export function getSphereSubtitle(system?: string): string {
  return resolveSystemGroupLabel(
    SPHERES_SEARCH_CLIENT_CONFIG,
    system,
    "Sphere",
  );
}
