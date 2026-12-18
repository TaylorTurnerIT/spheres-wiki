import type {
  CoreBookMeta as BookMeta,
  CoreTagEntry as TagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import type { EntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { levelLabel } from "@spheres-wiki/core/lib/levelLabel";
import {
  buildSystemIdIndex,
  getSystemPaths,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import {
  buildArchetypeFeatureEntryLists,
  buildArchetypeFeatureMetadata,
  buildClassFeatureLookups,
  lookupForClass,
} from "@/pf1e/lib/archetypeFeatureMeta";
import {
  ACF_ROUTE_SEGMENT,
  acfClassName,
  archetypeDetailPath,
  classTraitDetailPath,
  resolveClassAttachments,
} from "@/pf1e/lib/classAttachments";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
} from "@/pf1e/types";

export interface ClassFeatureEditionHooks<TEdition = unknown> {
  buildClassFeatureEdition?: (
    features: readonly ClassFeatureEntry[],
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => {
    getEdition: (feature: ClassFeatureEntry) => TEdition | undefined;
    isSuperseded: (feature: ClassFeatureEntry) => boolean;
  };
  buildArchetypeFeatureEdition?: (
    records: ReadonlyArray<
      ArchetypeFeatureEntry & { className: string; canonicalClassName?: string }
    >,
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => {
    getEdition: (
      record: ArchetypeFeatureEntry & {
        className: string;
        canonicalClassName?: string;
      },
    ) => TEdition | undefined;
    isSuperseded: (
      record: ArchetypeFeatureEntry & {
        className: string;
        canonicalClassName?: string;
      },
    ) => boolean;
  };
  cacheKey?: (
    collEntry: any,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

type Crumb = { label: string; href?: string };
type DetailMetaValue = string | { text: string; href?: string };
type EntryListSection = {
  label: string;
  items: { name: string; href?: string }[];
};

export interface Pf1eClassFeaturePageProps<TEdition = unknown> {
  feature: ClassFeatureEntry;
  cls: ClassEntry;
  collEntry: any;
  sourceBook: BookMeta | undefined;
  childTraits: { name: string; href: string }[];
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
  metadata: Record<string, DetailMetaValue>;
}

export interface Pf1eArchetypeFeaturePageProps<TEdition = unknown> {
  feature: ArchetypeFeatureEntry;
  cls: ClassEntry;
  archetype?: ArchetypeEntry;
  collEntry: any;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
  metadata: Record<string, DetailMetaValue>;
  entryLists: EntryListSection[];
  crumbs: Crumb[];
  subtitleLabel: string;
}

interface ClassFeatureStaticSources<TEdition = unknown> {
  classMap: ReadonlyMap<string, ClassEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  classTraitMap: ReadonlyMap<string, ClassTraitEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  urlFn: (path: string) => string;
  entryPolicy?: EntryPolicy;
  editionHooks?: ClassFeatureEditionHooks<TEdition>;
}

interface ArchetypeFeatureStaticSources<TEdition = unknown> {
  classMap: ReadonlyMap<string, ClassEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  archetypeMap: ReadonlyMap<string, ArchetypeEntry>;
  archetypeFeatureMap: ReadonlyMap<string, ArchetypeFeatureEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  urlFn: (path: string) => string;
  editionHooks?: ClassFeatureEditionHooks<TEdition>;
}

function collectClassChildTraitsByFeature(
  cls: ClassEntry,
  features: readonly ClassFeatureEntry[],
  allClassTraits: readonly ClassTraitEntry[],
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  urlFn: (path: string) => string,
  entryPolicy?: EntryPolicy,
): Map<string, { name: string; href: string }[]> {
  const { traits } = resolveClassAttachments(cls, features, {
    classTraits: allClassTraits,
    archetypes: [],
    archetypeFeatures: [],
    bookMetaMap,
    entryPolicy,
  });
  const byFeature = new Map<string, { name: string; href: string }[]>();
  for (const trait of traits) {
    const list = byFeature.get(trait.featureId) ?? [];
    list.push({ name: trait.name, href: urlFn(classTraitDetailPath(trait)) });
    byFeature.set(trait.featureId, list);
  }
  return byFeature;
}

/** Build static route definitions for all standalone class-feature detail pages. */
export function buildPf1eClassFeatureStaticPaths<TEdition = unknown>(
  sources: ClassFeatureStaticSources<TEdition>,
) {
  const {
    classMap,
    classFeatureMap,
    classTraitMap,
    bookMetaMap,
    tagMap,
    entryPatchSourceBooks,
    allCollEntries,
    urlFn,
    entryPolicy,
    editionHooks,
  } = sources;

  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const classIndex = buildSystemIdIndex(classMap.values());
  const allClassTraits = [...classTraitMap.values()];

  const featuresByClass = new Map<string, ClassFeatureEntry[]>();
  const routable: { feature: ClassFeatureEntry; cls: ClassEntry }[] = [];
  for (const feature of classFeatureMap.values()) {
    if (!validSystems.has(feature.system)) continue;
    const cls = classIndex.get(systemIdKey(feature.system, feature.className));
    if (!cls) continue;
    routable.push({ feature, cls });
    const key = systemIdKey(cls.system, cls.id);
    const list = featuresByClass.get(key) ?? [];
    list.push(feature);
    featuresByClass.set(key, list);
  }

  const traitsByClassFeature = new Map<
    string,
    Map<string, { name: string; href: string }[]>
  >();
  for (const [clsKey, features] of featuresByClass) {
    const cls = classIndex.get(clsKey);
    if (!cls) continue;
    traitsByClassFeature.set(
      clsKey,
      collectClassChildTraitsByFeature(
        cls,
        features,
        allClassTraits,
        bookMetaMap,
        urlFn,
        entryPolicy,
      ),
    );
  }

  const routableFeatures = routable.map(({ feature }) => feature);
  const editionApi = editionHooks?.buildClassFeatureEdition?.(
    routableFeatures,
    bookMetaMap,
  );

  return routable.map(({ feature, cls }) => {
    const entryKey = contentEntryKey(
      "class-feature",
      feature.system,
      feature.id,
    );
    const collEntry = allCollEntries.get(entryKey);
    const edition = editionApi?.getEdition(feature);
    const clsTraits = traitsByClassFeature.get(systemIdKey(cls.system, cls.id));
    return {
      params: { system: feature.system, class: cls.id, feature: feature.id },
      props: {
        feature,
        cls,
        collEntry,
        sourceBook: bookMetaMap.get(feature.sourceBook),
        childTraits: clsTraits?.get(feature.id) ?? [],
        tagMap,
        bookMetaMap,
        edition,
        supersededByPolished: editionApi?.isSuperseded(feature) ?? false,
        patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
        metadata: {
          Class: {
            text: cls.name,
            href: urlFn(`/${feature.system}/classes/${cls.id}/`),
          },
          Level: levelLabel(feature.level),
        },
      } satisfies Pf1eClassFeaturePageProps<TEdition>,
      ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
    };
  });
}

interface ResolvedArchetypeFeatureOwner {
  feature: ArchetypeFeatureEntry;
  cls: ClassEntry;
  archetype?: ArchetypeEntry;
  routeSegment: string;
}

function resolveArchetypeFeatureOwner(
  feature: ArchetypeFeatureEntry,
  classIndex: ReadonlyMap<string, ClassEntry>,
  archetypeIndex: ReadonlyMap<string, ArchetypeEntry>,
): ResolvedArchetypeFeatureOwner | null {
  if (feature.isAlternateClassFeature) {
    const classId = acfClassName(feature.archetypeId);
    if (!classId) return null;
    const cls = classIndex.get(systemIdKey(feature.system, classId));
    if (!cls) return null;
    return { feature, cls, routeSegment: ACF_ROUTE_SEGMENT };
  }
  const archetype = archetypeIndex.get(
    systemIdKey(feature.system, feature.archetypeId),
  );
  if (!archetype) return null;
  const cls =
    classIndex.get(systemIdKey(feature.system, archetype.className)) ??
    classIndex.get(systemIdKey("pf1e", archetype.className));
  if (!cls) return null;
  return { feature, cls, archetype, routeSegment: archetype.id };
}

function buildArchetypeFeatureNav(
  owner: ResolvedArchetypeFeatureOwner,
  systemLabel: string,
  urlFn: (path: string) => string,
): {
  crumbs: Crumb[];
  subtitleLabel: string;
  classHref?: string;
  archetypeHref?: string;
} {
  const { feature, cls, archetype } = owner;
  const isSpheresClass = cls.system === feature.system;
  const classHref = isSpheresClass
    ? urlFn(`/${feature.system}/classes/${cls.id}/`)
    : undefined;
  const baseCrumbs: Crumb[] = [
    { label: "Home", href: urlFn("/") },
    { label: systemLabel, href: urlFn(`/${feature.system}/`) },
    classHref ? { label: cls.name, href: classHref } : { label: cls.name },
  ];

  if (!archetype) {
    return {
      crumbs: [
        ...baseCrumbs,
        { label: "Alternate Class Features" },
        { label: feature.name },
      ],
      subtitleLabel: `${cls.name} Alternate Class Feature`,
      classHref,
    };
  }

  const archetypeHref = urlFn(archetypeDetailPath(archetype));
  return {
    crumbs: [
      ...baseCrumbs,
      { label: archetype.name, href: archetypeHref },
      { label: feature.name },
    ],
    subtitleLabel: `${archetype.name} (${cls.name})`,
    classHref,
    archetypeHref,
  };
}

/** Build static route definitions for all standalone archetype-feature and ACF detail pages. */
export function buildPf1eArchetypeFeatureStaticPaths<TEdition = unknown>(
  sources: ArchetypeFeatureStaticSources<TEdition>,
  systemLabelOf: (system: string) => string,
) {
  const {
    classMap,
    classFeatureMap,
    archetypeMap,
    archetypeFeatureMap,
    bookMetaMap,
    tagMap,
    entryPatchSourceBooks,
    allCollEntries,
    urlFn,
    editionHooks,
  } = sources;

  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const classIndex = buildSystemIdIndex(classMap.values());
  const archetypeIndex = buildSystemIdIndex(archetypeMap.values());
  const baseFeatureLookups = buildClassFeatureLookups(classFeatureMap.values());

  const resolved: ResolvedArchetypeFeatureOwner[] = [];
  for (const feature of archetypeFeatureMap.values()) {
    if (!validSystems.has(feature.system)) continue;
    const owner = resolveArchetypeFeatureOwner(
      feature,
      classIndex,
      archetypeIndex,
    );
    if (owner) resolved.push(owner);
  }

  const pairingRecords = resolved.map(({ feature, cls, archetype }) => ({
    ...feature,
    className: cls.id,
    canonicalClassName: archetype?.canonicalClassName ?? cls.canonicalId,
  }));
  const editionApi = editionHooks?.buildArchetypeFeatureEdition?.(
    pairingRecords,
    bookMetaMap,
  );

  return resolved.map((owner, idx) => {
    const { feature, cls, archetype, routeSegment } = owner;
    const pairingRecord = pairingRecords[idx];
    const entryKey = contentEntryKey(
      "archetype-feature",
      feature.system,
      feature.id,
    );
    const collEntry = allCollEntries.get(entryKey);
    const edition = editionApi?.getEdition(pairingRecord);
    const lookup = lookupForClass(baseFeatureLookups, cls);
    const { crumbs, subtitleLabel, classHref, archetypeHref } =
      buildArchetypeFeatureNav(owner, systemLabelOf(feature.system), urlFn);
    const baseMetadata = buildArchetypeFeatureMetadata(feature, cls, lookup, {
      includeReplacesAlters: false,
      includeClass: false,
    });
    const metadata: Record<string, DetailMetaValue> = {
      Class: classHref ? { text: cls.name, href: classHref } : cls.name,
      Archetype:
        archetype && archetypeHref
          ? { text: archetype.name, href: archetypeHref }
          : "Alternate Class Feature",
      ...baseMetadata,
    };
    const entryLists = buildArchetypeFeatureEntryLists(
      feature,
      cls,
      lookup,
      urlFn,
    );

    return {
      params: {
        system: feature.system,
        class: cls.id,
        archetype: routeSegment,
        feature: feature.id,
      },
      props: {
        feature,
        cls,
        archetype,
        collEntry,
        sourceBook: bookMetaMap.get(feature.sourceBook),
        tagMap,
        bookMetaMap,
        edition,
        supersededByPolished: editionApi?.isSuperseded(pairingRecord) ?? false,
        patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
        metadata,
        entryLists,
        crumbs,
        subtitleLabel,
      } satisfies Pf1eArchetypeFeaturePageProps<TEdition>,
      ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
    };
  });
}
