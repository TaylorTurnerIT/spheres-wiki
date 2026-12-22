import {
  compareRecordsByPublishedDate,
  rewriteFieldWithCanonical,
  rewriteIdListWithCanonical,
} from "@spheres-wiki/core/content/identity";
import {
  type CoreAssignedRecord,
  type CoreBaseEntry,
  type CoreIdentityRecord,
  createCoreBaseFields,
  type EditionOrderingPolicy,
  type MutableCoreEntryStore,
  type PathInferenceResult,
  type RelatedIdRewriteCallback,
  type WikiPlugin,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { hasEntryPrerequisites } from "@spheres-wiki/core/lib/entrySummary";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import { z } from "zod";

const abilityScoreSchema = z.enum(["str", "dex", "con", "int", "wis", "cha"]);

const entryRefSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id must be lowercase kebab-case"),
  label: z.string().optional(),
  kind: z
    .enum(["drawback", "sphere-drawback", "boon", "feat", "talent"])
    .optional(),
  count: z.number().int().positive().optional(),
  option: z.string().optional(),
  sphere: z.string().optional(),
  sourceBook: z.string().optional(),
});

const predicateSchema: z.ZodType<any> = z.lazy(() =>
  z.union([
    z.object({ drawback: z.string() }),
    z.object({ boon: z.string() }),
    z.object({ choice: z.string() }),
    z.object({ not: predicateSchema }),
    z.object({ all: z.array(predicateSchema) }),
    z.object({ any: z.array(predicateSchema) }),
  ]),
);

const ruleSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("allow-cam"),
    ability: abilityScoreSchema,
    mode: z.enum(["always", "if-higher-than-base"]),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("set-cam"),
    abilities: z.array(abilityScoreSchema).min(1),
    mode: z.enum(["fixed", "choose-one", "highest"]),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("add-drawback-value"),
    value: z.number(),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("add-bonus-spell-points"),
    formula: z.string(),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("grant-talent"),
    sphere: z.string().optional(),
    talent: z.string().optional(),
    selector: z.string().optional(),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("grant-feat"),
    feat: z.string().optional(),
    selector: z.string().optional(),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("require-choice"),
    choice: z.string(),
    when: predicateSchema.optional(),
  }),
  z.object({
    op: z.literal("export-note"),
    text: z.string(),
    when: predicateSchema.optional(),
  }),
]);

const choiceSchema = z.object({
  id: z.string(),
  label: z.string(),
  selector: z
    .enum(["drawback", "sphere-drawback", "boon", "feat", "talent"])
    .optional(),
  min: z.number().int().min(0).optional(),
  max: z.number().int().min(0).optional(),
  options: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        grants: z.array(entryRefSchema).optional(),
        addsDrawbackValue: z.number().optional(),
        requires: predicateSchema.optional(),
      }),
    )
    .default([]),
});

const repeatSchema = z.object({
  min: z.number().int().min(0).optional(),
  max: z.number().int().positive().optional(),
  valueMode: z.enum(["flat", "per-selection", "scaling"]).optional(),
});

const categoryDefSchema = z.object({
  label: z.string(),
  tiers: z.array(z.enum(["base", "basic", "advanced", "feat"])).optional(),
  tags: z.array(z.string()).optional(),
  excludeTags: z.array(z.string()).optional(),
});

// ── Path Inference Rules ─────────────────────────────────────────────────────

/** Infer `sphere` fields from `spheres/<id>`, `spheres/<id>/index`, or `spheres/<id>/<id>`. */
export function inferSpherePath(
  parts: readonly string[],
): PathInferenceResult | null {
  if (parts.length === 2 && parts[0] === "spheres") {
    return { type: "sphere", id: parts[1] };
  }
  if (parts.length >= 3) {
    const last = parts[parts.length - 1];
    const prev = parts[parts.length - 2];
    const grandparent = parts[parts.length - 3];
    if (grandparent === "spheres" && (last === prev || last === "index")) {
      return { type: "sphere", id: prev };
    }
  }
  return null;
}

/** Infer `talent` fields from `talents/<id>` or `spheres/<sphere>/talents/<id>`. */
export function inferTalentPath(
  parts: readonly string[],
): PathInferenceResult | null {
  if (parts.length === 2 && parts[0] === "talents") {
    return { type: "talent", id: parts[1] };
  }
  if (parts.length >= 3 && parts[parts.length - 2] === "talents") {
    return {
      type: "talent",
      sphere: parts[parts.length - 3],
      id: parts[parts.length - 1],
    };
  }
  return null;
}

/** Infer `drawback` fields from `casting-traditions/drawbacks/...`. */
export function inferDrawbackPath(
  parts: readonly string[],
): PathInferenceResult | null {
  if (parts[0] !== "casting-traditions" || parts[1] !== "drawbacks") {
    return null;
  }
  const [, , group, maybeId, maybeNestedId] = parts;
  if (group === "general" && parts.length === 4) {
    return { type: "drawback", drawbackKind: "general", id: maybeId };
  }
  if (group === "spheres" && parts.length === 5) {
    return {
      type: "drawback",
      drawbackKind: "sphere",
      sphere: maybeId,
      id: maybeNestedId,
    };
  }
  if (group === "dual-spheres" && parts.length === 4) {
    return { type: "drawback", drawbackKind: "dual-sphere", id: maybeId };
  }
  return null;
}

/** Infer `boon` fields from `casting-traditions/boons/<id>`. */
export function inferBoonPath(
  parts: readonly string[],
): PathInferenceResult | null {
  if (
    parts[0] === "casting-traditions" &&
    parts[1] === "boons" &&
    parts.length === 3
  ) {
    return { type: "boon", id: parts[2] };
  }
  return null;
}

const TRADITION_KIND_BY_GROUP: Record<
  string,
  "standard" | "custom" | "card" | "variant"
> = {
  standard: "standard",
  custom: "custom",
  card: "card",
  variants: "variant",
};

/** Infer `tradition` fields from `casting-traditions/traditions/<group>/<id>`. */
export function inferTraditionPath(
  parts: readonly string[],
): PathInferenceResult | null {
  if (
    parts[0] === "casting-traditions" &&
    parts[1] === "traditions" &&
    parts.length === 4
  ) {
    const traditionKind = TRADITION_KIND_BY_GROUP[parts[2]];
    if (traditionKind) {
      return { type: "tradition", traditionKind, id: parts[3] };
    }
  }
  return null;
}

// ── Edition Ordering Policy ──────────────────────────────────────────────────

function recordPowerEdition(record: CoreIdentityRecord): string | undefined {
  if (record.entry.system !== "power") return undefined;
  return record.entry.edition ?? record.edition;
}

function editionRank(record: CoreIdentityRecord): number {
  const edition = recordPowerEdition(record);
  if (edition === "polished") return 0;
  if (edition === "original") return 2;
  return 1;
}

export const SPHERES_EDITION_POLICY: EditionOrderingPolicy = {
  compareRecords(a, b) {
    const aRank = editionRank(a);
    const bRank = editionRank(b);
    if (aRank !== bRank) return aRank - bRank;
    return compareRecordsByPublishedDate(a, b);
  },

  effectiveEdition(entry, book) {
    if (entry.system !== "power") return undefined;
    const raw = entry.edition;
    if (raw === "polished" || raw === "ultimate" || raw === "original") {
      return raw;
    }
    return book?.edition;
  },

  relatedPredicates(sourceBook, edition) {
    const sameBook = (r: CoreAssignedRecord) => r.sourceBook === sourceBook;
    const inEdition = (wanted: string | undefined) => (r: CoreAssignedRecord) =>
      recordPowerEdition(r) === wanted;
    const sameBookIn =
      (wanted: string | undefined) => (r: CoreAssignedRecord) =>
        sameBook(r) && recordPowerEdition(r) === wanted;

    if (edition === "polished") {
      return [
        sameBookIn("polished"),
        inEdition("polished"),
        sameBookIn("ultimate"),
        inEdition("ultimate"),
        sameBookIn(undefined),
        inEdition(undefined),
        sameBook,
      ];
    }
    if (edition === "ultimate" || edition === "original") {
      return [
        sameBookIn(edition),
        inEdition(edition),
        sameBookIn(undefined),
        inEdition(undefined),
        sameBook,
        inEdition("ultimate"),
      ];
    }
    return [
      sameBookIn(undefined),
      sameBook,
      inEdition(undefined),
      inEdition("ultimate"),
    ];
  },

  bucketFallbackOrder: {
    polished: ["polished", "ultimate", "shared", "original", "first"],
    ultimate: ["ultimate", "shared", "polished", "original", "first"],
    original: ["original", "shared", "ultimate", "polished", "first"],
  },

  defaultBucketFallbackOrder: [
    "shared",
    "polished",
    "ultimate",
    "original",
    "first",
  ],

  effectiveLookupEdition(system, edition) {
    return !system || system === "power" ? edition : undefined;
  },
};

// ── Relationship Rewriters ───────────────────────────────────────────────────

function rewriteSphereField(
  entry: Record<string, unknown>,
  field: "sphere" | "dualSphere",
  canonicalField: "canonicalSphere" | "canonicalDualSphere",
  rewrite: RelatedIdRewriteCallback,
): void {
  const original = entry[field];
  const rewritten = rewrite("sphere", original);
  entry[field] = rewritten;
  if (typeof original === "string" && rewritten !== original) {
    entry[canonicalField] = original;
  }
}

const PREDICATE_ID_FIELDS = ["drawback", "boon"] as const;
const PREDICATE_LIST_FIELDS = ["all", "any"] as const;
const REF_KIND_TO_TYPE: Record<string, string> = {
  drawback: "drawback",
  "sphere-drawback": "drawback",
  boon: "boon",
  feat: "feat",
  talent: "talent",
};

function entryRefTargetType(
  kind: unknown,
  defaultType: string | undefined,
): string | undefined {
  if (typeof kind === "string" && kind in REF_KIND_TO_TYPE) {
    return REF_KIND_TO_TYPE[kind];
  }
  return defaultType;
}

function rewriteTraditionPredicate(
  predicate: unknown,
  rewrite: RelatedIdRewriteCallback,
): unknown {
  if (!predicate || typeof predicate !== "object") return predicate;
  const pred = predicate as Record<string, unknown>;
  for (const field of PREDICATE_ID_FIELDS) {
    if (typeof pred[field] === "string") {
      return { ...pred, [field]: rewrite(field, pred[field]) };
    }
  }
  for (const field of PREDICATE_LIST_FIELDS) {
    const list = pred[field];
    if (Array.isArray(list)) {
      return {
        ...pred,
        [field]: list.map((child) => rewriteTraditionPredicate(child, rewrite)),
      };
    }
  }
  if (pred.not && typeof pred.not === "object") {
    return { ...pred, not: rewriteTraditionPredicate(pred.not, rewrite) };
  }
  return predicate;
}

function rewriteEntryRefList(
  refs: unknown,
  defaultType: string | undefined,
  rewrite: RelatedIdRewriteCallback,
): unknown {
  if (!Array.isArray(refs)) return refs;
  return refs.map((ref) => {
    if (!ref || typeof ref !== "object") return ref;
    const item = ref as Record<string, unknown>;
    if (typeof item.id !== "string") return ref;
    const targetType = entryRefTargetType(item.kind, defaultType);
    if (!targetType) return ref;
    const pinnedBook =
      typeof item.sourceBook === "string" ? item.sourceBook : undefined;
    return { ...item, id: rewrite(targetType, item.id, pinnedBook) };
  });
}

function rewriteTraditionModifiers(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriteCallback,
): void {
  if (Array.isArray(entry.rules)) {
    entry.rules = entry.rules.map((rule) => {
      if (!rule || typeof rule !== "object") return rule;
      const item = rule as Record<string, unknown>;
      if (item.when === undefined) return rule;
      return { ...item, when: rewriteTraditionPredicate(item.when, rewrite) };
    });
  }
  if (Array.isArray(entry.choices)) {
    entry.choices = entry.choices.map((choice) => {
      if (!choice || typeof choice !== "object") return choice;
      const item = choice as Record<string, unknown>;
      if (!Array.isArray(item.options)) return choice;
      const defaultGrantType = entryRefTargetType(item.selector, undefined);
      return {
        ...item,
        options: item.options.map((opt) => {
          if (!opt || typeof opt !== "object") return opt;
          const o = opt as Record<string, unknown>;
          const hasGrants = Array.isArray(o.grants);
          const hasRequires = o.requires !== undefined;
          if (!hasGrants && !hasRequires) return opt;
          return {
            ...o,
            ...(hasGrants
              ? {
                  grants: rewriteEntryRefList(
                    o.grants,
                    defaultGrantType,
                    rewrite,
                  ),
                }
              : {}),
            ...(hasRequires
              ? { requires: rewriteTraditionPredicate(o.requires, rewrite) }
              : {}),
          };
        }),
      };
    });
  }
}

function rewriteIncompatibleList(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriteCallback,
): void {
  if (!Array.isArray(entry.incompatible)) return;
  entry.incompatible = entry.incompatible.map((id) => {
    if (typeof id !== "string") return id;
    const asDrawback = rewrite("drawback", id);
    return asDrawback !== id ? asDrawback : rewrite("boon", id);
  });
}

// ── Post-Resolve Sphere Tag Injection ────────────────────────────────────────

function resolveCanonicalSphereId(
  sphere: CoreBaseEntry,
  spheresBySystemAndName: ReadonlyMap<string, readonly CoreBaseEntry[]>,
): string {
  if (sphere.canonicalId) return sphere.canonicalId;
  const bucketKey = `${sphere.system ?? "_"}:${sphere.name.toLowerCase()}`;
  const candidates = spheresBySystemAndName.get(bucketKey) ?? [];
  const baseSphere = candidates.find(
    (other) => other !== sphere && sphere.id.startsWith(`${other.id}-`),
  );
  return baseSphere ? baseSphere.id : canonicalSphereId(sphere.id);
}

export function injectSphereTags(
  sphereMap: ReadonlyMap<string, CoreBaseEntry>,
  tagMap: Map<string, any>,
): void {
  const existingLabels = new Set(
    [...tagMap.values()].map((tag) => tag.label.toLowerCase()),
  );
  const spheresBySystemAndName = new Map<string, CoreBaseEntry[]>();
  for (const sphere of sphereMap.values()) {
    const key = `${sphere.system ?? "_"}:${sphere.name.toLowerCase()}`;
    const list = spheresBySystemAndName.get(key) ?? [];
    list.push(sphere);
    spheresBySystemAndName.set(key, list);
  }
  for (const sphere of sphereMap.values()) {
    const canonicalId = resolveCanonicalSphereId(
      sphere,
      spheresBySystemAndName,
    );
    const sphereTagId = `${canonicalId}-sphere`;
    if (!tagMap.has(sphereTagId)) {
      const collides = existingLabels.has(sphere.name.toLowerCase());
      tagMap.set(sphereTagId, {
        type: "tag",
        id: sphereTagId,
        label: collides ? `${sphere.name} (Sphere)` : sphere.name,
        priority: -7,
        description: `Associated with the ${sphere.name} sphere.`,
        sourceBook: "__built-in__",
        system: sphere.system,
        sphere: canonicalId,
      });
    }
  }
}

function injectSphereTagsIntoStore(store: MutableCoreEntryStore): void {
  injectSphereTags(store.of("sphere"), store.tags);
}

function hasStrings(entry: Record<string, unknown>, fields: string[]): boolean {
  return fields.every(
    (field) => typeof entry[field] === "string" && Boolean(entry[field]),
  );
}

/**
 * Spheres-specific `WikiPlugin` registering `sphere`, `talent`, `drawback`,
 * `boon`, and `tradition`, plus `edition` base-field extensions, `casterTier`
 * class extensions, `SPHERES_EDITION_POLICY`, and `{sphere}-sphere` tag injection.
 */
export function createSpheresPlugin(): WikiPlugin {
  const baseFields = createCoreBaseFields();

  return {
    name: "spheres",
    baseFieldExtensions: {
      edition: z.enum(["polished", "ultimate", "original"]).optional(),
    },
    schemaExtensions: {
      class: {
        casterTier: z.enum(["high", "mid", "low", "none"]).optional(),
      },
    },
    editionPolicy: SPHERES_EDITION_POLICY,
    postResolve: injectSphereTagsIntoStore,
    entryTypes: [
      {
        type: "sphere",
        schema: z.object({
          type: z.literal("sphere"),
          ...baseFields,
          icon: z.string(),
          description: z.string().optional(),
          categoryDefinitions: z.array(categoryDefSchema).optional(),
          sectionDefinitions: z
            .array(
              z.object({
                label: z.string(),
                categories: z.array(categoryDefSchema).optional(),
              }),
            )
            .optional(),
        }),
        pathPriority: 20,
        inferFromPath: inferSpherePath,
        autoTags: () => ["sphere"],
        urlOf(entry) {
          if (!hasStrings(entry, ["system", "id"])) return null;
          return `/${entry.system}/${entry.id}/`;
        },
      },
      {
        type: "talent",
        schema: z.object({
          type: z.literal("talent"),
          ...baseFields,
          sphere: z.string(),
          dualSphere: z.string().optional(),
          tier: z.enum(["base", "basic", "advanced"]),
        }),
        pathPriority: 20,
        inferFromPath: inferTalentPath,
        autoTags(entry) {
          const tags = ["talent"];
          if (
            entry.tier === "base" ||
            entry.tier === "basic" ||
            entry.tier === "advanced"
          ) {
            tags.push(entry.tier);
          }
          if (entry.hasPrerequisites === true) tags.push("has-prerequisites");
          if (entry.dualSphere != null && entry.dualSphere !== "") {
            tags.push("dual-sphere");
          }
          return tags;
        },
        enrichNormalized(entry, body) {
          return hasEntryPrerequisites(body)
            ? { ...entry, hasPrerequisites: true }
            : entry;
        },
        rewriteRelationships(entry, rewrite) {
          rewriteSphereField(entry, "sphere", "canonicalSphere", rewrite);
          rewriteSphereField(
            entry,
            "dualSphere",
            "canonicalDualSphere",
            rewrite,
          );
          return entry;
        },
        urlOf(entry) {
          if (!hasStrings(entry, ["system", "sphere", "id"])) return null;
          return `/${entry.system}/${entry.sphere}/${entry.id}/`;
        },
      },
      {
        type: "drawback",
        schema: z.object({
          type: z.literal("drawback"),
          ...baseFields,
          drawbackKind: z.enum(["general", "sphere", "dual-sphere"]),
          drawbackValue: z.number().default(1),
          sphere: z.string().optional(),
          spheres: z.array(z.string()).optional(),
          grants: z.array(entryRefSchema).optional(),
          buyoff: z.enum(["talent", "feat", "none", "custom"]).optional(),
          repeat: repeatSchema.optional(),
          choices: z.array(choiceSchema).optional(),
          requires: predicateSchema.optional(),
          incompatible: z.array(z.string()).optional(),
          rules: z.array(ruleSchema).optional(),
        }),
        pathPriority: 50,
        inferFromPath: inferDrawbackPath,
        autoTags(entry) {
          const tags: string[] = [];
          if (
            entry.drawbackKind === "sphere" ||
            entry.drawbackKind === "dual-sphere"
          ) {
            tags.push("sphere-specific-drawback");
          }
          if (entry.drawbackKind === "dual-sphere") {
            tags.push("dual-sphere");
          }
          return tags;
        },
        rewriteRelationships(entry, rewrite) {
          rewriteSphereField(entry, "sphere", "canonicalSphere", rewrite);
          rewriteIdListWithCanonical(
            entry,
            "sphere",
            "spheres",
            "canonicalSpheres",
            rewrite,
          );
          if (Array.isArray(entry.grants)) {
            entry.grants = rewriteEntryRefList(
              entry.grants,
              undefined,
              rewrite,
            );
          }
          rewriteIncompatibleList(entry, rewrite);
          if (entry.requires !== undefined) {
            entry.requires = rewriteTraditionPredicate(entry.requires, rewrite);
          }
          rewriteTraditionModifiers(entry, rewrite);
          return entry;
        },
        urlOf(entry) {
          if (
            !hasStrings(entry, ["system", "id"]) ||
            entry.system !== "power"
          ) {
            return null;
          }
          return `/${entry.system}/casting-traditions/drawbacks/${entry.id}/`;
        },
      },
      {
        type: "boon",
        schema: z.object({
          type: z.literal("boon"),
          ...baseFields,
          boonCost: z.number().default(1),
          repeat: repeatSchema.optional(),
          choices: z.array(choiceSchema).optional(),
          requires: predicateSchema.optional(),
          incompatible: z.array(z.string()).optional(),
          rules: z.array(ruleSchema).optional(),
        }),
        pathPriority: 50,
        inferFromPath: inferBoonPath,
        rewriteRelationships(entry, rewrite) {
          rewriteIncompatibleList(entry, rewrite);
          if (entry.requires !== undefined) {
            entry.requires = rewriteTraditionPredicate(entry.requires, rewrite);
          }
          rewriteTraditionModifiers(entry, rewrite);
          return entry;
        },
        urlOf(entry) {
          if (
            !hasStrings(entry, ["system", "id"]) ||
            entry.system !== "power"
          ) {
            return null;
          }
          return `/${entry.system}/casting-traditions/boons/${entry.id}/`;
        },
      },
      {
        type: "tradition",
        schema: z.object({
          type: z.literal("tradition"),
          ...baseFields,
          traditionKind: z.enum(["standard", "custom", "card", "variant"]),
          magicType: z
            .enum(["arcane", "divine", "psychic", "other", "none", "custom"])
            .optional(),
          cam: z.object({
            mode: z.enum(["fixed", "choose-one", "highest"]),
            abilities: z.array(abilityScoreSchema).min(1),
          }),
          drawbacks: z.array(entryRefSchema).default([]),
          sphereDrawbacks: z.array(entryRefSchema).optional(),
          boons: z.array(entryRefSchema).default([]),
          choices: z.array(choiceSchema).optional(),
          choiceSelections: z
            .record(z.string(), z.array(z.string()))
            .optional(),
          classes: z.array(z.string()).optional(),
          parentTradition: z.string().optional(),
          notes: z.array(z.string()).optional(),
          rules: z.array(ruleSchema).optional(),
        }),
        pathPriority: 50,
        inferFromPath: inferTraditionPath,
        rewriteRelationships(entry, rewrite) {
          rewriteFieldWithCanonical(
            entry,
            "tradition",
            "parentTradition",
            "canonicalParentTradition",
            rewrite,
          );
          rewriteIdListWithCanonical(
            entry,
            "class",
            "classes",
            "canonicalClasses",
            rewrite,
          );
          if (Array.isArray(entry.drawbacks)) {
            entry.drawbacks = rewriteEntryRefList(
              entry.drawbacks,
              "drawback",
              rewrite,
            );
          }
          if (Array.isArray(entry.sphereDrawbacks)) {
            entry.sphereDrawbacks = rewriteEntryRefList(
              entry.sphereDrawbacks,
              "drawback",
              rewrite,
            );
          }
          if (Array.isArray(entry.boons)) {
            entry.boons = rewriteEntryRefList(entry.boons, "boon", rewrite);
          }
          rewriteTraditionModifiers(entry, rewrite);
          return entry;
        },
        urlOf(entry) {
          if (
            !hasStrings(entry, ["system", "id"]) ||
            entry.system !== "power"
          ) {
            return null;
          }
          return `/${entry.system}/casting-traditions/traditions/${entry.id}/`;
        },
      },
    ],
  };
}
