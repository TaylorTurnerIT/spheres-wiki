import { z } from "zod";
import {
  createCoreBaseFields,
  type WikiPlugin,
} from "../contracts/entryPlugin";

interface CorePluginOptions {
  /** Optional map of `${system}/${id}` (or `${id}` for systemless articles) -> canonical root-relative article href. */
  readonly canonicalArticleRoutes?: Readonly<Record<string, string>>;
}

function createTagSchema() {
  return z.object({
    type: z.literal("tag"),
    id: z.string().regex(/^[a-z0-9-]+$/, "id must be lowercase kebab-case"),
    label: z.string(),
    priority: z.number().int(),
    description: z.string(),
    featCategory: z.boolean().optional(),
    system: z.string().optional(),
    sphere: z.string().optional(),
    hidden: z.boolean().optional(),
  });
}

function createArticleSchema() {
  return z.object({
    type: z.literal("article"),
    ...createCoreBaseFields(),
  });
}

/**
 * Core RPG-agnostic `WikiPlugin` registering `tag` and `article` entries.
 * Site layers inject canonical article aliases via `canonicalArticleRoutes`.
 */
export function createCorePlugin(options: CorePluginOptions = {}): WikiPlugin {
  const canonicalRoutes = options.canonicalArticleRoutes ?? {};

  return {
    name: "core",
    entryTypes: [
      {
        type: "tag",
        schema: createTagSchema(),
        inheritBaseFields: false,
        pathPriority: 5,
        inferFromPath(segments) {
          if (segments.length === 2 && segments[0] === "tags") {
            return { type: "tag", id: segments[1] };
          }
          return null;
        },
        urlOf(entry) {
          if (typeof entry.id !== "string" || !entry.id) return null;
          return `/tags/${entry.id}/`;
        },
      },
      {
        type: "article",
        schema: createArticleSchema(),
        pathPriority: 5,
        inferFromPath(segments) {
          if (segments.length >= 2 && segments[0] === "articles") {
            return { type: "article", id: segments[segments.length - 1] };
          }
          return null;
        },
        urlOf(entry) {
          if (typeof entry.id !== "string" || !entry.id) return null;
          const system =
            typeof entry.system === "string" && entry.system
              ? entry.system
              : undefined;
          const key = system ? `${system}/${entry.id}` : entry.id;
          const canonical = canonicalRoutes[key];
          if (canonical) return canonical;
          return system
            ? `/${system}/articles/${entry.id}/`
            : `/articles/${entry.id}/`;
        },
      },
    ],
  };
}
