interface BaseCollectionLoader {
  name: string;
  load: (context: any) => Promise<void>;
  [key: string]: unknown;
}

interface CreateWikiLoaderOptions {
  readonly baseLoader: BaseCollectionLoader;
  readonly slug: string;
  readonly normalize: (
    raw: Record<string, unknown>,
    relativePath: string,
  ) => Record<string, unknown>;
}

async function rerenderEntries(context: any): Promise<void> {
  const entries = context.store.values();
  const renderedEntries = await Promise.all(
    entries.map(async (entry: any) => {
      if (typeof entry.body !== "string") return { entry, rendered: undefined };
      return {
        entry,
        rendered: await context.renderMarkdown(entry.body),
      };
    }),
  );

  for (const { entry, rendered } of renderedEntries) {
    if (!rendered) continue;
    context.store.set({
      ...entry,
      rendered,
      assetImports: rendered.metadata?.imagePaths ?? entry.assetImports,
    });
  }
}

/**
 * Wrap an injected Astro glob loader so frontmatter is normalized via plugin
 * path inference before schema validation and markdown bodies are re-rendered
 * in parallel after collection load. Keeps `src/core/` free of `astro:content`
 * and `/src/content/` references.
 */
export function createWikiLoader({
  baseLoader,
  slug,
  normalize,
}: CreateWikiLoaderOptions) {
  const pathMarker = `/${slug}/`;
  return {
    ...baseLoader,
    name: "wiki-loader",
    load: async (context: any) => {
      const originalParseData = context.parseData;
      context.parseData = async (args: any) => {
        const filePath = typeof args.filePath === "string" ? args.filePath : "";
        const idx = filePath.indexOf(pathMarker);
        const relativePath =
          idx !== -1 ? filePath.substring(idx + pathMarker.length) : args.id;
        args.data = normalize(args.data, relativePath);
        return originalParseData(args);
      };
      await baseLoader.load(context);
      await rerenderEntries(context);
    },
  };
}
