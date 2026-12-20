import {
  type CoreAssignedRecord,
  type CoreBaseEntry,
  type CoreBookMeta,
  type CoreEntryStore,
  type CoreIdentityRecord,
  type CoreTagEntry,
  type EntryResolveContext,
  type GlobalEntryKey,
  type MutableCoreEntryStore,
  mergeNormalizedEntry,
  type RawCollectionEntry,
  type ScopedEntryKey,
} from "../contracts/entryPlugin";
import { contentEntryKey, toScopedEntryKey } from "../lib/entryKey";
import {
  applySinglePatch,
  comparePatchRecords,
  type PatchableEntry,
} from "../lib/errataDagVerifier";
import { assignUniqueEntryIds } from "./identity";
import { type ComposedWikiPlugins, inferEntryFromPath } from "./pluginRegistry";

type RawTagInput = Omit<CoreTagEntry, "type" | "sourceBook">;

export interface CoreStoreBookInput<
  TEntry extends CoreBaseEntry = CoreBaseEntry,
> {
  readonly slug: string;
  readonly publishedDate: string;
  readonly sourceBookTitle?: string;
  readonly edition?: string;
  readonly entries: readonly TEntry[];
}

interface ResolveCoreStoreInput<
  TBook extends CoreBookMeta = CoreBookMeta,
  TRaw extends RawCollectionEntry = RawCollectionEntry,
> {
  readonly registry: ComposedWikiPlugins;
  readonly bookMetaModules: Readonly<
    Record<string, { default: Omit<TBook, "slug"> }>
  >;
  readonly markdownPaths?: readonly string[];
  readonly collectionSlugs?: readonly string[];
  readonly getCollection: (slug: string) => Promise<TRaw[]>;
  readonly knownSystems: ReadonlySet<string>;
  readonly routableSystems: ReadonlySet<string>;
  readonly stagedSystems: ReadonlySet<string>;
}

const EMPTY_SCOPED_MAP: ReadonlyMap<ScopedEntryKey, CoreBaseEntry> = new Map();

function isStaged(
  system: string | undefined,
  stagedSystems: ReadonlySet<string>,
): boolean {
  return system !== undefined && stagedSystems.has(system);
}

/** Fetch every real collection in parallel while preserving book context. */
export async function fetchBookCollections<T>(
  slugs: readonly string[],
  getCollection: (slug: string) => Promise<T[]>,
): Promise<Array<{ slug: string; entries: T[] }>> {
  return Promise.all(
    slugs.map(async (slug) => {
      try {
        return { slug, entries: await getCollection(slug) };
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw new Error(
          `Failed to load content collection "${slug}": ${detail}`,
          { cause },
        );
      }
    }),
  );
}

/** Build the bare-id tag map, throwing on duplicate tag definitions across books. */
export function buildCoreTagMap<TTag extends CoreTagEntry = CoreTagEntry>(
  books: ReadonlyArray<{
    readonly slug: string;
    readonly rawTagEntries: readonly RawTagInput[];
  }>,
): Map<string, TTag> {
  const tagMap = new Map<string, TTag>();
  for (const book of books) {
    const seenInBook = new Set<string>();
    for (const raw of book.rawTagEntries) {
      if (seenInBook.has(raw.id)) {
        throw new Error(
          `Duplicate tag "${raw.id}" defined twice in "${book.slug}"`,
        );
      }
      seenInBook.add(raw.id);
      if (tagMap.has(raw.id)) {
        throw new Error(
          `Duplicate tag "${raw.id}" defined in both "${tagMap.get(raw.id)?.sourceBook}" and "${book.slug}"`,
        );
      }
      tagMap.set(raw.id, {
        type: "tag",
        ...raw,
        sourceBook: book.slug,
      } as TTag);
    }
  }
  return tagMap;
}

function extractBookSlugFromPath(filePath: string): string | undefined {
  const match = filePath.match(/(?:^|\/)content\/([^/]+)\//);
  return match?.[1];
}

function buildBookMetaMap<TBook extends CoreBookMeta>(
  modules: Readonly<Record<string, { default: Omit<TBook, "slug"> }>>,
): Map<string, TBook> {
  const map = new Map<string, TBook>();
  for (const [filePath, mod] of Object.entries(modules)) {
    const slug = filePath.split("/").at(-2);
    if (!slug) continue;
    map.set(slug, { slug, ...mod.default } as TBook);
  }
  return map;
}

function discoverCollectionSlugs(
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
  markdownPaths: readonly string[],
): string[] {
  const slugsWithContent = new Set<string>();
  for (const p of markdownPaths) {
    const slug = extractBookSlugFromPath(p);
    if (slug) slugsWithContent.add(slug);
  }
  return [...bookMetaMap.keys()].filter((slug) => slugsWithContent.has(slug));
}

function applyEnrichers(
  entry: Record<string, unknown>,
  body: string | undefined,
  type: string,
  registry: ComposedWikiPlugins,
): Record<string, unknown> {
  const enrichers = registry.enrichNormalizedByType.get(type);
  if (!enrichers || enrichers.length === 0) return entry;
  let current = entry;
  for (const fn of enrichers) {
    current = fn(current, body);
  }
  return current;
}

function createMapAccessors(
  mapsByType: ReadonlyMap<string, Map<ScopedEntryKey, CoreBaseEntry>>,
) {
  return {
    of<T extends CoreBaseEntry = CoreBaseEntry>(type: string) {
      return (mapsByType.get(type) ?? EMPTY_SCOPED_MAP) as ReadonlyMap<
        ScopedEntryKey,
        T
      >;
    },
    get<T extends CoreBaseEntry = CoreBaseEntry>(
      type: string,
      system: string | undefined,
      id: string,
    ) {
      return mapsByType.get(type)?.get(toScopedEntryKey(system, id)) as
        | T
        | undefined;
    },
  };
}

function createResolveContext(
  mapsByType: ReadonlyMap<string, Map<ScopedEntryKey, CoreBaseEntry>>,
  books: ReadonlyMap<string, CoreBookMeta>,
  tags: ReadonlyMap<string, CoreTagEntry>,
  knownSystems: ReadonlySet<string>,
  routableSystems: ReadonlySet<string>,
): EntryResolveContext {
  return {
    books,
    tags,
    knownSystems,
    routableSystems,
    ...createMapAccessors(mapsByType),
  };
}

function applyPatchRecord<TRecord extends CoreAssignedRecord<CoreBaseEntry>>(
  record: TRecord,
  mapsByType: Map<string, Map<ScopedEntryKey, CoreBaseEntry>>,
  entryPatchSourceBooks: Map<GlobalEntryKey, string[]>,
  appliedPatchesByKey: Map<GlobalEntryKey, TRecord[]>,
): void {
  const patch = record.entry;
  const typeMap = mapsByType.get(patch.type);
  if (!typeMap) return;
  const targetId = patch.modifies;
  if (!targetId) return;

  const targetKey = toScopedEntryKey(patch.system, targetId);
  const existing = typeMap.get(targetKey);
  if (!existing) {
    throw new Error(
      `Patch target not found: ${patch.type}:${patch.system ?? "_"}:${targetId}`,
    );
  }

  const resolvedKey = contentEntryKey(patch.type, existing.system, existing.id);
  const patchBooks = entryPatchSourceBooks.get(resolvedKey) ?? [];
  patchBooks.push(patch.sourceBook);
  entryPatchSourceBooks.set(resolvedKey, patchBooks);

  const patchRecords = appliedPatchesByKey.get(resolvedKey) ?? [];
  patchRecords.push(record);
  appliedPatchesByKey.set(resolvedKey, patchRecords);

  const patched = applySinglePatch(
    existing as unknown as PatchableEntry,
    patch as unknown as PatchableEntry,
  );
  typeMap.set(targetKey, patched as unknown as CoreBaseEntry);
}

function buildMapsFromAssigned<
  TRecord extends CoreAssignedRecord<CoreBaseEntry>,
>(
  assigned: readonly TRecord[],
  registry: ComposedWikiPlugins,
): {
  mapsByType: Map<string, Map<ScopedEntryKey, CoreBaseEntry>>;
  entrySourceBook: Map<GlobalEntryKey, string>;
  entryPatchSourceBooks: Map<GlobalEntryKey, string[]>;
  appliedPatchesByKey: Map<GlobalEntryKey, TRecord[]>;
} {
  const mapsByType = new Map<string, Map<ScopedEntryKey, CoreBaseEntry>>();
  for (const type of registry.entryTypesByType.keys()) {
    if (type !== "tag") {
      mapsByType.set(type, new Map());
    }
  }

  const entrySourceBook = new Map<GlobalEntryKey, string>();
  const entryPatchSourceBooks = new Map<GlobalEntryKey, string[]>();
  const appliedPatchesByKey = new Map<GlobalEntryKey, TRecord[]>();
  const patches: TRecord[] = [];

  for (const record of assigned) {
    const { entry } = record;
    if (entry.modifies) {
      patches.push(record);
      continue;
    }

    let typeMap = mapsByType.get(entry.type);
    if (!typeMap) {
      typeMap = new Map();
      mapsByType.set(entry.type, typeMap);
    }
    typeMap.set(toScopedEntryKey(entry.system, entry.id), entry);
    entrySourceBook.set(
      contentEntryKey(entry.type, entry.system, entry.id),
      record.sourceBook,
    );
  }

  patches.sort(comparePatchRecords);
  for (const patchRecord of patches) {
    applyPatchRecord(
      patchRecord,
      mapsByType,
      entryPatchSourceBooks,
      appliedPatchesByKey,
    );
  }

  return {
    mapsByType,
    entrySourceBook,
    entryPatchSourceBooks,
    appliedPatchesByKey,
  };
}

function runResolvedEnrichers(
  mapsByType: Map<string, Map<ScopedEntryKey, CoreBaseEntry>>,
  registry: ComposedWikiPlugins,
  ctx: EntryResolveContext,
): void {
  for (const [type, typeDef] of registry.entryTypesByType) {
    if (!typeDef.enrichResolved) continue;
    const typeMap = mapsByType.get(type);
    if (!typeMap) continue;
    for (const [key, entry] of typeMap) {
      const enriched = typeDef.enrichResolved(
        entry as unknown as Record<string, unknown>,
        ctx,
      );
      typeMap.set(key, enriched as unknown as CoreBaseEntry);
    }
  }
}

function assembleStore<
  TBook extends CoreBookMeta,
  TTag extends CoreTagEntry,
  TRaw extends RawCollectionEntry,
>(params: {
  registry: ComposedWikiPlugins;
  mapsByType: Map<string, Map<ScopedEntryKey, CoreBaseEntry>>;
  books: Map<string, TBook>;
  tags: Map<string, TTag>;
  rawEntries: Map<GlobalEntryKey, TRaw>;
  entrySourceBook: Map<GlobalEntryKey, string>;
  entryPatchSourceBooks: Map<GlobalEntryKey, string[]>;
  knownSystems: ReadonlySet<string>;
  routableSystems: ReadonlySet<string>;
}): CoreEntryStore<TBook, TTag, TRaw> {
  const {
    registry,
    mapsByType,
    books,
    tags,
    rawEntries,
    entrySourceBook,
    entryPatchSourceBooks,
    knownSystems,
    routableSystems,
  } = params;

  const ctx = createResolveContext(
    mapsByType,
    books,
    tags,
    knownSystems,
    routableSystems,
  );
  runResolvedEnrichers(mapsByType, registry, ctx);

  const accessors = createMapAccessors(mapsByType);
  const mutableStore: MutableCoreEntryStore<TBook, TTag> = {
    books,
    tags,
    ...accessors,
  };
  for (const postResolve of registry.postResolvers) {
    postResolve(mutableStore);
  }

  const registeredTypes = [...mapsByType.keys()];

  return {
    books,
    tags,
    rawEntries,
    entrySourceBook,
    entryPatchSourceBooks,
    ...accessors,
    values<T extends CoreBaseEntry = CoreBaseEntry>(type: string) {
      return (
        (mapsByType.get(type) ?? EMPTY_SCOPED_MAP) as ReadonlyMap<
          ScopedEntryKey,
          T
        >
      ).values();
    },
    hasType(type: string) {
      return mapsByType.has(type);
    },
    types() {
      return registeredTypes;
    },
    sourceBookOf(type: string, system: string | undefined, id: string) {
      return entrySourceBook.get(contentEntryKey(type, system, id));
    },
    patchBooksOf(type: string, system: string | undefined, id: string) {
      return entryPatchSourceBooks.get(contentEntryKey(type, system, id)) ?? [];
    },
    rawEntryOf(type: string, system: string | undefined, id: string) {
      return rawEntries.get(contentEntryKey(type, system, id));
    },
    urlOf(entry: CoreBaseEntry) {
      const def = registry.entryTypesByType.get(entry.type);
      if (!def?.urlOf) return null;
      return def.urlOf(entry as unknown as Record<string, unknown>, ctx);
    },
  };
}

/** Pure unit-testable `CoreEntryStore` builder (no Astro runtime required). */
export function buildCoreEntryStore<
  TBook extends CoreBookMeta = CoreBookMeta,
  TTag extends CoreTagEntry = CoreTagEntry,
>(options: {
  readonly registry: ComposedWikiPlugins;
  readonly books: readonly CoreStoreBookInput[];
  readonly stagedSystems?: ReadonlySet<string>;
  readonly knownSystems?: ReadonlySet<string>;
  readonly routableSystems?: ReadonlySet<string>;
  readonly bookMetaMap?: Map<string, TBook>;
  readonly tagMap?: Map<string, TTag>;
  readonly rawEntries?: Map<GlobalEntryKey, RawCollectionEntry>;
}): CoreEntryStore<TBook, TTag> {
  const staged = options.stagedSystems ?? new Set<string>();
  const policy = options.registry.editionPolicy;

  const records: CoreIdentityRecord<CoreBaseEntry>[] = options.books.flatMap(
    (book) =>
      book.entries
        .filter((entry) => !isStaged(entry.system, staged))
        .map((entry, sourceIndex) => ({
          sourceBook: book.slug,
          sourceBookTitle: book.sourceBookTitle,
          publishedDate: book.publishedDate,
          sourceIndex,
          edition: policy
            ? policy.effectiveEdition(
                entry as unknown as Record<string, unknown>,
                book.edition
                  ? {
                      slug: book.slug,
                      title: book.sourceBookTitle ?? book.slug,
                      publisher: "",
                      publishedDate: book.publishedDate,
                      edition: book.edition,
                    }
                  : undefined,
              )
            : book.edition,
          entry,
        })),
  );

  const assigned = assignUniqueEntryIds(records, options.registry);
  const { mapsByType, entrySourceBook, entryPatchSourceBooks } =
    buildMapsFromAssigned(assigned, options.registry);

  return assembleStore({
    registry: options.registry,
    mapsByType,
    books: options.bookMetaMap ?? new Map<string, TBook>(),
    tags: options.tagMap ?? new Map<string, TTag>(),
    rawEntries: options.rawEntries ?? new Map(),
    entrySourceBook,
    entryPatchSourceBooks,
    knownSystems: options.knownSystems ?? new Set<string>(),
    routableSystems: options.routableSystems ?? new Set<string>(),
  });
}

type ProcessedCollectionBook<TRaw extends RawCollectionEntry> = {
  readonly slug: string;
  readonly tagEntries: RawTagInput[];
  readonly tagRawEntries: Array<[GlobalEntryKey, TRaw]>;
  readonly contentRecords: Array<
    CoreIdentityRecord<CoreBaseEntry> & { readonly collEntry: TRaw }
  >;
};

function processCollectionBook<
  TBook extends CoreBookMeta,
  TRaw extends RawCollectionEntry,
>(
  slug: string,
  meta: TBook | undefined,
  rawEntries: readonly TRaw[],
  registry: ComposedWikiPlugins,
  knownSystems: ReadonlySet<string>,
  stagedSystems: ReadonlySet<string>,
): ProcessedCollectionBook<TRaw> {
  const publishedDate = meta?.publishedDate ?? "1970-01-01";
  const policy = registry.editionPolicy;
  const tagEntries: RawTagInput[] = [];
  const tagRawEntries: Array<[GlobalEntryKey, TRaw]> = [];
  const contentRecords: Array<
    CoreIdentityRecord<CoreBaseEntry> & { readonly collEntry: TRaw }
  > = [];

  for (const [sourceIndex, collEntry] of rawEntries.entries()) {
    const inferred = inferEntryFromPath(registry, collEntry.id, knownSystems);
    const merged = mergeNormalizedEntry(
      collEntry.data as Record<string, unknown>,
      inferred,
      meta?.system,
    );
    const type = typeof merged.type === "string" ? merged.type : undefined;
    const id = typeof merged.id === "string" ? merged.id : undefined;
    if (!type || !id) continue;

    const withSource = applyEnrichers(
      { ...merged, sourceBook: slug },
      collEntry.body,
      type,
      registry,
    );
    const system =
      typeof withSource.system === "string" ? withSource.system : undefined;
    if (isStaged(system, stagedSystems)) continue;

    if (type === "tag") {
      tagEntries.push(withSource as unknown as RawTagInput);
      tagRawEntries.push([contentEntryKey("tag", undefined, id), collEntry]);
      continue;
    }

    contentRecords.push({
      sourceBook: slug,
      sourceBookTitle: meta?.title,
      publishedDate,
      sourceIndex,
      edition: policy ? policy.effectiveEdition(withSource, meta) : undefined,
      entry: withSource as unknown as CoreBaseEntry,
      collEntry,
    });
  }

  return { slug, tagEntries, tagRawEntries, contentRecords };
}

function buildPatchedRawEntry<TRaw extends RawCollectionEntry>(
  record: CoreAssignedRecord<CoreBaseEntry> & { collEntry: TRaw },
  patchedEntry: CoreBaseEntry,
  appliedPatches: ReadonlyArray<
    CoreAssignedRecord<CoreBaseEntry> & { collEntry: TRaw }
  >,
): TRaw {
  const mergedData: Record<string, unknown> = {
    ...(record.collEntry.data as Record<string, unknown>),
    ...patchedEntry,
  };
  delete mergedData.modifies;

  if (appliedPatches.length === 0) {
    return {
      ...record.collEntry,
      data: mergedData,
    };
  }

  let body = record.collEntry.body;
  let rendered = (record.collEntry as Record<string, unknown>).rendered;
  let bodyReplaced = false;
  const patchDigests: string[] = [];
  for (const patchRecord of appliedPatches) {
    const patchBody = patchRecord.collEntry.body;
    if (typeof patchBody === "string" && patchBody.trim().length > 0) {
      body = patchBody;
      bodyReplaced = true;
      rendered = (patchRecord.collEntry as Record<string, unknown>).rendered;
    }
    patchDigests.push(
      patchRecord.collEntry.digest ??
        `${patchRecord.sourceBook}:${patchRecord.entry.id}`,
    );
  }
  const digest = `${record.collEntry.digest ?? ""}|${patchDigests.join("|")}`;

  const result = {
    ...record.collEntry,
    data: mergedData,
    body,
    digest,
  } as unknown as Record<string, unknown>;
  if (bodyReplaced) {
    if (rendered !== undefined) {
      result.rendered = rendered;
    } else {
      delete result.rendered;
    }
  }
  return result as TRaw;
}

/**
 * Resolve every book collection in parallel into a single `CoreEntryStore`.
 * Site layers inject `bookMetaModules`, `markdownPaths`, and `getCollection`
 * so `src/core/` stays completely free of `astro:content` and `/src/content/`.
 */
export async function resolveCoreEntryStore<
  TBook extends CoreBookMeta = CoreBookMeta,
  TTag extends CoreTagEntry = CoreTagEntry,
  TRaw extends RawCollectionEntry = RawCollectionEntry,
>(
  input: ResolveCoreStoreInput<TBook, TRaw>,
): Promise<CoreEntryStore<TBook, TTag, TRaw>> {
  const bookMetaMap = buildBookMetaMap(input.bookMetaModules);
  const collectionSlugs = input.collectionSlugs
    ? input.collectionSlugs.filter((slug) => bookMetaMap.has(slug))
    : discoverCollectionSlugs(bookMetaMap, input.markdownPaths ?? []);
  const fetched = await fetchBookCollections(
    collectionSlugs,
    input.getCollection,
  );

  const processed = fetched.map(({ slug, entries }) =>
    processCollectionBook(
      slug,
      bookMetaMap.get(slug),
      entries,
      input.registry,
      input.knownSystems,
      input.stagedSystems,
    ),
  );

  const tagMap = buildCoreTagMap<TTag>(
    processed.map((p) => ({ slug: p.slug, rawTagEntries: p.tagEntries })),
  );

  const assigned = assignUniqueEntryIds(
    processed.flatMap((book) => book.contentRecords),
    input.registry,
  ) as Array<CoreAssignedRecord<CoreBaseEntry> & { collEntry: TRaw }>;

  const {
    mapsByType,
    entrySourceBook,
    entryPatchSourceBooks,
    appliedPatchesByKey,
  } = buildMapsFromAssigned(assigned, input.registry);

  const rawEntries = new Map<GlobalEntryKey, TRaw>([
    ...assigned
      .filter(({ entry }) => !entry.modifies)
      .map((record) => {
        const key = contentEntryKey(
          record.entry.type,
          record.entry.system,
          record.entry.id,
        );
        const patchedEntry =
          mapsByType
            .get(record.entry.type)
            ?.get(toScopedEntryKey(record.entry.system, record.entry.id)) ??
          record.entry;
        const appliedPatches = appliedPatchesByKey.get(key) ?? [];
        return [
          key,
          buildPatchedRawEntry(record, patchedEntry, appliedPatches),
        ] as [GlobalEntryKey, TRaw];
      }),
    ...processed.flatMap((book) => book.tagRawEntries),
  ]);

  return assembleStore({
    registry: input.registry,
    mapsByType,
    books: bookMetaMap,
    tags: tagMap,
    rawEntries,
    entrySourceBook,
    entryPatchSourceBooks,
    knownSystems: input.knownSystems,
    routableSystems: input.routableSystems,
  });
}
