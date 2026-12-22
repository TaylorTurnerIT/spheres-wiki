import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { parse as parseYaml } from "yaml";
import {
  type CoreBaseEntry,
  type CoreBookMeta,
  type CoreEntryStore,
  type CoreTagEntry,
  type EntryResolveContext,
  mergeNormalizedEntry,
} from "../contracts/entryPlugin";
import { contentEntryKey } from "../lib/entryKey";
import {
  buildCoreEntryStore,
  buildCoreTagMap,
  type CoreStoreBookInput,
} from "./entryStore";
import { type ComposedWikiPlugins, inferEntryFromPath } from "./pluginRegistry";

const FRONTMATTER_CHUNK_SIZE = 4096;
const MAX_FRONTMATTER_BYTES = 256 * 1024;

const DEFAULT_FRONTMATTER_KEYS = new Set([
  "id",
  "name",
  "sphere",
  "dualSphere",
  "system",
  "type",
  "edition",
  "modifies",
  "tags",
  "category",
  "className",
  "archetypeId",
  "isAlternateClassFeature",
]);

export type EditionBucket = Record<string, any>;

const DEFAULT_FALLBACK_ORDER: readonly string[] = ["shared", "first"];

/** Insert an entry into a multi-edition lookup bucket without overwriting earlier winners. */
export function addToEditionBucket(
  map: Map<string, EditionBucket>,
  key: string,
  entry: any,
  edition: string | undefined,
): void {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = {};
    map.set(key, bucket);
  }
  bucket.first ??= entry;
  const slot = edition ?? "shared";
  bucket[slot] ??= entry;
}

/** Pick the highest-priority edition entry from a lookup bucket. */
export function pickEditionFromBucket(
  bucket: EditionBucket | undefined,
  edition?: string,
  fallbackOrderByEdition?: Readonly<Record<string, readonly string[]>>,
  defaultFallbackOrder: readonly string[] = DEFAULT_FALLBACK_ORDER,
): any {
  if (!bucket) return undefined;
  const order =
    edition && fallbackOrderByEdition?.[edition]
      ? fallbackOrderByEdition[edition]
      : defaultFallbackOrder;
  for (const slot of order) {
    if (bucket[slot]) return bucket[slot];
  }
  return bucket.first;
}

interface CreateEntryLinkIndexOptions {
  readonly contentDir: string;
  readonly registry: ComposedWikiPlugins;
  readonly knownSystems: ReadonlySet<string>;
  readonly routableSystems: ReadonlySet<string>;
  readonly stagedSystems: ReadonlySet<string>;
  /** Optional fallback canonicalizer for suffixed sphere ids in direct lookups. */
  readonly canonicalSphereId?: (sphereId: string, canonical?: string) => string;
}

export interface EntryLinkIndex {
  bindStore(store: CoreEntryStore): void;
  resolveEditionForFile(filePath?: string): string | undefined;
  getEntryUrl(
    type: string,
    id: string,
    base?: string,
    system?: string,
    edition?: string,
  ): string | null;
  getEntryUrlByName(
    type: string,
    name: string,
    base?: string,
    system?: string,
    sphere?: string,
    edition?: string,
  ): string | null;
}

function getMarkdownFilesRecursively(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getMarkdownFilesRecursively(filePath));
    } else if (entry.name.endsWith(".md")) {
      results.push(filePath);
    }
  }
  return results;
}

function readFrontmatterYaml(filePath: string): string | null {
  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.allocUnsafe(FRONTMATTER_CHUNK_SIZE);
    const decoder = new StringDecoder("utf8");
    let content = "";
    let offset = 0;

    while (offset < MAX_FRONTMATTER_BYTES) {
      const bytesRead = fs.readSync(
        fd,
        buffer,
        0,
        FRONTMATTER_CHUNK_SIZE,
        offset,
      );
      if (bytesRead === 0) return null;

      offset += bytesRead;
      content += decoder.write(buffer.subarray(0, bytesRead));
      if (!content.startsWith("---")) return null;

      const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
      if (match) return match[1];
    }
  } finally {
    fs.closeSync(fd);
  }
  return null;
}

function parseSimpleScalar(rawValue: string): string | null {
  const value = rawValue.trim();
  if (value === "" || value === "|" || value === ">") return null;
  if (value.startsWith('"')) {
    if (!value.endsWith('"')) return null;
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'")) return null;
    return value.slice(1, -1).replace(/''/g, "'");
  }
  const commentIndex = value.search(/\s#/);
  return (commentIndex === -1 ? value : value.slice(0, commentIndex)).trim();
}

function parseInlineStringArray(rawValue: string): string[] | null {
  const value = rawValue.trim();
  if (!value.startsWith("[") || !value.endsWith("]")) return null;
  const inner = value.slice(1, -1).trim();
  if (inner === "") return [];
  const items: string[] = [];
  for (const token of inner.split(",")) {
    const parsed = parseSimpleScalar(token);
    if (parsed === null) return null;
    items.push(parsed);
  }
  return items;
}

function parseEntryScalarFrontmatter(
  yaml: string,
): Record<string, unknown> | null {
  const frontmatter: Record<string, unknown> = {};
  for (const line of yaml.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9_-]*):(?:\s*(.*))?$/);
    if (!match) continue;
    const [, key, rawValue = ""] = match;
    if (!DEFAULT_FRONTMATTER_KEYS.has(key)) continue;
    if (key === "isAlternateClassFeature") return null;

    if (key === "tags") {
      const tags = parseInlineStringArray(rawValue);
      if (tags === null) return null;
      frontmatter.tags = tags;
      continue;
    }

    const value = parseSimpleScalar(rawValue);
    if (value === null) return null;
    frontmatter[key] = value;
  }
  return typeof frontmatter.name === "string" && frontmatter.name
    ? frontmatter
    : null;
}

function readFrontmatter(filePath: string): Record<string, unknown> {
  const yaml = readFrontmatterYaml(filePath);
  if (!yaml) return {};
  const scalar = parseEntryScalarFrontmatter(yaml);
  if (scalar) return scalar;
  try {
    return (parseYaml(yaml) as Record<string, unknown>) || {};
  } catch {
    return {};
  }
}

function collectSphereNameKeys(entry: any, scope: string, name: string) {
  const spheres = new Set<string>(
    [
      entry.sphere,
      entry.canonicalSphere,
      entry.dualSphere,
      entry.canonicalDualSphere,
    ].filter(Boolean),
  );
  return [...spheres].map((sphere) => `${scope}:${sphere}:${name}`);
}

/**
 * Create a synchronous, frontmatter-only markdown link index backed by the
 * same composed `WikiPlugin` registry as `CoreEntryStore`. Never imports
 * `astro:content` or calls `renderMarkdown`, preserving the Astro 7 cycle break
 * required by `remarkEntryLinks`.
 */
export function createEntryLinkIndex(
  options: CreateEntryLinkIndexOptions,
): EntryLinkIndex {
  const {
    contentDir,
    registry,
    knownSystems,
    routableSystems,
    stagedSystems,
    canonicalSphereId,
  } = options;
  const policy = registry.editionPolicy;

  const bookYamlCache = new Map<string, Partial<CoreBookMeta>>();
  const fileEditionCache = new Map<string, string | undefined>();

  interface IndexCache {
    entries: Map<string, EditionBucket>;
    unscopedIds: Map<string, EditionBucket>;
    names: Map<string, EditionBucket>;
    sphereCanonical: Map<string, string>;
    resolveCtx: EntryResolveContext;
  }

  let cache: IndexCache | null = null;

  function getBookMeta(bookSlug: string): Partial<CoreBookMeta> {
    if (!bookYamlCache.has(bookSlug)) {
      try {
        const bookYamlPath = path.join(contentDir, bookSlug, "_book.yaml");
        bookYamlCache.set(
          bookSlug,
          fs.existsSync(bookYamlPath)
            ? ((parseYaml(
                fs.readFileSync(bookYamlPath, "utf8"),
              ) as Partial<CoreBookMeta>) ?? {})
            : {},
        );
      } catch {
        bookYamlCache.set(bookSlug, {});
      }
    }
    return bookYamlCache.get(bookSlug) ?? {};
  }

  function indexSingleEntry(
    idx: IndexCache,
    entry: Record<string, unknown>,
    originalId: string,
    edition: string | undefined,
  ): void {
    const type = String(entry.type);
    const system = entry.system as string | undefined;
    const ids =
      originalId && originalId !== entry.id
        ? [String(entry.id), originalId]
        : [String(entry.id)];
    for (const id of ids) {
      addToEditionBucket(
        idx.entries,
        contentEntryKey(type, system, id),
        entry,
        edition,
      );
      addToEditionBucket(idx.unscopedIds, `${type}:${id}`, entry, edition);
    }

    if (type === "sphere" && typeof entry.canonicalId === "string") {
      idx.sphereCanonical.set(
        `${system ?? "_"}:${entry.id}`,
        entry.canonicalId,
      );
    }

    if (typeof entry.name !== "string" || !entry.name) return;
    if (type === "class" && !routableSystems.has(system ?? "")) return;

    const lowerName = entry.name.toLowerCase();
    const scope = `${type}:${system ?? "_"}`;
    const nameKeys = [
      `${scope}:${lowerName}`,
      `${type}:${lowerName}`,
      ...collectSphereNameKeys(entry, scope, lowerName),
    ];
    for (const key of nameKeys) {
      addToEditionBucket(idx.names, key, entry, edition);
    }
  }

  function buildIndexFromStore(store: CoreEntryStore): IndexCache {
    const idx: IndexCache = {
      entries: new Map(),
      unscopedIds: new Map(),
      names: new Map(),
      sphereCanonical: new Map(),
      resolveCtx: {
        books: store.books,
        tags: store.tags,
        knownSystems,
        routableSystems,
        of<T extends CoreBaseEntry = CoreBaseEntry>(type: string) {
          return store.of<T>(type);
        },
        get<T extends CoreBaseEntry = CoreBaseEntry>(
          type: string,
          system: string | undefined,
          id: string,
        ) {
          return store.get<T>(type, system, id);
        },
      },
    };

    for (const type of store.types()) {
      for (const entry of store.values(type)) {
        const record = entry as unknown as Record<string, unknown>;
        const originalId = entry.canonicalId ?? entry.id;
        const book = store.books.get(entry.sourceBook);
        const edition = policy
          ? policy.effectiveEdition(record, book)
          : entry.edition;
        indexSingleEntry(idx, record, originalId, edition);
      }
    }

    for (const tag of store.tags.values()) {
      const record = tag as unknown as Record<string, unknown>;
      const book = store.books.get(tag.sourceBook);
      const edition = policy
        ? policy.effectiveEdition(record, book)
        : undefined;
      indexSingleEntry(idx, record, tag.id, edition);
    }

    return idx;
  }

  function toFullBookMeta(
    bookSlug: string,
    bookMeta: Partial<CoreBookMeta>,
  ): CoreBookMeta {
    return {
      slug: bookSlug,
      title: bookMeta.title ?? bookSlug,
      publisher: bookMeta.publisher ?? "",
      publishedDate: bookMeta.publishedDate ?? "1970-01-01",
      ...(bookMeta.edition ? { edition: bookMeta.edition } : {}),
      ...(bookMeta.system ? { system: bookMeta.system } : {}),
      ...(bookMeta.staged !== undefined ? { staged: bookMeta.staged } : {}),
    };
  }

  function readRecord(
    filePath: string,
  ): { bookSlug: string; bookMeta: CoreBookMeta; entry: CoreBaseEntry } | null {
    const relPath = path.relative(contentDir, filePath);
    const parts = relPath.split(path.sep);
    const bookSlug = parts[0];
    const entryPath = parts.slice(1).join("/");
    const rawMeta = getBookMeta(bookSlug);
    if (rawMeta.staged === true) return null;

    const frontmatter = readFrontmatter(filePath);
    const inferred = inferEntryFromPath(registry, entryPath, knownSystems);
    const normalized = mergeNormalizedEntry(
      frontmatter,
      inferred,
      rawMeta.system,
    );
    if (
      typeof normalized.system === "string" &&
      stagedSystems.has(normalized.system)
    ) {
      return null;
    }

    const entryType =
      typeof normalized.type === "string" ? normalized.type : null;
    const entryId = typeof normalized.id === "string" ? normalized.id : null;
    if (!entryType || !entryId) return null;

    const isPatch =
      typeof normalized.modifies === "string" && normalized.modifies.length > 0;
    const tagField = Array.isArray(normalized.tags)
      ? { tags: normalized.tags }
      : isPatch
        ? {}
        : { tags: [] };
    return {
      bookSlug,
      bookMeta: toFullBookMeta(bookSlug, rawMeta),
      entry: {
        ...normalized,
        type: entryType,
        id: entryId,
        sourceBook: bookSlug,
        ...tagField,
      } as unknown as CoreBaseEntry,
    };
  }

  function buildCache(): IndexCache {
    if (!fs.existsSync(contentDir)) {
      return buildIndexFromStore(
        buildCoreEntryStore({
          registry,
          books: [],
          stagedSystems,
          knownSystems,
          routableSystems,
        }),
      );
    }

    const bookMetaMap = new Map<string, CoreBookMeta>();
    const entriesByBook = new Map<string, CoreBaseEntry[]>();
    const tagsByBook = new Map<
      string,
      Array<Omit<CoreTagEntry, "type" | "sourceBook">>
    >();

    for (const filePath of getMarkdownFilesRecursively(contentDir)) {
      const rec = readRecord(filePath);
      if (!rec) continue;
      if (!bookMetaMap.has(rec.bookSlug)) {
        bookMetaMap.set(rec.bookSlug, rec.bookMeta);
      }
      if (rec.entry.type === "tag") {
        const list = tagsByBook.get(rec.bookSlug) ?? [];
        list.push(
          rec.entry as unknown as Omit<CoreTagEntry, "type" | "sourceBook">,
        );
        tagsByBook.set(rec.bookSlug, list);
        continue;
      }
      const list = entriesByBook.get(rec.bookSlug) ?? [];
      list.push(rec.entry);
      entriesByBook.set(rec.bookSlug, list);
    }

    const tagMap = buildCoreTagMap(
      [...tagsByBook.entries()].map(([slug, rawTagEntries]) => ({
        slug,
        rawTagEntries,
      })),
    );
    const books: CoreStoreBookInput[] = [...entriesByBook.entries()].map(
      ([slug, entries]) => {
        const meta = bookMetaMap.get(slug);
        return {
          slug,
          publishedDate: meta?.publishedDate ?? "1970-01-01",
          sourceBookTitle: meta?.title,
          edition: meta?.edition,
          entries,
        };
      },
    );

    const store = buildCoreEntryStore({
      registry,
      books,
      stagedSystems,
      knownSystems,
      routableSystems,
      bookMetaMap,
      tagMap,
    });
    return buildIndexFromStore(store);
  }

  function ensureCache(): IndexCache {
    if (!cache) cache = buildCache();
    return cache;
  }

  function buildUrl(
    entry: Record<string, unknown>,
    base: string,
    ctx: EntryResolveContext,
  ): string | null {
    const typeDef = registry.entryTypesByType.get(String(entry.type));
    if (!typeDef?.urlOf) return null;
    const relHref = typeDef.urlOf(entry, ctx);
    if (!relHref) return null;
    const basePath = base.endsWith("/") ? base.slice(0, -1) : base;
    return `${basePath}${relHref}`;
  }

  function effectiveEdition(
    system: string | undefined,
    edition?: string,
  ): string | undefined {
    if (policy?.effectiveLookupEdition) {
      return policy.effectiveLookupEdition(system, edition);
    }
    return edition;
  }

  function pick(bucket: EditionBucket | undefined, edition?: string): any {
    return pickEditionFromBucket(
      bucket,
      edition,
      policy?.bucketFallbackOrder,
      policy?.defaultBucketFallbackOrder ?? DEFAULT_FALLBACK_ORDER,
    );
  }

  return {
    bindStore(store: CoreEntryStore): void {
      for (const [slug, meta] of store.books) {
        bookYamlCache.set(slug, meta);
      }
      cache = buildIndexFromStore(store);
    },

    resolveEditionForFile(filePath?: string): string | undefined {
      if (!filePath || !policy) return undefined;
      const resolved = path.resolve(filePath);
      if (fileEditionCache.has(resolved)) return fileEditionCache.get(resolved);

      const relPath = path.relative(contentDir, resolved);
      if (!relPath || relPath.startsWith("..") || path.isAbsolute(relPath)) {
        fileEditionCache.set(resolved, undefined);
        return undefined;
      }

      const parts = relPath.split(path.sep);
      const bookSlug = parts[0];
      const entryPath = parts.slice(1).join("/");
      if (!bookSlug || !entryPath) {
        fileEditionCache.set(resolved, undefined);
        return undefined;
      }

      const bookMeta = getBookMeta(bookSlug);
      const frontmatter = fs.existsSync(resolved)
        ? readFrontmatter(resolved)
        : {};
      const inferred = inferEntryFromPath(registry, entryPath, knownSystems);
      const normalized = mergeNormalizedEntry(
        frontmatter,
        inferred,
        bookMeta.system,
      );
      const edition = policy.effectiveEdition(normalized, {
        slug: bookSlug,
        title: bookMeta.title ?? bookSlug,
        publisher: bookMeta.publisher ?? "",
        publishedDate: bookMeta.publishedDate ?? "1970-01-01",
        edition: bookMeta.edition,
      });
      fileEditionCache.set(resolved, edition);
      return edition;
    },

    getEntryUrl(
      type: string,
      id: string,
      base = "/",
      system?: string,
      edition?: string,
    ): string | null {
      const idx = ensureCache();
      const eff = effectiveEdition(system, edition);
      const bucket = system
        ? idx.entries.get(contentEntryKey(type, system, id))
        : idx.unscopedIds.get(`${type}:${id}`);
      const entry = pick(bucket, eff);
      return entry ? buildUrl(entry, base, idx.resolveCtx) : null;
    },

    getEntryUrlByName(
      type: string,
      name: string,
      base = "/",
      system?: string,
      sphere?: string,
      edition?: string,
    ): string | null {
      const idx = ensureCache();
      const eff = effectiveEdition(system, edition);
      const lowerName = name.toLowerCase();

      if (sphere) {
        const scope = `${type}:${system ?? "_"}`;
        let entry = pick(idx.names.get(`${scope}:${sphere}:${lowerName}`), eff);
        if (!entry) {
          const canonical =
            idx.sphereCanonical.get(`${system ?? "_"}:${sphere}`) ??
            (canonicalSphereId ? canonicalSphereId(sphere) : sphere);
          if (canonical !== sphere) {
            entry = pick(
              idx.names.get(`${scope}:${canonical}:${lowerName}`),
              eff,
            );
          }
        }
        if (!entry) {
          entry = pick(idx.names.get(`${scope}:any:${lowerName}`), eff);
        }
        return entry ? buildUrl(entry, base, idx.resolveCtx) : null;
      }

      const scopedKey = `${type}:${system ?? ""}${system ? ":" : ""}${lowerName}`;
      const entry =
        pick(idx.names.get(scopedKey), eff) ??
        pick(idx.names.get(`${type}:${lowerName}`), eff);
      return entry ? buildUrl(entry, base, idx.resolveCtx) : null;
    },
  };
}
