import type {
  CoreBookMeta as BookMeta,
  RawCollectionEntry,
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
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
} from "../types";
import {
  buildArchetypeFeatureEntryLists,
  buildArchetypeFeatureMetadata,
  buildClassFeatureLookups,
  lookupForClass,
} from "./archetypeFeatureMeta";
import {
  archetypeDetailPath,
  buildClassAttachmentIndex,
  type ClassAttachmentIndex,
  classTraitDetailPath,
  type FeatureAliasMap,
  resolveClassAttachments,
} from "./classAttachments";
import { ACF_ROUTE_SEGMENT, acfClassName } from "./pf1eEntryHelpers";

export interface ClassFeatureEditionHooks<
  TEdition = unknown,
  TBook extends BookMeta = BookMeta,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
> {
  buildClassFeatureEdition?: (
    features: readonly TClassFeature[],
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => {
    getEdition: (feature: TClassFeature) => TEdition | undefined;
    isSuperseded: (feature: TClassFeature) => boolean;
  };
  buildArchetypeFeatureEdition?: (
    records: ReadonlyArray<
      TArchetypeFeature & { className: string; canonicalClassName?: string }
    >,
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => {
    getEdition: (
      record: TArchetypeFeature & {
        className: string;
        canonicalClassName?: string;
      },
    ) => TEdition | undefined;
    isSuperseded: (
      record: TArchetypeFeature & {
        className: string;
        canonicalClassName?: string;
      },
    ) => boolean;
  };
  cacheKey?: (
    collEntry: RawCollectionEntry | undefined,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

type Crumb = { label: string; href?: string };
type DetailMetaValue = string | { text: string; href?: string };
type EntryListSection = {
  label: string;
  items: { name: string; href?: string }[];
};

export interface Pf1eClassFeaturePageProps<
  TEdition = unknown,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TClass extends ClassEntry = ClassEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  feature: TClassFeature;
  cls: TClass;
  collEntry: RawCollectionEntry | undefined;
  sourceBook: TBook | undefined;
  childTraits: { name: string; href: string }[];
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
  metadata: Record<string, DetailMetaValue>;
}

export interface Pf1eArchetypeFeaturePageProps<
  TEdition = unknown,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TClass extends ClassEntry = ClassEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  feature: TArchetypeFeature;
  cls: TClass;
  archetype?: TArchetype;
  collEntry: RawCollectionEntry | undefined;
  sourceBook: TBook | undefined;
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
  metadata: Record<string, DetailMetaValue>;
  entryLists: EntryListSection[];
  crumbs: Crumb[];
  subtitleLabel: string;
}

interface ClassFeatureStaticSources<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  classMap: ReadonlyMap<string, TClass>;
  classFeatureMap: ReadonlyMap<string, TClassFeature>;
  classTraitMap: ReadonlyMap<string, TTrait>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  urlFn: (path: string) => string;
  entryPolicy?: EntryPolicy;
  featureAliases?: FeatureAliasMap;
  editionHooks?: Pick<
    ClassFeatureEditionHooks<TEdition, TBook, TClassFeature>,
    "buildClassFeatureEdition" | "cacheKey"
  >;
}

interface ArchetypeFeatureStaticSources<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  classMap: ReadonlyMap<string, TClass>;
  classFeatureMap: ReadonlyMap<string, TClassFeature>;
  archetypeMap: ReadonlyMap<string, TArchetype>;
  archetypeFeatureMap: ReadonlyMap<string, TArchetypeFeature>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  urlFn: (path: string) => string;
  editionHooks?: Pick<
    ClassFeatureEditionHooks<TEdition, TBook, TClassFeature, TArchetypeFeature>,
    "buildArchetypeFeatureEdition" | "cacheKey"
  >;
}

function collectClassChildTraitsByFeature<
  TTrait extends ClassTraitEntry,
  TBook extends BookMeta,
>(
  cls: ClassEntry,
  features: readonly ClassFeatureEntry[],
  attachmentIndex: ClassAttachmentIndex<TTrait>,
  bookMetaMap: ReadonlyMap<string, TBook>,
  urlFn: (path: string) => string,
  entryPolicy?: EntryPolicy,
  featureAliases?: FeatureAliasMap,
): Map<string, { name: string; href: string }[]> {
  const { traits } = resolveClassAttachments(cls, features, {
    classTraits: [],
    archetypes: [],
    archetypeFeatures: [],
    bookMetaMap,
    entryPolicy,
    featureAliases,
    index: attachmentIndex,
  });
  const byFeature = new Map<string, { name: string; href: string }[]>();
  for (const trait of traits) {
    const list = byFeature.get(trait.featureId);
    const link = { name: trait.name, href: urlFn(classTraitDetailPath(trait)) };
    if (list) list.push(link);
    else byFeature.set(trait.featureId, [link]);
  }
  return byFeature;
}

/** Build static route definitions for all standalone class-feature detail pages. */
export function buildPf1eClassFeatureStaticPaths<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(
  sources: ClassFeatureStaticSources<
    TEdition,
    TClass,
    TClassFeature,
    TTrait,
    TBook,
    TTag
  >,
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
    featureAliases,
    editionHooks,
  } = sources;

  const validSystems = new Set(getSystemPaths().map((p) => p.params.system));
  const classIndex = buildSystemIdIndex(classMap.values());
  const attachmentIndex = buildClassAttachmentIndex({
    classTraits: [...classTraitMap.values()],
    archetypes: [],
    archetypeFeatures: [],
    featureAliases,
  });

  const featuresByClass = new Map<string, TClassFeature[]>();
  const routable: { feature: TClassFeature; cls: TClass }[] = [];
  for (const feature of classFeatureMap.values()) {
    if (!validSystems.has(feature.system)) continue;
    const cls = classIndex.get(systemIdKey(feature.system, feature.className));
    if (!cls) continue;
    routable.push({ feature, cls });
    const key = systemIdKey(cls.system, cls.id);
    const list = featuresByClass.get(key);
    if (list) list.push(feature);
    else featuresByClass.set(key, [feature]);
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
        attachmentIndex,
        bookMetaMap,
        urlFn,
        entryPolicy,
        featureAliases,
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
      } satisfies Pf1eClassFeaturePageProps<
        TEdition,
        TClassFeature,
        TClass,
        TBook,
        TTag
      >,
      ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
    };
  });
}

interface ResolvedArchetypeFeatureOwner<
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TClass extends ClassEntry = ClassEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
> {
  feature: TArchetypeFeature;
  cls: TClass;
  archetype?: TArchetype;
  routeSegment: string;
}

function resolveArchetypeFeatureOwner<
  TArchetypeFeature extends ArchetypeFeatureEntry,
  TClass extends ClassEntry,
  TArchetype extends ArchetypeEntry,
>(
  feature: TArchetypeFeature,
  classIndex: ReadonlyMap<string, TClass>,
  archetypeIndex: ReadonlyMap<string, TArchetype>,
): ResolvedArchetypeFeatureOwner<TArchetypeFeature, TClass, TArchetype> | null {
  if (feature.isAlternateClassFeature) {
    const classId = acfClassName(feature.archetypeId);
    if (!classId) return null;
    const cls =
      classIndex.get(systemIdKey(feature.system, classId)) ??
      classIndex.get(systemIdKey("pf1e", classId));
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
  const isNativeClass = cls.system === feature.system;
  const classHref = isNativeClass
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
export function buildPf1eArchetypeFeatureStaticPaths<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(
  sources: ArchetypeFeatureStaticSources<
    TEdition,
    TClass,
    TClassFeature,
    TArchetype,
    TArchetypeFeature,
    TBook,
    TTag
  >,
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

  const resolved: ResolvedArchetypeFeatureOwner<
    TArchetypeFeature,
    TClass,
    TArchetype
  >[] = [];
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
      } satisfies Pf1eArchetypeFeaturePageProps<
        TEdition,
        TArchetypeFeature,
        TClass,
        TArchetype,
        TBook,
        TTag
      >,
      ...(editionHooks?.cacheKey?.(collEntry, edition) ?? {}),
    };
  });
}
