// Spheres Wiki edition-aware wiring over `@spheres-wiki/pf1e/lib/classFeatureRoutes`.
import type { FeatureAliasMap } from "@spheres-wiki/pf1e/lib/classAttachments";
import {
  buildPf1eArchetypeFeatureStaticPaths,
  buildPf1eClassFeatureStaticPaths,
  type ClassFeatureEditionHooks,
  type Pf1eArchetypeFeaturePageProps,
  type Pf1eClassFeaturePageProps,
} from "@spheres-wiki/pf1e/lib/classFeatureRoutes";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import {
  ARCHETYPE_FEATURE_PAIRING,
  buildEditionInfo,
  CLASS_FEATURE_PAIRING,
  type EditionInfo,
  editionCacheKey,
  getEditionInfo,
  supersededByPolishedChecker,
} from "@/spheres/lib/editionCounterparts";
import type {
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  TagEntry,
} from "@/spheres/types";

/** Base class features renamed between editions of the same Spheres class. */
export const SPHERES_CROSS_EDITION_FEATURE_ALIASES: FeatureAliasMap = {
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

export type ClassFeaturePageProps = Pf1eClassFeaturePageProps<
  EditionInfo,
  ClassFeatureEntry,
  ClassEntry,
  BookMeta,
  TagEntry
>;

export type ArchetypeFeaturePageProps = Pf1eArchetypeFeaturePageProps<
  EditionInfo,
  ArchetypeFeatureEntry,
  ClassEntry,
  ArchetypeEntry,
  BookMeta,
  TagEntry
>;

const SPHERES_CLASS_FEATURE_EDITION_HOOKS: ClassFeatureEditionHooks<
  EditionInfo,
  BookMeta,
  ClassFeatureEntry,
  ArchetypeFeatureEntry
> = {
  buildClassFeatureEdition(features, bookMetaMap) {
    const editions = buildEditionInfo(
      features,
      bookMetaMap,
      CLASS_FEATURE_PAIRING,
    );
    const isSuperseded = supersededByPolishedChecker(
      features,
      bookMetaMap,
      CLASS_FEATURE_PAIRING.scopeOf,
    );
    return {
      getEdition: (f) => getEditionInfo(editions, f),
      isSuperseded: (f) => isSuperseded(f),
    };
  },
  buildArchetypeFeatureEdition(records, bookMetaMap) {
    const editions = buildEditionInfo(
      records,
      bookMetaMap,
      ARCHETYPE_FEATURE_PAIRING,
    );
    const isSuperseded = supersededByPolishedChecker(
      records,
      bookMetaMap,
      ARCHETYPE_FEATURE_PAIRING.scopeOf,
    );
    return {
      getEdition: (r) => getEditionInfo(editions, r),
      isSuperseded: (r) => isSuperseded(r),
    };
  },
  cacheKey: (collEntry, edition) =>
    editionCacheKey(collEntry, edition?.counterparts),
};

export function buildClassFeatureStaticPaths(
  sources: Omit<
    Parameters<
      typeof buildPf1eClassFeatureStaticPaths<
        EditionInfo,
        ClassEntry,
        ClassFeatureEntry,
        ClassTraitEntry,
        BookMeta,
        TagEntry
      >
    >[0],
    "entryPolicy" | "editionHooks" | "featureAliases"
  >,
) {
  return buildPf1eClassFeatureStaticPaths<
    EditionInfo,
    ClassEntry,
    ClassFeatureEntry,
    ClassTraitEntry,
    BookMeta,
    TagEntry
  >({
    ...sources,
    entryPolicy: spheresEntryPolicy,
    featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    editionHooks: SPHERES_CLASS_FEATURE_EDITION_HOOKS,
  });
}

export function buildArchetypeFeatureStaticPaths(
  sources: Omit<
    Parameters<
      typeof buildPf1eArchetypeFeatureStaticPaths<
        EditionInfo,
        ClassEntry,
        ClassFeatureEntry,
        ArchetypeEntry,
        ArchetypeFeatureEntry,
        BookMeta,
        TagEntry
      >
    >[0],
    "editionHooks"
  >,
  systemLabelOf: (system: string) => string,
) {
  return buildPf1eArchetypeFeatureStaticPaths<
    EditionInfo,
    ClassEntry,
    ClassFeatureEntry,
    ArchetypeEntry,
    ArchetypeFeatureEntry,
    BookMeta,
    TagEntry
  >(
    {
      ...sources,
      editionHooks: SPHERES_CLASS_FEATURE_EDITION_HOOKS,
    },
    systemLabelOf,
  );
}
