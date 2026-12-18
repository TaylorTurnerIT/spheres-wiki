import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

function resolveRootDir(root: unknown): string | undefined {
  if (root instanceof URL) return fileURLToPath(root);
  if (typeof root !== "string" || !root) return undefined;
  return root.startsWith("file://") ? fileURLToPath(root) : root;
}

function resolveEntryFileUrl(
  rootDir: string | undefined,
  filePath: unknown,
): URL | undefined {
  if (!rootDir || typeof filePath !== "string" || !filePath) return undefined;
  return pathToFileURL(path.resolve(rootDir, filePath));
}

async function rerenderEntries(
  context: any,
  freshlyRenderedIds: ReadonlySet<string>,
): Promise<void> {
  const entriesToRender = [...context.store.values()].filter(
    (entry: any) =>
      typeof entry.body === "string" &&
      (!freshlyRenderedIds.has(String(entry.id)) || !entry.rendered),
  );
  if (entriesToRender.length === 0) return;

  const rootDir = resolveRootDir(context.config?.root);
  const renderedEntries = await Promise.all(
    entriesToRender.map(async (entry: any) => {
      const fileURL = resolveEntryFileUrl(rootDir, entry.filePath);
      return {
        entry,
        rendered: await context.renderMarkdown(
          entry.body,
          fileURL ? { fileURL } : undefined,
        ),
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
 * path inference before schema validation and warm-cache markdown entries are
 * re-rendered in parallel after collection load without double-rendering
 * entries freshly rendered by the base loader in this run.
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
      const freshlyRenderedIds = new Set<string>();
      const originalParseData = context.parseData;
      context.parseData = async (args: any) => {
        const filePath = typeof args.filePath === "string" ? args.filePath : "";
        const idx = filePath.indexOf(pathMarker);
        const relativePath =
          idx !== -1 ? filePath.substring(idx + pathMarker.length) : args.id;
        args.data = normalize(args.data, relativePath);
        const parsed = await originalParseData(args);
        if (args.id !== undefined) {
          freshlyRenderedIds.add(String(args.id));
        }
        return parsed;
      };
      await baseLoader.load(context);
      await rerenderEntries(context, freshlyRenderedIds);
    },
  };
}
