import type { z } from "zod";
import {
  composeEntrySchema,
  type EditionOrderingPolicy,
  type EntryResolveContext,
  type EntryTypeDef,
  type MutableCoreEntryStore,
  type PathInferenceResult,
  type PathInferenceRule,
  runPathInference,
  type WikiPlugin,
} from "../contracts/entryPlugin";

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

function mergeExtensionFields(
  target: Record<string, z.ZodRawShape[string]>,
  source: z.ZodRawShape,
  owners: Map<string, string>,
  pluginName: string,
  label: string,
): void {
  for (const [key, fieldSchema] of Object.entries(source)) {
    const existingOwner = owners.get(key);
    if (existingOwner) {
      throw new Error(
        `Duplicate ${label} "${key}" registered by both "${existingOwner}" and "${pluginName}"`,
      );
    }
    owners.set(key, pluginName);
    target[key] = fieldSchema;
  }
}

function recordSchemaExtensions(
  plugin: WikiPlugin,
  schemaExtensions: Map<string, Record<string, z.ZodRawShape[string]>>,
  schemaFieldOwners: Map<string, Map<string, string>>,
  schemaExtensionOwners: Map<string, string>,
): void {
  if (!plugin.schemaExtensions) return;
  for (const [type, shape] of Object.entries(plugin.schemaExtensions)) {
    const existing: Record<string, z.ZodRawShape[string]> =
      schemaExtensions.get(type) ?? {};
    const owners = schemaFieldOwners.get(type) ?? new Map<string, string>();
    mergeExtensionFields(
      existing,
      shape,
      owners,
      plugin.name,
      `schema extension for "${type}"`,
    );
    schemaExtensions.set(type, existing);
    schemaFieldOwners.set(type, owners);
    if (!schemaExtensionOwners.has(type)) {
      schemaExtensionOwners.set(type, plugin.name);
    }
  }
}

function recordEnrichExtensions(
  plugin: WikiPlugin,
  enrichExtensions: Map<
    string,
    Array<
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >,
  enrichExtensionOwners: Map<string, string>,
): void {
  if (!plugin.enrichNormalizedExtensions) return;
  for (const [type, fn] of Object.entries(plugin.enrichNormalizedExtensions)) {
    const list = enrichExtensions.get(type) ?? [];
    list.push(fn);
    enrichExtensions.set(type, list);
    if (!enrichExtensionOwners.has(type)) {
      enrichExtensionOwners.set(type, plugin.name);
    }
  }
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
  schemaExtensionOwners: Map<string, string>;
  enrichExtensionOwners: Map<string, string>;
} {
  const baseExtensions: Record<string, z.ZodRawShape[string]> = {};
  const baseOwners = new Map<string, string>();
  const schemaExtensions = new Map<
    string,
    Record<string, z.ZodRawShape[string]>
  >();
  const schemaFieldOwners = new Map<string, Map<string, string>>();
  const schemaExtensionOwners = new Map<string, string>();
  const enrichExtensions = new Map<
    string,
    Array<
      (
        entry: Record<string, unknown>,
        body: string | undefined,
      ) => Record<string, unknown>
    >
  >();
  const enrichExtensionOwners = new Map<string, string>();

  for (const plugin of plugins) {
    if (plugin.baseFieldExtensions) {
      mergeExtensionFields(
        baseExtensions,
        plugin.baseFieldExtensions,
        baseOwners,
        plugin.name,
        "base field extension",
      );
    }
    recordSchemaExtensions(
      plugin,
      schemaExtensions,
      schemaFieldOwners,
      schemaExtensionOwners,
    );
    recordEnrichExtensions(plugin, enrichExtensions, enrichExtensionOwners);
  }

  return {
    baseExtensions,
    schemaExtensions,
    enrichExtensions,
    schemaExtensionOwners,
    enrichExtensionOwners,
  };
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

function validateExtensionTargets(
  entryTypesByType: ReadonlyMap<string, EntryTypeDef>,
  owners: ReadonlyMap<string, string>,
  label: string,
): void {
  for (const [type, owner] of owners) {
    if (!entryTypesByType.has(type)) {
      throw new Error(
        `${label} for unregistered entry type "${type}" registered by plugin "${owner}"`,
      );
    }
  }
}

function resolveEditionPolicy(
  plugin: WikiPlugin,
  current: EditionOrderingPolicy | undefined,
  currentOwner: string | undefined,
): { policy: EditionOrderingPolicy | undefined; owner: string | undefined } {
  if (!plugin.editionPolicy) return { policy: current, owner: currentOwner };
  if (current) {
    throw new Error(
      `Duplicate editionPolicy registered by both "${currentOwner}" and "${plugin.name}"`,
    );
  }
  return { policy: plugin.editionPolicy, owner: plugin.name };
}

/**
 * Compose layered `WikiPlugin`s (`core`, `pf1e`, `spheres`, etc.) into one
 * validated runtime registry with merged Zod schemas, priority-sorted path
 * inference rules, relationship rewriters, and post-resolution hooks.
 */
export function composeWikiPlugins(
  plugins: readonly WikiPlugin[],
): ComposedWikiPlugins {
  const {
    baseExtensions,
    schemaExtensions,
    enrichExtensions,
    schemaExtensionOwners,
    enrichExtensionOwners,
  } = collectPluginExtensions(plugins);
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
  let editionPolicyOwner: string | undefined;
  let order = 0;

  for (const plugin of plugins) {
    const resolved = resolveEditionPolicy(
      plugin,
      editionPolicy,
      editionPolicyOwner,
    );
    editionPolicy = resolved.policy;
    editionPolicyOwner = resolved.owner;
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

  validateExtensionTargets(
    entryTypesByType,
    schemaExtensionOwners,
    "Schema extension",
  );
  validateExtensionTargets(
    entryTypesByType,
    enrichExtensionOwners,
    "Enricher extension",
  );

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

/** Return all registered entry type names from a composed plugin registry. */
export function getRegisteredEntryTypes(
  registry: ComposedWikiPlugins,
): readonly string[] {
  return [...registry.entryTypesByType.keys()];
}

/** Compute intrinsic plugin-defined auto-tags for an entry via `EntryTypeDef.autoTags`. */
export function getPluginAutoTags(
  registry: ComposedWikiPlugins,
  entry: { readonly type: string } & Record<string, unknown>,
  ctx?: EntryResolveContext,
): readonly string[] {
  const def = registry.entryTypesByType.get(entry.type);
  if (!def?.autoTags) return [];
  return def.autoTags(entry, ctx);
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
