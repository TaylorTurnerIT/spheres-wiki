import type {
  CoreBookMeta as BookMeta,
  CoreTagEntry as TagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import {
  buildSystemIdIndex,
  getSystemPaths,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import { getCanonicalFeatCategory } from "@/pf1e/lib/featCategories";
import type {
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
  Pf1eFeatEntry as FeatEntry,
  Pf1eMagicItemEntry as MagicItemEntry,
} from "@/pf1e/types";

interface EntryDetailEditionHooks<TEntry, TEdition = unknown> {
  buildEdition?: (
    entries: readonly TEntry[],
    allEntries: readonly TEntry[],
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => {
    getEdition: (entry: TEntry) => TEdition | undefined;
    isSuperseded: (entry: TEntry) => boolean;
  };
  cacheKey?: (
    collEntry: any,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

export interface Pf1eClassTraitPageProps<TEdition = unknown> {
  trait: ClassTraitEntry;
  cls: ClassEntry;
  featureId?: string;
  featureName?: string;
  collEntry: any;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
}

interface ClassTraitStaticSources<TEdition = unknown> {
  classTraitMap: ReadonlyMap<string, ClassTraitEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  editionHooks?: EntryDetailEditionHooks<ClassTraitEntry, TEdition>;
}

/** Build static route definitions for all standalone class-trait detail pages. */
export function buildPf1eClassTraitStaticPaths<TEdition = unknown>(
  sources: ClassTraitStaticSources<TEdition>,
) {
  const {
    classTraitMap,
    classFeatureMap,
    classMap,
    bookMetaMap,
    tagMap,
    entryPatchSourceBooks,
    allCollEntries,
    editionHooks,
  } = sources;

  const classIndex = buildSystemIdIndex(classMap.values());
  const featureIndex = buildSystemIdIndex(classFeatureMap.values());
  const allTraits = [...classTraitMap.values()];
  const routable = getSystemPaths().flatMap(({ params: { system } }) =>
    allTraits
      .filter((trait) => trait.system === system)
      .flatMap((trait) => {
        const cls = classIndex.get(systemIdKey(system, trait.className ?? ""));
        return cls ? [{ trait, cls }] : [];
      }),
  );

  const editionApi = editionHooks?.buildEdition?.(
    routable.map(({ trait }) => trait),
    allTraits,
    bookMetaMap,
  );

  const resolveParentFeature = (
    trait: ClassTraitEntry,
    cls: ClassEntry,
  ): { featureId?: string; featureName?: string } => {
    const matched = featureIndex.get(
      systemIdKey(trait.system, trait.featureId),
    );
    if (!matched || matched.className !== cls.id) return {};
    return { featureId: matched.id, featureName: matched.name };
  };

  return routable.map(({ trait, cls }) => {
    const entryKey = contentEntryKey("class-trait", trait.system, trait.id);
    const collEntry = allCollEntries.get(entryKey);
    const edition = editionApi?.getEdition(trait);
    return {
      params: { system: trait.system, class: cls.id, trait: trait.id },
      props: {
        trait,
        cls,
        ...resolveParentFeature(trait, cls),
        collEntry,
        sourceBook: bookMetaMap.get(trait.sourceBook),
        tagMap,
        bookMetaMap,
        edition,
        supersededByPolished: editionApi?.isSuperseded(trait) ?? false,
        patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
      } satisfies Pf1eClassTraitPageProps<TEdition>,
      ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
    };
  });
}

export interface Pf1eFeatPageProps<TEdition = unknown, TGroup = unknown> {
  feat: FeatEntry;
  category: string;
  group?: TGroup;
  collEntry: any;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
}

interface FeatStaticSources<TEdition = unknown, TGroup = unknown> {
  featMap: ReadonlyMap<string, FeatEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  resolveGroup?: (feat: FeatEntry) => TGroup | undefined;
  editionHooks?: EntryDetailEditionHooks<FeatEntry, TEdition>;
}

/** Build static route definitions for all PF1e/Spheres feat detail pages. */
export function buildPf1eFeatStaticPaths<TEdition = unknown, TGroup = unknown>(
  sources: FeatStaticSources<TEdition, TGroup>,
) {
  const {
    featMap,
    bookMetaMap,
    tagMap,
    entryPatchSourceBooks,
    allCollEntries,
    resolveGroup,
    editionHooks,
  } = sources;

  const allFeats = [...featMap.values()];
  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const featsBySystem = new Map<string, FeatEntry[]>();
  for (const feat of allFeats) {
    if (!validSystems.has(feat.system)) continue;
    const list = featsBySystem.get(feat.system) ?? [];
    list.push(feat);
    featsBySystem.set(feat.system, list);
  }

  const editionApi = editionHooks?.buildEdition?.(
    allFeats,
    allFeats,
    bookMetaMap,
  );

  const paths = [];
  for (const system of validSystems) {
    for (const feat of featsBySystem.get(system) ?? []) {
      const category = getCanonicalFeatCategory(feat, tagMap);
      const entryKey = contentEntryKey("feat", feat.system, feat.id);
      const collEntry = allCollEntries.get(entryKey);
      const edition = editionApi?.getEdition(feat);
      paths.push({
        params: { system, category, feat: feat.id },
        props: {
          feat,
          category,
          group: resolveGroup?.(feat),
          collEntry,
          sourceBook: bookMetaMap.get(feat.sourceBook),
          tagMap,
          bookMetaMap,
          edition,
          supersededByPolished: editionApi?.isSuperseded(feat) ?? false,
          patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
        } satisfies Pf1eFeatPageProps<TEdition, TGroup>,
        ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
      });
    }
  }
  return paths;
}

export interface Pf1eMagicItemPageProps<TEdition = unknown> {
  item: MagicItemEntry;
  edition?: TEdition;
  supersededByPolished: boolean;
  rulesHref?: string;
  collEntry: any;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  patchBooks: readonly string[];
}

interface MagicItemStaticSources<TEdition = unknown> {
  magicItemMap: ReadonlyMap<string, MagicItemEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  getCategory?: (item: MagicItemEntry) => string;
  resolveRulesHref?: (item: MagicItemEntry) => string | undefined;
  editionHooks?: EntryDetailEditionHooks<MagicItemEntry, TEdition>;
}

/** Build static route definitions for all PF1e/Spheres magic item detail pages. */
export function buildPf1eMagicItemStaticPaths<TEdition = unknown>(
  sources: MagicItemStaticSources<TEdition>,
) {
  const {
    magicItemMap,
    bookMetaMap,
    tagMap,
    entryPatchSourceBooks,
    allCollEntries,
    getCategory = (item) => item.category || "marvelous-item",
    resolveRulesHref,
    editionHooks,
  } = sources;

  const items = [...magicItemMap.values()];
  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const editionApi = editionHooks?.buildEdition?.(items, items, bookMetaMap);

  return items
    .filter((item) => validSystems.has(item.system))
    .map((item) => {
      const entryKey = contentEntryKey("magic-item", item.system, item.id);
      const collEntry = allCollEntries.get(entryKey);
      const edition = editionApi?.getEdition(item);
      return {
        params: {
          system: item.system,
          category: getCategory(item),
          item: item.id,
        },
        props: {
          item,
          edition,
          supersededByPolished: editionApi?.isSuperseded(item) ?? false,
          rulesHref: resolveRulesHref?.(item),
          collEntry,
          tagMap,
          bookMetaMap,
          patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
        } satisfies Pf1eMagicItemPageProps<TEdition>,
        ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
      };
    });
}
