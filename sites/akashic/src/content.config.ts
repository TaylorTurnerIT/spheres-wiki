import { defineCollection } from "astro:content";
import { inferEntryFromPath } from "@spheres-wiki/core/content/pluginRegistry";
import { createWikiLoader } from "@spheres-wiki/core/content/wikiLoader";
import { glob } from "astro/loaders";
import {
  AKASHIC_KNOWN_SYSTEMS,
  AKASHIC_PLUGIN_REGISTRY,
} from "@/akashic/wikiPlugins";

const entrySchema = AKASHIC_PLUGIN_REGISTRY.schema;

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
        normalize: (raw, relativePath) => {
          const inferred = inferEntryFromPath(
            AKASHIC_PLUGIN_REGISTRY,
            relativePath,
            AKASHIC_KNOWN_SYSTEMS,
          );
          return {
            ...inferred,
            ...raw,
            type: raw.type ?? inferred.type,
            id: raw.id ?? inferred.id,
            system: raw.system ?? inferred.system,
          };
        },
      }),
      schema: entrySchema,
    }),
  ]),
) as Record<string, ReturnType<typeof defineCollection>>;
