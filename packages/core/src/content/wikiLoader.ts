import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

interface WikiRenderedContent {
  readonly html: string;
  readonly metadata?: {
    readonly imagePaths?: string[];
  };
}

interface WikiStoreEntry {
  readonly id: string;
  readonly data: Record<string, unknown>;
  readonly body?: string;
  readonly filePath?: string;
  readonly rendered?: WikiRenderedContent;
  readonly assetImports?: string[];
}

interface WikiLoaderParseDataArgs<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly id: string;
  readonly filePath?: string;
  data: TData;
}

interface WikiLoaderContext {
  readonly config?: {
    readonly root?: unknown;
  };
  readonly store: {
    values(): Iterable<WikiStoreEntry>;
    set<TData extends Record<string, unknown>>(
      entry: Omit<WikiStoreEntry, "data"> & { data: TData },
    ): boolean;
  };
  parseData<TData extends Record<string, unknown>>(
    args: WikiLoaderParseDataArgs<TData>,
  ): Promise<TData>;
  renderMarkdown(
    markdown: string,
    options?: { fileURL?: URL },
  ): Promise<WikiRenderedContent>;
}

function resolveRootDir(root: unknown): string | undefined {
  if (root instanceof URL) return fileURLToPath(root);
  if (typeof root !== "string" || !root) return undefined;
  return root.startsWith("file://") ? fileURLToPath(root) : root;
}

function resolveEntryFileUrl(
  rootDir: string | undefined,
  filePath: string | undefined,
): URL | undefined {
  if (!filePath) return undefined;
  const resolved = rootDir
    ? path.resolve(rootDir, filePath)
    : path.resolve(filePath);
  return pathToFileURL(resolved);
}

async function rerenderEntries(
  context: WikiLoaderContext,
  freshlyRenderedIds: ReadonlySet<string>,
): Promise<void> {
  // Astro 7's glob() calls entryType.getRenderFunction() directly and populates
  // `entry.rendered` with real filePath context for freshly parsed entries.
  // Skip those on clean builds while re-rendering warm-cache or unrendered
  // entries in parallel with resolved fileURL context.
  const entriesToRender = [...context.store.values()].filter(
    (entry) =>
      typeof entry.body === "string" &&
      (!freshlyRenderedIds.has(String(entry.id)) || !entry.rendered),
  );
  if (entriesToRender.length === 0) return;

  const rootDir = resolveRootDir(context.config?.root);
  const renderedEntries = await Promise.all(
    entriesToRender.map(async (entry) => {
      const fileURL = resolveEntryFileUrl(rootDir, entry.filePath);
      return {
        entry,
        rendered: await context.renderMarkdown(
          entry.body as string,
          fileURL ? { fileURL } : undefined,
        ),
      };
    }),
  );

  for (const { entry, rendered } of renderedEntries) {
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
 * entries freshly rendered by the base loader in this run. Keeps
 * `packages/core/` free of `astro:content` and `/src/content/` references.
 */
export function createWikiLoader<
  TLoader extends { name: string; load: (context: never) => Promise<void> },
>({
  baseLoader,
  slug,
  normalize,
}: {
  readonly baseLoader: TLoader;
  readonly slug: string;
  readonly normalize: (
    raw: Record<string, unknown>,
    relativePath: string,
  ) => Record<string, unknown>;
}): TLoader {
  const pathMarker = `/${slug}/`;
  return {
    ...baseLoader,
    name: "wiki-loader",
    load: async (context: WikiLoaderContext) => {
      const freshlyRenderedIds = new Set<string>();
      const originalParseData = context.parseData;
      context.parseData = async <TData extends Record<string, unknown>>(
        args: WikiLoaderParseDataArgs<TData>,
      ): Promise<TData> => {
        const filePath = typeof args.filePath === "string" ? args.filePath : "";
        const idx = filePath.indexOf(pathMarker);
        const relativePath =
          idx !== -1 ? filePath.substring(idx + pathMarker.length) : args.id;
        args.data = normalize(args.data, relativePath) as TData;
        const parsed = await originalParseData(args);
        if (args.id !== undefined) {
          freshlyRenderedIds.add(String(args.id));
        }
        return parsed;
      };
      await (baseLoader.load as (context: WikiLoaderContext) => Promise<void>)(
        context,
      );
      await rerenderEntries(context, freshlyRenderedIds);
    },
  };
}
