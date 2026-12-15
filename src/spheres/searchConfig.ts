import { wikiSiteConfig } from "@/config/wiki.site.config";
import {
  buildSearchClientConfig,
  type SearchClientFacetMeta,
  type SearchClientKindMeta,
} from "@/core/contracts/searchRegistry";

const SPHERES_SEARCH_KINDS: readonly SearchClientKindMeta[] = [
  { id: "sphere", label: "Sphere", order: 1, indexMode: "page" },
  { id: "talent", label: "Talent", order: 2, indexMode: "page" },
  { id: "feat", label: "Feat", order: 3, indexMode: "page" },
  { id: "magic-item", label: "Magic Item", order: 4, indexMode: "page" },
  { id: "class", label: "Class", order: 5, indexMode: "page" },
  { id: "archetype", label: "Archetype", order: 6, indexMode: "page" },
  { id: "article", label: "Article", order: 7, indexMode: "page" },
  { id: "class-trait", label: "Trait", order: 8, indexMode: "page" },
  {
    id: "drawback",
    label: "Drawback",
    order: 9,
    indexMode: "manifest-only",
  },
  { id: "boon", label: "Boon", order: 10, indexMode: "manifest-only" },
  {
    id: "tradition",
    label: "Tradition",
    order: 11,
    indexMode: "manifest-only",
  },
];

const SPHERES_SEARCH_FACETS: readonly SearchClientFacetMeta[] = [
  { id: "system", label: "System", placeholder: "Any system…" },
  { id: "type", label: "Type", placeholder: "Any type…" },
  { id: "sphere", label: "Sphere", placeholder: "Any sphere…" },
  { id: "tag", label: "Tag", placeholder: "Any tag…" },
];

export const SPHERES_SEARCH_CLIENT_CONFIG = buildSearchClientConfig(
  wikiSiteConfig.systems,
  SPHERES_SEARCH_KINDS,
  SPHERES_SEARCH_FACETS,
);
