import { resolveEffectivePowerEdition } from "@/lib/contentPreferences";
import { compareByLevel } from "@/lib/levelLabel";
import type {
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  PowerEdition,
} from "@/lib/types";

const ACF_ARCHETYPE_SUFFIX = "-alternate-class-features";

export interface ClassAttachmentSources {
  classTraits: readonly ClassTraitEntry[];
  archetypes: readonly ArchetypeEntry[];
  archetypeFeatures: readonly ArchetypeFeatureEntry[];
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}

export interface ResolvedClassAttachments {
  /** Native traits plus attached editionless traits (featureId mapped; className preserved). */
  traits: ClassTraitEntry[];
  /** Native archetypes plus attached editionless archetypes (className preserved). */
  archetypes: ArchetypeEntry[];
  /** Native ACFs plus attached editionless ACFs (replaces/alters mapped). */
  acfFeatures: ArchetypeFeatureEntry[];
  /** Archetype features for `archetypes` and `acfFeatures`, sorted by level. */
  archetypeFeatures: ArchetypeFeatureEntry[];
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

function canonicalIdOf(entry: { id: string; canonicalId?: string }): string {
  return entry.canonicalId ?? entry.id;
}

function acfArchetypeId(classId: string): string {
  return `${classId}${ACF_ARCHETYPE_SUFFIX}`;
}

function sharedCanonicalClassId(cls: ClassEntry): string | undefined {
  if (cls.system !== "power") return undefined;
  if (!cls.canonicalId || cls.canonicalId === cls.id) return undefined;
  return cls.canonicalId;
}

function isEditionlessPowerEntry(
  entry: { sourceBook: string; edition?: PowerEdition; system: string },
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): boolean {
  return (
    resolveEffectivePowerEdition(
      bookMetaMap.get(entry.sourceBook),
      entry.edition,
      entry.system,
    ) === undefined
  );
}

function buildFeatureIdByCanonical(
  featureEntries: readonly ClassFeatureEntry[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const feature of featureEntries) {
    map.set(canonicalIdOf(feature), feature.id);
  }
  return map;
}

function remapFeatureIds(
  ids: readonly string[] | undefined,
  featureIdByCanonical: ReadonlyMap<string, string>,
): string[] | undefined {
  if (!ids) return undefined;
  return ids.map((id) => featureIdByCanonical.get(id) ?? id);
}

function remapArchetypeFeature(
  feature: ArchetypeFeatureEntry,
  featureIdByCanonical: ReadonlyMap<string, string>,
): ArchetypeFeatureEntry {
  const replaces = remapFeatureIds(feature.replaces, featureIdByCanonical);
  const alters = remapFeatureIds(feature.alters, featureIdByCanonical);
  return {
    ...feature,
    ...(replaces !== undefined ? { replaces } : {}),
    ...(alters !== undefined ? { alters } : {}),
  };
}

function collectClassTraits(
  cls: ClassEntry,
  sharedClassId: string | undefined,
  featureIdByCanonical: ReadonlyMap<string, string>,
  sources: ClassAttachmentSources,
): ClassTraitEntry[] {
  const traits = sources.classTraits;
  const ownTraits = traits.filter(
    (trait) => trait.system === cls.system && trait.className === cls.id,
  );
  if (!sharedClassId) {
    return ownTraits.sort((a, b) => a.name.localeCompare(b.name));
  }

  const ownCanonicalIds = new Set(ownTraits.map(canonicalIdOf));
  const attachedTraits: ClassTraitEntry[] = [];
  for (const trait of traits) {
    if (trait.system !== cls.system || trait.className !== sharedClassId) {
      continue;
    }
    if (!isEditionlessPowerEntry(trait, sources.bookMetaMap)) continue;
    if (ownCanonicalIds.has(canonicalIdOf(trait))) continue;
    const targetFeatureId = featureIdByCanonical.get(trait.featureId);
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
    if (arc.system !== cls.system || arc.className !== sharedClassId) continue;
    if (!isEditionlessPowerEntry(arc, sources.bookMetaMap)) continue;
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
  featureIdByCanonical: ReadonlyMap<string, string>,
  allArchetypeFeatures: readonly ArchetypeFeatureEntry[],
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): ArchetypeFeatureEntry[] {
  const ownAcfTarget = acfArchetypeId(cls.id);
  const ownAcfs = allArchetypeFeatures.filter(
    (feature) =>
      feature.system === cls.system &&
      feature.isAlternateClassFeature === true &&
      feature.archetypeId === ownAcfTarget,
  );
  if (!sharedClassId) return ownAcfs;

  const sharedAcfTarget = acfArchetypeId(sharedClassId);
  const ownCanonicalIds = new Set(ownAcfs.map(canonicalIdOf));
  const attachedAcfs: ArchetypeFeatureEntry[] = [];
  for (const feature of allArchetypeFeatures) {
    if (
      feature.system !== cls.system ||
      feature.isAlternateClassFeature !== true ||
      feature.archetypeId !== sharedAcfTarget
    ) {
      continue;
    }
    if (!isEditionlessPowerEntry(feature, bookMetaMap)) continue;
    if (ownCanonicalIds.has(canonicalIdOf(feature))) continue;
    attachedAcfs.push(remapArchetypeFeature(feature, featureIdByCanonical));
  }

  return [...ownAcfs, ...attachedAcfs];
}

function collectArchetypeFeaturesForClass(
  cls: ClassEntry,
  ownArchetypeIds: ReadonlySet<string>,
  attachedArchetypeIds: ReadonlySet<string>,
  acfFeatures: readonly ArchetypeFeatureEntry[],
  featureIdByCanonical: ReadonlyMap<string, string>,
  allArchetypeFeatures: readonly ArchetypeFeatureEntry[],
): ArchetypeFeatureEntry[] {
  const features: ArchetypeFeatureEntry[] = [...acfFeatures];
  for (const feature of allArchetypeFeatures) {
    if (feature.system !== cls.system || feature.isAlternateClassFeature) {
      continue;
    }
    if (ownArchetypeIds.has(feature.archetypeId)) {
      features.push(feature);
    } else if (attachedArchetypeIds.has(feature.archetypeId)) {
      features.push(remapArchetypeFeature(feature, featureIdByCanonical));
    }
  }
  return features.sort(compareByLevel);
}

/**
 * Resolve all class traits, archetypes, ACFs, and archetype features for a
 * class page. Suffixed Power classes (such as `armorist-sop` or `wraith-tw`)
 * inherit editionless handbook attachments targeting `cls.canonicalId` unless
 * overridden by an edition-specific entry with the same canonical ID.
 */
export function resolveClassAttachments(
  cls: ClassEntry,
  featureEntries: readonly ClassFeatureEntry[],
  sources: ClassAttachmentSources,
): ResolvedClassAttachments {
  const sharedClassId = sharedCanonicalClassId(cls);
  const featureIdByCanonical = buildFeatureIdByCanonical(featureEntries);
  const traits = collectClassTraits(
    cls,
    sharedClassId,
    featureIdByCanonical,
    sources,
  );
  const { archetypes, ownIds, attachedIds } = collectClassArchetypes(
    cls,
    sharedClassId,
    sources,
  );
  const allArchetypeFeatures = sources.archetypeFeatures;
  const acfFeatures = collectClassAcfFeatures(
    cls,
    sharedClassId,
    featureIdByCanonical,
    allArchetypeFeatures,
    sources.bookMetaMap,
  );
  const archetypeFeatures = collectArchetypeFeaturesForClass(
    cls,
    ownIds,
    attachedIds,
    acfFeatures,
    featureIdByCanonical,
    allArchetypeFeatures,
  );

  return { traits, archetypes, acfFeatures, archetypeFeatures };
}
