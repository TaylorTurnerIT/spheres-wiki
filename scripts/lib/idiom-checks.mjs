/**
 * Portable core idiom guard engine (V49, V53, V70–V72, V91, SPEC §5, partner isolation).
 *
 * Extracted from `scripts/check-idioms.mjs` so partner wikis can invoke
 * `runCoreIdiomChecks()` directly with custom allowlists or brand patterns.
 */

import fs from "node:fs";
import path from "node:path";
import { checkLayerBoundaries } from "./layer-boundaries.mjs";

const DEFAULT_ENTRY_CARD_ALLOWLIST = new Set([
  "packages/core/src/components/EntryCard.astro",
  "packages/core/src/lib/searchCardRenderer.ts",
  "packages/core/src/styles/components/entry-cards.css",
  "packages/spheres/src/styles/components/sphere-page.css",
  "packages/core/src/styles/overrides.css",
  "sites/spheres/src/styles/overrides.css",
  "packages/core/src/styles/print.css",
  "sites/spheres/src/styles/print.css",
]);

const DEFAULT_TOM_SELECT_ALLOWLIST = new Set([
  "packages/core/src/lib/tomSelectInit.ts",
]);

const DEFAULT_SPHERE_ARTWORK_ALLOWLIST = new Set([
  "packages/spheres/src/astro/spheresAssetsIntegration.ts",
  "packages/spheres/src/lib/sphereIconAssets.ts",
  "packages/spheres/src/components/SphereIcon.astro",
  "sites/spheres/src/pages/search/quick-manifest.json.ts",
]);

// Frozen legacy allowlist for V96 (custom-SVG ban). Do not add new entries;
// new UI/editorial icons must come from Game-icons.net (or another licensed
// icon library attributed in legal.md), live in CoreSvgSprite.astro, and be
// referenced via <svg><use href="#..."/></svg>.
const DEFAULT_CUSTOM_SVG_ALLOWLIST = new Set([
  "packages/core/src/components/BookCard.astro",
  "packages/core/src/components/BrowseControls.astro",
  "packages/core/src/components/BrowseTable.astro",
  "packages/core/src/components/ContactCard.astro",
  "packages/core/src/components/CoreSvgSprite.astro",
  "packages/core/src/components/DetailTooltipButton.astro",
  "packages/core/src/components/InfoTooltip.astro",
  "packages/core/src/components/NetworkSwitcher.astro",
  "packages/core/src/components/StoreCarousel.astro",
  "packages/core/src/components/ThemeSwitcher.astro",
  "packages/core/src/lib/browseFilterClient.ts",
  // Lazy runtime mirror of existing legacy sprite symbols (#ui-pin, #si-system-*, #si-fallback)
  "packages/core/src/lib/quickSearchSprites.ts",
  "packages/spheres/src/castingTraditions/TraditionBuilder.astro",
  "packages/spheres/src/castingTraditions/traditionBuilderClient.ts",
  "packages/spheres/src/components/SphereWorkbench.astro",
  "packages/spheres/src/components/SpheresSvgSprite.astro",
  "sites/spheres/src/pages/index.astro",
  "sites/spheres/src/pages/search/index.astro",
  "sites/spheres/src/spheres/components/HomeHeroArt.astro",
  "sites/spheres/src/spheres/components/HomeLinkIcon.astro",
  "sites/spheres/src/spheres/components/SiteHeader.astro",
]);

const DEFAULT_SVG_ASSET_ALLOWLIST = new Set([
  "sites/spheres/public/favicon.svg",
]);

const SVG_SHAPE_PRIMITIVE_RE =
  /<(?:path|circle|rect|line|polygon|polyline|ellipse)\b/i;

const DEFAULT_SITE_BRAND_PATTERN =
  /Drop Dead Studios|Diamond Recreational|Shop the Spheres|Spheres Wiki — Recent Changes/;

function listSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(fullPath));
    } else if (/\.(astro|ts|tsx|css)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function findMatches(rootDir, files, pattern, exclude = new Set()) {
  const violations = [];
  for (const file of files) {
    const rel = path.relative(rootDir, file).replaceAll(path.sep, "/");
    if (exclude.has(rel)) continue;
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (pattern.test(line)) {
        violations.push(`${rel}:${i + 1}: ${line.trim()}`);
      }
    });
  }
  return violations;
}

function findFileMatches(rootDir, files, pattern, exclude = new Set()) {
  return files
    .map((file) => ({
      file,
      rel: path.relative(rootDir, file).replaceAll(path.sep, "/"),
    }))
    .filter(({ file, rel }) => {
      return !exclude.has(rel) && pattern.test(fs.readFileSync(file, "utf8"));
    })
    .map(({ rel }) => rel);
}

function pushGroup(failures, heading, matches) {
  if (matches.length > 0) failures.push(heading, ...matches);
}

function checkComponentIdioms(rootDir, scopes, opts, failures) {
  const { srcFiles, pageAndComponentFiles, pageFiles, astroFiles } = scopes;

  const sphereImageBypasses = findMatches(
    rootDir,
    srcFiles,
    /sphereIconAssets|spheres-icons\//,
    opts.sphereArtworkAllowlist,
  );
  const svgRasterImages = findMatches(
    rootDir,
    srcFiles.filter((file) => /SvgSprite\.astro$/i.test(file)),
    /<image\b/,
  );
  pushGroup(
    failures,
    "V91: render sphere artwork through SphereIcon.astro; keep raster images out of SVG sprites:",
    [...sphereImageBypasses, ...svgRasterImages],
  );

  pushGroup(
    failures,
    "V70: `.talent-header-top` markup outside EntryCard.astro — use the EntryCard component:",
    findMatches(
      rootDir,
      srcFiles,
      /talent-header-top/,
      opts.entryCardAllowlist,
    ),
  );

  pushGroup(
    failures,
    "V53: inline champions→champ cssKey ternary — use systemCssKey() from packages/core/src/lib/systems.ts:",
    findMatches(
      rootDir,
      pageAndComponentFiles,
      /['"]champions['"]\s*\?\s*['"]champ['"]/,
    ),
  );

  pushGroup(
    failures,
    "V10: per-system color var in page styles — theme via --clr-ns/--clr-active:",
    findMatches(rootDir, pageFiles, /var\(--clr-(power|might|guile|champ)\)/),
  );

  pushGroup(
    failures,
    "SPEC §5: bare `new TomSelect(` — construct dropdowns via createTomSelect() from packages/core/src/lib/tomSelectInit.ts:",
    findMatches(
      rootDir,
      srcFiles,
      /new\s+TomSelect\s*\(/,
      opts.tomSelectAllowlist,
    ),
  );

  pushGroup(
    failures,
    "V72: inline .section-heading markup in a page — use SectionHeading.astro (CollapsibleSectionHeading for toggles):",
    findMatches(
      rootDir,
      pageFiles,
      /class="section-heading[ "]|class=\{?\[`?section-heading/,
    ),
  );

  pushGroup(
    failures,
    "V72: retired button class — use the shared .btn/.btn--solid utilities:",
    findMatches(
      rootDir,
      pageAndComponentFiles,
      /class=["'{`=]*(?:[^"'`]*\s)?(toggle-all-btn|builder-save-btn|builder-copy-btn|builder-reset-btn|builder-catalog-btn)\b/,
    ),
  );

  const mobileTocHome = new Set([
    "packages/core/src/components/MobileToc.astro",
  ]);
  pushGroup(
    failures,
    "V49: inline mobile outline markup — use MobileToc.astro:",
    [
      ...findMatches(
        rootDir,
        astroFiles,
        /sphere-mobile-toc-summary/,
        mobileTocHome,
      ),
      ...findFileMatches(
        rootDir,
        astroFiles,
        /<details\b[^>]*?\bsphere-mobile-toc(?![\w-])/,
        mobileTocHome,
      ),
    ],
  );
}

function listSvgAssetFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "dist" || entry.name === "node_modules") continue;
      results.push(...listSvgAssetFiles(fullPath));
    } else if (entry.name.endsWith(".svg")) {
      results.push(fullPath);
    }
  }
  return results;
}

function checkCustomSvgBan(rootDir, srcFiles, opts, failures) {
  const inlineViolations = srcFiles
    .map((file) => ({
      file,
      rel: path.relative(rootDir, file).replaceAll(path.sep, "/"),
    }))
    .filter(({ file, rel }) => {
      if (opts.customSvgAllowlist.has(rel)) return false;
      const content = fs.readFileSync(file, "utf8");
      return /<svg\b/i.test(content) && SVG_SHAPE_PRIMITIVE_RE.test(content);
    })
    .map(({ rel }) => rel);

  const dataUriViolations = findMatches(
    rootDir,
    srcFiles,
    /data:image\/svg\+xml/i,
  );

  const svgAssetViolations = [
    ...listSvgAssetFiles(path.join(rootDir, "packages")),
    ...listSvgAssetFiles(path.join(rootDir, "sites")),
  ]
    .map((file) => path.relative(rootDir, file).replaceAll(path.sep, "/"))
    .filter((rel) => !opts.svgAssetAllowlist.has(rel));

  pushGroup(
    failures,
    'V96: new custom/inline SVGs are banned — import an icon from Game-icons.net (attributed in legal.md) into CoreSvgSprite.astro and reference it with <svg><use href="#..."/></svg>:',
    [...inlineViolations, ...dataUriViolations, ...svgAssetViolations],
  );
}

function checkMarkupAndBoundaryIdioms(rootDir, scopes, opts, failures) {
  const { srcFiles, astroFiles } = scopes;

  const cssAndAstroFiles = srcFiles.filter((f) =>
    /\.(css|css\.ts|astro)$/.test(f),
  );
  pushGroup(
    failures,
    "Pill border-radius (`var(--radius-pill)` / `999px`) is banned — use var(--radius-sm) / var(--radius-md) for controls or 50% for circles:",
    findMatches(
      rootDir,
      cssAndAstroFiles,
      /border-radius:\s*(?:var\(--radius-pill\)|999\d*px)/,
    ),
  );

  pushGroup(
    failures,
    "V49: inline class roster markup — use ClassRoster.astro:",
    findMatches(
      rootDir,
      astroFiles,
      /class(?::list)?=[^>]*\bclass-(?:roster|item)(?![\w-])/,
      new Set(["packages/pf1e/src/components/ClassRoster.astro"]),
    ),
  );

  pushGroup(
    failures,
    "V49: standalone .tag-wrapper — put `tag-wrapper talent-tag` on one element (or use TagBadge.astro):",
    findMatches(
      rootDir,
      srcFiles,
      /class=(["'])(?![^"']*(?<![\w-])talent-tag(?![\w-]))[^"']*(?<![\w-])tag-wrapper(?![\w-])[^"']*\1/,
    ),
  );

  pushGroup(
    failures,
    "V49: fake tag pills (`browse-meta-badge` / `metaBadges`) are forbidden — use separate table columns or real <TagBadge> tags:",
    findMatches(rootDir, srcFiles, /\b(?:browse-meta-badge|metaBadges)\b/),
  );

  const coreAndPf1eFiles = srcFiles.filter((f) =>
    /^(?:packages\/(?:core|pf1e|spheres)\/src|src\/(?:core|pf1e))\//.test(
      path.relative(rootDir, f).replaceAll(path.sep, "/"),
    ),
  );
  pushGroup(
    failures,
    "Partner-wiki isolation: site-specific brand/publisher strings are forbidden inside packages/core/, packages/pf1e/, and packages/spheres/ — inject via WikiSiteConfig / WikiThemeConfig:",
    findMatches(rootDir, coreAndPf1eFiles, opts.siteBrandPattern),
  );

  pushGroup(
    failures,
    "Modularization boundary violation (`core` ⊥ `pf1e`/`spheres`/`config`; `pf1e` ⊥ `spheres`/`config`):",
    checkLayerBoundaries(srcFiles, rootDir),
  );

  checkCustomSvgBan(rootDir, srcFiles, opts, failures);
}

/**
 * Run all portable core idiom checks against `rootDir/src`.
 *
 * @public
 * @param {string} rootDir
 * @param {{
 *   entryCardAllowlist?: Set<string>,
 *   tomSelectAllowlist?: Set<string>,
 *   sphereArtworkAllowlist?: Set<string>,
 *   customSvgAllowlist?: Set<string>,
 *   svgAssetAllowlist?: Set<string>,
 *   siteBrandPattern?: RegExp,
 * }} [options]
 * @returns {{ passed: boolean, failures: string[] }}
 */
export function runCoreIdiomChecks(rootDir, options = {}) {
  const opts = {
    entryCardAllowlist:
      options.entryCardAllowlist ?? DEFAULT_ENTRY_CARD_ALLOWLIST,
    tomSelectAllowlist:
      options.tomSelectAllowlist ?? DEFAULT_TOM_SELECT_ALLOWLIST,
    sphereArtworkAllowlist:
      options.sphereArtworkAllowlist ?? DEFAULT_SPHERE_ARTWORK_ALLOWLIST,
    customSvgAllowlist:
      options.customSvgAllowlist ?? DEFAULT_CUSTOM_SVG_ALLOWLIST,
    svgAssetAllowlist: options.svgAssetAllowlist ?? DEFAULT_SVG_ASSET_ALLOWLIST,
    siteBrandPattern: options.siteBrandPattern ?? DEFAULT_SITE_BRAND_PATTERN,
  };

  const srcFiles = [
    ...listSourceFiles(path.join(rootDir, "packages/core/src")),
    ...listSourceFiles(path.join(rootDir, "packages/pf1e/src")),
    ...listSourceFiles(path.join(rootDir, "packages/spheres/src")),
    ...listSourceFiles(path.join(rootDir, "sites/spheres/src")),
    ...listSourceFiles(path.join(rootDir, "src")),
  ];
  const scopes = {
    srcFiles,
    pageAndComponentFiles: srcFiles.filter((f) =>
      /^(?:packages\/(?:core|pf1e|spheres)\/src\/(?:components|layouts|castingTraditions)|(?:sites\/[^/]+\/)?src\/(?:pages|(?:core|pf1e|spheres)\/(?:components|layouts)))\//.test(
        path.relative(rootDir, f).replaceAll(path.sep, "/"),
      ),
    ),
    pageFiles: srcFiles.filter((f) =>
      /(?:^|\/)src\/pages\//.test(
        path.relative(rootDir, f).replaceAll(path.sep, "/"),
      ),
    ),
    astroFiles: srcFiles.filter((f) => f.endsWith(".astro")),
  };

  const failures = [];
  checkComponentIdioms(rootDir, scopes, opts, failures);
  checkMarkupAndBoundaryIdioms(rootDir, scopes, opts, failures);

  return { passed: failures.length === 0, failures };
}
