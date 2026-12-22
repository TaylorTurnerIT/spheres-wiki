import {
  composeWikiPlugins,
  getRegisteredEntryTypes,
} from "@spheres-wiki/core/content/pluginRegistry";
import { createCorePlugin } from "@spheres-wiki/core/plugins/corePlugin";
import { createPf1ePlugin } from "@spheres-wiki/pf1e/plugins/pf1ePlugin";
import { SYSTEMS } from "@/config/site";
import { createSpheresPlugin } from "@/spheres/plugins/spheresPlugin";

/**
 * Sibling-system prefixes whose archive content is converted into validated
 * `src/content/` collections before public pages are built for them.
 */
export const STAGED_SYSTEMS: ReadonlySet<string> = new Set([
  "mythic",
  "strange-magic",
  "cthulhu-mythos",
  "creature-templates",
  "pact-magic",
  "gonzo",
  "akashic",
  "jade-oath",
  "other-options",
]);

/** System ids that appear as the first directory segment in content paths. */
export const SPHERES_KNOWN_SYSTEMS: ReadonlySet<string> = new Set([
  ...Object.keys(SYSTEMS),
  "pf1e",
  ...STAGED_SYSTEMS,
]);

/** Systems whose classes and class/archetype features generate public routes. */
export const SPHERES_ROUTABLE_SYSTEMS: ReadonlySet<string> = new Set(
  Object.keys(SYSTEMS),
);

/** Canonical article route overrides that bypass `/{system}/articles/{id}/` or `/articles/{id}/`. */
export const SPHERES_CANONICAL_ARTICLE_ROUTES: Readonly<
  Record<string, string>
> = {
  about: "/about/",
  "community-resources": "/community-resources/",
  legal: "/legal/",
  privacy: "/privacy/",
  "power/using-spheres-of-power": "/power/using-spheres-of-power/",
  "power/how-to-build-spherecaster": "/power/how-to-build-spherecaster/",
  "power/casting-traditions": "/power/casting-traditions/",
};

/** Composed `core` + `pf1e` + `spheres` plugin registry for spheres.wiki. */
export const SPHERES_PLUGIN_REGISTRY = composeWikiPlugins([
  createCorePlugin({
    canonicalArticleRoutes: SPHERES_CANONICAL_ARTICLE_ROUTES,
  }),
  createPf1ePlugin(),
  createSpheresPlugin(),
]);

/** Canonical registered entry types derived directly from `SPHERES_PLUGIN_REGISTRY`. */
export const SPHERES_ENTRY_TYPES: readonly string[] = getRegisteredEntryTypes(
  SPHERES_PLUGIN_REGISTRY,
);
