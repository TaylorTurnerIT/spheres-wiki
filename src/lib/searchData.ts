// src/lib/searchData.ts
// Metadata dictionary and helpers for search UI, quick-search panel, and SSR cards.

import { SYSTEMS } from "@/config/site";

export const SEARCH_TYPE_LABELS: Record<string, string> = {
  sphere: "Sphere",
  talent: "Talent",
  feat: "Feat",
  "magic-item": "Magic Item",
  class: "Class",
  archetype: "Archetype",
  article: "Article",
  "class-trait": "Trait",
  drawback: "Drawback",
  boon: "Boon",
  tradition: "Tradition",
};

export const SEARCH_TYPE_ORDER: readonly string[] = [
  "sphere",
  "talent",
  "feat",
  "magic-item",
  "class",
  "archetype",
  "article",
  "class-trait",
  "drawback",
  "boon",
  "tradition",
];

export function getSphereSubtitle(system?: string): string {
  const sysKey = (system || "").toLowerCase();
  return (
    Object.entries(SYSTEMS).find(
      ([id, cfg]) => sysKey.includes(id) || sysKey.includes(cfg.cssKey),
    )?.[1].sphereLabel ?? "Sphere"
  );
}
