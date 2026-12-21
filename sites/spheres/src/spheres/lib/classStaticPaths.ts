import { buildPf1eClassStaticPaths } from "@spheres-wiki/pf1e/lib/classPageRoutes";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { resolveEntryStore } from "@/spheres/entryStore";
import { SPHERES_CROSS_EDITION_FEATURE_ALIASES } from "@/spheres/lib/classFeatureRoutes";
import {
  ARCHETYPE_PAIRING,
  buildEditionInfo,
  CLASS_PAIRING,
  CLASS_TRAIT_PAIRING,
  type EditionInfo,
  editionCacheKey,
  getEditionInfo,
  supersededByPolishedChecker,
  supersededKeysByPolished,
} from "@/spheres/lib/editionCounterparts";
import type {
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  ArticleEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  TagEntry,
} from "@/spheres/types";

export async function buildSpheresClassStaticPaths() {
  const store = await resolveEntryStore();

  return buildPf1eClassStaticPaths<
    EditionInfo,
    ClassEntry,
    ClassFeatureEntry,
    ClassTraitEntry,
    ArchetypeEntry,
    ArchetypeFeatureEntry,
    BookMeta,
    TagEntry
  >({
    classMap: store.of<ClassEntry>("class"),
    classFeatureMap: store.of<ClassFeatureEntry>("class-feature"),
    classTraitMap: store.of<ClassTraitEntry>("class-trait"),
    archetypeMap: store.of<ArchetypeEntry>("archetype"),
    archetypeFeatureMap: store.of<ArchetypeFeatureEntry>("archetype-feature"),
    articleMap: store.of<ArticleEntry>("article"),
    bookMetaMap: store.books,
    tagMap: store.tags,
    entryPatchSourceBooks: store.entryPatchSourceBooks,
    allCollEntries: store.rawEntries,
    entryPolicy: spheresEntryPolicy,
    featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    editionHooks: {
      buildClassEdition(classes, bookMetaMap) {
        const editions = buildEditionInfo(classes, bookMetaMap, CLASS_PAIRING);
        const isSuperseded = supersededByPolishedChecker(classes, bookMetaMap);
        return {
          getEdition: (cls) => getEditionInfo(editions, cls),
          isSuperseded: (cls) => isSuperseded(cls),
        };
      },
      getSupersededTraitIds: (traits, bookMetaMap) =>
        supersededKeysByPolished(
          traits,
          bookMetaMap,
          CLASS_TRAIT_PAIRING.scopeOf,
        ),
      getSupersededArchetypeIds: (archetypes, bookMetaMap) =>
        supersededKeysByPolished(
          archetypes,
          bookMetaMap,
          ARCHETYPE_PAIRING.scopeOf,
        ),
      cacheKey: (collEntry, edition) =>
        editionCacheKey(collEntry, edition?.counterparts),
    },
  });
}
