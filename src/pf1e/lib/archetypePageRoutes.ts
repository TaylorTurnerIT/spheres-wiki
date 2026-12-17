import type {
  TocGroup,
  TocItem,
} from "@spheres-wiki/core/components/TableOfContents.astro";
import type {
  CoreBookMeta as BookMeta,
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
import {
  buildArchetypeFeatureMetadata,
  buildClassFeatureLookups,
  type ClassFeatureLookup,
  lookupForClass,
} from "@/pf1e/lib/archetypeFeatureMeta";
import {
  archetypeFeatureDetailPath,
  classTraitDetailPath,
} from "@/pf1e/lib/classAttachments";
import { getFeatUrl } from "@/pf1e/lib/featCategories";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
  Pf1eFeatEntry as FeatEntry,
} from "@/pf1e/types";

interface ArchetypePageEditionHooks<TEdition = unknown> {
  buildArchetypeEdition?: (
    routableArchetypes: readonly ArchetypeEntry[],
    allArchetypes: Iterable<ArchetypeEntry>,
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => {
    getEdition: (archetype: ArchetypeEntry) => TEdition | undefined;
    isSuperseded: (archetype: ArchetypeEntry) => boolean;
  };
  getSupersededTraitIds?: (
    traits: Iterable<ClassTraitEntry>,
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => Set<string>;
  getSupersededFeatIds?: (
    feats: Iterable<FeatEntry>,
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => Set<string>;
  cacheKey?: (
    collEntry: { digest?: string } | undefined,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

export interface Pf1eArchetypePageProps<TEdition = unknown> {
  archetype: ArchetypeEntry;
  archetypeCollEntry: any;
  cls: ClassEntry;
  baseFeatureLookup: ClassFeatureLookup;
  compatiblePartners: { id: string; name: string; href: string }[];
  features: ArchetypeFeatureEntry[];
  featureCollEntries: Map<string, any>;
  associatedTraits: ClassTraitEntry[];
  associatedTraitsColl: Map<string, any>;
  associatedFeats: FeatEntry[];
  associatedFeatsColl: Map<string, any>;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  patchBooks: readonly string[];
  edition?: TEdition;
  /** Polished reworks replace this archetype, its traits, or its feats */
  superseded: { archetype: boolean; traits: Set<string>; feats: Set<string> };
}

interface ArchetypeStaticSources<TEdition = unknown> {
  classMap: ReadonlyMap<string, ClassEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  archetypeMap: ReadonlyMap<string, ArchetypeEntry>;
  archetypeFeatureMap: ReadonlyMap<string, ArchetypeFeatureEntry>;
  classTraitMap: ReadonlyMap<string, ClassTraitEntry>;
  featMap: ReadonlyMap<string, FeatEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  urlFn?: (path: string) => string;
  entryPolicy?: EntryPolicy;
  editionHooks?: ArchetypePageEditionHooks<TEdition>;
}

interface ArchetypeRenderHooks {
  renderEntryContent: (collEntry: any) => Promise<any>;
  renderEmbeddedBody: (
    collEntry: any,
    options: {
      edition?: string;
      system?: string;
      minHeadingDepth: number;
      headingIdPrefix?: string;
    },
  ) => Promise<{ Content: any; bodyHtml?: string }>;
  entryPolicy?: EntryPolicy;
  canonicalClassIdOf?: (
    className: string,
    canonicalClassName?: string,
  ) => string;
  buildTagIds?: (
    entry: ArchetypeFeatureEntry | ClassTraitEntry | FeatEntry,
    bookMetaMap: ReadonlyMap<string, BookMeta>,
    tagMap: ReadonlyMap<string, TagEntry>,
  ) => string[];
  urlFn?: (path: string) => string;
}

interface RenderedArchetypeFeatureCard {
  feature: ArchetypeFeatureEntry;
  Content: any;
  bodyHtml?: string;
  href: string;
  sourceBookTitle: string | undefined;
  tagIds: string[];
  metadata: Record<string, string>;
}

interface RenderedAssociatedTraitCard {
  trait: ClassTraitEntry;
  Content: any;
  bodyHtml?: string;
  href: string;
  sourceBookTitle: string | undefined;
  tagIds: string[];
  metadata: Record<string, string> | undefined;
  provenance: string | undefined;
}

interface RenderedAssociatedFeatCard {
  feat: FeatEntry;
  Content: any;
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
  ArchetypeContent: any;
  archetypeProvenance: string | undefined;
  patchBookTitles: string[];
  browseClassArchetypesHref: string | undefined;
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

function resolveEdition(
  entry: { sourceBook: string; edition?: string; system: string },
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy,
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

function matchesAssociatedEntry(
  entry: {
    id: string;
    canonicalId?: string;
    system: string;
    sourceBook: string;
    edition?: string;
  },
  allowedIds: ReadonlySet<string>,
  system: string,
  archetypeEdition: string | undefined,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  entryPolicy: EntryPolicy,
): boolean {
  const canonicalId = entry.canonicalId ?? entry.id;
  if (entry.system !== system || !allowedIds.has(canonicalId)) return false;
  const entryEdition = resolveEdition(entry, bookMetaMap, entryPolicy);
  return (
    entryEdition === archetypeEdition ||
    entryEdition === undefined ||
    archetypeEdition === undefined
  );
}

function collectCollEntriesById(
  entries: ReadonlyArray<{ id: string; system: string }>,
  type: string,
  allCollEntries: ReadonlyMap<string, any>,
): Map<string, any> {
  const map = new Map<string, any>();
  for (const entry of entries) {
    const coll = allCollEntries.get(
      contentEntryKey(type, entry.system, entry.id),
    );
    if (coll) map.set(entry.id, coll);
  }
  return map;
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

function buildSingleArchetypePath<TEdition>(
  archetype: ArchetypeEntry,
  cls: ClassEntry,
  context: {
    featuresByArchetypeKey: ReadonlyMap<string, ArchetypeFeatureEntry[]>;
    allTraits: readonly ClassTraitEntry[];
    allFeats: readonly FeatEntry[];
    archetypesByClass: ReadonlyMap<string, ArchetypeEntry[]>;
    baseFeatureLookups: ReturnType<typeof buildClassFeatureLookups>;
    bookMetaMap: ReadonlyMap<string, BookMeta>;
    tagMap: ReadonlyMap<string, TagEntry>;
    entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
    allCollEntries: ReadonlyMap<string, any>;
    urlFn: (path: string) => string;
    entryPolicy: EntryPolicy;
    editionApi:
      | {
          getEdition: (archetype: ArchetypeEntry) => TEdition | undefined;
          isSuperseded: (archetype: ArchetypeEntry) => boolean;
        }
      | undefined;
    supersededTraitIds: Set<string>;
    supersededFeatIds: Set<string>;
    cacheKeyFn?: ArchetypePageEditionHooks<TEdition>["cacheKey"];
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

  const archetypeEdition = resolveEdition(
    archetype,
    context.bookMetaMap,
    context.entryPolicy,
  );

  const associatedTraitIds = new Set(archetype.associatedTraits ?? []);
  const associatedTraits =
    associatedTraitIds.size > 0
      ? context.allTraits
          .filter((t) =>
            matchesAssociatedEntry(
              t,
              associatedTraitIds,
              system,
              archetypeEdition,
              context.bookMetaMap,
              context.entryPolicy,
            ),
          )
          .sort((a, b) => a.name.localeCompare(b.name))
      : [];
  const associatedTraitsColl = collectCollEntriesById(
    associatedTraits,
    "class-trait",
    context.allCollEntries,
  );

  const associatedFeatIds = new Set(archetype.associatedFeats ?? []);
  const associatedFeats =
    associatedFeatIds.size > 0
      ? context.allFeats
          .filter((f) =>
            matchesAssociatedEntry(
              f,
              associatedFeatIds,
              system,
              archetypeEdition,
              context.bookMetaMap,
              context.entryPolicy,
            ),
          )
          .sort((a, b) => a.name.localeCompare(b.name))
      : [];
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
    } satisfies Pf1eArchetypePageProps<TEdition>,
    ...(cacheEntry ?? {}),
  };
}

function indexArchetypesForStaticPaths(
  archetypes: Iterable<ArchetypeEntry>,
  classIndex: ReadonlyMap<string, ClassEntry>,
  validSystems: ReadonlySet<string>,
) {
  const archetypesByClass = new Map<string, ArchetypeEntry[]>();
  const routableArchetypes: ArchetypeEntry[] = [];
  const archetypesBySystem = new Map<string, ArchetypeEntry[]>();

  for (const arc of archetypes) {
    const clsKey = systemIdKey(
      arc.system,
      arc.canonicalClassName ?? arc.className,
    );
    const byClass = archetypesByClass.get(clsKey) ?? [];
    byClass.push(arc);
    archetypesByClass.set(clsKey, byClass);

    if (
      classIndex.has(systemIdKey(arc.system, arc.className)) ||
      classIndex.has(systemIdKey("pf1e", arc.className))
    ) {
      routableArchetypes.push(arc);
    }

    if (validSystems.has(arc.system)) {
      const bySystem = archetypesBySystem.get(arc.system) ?? [];
      bySystem.push(arc);
      archetypesBySystem.set(arc.system, bySystem);
    }
  }

  return { archetypesByClass, routableArchetypes, archetypesBySystem };
}

function groupFeaturesByArchetype(
  features: Iterable<ArchetypeFeatureEntry>,
): Map<string, ArchetypeFeatureEntry[]> {
  const grouped = new Map<string, ArchetypeFeatureEntry[]>();
  for (const feature of features) {
    const key = systemIdKey(feature.system, feature.archetypeId);
    const list = grouped.get(key) ?? [];
    list.push(feature);
    grouped.set(key, list);
  }
  return grouped;
}

/** Build static route definitions for all PF1e/Spheres archetype pages. */
export function buildPf1eArchetypeStaticPaths<TEdition = unknown>(
  sources: ArchetypeStaticSources<TEdition>,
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
    allTraits: [...sources.classTraitMap.values()],
    allFeats: [...sources.featMap.values()],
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
      label: "Associated Traits",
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
      label: "Associated Bestial Traits",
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
  const autoTags =
    entry.type === "class-trait" || entry.type === "feat" ? [entry.type] : [];
  return buildCoreOrderedTagIds(entry, autoTags, tagMap);
}

/**
 * Prepare rendered feature/trait/feat cards, TOC, breadcrumbs, and metadata
 * for a PF1e/Spheres archetype page.
 */
export async function preparePf1eArchetypeRenderData(
  props: Pf1eArchetypePageProps & { system: string },
  hooks: ArchetypeRenderHooks,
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

  const sysConfig = resolveSystem(system);
  if (!sysConfig) {
    throw new Error(`Unknown system "${system}"`);
  }
  const searchFilter = getSystemSearchFilter(system);
  const archetypeEdition = resolveEdition(archetype, bookMetaMap, entryPolicy);

  const renderEmbeddedList = <
    T extends { id: string; system: string; edition?: string },
  >(
    items: readonly T[],
    collMap: ReadonlyMap<string, any>,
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
    ({ item: trait, Content, bodyHtml }) => {
      const traitSuperseded = superseded.traits.has(
        systemIdKey(trait.system, trait.id),
      );
      const rawProvenance = entryPolicy.classifyChildProvenance
        ? entryPolicy.classifyChildProvenance({
            sourceBook: bookMetaMap.get(trait.sourceBook),
            entryEdition: trait.edition,
            system: trait.system,
            ownerEdition: archetypeEdition,
            superseded: traitSuperseded,
          })
        : entryPolicy.classifyProvenance({
            sourceBook: bookMetaMap.get(trait.sourceBook),
            entryEdition: trait.edition,
            system: trait.system,
            superseded: traitSuperseded,
          });
      return {
        trait,
        Content,
        bodyHtml,
        href: urlFn(classTraitDetailPath(trait)),
        sourceBookTitle: bookMetaMap.get(trait.sourceBook)?.title,
        tagIds: buildTagIds(trait, bookMetaMap, tagMap),
        metadata: trait.requires
          ? { Prerequisites: trait.requires }
          : undefined,
        provenance: compactProvenance(rawProvenance),
      };
    },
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
    featureCards,
    traitCards,
    featCards,
    ...toc,
  };
}
