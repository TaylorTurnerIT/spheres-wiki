#!/usr/bin/env node
/** Verify that every public content entry has a generated detail route. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { SITE_ORIGIN, SYSTEMS } from "../src/config/site.ts";
import { buildCoreTagMap } from "../src/core/content/entryStore.ts";
import {
  acfClassName,
  archetypeFeatureDetailPath,
  classFeatureDetailPath,
} from "../src/pf1e/lib/classAttachments.ts";
import { getCanonicalFeatCategory } from "../src/pf1e/lib/featCategories.ts";
import {
  boonDetailPath,
  drawbackDetailPath,
  traditionDetailPath,
} from "../src/spheres/castingTraditions/routes.ts";
import { CANONICAL_ARTICLE_ROUTES } from "../src/spheres/lib/articleRoutes.ts";
import { assignSystemUniqueIds } from "../src/spheres/lib/entryIdentity.ts";
import { normalizeEntryData } from "../src/spheres/lib/entryNormalization.ts";
import { STAGED_SYSTEMS } from "../src/spheres/lib/inferFromPath.ts";
import { getMagicItemUrl } from "../src/spheres/lib/magicItemCategories.ts";
import { loadBookMeta } from "./lib/book-meta.mjs";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const contentDir = path.resolve(scriptDir, "../src/content");
const distDir = path.resolve(scriptDir, "../dist");

function readFrontmatter(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? (parseYaml(match[1]) ?? {}) : {};
}

function entryContext(filePath, bookMeta) {
  const relative = path.relative(contentDir, filePath);
  const [sourceBook, ...entryParts] = relative.split(path.sep);
  const normalized = normalizeEntryData(
    readFrontmatter(filePath),
    entryParts.join("/"),
    bookMeta.get(sourceBook)?.system,
  );
  return { sourceBook, normalized };
}

function tagRecord(sourceBook, normalized) {
  return {
    tagBook: {
      slug: sourceBook,
      rawTagEntries: [{ ...normalized, sourceBook }],
    },
  };
}

function resolveRecordEdition(normalized, meta) {
  if (normalized.system !== "power") return undefined;
  return normalized.edition ?? meta?.edition;
}

function contentRecord(sourceBook, normalized, bookMeta) {
  const meta = bookMeta.get(sourceBook);
  return {
    record: {
      sourceBook,
      sourceBookTitle: meta?.title,
      publishedDate: meta?.publishedDate ?? "1970-01-01",
      edition: resolveRecordEdition(normalized, meta),
      entry: normalized,
    },
  };
}

function parseEntryFile(filePath, bookMeta) {
  const context = entryContext(filePath, bookMeta);
  const { sourceBook, normalized } = context;
  if (!normalized.type) return null;
  if (!normalized.id) return null;
  if (normalized.type === "tag") return tagRecord(sourceBook, normalized);
  return contentRecord(sourceBook, normalized, bookMeta);
}

function collectEntries() {
  const bookMeta = loadBookMeta(contentDir);
  const parsed = getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  })
    .map((filePath) => parseEntryFile(filePath, bookMeta))
    .filter((entry) => entry !== null);
  const records = parsed
    .filter((entry) => entry.record)
    .map((entry, sourceIndex) => ({ ...entry.record, sourceIndex }));
  const tagBooks = parsed
    .filter((entry) => entry.tagBook)
    .map((entry) => entry.tagBook);
  return { records, tagMap: buildCoreTagMap(tagBooks), bookMeta };
}

function routeArticle(entry) {
  return entry.system
    ? `/${entry.system}/articles/${entry.id}/`
    : `/articles/${entry.id}/`;
}

function routeSphere(entry) {
  return `/${entry.system}/${entry.id}/`;
}

function routeTalent(entry) {
  return entry.sphere ? `/${entry.system}/${entry.sphere}/${entry.id}/` : null;
}

function routeFeat(entry, tagMap) {
  const category = getCanonicalFeatCategory(entry, tagMap);
  return `/${entry.system}/feats/${category}/${entry.id}/`;
}

function routeClass(entry) {
  return `/${entry.system}/classes/${entry.id}/`;
}

function routeClassFeature(entry) {
  return entry.className ? classFeatureDetailPath(entry) : null;
}

function routeClassTrait(entry) {
  return entry.className
    ? `/${entry.system}/classes/${entry.className}/traits/${entry.id}/`
    : null;
}

function routeArchetype(entry) {
  return entry.className
    ? `/${entry.system}/classes/${entry.className}/${entry.id}/`
    : null;
}

function routeArchetypeFeature(entry, _tagMap, archetypeClassMap) {
  if (!entry.archetypeId) return null;
  const ownerClass = entry.isAlternateClassFeature
    ? acfClassName(entry.archetypeId)
    : archetypeClassMap.get(`${entry.system}:${entry.archetypeId}`);
  return ownerClass ? archetypeFeatureDetailPath(entry, ownerClass) : null;
}

function routeTag(entry) {
  return `/tags/${entry.id}/`;
}

function routePowerOnly(builder) {
  return (entry) => (entry.system === "power" ? builder(entry) : null);
}

function systemRoute(builder) {
  return (entry, tagMap, archetypeClassMap) => {
    if (!SYSTEMS[entry.system]) return null;
    return builder(entry, tagMap, archetypeClassMap);
  };
}

const ROUTE_BUILDERS = new Map([
  ["tag", routeTag],
  ["article", routeArticle],
  ["sphere", systemRoute(routeSphere)],
  ["talent", systemRoute(routeTalent)],
  ["feat", systemRoute(routeFeat)],
  ["magic-item", systemRoute(getMagicItemUrl)],
  ["class", systemRoute(routeClass)],
  ["class-feature", systemRoute(routeClassFeature)],
  ["class-trait", systemRoute(routeClassTrait)],
  ["archetype", systemRoute(routeArchetype)],
  ["archetype-feature", systemRoute(routeArchetypeFeature)],
  ["drawback", routePowerOnly(drawbackDetailPath)],
  ["boon", routePowerOnly(boonDetailPath)],
  ["tradition", routePowerOnly(traditionDetailPath)],
]);

function routeFor(entry, tagMap, archetypeClassMap) {
  return (
    ROUTE_BUILDERS.get(entry.type)?.(entry, tagMap, archetypeClassMap) ?? null
  );
}

function isHiddenSystemEntry(entry) {
  if (entry.type === "class" && entry.system === "pf1e") return true;
  return Boolean(entry.system && STAGED_SYSTEMS.has(entry.system));
}

function isEmbeddedEntry(entry) {
  return isHiddenSystemEntry(entry);
}

function outputPath(route) {
  return path.join(distDir, route.slice(1), "index.html");
}

function assertHtmlContains(relPath, patterns, failures) {
  const fullPath = path.join(distDir, relPath);
  if (!fs.existsSync(fullPath)) {
    failures.push(`Missing expected output file: ${relPath}`);
    return;
  }
  const html = fs.readFileSync(fullPath, "utf8");
  for (const [label, pattern] of patterns) {
    if (!pattern.test(html)) {
      failures.push(`${relPath} failed check: ${label}`);
    }
  }
}

function checkSitemapExclusions(failures) {
  const sitemapFiles = fs
    .readdirSync(distDir)
    .filter((name) => /^sitemap-\d+\.xml$/.test(name));
  if (sitemapFiles.length === 0) {
    failures.push("No generated sitemap-*.xml file found in dist/");
    return;
  }
  const combined = sitemapFiles
    .map((file) => fs.readFileSync(path.join(distDir, file), "utf8"))
    .join("\n");
  const canonicalAliasPaths = Object.keys(CANONICAL_ARTICLE_ROUTES).map(
    (key) => {
      const [system, id] = key.split("/");
      return `/${system}/articles/${id}/`;
    },
  );
  const forbidden = [
    "/casting-traditions/tabs/",
    "/casting-traditions/share/",
    ...canonicalAliasPaths,
    "/404",
  ];
  for (const needle of forbidden) {
    if (combined.includes(needle)) {
      failures.push(
        `Sitemap must exclude non-canonical/fragment URL: ${needle}`,
      );
    }
  }
}

function checkSeoAndFragmentOutput() {
  const failures = [];
  const siteBase = SITE_ORIGIN;
  assertHtmlContains(
    "index.html",
    [
      [
        "canonical URL at root domain",
        new RegExp(`<link rel="canonical" href="${siteBase}/"`),
      ],
      ["og:url", new RegExp(`<meta property="og:url" content="${siteBase}/"`)],
      ["meta description", /<meta name="description" content="[^"]+"/],
    ],
    failures,
  );
  assertHtmlContains(
    "power/articles/using-spheres-of-power/index.html",
    [
      [
        "canonical points to /power/using-spheres-of-power/",
        new RegExp(
          `<link rel="canonical" href="${siteBase}/power/using-spheres-of-power/"`,
        ),
      ],
      [
        "noindex on alias route",
        /<meta name="robots" content="noindex, follow"/,
      ],
    ],
    failures,
  );
  assertHtmlContains(
    "power/casting-traditions/tabs/general-drawbacks/index.html",
    [
      [
        "noindex, nofollow on fragment",
        /<meta name="robots" content="noindex, nofollow"/,
      ],
      [
        "canonical points to casting-traditions#general-drawbacks",
        new RegExp(
          `<link rel="canonical" href="${siteBase}/power/casting-traditions/#general-drawbacks"`,
        ),
      ],
      ["data-tab-fragment container", /data-tab-fragment/],
    ],
    failures,
  );
  assertHtmlContains(
    "power/casting-traditions/share/index.html",
    [
      [
        "noindex, follow on shared tradition preview",
        /<meta name="robots" content="noindex, follow"/,
      ],
      ["pagefind ignore on shared tradition preview", /data-pagefind-ignore/],
      ["shared tradition page container", /data-shared-tradition-page/],
    ],
    failures,
  );
  checkSitemapExclusions(failures);
  return failures;
}

if (!fs.existsSync(distDir)) {
  throw new Error("dist/ is missing; run astro build before the route check");
}

const { records, tagMap } = collectEntries();
const assigned = assignSystemUniqueIds(records);
const archetypeClassMap = new Map();
for (const { entry } of assigned) {
  if (!entry.modifies && entry.type === "archetype" && entry.className) {
    archetypeClassMap.set(`${entry.system}:${entry.id}`, entry.className);
  }
}
const missing = [];
for (const { entry } of assigned) {
  if (entry.modifies || isEmbeddedEntry(entry)) continue;
  const route = routeFor(entry, tagMap, archetypeClassMap);
  if (!route) {
    missing.push(
      `${entry.type}:${entry.system ?? "_"}:${entry.id} has no public route`,
    );
    continue;
  }
  if (!fs.existsSync(outputPath(route))) {
    missing.push(
      `${entry.type}:${entry.system ?? "_"}:${entry.id} -> ${route}`,
    );
  }
}

const seoFailures = checkSeoAndFragmentOutput();
if (missing.length > 0 || seoFailures.length > 0) {
  if (missing.length > 0) {
    console.error(
      `Content route check failed: ${missing.length} missing route(s).`,
    );
    for (const item of missing.slice(0, 200)) console.error(`- ${item}`);
  }
  if (seoFailures.length > 0) {
    console.error(
      `SEO and fragment output check failed: ${seoFailures.length} issue(s).`,
    );
    for (const item of seoFailures) console.error(`- ${item}`);
  }
  process.exit(1);
}

console.log(
  `Content route and SEO checks passed for ${records.length} entries.`,
);
