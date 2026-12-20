import { buildPf1eClassStaticPaths } from "@spheres-wiki/pf1e/lib/classPageRoutes";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { resolveEntryStore } from "@/spheres/entryStore";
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
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
} from "@/spheres/types";

export async function buildSpheresClassStaticPaths() {
  const store = await resolveEntryStore();

  return buildPf1eClassStaticPaths<EditionInfo>({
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
    editionHooks: {
      buildClassEdition(classes, bookMetaMap) {
        const editions = buildEditionInfo(
          classes as Iterable<ClassEntry>,
          bookMetaMap as any,
          CLASS_PAIRING,
        );
        const isSuperseded = supersededByPolishedChecker(
          classes as Iterable<ClassEntry>,
          bookMetaMap as any,
        );
        return {
          getEdition: (cls) => getEditionInfo(editions, cls),
          isSuperseded: (cls) => isSuperseded(cls as ClassEntry),
        };
      },
      getSupersededTraitIds: (traits, bookMetaMap) =>
        supersededKeysByPolished(
          traits as readonly ClassTraitEntry[],
          bookMetaMap as any,
          CLASS_TRAIT_PAIRING.scopeOf,
        ),
      getSupersededArchetypeIds: (archetypes, bookMetaMap) =>
        supersededKeysByPolished(
          archetypes as readonly ArchetypeEntry[],
          bookMetaMap as any,
          ARCHETYPE_PAIRING.scopeOf,
        ),
      cacheKey: (collEntry, edition) =>
        editionCacheKey(collEntry, edition?.counterparts),
    },
  });
}
