import type { CoreBookMeta as BookMeta } from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import { compareByLevel } from "@spheres-wiki/core/lib/levelLabel";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
} from "../types";
import {
  ACF_ROUTE_SEGMENT,
  acfArchetypeId,
  acfClassName,
  type BaseFeatureIdLookup,
  classifyChildProvenance,
  matchFeatureInLookup,
  normalizeFeatureAliasMap,
  resolveEntryEdition,
  stripAbilityTypeSuffix,
} from "./pf1eEntryHelpers";

export { ACF_ROUTE_SEGMENT, acfClassName };

type FeatureIdLookup = BaseFeatureIdLookup<string>;

export type FeatureAliasMap = Readonly<Record<string, readonly string[]>>;

/** Pre-indexed attachment buckets for O(class-slice) `resolveClassAttachments` calls. */
export interface ClassAttachmentIndex<
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
> {
  traitsByOwnClass: Map<string, TTrait[]>;
  traitsByCanonicalClass: Map<string, TTrait[]>;
  archetypesByOwnClass: Map<string, TArchetype[]>;
  archetypesByCanonicalClass: Map<string, TArchetype[]>;
  acfsByOwnTarget: Map<string, TArchetypeFeature[]>;
  acfsByCanonicalTarget: Map<string, TArchetypeFeature[]>;
  featuresByArchetype: Map<string, TArchetypeFeature[]>;
  normalizedAliases?: Map<string, string[]>;
}

export interface ClassAttachmentSources<
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
> {
  classTraits: readonly TTrait[];
  archetypes: readonly TArchetype[];
  archetypeFeatures: readonly TArchetypeFeature[];
  bookMetaMap: ReadonlyMap<string, TBook>;
  entryPolicy?: EntryPolicy;
  /** Optional site-specific cross-edition base-feature alias map. */
  featureAliases?: FeatureAliasMap;
  /** Optional pre-built index from `buildClassAttachmentIndex`. */
  index?: ClassAttachmentIndex<TTrait, TArchetype, TArchetypeFeature>;
}

interface ResolvedClassAttachments<
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
> {
  /** Native traits plus attached editionless traits (featureId mapped; className preserved). */
  traits: TTrait[];
  /** Native archetypes plus attached editionless archetypes (className preserved). */
  archetypes: TArchetype[];
  /** Native ACFs plus attached editionless ACFs (replaces/alters mapped). */
  acfFeatures: TArchetypeFeature[];
  /** Archetype features for `archetypes` and `acfFeatures`, sorted by level. */
  archetypeFeatures: TArchetypeFeature[];
}

/** Build the canonical detail route path for a class feature using its owning class. */
export function classFeatureDetailPath(
  feature: Pick<ClassFeatureEntry, "system" | "className" | "id">,
): string {
  return `/${feature.system}/classes/${feature.className}/features/${feature.id}/`;
}

/** Build the canonical detail route path for a class trait using its owning class. */
export function classTraitDetailPath(
  trait: Pick<ClassTraitEntry, "system" | "className" | "id">,
): string {
  return `/${trait.system}/classes/${trait.className}/traits/${trait.id}/`;
}

/** Build the canonical detail route path for an archetype using its owning class. */
export function archetypeDetailPath(
  archetype: Pick<ArchetypeEntry, "system" | "className" | "id">,
): string {
  return `/${archetype.system}/classes/${archetype.className}/${archetype.id}/`;
}

/**
 * Build the canonical detail route path for an archetype feature or Alternate
 * Class Feature under its owning class.
 */
export function archetypeFeatureDetailPath(
  feature: Pick<
    ArchetypeFeatureEntry,
    "system" | "archetypeId" | "id" | "isAlternateClassFeature"
  >,
  className: string,
): string {
  const segment = feature.isAlternateClassFeature
    ? ACF_ROUTE_SEGMENT
    : feature.archetypeId;
  return `/${feature.system}/classes/${className}/${segment}/${feature.id}/`;
}

function canonicalIdOf(entry: { id: string; canonicalId?: string }): string {
  return entry.canonicalId ?? entry.id;
}

function pushToBucket<T>(map: Map<string, T[]>, key: string, item: T): void {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

function canonicalClassOf(entry: {
  className: string;
  canonicalClassName?: string;
}): string {
  return entry.canonicalClassName ?? entry.className;
}

function canonicalAcfTargetOf(feature: ArchetypeFeatureEntry): string {
  return feature.canonicalArchetypeId ?? feature.archetypeId;
}

/** Pre-index all class traits, archetypes, and archetype features in a single pass. */
export function buildClassAttachmentIndex<
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
>(sources: {
  classTraits: readonly TTrait[];
  archetypes: readonly TArchetype[];
  archetypeFeatures: readonly TArchetypeFeature[];
  featureAliases?: FeatureAliasMap;
}): ClassAttachmentIndex<TTrait, TArchetype, TArchetypeFeature> {
  const traitsByOwnClass = new Map<string, TTrait[]>();
  const traitsByCanonicalClass = new Map<string, TTrait[]>();
  for (const trait of sources.classTraits) {
    pushToBucket(
      traitsByOwnClass,
      systemIdKey(trait.system, trait.className),
      trait,
    );
    pushToBucket(
      traitsByCanonicalClass,
      systemIdKey(trait.system, canonicalClassOf(trait)),
      trait,
    );
  }

  const archetypesByOwnClass = new Map<string, TArchetype[]>();
  const archetypesByCanonicalClass = new Map<string, TArchetype[]>();
  for (const arc of sources.archetypes) {
    pushToBucket(
      archetypesByOwnClass,
      systemIdKey(arc.system, arc.className),
      arc,
    );
    pushToBucket(
      archetypesByCanonicalClass,
      systemIdKey(arc.system, canonicalClassOf(arc)),
      arc,
    );
  }

  const acfsByOwnTarget = new Map<string, TArchetypeFeature[]>();
  const acfsByCanonicalTarget = new Map<string, TArchetypeFeature[]>();
  const featuresByArchetype = new Map<string, TArchetypeFeature[]>();
  for (const feature of sources.archetypeFeatures) {
    if (feature.isAlternateClassFeature === true) {
      pushToBucket(
        acfsByOwnTarget,
        systemIdKey(feature.system, feature.archetypeId),
        feature,
      );
      pushToBucket(
        acfsByCanonicalTarget,
        systemIdKey(feature.system, canonicalAcfTargetOf(feature)),
        feature,
      );
    } else {
      pushToBucket(
        featuresByArchetype,
        systemIdKey(feature.system, feature.archetypeId),
        feature,
      );
    }
  }

  return {
    traitsByOwnClass,
    traitsByCanonicalClass,
    archetypesByOwnClass,
    archetypesByCanonicalClass,
    acfsByOwnTarget,
    acfsByCanonicalTarget,
    featuresByArchetype,
    normalizedAliases: normalizeFeatureAliasMap(sources.featureAliases),
  };
}

function sharedCanonicalClassId(
  cls: ClassEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): string | undefined {
  if (!cls.canonicalId || cls.canonicalId === cls.id) return undefined;
  const classEdition = resolveEntryEdition(cls, bookMetaMap, entryPolicy);
  if (classEdition === undefined) return undefined;
  return cls.canonicalId;
}

function isEditionlessEntry(
  entry: { sourceBook: string; edition?: string; system: string },
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): boolean {
  return resolveEntryEdition(entry, bookMetaMap, entryPolicy) === undefined;
}

function recordStrippedFeatureCandidate(
  stripped: string,
  featureId: string,
  byStrippedBase: Map<string, string>,
  ambiguousBases: Set<string>,
): void {
  if (ambiguousBases.has(stripped)) return;
  const existing = byStrippedBase.get(stripped);
  if (existing === undefined) {
    byStrippedBase.set(stripped, featureId);
  } else if (existing !== featureId) {
    byStrippedBase.delete(stripped);
    ambiguousBases.add(stripped);
  }
}

function buildFeatureIdByCanonical(
  featureEntries: readonly ClassFeatureEntry[],
): FeatureIdLookup {
  const exact = new Map<string, string>();
  const stripped = new Map<string, string>();
  const ambiguousBases = new Set<string>();

  for (const feature of featureEntries) {
    const canonicalId = canonicalIdOf(feature);
    if (!exact.has(canonicalId)) {
      exact.set(canonicalId, feature.id);
    }
    exact.set(feature.id, feature.id);
    recordStrippedFeatureCandidate(
      stripAbilityTypeSuffix(canonicalId),
      feature.id,
      stripped,
      ambiguousBases,
    );
  }

  return { exact, stripped };
}

function collectAliasCandidates(
  id: string,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
): string[] {
  if (!normalizedAliases) return [];
  const candidates: string[] = [];
  const append = (list: readonly string[] | undefined) => {
    if (!list) return;
    for (const alias of list) {
      if (!candidates.includes(alias)) candidates.push(alias);
    }
  };
  append(normalizedAliases.get(id));
  const stripped = stripAbilityTypeSuffix(id);
  if (stripped !== id) append(normalizedAliases.get(stripped));
  return candidates;
}

function resolveSingleFeatureId(
  id: string,
  lookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
): string | undefined {
  const direct = matchFeatureInLookup(id, lookup);
  if (direct !== undefined) return direct;
  const aliases = collectAliasCandidates(id, normalizedAliases);
  for (const alias of aliases) {
    const matched = matchFeatureInLookup(alias, lookup);
    if (matched !== undefined) return matched;
  }
  return undefined;
}

function resolveFeatureId(
  targetId: string,
  lookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
  canonicalTargetId?: string,
): string | undefined {
  return (
    resolveSingleFeatureId(targetId, lookup, normalizedAliases) ??
    (canonicalTargetId
      ? resolveSingleFeatureId(canonicalTargetId, lookup, normalizedAliases)
      : undefined)
  );
}

function remapFeatureIds(
  ids: readonly string[] | undefined,
  canonicalIds: readonly string[] | undefined,
  featureLookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
): string[] | undefined {
  if (!ids) return undefined;
  return ids.map(
    (id, index) =>
      resolveFeatureId(
        id,
        featureLookup,
        normalizedAliases,
        canonicalIds?.[index],
      ) ?? id,
  );
}

function remapArchetypeFeature<TFeature extends ArchetypeFeatureEntry>(
  feature: TFeature,
  featureLookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
): TFeature {
  const replaces = remapFeatureIds(
    feature.replaces,
    feature.canonicalReplaces,
    featureLookup,
    normalizedAliases,
  );
  const alters = remapFeatureIds(
    feature.alters,
    feature.canonicalAlters,
    featureLookup,
    normalizedAliases,
  );
  const nonExclusiveTargets = remapFeatureIds(
    feature.nonExclusiveTargets,
    feature.canonicalNonExclusiveTargets,
    featureLookup,
    normalizedAliases,
  );
  return {
    ...feature,
    ...(replaces !== undefined ? { replaces } : {}),
    ...(alters !== undefined ? { alters } : {}),
    ...(nonExclusiveTargets !== undefined ? { nonExclusiveTargets } : {}),
  };
}

function collectClassTraits<TTrait extends ClassTraitEntry>(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  featureLookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
  index: Pick<
    ClassAttachmentIndex<TTrait>,
    "traitsByOwnClass" | "traitsByCanonicalClass"
  >,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy?: EntryPolicy,
): TTrait[] {
  const rawOwn =
    index.traitsByOwnClass.get(systemIdKey(cls.system, cls.id)) ?? [];
  const ownTraits = rawOwn.map((trait) => {
    const targetFeatureId = resolveFeatureId(
      trait.featureId,
      featureLookup,
      normalizedAliases,
      trait.canonicalFeatureId,
    );
    return targetFeatureId && targetFeatureId !== trait.featureId
      ? { ...trait, featureId: targetFeatureId }
      : trait;
  });
  if (!sharedClassId) {
    return ownTraits.sort((a, b) => a.name.localeCompare(b.name));
  }

  const ownCanonicalIds = new Set(ownTraits.map(canonicalIdOf));
  const candidates =
    index.traitsByCanonicalClass.get(systemIdKey(cls.system, sharedClassId)) ??
    [];
  const attachedTraits: TTrait[] = [];
  for (const trait of candidates) {
    if (!isEditionlessEntry(trait, bookMetaMap, entryPolicy)) continue;
    if (ownCanonicalIds.has(canonicalIdOf(trait))) continue;
    const targetFeatureId = resolveFeatureId(
      trait.featureId,
      featureLookup,
      normalizedAliases,
      trait.canonicalFeatureId,
    );
    if (!targetFeatureId) continue;
    attachedTraits.push({ ...trait, featureId: targetFeatureId });
  }

  return [...ownTraits, ...attachedTraits].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

function collectClassArchetypes<TArchetype extends ArchetypeEntry>(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  index: Pick<
    ClassAttachmentIndex<ClassTraitEntry, TArchetype>,
    "archetypesByOwnClass" | "archetypesByCanonicalClass"
  >,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy?: EntryPolicy,
): {
  archetypes: TArchetype[];
  ownIds: Set<string>;
  attachedIds: Set<string>;
} {
  const ownArchetypes = [
    ...(index.archetypesByOwnClass.get(systemIdKey(cls.system, cls.id)) ?? []),
  ];
  const ownIds = new Set(ownArchetypes.map((arc) => arc.id));
  const attachedIds = new Set<string>();

  if (!sharedClassId) {
    return { archetypes: ownArchetypes, ownIds, attachedIds };
  }

  const ownCanonicalIds = new Set(ownArchetypes.map(canonicalIdOf));
  const candidates =
    index.archetypesByCanonicalClass.get(
      systemIdKey(cls.system, sharedClassId),
    ) ?? [];
  const attachedArchetypes: TArchetype[] = [];
  for (const arc of candidates) {
    if (!isEditionlessEntry(arc, bookMetaMap, entryPolicy)) continue;
    if (ownCanonicalIds.has(canonicalIdOf(arc))) continue;
    attachedArchetypes.push(arc);
    attachedIds.add(arc.id);
  }

  return {
    archetypes: [...ownArchetypes, ...attachedArchetypes],
    ownIds,
    attachedIds,
  };
}

function collectClassAcfFeatures<TFeature extends ArchetypeFeatureEntry>(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  featureLookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
  index: Pick<
    ClassAttachmentIndex<ClassTraitEntry, ArchetypeEntry, TFeature>,
    "acfsByOwnTarget" | "acfsByCanonicalTarget"
  >,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy?: EntryPolicy,
): TFeature[] {
  const rawOwn =
    index.acfsByOwnTarget.get(
      systemIdKey(cls.system, acfArchetypeId(cls.id)),
    ) ?? [];
  const ownAcfs = rawOwn.map((feature) =>
    remapArchetypeFeature(feature, featureLookup, normalizedAliases),
  );
  if (!sharedClassId) return ownAcfs;

  const ownCanonicalIds = new Set(ownAcfs.map(canonicalIdOf));
  const candidates =
    index.acfsByCanonicalTarget.get(
      systemIdKey(cls.system, acfArchetypeId(sharedClassId)),
    ) ?? [];
  const attachedAcfs: TFeature[] = [];
  for (const feature of candidates) {
    if (!isEditionlessEntry(feature, bookMetaMap, entryPolicy)) continue;
    if (ownCanonicalIds.has(canonicalIdOf(feature))) continue;
    attachedAcfs.push(
      remapArchetypeFeature(feature, featureLookup, normalizedAliases),
    );
  }

  return [...ownAcfs, ...attachedAcfs];
}

function collectArchetypeFeaturesForClass<
  TFeature extends ArchetypeFeatureEntry,
>(
  cls: ClassEntry,
  ownArchetypeIds: ReadonlySet<string>,
  attachedArchetypeIds: ReadonlySet<string>,
  acfFeatures: readonly TFeature[],
  featureLookup: FeatureIdLookup,
  normalizedAliases: ReadonlyMap<string, readonly string[]> | undefined,
  featuresByArchetype: ReadonlyMap<string, TFeature[]>,
): TFeature[] {
  const features: TFeature[] = [...acfFeatures];
  const seenArchetypeIds = new Set<string>();
  const appendForIds = (ids: ReadonlySet<string>) => {
    for (const archetypeId of ids) {
      if (seenArchetypeIds.has(archetypeId)) continue;
      seenArchetypeIds.add(archetypeId);
      const list =
        featuresByArchetype.get(systemIdKey(cls.system, archetypeId)) ?? [];
      for (const feature of list) {
        features.push(
          remapArchetypeFeature(feature, featureLookup, normalizedAliases),
        );
      }
    }
  };
  appendForIds(ownArchetypeIds);
  appendForIds(attachedArchetypeIds);
  return features.sort(compareByLevel);
}

/**
 * Resolve all class traits, archetypes, ACFs, and archetype features for a
 * class page. Editioned suffixed Power classes (such as `armorist-sop` or
 * `wraith-tw`) inherit editionless handbook attachments targeting
 * `cls.canonicalId` unless overridden by an edition-specific entry with the
 * same canonical ID.
 */
export function resolveClassAttachments<
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
>(
  cls: ClassEntry,
  featureEntries: readonly ClassFeatureEntry[],
  sources: ClassAttachmentSources<TTrait, TArchetype, TArchetypeFeature, TBook>,
): ResolvedClassAttachments<TTrait, TArchetype, TArchetypeFeature> {
  const index = sources.index ?? buildClassAttachmentIndex(sources);
  const normalizedAliases =
    index.normalizedAliases ?? normalizeFeatureAliasMap(sources.featureAliases);
  const sharedClassId = sharedCanonicalClassId(
    cls,
    sources.bookMetaMap,
    sources.entryPolicy,
  );
  const featureLookup = buildFeatureIdByCanonical(featureEntries);
  const traits = collectClassTraits(
    cls,
    sharedClassId,
    featureLookup,
    normalizedAliases,
    index,
    sources.bookMetaMap,
    sources.entryPolicy,
  );
  const { archetypes, ownIds, attachedIds } = collectClassArchetypes(
    cls,
    sharedClassId,
    index,
    sources.bookMetaMap,
    sources.entryPolicy,
  );
  const acfFeatures = collectClassAcfFeatures(
    cls,
    sharedClassId,
    featureLookup,
    normalizedAliases,
    index,
    sources.bookMetaMap,
    sources.entryPolicy,
  );
  const archetypeFeatures = collectArchetypeFeaturesForClass(
    cls,
    ownIds,
    attachedIds,
    acfFeatures,
    featureLookup,
    normalizedAliases,
    index.featuresByArchetype,
  );

  return {
    traits,
    archetypes,
    acfFeatures,
    archetypeFeatures,
  };
}

export const ARCHETYPES_SECTION_ID = "archetypes";
const ARCHETYPES_SECTION_LABEL = "Archetypes";
export const ACFS_SECTION_LABEL = "Alternate Class Features";
const ARCHETYPES_AND_ACFS_LABEL = "Archetypes & Alternate Class Features";

export interface ClassArchetypeLinkItem {
  id: string;
  name: string;
  path: string;
  sourceBookTitle?: string;
  prefSystem?: string;
  provenance?: string;
}

interface ClassArchetypeLists {
  archetypeLinks: ClassArchetypeLinkItem[];
  acfLinks: ClassArchetypeLinkItem[];
  sectionLabel: string;
  tocLabel: string;
}

interface BuildClassArchetypeListsInput {
  classSystem: string;
  classId: string;
  classEdition?: string;
  archetypes: readonly ArchetypeEntry[];
  acfFeatures: readonly ArchetypeFeatureEntry[];
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  supersededArchetypeKeys?: ReadonlySet<string>;
  entryPolicy?: EntryPolicy;
}

function compareLinkItems(
  a: ClassArchetypeLinkItem,
  b: ClassArchetypeLinkItem,
): number {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/**
 * Build sorted, deduplicated archetype and Alternate Class Feature link lists
 * for the bottom section of a class page, preserving publisher/edition
 * provenance tokens for client-side preference filtering.
 */
export function buildClassArchetypeLists(
  input: BuildClassArchetypeListsInput,
): ClassArchetypeLists {
  const policy = input.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const archetypeById = new Map<string, ClassArchetypeLinkItem>();
  for (const arc of input.archetypes) {
    if (archetypeById.has(arc.id)) continue;
    const provenance = classifyChildProvenance(
      arc,
      input.classEdition,
      input.bookMetaMap,
      policy,
      input.supersededArchetypeKeys,
    );
    archetypeById.set(arc.id, {
      id: arc.id,
      name: arc.name,
      path: archetypeDetailPath(arc),
      sourceBookTitle: input.bookMetaMap.get(arc.sourceBook)?.title,
      prefSystem: provenance ? arc.system : undefined,
      provenance,
    });
  }

  const acfById = new Map<string, ClassArchetypeLinkItem>();
  for (const af of input.acfFeatures) {
    if (acfById.has(af.id)) continue;
    const provenance = classifyChildProvenance(
      af,
      input.classEdition,
      input.bookMetaMap,
      policy,
    );
    const ownerClass = acfClassName(af.archetypeId) ?? input.classId;
    acfById.set(af.id, {
      id: af.id,
      name: af.name.replace(/^Alternate Class Feature:\s*/, ""),
      path: archetypeFeatureDetailPath(
        {
          system: af.system,
          archetypeId: af.archetypeId,
          id: af.id,
          isAlternateClassFeature: true,
        },
        ownerClass,
      ),
      sourceBookTitle: input.bookMetaMap.get(af.sourceBook)?.title,
      prefSystem: provenance ? af.system : undefined,
      provenance,
    });
  }

  const archetypeLinks = [...archetypeById.values()].sort(compareLinkItems);
  const acfLinks = [...acfById.values()].sort(compareLinkItems);

  const hasArcs = archetypeLinks.length > 0;
  const hasAcfs = acfLinks.length > 0;
  const sectionLabel =
    hasArcs && hasAcfs
      ? ARCHETYPES_AND_ACFS_LABEL
      : hasAcfs
        ? ACFS_SECTION_LABEL
        : ARCHETYPES_SECTION_LABEL;
  const tocLabel =
    !hasArcs && hasAcfs ? ACFS_SECTION_LABEL : ARCHETYPES_SECTION_LABEL;

  return {
    archetypeLinks,
    acfLinks,
    sectionLabel,
    tocLabel,
  };
}
