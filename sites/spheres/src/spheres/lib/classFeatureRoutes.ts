// Spheres Wiki edition-aware wiring over `@spheres-wiki/pf1e/lib/classFeatureRoutes`.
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
  TagEntry,
} from "@/spheres/types";

export interface ClassFeaturePageProps
  extends Omit<
    Pf1eClassFeaturePageProps<EditionInfo>,
    "feature" | "cls" | "sourceBook" | "tagMap" | "bookMetaMap"
  > {
  feature: ClassFeatureEntry;
  cls: ClassEntry;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}

export interface ArchetypeFeaturePageProps
  extends Omit<
    Pf1eArchetypeFeaturePageProps<EditionInfo>,
    "feature" | "cls" | "archetype" | "sourceBook" | "tagMap" | "bookMetaMap"
  > {
  feature: ArchetypeFeatureEntry;
  cls: ClassEntry;
  archetype?: ArchetypeEntry;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}

const SPHERES_CLASS_FEATURE_EDITION_HOOKS: ClassFeatureEditionHooks<EditionInfo> =
  {
    buildClassFeatureEdition(features, bookMetaMap) {
      const books = bookMetaMap as ReadonlyMap<string, BookMeta>;
      const editions = buildEditionInfo(
        features as any,
        books,
        CLASS_FEATURE_PAIRING,
      );
      const isSuperseded = supersededByPolishedChecker(
        features as any,
        books,
        CLASS_FEATURE_PAIRING.scopeOf,
      );
      return {
        getEdition: (f) => getEditionInfo(editions, f as any),
        isSuperseded: (f) => isSuperseded(f as any),
      };
    },
    buildArchetypeFeatureEdition(records, bookMetaMap) {
      const books = bookMetaMap as ReadonlyMap<string, BookMeta>;
      const editions = buildEditionInfo(
        records as any,
        books,
        ARCHETYPE_FEATURE_PAIRING,
      );
      const isSuperseded = supersededByPolishedChecker(
        records as any,
        books,
        ARCHETYPE_FEATURE_PAIRING.scopeOf,
      );
      return {
        getEdition: (r) => getEditionInfo(editions, r as any),
        isSuperseded: (r) => isSuperseded(r as any),
      };
    },
    cacheKey: (collEntry, edition) =>
      editionCacheKey(collEntry, edition?.counterparts),
  };

export function buildClassFeatureStaticPaths(
  sources: Omit<
    Parameters<typeof buildPf1eClassFeatureStaticPaths<EditionInfo>>[0],
    "entryPolicy" | "editionHooks"
  >,
) {
  return buildPf1eClassFeatureStaticPaths<EditionInfo>({
    ...sources,
    entryPolicy: spheresEntryPolicy,
    editionHooks: SPHERES_CLASS_FEATURE_EDITION_HOOKS,
  }) as Array<{
    params: { system: string; class: string; feature: string };
    props: ClassFeaturePageProps;
  }>;
}

export function buildArchetypeFeatureStaticPaths(
  sources: Omit<
    Parameters<typeof buildPf1eArchetypeFeatureStaticPaths<EditionInfo>>[0],
    "editionHooks"
  >,
  systemLabelOf: (system: string) => string,
) {
  return buildPf1eArchetypeFeatureStaticPaths<EditionInfo>(
    {
      ...sources,
      editionHooks: SPHERES_CLASS_FEATURE_EDITION_HOOKS,
    },
    systemLabelOf,
  ) as Array<{
    params: {
      system: string;
      class: string;
      archetype: string;
      feature: string;
    };
    props: ArchetypeFeaturePageProps;
  }>;
}
