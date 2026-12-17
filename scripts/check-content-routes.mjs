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
import { verifyContentRoutes } from "./lib/content-routes-check.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const contentDir = path.resolve(scriptDir, "../src/content");
const distDir = path.resolve(scriptDir, "../dist");

function readFrontmatter(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? (parseYaml(match[1]) ?? {}) : {};
}

function parseEntryFile(filePath, bookMeta) {
  const relative = path.relative(contentDir, filePath);
  const [sourceBook, ...entryParts] = relative.split(path.sep);
  const meta = bookMeta.get(sourceBook);
  const normalized = normalizeEntryData(
    readFrontmatter(filePath),
    entryParts.join("/"),
    meta?.system,
  );
  if (!normalized.type || !normalized.id) return null;
  if (normalized.type === "tag") {
    return {
      tagBook: {
        slug: sourceBook,
        rawTagEntries: [{ ...normalized, sourceBook }],
      },
    };
  }
  const edition =
    normalized.system === "power"
      ? (normalized.edition ?? meta?.edition)
      : undefined;
  return {
    record: {
      sourceBook,
      sourceBookTitle: meta?.title,
      publishedDate: meta?.publishedDate ?? "1970-01-01",
      edition,
      entry: normalized,
    },
  };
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
  return { records, tagMap: buildCoreTagMap(tagBooks) };
}

function systemRoute(builder) {
  return (entry, tagMap, archetypeClassMap) =>
    SYSTEMS[entry.system] ? builder(entry, tagMap, archetypeClassMap) : null;
}

const ROUTE_BUILDERS = new Map([
  ["tag", (entry) => `/tags/${entry.id}/`],
  [
    "article",
    (entry) =>
      entry.system
        ? `/${entry.system}/articles/${entry.id}/`
        : `/articles/${entry.id}/`,
  ],
  ["sphere", systemRoute((entry) => `/${entry.system}/${entry.id}/`)],
  [
    "talent",
    systemRoute((entry) =>
      entry.sphere ? `/${entry.system}/${entry.sphere}/${entry.id}/` : null,
    ),
  ],
  [
    "feat",
    systemRoute((entry, tagMap) => {
      const category = getCanonicalFeatCategory(entry, tagMap);
      return `/${entry.system}/feats/${category}/${entry.id}/`;
    }),
  ],
  ["magic-item", systemRoute(getMagicItemUrl)],
  ["class", systemRoute((entry) => `/${entry.system}/classes/${entry.id}/`)],
  [
    "class-feature",
    systemRoute((entry) =>
      entry.className ? classFeatureDetailPath(entry) : null,
    ),
  ],
  [
    "class-trait",
    systemRoute((entry) =>
      entry.className
        ? `/${entry.system}/classes/${entry.className}/traits/${entry.id}/`
        : null,
    ),
  ],
  [
    "archetype",
    systemRoute((entry) =>
      entry.className
        ? `/${entry.system}/classes/${entry.className}/${entry.id}/`
        : null,
    ),
  ],
  [
    "archetype-feature",
    systemRoute((entry, _tagMap, archetypeClassMap) => {
      if (!entry.archetypeId) return null;
      const ownerClass = entry.isAlternateClassFeature
        ? acfClassName(entry.archetypeId)
        : archetypeClassMap.get(`${entry.system}:${entry.archetypeId}`);
      return ownerClass ? archetypeFeatureDetailPath(entry, ownerClass) : null;
    }),
  ],
  [
    "drawback",
    (entry) => (entry.system === "power" ? drawbackDetailPath(entry) : null),
  ],
  [
    "boon",
    (entry) => (entry.system === "power" ? boonDetailPath(entry) : null),
  ],
  [
    "tradition",
    (entry) => (entry.system === "power" ? traditionDetailPath(entry) : null),
  ],
]);

const { records, tagMap } = collectEntries();
const assigned = assignSystemUniqueIds(records);
const archetypeClassMap = new Map();
for (const { entry } of assigned) {
  if (!entry.modifies && entry.type === "archetype" && entry.className) {
    archetypeClassMap.set(`${entry.system}:${entry.id}`, entry.className);
  }
}

const canonicalAliasPaths = Object.keys(CANONICAL_ARTICLE_ROUTES).map((key) => {
  const [system, id] = key.split("/");
  return `/${system}/articles/${id}/`;
});

const result = verifyContentRoutes(
  distDir,
  assigned.map((r) => r.entry),
  {
    routeFor: (entry) =>
      ROUTE_BUILDERS.get(entry.type)?.(entry, tagMap, archetypeClassMap) ??
      null,
    isHiddenEntry: (entry) =>
      (entry.type === "class" && entry.system === "pf1e") ||
      Boolean(entry.system && STAGED_SYSTEMS.has(entry.system)),
    seoAssertions: [
      {
        relPath: "index.html",
        patterns: [
          [
            "canonical URL at root domain",
            new RegExp(`<link rel="canonical" href="${SITE_ORIGIN}/"`),
          ],
          [
            "og:url",
            new RegExp(`<meta property="og:url" content="${SITE_ORIGIN}/"`),
          ],
          ["meta description", /<meta name="description" content="[^"]+"/],
        ],
      },
      {
        relPath: "power/articles/using-spheres-of-power/index.html",
        patterns: [
          [
            "canonical points to /power/using-spheres-of-power/",
            new RegExp(
              `<link rel="canonical" href="${SITE_ORIGIN}/power/using-spheres-of-power/"`,
            ),
          ],
          [
            "noindex on alias route",
            /<meta name="robots" content="noindex, follow"/,
          ],
        ],
      },
      {
        relPath: "power/casting-traditions/tabs/general-drawbacks/index.html",
        patterns: [
          [
            "noindex, nofollow on fragment",
            /<meta name="robots" content="noindex, nofollow"/,
          ],
          [
            "canonical points to casting-traditions#general-drawbacks",
            new RegExp(
              `<link rel="canonical" href="${SITE_ORIGIN}/power/casting-traditions/#general-drawbacks"`,
            ),
          ],
          ["data-tab-fragment container", /data-tab-fragment/],
        ],
      },
      {
        relPath: "power/casting-traditions/share/index.html",
        patterns: [
          [
            "noindex, follow on shared tradition preview",
            /<meta name="robots" content="noindex, follow"/,
          ],
          [
            "pagefind ignore on shared tradition preview",
            /data-pagefind-ignore/,
          ],
          ["shared tradition page container", /data-shared-tradition-page/],
        ],
      },
    ],
    sitemapExclusions: [
      "/casting-traditions/tabs/",
      "/casting-traditions/share/",
      ...canonicalAliasPaths,
      "/404",
    ],
    requireSitemap: true,
  },
);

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

console.log(
  `Content route and SEO checks passed for ${records.length} entries.`,
);
