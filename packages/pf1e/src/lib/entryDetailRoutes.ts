import type {
  CoreBookMeta as BookMeta,
  RawCollectionEntry,
  CoreTagEntry as TagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import {
  buildSystemIdIndex,
  getSystemPaths,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import type {
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
  Pf1eFeatEntry as FeatEntry,
  Pf1eMagicItemEntry as MagicItemEntry,
} from "../types";
import { getCanonicalFeatCategory } from "./featCategories";

interface EntryDetailEditionHooks<
  TEntry,
  TEdition = unknown,
  TBook extends BookMeta = BookMeta,
> {
  buildEdition?: (
    entries: readonly TEntry[],
    allEntries: readonly TEntry[],
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => {
    getEdition: (entry: TEntry) => TEdition | undefined;
    isSuperseded: (entry: TEntry) => boolean;
  };
  cacheKey?: (
    collEntry: RawCollectionEntry | undefined,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

export interface Pf1eClassTraitPageProps<
  TEdition = unknown,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TClass extends ClassEntry = ClassEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  trait: TTrait;
  cls: TClass;
  featureId?: string;
  featureName?: string;
  collEntry: RawCollectionEntry | undefined;
  sourceBook: TBook | undefined;
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
}

interface ClassTraitStaticSources<
  TEdition = unknown,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TClass extends ClassEntry = ClassEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  classTraitMap: ReadonlyMap<string, TTrait>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  classMap: ReadonlyMap<string, TClass>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  editionHooks?: EntryDetailEditionHooks<TTrait, TEdition, TBook>;
}

/** Build static route definitions for all standalone class-trait detail pages. */
export function buildPf1eClassTraitStaticPaths<
  TEdition = unknown,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TClass extends ClassEntry = ClassEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(sources: ClassTraitStaticSources<TEdition, TTrait, TClass, TBook, TTag>) {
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
  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const allTraits = [...classTraitMap.values()];

  const traitsBySystem = new Map<string, TTrait[]>();
  for (const trait of allTraits) {
    if (!validSystems.has(trait.system)) continue;
    const list = traitsBySystem.get(trait.system);
    if (list) list.push(trait);
    else traitsBySystem.set(trait.system, [trait]);
  }

  const routable: { trait: TTrait; cls: TClass }[] = [];
  for (const system of validSystems) {
    for (const trait of traitsBySystem.get(system) ?? []) {
      const cls = classIndex.get(systemIdKey(system, trait.className ?? ""));
      if (cls) routable.push({ trait, cls });
    }
  }

  const editionApi = editionHooks?.buildEdition?.(
    routable.map(({ trait }) => trait),
    allTraits,
    bookMetaMap,
  );

  const resolveParentFeature = (
    trait: TTrait,
    cls: TClass,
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
      } satisfies Pf1eClassTraitPageProps<
        TEdition,
        TTrait,
        TClass,
        TBook,
        TTag
      >,
      ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
    };
  });
}

export interface Pf1eFeatPageProps<
  TEdition = unknown,
  TGroup = unknown,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  feat: TFeat;
  category: string;
  group?: TGroup;
  collEntry: RawCollectionEntry | undefined;
  sourceBook: TBook | undefined;
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
}

interface FeatStaticSources<
  TEdition = unknown,
  TGroup = unknown,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  featMap: ReadonlyMap<string, TFeat>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  resolveGroup?: (feat: TFeat) => TGroup | undefined;
  editionHooks?: EntryDetailEditionHooks<TFeat, TEdition, TBook>;
}

/** Build static route definitions for all PF1e/Spheres feat detail pages. */
export function buildPf1eFeatStaticPaths<
  TEdition = unknown,
  TGroup = unknown,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(sources: FeatStaticSources<TEdition, TGroup, TFeat, TBook, TTag>) {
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
  const featsBySystem = new Map<string, TFeat[]>();
  for (const feat of allFeats) {
    if (!validSystems.has(feat.system)) continue;
    const list = featsBySystem.get(feat.system);
    if (list) list.push(feat);
    else featsBySystem.set(feat.system, [feat]);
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
        } satisfies Pf1eFeatPageProps<TEdition, TGroup, TFeat, TBook, TTag>,
        ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
      });
    }
  }
  return paths;
}

export interface Pf1eMagicItemPageProps<
  TEdition = unknown,
  TItem extends MagicItemEntry = MagicItemEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  item: TItem;
  edition?: TEdition;
  supersededByPolished: boolean;
  rulesHref?: string;
  collEntry: RawCollectionEntry | undefined;
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  patchBooks: readonly string[];
}

interface MagicItemStaticSources<
  TEdition = unknown,
  TItem extends MagicItemEntry = MagicItemEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  magicItemMap: ReadonlyMap<string, TItem>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  getCategory?: (item: TItem) => string;
  resolveRulesHref?: (item: TItem) => string | undefined;
  editionHooks?: EntryDetailEditionHooks<TItem, TEdition, TBook>;
}

/** Build static route definitions for all PF1e/Spheres magic item detail pages. */
export function buildPf1eMagicItemStaticPaths<
  TEdition = unknown,
  TItem extends MagicItemEntry = MagicItemEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(sources: MagicItemStaticSources<TEdition, TItem, TBook, TTag>) {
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
        } satisfies Pf1eMagicItemPageProps<TEdition, TItem, TBook, TTag>,
        ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
      };
    });
}
