/**
 * Portable post-build content route, SEO, and sitemap verifier (Gate C5).
 *
 * Accepts any site's entries, route resolver (such as `CoreEntryStore.urlOf()`),
 * hidden-entry predicates, SEO regex assertions, and forbidden sitemap paths.
 */

import fs from "node:fs";
import path from "node:path";

function checkHtmlAssertion(distDir, assertion, seoFailures) {
  const fullPath = path.join(distDir, assertion.relPath);
  if (!fs.existsSync(fullPath)) {
    seoFailures.push(`Missing expected output file: ${assertion.relPath}`);
    return;
  }
  const html = fs.readFileSync(fullPath, "utf8");
  for (const [label, pattern] of assertion.patterns) {
    if (!pattern.test(html)) {
      seoFailures.push(`${assertion.relPath} failed check: ${label}`);
    }
  }
}

const NOINDEX_META_RE =
  /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i;
const HEAD_PEEK_BYTES = 8192;

function hasNoindexMeta(htmlPath, peekBuffer) {
  let fd;
  try {
    fd = fs.openSync(htmlPath, "r");
    const bytesRead = fs.readSync(fd, peekBuffer, 0, HEAD_PEEK_BYTES, 0);
    return NOINDEX_META_RE.test(peekBuffer.toString("utf8", 0, bytesRead));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function checkSitemapNoindexLeaks(distDir, combinedXml, seoFailures) {
  const peekBuffer = Buffer.alloc(HEAD_PEEK_BYTES);
  const locRe = /<loc>([^<]+)<\/loc>/g;
  const leaks = [];
  let match;
  while ((match = locRe.exec(combinedXml)) !== null) {
    let pathname;
    try {
      pathname = new URL(match[1]).pathname;
    } catch {
      continue;
    }
    const relative = decodeURIComponent(pathname.replace(/^\/+/, ""));
    const htmlPath = relative
      ? path.join(distDir, relative, "index.html")
      : path.join(distDir, "index.html");
    if (hasNoindexMeta(htmlPath, peekBuffer)) {
      leaks.push(pathname);
    }
  }
  if (leaks.length > 0) {
    const sample = leaks.slice(0, 5).join(", ");
    seoFailures.push(
      `Sitemap must exclude noindex URLs (${leaks.length} found, e.g. ${sample})`,
    );
  }
}

function checkSitemap(distDir, forbiddenPaths, requireSitemap, seoFailures) {
  if (!requireSitemap && forbiddenPaths.length === 0) return;
  const sitemapFiles = fs
    .readdirSync(distDir)
    .filter((name) => /^sitemap-\d+\.xml$/.test(name));
  if (sitemapFiles.length === 0) {
    if (requireSitemap) {
      seoFailures.push("No generated sitemap-*.xml file found in dist/");
    }
    return;
  }
  const combined = sitemapFiles
    .map((file) => fs.readFileSync(path.join(distDir, file), "utf8"))
    .join("\n");
  for (const needle of forbiddenPaths) {
    if (combined.includes(needle)) {
      seoFailures.push(
        `Sitemap must exclude non-canonical/fragment URL: ${needle}`,
      );
    }
  }
  checkSitemapNoindexLeaks(distDir, combined, seoFailures);
}

/**
 * Verify every public entry has a generated HTML route, plus SEO/sitemap contracts.
 *
 * @public
 * @param {string} distDir
 * @param {Iterable<{ type: string; id: string; system?: string; modifies?: string }>} entries
 * @param {{
 *   routeFor: (entry: any) => string | null;
 *   isHiddenEntry?: (entry: any) => boolean;
 *   seoAssertions?: readonly { relPath: string; patterns: readonly [string, RegExp][] }[];
 *   sitemapExclusions?: readonly string[];
 *   requireSitemap?: boolean;
 * }} options
 * @returns {{ passed: boolean; checkedCount: number; missing: string[]; seoFailures: string[] }}
 */
export function verifyContentRoutes(distDir, entries, options) {
  if (!fs.existsSync(distDir)) {
    return {
      passed: false,
      checkedCount: 0,
      missing: ["dist/ is missing; run astro build before the route check"],
      seoFailures: [],
    };
  }

  const isHidden = options.isHiddenEntry ?? (() => false);
  const missing = [];
  let checkedCount = 0;

  for (const entry of entries) {
    checkedCount += 1;
    if (entry.modifies || isHidden(entry)) continue;
    const route = options.routeFor(entry);
    if (!route) {
      missing.push(
        `${entry.type}:${entry.system ?? "_"}:${entry.id} has no public route`,
      );
      continue;
    }
    const outputFile = path.join(
      distDir,
      route.replace(/^\/+/, ""),
      "index.html",
    );
    if (!fs.existsSync(outputFile)) {
      missing.push(
        `${entry.type}:${entry.system ?? "_"}:${entry.id} -> ${route}`,
      );
    }
  }

  const seoFailures = [];
  for (const assertion of options.seoAssertions ?? []) {
    checkHtmlAssertion(distDir, assertion, seoFailures);
  }
  checkSitemap(
    distDir,
    options.sitemapExclusions ?? [],
    options.requireSitemap ?? false,
    seoFailures,
  );

  return {
    passed: missing.length === 0 && seoFailures.length === 0,
    checkedCount,
    missing,
    seoFailures,
  };
}
