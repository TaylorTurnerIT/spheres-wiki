import { composeWikiPlugins } from "@spheres-wiki/core/content/pluginRegistry";
import { createCorePlugin } from "@spheres-wiki/core/plugins/corePlugin";
import { createPf1ePlugin } from "@spheres-wiki/pf1e/plugins/pf1ePlugin";
import { SYSTEMS } from "../config/site";
import { createAkashicPlugin } from "./plugins/akashicPlugin";

export const AKASHIC_KNOWN_SYSTEMS: ReadonlySet<string> = new Set([
  ...Object.keys(SYSTEMS),
  "pf1e",
]);

export const AKASHIC_ROUTABLE_SYSTEMS: ReadonlySet<string> = new Set(
  Object.keys(SYSTEMS),
);

const AKASHIC_CANONICAL_ARTICLE_ROUTES: Readonly<Record<string, string>> = {
  "veils/veilweaving-rules": "/rules/",
};

export const AKASHIC_PLUGIN_REGISTRY = composeWikiPlugins([
  createCorePlugin({
    canonicalArticleRoutes: AKASHIC_CANONICAL_ARTICLE_ROUTES,
  }),
  createPf1ePlugin(),
  createAkashicPlugin(),
]);
