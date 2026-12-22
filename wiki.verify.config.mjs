/**
 * Site-level verification configuration for `scripts/spheres-verify.mjs` (Gate C5)
 * and the individual validator scripts (`validate.mjs`, `check-content-routes.mjs`,
 * `check-toc.mjs`, and companion checks).
 * Partner wikis provide their own `wiki.verify.config.mjs` with the same shape.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { SPHERES_UX_FUZZ_CONFIG } from "./scripts/lib/ux-fuzzer-config.mjs";
import { SITE_ORIGIN, SYSTEMS } from "./sites/spheres/src/config/site.ts";
import { wikiThemeConfig } from "./sites/spheres/src/config/wiki.theme.config.ts";
import { SPHERES_SMOKE_CONFIG } from "./tests/e2e/view-transition-smoke.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.join(rootDir, "sites/spheres");
const playerSystems = new Set(Object.keys(SYSTEMS));

export default {
  siteSlug: "spheres",
  origin: SITE_ORIGIN,
  rootDir,
  siteDir,
  contentDir: path.join(siteDir, "src/content"),
  assetsDir: path.join(siteDir, "src/assets"),
  assetsDirs: [
    path.join(siteDir, "src/assets"),
    path.join(rootDir, "packages/spheres/src/assets"),
  ],
  distDir: path.join(rootDir, "dist"),
  designMdPath: path.join(rootDir, "DESIGN.md"),
  themeConfig: wikiThemeConfig,
  links: {
    basePath: "/",
    origin: SITE_ORIGIN,
  },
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
  contentValidation: async () => {
    const [
      { inferFromPath },
      { validateClassTable },
      { SPHERES_TAG_RULE_OPTIONS },
      { BODY_MARKUP_RULES },
    ] = await Promise.all([
      import("./sites/spheres/src/spheres/lib/inferFromPath.ts"),
      import("./scripts/lib/class-table-validation.mjs"),
      import("./scripts/lib/tag-validation.mjs"),
      import("./scripts/lib/wikidot-markup-rules.mjs"),
    ]);
    const builtinTags = new Set([
      "extraordinary",
      "supernatural",
      "spell-like",
      "advanced",
      "sphere",
    ]);
    return {
      inferFromPath,
      validEditions: new Set(["polished", "ultimate", "original"]),
      editionSystems: new Set(["power"]),
      builtinTags,
      isSyntheticTag: (tag) => builtinTags.has(tag) || tag.endsWith("-sphere"),
      bodyMarkupRules: BODY_MARKUP_RULES,
      tagRuleOptions: SPHERES_TAG_RULE_OPTIONS,
      validateClassTable,
      validBookLicenses: new Set(["ogl-1.0a", "cc-by-4.0"]),
    };
  },
  routes: async () => {
    const { createSpheresRouteCheckConfig } = await import(
      "./scripts/lib/spheres-verify-routes.mjs"
    );
    return createSpheresRouteCheckConfig();
  },
  performance: async () => {
    const { createSpheresPerformanceConfig } = await import(
      "./scripts/lib/spheres-verify-performance.mjs"
    );
    return createSpheresPerformanceConfig();
  },
  identity: async () => {
    const [
      { inferFromPath },
      { assignSystemUniqueIds, buildIdentityCollisionReport },
    ] = await Promise.all([
      import("./sites/spheres/src/spheres/lib/inferFromPath.ts"),
      import("./sites/spheres/src/spheres/lib/entryIdentity.ts"),
    ]);
    return {
      reportPath: path.join(rootDir, "docs/identity-collision-report.json"),
      reportSource: "sites/spheres/src/content",
      reportGeneratedAt: "2026-08-28",
      editionSystems: new Set(["power"]),
      inferFromPath,
      assignSystemUniqueIds,
      buildIdentityCollisionReport,
    };
  },
  smoke: SPHERES_SMOKE_CONFIG,
  uxFuzz: SPHERES_UX_FUZZ_CONFIG,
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
