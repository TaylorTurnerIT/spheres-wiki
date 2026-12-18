import { defineCollection } from "astro:content";
import { EventEmitter } from "node:events";
import { createWikiLoader } from "@spheres-wiki/core/content/wikiLoader";
import { glob } from "astro/loaders";
import { normalizeEntryData } from "@/spheres/lib/entryNormalization";
import { SPHERES_PLUGIN_REGISTRY } from "@/spheres/wikiPlugins";

// Increase listener limit because Astro creates a watcher per book collection
EventEmitter.defaultMaxListeners = 300;

export const entrySchema = SPHERES_PLUGIN_REGISTRY.schema;

// Auto-discover every book that has both a _book.yaml AND at least one .md entry.
const bookYamls = import.meta.glob("./content/*/_book.yaml");
const bookMarkdowns = import.meta.glob("./content/**/*.md");
const slugsWithContent = new Set(
  Object.keys(bookMarkdowns).map((p) => p.split("/")[2]),
);
const discoveredSlugs = Object.keys(bookYamls)
  .map((p) => p.replace("./content/", "").replace("/_book.yaml", ""))
  .filter((slug) => slugsWithContent.has(slug));

export const collections = Object.fromEntries(
  discoveredSlugs.map((slug) => [
    slug,
    defineCollection({
      loader: createWikiLoader({
        baseLoader: glob({
          pattern: "**/*.md",
          base: `./src/content/${slug}`,
        }),
        slug,
        normalize: (raw, relativePath) => normalizeEntryData(raw, relativePath),
      }),
      schema: entrySchema,
    }),
  ]),
) as Record<string, ReturnType<typeof defineCollection>>;
