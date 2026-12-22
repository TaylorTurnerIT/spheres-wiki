#!/usr/bin/env node
/** Verify that every public content entry has a generated detail route. */
import { verifyContentRoutes } from "./lib/content-routes-check.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const config = await loadVerifyConfig();
const routes = await resolveConfigSection(config.routes, config);

if (!routes) {
  throw new Error("Missing `routes` configuration in wiki.verify.config.mjs.");
}

const resolved = await routes.resolveEntriesForRouteCheck(config.contentDir);
const entries = Array.isArray(resolved) ? resolved : resolved.entries;
const entryCount = Array.isArray(resolved)
  ? entries.length
  : (resolved.recordCount ?? entries.length);

const result = verifyContentRoutes(config.distDir, entries, {
  routeFor: (entry) => routes.routeFor(entry, resolved),
  isHiddenEntry: routes.isHiddenEntry,
  seoAssertions: routes.seoAssertions,
  sitemapExclusions: routes.sitemapExclusions,
  requireSitemap: routes.requireSitemap,
});

if (!result.passed) {
  if (result.missing.length > 0) {
    console.error(
      `Content route check failed: ${result.missing.length} missing route(s).`,
    );
    for (const item of result.missing.slice(0, 200)) console.error(`- ${item}`);
  }
  if (result.seoFailures.length > 0) {
    console.error(
      `SEO and fragment output check failed: ${result.seoFailures.length} issue(s).`,
    );
    for (const item of result.seoFailures) console.error(`- ${item}`);
  }
  process.exit(1);
}

console.log(`Content route and SEO checks passed for ${entryCount} entries.`);
