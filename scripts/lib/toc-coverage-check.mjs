/**
 * Portable post-build sidebar TOC coverage audit (Gate C5, V57).
 *
 * Replaces hardcoded `/{system}/{sphere}/index.html` matching with an injected
 * `hubRouteMatcher` and configurable tracked block classes.
 */

import fs from "node:fs";
import path from "node:path";

/** @public Default block classes whose `#id` entries must appear in `data-toc-item`. */
export const DEFAULT_TOC_TRACKED_CLASSES = [
  "talent-entry",
  "entry-card-block",
  "base-ability-block",
  "class-feature-block",
  "archetype-feature-block",
  "class-traits-section",
  "article-section",
  "equipment-section",
];

function findMatchingPages(dir, distDir, hubRouteMatcher) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findMatchingPages(fullPath, distDir, hubRouteMatcher));
      continue;
    }
    if (!entry.isFile() || entry.name !== "index.html") continue;
    const relPath = path.relative(distDir, fullPath).replaceAll(path.sep, "/");
    if (hubRouteMatcher(relPath)) results.push({ fullPath, relPath });
  }
  return results;
}

function findOrphansInHtml(html, relPath, trackedClasses) {
  const tocItems = new Set();
  for (const match of html.matchAll(/data-toc-item="([^"]+)"/g)) {
    tocItems.add(match[1]);
  }
  const orphans = [];
  for (const cls of trackedClasses) {
    const blockRegex = new RegExp(
      `class="[^"]*\\b${cls}\\b[^"]*"[^>]*\\bid="([^"]+)"`,
      "g",
    );
    for (const blockMatch of html.matchAll(blockRegex)) {
      const id = blockMatch[1];
      if (!tocItems.has(id)) {
        orphans.push({ cls, id, relPath });
      }
    }
  }
  return orphans;
}

/**
 * Verify that all tracked content blocks on matched hub pages appear in the sidebar TOC.
 *
 * @public
 * @param {string} distDir
 * @param {{
 *   hubRouteMatcher: (relPath: string) => boolean;
 *   trackedClasses?: readonly string[];
 *   allowEmpty?: boolean;
 * }} options
 * @returns {{ passed: boolean; pagesChecked: number; orphans: { cls: string; id: string; relPath: string }[]; errors: string[] }}
 */
export function verifyTocCoverage(distDir, options) {
  if (!fs.existsSync(distDir)) {
    return {
      passed: false,
      pagesChecked: 0,
      orphans: [],
      errors: ["dist/ does not exist. Run build first."],
    };
  }

  const trackedClasses = options.trackedClasses ?? DEFAULT_TOC_TRACKED_CLASSES;
  const pages = findMatchingPages(distDir, distDir, options.hubRouteMatcher);
  const errors = [];

  if (pages.length === 0 && !options.allowEmpty) {
    errors.push(
      "TOC audit failed — no generated hub pages matched the configured route shape.",
    );
    return { passed: false, pagesChecked: 0, orphans: [], errors };
  }

  const orphans = [];
  for (const page of pages) {
    const html = fs.readFileSync(page.fullPath, "utf8");
    orphans.push(...findOrphansInHtml(html, page.relPath, trackedClasses));
  }

  for (const orphan of orphans) {
    errors.push(
      `TOC-orphan: [${orphan.cls}] #${orphan.id} in ${orphan.relPath}`,
    );
  }

  return {
    passed: errors.length === 0,
    pagesChecked: pages.length,
    orphans,
    errors,
  };
}
