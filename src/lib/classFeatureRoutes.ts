import { levelLabel } from "@/core/lib/levelLabel";
import {
  buildArchetypeFeatureEntryLists,
  buildArchetypeFeatureMetadata,
  buildClassFeatureLookups,
  lookupForClass,
} from "@/lib/archetypeFeatureMeta";
import {
  ACF_ROUTE_SEGMENT,
  acfClassName,
  archetypeDetailPath,
  classTraitDetailPath,
  resolveClassAttachments,
} from "@/lib/classAttachments";
import {
  ARCHETYPE_FEATURE_PAIRING,
  buildEditionInfo,
  CLASS_FEATURE_PAIRING,
  type EditionInfo,
  editionCacheKey,
  getEditionInfo,
  supersededByPolishedChecker,
} from "@/lib/editionCounterparts";
import { contentEntryKey } from "@/lib/entryIdentity";
import { buildSystemIdIndex, getSystemPaths, systemIdKey } from "@/lib/systems";
import type {
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  TagEntry,
} from "@/lib/types";

type Crumb = { label: string; href?: string };
type DetailMetaValue = string | { text: string; href?: string };
type EntryListSection = {
  label: string;
  items: { name: string; href?: string }[];
};

export interface ClassFeaturePageProps {
  feature: ClassFeatureEntry;
  cls: ClassEntry;
  collEntry: any;
  sourceBook: BookMeta | undefined;
  childTraits: { name: string; href: string }[];
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  edition?: EditionInfo;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
  metadata: Record<string, DetailMetaValue>;
}

export interface ArchetypeFeaturePageProps {
  feature: ArchetypeFeatureEntry;
  cls: ClassEntry;
  archetype?: ArchetypeEntry;
  collEntry: any;
  sourceBook: BookMeta | undefined;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  edition?: EditionInfo;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
  metadata: Record<string, DetailMetaValue>;
  entryLists: EntryListSection[];
  crumbs: Crumb[];
  subtitleLabel: string;
}

interface ClassFeatureStaticSources {
  classMap: ReadonlyMap<string, ClassEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  classTraitMap: ReadonlyMap<string, ClassTraitEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  urlFn: (path: string) => string;
}

interface ArchetypeFeatureStaticSources {
  classMap: ReadonlyMap<string, ClassEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  archetypeMap: ReadonlyMap<string, ArchetypeEntry>;
  archetypeFeatureMap: ReadonlyMap<string, ArchetypeFeatureEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  urlFn: (path: string) => string;
}

function collectClassChildTraitsByFeature(
  cls: ClassEntry,
  features: readonly ClassFeatureEntry[],
  allClassTraits: readonly ClassTraitEntry[],
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  urlFn: (path: string) => string,
): Map<string, { name: string; href: string }[]> {
  const { traits } = resolveClassAttachments(cls, features, {
    classTraits: allClassTraits,
    archetypes: [],
    archetypeFeatures: [],
    bookMetaMap,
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
export function buildClassFeatureStaticPaths(
  sources: ClassFeatureStaticSources,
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
      ),
    );
  }

  const routableFeatures = routable.map(({ feature }) => feature);
  const editions = buildEditionInfo(
    routableFeatures,
    bookMetaMap,
    CLASS_FEATURE_PAIRING,
  );
  const isSuperseded = supersededByPolishedChecker(
    routableFeatures,
    bookMetaMap,
    CLASS_FEATURE_PAIRING.scopeOf,
  );

  return routable.map(({ feature, cls }) => {
    const entryKey = contentEntryKey(
      "class-feature",
      feature.system,
      feature.id,
    );
    const collEntry = allCollEntries.get(entryKey);
    const edition = getEditionInfo(editions, feature);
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
        supersededByPolished: isSuperseded(feature),
        patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
        metadata: {
          Class: {
            text: cls.name,
            href: urlFn(`/${feature.system}/classes/${cls.id}/`),
          },
          Level: levelLabel(feature.level),
        },
      } satisfies ClassFeaturePageProps,
      ...editionCacheKey(collEntry, edition?.counterparts),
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
export function buildArchetypeFeatureStaticPaths(
  sources: ArchetypeFeatureStaticSources,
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
  const editions = buildEditionInfo(
    pairingRecords,
    bookMetaMap,
    ARCHETYPE_FEATURE_PAIRING,
  );
  const isSuperseded = supersededByPolishedChecker(
    pairingRecords,
    bookMetaMap,
    ARCHETYPE_FEATURE_PAIRING.scopeOf,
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
    const edition = getEditionInfo(editions, pairingRecord);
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
        supersededByPolished: isSuperseded(pairingRecord),
        patchBooks: entryPatchSourceBooks.get(entryKey) ?? [],
        metadata,
        entryLists,
        crumbs,
        subtitleLabel,
      } satisfies ArchetypeFeaturePageProps,
      ...editionCacheKey(collEntry, edition?.counterparts),
    };
  });
}
