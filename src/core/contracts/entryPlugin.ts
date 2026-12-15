// Public content-pipeline, schema-composition, path-inference, and cross-wiki
// markdown linking contracts for @spheres-wiki/core.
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
  readonly oglNotice?: string;
  readonly staged?: boolean;
}

export interface CoreTagMeta {
  readonly label: string;
  readonly description: string;
  readonly sourceBook: string;
  readonly system?: string;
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

/** @public Callback that rewrites cross-entry relationship IDs during identity collision resolution. */
export type RelationshipRewriteFn = (
  entry: Record<string, unknown>,
  rewrite: (
    type: string,
    system: string | undefined,
    targetId: string,
  ) => string,
) => Record<string, unknown>;

/** @public Entry type descriptor registered by a WikiPlugin. */
export interface EntryTypeDef<
  TSchema extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>,
> {
  readonly type: string;
  readonly schema: TSchema;
  readonly inferFromPath?: PathInferenceRule;
  readonly urlOf?: (entry: Record<string, unknown>) => string | null;
  readonly rewriteRelationships?: RelationshipRewriteFn;
  readonly autoTags?: (entry: Record<string, unknown>) => readonly string[];
}

/** @public Plugin registration contract for Gate 2+ entry-type composition. */
export interface WikiPlugin {
  readonly name: string;
  readonly entryTypes: readonly EntryTypeDef[];
}

/**
 * Merge raw frontmatter with path-derived identity fields.
 * Path inference wins for fields encoded by the directory (`type`, `id`,
 * `system`, and relationship fields).
 */
export function mergeNormalizedEntry(
  raw: Record<string, unknown>,
  inferred: PathInferenceResult,
  bookSystem?: string,
): Record<string, unknown> {
  const type = inferred.type ?? raw.type;
  const id = inferred.id ?? raw.id;
  const system = inferred.system ?? raw.system ?? bookSystem;

  return {
    ...raw,
    ...inferred,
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
      entry.id === ref.id &&
      (ref.system === undefined || entry.system === ref.system),
  );
  if (!match) return null;

  const origin = manifest.origin.replace(/\/+$/, "");
  const href = match.href.startsWith("/") ? match.href : `/${match.href}`;
  return `${origin}${href}`;
}
