import fs from "node:fs";
import path from "node:path";
import { buildCoreTagMap } from "@spheres-wiki/core/content/entryStore.ts";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey.ts";
import { parse as parseYaml } from "yaml";
import { SITE_ORIGIN } from "../../sites/spheres/src/config/site.ts";
import { assignSystemUniqueIds } from "../../sites/spheres/src/spheres/lib/entryIdentity.ts";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization.ts";
import {
  SPHERES_CANONICAL_ARTICLE_ROUTES,
  SPHERES_KNOWN_SYSTEMS,
  SPHERES_PLUGIN_REGISTRY,
  SPHERES_ROUTABLE_SYSTEMS,
  STAGED_SYSTEMS,
} from "../../sites/spheres/src/spheres/wikiPlugins.ts";
import { loadBookMeta } from "./book-meta.mjs";
import { getMarkdownFilesRecursively } from "./content-files.mjs";

function readFrontmatter(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? (parseYaml(match[1]) ?? {}) : {};
}

function parseEntryFile(filePath, contentDir, bookMeta) {
  const relative = path
    .relative(contentDir, filePath)
    .replaceAll(path.sep, "/");
  const [sourceBook, ...entryParts] = relative.split("/");
  const entryId = entryParts.join("/").replace(/\.md$/i, "");
  const meta = bookMeta.get(sourceBook);
  const normalized = normalizeEntryData(
    readFrontmatter(filePath),
    entryId,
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

function collectEntries(contentDir) {
  const bookMeta = loadBookMeta(contentDir);
  const parsed = getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  })
    .map((filePath) => parseEntryFile(filePath, contentDir, bookMeta))
    .filter((entry) => entry !== null);
  const records = parsed
    .filter((entry) => entry.record)
    .map((entry, sourceIndex) => ({ ...entry.record, sourceIndex }));
  const tagBooks = parsed
    .filter((entry) => entry.tagBook)
    .map((entry) => entry.tagBook);
  return { records, tagMap: buildCoreTagMap(tagBooks) };
}

const UNSCOPED_ROUTE_TYPES = new Set(["tag", "article"]);

function createRouteResolveContext(tagMap, archetypeMap) {
  const emptyMap = new Map();
  const of = (type) => (type === "archetype" ? archetypeMap : emptyMap);
  return {
    books: new Map(),
    tags: tagMap,
    knownSystems: SPHERES_KNOWN_SYSTEMS,
    routableSystems: SPHERES_ROUTABLE_SYSTEMS,
    of,
    get: (type, system, id) => of(type).get(systemIdKey(system, id)),
  };
}

function resolveCanonicalRoute(entry, resolved) {
  const typeDef = SPHERES_PLUGIN_REGISTRY.entryTypesByType.get(entry.type);
  if (!typeDef?.urlOf) return null;
  if (
    !UNSCOPED_ROUTE_TYPES.has(entry.type) &&
    !SPHERES_ROUTABLE_SYSTEMS.has(entry.system)
  ) {
    return null;
  }
  const ctx = resolved?.resolveCtx;
  const enriched =
    ctx && typeDef.enrichResolved ? typeDef.enrichResolved(entry, ctx) : entry;
  return typeDef.urlOf(enriched, ctx);
}

const canonicalAliasPaths = Object.keys(SPHERES_CANONICAL_ARTICLE_ROUTES).map(
  (key) => {
    if (key.includes("/")) {
      const [system, id] = key.split("/");
      return `/${system}/articles/${id}/`;
    }
    return `/articles/${key}/`;
  },
);

const SPHERES_SEO_ASSERTIONS = [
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
    relPath: "articles/about/index.html",
    patterns: [
      [
        "redirect to /about/",
        /<meta http-equiv="refresh" content="0;url=\/about\/"/,
      ],
      [
        "canonical points to /about/",
        new RegExp(`<link rel="canonical" href="${SITE_ORIGIN}/about/"`),
      ],
      ["noindex on redirect", /<meta name="robots" content="noindex"/],
    ],
  },
  {
    relPath: "articles/legal/index.html",
    patterns: [
      [
        "redirect to /legal/",
        /<meta http-equiv="refresh" content="0;url=\/legal\/"/,
      ],
      [
        "canonical points to /legal/",
        new RegExp(`<link rel="canonical" href="${SITE_ORIGIN}/legal/"`),
      ],
      ["noindex on redirect", /<meta name="robots" content="noindex"/],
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
    relPath: "power/alteration-sop/index.html",
    patterns: [
      [
        "noindex, follow on Original sphere page",
        /<meta name="robots" content="noindex, follow"/,
      ],
      ["keeps Pagefind body for in-site Original search", /data-pagefind-body/],
    ],
  },
  {
    relPath: "power/articles/using-spheres-of-power-sop/index.html",
    patterns: [
      [
        "noindex, follow on Original article page",
        /<meta name="robots" content="noindex, follow"/,
      ],
      ["keeps Pagefind body for in-site Original search", /data-pagefind-body/],
    ],
  },
  {
    relPath: "power/alteration/index.html",
    patterns: [
      [
        "Ultimate sphere page remains indexable",
        /^(?![\s\S]*<meta name="robots" content="[^"]*noindex)/,
      ],
    ],
  },
  {
    relPath: "power/casting-traditions/share/index.html",
    patterns: [
      [
        "noindex, follow on shared tradition preview",
        /<meta name="robots" content="noindex, follow"/,
      ],
      ["pagefind ignore on shared tradition preview", /data-pagefind-ignore/],
      ["shared tradition page container", /data-shared-tradition-page/],
    ],
  },
];

export function createSpheresRouteCheckConfig() {
  return {
    resolveEntriesForRouteCheck(contentDir) {
      const { records, tagMap } = collectEntries(contentDir);
      const assigned = assignSystemUniqueIds(records);
      const archetypeMap = new Map();
      for (const { entry } of assigned) {
        if (!entry.modifies && entry.type === "archetype" && entry.className) {
          archetypeMap.set(systemIdKey(entry.system, entry.id), entry);
        }
      }
      return {
        entries: assigned.map((r) => r.entry),
        recordCount: records.length,
        tagMap,
        resolveCtx: createRouteResolveContext(tagMap, archetypeMap),
      };
    },
    routeFor: (entry, resolved) => resolveCanonicalRoute(entry, resolved),
    isHiddenEntry: (entry) =>
      (entry.type === "class" && entry.system === "pf1e") ||
      Boolean(entry.system && STAGED_SYSTEMS.has(entry.system)),
    seoAssertions: SPHERES_SEO_ASSERTIONS,
    sitemapExclusions: [
      "/casting-traditions/tabs/",
      "/casting-traditions/share/",
      "/power/alteration-sop/",
      "/power/articles/using-spheres-of-power-sop/",
      ...canonicalAliasPaths,
      "/404",
    ],
    requireSitemap: true,
  };
}
