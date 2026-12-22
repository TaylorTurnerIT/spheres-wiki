import {
  rewriteFieldWithCanonical,
  rewriteIdListWithCanonical,
} from "@spheres-wiki/core/content/identity";
import {
  createCoreBaseFields,
  type EntryResolveContext,
  type PathInferenceResult,
  type RelatedIdRewriteCallback,
  type WikiPlugin,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { hasEntryPrerequisites } from "@spheres-wiki/core/lib/entrySummary";
import { z } from "zod";

const ACF_ARCHETYPE_SUFFIX = "-alternate-class-features";
const ACF_ROUTE_SEGMENT = "alternate-class-features";

function getSegmentRefs(parts: readonly string[]): {
  last: string;
  prev: string;
  prev2: string;
} {
  return {
    last: parts[parts.length - 1] ?? "",
    prev: parts.length > 1 ? parts[parts.length - 2] : "",
    prev2: parts.length > 2 ? parts[parts.length - 3] : "",
  };
}

/** Infer `magic-item` fields from `magic-items/<category>/<id>` or `magic-items/<id>`. */
export function inferMagicItemPath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1, s2] = parts;
  if (s0 !== "magic-items") return null;
  if (parts.length === 3) {
    return { type: "magic-item", category: s1, id: s2 };
  }
  if (parts.length === 2) {
    return { type: "magic-item", id: s1 };
  }
  return null;
}

/** Infer `feat` fields from `feats/<id>`, `feats/<category>/<id>`, or `.../feats/<id>`. */
export function inferFeatPath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1, s2] = parts;
  if (parts.length === 2 && s0 === "feats") {
    return { type: "feat", id: s1 };
  }
  if (parts.length === 3 && s0 === "feats") {
    return { type: "feat", category: s1, id: s2 };
  }
  if (parts.length >= 3) {
    const { last, prev } = getSegmentRefs(parts);
    if (prev === "feats") {
      return { type: "feat", sphere: parts[parts.length - 3], id: last };
    }
  }
  return null;
}

/** Infer `archetype-feature` fields from flat or nested archetype paths. */
export function inferArchetypeFeaturePath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1, s2] = parts;
  if (parts.length === 2 && s0 === "archetype-features") {
    return { type: "archetype-feature", id: s1 };
  }
  if (parts.length === 3 && s0 === "archetype-features") {
    return { type: "archetype-feature", archetypeId: s1, id: s2 };
  }
  if (parts.length >= 4) {
    const { last, prev } = getSegmentRefs(parts);
    const grandparent = parts[parts.length - 4];
    const isArchetypeFeaturePath =
      prev === "archetype-features" ||
      (prev === "features" && grandparent.toLowerCase() === "archetypes");
    if (isArchetypeFeaturePath) {
      const archetypeId = parts[parts.length - 3];
      const className = parts.length >= 6 ? parts[parts.length - 5] : undefined;
      return {
        type: "archetype-feature",
        ...(className ? { className } : {}),
        archetypeId,
        id: last,
      };
    }
  }
  return null;
}

/** Infer `archetype` fields from `archetypes/<id>` or `classes/<cid>/archetypes/<aid>/...`. */
export function inferArchetypePath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1] = parts;
  if (parts.length === 2 && s0 === "archetypes") {
    return { type: "archetype", id: s1 };
  }
  if (parts.length >= 3) {
    const { last, prev, prev2 } = getSegmentRefs(parts);
    const isArchetypeChild =
      (prev2 === "Archetypes" || prev2 === "archetypes") &&
      (last === prev ||
        last === "index" ||
        last.endsWith(`-${prev}`) ||
        last.includes(prev));
    if (isArchetypeChild) {
      const className = parts[parts.length - 4];
      return {
        type: "archetype",
        ...(className !== undefined ? { className } : {}),
        id: prev,
      };
    }
  }
  return null;
}

/** Infer `class-trait` fields from `class-traits/<cid>/<id>` or `.../features/<fid>/traits/<id>`. */
export function inferClassTraitPath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1, s2] = parts;
  if (parts.length === 3 && s0 === "class-traits") {
    return { type: "class-trait", className: s1, id: s2 };
  }
  if (parts.length >= 4) {
    const { last, prev } = getSegmentRefs(parts);
    const grandparent = parts[parts.length - 4];
    const isClassTraitPath =
      prev === "class-traits" ||
      (prev === "traits" && grandparent.toLowerCase() === "features");
    if (isClassTraitPath) {
      const featureId = parts[parts.length - 3];
      const className = parts.length >= 6 ? parts[parts.length - 5] : undefined;
      const cid = prev === "class-traits" ? featureId : className;
      return {
        type: "class-trait",
        ...(cid !== undefined ? { className: cid } : {}),
        featureId,
        id: last,
      };
    }
  }
  return null;
}

/** Infer `class-feature` fields from flat or nested `features/` paths. */
export function inferClassFeaturePath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1, s2] = parts;
  if (parts.length === 2 && s0 === "class-features") {
    return { type: "class-feature", id: s1 };
  }
  if (parts.length === 3 && s0 === "class-features") {
    return { type: "class-feature", className: s1, id: s2 };
  }
  if (parts.length >= 3) {
    const { last, prev } = getSegmentRefs(parts);
    if (prev === "class-features" || prev === "features") {
      return {
        type: "class-feature",
        className: parts[parts.length - 3],
        id: last,
      };
    }
  }
  return null;
}

/** Infer `class` fields from `classes/<id>`, `classes/<id>/index`, or `classes/<id>/<id>`. */
export function inferClassPath(
  parts: readonly string[],
): PathInferenceResult | null {
  const [s0, s1] = parts;
  if (parts.length === 2 && s0 === "classes") {
    return { type: "class", id: s1 };
  }
  if (parts.length >= 3) {
    const { last, prev } = getSegmentRefs(parts);
    if (s0.toLowerCase() === "classes" && (last === prev || last === "index")) {
      return { type: "class", id: prev };
    }
  }
  return null;
}

function extractAcfClassName(archetypeId: string): string | undefined {
  if (!archetypeId.endsWith(ACF_ARCHETYPE_SUFFIX)) return undefined;
  const className = archetypeId.slice(0, -ACF_ARCHETYPE_SUFFIX.length);
  return className || undefined;
}

function rewriteArchetypeFeatureTarget(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriteCallback,
): unknown {
  if (
    entry.isAlternateClassFeature === true &&
    typeof entry.archetypeId === "string" &&
    entry.archetypeId.endsWith(ACF_ARCHETYPE_SUFFIX)
  ) {
    const baseClassId = entry.archetypeId.slice(
      0,
      -ACF_ARCHETYPE_SUFFIX.length,
    );
    const rewritten = `${rewrite("class", baseClassId)}${ACF_ARCHETYPE_SUFFIX}`;
    if (rewritten !== entry.archetypeId) {
      entry.canonicalArchetypeId = entry.archetypeId;
    }
    return rewritten;
  }
  const rewritten = rewrite("archetype", entry.archetypeId);
  if (
    typeof entry.archetypeId === "string" &&
    rewritten !== entry.archetypeId
  ) {
    entry.canonicalArchetypeId = entry.archetypeId;
  }
  return rewritten;
}

function hasStrings(entry: Record<string, unknown>, fields: string[]): boolean {
  return fields.every(
    (field) => typeof entry[field] === "string" && Boolean(entry[field]),
  );
}

function firstFeatCategoryTag(
  entry: Record<string, unknown>,
  ctx?: EntryResolveContext,
): string | undefined {
  if (!ctx || ctx.tags.size === 0 || !Array.isArray(entry.tags)) {
    return undefined;
  }
  const matches = entry.tags
    .filter(
      (tagId): tagId is string =>
        typeof tagId === "string" && ctx.tags.get(tagId)?.featCategory === true,
    )
    .sort((a, b) => {
      const pA = ctx.tags.get(a)?.priority ?? 999;
      const pB = ctx.tags.get(b)?.priority ?? 999;
      return pA - pB || a.localeCompare(b);
    });
  return matches[0];
}

/** Compute intrinsic PF1e auto-tags (shared by `createPf1ePlugin` and route builders). */
export function getPf1eEntryAutoTags(entry: {
  readonly type: string;
  readonly hasPrerequisites?: boolean;
  readonly dualSphere?: string | null;
}): readonly string[] {
  const tags: string[] = [];
  if (
    entry.type === "feat" ||
    entry.type === "class-trait" ||
    entry.type === "magic-item"
  ) {
    tags.push(entry.type);
  }
  if (entry.type === "feat") {
    if (entry.hasPrerequisites === true) tags.push("has-prerequisites");
    if (entry.dualSphere != null && entry.dualSphere !== "") {
      tags.push("dual-sphere");
    }
  }
  return tags;
}

/**
 * Shared Pathfinder 1e `WikiPlugin` registering `magic-item`, `feat`,
 * `archetype`, `archetype-feature`, `class`, `class-feature`, and `class-trait`.
 * Free of Spheres-specific fields (`PowerEdition`, `casterTier`) and site config.
 */
export function createPf1ePlugin(): WikiPlugin {
  const baseFields = createCoreBaseFields();

  return {
    name: "pf1e",
    entryTypes: [
      {
        type: "magic-item",
        schema: z.object({
          type: z.literal("magic-item"),
          ...baseFields,
          category: z.string().min(1),
          slot: z.string().optional(),
          price: z.string().optional(),
          priceValue: z.number().nonnegative().optional(),
          casterLevel: z.string().optional(),
          aura: z.string().optional(),
          weight: z.string().optional(),
          scaling: z.string().optional(),
          summary: z.string().optional(),
          sourceArticle: z.string().optional(),
        }),
        pathPriority: 10,
        inferFromPath: inferMagicItemPath,
        autoTags: (entry) => getPf1eEntryAutoTags(entry as { type: string }),
        urlOf(entry) {
          if (!hasStrings(entry, ["system", "id"])) return null;
          const category =
            typeof entry.category === "string" && entry.category
              ? entry.category
              : "marvelous-item";
          return `/${entry.system}/magic-items/${category}/${entry.id}/`;
        },
      },
      {
        type: "feat",
        schema: z.object({
          type: z.literal("feat"),
          ...baseFields,
          sphere: z.string().optional(),
          category: z.string().optional(),
          dualSphere: z.string().optional(),
          summary: z.string().optional(),
        }),
        pathPriority: 20,
        inferFromPath: inferFeatPath,
        autoTags: (entry) =>
          getPf1eEntryAutoTags(
            entry as {
              type: string;
              hasPrerequisites?: boolean;
              dualSphere?: string | null;
            },
          ),
        enrichNormalized(entry, body) {
          return hasEntryPrerequisites(body)
            ? { ...entry, hasPrerequisites: true }
            : entry;
        },
        rewriteRelationships(entry, rewrite) {
          rewriteFieldWithCanonical(
            entry,
            "sphere",
            "sphere",
            "canonicalSphere",
            rewrite,
          );
          rewriteFieldWithCanonical(
            entry,
            "sphere",
            "dualSphere",
            "canonicalDualSphere",
            rewrite,
          );
          return entry;
        },
        urlOf(entry, ctx) {
          if (!hasStrings(entry, ["system", "id"])) return null;
          const category =
            (typeof entry.category === "string" && entry.category) ||
            firstFeatCategoryTag(entry, ctx) ||
            (typeof entry.sphere === "string" && entry.sphere) ||
            "general";
          return `/${entry.system}/feats/${category}/${entry.id}/`;
        },
      },
      {
        type: "archetype-feature",
        schema: z.object({
          type: z.literal("archetype-feature"),
          ...baseFields,
          archetypeId: z.string(),
          level: z.union([z.number().int(), z.array(z.number().int())]),
          replaces: z.array(z.string()).optional(),
          alters: z.array(z.string()).optional(),
          mutuallyExclusive: z.boolean().default(true),
          nonExclusiveTargets: z.array(z.string()).optional(),
          classOverrides: z.record(z.string(), z.string()).optional(),
          isAlternateClassFeature: z.boolean().optional(),
        }),
        pathPriority: 28,
        inferFromPath: inferArchetypeFeaturePath,
        rewriteRelationships(entry, rewrite) {
          entry.archetypeId = rewriteArchetypeFeatureTarget(entry, rewrite);
          rewriteIdListWithCanonical(
            entry,
            "class-feature",
            "replaces",
            "canonicalReplaces",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "class-feature",
            "alters",
            "canonicalAlters",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "class-feature",
            "nonExclusiveTargets",
            "canonicalNonExclusiveTargets",
            rewrite,
          );
          return entry;
        },
        enrichResolved(entry, ctx) {
          if (typeof entry.archetypeId !== "string" || !entry.archetypeId) {
            return entry;
          }
          const resolvedClassName = entry.isAlternateClassFeature
            ? extractAcfClassName(entry.archetypeId)
            : (
                ctx.get(
                  "archetype",
                  typeof entry.system === "string" ? entry.system : undefined,
                  entry.archetypeId,
                ) as { className?: string } | undefined
              )?.className;
          return resolvedClassName ? { ...entry, resolvedClassName } : entry;
        },
        urlOf(entry, ctx) {
          if (
            !hasStrings(entry, [
              "system",
              "archetypeId",
              "id",
              "resolvedClassName",
            ])
          ) {
            return null;
          }
          if (ctx && !ctx.routableSystems.has(String(entry.system))) {
            return null;
          }
          const segment = entry.isAlternateClassFeature
            ? ACF_ROUTE_SEGMENT
            : entry.archetypeId;
          return `/${entry.system}/classes/${entry.resolvedClassName}/${segment}/${entry.id}/`;
        },
      },
      {
        type: "archetype",
        schema: z.object({
          type: z.literal("archetype"),
          ...baseFields,
          className: z.string(),
          spheres: z.array(z.string()).optional(),
          compatibleWith: z.array(z.string()).optional(),
          associatedTraits: z.array(z.string()).optional(),
          associatedFeats: z.array(z.string()).optional(),
        }),
        pathPriority: 30,
        inferFromPath: inferArchetypePath,
        rewriteRelationships(entry, rewrite) {
          rewriteFieldWithCanonical(
            entry,
            "class",
            "className",
            "canonicalClassName",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "sphere",
            "spheres",
            "canonicalSpheres",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "archetype",
            "compatibleWith",
            "canonicalCompatibleWith",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "class-trait",
            "associatedTraits",
            "canonicalAssociatedTraits",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "feat",
            "associatedFeats",
            "canonicalAssociatedFeats",
            rewrite,
          );
          return entry;
        },
        urlOf(entry) {
          if (!hasStrings(entry, ["system", "className", "id"])) return null;
          return `/${entry.system}/classes/${entry.className}/${entry.id}/`;
        },
      },
      {
        type: "class-trait",
        schema: z.object({
          type: z.literal("class-trait"),
          ...baseFields,
          className: z.string(),
          featureId: z.string(),
          requires: z.string().optional(),
        }),
        pathPriority: 38,
        inferFromPath: inferClassTraitPath,
        autoTags: (entry) => getPf1eEntryAutoTags(entry as { type: string }),
        rewriteRelationships(entry, rewrite) {
          rewriteFieldWithCanonical(
            entry,
            "class",
            "className",
            "canonicalClassName",
            rewrite,
          );
          rewriteFieldWithCanonical(
            entry,
            "class-feature",
            "featureId",
            "canonicalFeatureId",
            rewrite,
          );
          return entry;
        },
        urlOf(entry) {
          if (!hasStrings(entry, ["system", "className", "id"])) return null;
          return `/${entry.system}/classes/${entry.className}/traits/${entry.id}/`;
        },
      },
      {
        type: "class-feature",
        schema: z.object({
          type: z.literal("class-feature"),
          ...baseFields,
          className: z.string(),
          level: z.union([z.number().int(), z.array(z.number().int())]),
          isTraitContainer: z.boolean().optional(),
        }),
        pathPriority: 40,
        inferFromPath: inferClassFeaturePath,
        rewriteRelationships(entry, rewrite) {
          rewriteFieldWithCanonical(
            entry,
            "class",
            "className",
            "canonicalClassName",
            rewrite,
          );
          return entry;
        },
        urlOf(entry, ctx) {
          if (!hasStrings(entry, ["system", "className", "id"])) return null;
          if (ctx && !ctx.routableSystems.has(String(entry.system))) {
            return null;
          }
          return `/${entry.system}/classes/${entry.className}/features/${entry.id}/`;
        },
      },
      {
        type: "class",
        schema: z.object({
          type: z.literal("class"),
          ...baseFields,
          subtitle: z.string().optional(),
          description: z.string().optional(),
          hitDie: z.number().int().optional(),
          alignment: z.string().optional(),
          startingWealth: z.string().optional(),
          skillRanks: z.number().int().optional(),
          classSkills: z.array(z.string()).optional(),
          babProgression: z.enum(["full", "3/4", "half"]).optional(),
          fortSaveProgression: z.enum(["good", "poor"]).optional(),
          refSaveProgression: z.enum(["good", "poor"]).optional(),
          willSaveProgression: z.enum(["good", "poor"]).optional(),
          classTable: z.string().optional(),
          maxLevel: z.number().int().min(0).max(20).optional(),
          isPrestige: z.boolean().optional(),
        }),
        pathPriority: 42,
        inferFromPath: inferClassPath,
        urlOf(entry, ctx) {
          if (!hasStrings(entry, ["system", "id"])) return null;
          if (ctx && !ctx.routableSystems.has(String(entry.system))) {
            return null;
          }
          return `/${entry.system}/classes/${entry.id}/`;
        },
      },
    ],
  };
}
