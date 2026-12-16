import type { z } from "zod";
import {
  composeEntrySchema,
  type EditionOrderingPolicy,
  type EntryTypeDef,
  type MutableCoreEntryStore,
  type PathInferenceResult,
  type PathInferenceRule,
  runPathInference,
  type WikiPlugin,
} from "@/core/contracts/entryPlugin";

export interface ComposedWikiPlugins {
  readonly plugins: readonly WikiPlugin[];
  readonly entryTypesByType: ReadonlyMap<string, EntryTypeDef>;
  readonly orderedPathRules: readonly PathInferenceRule[];
  readonly editionPolicy?: EditionOrderingPolicy;
  readonly postResolvers: readonly ((store: MutableCoreEntryStore) => void)[];
  readonly enrichNormalizedByType: ReadonlyMap<
    string,
    readonly ((
      entry: Record<string, unknown>,
      body: string | undefined,
    ) => Record<string, unknown>)[]
  >;
  readonly schema: z.ZodDiscriminatedUnion<
    readonly [z.ZodObject<z.ZodRawShape>, ...z.ZodObject<z.ZodRawShape>[]],
    "type"
  >;
}

function stripUndefinedFields(
  fields: PathInferenceResult,
): PathInferenceResult {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) clean[key] = value;
  }
  return clean;
}

function collectPluginExtensions(plugins: readonly WikiPlugin[]): {
  baseExtensions: z.ZodRawShape;
  schemaExtensions: Map<string, z.ZodRawShape>;
  enrichExtensions: Map<
    string,
    Array<
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >;
} {
  const baseExtensions: z.ZodRawShape = {};
  const schemaExtensions = new Map<string, z.ZodRawShape>();
  const enrichExtensions = new Map<
    string,
    Array<
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >();

  for (const plugin of plugins) {
    if (plugin.baseFieldExtensions) {
      Object.assign(baseExtensions, plugin.baseFieldExtensions);
    }
    if (plugin.schemaExtensions) {
      for (const [type, shape] of Object.entries(plugin.schemaExtensions)) {
        const existing = schemaExtensions.get(type) ?? {};
        schemaExtensions.set(type, { ...existing, ...shape });
      }
    }
    if (plugin.enrichNormalizedExtensions) {
      for (const [type, fn] of Object.entries(
        plugin.enrichNormalizedExtensions,
      )) {
        const list = enrichExtensions.get(type) ?? [];
        list.push(fn);
        enrichExtensions.set(type, list);
      }
    }
  }

  return { baseExtensions, schemaExtensions, enrichExtensions };
}

function buildComposedSchemaVariant(
  def: EntryTypeDef,
  baseExtensions: z.ZodRawShape,
  hasBaseExtensions: boolean,
  schemaExtensions: ReadonlyMap<string, z.ZodRawShape>,
): z.ZodObject<z.ZodRawShape> {
  let schema = def.schema;
  if (def.inheritBaseFields !== false && hasBaseExtensions) {
    schema = schema.extend(baseExtensions);
  }
  const extraShape = schemaExtensions.get(def.type);
  return extraShape ? schema.extend(extraShape) : schema;
}

function collectTypeEnrichers(
  def: EntryTypeDef,
  enrichExtensions: ReadonlyMap<
    string,
    Array<
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >,
) {
  const enrichers: Array<
    (
      entry: Record<string, unknown>,
      body: string | undefined,
    ) => Record<string, unknown>
  > = [];
  if (def.enrichNormalized) enrichers.push(def.enrichNormalized);
  for (const ext of enrichExtensions.get(def.type) ?? []) {
    enrichers.push(ext);
  }
  return enrichers;
}

/**
 * Compose layered `WikiPlugin`s (`core`, `pf1e`, `spheres`, etc.) into one
 * validated runtime registry with merged Zod schemas, priority-sorted path
 * inference rules, relationship rewriters, and post-resolution hooks.
 */
export function composeWikiPlugins(
  plugins: readonly WikiPlugin[],
): ComposedWikiPlugins {
  const { baseExtensions, schemaExtensions, enrichExtensions } =
    collectPluginExtensions(plugins);
  const hasBaseExtensions = Object.keys(baseExtensions).length > 0;
  const entryTypesByType = new Map<string, EntryTypeDef>();
  const pathRuleEntries: Array<{
    priority: number;
    order: number;
    rule: PathInferenceRule;
  }> = [];
  const variants: z.ZodObject<z.ZodRawShape>[] = [];
  const postResolvers: Array<(store: MutableCoreEntryStore) => void> = [];
  const enrichNormalizedByType = new Map<
    string,
    Array<
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >();
  let editionPolicy: EditionOrderingPolicy | undefined;
  let order = 0;

  for (const plugin of plugins) {
    if (plugin.editionPolicy) editionPolicy = plugin.editionPolicy;
    if (plugin.postResolve) postResolvers.push(plugin.postResolve);

    for (const def of plugin.entryTypes) {
      if (entryTypesByType.has(def.type)) {
        throw new Error(
          `Duplicate entry type "${def.type}" registered by plugin "${plugin.name}"`,
        );
      }
      entryTypesByType.set(def.type, def);
      variants.push(
        buildComposedSchemaVariant(
          def,
          baseExtensions,
          hasBaseExtensions,
          schemaExtensions,
        ),
      );
      if (def.inferFromPath) {
        pathRuleEntries.push({
          priority: def.pathPriority ?? 100,
          order: order++,
          rule: def.inferFromPath,
        });
      }
      const enrichers = collectTypeEnrichers(def, enrichExtensions);
      if (enrichers.length > 0) {
        enrichNormalizedByType.set(def.type, enrichers);
      }
    }
  }

  if (variants.length === 0) {
    throw new Error("composeWikiPlugins requires at least one EntryTypeDef");
  }

  pathRuleEntries.sort((a, b) => a.priority - b.priority || a.order - b.order);

  return {
    plugins,
    entryTypesByType,
    orderedPathRules: pathRuleEntries.map((item) => item.rule),
    editionPolicy,
    postResolvers,
    enrichNormalizedByType,
    schema: composeEntrySchema(
      variants as [z.ZodObject<z.ZodRawShape>, ...z.ZodObject<z.ZodRawShape>[]],
    ),
  };
}

/**
 * Run priority-ordered plugin path inference on a collection-relative file path.
 * Strips `.mdx?`, extracts a leading known system segment, and guarantees no
 * `undefined` properties appear on the returned object.
 */
export function inferEntryFromPath(
  registry: ComposedWikiPlugins,
  fileId: string,
  knownSystems: ReadonlySet<string>,
): PathInferenceResult {
  let parts = fileId.replace(/\.mdx?$/, "").split("/");
  let system: string | undefined;

  if (parts.length > 0 && knownSystems.has(parts[0])) {
    system = parts[0];
    parts = parts.slice(1);
  }

  const matched = runPathInference(
    parts,
    { knownSystems },
    registry.orderedPathRules,
  );
  const clean = stripUndefinedFields(matched);
  if (system !== undefined && clean.system === undefined) {
    return { ...clean, system };
  }
  return clean;
}
