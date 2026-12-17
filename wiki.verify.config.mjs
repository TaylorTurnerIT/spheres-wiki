/**
 * Site-level verification configuration for `scripts/spheres-verify.mjs` (Gate C5).
 * Partner wikis provide their own `wiki.verify.config.mjs` with the same shape.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEMS } from "./src/config/site.ts";
import { wikiThemeConfig } from "./src/config/wiki.theme.config.ts";
import { SPHERES_SMOKE_CONFIG } from "./tests/e2e/view-transition-smoke.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const playerSystems = new Set(Object.keys(SYSTEMS));

export default {
  siteSlug: "spheres",
  rootDir,
  contentDir: path.join(rootDir, "src/content"),
  distDir: path.join(rootDir, "dist"),
  designMdPath: path.join(rootDir, "DESIGN.md"),
  themeConfig: wikiThemeConfig,
  toc: {
    hubRouteMatcher: (relPath) => {
      const parts = relPath.split("/");
      return (
        parts.length === 3 &&
        playerSystems.has(parts[0]) &&
        parts[2] === "index.html"
      );
    },
  },
  smoke: SPHERES_SMOKE_CONFIG,
  staticCommands: ["bun run check:static"],
  contentCommands: ["bun run check:content"],
  distCommands: [
    "bun scripts/check-compiled-themes.mjs",
    "bun scripts/check-content-routes.mjs",
    "bun scripts/check-links.mjs",
    "bun scripts/check-toc.mjs",
    "bun scripts/check-performance.mjs",
  ],
  browserCommands: ["bun run test:browser", "bun run test:ux-fuzz"],
};
