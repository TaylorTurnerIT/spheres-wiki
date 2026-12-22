// astro.config.mjs

import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import { vanillaExtractIntegration } from "@spheres-wiki/core/astro/vanillaExtractIntegration.ts";
import { wikiConfigIntegration } from "@spheres-wiki/core/astro/wikiConfigIntegration.ts";
import rehypeNormalizeHeadings from "@spheres-wiki/core/lib/rehypeNormalizeHeadings.ts";
import rehypeNoteCallouts from "@spheres-wiki/core/lib/rehypeNoteCallouts.ts";
import rehypeSanitizeContent from "@spheres-wiki/core/lib/rehypeSanitizeContent.ts";
import rehypeScopeSubentryHeadingIds from "@spheres-wiki/core/lib/rehypeScopeSubentryHeadingIds.ts";
import rehypeTableScroll from "@spheres-wiki/core/lib/rehypeTableScroll.ts";
import remarkArticleHeadings from "@spheres-wiki/core/lib/remarkArticleHeadings.ts";
import remarkStripBodySource from "@spheres-wiki/core/lib/remarkStripBodySource.ts";
import remarkStripTocFlags from "@spheres-wiki/core/lib/remarkStripTocFlags.ts";
import { spheresAssetsIntegration } from "@spheres-wiki/spheres/astro/spheresAssetsIntegration.ts";
import { defineConfig } from "astro/config";
import rehypeRaw from "rehype-raw";
import { parse as parseYaml } from "yaml";
import { CANONICAL_ARTICLE_ROUTES } from "./src/spheres/lib/articleRoutes.ts";
import remarkEntryLinks from "./src/spheres/lib/remarkEntryLinks.ts";

// Astro/Vite legitimately attach many listeners to one dev FSWatcher in this
// content-heavy repo. Raise the cap early so dev startup stays warning-free.
EventEmitter.defaultMaxListeners = Math.max(
  EventEmitter.defaultMaxListeners,
  128,
);

/** Vite plugin: transform *.yaml / *.yml imports into ES modules */
const yamlPlugin = {
  name: "vite-yaml",
  transform(src, id) {
    if (!id.endsWith(".yaml") && !id.endsWith(".yml")) return null;
    const parsed = parseYaml(src);
    return {
      code: `export default ${JSON.stringify(parsed)};`,
      map: null,
    };
  },
};

const siteBase = "/";

const TOP_LEVEL_H2_CONTENT_RE =
  /(?:^|\/)(?:articles\/(?:.+\/)?[^/]+|spheres\/[^/]+|classes\/[^/]+|archetypes\/[^/]+|tags\/[^/]+)\.md$/;

const rawDevHost = process.env.DEV_HOST?.trim();
const devHost = !rawDevHost
  ? "127.0.0.1"
  : rawDevHost === "true"
    ? true
    : rawDevHost;
const devAllowedHosts = (process.env.DEV_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);
const allowedHostsOption =
  devAllowedHosts.length > 0 ? { allowedHosts: devAllowedHosts } : {};

const SITEMAP_EXCLUDED_PATTERNS = [
  /\/casting-traditions\/tabs\//,
  /\/casting-traditions\/share(?:\/|$)/,
  /\/import-queue(?:\/|$)/,
  /\/404(?:\.html|\/)?$/,
  ...Object.keys(CANONICAL_ARTICLE_ROUTES).map((key) => {
    if (key.includes("/")) {
      const [system, id] = key.split("/");
      return new RegExp(`/${system}/articles/${id}/?$`);
    }
    return new RegExp(`/articles/${key}/?$`);
  }),
];

const NOINDEX_META_RE =
  /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i;
const DIST_DIR_PATH = fileURLToPath(new URL("../../dist", import.meta.url));
const HEAD_PEEK_BYTES = 8192;
const headPeekBuffer = Buffer.alloc(HEAD_PEEK_BYTES);

function isNoindexBuiltPage(pageUrl) {
  let pathname;
  try {
    pathname = new URL(pageUrl).pathname;
  } catch {
    return false;
  }
  const relative = decodeURIComponent(pathname.replace(/^\/+/, ""));
  const htmlPath = relative
    ? path.join(DIST_DIR_PATH, relative, "index.html")
    : path.join(DIST_DIR_PATH, "index.html");
  let fd;
  try {
    fd = fs.openSync(htmlPath, "r");
    const bytesRead = fs.readSync(fd, headPeekBuffer, 0, HEAD_PEEK_BYTES, 0);
    return NOINDEX_META_RE.test(headPeekBuffer.toString("utf8", 0, bytesRead));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const SYSTEMLESS_ARTICLE_REDIRECTS = Object.fromEntries(
  Object.entries(CANONICAL_ARTICLE_ROUTES)
    .filter(([key]) => !key.includes("/"))
    .map(([id, target]) => [
      `/articles/${id}/`,
      `${siteBase}${target.replace(/^\/+/, "")}`,
    ]),
);

export default defineConfig({
  site: "https://spheres.wiki",
  base: siteBase,
  redirects: {
    ...SYSTEMLESS_ARTICLE_REDIRECTS,
    "/power/death/curse/": `${siteBase}power/death/curse-death/`,
    "/power/mana/bulwark/": `${siteBase}power/mana/bulwark-mana/`,
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "tap",
  },
  markdown: {
    processor: unified({
      remarkPlugins: [
        [remarkEntryLinks, { base: siteBase }],
        remarkStripBodySource,
        remarkStripTocFlags,
        remarkArticleHeadings,
      ],
      rehypePlugins: [
        rehypeRaw,
        rehypeSanitizeContent,
        rehypeNoteCallouts,
        [
          rehypeNormalizeHeadings,
          {
            resolveMinDepth: (filePath) =>
              TOP_LEVEL_H2_CONTENT_RE.test(filePath) ? 2 : null,
          },
        ],
        rehypeScopeSubentryHeadingIds,
        rehypeTableScroll,
      ],
    }),
  },
  integrations: [
    vanillaExtractIntegration(),
    spheresAssetsIntegration(),
    wikiConfigIntegration({
      siteConfigPath: fileURLToPath(
        new URL("./src/config/wiki.site.config.ts", import.meta.url),
      ),
      themeConfigPath: fileURLToPath(
        new URL("./src/config/wiki.theme.config.ts", import.meta.url),
      ),
      coversDir: fileURLToPath(new URL("./src/assets/covers", import.meta.url)),
    }),
    sitemap({
      filter: (page) =>
        !SITEMAP_EXCLUDED_PATTERNS.some((pattern) => pattern.test(page)) &&
        !isNoindexBuiltPage(page),
    }),
  ],
  // CONCURRENCY NOTE: parallel page rendering scales with available cores (clamped 6..12)
  // and can be overridden via ASTRO_BUILD_CONCURRENCY.
  // getStaticPaths() runs once per page file; concurrency controls simultaneous page renders.
  // Keep experimental.incrementalBuild off: Astro disables it whenever concurrency > 1,
  // and concurrent builds are faster on clean CI runs (28.2s vs 29.3s) without experimental
  // cache-invalidation risk across cross-entry links (#54).
  outDir: "../../dist",
  build: {
    concurrency:
      Number(process.env.ASTRO_BUILD_CONCURRENCY) ||
      Math.max(6, Math.min(12, os.availableParallelism())),
    inlineStylesheets: "never",
  },
  server: {
    host: devHost,
    port: 4321,
    ...allowedHostsOption,
  },
  vite: {
    ssr: {
      noExternal: [
        "@spheres-wiki/core",
        "@spheres-wiki/pf1e",
        "@spheres-wiki/spheres",
      ],
    },
    build: {
      chunkSizeWarningLimit: 200,
      // Keep JS module chunks as external files so strict CSP (`script-src`
      // without `'unsafe-inline'`) works across all routes and `<ClientRouter />`
      // View Transitions (#273). Non-JS assets keep Vite's 4 KiB inline default.
      assetsInlineLimit: (filePath) =>
        /\.(?:m?js)$/.test(filePath) ? false : undefined,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "core-runtime",
                test: /(?:packages\/core\/src\/(?:lib\/(?:pageLifecycle|preferencesUi|recentPages)|contracts\/(?:entryPolicy|searchRegistry))|sites\/spheres\/src\/spheres\/(?:clientEntryPolicy|searchConfig|lib\/(?:contentPreferences|preferenceConstants|preferencesDomClient)))\.ts$/,
              },
              {
                name: "client-utils",
                test: /packages\/core\/src\/lib\/(?:safeDom|urlSync|asyncState|url)\.ts$/,
              },
              {
                name: "browse-catalog-utils",
                test: /packages\/core\/src\/lib\/(?:searchShortcuts|anchorScroll)\.ts$/,
              },
            ],
          },
        },
      },
    },
    css: {
      transformer: "lightningcss",
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [yamlPlugin],
    server: {
      ...allowedHostsOption,
      watch: {
        ignored: ["**/.claude/**", "**/.cave/**", "**/node_modules/**"],
      },
      fs: {
        allow: ["../.."],
      },
    },
  },
});
