// Public content-pipeline, schema-composition, path-inference, plugin-driven
// CoreEntryStore, and cross-wiki markdown linking contracts for @spheres-wiki/core.
import { z } from "zod";

const CORE_ENTRY_ID_REGEX = /^[a-z0-9-]+$/;

/**
 * RPG-agnostic base entry fields shared by every wiki.
 * Site layers (such as Spheres of Power) extend these with optional fields like
 * `edition` rather than baking them into core.
 */
export function createCoreBaseFields() {
  return {
    id: z
      .string()
      .regex(CORE_ENTRY_ID_REGEX, "id must be lowercase kebab-case"),
    name: z.string(),
    system: z.string().optional(),
    sourceBook: z.string().optional(),
    tags: z.array(z.string()).default([]),
    modifies: z.string().optional(),
    summary: z.string().optional(),
  };
}

export interface CoreBookMeta {
  readonly slug: string;
  readonly title: string;
  readonly publisher: string;
  readonly publishedDate: string;
  readonly price?: string;
  readonly buyUrl?: string;
  readonly coverImage?: string;
  readonly license?: "ogl-1.0a" | "cc-by-4.0";
  readonly attribution?: string;
  readonly licenseUrl?: string;
  readonly oglNotice?: string;
  readonly staged?: boolean;
  readonly system?: string;
  readonly edition?: string;
}

export interface CoreTagMeta {
  readonly label: string;
  readonly description: string;
  readonly sourceBook: string;
  readonly system?: string;
}

export interface CoreBaseEntry {
  readonly type: string;
  readonly id: string;
  readonly name: string;
  readonly system?: string;
  readonly sourceBook: string;
  readonly edition?: string;
  readonly tags: readonly string[];
  readonly modifies?: string;
  readonly summary?: string;
  readonly canonicalId?: string;
}

export interface CoreTagEntry extends CoreTagMeta {
  readonly type: "tag";
  readonly id: string;
  readonly priority: number;
  readonly color?: string;
  readonly sphere?: string;
  readonly hidden?: boolean;
  readonly featCategory?: boolean;
}

export interface RawCollectionEntry<TData = Record<string, unknown>> {
  readonly id: string;
  readonly collection?: string;
  readonly body?: string;
  readonly digest?: string;
  readonly data: TData;
}

declare const scopedEntryKeyBrand: unique symbol;

/** Branded key inside per-type maps: `${system ?? ""}:${id}`. */
export type ScopedEntryKey = string & {
  readonly [scopedEntryKeyBrand]: true;
};

/** Key for provenance and raw entries: `${type}:${system ?? "_"}:${id}`. */
export type GlobalEntryKey = string;

export interface CoreIdentityEntry {
  readonly type: string;
  readonly id: string;
  readonly system?: string;
  readonly modifies?: string;
  readonly edition?: string;
}

export interface CoreIdentityRecord<
  T extends CoreIdentityEntry = CoreIdentityEntry,
> {
  readonly sourceBook: string;
  readonly sourceBookTitle?: string;
  readonly publishedDate: string;
  readonly sourceIndex: number;
  readonly edition?: string;
  readonly entry: T;
}

export interface CoreAssignedRecord<
  T extends CoreIdentityEntry = CoreIdentityEntry,
> extends CoreIdentityRecord<T> {
  readonly originalId: string;
}

/** @public Path inference context passed to plugin rules. */
export interface PathInferenceContext {
  readonly knownSystems: ReadonlySet<string>;
}

/** @public Result returned by a path inference rule. */
export interface PathInferenceResult {
  readonly type?: string;
  readonly id?: string;
  readonly system?: string;
  readonly [key: string]: unknown;
}

/** @public Path inference rule mapping content path segments to entry fields. */
export type PathInferenceRule = (
  segments: readonly string[],
  ctx: PathInferenceContext,
) => PathInferenceResult | null;

/** @public Single linkable entry in a cross-wiki link-index manifest. */
export interface ExternalLinkIndexEntry {
  readonly type: string;
  readonly id: string;
  readonly name: string;
  readonly href: string;
  readonly system?: string;
  readonly aliases?: readonly string[];
}

export interface ExternalWikiManifest {
  readonly slug: string;
  readonly origin: string;
  readonly entries: readonly ExternalLinkIndexEntry[];
}

/** @public Rewriter callback passed to plugin relationship rewriters during identity assignment. */
export type RelatedIdRewriteCallback = (
  type: string,
  id: unknown,
  pinnedSourceBook?: string,
) => unknown;

/** @public Callback that rewrites cross-entry relationship IDs during identity collision resolution. */
export type RelationshipRewriteFn = (
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriteCallback,
) => Record<string, unknown>;

export interface EntryResolveContext {
  readonly books: ReadonlyMap<string, CoreBookMeta>;
  readonly tags: ReadonlyMap<string, CoreTagEntry>;
  readonly knownSystems: ReadonlySet<string>;
  readonly routableSystems: ReadonlySet<string>;
  of<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
  ): ReadonlyMap<ScopedEntryKey, T>;
  get<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
    system: string | undefined,
    id: string,
  ): T | undefined;
}

export interface CoreEntryStore<
  TBook extends CoreBookMeta = CoreBookMeta,
  TTag extends CoreTagEntry = CoreTagEntry,
  TRaw extends RawCollectionEntry = RawCollectionEntry,
> {
  readonly books: ReadonlyMap<string, TBook>;
  readonly tags: ReadonlyMap<string, TTag>;
  readonly rawEntries: ReadonlyMap<GlobalEntryKey, TRaw>;

  /** Returns the `"${system ?? ""}:${id}"` map for one registered entry type. */
  of<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
  ): ReadonlyMap<ScopedEntryKey, T>;

  /** O(1) lookup by `(type, system, id)`. */
  get<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
    system: string | undefined,
    id: string,
  ): T | undefined;

  values<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
  ): IterableIterator<T>;

  hasType(type: string): boolean;
  types(): readonly string[];

  /** Original source book slug (invariant under errata patches, SPEC V21-V23). */
  sourceBookOf(
    type: string,
    system: string | undefined,
    id: string,
  ): string | undefined;

  /** Chronologically ordered patch source book slugs applied to an entry. */
  patchBooksOf(
    type: string,
    system: string | undefined,
    id: string,
  ): readonly string[];

  /** Full source-book provenance map keyed by `contentEntryKey(type, system, id)`. */
  readonly entrySourceBook: ReadonlyMap<GlobalEntryKey, string>;

  /** Full patch-book provenance map keyed by `contentEntryKey(type, system, id)`. */
  readonly entryPatchSourceBooks: ReadonlyMap<
    GlobalEntryKey,
    readonly string[]
  >;

  /** Raw collection entry for `render(collEntry)` and `.body` extraction. */
  rawEntryOf(
    type: string,
    system: string | undefined,
    id: string,
  ): TRaw | undefined;

  /** Resolve a canonical detail URL through the owning plugin's `EntryTypeDef.urlOf`. */
  urlOf(entry: CoreBaseEntry): string | null;
}

export interface MutableCoreEntryStore<
  TBook extends CoreBookMeta = CoreBookMeta,
  TTag extends CoreTagEntry = CoreTagEntry,
> {
  readonly books: ReadonlyMap<string, TBook>;
  readonly tags: Map<string, TTag>;
  of<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
  ): ReadonlyMap<ScopedEntryKey, T>;
  get<T extends CoreBaseEntry = CoreBaseEntry>(
    type: string,
    system: string | undefined,
    id: string,
  ): T | undefined;
}

export interface EditionOrderingPolicy {
  compareRecords(a: CoreIdentityRecord, b: CoreIdentityRecord): number;
  effectiveEdition(
    entry: Record<string, unknown>,
    book: CoreBookMeta | undefined,
  ): string | undefined;
  relatedPredicates(
    sourceBook: string,
    edition: string | undefined,
  ): ReadonlyArray<(record: CoreAssignedRecord) => boolean>;
  /** Optional fallback slot order used by sync link indexes. */
  readonly bucketFallbackOrder?: Readonly<Record<string, readonly string[]>>;
  readonly defaultBucketFallbackOrder?: readonly string[];
  effectiveLookupEdition?(
    system: string | undefined,
    edition: string | undefined,
  ): string | undefined;
}

/** @public Entry type descriptor registered by a WikiPlugin. */
export interface EntryTypeDef<
  TSchema extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>,
> {
  readonly type: string;
  readonly schema: TSchema;
  /** Whether plugin `baseFieldExtensions` merge onto this schema (default true; false for `tag`). */
  readonly inheritBaseFields?: boolean;
  /** Lower numbers run first during path inference (resolves overlapping directory trees). */
  readonly pathPriority?: number;
  readonly inferFromPath?: PathInferenceRule;
  /** Optional body-derived enrichment before identity assignment (e.g. `hasPrerequisites`). */
  readonly enrichNormalized?: (
    entry: Record<string, unknown>,
    body: string | undefined,
  ) => Record<string, unknown>;
  /** Optional cross-entry enrichment after identity assignment (e.g. `resolvedClassName`). */
  readonly enrichResolved?: (
    entry: Record<string, unknown>,
    ctx: EntryResolveContext,
  ) => Record<string, unknown>;
  readonly urlOf?: (
    entry: Record<string, unknown>,
    ctx?: EntryResolveContext,
  ) => string | null;
  readonly rewriteRelationships?: RelationshipRewriteFn;
  readonly autoTags?: (
    entry: Record<string, unknown>,
    ctx?: EntryResolveContext,
  ) => readonly string[];
}

/** @public Plugin registration contract for Gate 4+ entry-type composition. */
export interface WikiPlugin {
  readonly name: string;
  readonly entryTypes: readonly EntryTypeDef[];
  /** Extends base fields on every composed schema with `inheritBaseFields !== false`. */
  readonly baseFieldExtensions?: z.ZodRawShape;
  /** Extends another plugin's type schema by `type` (e.g. `casterTier` on `class`). */
  readonly schemaExtensions?: Readonly<Record<string, z.ZodRawShape>>;
  /** Optional body-derived enrichment extensions keyed by entry `type`. */
  readonly enrichNormalizedExtensions?: Readonly<
    Record<
      string,
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >;
  readonly editionPolicy?: EditionOrderingPolicy;
  readonly postResolve?: (store: MutableCoreEntryStore) => void;
}

/**
 * Merge raw frontmatter with path-derived identity fields.
 * Path inference wins for fields encoded by the directory (`type`, `id`,
 * `system`, and relationship fields). Undefined keys in `inferred` are stripped
 * so inference never wipes explicit frontmatter values.
 */
export function mergeNormalizedEntry(
  raw: Record<string, unknown>,
  inferred: PathInferenceResult,
  bookSystem?: string,
): Record<string, unknown> {
  const cleanInferred: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(inferred)) {
    if (value !== undefined) cleanInferred[key] = value;
  }

  const type = cleanInferred.type ?? raw.type;
  const id = cleanInferred.id ?? raw.id;
  const system = cleanInferred.system ?? raw.system ?? bookSystem;

  return {
    ...raw,
    ...cleanInferred,
    ...(type !== undefined ? { type } : {}),
    ...(id !== undefined ? { id } : {}),
    ...(system !== undefined ? { system } : {}),
  };
}

/** Compose a discriminated-union Zod entry schema from layered entry variants. */
export function composeEntrySchema<
  TVariants extends readonly [
    z.ZodObject<z.ZodRawShape>,
    ...z.ZodObject<z.ZodRawShape>[],
  ],
>(variants: TVariants) {
  return z.discriminatedUnion("type", variants);
}

/** Run ordered path-inference rules and return the first matching result. */
export function runPathInference(
  segments: readonly string[],
  ctx: PathInferenceContext,
  rules: readonly PathInferenceRule[],
): PathInferenceResult {
  for (const rule of rules) {
    const matched = rule(segments, ctx);
    if (matched) return matched;
  }
  return {};
}

/**
 * Resolve an explicit cross-wiki link against build-time `link-index.json`
 * manifests emitted by sibling sites (for example, `spheres.wiki`).
 * Matches both canonical `entry.id` and any entry in `entry.aliases`.
 */
export function lookupExternalWikiLink(
  manifests: Readonly<Record<string, ExternalWikiManifest>>,
  wikiSlug: string,
  ref: { type: string; id: string; system?: string },
): string | null {
  const manifest = manifests[wikiSlug];
  if (!manifest) return null;

  const match = manifest.entries.find(
    (entry) =>
      entry.type === ref.type &&
      (entry.id === ref.id || Boolean(entry.aliases?.includes(ref.id))) &&
      (ref.system === undefined || entry.system === ref.system),
  );
  if (!match) return null;

  const origin = manifest.origin.replace(/\/+$/, "");
  const href = match.href.startsWith("/") ? match.href : `/${match.href}`;
  return `${origin}${href}`;
}

function toExternalLinkIndexEntry(
  entry: CoreBaseEntry,
  store: CoreEntryStore,
): ExternalLinkIndexEntry | null {
  if (entry.modifies) return null;
  const href = store.urlOf(entry);
  if (!href) return null;
  const aliases =
    entry.canonicalId && entry.canonicalId !== entry.id
      ? [entry.canonicalId]
      : undefined;
  return {
    type: entry.type,
    id: entry.id,
    name: entry.name,
    href,
    ...(entry.system ? { system: entry.system } : {}),
    ...(aliases ? { aliases } : {}),
  };
}

/**
 * Build a deterministic `/link-index.json` manifest from a `CoreEntryStore`.
 *
 * @public
 */
export function buildExternalLinkIndexManifest(options: {
  readonly slug: string;
  readonly origin: string;
  readonly store: CoreEntryStore;
  readonly types?: readonly string[];
}): ExternalWikiManifest {
  const { slug, origin, store } = options;
  const targetTypes = options.types ?? store.types();
  const entries: ExternalLinkIndexEntry[] = [];

  for (const type of targetTypes) {
    if (!store.hasType(type)) continue;
    for (const entry of store.values(type)) {
      const record = toExternalLinkIndexEntry(entry, store);
      if (record) entries.push(record);
    }
  }

  entries.sort((a, b) =>
    `${a.type}:${a.system ?? ""}:${a.id}`.localeCompare(
      `${b.type}:${b.system ?? ""}:${b.id}`,
    ),
  );

  return {
    slug,
    origin: origin.replace(/\/+$/, ""),
    entries,
  };
}
