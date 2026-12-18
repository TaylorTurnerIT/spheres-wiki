import type { CoreBookMeta as BookMeta } from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import { compareByLevel } from "@spheres-wiki/core/lib/levelLabel";
import { compactProvenance } from "@spheres-wiki/core/lib/preferencesUi";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
} from "@/pf1e/types";

const ACF_ARCHETYPE_SUFFIX = "-alternate-class-features";
/** Route segment used for Alternate Class Features under `/{system}/classes/{class}/`. */
export const ACF_ROUTE_SEGMENT = "alternate-class-features";
const ABILITY_TYPE_SUFFIX_RE = /-(?:ex|su|sp)$/;
/** Base class features renamed between editions of the same Spheres class. */
const CROSS_EDITION_FEATURE_ALIASES: Record<string, readonly string[]> = {
  "hedgewitch-paths": ["hedgewitch-traditions"],
  "hedgewitch-traditions": ["hedgewitch-paths"],
  "hedgewitch-weapon-and-armor-proficiency": [
    "hedgewitch-weapon-and-armor-training",
  ],
  "hedgewitch-weapon-and-armor-training": [
    "hedgewitch-weapon-and-armor-proficiency",
  ],
  "symbiat-danger-sense-ex": ["symbiat-trapsense-ex"],
  "symbiat-trapsense-ex": ["symbiat-danger-sense-ex"],
};

interface FeatureIdLookup {
  exact: Map<string, string>;
  byStrippedBase: Map<string, string>;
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

/** Extract the owning class ID from an ACF virtual `archetypeId` (`{class}-alternate-class-features`). */
export function acfClassName(archetypeId: string): string | undefined {
  if (!archetypeId.endsWith(ACF_ARCHETYPE_SUFFIX)) return undefined;
  const className = archetypeId.slice(0, -ACF_ARCHETYPE_SUFFIX.length);
  return className || undefined;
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

function acfArchetypeId(classId: string): string {
  return `${classId}${ACF_ARCHETYPE_SUFFIX}`;
}

function resolveEffectiveEdition(
  entry: { sourceBook: string; edition?: string; system: string },
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): string | undefined {
  const book = bookMetaMap.get(entry.sourceBook);
  if (entryPolicy.resolveEntryEdition) {
    return entryPolicy.resolveEntryEdition({
      sourceBook: book,
      entryEdition: entry.edition,
      system: entry.system,
    });
  }
  return entry.edition ?? book?.edition;
}

function sharedCanonicalClassId(
  cls: ClassEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): string | undefined {
  if (!cls.canonicalId || cls.canonicalId === cls.id) return undefined;
  const classEdition = resolveEffectiveEdition(cls, bookMetaMap, entryPolicy);
  if (classEdition === undefined) return undefined;
  return cls.canonicalId;
}

function isEditionlessEntry(
  entry: { sourceBook: string; edition?: string; system: string },
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy = DEFAULT_ENTRY_POLICY,
): boolean {
  return resolveEffectiveEdition(entry, bookMetaMap, entryPolicy) === undefined;
}

function stripAbilityTypeSuffix(id: string): string {
  return id.replace(ABILITY_TYPE_SUFFIX_RE, "");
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
  const byStrippedBase = new Map<string, string>();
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
      byStrippedBase,
      ambiguousBases,
    );
  }

  return { exact, byStrippedBase };
}

function matchFeatureInLookup(
  id: string,
  lookup: FeatureIdLookup,
): string | undefined {
  return (
    lookup.exact.get(id) ??
    lookup.byStrippedBase.get(stripAbilityTypeSuffix(id))
  );
}

function resolveSingleFeatureId(
  id: string,
  lookup: FeatureIdLookup,
): string | undefined {
  const direct = matchFeatureInLookup(id, lookup);
  if (direct !== undefined) return direct;
  const aliases = CROSS_EDITION_FEATURE_ALIASES[id] ?? [];
  return aliases
    .map((alias) => matchFeatureInLookup(alias, lookup))
    .find(Boolean);
}

function resolveFeatureId(
  targetId: string,
  lookup: FeatureIdLookup,
  canonicalTargetId?: string,
): string | undefined {
  return (
    resolveSingleFeatureId(targetId, lookup) ??
    (canonicalTargetId
      ? resolveSingleFeatureId(canonicalTargetId, lookup)
      : undefined)
  );
}

function remapFeatureIds(
  ids: readonly string[] | undefined,
  canonicalIds: readonly string[] | undefined,
  featureLookup: FeatureIdLookup,
): string[] | undefined {
  if (!ids) return undefined;
  return ids.map(
    (id, index) =>
      resolveFeatureId(id, featureLookup, canonicalIds?.[index]) ?? id,
  );
}

function remapArchetypeFeature(
  feature: ArchetypeFeatureEntry,
  featureLookup: FeatureIdLookup,
): ArchetypeFeatureEntry {
  const replaces = remapFeatureIds(
    feature.replaces,
    feature.canonicalReplaces,
    featureLookup,
  );
  const alters = remapFeatureIds(
    feature.alters,
    feature.canonicalAlters,
    featureLookup,
  );
  const nonExclusiveTargets = remapFeatureIds(
    feature.nonExclusiveTargets,
    feature.canonicalNonExclusiveTargets,
    featureLookup,
  );
  return {
    ...feature,
    ...(replaces !== undefined ? { replaces } : {}),
    ...(alters !== undefined ? { alters } : {}),
    ...(nonExclusiveTargets !== undefined ? { nonExclusiveTargets } : {}),
  };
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

function collectClassTraits(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  featureLookup: FeatureIdLookup,
  sources: ClassAttachmentSources,
): ClassTraitEntry[] {
  const traits = sources.classTraits;
  const ownTraits = traits
    .filter(
      (trait) => trait.system === cls.system && trait.className === cls.id,
    )
    .map((trait) => {
      const targetFeatureId = resolveFeatureId(
        trait.featureId,
        featureLookup,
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
  const attachedTraits: ClassTraitEntry[] = [];
  for (const trait of traits) {
    if (
      trait.system !== cls.system ||
      canonicalClassOf(trait) !== sharedClassId
    ) {
      continue;
    }
    if (!isEditionlessEntry(trait, sources.bookMetaMap, sources.entryPolicy)) {
      continue;
    }
    if (ownCanonicalIds.has(canonicalIdOf(trait))) continue;
    const targetFeatureId = resolveFeatureId(
      trait.featureId,
      featureLookup,
      trait.canonicalFeatureId,
    );
    if (!targetFeatureId) continue;
    attachedTraits.push({ ...trait, featureId: targetFeatureId });
  }

  return [...ownTraits, ...attachedTraits].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

function collectClassArchetypes(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  sources: ClassAttachmentSources,
): {
  archetypes: ArchetypeEntry[];
  ownIds: Set<string>;
  attachedIds: Set<string>;
} {
  const allArchetypes = sources.archetypes;
  const ownArchetypes = allArchetypes.filter(
    (arc) => arc.system === cls.system && arc.className === cls.id,
  );
  const ownIds = new Set(ownArchetypes.map((arc) => arc.id));
  const attachedIds = new Set<string>();

  if (!sharedClassId) {
    return { archetypes: ownArchetypes, ownIds, attachedIds };
  }

  const ownCanonicalIds = new Set(ownArchetypes.map(canonicalIdOf));
  const attachedArchetypes: ArchetypeEntry[] = [];
  for (const arc of allArchetypes) {
    if (arc.system !== cls.system || canonicalClassOf(arc) !== sharedClassId) {
      continue;
    }
    if (!isEditionlessEntry(arc, sources.bookMetaMap, sources.entryPolicy)) {
      continue;
    }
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

function collectClassAcfFeatures(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  featureLookup: FeatureIdLookup,
  allArchetypeFeatures: readonly ArchetypeFeatureEntry[],
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy?: EntryPolicy,
): ArchetypeFeatureEntry[] {
  const ownAcfTarget = acfArchetypeId(cls.id);
  const ownAcfs = allArchetypeFeatures
    .filter(
      (feature) =>
        feature.system === cls.system &&
        feature.isAlternateClassFeature === true &&
        feature.archetypeId === ownAcfTarget,
    )
    .map((feature) => remapArchetypeFeature(feature, featureLookup));
  if (!sharedClassId) return ownAcfs;

  const sharedAcfTarget = acfArchetypeId(sharedClassId);
  const ownCanonicalIds = new Set(ownAcfs.map(canonicalIdOf));
  const attachedAcfs: ArchetypeFeatureEntry[] = [];
  for (const feature of allArchetypeFeatures) {
    if (
      feature.system !== cls.system ||
      feature.isAlternateClassFeature !== true ||
      canonicalAcfTargetOf(feature) !== sharedAcfTarget
    ) {
      continue;
    }
    if (!isEditionlessEntry(feature, bookMetaMap, entryPolicy)) continue;
    if (ownCanonicalIds.has(canonicalIdOf(feature))) continue;
    attachedAcfs.push(remapArchetypeFeature(feature, featureLookup));
  }

  return [...ownAcfs, ...attachedAcfs];
}

function collectArchetypeFeaturesForClass(
  cls: ClassEntry,
  ownArchetypeIds: ReadonlySet<string>,
  attachedArchetypeIds: ReadonlySet<string>,
  acfFeatures: readonly ArchetypeFeatureEntry[],
  featureLookup: FeatureIdLookup,
  allArchetypeFeatures: readonly ArchetypeFeatureEntry[],
): ArchetypeFeatureEntry[] {
  const features: ArchetypeFeatureEntry[] = [...acfFeatures];
  for (const feature of allArchetypeFeatures) {
    if (feature.system !== cls.system || feature.isAlternateClassFeature) {
      continue;
    }
    if (
      ownArchetypeIds.has(feature.archetypeId) ||
      attachedArchetypeIds.has(feature.archetypeId)
    ) {
      features.push(remapArchetypeFeature(feature, featureLookup));
    }
  }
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
    sources,
  ) as TTrait[];
  const { archetypes, ownIds, attachedIds } = collectClassArchetypes(
    cls,
    sharedClassId,
    sources,
  );
  const allArchetypeFeatures = sources.archetypeFeatures;
  const acfFeatures = collectClassAcfFeatures(
    cls,
    sharedClassId,
    featureLookup,
    allArchetypeFeatures,
    sources.bookMetaMap,
    sources.entryPolicy,
  ) as TArchetypeFeature[];
  const archetypeFeatures = collectArchetypeFeaturesForClass(
    cls,
    ownIds,
    attachedIds,
    acfFeatures,
    featureLookup,
    allArchetypeFeatures,
  ) as TArchetypeFeature[];

  return {
    traits,
    archetypes: archetypes as TArchetype[],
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

function classifyClassChildProvenance(
  entry: {
    id: string;
    system: string;
    sourceBook: string;
    edition?: string;
  },
  classEdition: string | undefined,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  supersededKeys: ReadonlySet<string> | undefined,
  entryPolicy: EntryPolicy,
): string | undefined {
  const superseded = supersededKeys?.has(systemIdKey(entry.system, entry.id));
  const raw = entryPolicy.classifyChildProvenance
    ? entryPolicy.classifyChildProvenance({
        sourceBook: bookMetaMap.get(entry.sourceBook),
        entryEdition: entry.edition,
        system: entry.system,
        ownerEdition: classEdition,
        superseded: Boolean(superseded),
      })
    : entryPolicy.classifyProvenance({
        sourceBook: bookMetaMap.get(entry.sourceBook),
        entryEdition: entry.edition,
        system: entry.system,
        superseded: Boolean(superseded),
      });
  return compactProvenance(raw);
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
    const provenance = classifyClassChildProvenance(
      arc,
      input.classEdition,
      input.bookMetaMap,
      input.supersededArchetypeKeys,
      policy,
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
    const provenance = classifyClassChildProvenance(
      af,
      input.classEdition,
      input.bookMetaMap,
      undefined,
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
