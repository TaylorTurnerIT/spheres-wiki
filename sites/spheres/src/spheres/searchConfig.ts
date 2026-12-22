import {
  buildSearchClientConfig,
  resolveSystemGroupLabel,
  type SearchClientFacetMeta,
  type SearchClientKindMeta,
} from "@spheres-wiki/core/contracts/searchRegistry";
import type { WikiSystemConfig } from "@spheres-wiki/core/contracts/wikiConfig";

// Minimal client-safe system descriptors so importing SPHERES_SEARCH_CLIENT_CONFIG
// in browser code never pulls wiki.site.config.ts or site.ts onto every route.
const SPHERES_SEARCH_SYSTEMS: Readonly<
  Record<
    string,
    Pick<
      WikiSystemConfig,
      "label" | "shortLabel" | "cssKey" | "route" | "sphereLabel"
    >
  >
> = {
  power: {
    label: "Spheres of Power",
    shortLabel: "Power",
    cssKey: "power",
    route: "/power/",
    sphereLabel: "Magic sphere",
  },
  might: {
    label: "Spheres of Might",
    shortLabel: "Might",
    cssKey: "might",
    route: "/might/",
    sphereLabel: "Combat sphere",
  },
  guile: {
    label: "Spheres of Guile",
    shortLabel: "Guile",
    cssKey: "guile",
    route: "/guile/",
    sphereLabel: "Skill sphere",
  },
  champions: {
    label: "Champions of the Spheres",
    shortLabel: "Champions",
    cssKey: "champ",
    route: "/champions/",
    sphereLabel: "Champion sphere",
  },
};

export const SPHERES_SEARCH_KINDS: readonly SearchClientKindMeta[] = [
  {
    id: "sphere",
    label: "Sphere",
    pluralLabel: "Spheres",
    quickLabel: "SPHERES",
    order: 1,
    indexMode: "page",
    quickMax: 2,
    includeInQuickManifest: true,
    includeInTagBrowse: true,
    includeInTagDetail: true,
  },
  {
    id: "talent",
    label: "Talent",
    pluralLabel: "Talents",
    quickLabel: "TALENTS",
    order: 2,
    indexMode: "page",
    quickMax: 2,
    includeInTagBrowse: true,
    includeInTagDetail: true,
  },
  {
    id: "feat",
    label: "Feat",
    pluralLabel: "Feats",
    quickLabel: "FEATS",
    order: 3,
    indexMode: "page",
    quickMax: 2,
    includeInTagBrowse: true,
    includeInTagDetail: true,
  },
  {
    id: "magic-item",
    label: "Magic Item",
    pluralLabel: "Magic Items",
    quickLabel: "MAGIC ITEMS",
    order: 4,
    indexMode: "page",
    quickMax: 2,
    includeInTagBrowse: true,
    includeInTagDetail: true,
  },
  {
    id: "class",
    label: "Class",
    pluralLabel: "Classes",
    quickLabel: "CLASSES",
    order: 5,
    indexMode: "page",
    quickMax: 2,
    includeInQuickManifest: true,
    includeInTagBrowse: true,
    includeInTagDetail: true,
  },
  {
    id: "archetype",
    label: "Archetype",
    pluralLabel: "Archetypes",
    quickLabel: "ARCHETYPES",
    order: 6,
    indexMode: "page",
    quickMax: 2,
  },
  {
    id: "article",
    label: "Article",
    pluralLabel: "Articles",
    quickLabel: "ARTICLES",
    order: 7,
    indexMode: "page",
    quickMax: 2,
    includeInQuickManifest: true,
  },
  {
    id: "class-trait",
    label: "Trait",
    pluralLabel: "Traits",
    quickLabel: "TRAITS",
    order: 8,
    indexMode: "page",
    quickMax: 2,
  },
  {
    id: "drawback",
    label: "Drawback",
    pluralLabel: "Drawbacks",
    order: 9,
    indexMode: "manifest-only",
    includeInQuickManifest: true,
    includeInTagDetail: true,
  },
  {
    id: "boon",
    label: "Boon",
    pluralLabel: "Boons",
    order: 10,
    indexMode: "manifest-only",
    includeInQuickManifest: true,
  },
  {
    id: "tradition",
    label: "Tradition",
    pluralLabel: "Traditions",
    order: 11,
    indexMode: "manifest-only",
    includeInQuickManifest: true,
  },
];

const SPHERES_SEARCH_FACETS: readonly SearchClientFacetMeta[] = [
  { id: "system", label: "System", placeholder: "Any system…" },
  { id: "type", label: "Type", placeholder: "Any type…" },
  { id: "sphere", label: "Sphere", placeholder: "Any sphere…" },
  { id: "tag", label: "Tag", placeholder: "Any tag…" },
];

export const SPHERES_SEARCH_CLIENT_CONFIG = buildSearchClientConfig(
  SPHERES_SEARCH_SYSTEMS as Readonly<Record<string, WikiSystemConfig>>,
  SPHERES_SEARCH_KINDS,
  SPHERES_SEARCH_FACETS,
  { cardLabelOverrides: { champions: "Champions" } },
);

export const SPHERES_QUICK_MANIFEST_TYPES = new Set(
  SPHERES_SEARCH_KINDS.filter((k) => k.includeInQuickManifest).map((k) => k.id),
);

export function getSphereSubtitle(system?: string): string {
  return resolveSystemGroupLabel(
    SPHERES_SEARCH_CLIENT_CONFIG,
    system,
    "Sphere",
  );
}
