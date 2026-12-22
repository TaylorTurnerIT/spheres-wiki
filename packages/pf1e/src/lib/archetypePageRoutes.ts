import type {
  CoreBookMeta as BookMeta,
  RawCollectionEntry,
  CoreTagEntry as TagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import type { WikiSystemConfig } from "@spheres-wiki/core/contracts/wikiConfig";
import { resolvePatchBookTitles } from "@spheres-wiki/core/lib/bookCuration";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { compareByLevel, ordinal } from "@spheres-wiki/core/lib/levelLabel";
import { compactProvenance } from "@spheres-wiki/core/lib/preferencesUi";
import {
  buildSystemIdIndex,
  getSystemPaths,
  getSystemSearchFilter,
  resolveSystem,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import { buildCoreOrderedTagIds } from "@spheres-wiki/core/lib/tags";
import { url as defaultUrl } from "@spheres-wiki/core/lib/url";
import type { TocGroup, TocItem } from "@spheres-wiki/core/types";
import { getPf1eEntryAutoTags } from "../plugins/pf1ePlugin";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
  Pf1eFeatEntry as FeatEntry,
  Pf1eContentComponent,
} from "../types";
import {
  buildArchetypeFeatureMetadata,
  buildClassFeatureLookups,
  type ClassFeatureLookup,
  lookupForClass,
} from "./archetypeFeatureMeta";
import {
  archetypeFeatureDetailPath,
  classTraitDetailPath,
} from "./classAttachments";
import { getFeatUrl } from "./featCategories";
import {
  classifyChildProvenance,
  collectCollEntriesById,
  resolveEntryEdition,
} from "./pf1eEntryHelpers";

const DEFAULT_ASSOCIATED_TRAITS_LABEL = "Associated Traits";

interface ArchetypePageEditionHooks<
  TEdition = unknown,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
> {
  buildArchetypeEdition?: (
    routableArchetypes: readonly TArchetype[],
    allArchetypes: Iterable<TArchetype>,
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => {
    getEdition: (archetype: TArchetype) => TEdition | undefined;
    isSuperseded: (archetype: TArchetype) => boolean;
  };
  getSupersededTraitIds?: (
    traits: Iterable<TTrait>,
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => Set<string>;
  getSupersededFeatIds?: (
    feats: Iterable<TFeat>,
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => Set<string>;
  cacheKey?: (
    collEntry: { digest?: string } | undefined,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

export interface Pf1eArchetypePageProps<
  TEdition = unknown,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TClass extends ClassEntry = ClassEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  archetype: TArchetype;
  archetypeCollEntry: RawCollectionEntry | undefined;
  cls: TClass;
  baseFeatureLookup: ClassFeatureLookup;
  compatiblePartners: { id: string; name: string; href: string }[];
  features: TArchetypeFeature[];
  featureCollEntries: Map<string, RawCollectionEntry>;
  associatedTraits: TTrait[];
  associatedTraitsColl: Map<string, RawCollectionEntry>;
  associatedFeats: TFeat[];
  associatedFeatsColl: Map<string, RawCollectionEntry>;
  sourceBook: TBook | undefined;
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  patchBooks: readonly string[];
  edition?: TEdition;
  /** Polished reworks replace this archetype, its traits, or its feats */
  superseded: { archetype: boolean; traits: Set<string>; feats: Set<string> };
}

interface ArchetypeStaticSources<
  TEdition = unknown,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TClass extends ClassEntry = ClassEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  classMap: ReadonlyMap<string, TClass>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  archetypeMap: ReadonlyMap<string, TArchetype>;
  archetypeFeatureMap: ReadonlyMap<string, TArchetypeFeature>;
  classTraitMap: ReadonlyMap<string, TTrait>;
  featMap: ReadonlyMap<string, TFeat>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  urlFn?: (path: string) => string;
  entryPolicy?: EntryPolicy;
  editionHooks?: ArchetypePageEditionHooks<
    TEdition,
    TArchetype,
    TTrait,
    TFeat,
    TBook
  >;
}

interface ArchetypeRenderHooks<
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  renderEntryContent: (
    collEntry: RawCollectionEntry | undefined,
  ) => Promise<Pf1eContentComponent>;
  renderEmbeddedBody: (
    collEntry: RawCollectionEntry | undefined,
    options: {
      edition?: string;
      system?: string;
      minHeadingDepth: number;
      headingIdPrefix?: string;
    },
  ) => Promise<{ Content: Pf1eContentComponent; bodyHtml?: string }>;
  entryPolicy?: EntryPolicy;
  canonicalClassIdOf?: (
    className: string,
    canonicalClassName?: string,
  ) => string;
  buildTagIds?: (
    entry: TArchetypeFeature | TTrait | TFeat,
    bookMetaMap: ReadonlyMap<string, TBook>,
    tagMap: ReadonlyMap<string, TTag>,
  ) => string[];
  /** Override the associated-traits section heading (defaults to "Associated Traits"). */
  associatedTraitsLabel?: string;
  urlFn?: (path: string) => string;
}

interface RenderedArchetypeFeatureCard {
  feature: ArchetypeFeatureEntry;
  Content: Pf1eContentComponent;
  bodyHtml?: string;
  href: string;
  sourceBookTitle: string | undefined;
  tagIds: string[];
  metadata: Record<string, string>;
}

interface RenderedAssociatedTraitCard {
  trait: ClassTraitEntry;
  Content: Pf1eContentComponent;
  bodyHtml?: string;
  href: string;
  sourceBookTitle: string | undefined;
  tagIds: string[];
  metadata: Record<string, string> | undefined;
  provenance: string | undefined;
}

interface RenderedAssociatedFeatCard {
  feat: FeatEntry;
  Content: Pf1eContentComponent;
  bodyHtml?: string;
  href: string;
  sourceBookTitle: string | undefined;
  tagIds: string[];
  provenance: string | undefined;
}

export interface Pf1eArchetypeRenderData {
  sysConfig: WikiSystemConfig;
  searchFilter: string;
  pageTitle: string;
  pageDescription: string;
  crumbs: { label: string; href?: string }[];
  ArchetypeContent: Pf1eContentComponent;
  archetypeProvenance: string | undefined;
  patchBookTitles: string[];
  browseClassArchetypesHref: string | undefined;
  associatedTraitsLabel: string;
  featureCards: RenderedArchetypeFeatureCard[];
  traitCards: RenderedAssociatedTraitCard[];
  featCards: RenderedAssociatedFeatCard[];
  tocOverview: TocItem;
  tocGroups: TocGroup[];
  outlineItems: Array<
    TocItem & { children?: Array<{ id: string; label: string }> }
  >;
  hasOutline: boolean;
}

function indexEntriesByCanonicalKey<
  T extends { id: string; canonicalId?: string; system: string },
>(entries: Iterable<T>): Map<string, T[]> {
  const index = new Map<string, T[]>();
  for (const entry of entries) {
    const key = systemIdKey(entry.system, entry.canonicalId ?? entry.id);
    const list = index.get(key);
    if (list) list.push(entry);
    else index.set(key, [entry]);
  }
  return index;
}

function collectAssociatedEntries<
  T extends {
    id: string;
    canonicalId?: string;
    name: string;
    system: string;
    sourceBook: string;
    edition?: string;
  },
>(
  requestedIds: readonly string[] | undefined,
  byCanonicalKey: ReadonlyMap<string, T[]>,
  system: string,
  archetypeEdition: string | undefined,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy,
): T[] {
  if (!requestedIds || requestedIds.length === 0) return [];
  const seen = new Set<string>();
  const matches: T[] = [];
  for (const requestedId of requestedIds) {
    const bucket = byCanonicalKey.get(systemIdKey(system, requestedId));
    if (!bucket) continue;
    for (const entry of bucket) {
      if (seen.has(entry.id)) continue;
      const entryEdition = resolveEntryEdition(entry, bookMetaMap, entryPolicy);
      const compatible =
        entryEdition === archetypeEdition ||
        entryEdition === undefined ||
        archetypeEdition === undefined;
      if (!compatible) continue;
      seen.add(entry.id);
      matches.push(entry);
    }
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name));
}

function resolveCompatiblePartners(
  archetype: ArchetypeEntry,
  cls: ClassEntry,
  system: string,
  archetypesByClass: ReadonlyMap<string, ArchetypeEntry[]>,
  urlFn: (path: string) => string,
): { id: string; name: string; href: string }[] {
  const classPeers =
    archetypesByClass.get(systemIdKey(system, cls.canonicalId ?? cls.id)) ?? [];
  const sameClass = classPeers.filter((a) => a.className === cls.id);
  return (archetype.compatibleWith ?? [])
    .map((partnerId) => {
      const match =
        sameClass.find((a) => a.id === partnerId) ??
        sameClass.find((a) => (a.canonicalId ?? a.id) === partnerId) ??
        classPeers.find((a) => (a.canonicalId ?? a.id) === partnerId);
      return match
        ? {
            id: match.id,
            name: match.name,
            href: urlFn(`/${system}/classes/${match.className}/${match.id}/`),
          }
        : null;
    })
    .filter((p): p is { id: string; name: string; href: string } => Boolean(p));
}

function buildSingleArchetypePath<
  TEdition,
  TArchetype extends ArchetypeEntry,
  TClass extends ClassEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry,
  TTrait extends ClassTraitEntry,
  TFeat extends FeatEntry,
  TBook extends BookMeta,
  TTag extends TagEntry,
>(
  archetype: TArchetype,
  cls: TClass,
  context: {
    featuresByArchetypeKey: ReadonlyMap<string, TArchetypeFeature[]>;
    traitsByCanonicalKey: ReadonlyMap<string, TTrait[]>;
    featsByCanonicalKey: ReadonlyMap<string, TFeat[]>;
    archetypesByClass: ReadonlyMap<string, TArchetype[]>;
    baseFeatureLookups: ReturnType<typeof buildClassFeatureLookups>;
    bookMetaMap: ReadonlyMap<string, TBook>;
    tagMap: ReadonlyMap<string, TTag>;
    entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
    allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
    urlFn: (path: string) => string;
    entryPolicy: EntryPolicy;
    editionApi:
      | {
          getEdition: (archetype: TArchetype) => TEdition | undefined;
          isSuperseded: (archetype: TArchetype) => boolean;
        }
      | undefined;
    supersededTraitIds: Set<string>;
    supersededFeatIds: Set<string>;
    cacheKeyFn?: ArchetypePageEditionHooks<
      TEdition,
      TArchetype,
      TTrait,
      TFeat,
      TBook
    >["cacheKey"];
  },
) {
  const { system } = archetype;
  const features = [
    ...(context.featuresByArchetypeKey.get(systemIdKey(system, archetype.id)) ??
      []),
  ].sort(compareByLevel);
  const featureCollEntries = collectCollEntriesById(
    features,
    "archetype-feature",
    context.allCollEntries,
  );

  const archetypeEdition = resolveEntryEdition(
    archetype,
    context.bookMetaMap,
    context.entryPolicy,
  );

  const associatedTraits = collectAssociatedEntries(
    archetype.associatedTraits,
    context.traitsByCanonicalKey,
    system,
    archetypeEdition,
    context.bookMetaMap,
    context.entryPolicy,
  );
  const associatedTraitsColl = collectCollEntriesById(
    associatedTraits,
    "class-trait",
    context.allCollEntries,
  );

  const associatedFeats = collectAssociatedEntries(
    archetype.associatedFeats,
    context.featsByCanonicalKey,
    system,
    archetypeEdition,
    context.bookMetaMap,
    context.entryPolicy,
  );
  const associatedFeatsColl = collectCollEntriesById(
    associatedFeats,
    "feat",
    context.allCollEntries,
  );

  const archetypeKey = contentEntryKey("archetype", system, archetype.id);
  const archetypeCollEntry = context.allCollEntries.get(archetypeKey);
  const digests = [
    archetypeCollEntry?.digest,
    ...features.map((f) => featureCollEntries.get(f.id)?.digest),
    ...associatedTraits.map((t) => associatedTraitsColl.get(t.id)?.digest),
    ...associatedFeats.map((f) => associatedFeatsColl.get(f.id)?.digest),
  ].filter(Boolean);
  const edition = context.editionApi?.getEdition(archetype);
  const cacheEntry = context.cacheKeyFn?.(
    digests.length > 0 ? { digest: digests.join(":") } : undefined,
    edition,
  );

  return {
    params: { system, class: cls.id, archetype: archetype.id },
    props: {
      archetype,
      archetypeCollEntry,
      cls,
      baseFeatureLookup: lookupForClass(context.baseFeatureLookups, cls),
      compatiblePartners: resolveCompatiblePartners(
        archetype,
        cls,
        system,
        context.archetypesByClass,
        context.urlFn,
      ),
      features,
      featureCollEntries,
      associatedTraits,
      associatedTraitsColl,
      associatedFeats,
      associatedFeatsColl,
      sourceBook: context.bookMetaMap.get(archetype.sourceBook),
      tagMap: context.tagMap,
      bookMetaMap: context.bookMetaMap,
      patchBooks: context.entryPatchSourceBooks.get(archetypeKey) ?? [],
      edition,
      superseded: {
        archetype: context.editionApi?.isSuperseded(archetype) ?? false,
        traits: context.supersededTraitIds,
        feats: context.supersededFeatIds,
      },
    } satisfies Pf1eArchetypePageProps<
      TEdition,
      TArchetype,
      TClass,
      TArchetypeFeature,
      TTrait,
      TFeat,
      TBook,
      TTag
    >,
    ...(cacheEntry ?? {}),
  };
}

function indexArchetypesForStaticPaths<TArchetype extends ArchetypeEntry>(
  archetypes: Iterable<TArchetype>,
  classIndex: ReadonlyMap<string, ClassEntry>,
  validSystems: ReadonlySet<string>,
) {
  const archetypesByClass = new Map<string, TArchetype[]>();
  const routableArchetypes: TArchetype[] = [];
  const archetypesBySystem = new Map<string, TArchetype[]>();

  for (const arc of archetypes) {
    const clsKey = systemIdKey(
      arc.system,
      arc.canonicalClassName ?? arc.className,
    );
    const byClass = archetypesByClass.get(clsKey);
    if (byClass) byClass.push(arc);
    else archetypesByClass.set(clsKey, [arc]);

    if (
      classIndex.has(systemIdKey(arc.system, arc.className)) ||
      classIndex.has(systemIdKey("pf1e", arc.className))
    ) {
      routableArchetypes.push(arc);
    }

    if (validSystems.has(arc.system)) {
      const bySystem = archetypesBySystem.get(arc.system);
      if (bySystem) bySystem.push(arc);
      else archetypesBySystem.set(arc.system, [arc]);
    }
  }

  return { archetypesByClass, routableArchetypes, archetypesBySystem };
}

function groupFeaturesByArchetype<TFeature extends ArchetypeFeatureEntry>(
  features: Iterable<TFeature>,
): Map<string, TFeature[]> {
  const grouped = new Map<string, TFeature[]>();
  for (const feature of features) {
    const key = systemIdKey(feature.system, feature.archetypeId);
    const list = grouped.get(key);
    if (list) list.push(feature);
    else grouped.set(key, [feature]);
  }
  return grouped;
}

/** Build static route definitions for all PF1e/Spheres archetype pages. */
export function buildPf1eArchetypeStaticPaths<
  TEdition = unknown,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TClass extends ClassEntry = ClassEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(
  sources: ArchetypeStaticSources<
    TEdition,
    TArchetype,
    TClass,
    TArchetypeFeature,
    TTrait,
    TFeat,
    TBook,
    TTag
  >,
) {
  const urlFn = sources.urlFn ?? defaultUrl;
  const entryPolicy = sources.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const classIndex = buildSystemIdIndex(sources.classMap.values());
  const baseFeatureLookups = buildClassFeatureLookups(
    sources.classFeatureMap.values(),
  );
  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const { archetypesByClass, routableArchetypes, archetypesBySystem } =
    indexArchetypesForStaticPaths(
      sources.archetypeMap.values(),
      classIndex,
      validSystems,
    );
  const featuresByArchetypeKey = groupFeaturesByArchetype(
    sources.archetypeFeatureMap.values(),
  );
  const traitsByCanonicalKey = indexEntriesByCanonicalKey(
    sources.classTraitMap.values(),
  );
  const featsByCanonicalKey = indexEntriesByCanonicalKey(
    sources.featMap.values(),
  );

  const editionApi = sources.editionHooks?.buildArchetypeEdition?.(
    routableArchetypes,
    sources.archetypeMap.values(),
    sources.bookMetaMap,
  );
  const supersededTraitIds =
    sources.editionHooks?.getSupersededTraitIds?.(
      sources.classTraitMap.values(),
      sources.bookMetaMap,
    ) ?? new Set<string>();
  const supersededFeatIds =
    sources.editionHooks?.getSupersededFeatIds?.(
      sources.featMap.values(),
      sources.bookMetaMap,
    ) ?? new Set<string>();

  const context = {
    featuresByArchetypeKey,
    traitsByCanonicalKey,
    featsByCanonicalKey,
    archetypesByClass,
    baseFeatureLookups,
    bookMetaMap: sources.bookMetaMap,
    tagMap: sources.tagMap,
    entryPatchSourceBooks: sources.entryPatchSourceBooks,
    allCollEntries: sources.allCollEntries,
    urlFn,
    entryPolicy,
    editionApi,
    supersededTraitIds,
    supersededFeatIds,
    cacheKeyFn: sources.editionHooks?.cacheKey,
  };

  return [...validSystems].flatMap((system) =>
    (archetypesBySystem.get(system) ?? []).flatMap((archetype) => {
      const cls =
        classIndex.get(systemIdKey(system, archetype.className)) ??
        classIndex.get(systemIdKey("pf1e", archetype.className));
      return cls ? [buildSingleArchetypePath(archetype, cls, context)] : [];
    }),
  );
}

function buildArchetypeTocData(
  features: readonly ArchetypeFeatureEntry[],
  traits: readonly ClassTraitEntry[],
  feats: readonly FeatEntry[],
  associatedTraitsLabel: string,
) {
  const tocOverview: TocItem = { id: "overview", label: "Overview" };
  const tocGroups: TocGroup[] = [];

  if (features.length > 0) {
    tocGroups.push({
      label: "Archetype Features",
      categories: features.map((feature) => {
        const minLevel = Array.isArray(feature.level)
          ? Math.min(...feature.level)
          : feature.level;
        return {
          id: feature.id,
          label: feature.name,
          meta: `${minLevel}${ordinal(minLevel)}`,
        };
      }),
    });
  }
  if (traits.length > 0) {
    tocGroups.push({
      label: associatedTraitsLabel,
      categories: traits.map((trait) => ({ id: trait.id, label: trait.name })),
    });
  }
  if (feats.length > 0) {
    tocGroups.push({
      label: "Associated Feats",
      categories: feats.map((feat) => ({ id: feat.id, label: feat.name })),
    });
  }

  const associatedSections = [
    {
      id: "associated-traits",
      label: associatedTraitsLabel,
      children: traits.map((trait) => ({ id: trait.id, label: trait.name })),
    },
    {
      id: "associated-feats",
      label: "Associated Feats",
      children: feats.map((feat) => ({ id: feat.id, label: feat.name })),
    },
  ].filter((section) => section.children.length > 0);

  const outlineItems = [
    tocOverview,
    ...features.map((feature) => ({ id: feature.id, label: feature.name })),
    ...associatedSections,
  ];
  return {
    tocOverview,
    tocGroups,
    outlineItems,
    hasOutline: outlineItems.length > 1,
  };
}

function defaultBuildTagIds(
  entry: ArchetypeFeatureEntry | ClassTraitEntry | FeatEntry,
  _bookMetaMap: ReadonlyMap<string, BookMeta>,
  tagMap: ReadonlyMap<string, TagEntry>,
): string[] {
  return buildCoreOrderedTagIds(entry, getPf1eEntryAutoTags(entry), tagMap);
}

/**
 * Prepare rendered feature/trait/feat cards, TOC, breadcrumbs, and metadata
 * for a PF1e/Spheres archetype page.
 */
export async function preparePf1eArchetypeRenderData<
  TEdition = unknown,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TClass extends ClassEntry = ClassEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TFeat extends FeatEntry = FeatEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(
  props: Pf1eArchetypePageProps<
    TEdition,
    TArchetype,
    TClass,
    TArchetypeFeature,
    TTrait,
    TFeat,
    TBook,
    TTag
  > & { system: string },
  hooks: ArchetypeRenderHooks<TArchetypeFeature, TTrait, TFeat, TBook, TTag>,
): Promise<Pf1eArchetypeRenderData> {
  const {
    system,
    archetype,
    archetypeCollEntry,
    cls,
    baseFeatureLookup,
    features,
    featureCollEntries,
    associatedTraits,
    associatedTraitsColl,
    associatedFeats,
    associatedFeatsColl,
    sourceBook,
    tagMap,
    bookMetaMap,
    patchBooks,
    superseded,
  } = props;
  const entryPolicy = hooks.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const urlFn = hooks.urlFn ?? defaultUrl;
  const canonicalClassIdOf =
    hooks.canonicalClassIdOf ?? ((name, canonical) => canonical ?? name);
  const buildTagIds = hooks.buildTagIds ?? defaultBuildTagIds;
  const associatedTraitsLabel =
    hooks.associatedTraitsLabel ?? DEFAULT_ASSOCIATED_TRAITS_LABEL;

  const sysConfig = resolveSystem(system);
  if (!sysConfig) {
    throw new Error(`Unknown system "${system}"`);
  }
  const searchFilter = getSystemSearchFilter(system);
  const archetypeEdition = resolveEntryEdition(
    archetype,
    bookMetaMap,
    entryPolicy,
  );

  const renderEmbeddedList = <
    T extends { id: string; system: string; edition?: string },
  >(
    items: readonly T[],
    collMap: ReadonlyMap<string, RawCollectionEntry>,
  ) =>
    Promise.all(
      items.map(async (item) => {
        const rendered = await hooks.renderEmbeddedBody(collMap.get(item.id), {
          edition: item.edition ?? archetypeEdition,
          system: item.system,
          minHeadingDepth: 4,
          headingIdPrefix: item.id,
        });
        return {
          item,
          Content: rendered.Content,
          bodyHtml: rendered.bodyHtml,
        };
      }),
    );

  const [ArchetypeContent, featuresRendered, traitsRendered, featsRendered] =
    await Promise.all([
      hooks.renderEntryContent(archetypeCollEntry),
      renderEmbeddedList(features, featureCollEntries),
      renderEmbeddedList(associatedTraits, associatedTraitsColl),
      renderEmbeddedList(associatedFeats, associatedFeatsColl),
    ]);

  const featureCards: RenderedArchetypeFeatureCard[] = featuresRendered.map(
    ({ item: feature, Content, bodyHtml }) => ({
      feature,
      Content,
      bodyHtml,
      href: urlFn(archetypeFeatureDetailPath(feature, cls.id)),
      sourceBookTitle: bookMetaMap.get(feature.sourceBook)?.title,
      tagIds: buildTagIds(feature, bookMetaMap, tagMap),
      metadata: buildArchetypeFeatureMetadata(feature, cls, baseFeatureLookup),
    }),
  );

  const traitCards: RenderedAssociatedTraitCard[] = traitsRendered.map(
    ({ item: trait, Content, bodyHtml }) => ({
      trait,
      Content,
      bodyHtml,
      href: urlFn(classTraitDetailPath(trait)),
      sourceBookTitle: bookMetaMap.get(trait.sourceBook)?.title,
      tagIds: buildTagIds(trait, bookMetaMap, tagMap),
      metadata: trait.requires ? { Prerequisites: trait.requires } : undefined,
      provenance: classifyChildProvenance(
        trait,
        archetypeEdition,
        bookMetaMap,
        entryPolicy,
        superseded.traits,
      ),
    }),
  );

  const featCards: RenderedAssociatedFeatCard[] = featsRendered.map(
    ({ item: feat, Content, bodyHtml }) => ({
      feat,
      Content,
      bodyHtml,
      href: urlFn(getFeatUrl(feat, tagMap)),
      sourceBookTitle: bookMetaMap.get(feat.sourceBook)?.title,
      tagIds: buildTagIds(feat, bookMetaMap, tagMap),
      provenance: compactProvenance(
        entryPolicy.classifyProvenance({
          sourceBook: bookMetaMap.get(feat.sourceBook),
          entryEdition: feat.edition,
          system: feat.system,
          superseded: superseded.feats.has(systemIdKey(feat.system, feat.id)),
        }),
      ),
    }),
  );

  const toc = buildArchetypeTocData(
    features,
    associatedTraits,
    associatedFeats,
    associatedTraitsLabel,
  );
  const archetypeProvenance = compactProvenance(
    entryPolicy.classifyProvenance({
      sourceBook,
      entryEdition: archetype.edition,
      system: archetype.system,
      superseded: superseded.archetype,
    }),
  );
  const patchBookTitles = resolvePatchBookTitles(patchBooks, bookMetaMap);
  const browseClassArchetypesHref =
    cls.system === "pf1e"
      ? urlFn(
          `/archetypes/?category=${encodeURIComponent(
            canonicalClassIdOf(
              archetype.className,
              archetype.canonicalClassName,
            ),
          )}`,
        )
      : undefined;

  return {
    sysConfig,
    searchFilter,
    pageTitle: `${archetype.name} — ${cls.name} Archetype — ${sysConfig.label} Wiki`,
    pageDescription:
      archetype.summary ??
      `${archetype.name} — ${cls.name} archetype for ${sysConfig.label}${sourceBook?.title ? ` (${sourceBook.title})` : ""}.`,
    crumbs: [
      { label: "Home", href: urlFn("/") },
      { label: sysConfig.label, href: urlFn(`/${system}/`) },
      cls.system === system
        ? { label: cls.name, href: urlFn(`/${system}/classes/${cls.id}/`) }
        : { label: cls.name },
      { label: archetype.name },
    ],
    ArchetypeContent,
    archetypeProvenance,
    patchBookTitles,
    browseClassArchetypesHref,
    associatedTraitsLabel,
    featureCards,
    traitCards,
    featCards,
    ...toc,
  };
}
