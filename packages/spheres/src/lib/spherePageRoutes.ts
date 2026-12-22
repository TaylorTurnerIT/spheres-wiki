// Ruleset-agnostic static-path, overview-segment, and TOC helpers for sphere pages.
// Zero dependencies on `@/pf1e/` or `@/config/`; edition, URL, tag, drawback,
// and archetype policies are injected by the site route wrapper.

import type {
  CoreBaseEntry,
  CoreBookMeta,
  CoreEntryStore,
  CoreTagEntry,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import { compactProvenance } from "@spheres-wiki/core/lib/preferencesUi";
import type { FragmentHeading } from "@spheres-wiki/core/lib/renderBody";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import { buildCoreOrderedTagIds } from "@spheres-wiki/core/lib/tags";
import { url } from "@spheres-wiki/core/lib/url";
import type { TocGroup, TocItem } from "@spheres-wiki/core/types";
import { buildSections, type SectionResult } from "./categorize";
import {
  type AssociatedArchetypeLink,
  collectDualSpheresCore,
  type DualSphereGroup,
  type RenderedSphereDrawback,
} from "./sphereCatalog";
import type { BodySegment } from "./sphereMarkers";
import type {
  SphereEntryLike,
  SphereFeatLike,
  TalentEntryLike,
} from "./sphereTypes";

export interface SphereSupersededState {
  readonly sphere: boolean;
  readonly talents: ReadonlySet<string>;
  readonly feats: ReadonlySet<string>;
  readonly drawbacks: ReadonlySet<string>;
}

interface SphereEditionHooks<
  TSphere extends SphereEntryLike = SphereEntryLike,
  TEdition = unknown,
> {
  readonly getEdition?: (sphere: TSphere) => TEdition | undefined;
  readonly isSphereSuperseded?: (sphere: TSphere) => boolean;
  readonly supersededSphereIds?: ReadonlySet<string>;
  readonly supersededTalents?: ReadonlySet<string>;
  readonly supersededFeats?: ReadonlySet<string>;
  readonly supersededDrawbacks?: ReadonlySet<string>;
  readonly isEntryCompatible?: (
    entryEdition: string | undefined,
    sphereEdition: string | undefined,
  ) => boolean;
  readonly cacheKeyOf?: (
    digest: string | undefined,
    edition: TEdition | undefined,
  ) => string | undefined;
}

export interface SpherePageProps<
  TSphere extends SphereEntryLike = SphereEntryLike,
  TTalent extends TalentEntryLike = TalentEntryLike,
  TFeat extends SphereFeatLike = SphereFeatLike,
  TDrawback extends CoreBaseEntry = CoreBaseEntry,
  TEdition = unknown,
> {
  sphere: TSphere;
  base: TTalent[];
  allTalents: TTalent[];
  feats: TFeat[];
  sections: SectionResult[];
  dualSpheres: DualSphereGroup[];
  associatedArchetypes: AssociatedArchetypeLink[];
  sphereDrawbacks: TDrawback[];
  mainCollEntry: RawCollectionEntry | undefined;
  talentCollEntries: Map<string, RawCollectionEntry>;
  featCollEntries: Map<string, RawCollectionEntry>;
  drawbackCollEntries: Map<string, RawCollectionEntry>;
  sourceBook: CoreBookMeta | undefined;
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>;
  tagMap: ReadonlyMap<string, CoreTagEntry>;
  patchBooks: readonly string[];
  edition?: TEdition;
  superseded: SphereSupersededState;
}

interface BuildSphereStaticPathsOptions<
  TSphere extends SphereEntryLike = SphereEntryLike,
  TDrawback extends CoreBaseEntry = CoreBaseEntry,
  TEdition = unknown,
> {
  readonly store: CoreEntryStore<any, any, any>;
  readonly systems: readonly string[];
  readonly entryPolicy?: EntryPolicy;
  readonly urlOf?: (path: string) => string;
  readonly editionHooks?: SphereEditionHooks<TSphere, TEdition>;
  readonly collectDrawbacks?: (input: {
    system: string;
    sphere: TSphere;
    sphereEdition: string | undefined;
    store: CoreEntryStore<any, any, any>;
  }) => TDrawback[];
  readonly collectAssociatedArchetypes?: (input: {
    system: string;
    sphere: TSphere;
    ownPageOfReplacedSphere: boolean;
    store: CoreEntryStore<any, any, any>;
  }) => AssociatedArchetypeLink[];
}

interface SphereStaticPath<
  TSphere extends SphereEntryLike = SphereEntryLike,
  TTalent extends TalentEntryLike = TalentEntryLike,
  TFeat extends SphereFeatLike = SphereFeatLike,
  TDrawback extends CoreBaseEntry = CoreBaseEntry,
  TEdition = unknown,
> {
  params: { system: string; sphere: string };
  props: SpherePageProps<TSphere, TTalent, TFeat, TDrawback, TEdition>;
  cacheKey?: string;
}

export type RenderedOverviewItem =
  | { kind: "markdown"; html: string }
  | {
      kind: "base-ability";
      id: string;
      name: string;
      href: string;
      sourceBookTitle?: string;
      tagIds: string[];
      Content: unknown;
      bodyHtml?: string;
      summary?: string;
      provenance?: string;
    };

const EMPTY_SUPERSEDED_SET: ReadonlySet<string> = new Set<string>();

function collectRawEntryMap<T extends { id: string; system?: string }>(
  entries: readonly T[],
  rawEntries: ReadonlyMap<string, RawCollectionEntry>,
  type: string,
): Map<string, RawCollectionEntry> {
  const result = new Map<string, RawCollectionEntry>();
  for (const entry of entries) {
    const raw = rawEntries.get(contentEntryKey(type, entry.system, entry.id));
    if (raw) result.set(entry.id, raw);
  }
  return result;
}

function resolveSphereEntryEdition(
  entry: { sourceBook: string; edition?: string; system?: string },
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
  entryPolicy: EntryPolicy,
): string | undefined {
  const sourceBook = bookMetaMap.get(entry.sourceBook);
  if (entryPolicy.resolveEntryEdition) {
    return entryPolicy.resolveEntryEdition({
      sourceBook,
      entryEdition: entry.edition,
      system: entry.system,
    });
  }
  return entry.edition ?? sourceBook?.edition;
}

function belongsToSphereScope(
  entry: {
    system: string;
    sphere?: string;
    dualSphere?: string;
    sourceBook: string;
    edition?: string;
  },
  system: string,
  sphereId: string,
  sphereEdition: string | undefined,
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>,
  entryPolicy: EntryPolicy,
  isEntryCompatible?: (
    entryEdition: string | undefined,
    sphereEdition: string | undefined,
  ) => boolean,
): boolean {
  if (entry.system !== system) return false;
  const targetsCurrent =
    entry.sphere === sphereId ||
    entry.dualSphere === sphereId ||
    entry.dualSphere === "any";
  if (!targetsCurrent) return false;

  const entryEdition = resolveSphereEntryEdition(
    entry,
    bookMetaMap,
    entryPolicy,
  );
  if (isEntryCompatible) {
    return isEntryCompatible(entryEdition, sphereEdition);
  }
  return entryPolicy.areEditionsCompatible
    ? entryPolicy.areEditionsCompatible(entryEdition, sphereEdition)
    : true;
}

function buildSphereSupersededState<TSphere extends SphereEntryLike>(
  sphere: TSphere,
  ownPageOfReplacedSphere: boolean,
  editionHooks?: SphereEditionHooks<TSphere, any>,
): SphereSupersededState {
  const pickSet = (set?: ReadonlySet<string>) =>
    ownPageOfReplacedSphere
      ? EMPTY_SUPERSEDED_SET
      : (set ?? EMPTY_SUPERSEDED_SET);
  return {
    sphere: editionHooks?.isSphereSuperseded?.(sphere) ?? false,
    talents: pickSet(editionHooks?.supersededTalents),
    feats: pickSet(editionHooks?.supersededFeats),
    drawbacks: pickSet(editionHooks?.supersededDrawbacks),
  };
}

function buildDualSupersededChecker(
  supersededSphereIds: ReadonlySet<string>,
  superseded: SphereSupersededState,
): (entry: TalentEntryLike | SphereFeatLike | SphereEntryLike) => boolean {
  return (entry) => {
    if (entry.type === "sphere") {
      return supersededSphereIds.has(entry.id);
    }
    const keys = entry.type === "feat" ? superseded.feats : superseded.talents;
    return keys.has(systemIdKey(entry.system, entry.id));
  };
}

interface IndexedSpherePools<
  TSphere extends SphereEntryLike,
  TTalent extends TalentEntryLike,
  TFeat extends SphereFeatLike,
> {
  sphereMap: ReadonlyMap<string, TSphere>;
  spheresBySystem: Map<string, Map<string, TSphere>>;
  talentsBySystemSphere: Map<string, TTalent[]>;
  anyDualTalentsBySystem: Map<string, TTalent[]>;
  featsBySystemSphere: Map<string, TFeat[]>;
  anyDualFeatsBySystem: Map<string, TFeat[]>;
}

function pushBucket<T>(map: Map<string, T[]>, key: string, item: T): void {
  const bucket = map.get(key);
  if (bucket) bucket.push(item);
  else map.set(key, [item]);
}

function sphereBucketKey(system: string, sphereId: string): string {
  return `${system}\0${sphereId}`;
}

function indexSphereScopedEntries<
  T extends { system: string; sphere?: string; dualSphere?: string },
>(
  entries: Iterable<T>,
): {
  bySystemSphere: Map<string, T[]>;
  anyDualBySystem: Map<string, T[]>;
} {
  const bySystemSphere = new Map<string, T[]>();
  const anyDualBySystem = new Map<string, T[]>();
  for (const entry of entries) {
    if (entry.sphere) {
      pushBucket(
        bySystemSphere,
        sphereBucketKey(entry.system, entry.sphere),
        entry,
      );
    }
    if (entry.dualSphere === "any") {
      pushBucket(anyDualBySystem, entry.system, entry);
    } else if (entry.dualSphere && entry.dualSphere !== entry.sphere) {
      pushBucket(
        bySystemSphere,
        sphereBucketKey(entry.system, entry.dualSphere),
        entry,
      );
    }
  }
  return { bySystemSphere, anyDualBySystem };
}

function buildSpherePools<
  TSphere extends SphereEntryLike,
  TTalent extends TalentEntryLike,
  TFeat extends SphereFeatLike,
>(
  sphereMap: ReadonlyMap<string, TSphere>,
  talents: Iterable<TTalent>,
  feats: Iterable<TFeat>,
): IndexedSpherePools<TSphere, TTalent, TFeat> {
  const spheresBySystem = new Map<string, Map<string, TSphere>>();
  for (const sphere of sphereMap.values()) {
    let bucket = spheresBySystem.get(sphere.system);
    if (!bucket) {
      bucket = new Map<string, TSphere>();
      spheresBySystem.set(sphere.system, bucket);
    }
    bucket.set(sphere.id, sphere);
  }
  const talentIdx = indexSphereScopedEntries(talents);
  const featIdx = indexSphereScopedEntries(feats);
  return {
    sphereMap,
    spheresBySystem,
    talentsBySystemSphere: talentIdx.bySystemSphere,
    anyDualTalentsBySystem: talentIdx.anyDualBySystem,
    featsBySystemSphere: featIdx.bySystemSphere,
    anyDualFeatsBySystem: featIdx.anyDualBySystem,
  };
}

function gatherSphereCandidates<T extends { id: string }>(
  system: string,
  sphereId: string,
  bySystemSphere: ReadonlyMap<string, T[]>,
  anyDualBySystem: ReadonlyMap<string, T[]>,
): T[] {
  const direct = bySystemSphere.get(sphereBucketKey(system, sphereId)) ?? [];
  const anyDual = anyDualBySystem.get(system) ?? [];
  if (anyDual.length === 0) return direct;
  const seen = new Set(direct.map((entry) => entry.id));
  const combined = [...direct];
  for (const entry of anyDual) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      combined.push(entry);
    }
  }
  return combined;
}

function buildSphereRouteEntry<
  TSphere extends SphereEntryLike,
  TTalent extends TalentEntryLike,
  TFeat extends SphereFeatLike,
  TDrawback extends CoreBaseEntry,
  TEdition,
>(
  system: string,
  sphere: TSphere,
  options: BuildSphereStaticPathsOptions<TSphere, TDrawback, TEdition>,
  pools: IndexedSpherePools<TSphere, TTalent, TFeat>,
): SphereStaticPath<TSphere, TTalent, TFeat, TDrawback, TEdition> {
  const { store, entryPolicy = DEFAULT_ENTRY_POLICY, editionHooks } = options;
  const bookMetaMap = store.books as ReadonlyMap<string, CoreBookMeta>;
  const tagMap = store.tags as ReadonlyMap<string, CoreTagEntry>;
  const rawEntries = store.rawEntries as ReadonlyMap<
    string,
    RawCollectionEntry
  >;
  const supersededSphereIds =
    editionHooks?.supersededSphereIds ?? EMPTY_SUPERSEDED_SET;
  const ownPageOfReplacedSphere = supersededSphereIds.has(sphere.id);
  const sphereEdition = resolveSphereEntryEdition(
    sphere,
    bookMetaMap,
    entryPolicy,
  );
  const matchesSphere = (entry: {
    system: string;
    sphere?: string;
    dualSphere?: string;
    sourceBook: string;
    edition?: string;
  }) =>
    belongsToSphereScope(
      entry,
      system,
      sphere.id,
      sphereEdition,
      bookMetaMap,
      entryPolicy,
      editionHooks?.isEntryCompatible,
    );

  const allTalents = gatherSphereCandidates(
    system,
    sphere.id,
    pools.talentsBySystemSphere,
    pools.anyDualTalentsBySystem,
  ).filter(matchesSphere);
  const base = allTalents
    .filter((t) => t.tier === "base")
    .sort((a, b) => a.name.localeCompare(b.name));
  const feats = gatherSphereCandidates(
    system,
    sphere.id,
    pools.featsBySystemSphere,
    pools.anyDualFeatsBySystem,
  )
    .filter(matchesSphere)
    .sort((a, b) => a.name.localeCompare(b.name));
  const sections = buildSections(
    sphere,
    allTalents.filter((t) => t.tier !== "base"),
    feats,
  );
  const superseded = buildSphereSupersededState(
    sphere,
    ownPageOfReplacedSphere,
    editionHooks,
  );
  const dualSpheres = collectDualSpheresCore({
    talents: allTalents,
    feats,
    sphereMap: pools.sphereMap,
    systemSpheres: pools.spheresBySystem.get(system),
    currentSphere: sphere,
    bookMetaMap,
    entryPolicy,
    isEntryCompatible: editionHooks?.isEntryCompatible,
    supersededSphereIds,
    isSuperseded: buildDualSupersededChecker(supersededSphereIds, superseded),
  });
  const sphereDrawbacks = options.collectDrawbacks
    ? options.collectDrawbacks({ system, sphere, sphereEdition, store })
    : [];
  const associatedArchetypes = options.collectAssociatedArchetypes
    ? options.collectAssociatedArchetypes({
        system,
        sphere,
        ownPageOfReplacedSphere,
        store,
      })
    : [];

  const talentCollEntries = collectRawEntryMap(
    allTalents,
    rawEntries,
    "talent",
  );
  const featCollEntries = collectRawEntryMap(feats, rawEntries, "feat");
  const drawbackCollEntries = collectRawEntryMap(
    sphereDrawbacks,
    rawEntries,
    "drawback",
  );
  const mainCollEntry = rawEntries.get(
    contentEntryKey("sphere", sphere.system, sphere.id),
  );

  const digests = [
    mainCollEntry?.digest,
    ...allTalents.map((t) => talentCollEntries.get(t.id)?.digest),
    ...feats.map((f) => featCollEntries.get(f.id)?.digest),
    ...sphereDrawbacks.map((d) => drawbackCollEntries.get(d.id)?.digest),
    ...associatedArchetypes.map(
      (a) =>
        rawEntries.get(contentEntryKey("archetype", a.system, a.id))?.digest,
    ),
  ].filter((d): d is string => Boolean(d));
  const combinedDigest = digests.length > 0 ? digests.join(":") : undefined;
  const edition = editionHooks?.getEdition?.(sphere);
  const cacheKey = editionHooks?.cacheKeyOf?.(combinedDigest, edition);

  return {
    params: { system, sphere: sphere.id },
    props: {
      sphere,
      base,
      allTalents,
      feats,
      sections,
      dualSpheres,
      associatedArchetypes,
      sphereDrawbacks,
      mainCollEntry,
      talentCollEntries,
      featCollEntries,
      drawbackCollEntries,
      sourceBook: bookMetaMap.get(sphere.sourceBook),
      bookMetaMap,
      tagMap,
      patchBooks: store.patchBooksOf("sphere", sphere.system, sphere.id),
      edition,
      superseded,
    },
    ...(cacheKey ? { cacheKey } : {}),
  };
}

/**
 * Ruleset-agnostic `getStaticPaths()` builder for `[system]/[sphere]/index.astro`.
 * Site wrappers inject edition hooks, drawback collection, and archetype links.
 */
export function buildSphereStaticPaths<
  TSphere extends SphereEntryLike = SphereEntryLike,
  TTalent extends TalentEntryLike = TalentEntryLike,
  TFeat extends SphereFeatLike = SphereFeatLike,
  TDrawback extends CoreBaseEntry = CoreBaseEntry,
  TEdition = unknown,
>(
  options: BuildSphereStaticPathsOptions<TSphere, TDrawback, TEdition>,
): SphereStaticPath<TSphere, TTalent, TFeat, TDrawback, TEdition>[] {
  const { store, systems } = options;
  const sphereMap = store.of<TSphere>("sphere");
  const pools = buildSpherePools(
    sphereMap,
    store.of<TTalent>("talent").values(),
    store.of<TFeat>("feat").values(),
  );
  const paths: SphereStaticPath<
    TSphere,
    TTalent,
    TFeat,
    TDrawback,
    TEdition
  >[] = [];

  for (const system of systems) {
    const sysSpheres = pools.spheresBySystem.get(system);
    if (!sysSpheres) continue;
    for (const sphere of sysSpheres.values()) {
      paths.push(buildSphereRouteEntry(system, sphere, options, pools));
    }
  }

  return paths;
}

/** Build EntryCard view models for sphere-specific drawbacks without site-specific imports. */
export function buildRenderedSphereDrawbacksCore<
  TDrawback extends CoreBaseEntry = CoreBaseEntry,
>(input: {
  drawbacks: readonly TDrawback[];
  drawbackContentMap: ReadonlyMap<string, unknown>;
  drawbackHtmlMap?: ReadonlyMap<string, string>;
  drawbackBodyMap?: ReadonlyMap<string, string>;
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>;
  tagMap: ReadonlyMap<string, CoreTagEntry>;
  entryPolicy?: EntryPolicy;
  drawbackUrlOf?: (drawback: TDrawback) => string;
  resolveTagIds?: (drawback: TDrawback) => string[];
  supersededDrawbacks?: ReadonlySet<string>;
}): RenderedSphereDrawback[] {
  const policy = input.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  return input.drawbacks.map((drawback) => {
    const entryBook = input.bookMetaMap.get(drawback.sourceBook);
    const summary = resolveEntrySummary(
      drawback.summary,
      input.drawbackBodyMap?.get(drawback.id),
    );
    const bodyHtml = input.drawbackHtmlMap?.get(drawback.id);
    const href = input.drawbackUrlOf
      ? input.drawbackUrlOf(drawback)
      : url(
          `/${drawback.system ?? "power"}/casting-traditions/drawbacks/${drawback.id}/`,
        );
    const tagIds = input.resolveTagIds
      ? input.resolveTagIds(drawback)
      : buildCoreOrderedTagIds(drawback, new Set(), input.tagMap);
    const superseded = Boolean(
      input.supersededDrawbacks?.has(
        systemIdKey(drawback.system ?? "", drawback.id),
      ),
    );
    const provenance = compactProvenance(
      policy.classifyProvenance({
        sourceBook: entryBook,
        entryEdition: drawback.edition,
        system: drawback.system,
        superseded,
      }),
    );

    return {
      id: drawback.id,
      anchorId: `drawback-${drawback.id}`,
      name: drawback.name,
      href,
      sourceBookTitle: entryBook?.title,
      tagIds,
      Content: input.drawbackContentMap.get(drawback.id),
      ...(bodyHtml ? { bodyHtml } : {}),
      provenance,
      ...(summary ? { summary } : {}),
    };
  });
}

function deduplicateOverviewHeading(
  heading: FragmentHeading,
  html: string,
  seenIds: Set<string>,
): { headingId: string; html: string } {
  let headingId = heading.id;
  if (seenIds.has(headingId)) {
    let suffix = 2;
    while (seenIds.has(`${heading.id}-${suffix}`)) suffix += 1;
    headingId = `${heading.id}-${suffix}`;
    return {
      headingId,
      html: html.replace(`id="${heading.id}"`, `id="${headingId}"`),
    };
  }
  return { headingId, html };
}

/**
 * Interleave rendered markdown overview fragments and base-ability cards in
 * marker order, appending any unmarked base abilities at the end.
 */
export function assembleSphereOverview<
  TTalent extends { id: string; name: string },
>(input: {
  rawSegments: readonly BodySegment[];
  markdownHtmlList: readonly string[];
  segmentHeadings: ReadonlyArray<readonly FragmentHeading[]>;
  base: readonly TTalent[];
  reservedSlugs: ReadonlySet<string>;
  findBaseAbility: (
    base: readonly TTalent[],
    segId: string,
  ) => TTalent | undefined;
  buildBaseAbilityItem: (talent: TTalent) => RenderedOverviewItem;
}): {
  overviewItems: RenderedOverviewItem[];
  overviewSub: Array<{ id: string; label: string }>;
} {
  const overviewItems: RenderedOverviewItem[] = [];
  const overviewSub: Array<{ id: string; label: string }> = [];
  const seenHeadingIds = new Set(input.reservedSlugs);
  const remainingBaseIds = new Set(input.base.map((t) => t.id));

  for (let i = 0; i < input.rawSegments.length; i += 1) {
    const seg = input.rawSegments[i];
    if (seg.type === "markdown") {
      let html = input.markdownHtmlList[i] ?? "";
      for (const h of input.segmentHeadings[i] ?? []) {
        const deduped = deduplicateOverviewHeading(h, html, seenHeadingIds);
        html = deduped.html;
        seenHeadingIds.add(deduped.headingId);
        overviewSub.push({ id: deduped.headingId, label: h.label });
      }
      overviewItems.push({ kind: "markdown", html });
      continue;
    }

    const talent = input.findBaseAbility(input.base, seg.id);
    if (!talent) continue;
    remainingBaseIds.delete(talent.id);
    overviewItems.push(input.buildBaseAbilityItem(talent));
    overviewSub.push({ id: talent.id, label: talent.name });
  }

  for (const talent of input.base) {
    if (!remainingBaseIds.has(talent.id)) continue;
    remainingBaseIds.delete(talent.id);
    overviewItems.push(input.buildBaseAbilityItem(talent));
    overviewSub.push({ id: talent.id, label: talent.name });
  }

  return { overviewItems, overviewSub };
}

/** Build the sidebar TOC overview item and grouped catalog/related sections. */
export function buildSphereToc(input: {
  overviewSub: ReadonlyArray<{ id: string; label: string }>;
  sections: readonly SectionResult[];
  talentById: ReadonlyMap<string, { name: string }>;
  featById: ReadonlyMap<string, { name: string }>;
  renderedDrawbacks: ReadonlyArray<{ anchorId: string; name: string }>;
  dualSpheres: readonly DualSphereGroup[];
  associatedArchetypes: readonly AssociatedArchetypeLink[];
}): { overview: TocItem; groups: TocGroup[] } {
  const overview: TocItem = {
    id: "overview",
    label: "Overview",
    sub: input.overviewSub.length > 0 ? [...input.overviewSub] : undefined,
  };

  const groups: TocGroup[] = input.sections.map((sec) => ({
    label: sec.label,
    categories: sec.categories.map((cat) => ({
      id: cat.id,
      label: cat.label,
      sub: cat.entries.map((entryRef) => {
        const entry =
          entryRef.type === "talent"
            ? input.talentById.get(entryRef.id)
            : input.featById.get(entryRef.id);
        return { id: entryRef.id, label: entry?.name ?? entryRef.id };
      }),
    })),
  }));

  const relatedTocCategories: TocItem[] = [];
  if (input.renderedDrawbacks.length > 0) {
    relatedTocCategories.push({
      id: "sphere-drawbacks",
      label: "Sphere Drawbacks",
      sub: input.renderedDrawbacks.map((d) => ({
        id: d.anchorId,
        label: d.name,
      })),
    });
  }
  if (input.dualSpheres.length > 0) {
    relatedTocCategories.push({
      id: "dual-spheres",
      label: "Dual-Spheres",
    });
  }
  if (input.associatedArchetypes.length > 0) {
    relatedTocCategories.push({
      id: "associated-archetypes",
      label: "Associated Archetypes",
    });
  }
  if (relatedTocCategories.length > 0) {
    groups.push({ label: "Related", categories: relatedTocCategories });
  }

  return { overview, groups };
}
