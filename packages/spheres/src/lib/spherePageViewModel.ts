// Pure ruleset-agnostic view-model assembly for SpherePageShell.astro.
// Zero dependencies on `@/pf1e/`, `@spheres-wiki/pf1e`, `@/spheres/`, or `@/config/`.

import type {
  CoreBaseEntry,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import type { RenderedHeading } from "@spheres-wiki/core/lib/articleToc";
import { resolvePatchBookTitles } from "@spheres-wiki/core/lib/bookCuration";
import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import { compactProvenance } from "@spheres-wiki/core/lib/preferencesUi";
import {
  createMarkdownRenderer,
  type FragmentHeading,
} from "@spheres-wiki/core/lib/renderBody";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import {
  getSystemSearchFilter,
  resolveSystem,
} from "@spheres-wiki/core/lib/systems";
import { buildCoreOrderedTagIds } from "@spheres-wiki/core/lib/tags";
import { url } from "@spheres-wiki/core/lib/url";
import {
  buildRenderedSphereSectionsCore,
  buildSphereFilterFacetsCore,
  buildSphereMetaDescription,
} from "./sphereCatalog";
import { findBaseAbilityByMarker, splitBodyOnMarkers } from "./sphereMarkers";
import {
  assembleSphereOverview,
  buildRenderedSphereDrawbacksCore,
  buildSphereToc,
  type RenderedOverviewItem,
  type SpherePageProps,
} from "./spherePageRoutes";
import type {
  CoreBookMeta,
  SphereFeatLike,
  TalentEntryLike,
} from "./sphereTypes";

export interface SphereMarkdownRendererHooks {
  readonly renderMarkdownFragment: (
    markdown: string,
    options?: {
      edition?: string;
      system?: string;
      headings?: FragmentHeading[];
      usedSlugs?: Set<string>;
      minHeadingDepth?: number;
    },
  ) => Promise<string>;
  readonly renderEmbeddedMarkdownBody: (
    entry: any,
    renderFn: any,
    options: {
      edition?: string;
      system?: string;
      minHeadingDepth: number;
      headingIdPrefix?: string;
    },
  ) => Promise<{ Content: any; bodyHtml?: string }>;
}

export interface SphereShellPolicy {
  readonly entryPolicy?: EntryPolicy;
  readonly resolveTagIds?: (
    entry: TalentEntryLike | SphereFeatLike | CoreBaseEntry,
    sphereId: string,
  ) => string[];
  readonly advancedTierLabel?: (system: string) => string;
  readonly talentUrlOf?: (talent: TalentEntryLike) => string;
  readonly featUrlOf?: (feat: SphereFeatLike) => string;
  readonly drawbackUrlOf?: (drawback: CoreBaseEntry) => string;
}

export interface SphereShellSiteConfig {
  readonly systemLabel?: string;
  readonly searchFilter?: string;
  readonly siteName?: string;
  readonly extraEarlyBootScripts?: readonly string[];
}

type RenderEntryFn = (
  entry: any,
) => Promise<{ Content: any; headings: RenderedHeading[] }>;

interface BuildSpherePageViewModelInput {
  system: string;
  page: SpherePageProps;
  policy?: SphereShellPolicy;
  markdownRenderer?: SphereMarkdownRendererHooks;
  site?: SphereShellSiteConfig;
  renderFn: RenderEntryFn;
}

function bodyMapOf(
  entries: ReadonlyMap<string, RawCollectionEntry>,
): Map<string, string> {
  return new Map<string, string>(
    [...entries].map(([id, entry]) => [id, entry.body ?? ""]),
  );
}

function splitRendered(
  entries: ReadonlyArray<
    readonly [string, { Content: unknown; bodyHtml?: string }]
  >,
): { contentMap: Map<string, unknown>; htmlMap: Map<string, string> } {
  const contentMap = new Map<string, unknown>();
  const htmlMap = new Map<string, string>();
  for (const [id, rendered] of entries) {
    if (rendered.Content) contentMap.set(id, rendered.Content);
    if (rendered.bodyHtml) htmlMap.set(id, rendered.bodyHtml);
  }
  return { contentMap, htmlMap };
}

/** Render all sphere markdown pools and assemble the SpherePageShell view model. */
export async function buildSpherePageViewModel(
  input: BuildSpherePageViewModelInput,
) {
  const { system, page, policy = {}, markdownRenderer, site, renderFn } = input;
  const {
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
    sourceBook,
    bookMetaMap,
    tagMap,
    patchBooks,
    superseded,
  } = page;
  const entryPolicy = policy.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const sysConfig = resolveSystem(system);
  const systemLabel = site?.systemLabel ?? sysConfig?.label ?? system;
  const searchFilter = site?.searchFilter ?? getSystemSearchFilter(system);

  const renderer = markdownRenderer ?? createMarkdownRenderer();
  const renderFragment = renderer.renderMarkdownFragment;
  const renderEmbedded = renderer.renderEmbeddedMarkdownBody;

  const talentById = new Map(allTalents.map((t) => [t.id, t]));
  const featById = new Map(feats.map((f) => [f.id, f]));
  const sectionTalents = allTalents.filter((t) => t.tier !== "base");

  const sphereEdition = entryPolicy.resolveEntryEdition
    ? entryPolicy.resolveEntryEdition({
        sourceBook,
        entryEdition: sphere.edition,
        system: sphere.system,
      })
    : (sphere.edition ?? sourceBook?.edition);

  const rawSegments = mainCollEntry
    ? splitBodyOnMarkers(mainCollEntry.body)
    : [];
  const reservedSlugs = new Set<string>([
    "overview",
    "sphere-catalog",
    "sphere-drawbacks",
    "dual-spheres",
    "associated-archetypes",
    ...allTalents.map((t) => t.id),
    ...feats.map((f) => f.id),
    ...sections.flatMap((sec) => sec.categories.map((cat) => cat.id)),
  ]);
  const segmentHeadings: FragmentHeading[][] = rawSegments.map(() => []);

  const [
    markdownHtmlList,
    talentRenderedList,
    featRenderedList,
    drawbackRenderedList,
  ] = await Promise.all([
    Promise.all(
      rawSegments.map(async (seg, index) =>
        seg.type === "markdown"
          ? await renderFragment(seg.text, {
              edition: sphereEdition,
              system: sphere.system,
              headings: segmentHeadings[index],
              usedSlugs: new Set(reservedSlugs),
              minHeadingDepth: 2,
            })
          : "",
      ),
    ),
    Promise.all(
      [...talentCollEntries].map(async ([id, entry]) => {
        const t = talentById.get(id);
        const rendered = await renderEmbedded(entry, renderFn, {
          edition: t?.edition ?? sphereEdition,
          system: t?.system ?? sphere.system,
          minHeadingDepth: t?.tier === "base" ? 3 : 4,
          headingIdPrefix: id,
        });
        return [id, rendered] as const;
      }),
    ),
    Promise.all(
      [...featCollEntries].map(async ([id, entry]) => {
        const f = featById.get(id);
        const rendered = await renderEmbedded(entry, renderFn, {
          edition: f?.edition ?? sphereEdition,
          system: f?.system ?? sphere.system,
          minHeadingDepth: 4,
          headingIdPrefix: id,
        });
        return [id, rendered] as const;
      }),
    ),
    Promise.all(
      [...drawbackCollEntries].map(async ([id, entry]) => {
        const rendered = await renderEmbedded(entry, renderFn, {
          edition: sphereEdition,
          system: sphere.system,
          minHeadingDepth: 4,
          headingIdPrefix: id,
        });
        return [id, rendered] as const;
      }),
    ),
  ]);

  const talentBodyMap = bodyMapOf(talentCollEntries);
  const featBodyMap = bodyMapOf(featCollEntries);
  const drawbackBodyMap = bodyMapOf(drawbackCollEntries);
  const { contentMap: talentContentMap, htmlMap: talentHtmlMap } =
    splitRendered(talentRenderedList);
  const { contentMap: featContentMap, htmlMap: featHtmlMap } =
    splitRendered(featRenderedList);
  const { contentMap: drawbackContentMap, htmlMap: drawbackHtmlMap } =
    splitRendered(drawbackRenderedList);

  const classifyBaseProvenance = (
    t: TalentEntryLike,
    tBook: CoreBookMeta | undefined,
  ): string | undefined => {
    const isSuperseded = superseded.talents.has(systemIdKey(t.system, t.id));
    const raw = entryPolicy.classifyChildProvenance
      ? entryPolicy.classifyChildProvenance({
          sourceBook: tBook,
          entryEdition: t.edition,
          system: t.system,
          ownerEdition: sphereEdition,
          superseded: isSuperseded,
        })
      : entryPolicy.classifyProvenance({
          sourceBook: tBook,
          entryEdition: t.edition,
          system: t.system,
          superseded: isSuperseded,
        });
    return compactProvenance(raw);
  };

  const buildBaseAbilityItem = (t: TalentEntryLike): RenderedOverviewItem => {
    const tBook = bookMetaMap.get(t.sourceBook);
    const summary = resolveEntrySummary(t.summary, talentBodyMap.get(t.id));
    const href = policy.talentUrlOf
      ? policy.talentUrlOf(t)
      : url(`/${system}/${sphere.id}/${t.id}/`);
    const tagIds = policy.resolveTagIds
      ? policy.resolveTagIds(t, sphere.id)
      : buildCoreOrderedTagIds(t, new Set(["talent", t.tier]), tagMap);
    return {
      kind: "base-ability",
      id: t.id,
      name: t.name,
      href,
      sourceBookTitle: tBook?.title,
      tagIds,
      Content: talentContentMap.get(t.id),
      bodyHtml: talentHtmlMap.get(t.id),
      ...(summary ? { summary } : {}),
      provenance: classifyBaseProvenance(t, tBook),
    };
  };

  const { overviewItems, overviewSub } = assembleSphereOverview({
    rawSegments,
    markdownHtmlList,
    segmentHeadings,
    base,
    reservedSlugs,
    findBaseAbility: findBaseAbilityByMarker,
    buildBaseAbilityItem,
  });

  const rawDescription = mainCollEntry?.data?.description as string | undefined;
  const metaDescription = buildSphereMetaDescription(
    sphere.name,
    systemLabel,
    rawDescription,
    site?.siteName,
  );
  const { facets, entryFilterTags } = buildSphereFilterFacetsCore({
    system,
    sphere,
    sectionTalents,
    feats,
    tagMap,
    bookMetaMap,
    advancedTierLabel: policy.advancedTierLabel,
    resolveTagIds: policy.resolveTagIds,
  });
  const totalCatalogEntries = sectionTalents.length + feats.length;
  const showWorkbench = totalCatalogEntries > 0;
  const showOverviewJump =
    showWorkbench && (mainCollEntry?.body?.length ?? 0) > 1500;

  const renderedSections = buildRenderedSphereSectionsCore({
    system,
    sphereId: sphere.id,
    sections,
    talentById,
    featById,
    talentContentMap,
    featContentMap,
    talentHtmlMap,
    featHtmlMap,
    talentBodyMap,
    featBodyMap,
    entryFilterTags,
    bookMetaMap,
    tagMap,
    entryPolicy,
    talentUrlOf: policy.talentUrlOf,
    featUrlOf: policy.featUrlOf,
    resolveTagIds: policy.resolveTagIds,
    isSuperseded: (entry) => {
      const set = entry.type === "feat" ? superseded.feats : superseded.talents;
      return set.has(systemIdKey(entry.system, entry.id));
    },
  });

  const resolveDrawbackTags = policy.resolveTagIds;
  const renderedDrawbacks = buildRenderedSphereDrawbacksCore({
    drawbacks: sphereDrawbacks,
    drawbackContentMap,
    drawbackHtmlMap,
    drawbackBodyMap,
    bookMetaMap,
    tagMap,
    entryPolicy,
    drawbackUrlOf: policy.drawbackUrlOf,
    resolveTagIds: resolveDrawbackTags
      ? (d) => resolveDrawbackTags(d, sphere.id)
      : undefined,
    supersededDrawbacks: superseded.drawbacks,
  });

  const { overview, groups } = buildSphereToc({
    overviewSub,
    sections,
    talentById,
    featById,
    renderedDrawbacks,
    dualSpheres,
    associatedArchetypes,
  });

  const sphereProvenance = compactProvenance(
    entryPolicy.classifyProvenance({
      sourceBook,
      entryEdition: sphere.edition,
      system: sphere.system,
      superseded: superseded.sphere,
    }),
  );

  return {
    systemLabel,
    searchFilter,
    rawDescription,
    metaDescription,
    overviewItems,
    overviewSub,
    facets,
    showWorkbench,
    showOverviewJump,
    renderedSections,
    renderedDrawbacks,
    overview,
    groups,
    sphereProvenance,
    patchBookTitles: resolvePatchBookTitles(patchBooks, bookMetaMap),
  };
}
