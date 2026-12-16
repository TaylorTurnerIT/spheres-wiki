#!/usr/bin/env node
// Build guard: shared-idiom greps (V72). Fails the build when a page or
// component reimplements an idiom that has a canonical shared home:
//   a) `.talent-header-top` markup outside EntryCard.astro / the search
//      client's result renderer / global.css (V70).
//   b) `'champions' ? 'champ'`-style cssKey ternaries — use systemCssKey()
//      from src/core/lib/systems.ts (V53).
//   c) per-system `var(--clr-power|might|guile|champ)` rules in page styles —
//      theme through --clr-ns / --clr-active set by global.css (V10).
//   d) bare `new TomSelect(` construction in pages/components — every dropdown
//      must go through createTomSelect() in src/core/lib/tomSelectInit.ts (SPEC §5).
//   e) inline `.section-heading` markup in pages — use SectionHeading /
//      CollapsibleSectionHeading (V70–V72).
//   f) retired per-site button classes — compose the shared .btn utility
//      (builder save/copy/reset/catalog, toggle-all).
//   g) per-system decorative art `<svg viewBox="0 0 800 140"` / `0 0 200 80`
//      in pages/components — use SystemArt.astro.
//   i) mobile outline markup outside MobileToc.astro (V49).
//   j) class roster markup outside ClassRoster.astro (V49).
//   k) `tag-wrapper` without `talent-tag` on the same element: a tag pill is
//      one element, never a pill nested in a wrapper (V49).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLayerBoundaries } from "./lib/layer-boundaries.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const ENTRY_CARD_ALLOWLIST = new Set([
  "src/core/components/EntryCard.astro",
  "src/pages/search/index.astro",
  "src/core/lib/searchClient.ts",
  "src/styles/components/entry-cards.css",
  "src/styles/components/sphere-page.css",
  "src/styles/overrides.css",
  "src/styles/print.css",
]);

// The sole home for `new TomSelect(...)`. Every dropdown constructs its
// instance through createTomSelect() (SPEC §5); the helper itself is exempt.
const TOM_SELECT_ALLOWLIST = new Set(["src/core/lib/tomSelectInit.ts"]);

function listSourceFiles(dir) {
  const results = [];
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

function findMatches(files, pattern, exclude = new Set()) {
  const violations = [];
  for (const file of files) {
    const rel = path.relative(rootDir, file);
    if (exclude.has(rel)) continue;
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (pattern.test(line))
        violations.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  return violations;
}

/** Whole-file match, for markup that spans several lines. */
function findFileMatches(files, pattern, exclude = new Set()) {
  return files
    .map((file) => ({ file, rel: path.relative(rootDir, file) }))
    .filter(({ file, rel }) => {
      return !exclude.has(rel) && pattern.test(fs.readFileSync(file, "utf8"));
    })
    .map(({ rel }) => rel);
}

const srcFiles = listSourceFiles(path.join(rootDir, "src"));
const pageAndComponentFiles = srcFiles.filter((f) =>
  /src\/(?:pages|(?:core|pf1e|spheres)\/(?:components|layouts))\//.test(
    path.relative(rootDir, f).replaceAll(path.sep, "/"),
  ),
);
const pageFiles = srcFiles.filter((f) =>
  /src\/pages\//.test(path.relative(rootDir, f).replaceAll(path.sep, "/")),
);

const failures = [];

const sphereImageBypasses = findMatches(
  srcFiles,
  /sphereIconAssets|spheres-icons\//,
  new Set([
    "src/spheres/lib/sphereIconAssets.ts",
    "src/spheres/components/SphereIcon.astro",
    "src/pages/search/quick-manifest.json.ts",
  ]),
);
const svgRasterImages = findMatches(
  srcFiles.filter((file) => /SvgSprite\.astro$/i.test(file)),
  /<image\b/,
);
if (sphereImageBypasses.length || svgRasterImages.length) {
  failures.push(
    "V91: render sphere artwork through SphereIcon.astro; keep raster images out of SVG sprites:",
    ...sphereImageBypasses,
    ...svgRasterImages,
  );
}

const headerReimpl = findMatches(
  srcFiles,
  /talent-header-top/,
  ENTRY_CARD_ALLOWLIST,
);
if (headerReimpl.length > 0) {
  failures.push(
    "V70: `.talent-header-top` markup outside EntryCard.astro — use the EntryCard component:",
    ...headerReimpl,
  );
}

const cssKeyTernaries = findMatches(
  pageAndComponentFiles,
  /['"]champions['"]\s*\?\s*['"]champ['"]/,
);
if (cssKeyTernaries.length > 0) {
  failures.push(
    "V53: inline champions→champ cssKey ternary — use systemCssKey() from src/core/lib/systems.ts:",
    ...cssKeyTernaries,
  );
}

const perSystemRules = findMatches(
  pageFiles,
  /var\(--clr-(power|might|guile|champ)\)/,
);
if (perSystemRules.length > 0) {
  failures.push(
    "V10: per-system color var in page styles — theme via --clr-ns/--clr-active:",
    ...perSystemRules,
  );
}

const tomSelectReimpl = findMatches(
  srcFiles,
  /new\s+TomSelect\s*\(/,
  TOM_SELECT_ALLOWLIST,
);
if (tomSelectReimpl.length > 0) {
  failures.push(
    "SPEC §5: bare `new TomSelect(` — construct dropdowns via createTomSelect() from src/core/lib/tomSelectInit.ts:",
    ...tomSelectReimpl,
  );
}

// Inline section-heading markup in pages — use SectionHeading /
// CollapsibleSectionHeading (V70–V72). Components may emit the classes.
const inlineSectionHeading = findMatches(
  pageFiles,
  /class="section-heading[ "]|class=\{?\[`?section-heading/,
);
if (inlineSectionHeading.length > 0) {
  failures.push(
    "V72: inline .section-heading markup in a page — use SectionHeading.astro (CollapsibleSectionHeading for toggles):",
    ...inlineSectionHeading,
  );
}

// Retired per-site small-button classes — use the shared .btn utilities.
const retiredBtnClasses = findMatches(
  pageAndComponentFiles,
  /class=["'{`=]*(?:[^"'`]*\s)?(toggle-all-btn|builder-save-btn|builder-copy-btn|builder-reset-btn|builder-catalog-btn)\b/,
);
if (retiredBtnClasses.length > 0) {
  failures.push(
    "V72: retired button class — use the shared .btn/.btn--solid utilities (global.css):",
    ...retiredBtnClasses,
  );
}

// Matches the summary class in any attribute form (class, class:list, a prop)
// and a hand-rolled <details> outline whose attributes span several lines.
const astroFiles = srcFiles.filter((f) => f.endsWith(".astro"));
const MOBILE_TOC_HOME = new Set(["src/core/components/MobileToc.astro"]);
const mobileTocReimpl = [
  ...findMatches(astroFiles, /sphere-mobile-toc-summary/, MOBILE_TOC_HOME),
  ...findFileMatches(
    astroFiles,
    /<details\b[^>]*?\bsphere-mobile-toc(?![\w-])/,
    MOBILE_TOC_HOME,
  ),
];
if (mobileTocReimpl.length > 0) {
  failures.push(
    "V49: inline mobile outline markup — use MobileToc.astro:",
    ...mobileTocReimpl,
  );
}

const classRosterReimpl = findMatches(
  astroFiles,
  /class(?::list)?=[^>]*\bclass-(?:roster|item)(?![\w-])/,
  new Set(["src/pf1e/components/ClassRoster.astro"]),
);
if (classRosterReimpl.length > 0) {
  failures.push(
    "V49: inline class roster markup — use ClassRoster.astro:",
    ...classRosterReimpl,
  );
}

// A class attribute that names tag-wrapper but not talent-tag.
const splitTagPills = findMatches(
  srcFiles,
  /class=(["'])(?![^"']*(?<![\w-])talent-tag(?![\w-]))[^"']*(?<![\w-])tag-wrapper(?![\w-])[^"']*\1/,
);
if (splitTagPills.length > 0) {
  failures.push(
    "V49: standalone .tag-wrapper — put `tag-wrapper talent-tag` on one element (or use TagBadge.astro):",
    ...splitTagPills,
  );
}

const fakeTagBadges = findMatches(
  srcFiles,
  /\b(?:browse-meta-badge|metaBadges)\b/,
);
if (fakeTagBadges.length > 0) {
  failures.push(
    "V49: fake tag pills (`browse-meta-badge` / `metaBadges`) are forbidden — use separate table columns or real <TagBadge> tags:",
    ...fakeTagBadges,
  );
}

const coreAndPf1eFiles = srcFiles.filter((f) =>
  /^src\/(?:core|pf1e)\//.test(
    path.relative(rootDir, f).replaceAll(path.sep, "/"),
  ),
);
const siteBrandLeaks = findMatches(
  coreAndPf1eFiles,
  /Drop Dead Studios|Diamond Recreational|Shop the Spheres|Spheres Wiki — Recent Changes/,
);
if (siteBrandLeaks.length > 0) {
  failures.push(
    "Partner-wiki isolation: Spheres-specific brand/publisher strings are forbidden inside src/core/ and src/pf1e/ — inject via WikiSiteConfig / WikiThemeConfig:",
    ...siteBrandLeaks,
  );
}

const layerBoundaryViolations = checkLayerBoundaries(srcFiles, rootDir);
if (layerBoundaryViolations.length > 0) {
  failures.push(
    "Modularization boundary violation (`core` ⊥ `pf1e`/`spheres`/`config`; `pf1e` ⊥ `spheres`/`config`):",
    ...layerBoundaryViolations,
  );
}

if (failures.length > 0) {
  console.error("Idiom guard failed:\n");
  for (const line of failures) console.error(`  ${line}`);
  process.exit(1);
}

console.log("Idiom guard passed — shared idioms intact.");
