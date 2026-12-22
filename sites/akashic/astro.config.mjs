import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import { vanillaExtractIntegration } from "@spheres-wiki/core/astro/vanillaExtractIntegration.ts";
import { wikiConfigIntegration } from "@spheres-wiki/core/astro/wikiConfigIntegration.ts";
import rehypeNormalizeHeadings from "@spheres-wiki/core/lib/rehypeNormalizeHeadings.ts";
import rehypeSanitizeContent from "@spheres-wiki/core/lib/rehypeSanitizeContent.ts";
import rehypeScopeSubentryHeadingIds from "@spheres-wiki/core/lib/rehypeScopeSubentryHeadingIds.ts";
import rehypeTableScroll from "@spheres-wiki/core/lib/rehypeTableScroll.ts";
import remarkArticleHeadings from "@spheres-wiki/core/lib/remarkArticleHeadings.ts";
import remarkStripBodySource from "@spheres-wiki/core/lib/remarkStripBodySource.ts";
import remarkStripTocFlags from "@spheres-wiki/core/lib/remarkStripTocFlags.ts";
import { defineConfig } from "astro/config";
import rehypeRaw from "rehype-raw";
import { parse as parseYaml } from "yaml";
import remarkAkashicEntryLinks from "./src/akashic/lib/remarkEntryLinks.ts";

EventEmitter.defaultMaxListeners = Math.max(
  EventEmitter.defaultMaxListeners,
  64,
);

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
  /(?:^|\/)(?:articles\/[^/]+|classes\/[^/]+|archetypes\/[^/]+)\.md$/;

export default defineConfig({
  site: "https://akashic.spheres.wiki",
  base: siteBase,
  prefetch: {
    prefetchAll: false,
    defaultStrategy: "hover",
  },
  markdown: {
    processor: unified({
      remarkPlugins: [
        [remarkAkashicEntryLinks, { base: siteBase }],
        remarkStripBodySource,
        remarkStripTocFlags,
        remarkArticleHeadings,
      ],
      rehypePlugins: [
        rehypeRaw,
        rehypeSanitizeContent,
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
      filter: (page) => !/\/404(?:\.html|\/)?$/.test(page),
    }),
  ],
  outDir: "../../dist-akashic",
  build: {
    concurrency: 4,
  },
  server: {
    host: "127.0.0.1",
    port: 4322,
  },
  vite: {
    ssr: {
      noExternal: ["@spheres-wiki/core", "@spheres-wiki/pf1e"],
    },
    build: {
      chunkSizeWarningLimit: 200,
      assetsInlineLimit: (filePath) =>
        /\.(?:m?js)$/.test(filePath) ? false : undefined,
    },
    css: {
      transformer: "lightningcss",
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [yamlPlugin],
    server: {
      watch: {
        ignored: ["**/.claude/**", "**/.cave/**", "**/node_modules/**"],
      },
      fs: {
        allow: ["../.."],
      },
    },
  },
});
