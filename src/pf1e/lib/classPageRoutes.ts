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
  getSystemPaths,
  getSystemSearchFilter,
  isRoutableClassSystem,
  resolveSystem,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import { url as defaultUrl } from "@spheres-wiki/core/lib/url";
import type { CoreArticleEntry as ArticleEntry } from "@spheres-wiki/core/types";
import {
  type ClassProgressionProvider,
  DEFAULT_PF1E_PROGRESSION_PROVIDER,
  type Pf1eProgressionTooltip,
} from "@/pf1e/contracts/classProgression";
import {
  acfClassName,
  archetypeFeatureDetailPath,
  buildClassArchetypeLists,
  type ClassArchetypeLinkItem,
  resolveClassAttachments,
} from "@/pf1e/lib/classAttachments";
import {
  buildFeaturesByLevel,
  computeBAB,
  computeSave,
  formatBAB,
  formatSave,
  isPrestigeClass,
  levelOrdinal,
  parseClassTable,
} from "@/pf1e/lib/classProgression";
import {
  buildFavoredClassBonusIndex,
  FCB_SECTION_ID,
  FCB_SECTION_LABEL,
  type FcbSource,
  isFcbArticle,
} from "@/pf1e/lib/favoredClassBonuses";
import { buildSpecialCell } from "@/pf1e/lib/specialFeatureLink";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
} from "@/pf1e/types";

interface ClassPageEditionHooks<TEdition = unknown> {
  buildClassEdition?: (
    classes: Iterable<ClassEntry>,
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => {
    getEdition: (cls: ClassEntry) => TEdition | undefined;
    isSuperseded: (cls: ClassEntry) => boolean;
  };
  getSupersededTraitIds?: (
    traits: readonly ClassTraitEntry[],
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => Set<string>;
  getSupersededArchetypeIds?: (
    archetypes: readonly ArchetypeEntry[],
    bookMetaMap: ReadonlyMap<string, BookMeta>,
  ) => Set<string>;
  cacheKey?: (
    collEntry: { digest?: string } | undefined,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

export interface Pf1eClassPageProps<TEdition = unknown> {
  cls: ClassEntry;
  classCollEntry: any;
  featureEntries: ClassFeatureEntry[];
  featureCollEntries: Map<string, any>;
  traitEntries: ClassTraitEntry[];
  traitCollEntries: Map<string, any>;
  sourceBook: BookMeta | undefined;
  archetypes: ArchetypeEntry[];
  archetypeFeatures: ArchetypeFeatureEntry[];
  archetypeFeatureCollEntries: Map<string, any>;
  archetypeCollEntries: Map<string, any>;
  tagMap: ReadonlyMap<string, TagEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  patchBooks: readonly string[];
  edition?: TEdition;
  /** Polished reworks replace the Ultimate class, traits, or archetypes */
  superseded: { cls: boolean; traits: Set<string>; archetypes: Set<string> };
  favoredClassBonuses: FcbSource[];
}

interface ClassStaticSources<TEdition = unknown> {
  classMap: ReadonlyMap<string, ClassEntry>;
  classFeatureMap: ReadonlyMap<string, ClassFeatureEntry>;
  classTraitMap: ReadonlyMap<string, ClassTraitEntry>;
  archetypeMap: ReadonlyMap<string, ArchetypeEntry>;
  archetypeFeatureMap: ReadonlyMap<string, ArchetypeFeatureEntry>;
  articleMap: ReadonlyMap<string, ArticleEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, any>;
  entryPolicy?: EntryPolicy;
  editionHooks?: ClassPageEditionHooks<TEdition>;
}

interface RenderedClassTrait {
  trait: ClassTraitEntry;
  Content: any;
  bodyHtml?: string;
  sourceBookTitle: string | null;
}

interface RenderedClassFeature {
  feature: ClassFeatureEntry;
  Content: any;
  bodyHtml?: string;
  traits: RenderedClassTrait[];
  sourceBookTitle: string | null;
}

interface ClassTableRow {
  cells: string[];
  level: number;
}

interface ArchetypeSelectorOption {
  id: string;
  canonicalId?: string;
  name: string;
  desc: string;
  prefSystem?: string;
  provenance?: string;
  compatibleWith?: string[];
}

interface ClassRenderHooks {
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
  progressionProvider?: ClassProgressionProvider;
  entryPolicy?: EntryPolicy;
  articleHrefOf?: (article: ArticleEntry) => string;
  urlFn?: (path: string) => string;
}

export interface Pf1eClassRenderData {
  sysConfig: WikiSystemConfig;
  searchFilter: string;
  pageTitle: string;
  pageDescription: string;
  crumbs: { label: string; href?: string }[];
  ClassContent: any;
  classEdition: string | undefined;
  classProvenance: string | undefined;
  patchBookTitles: string[];
  featureRendered: RenderedClassFeature[];
  allHeaders: string[];
  tableRows: ClassTableRow[];
  isPrestige: boolean;
  progressionTooltips: readonly Pf1eProgressionTooltip[];
  archetypesSectionLabel: string;
  archetypeLinks: ClassArchetypeLinkItem[];
  acfLinks: ClassArchetypeLinkItem[];
  hasArchetypes: boolean;
  hasFcb: boolean;
  hasOutline: boolean;
  tocOverview: TocItem;
  tocGroups: TocGroup[];
  outlineItems: TocItem[];
  archetypeOptions: ArchetypeSelectorOption[];
  archetypeFeatureHrefs: Map<string, string>;
  articleHrefOf?: (article: ArticleEntry) => string;
}

type AcfArchetypeEntry = ArchetypeEntry & {
  _acfDesc: string;
  _acfBody: string;
};

function collectCollEntriesById(
  entries: ReadonlyArray<{ id: string; system: string }>,
  type: string,
  allCollEntries: ReadonlyMap<string, any>,
): Map<string, any> {
  const result = new Map<string, any>();
  for (const item of entries) {
    const entry = allCollEntries.get(
      contentEntryKey(type, item.system, item.id),
    );
    if (entry) result.set(item.id, entry);
  }
  return result;
}

function formatAcfTargetList(
  ids: readonly string[] | undefined,
  featureNameById: ReadonlyMap<string, string>,
): string {
  return (ids ?? [])
    .map((id) => featureNameById.get(id) || id.replace(/-/g, " "))
    .join(", ");
}

function formatAcfDescription(
  af: ArchetypeFeatureEntry,
  featureNameById: ReadonlyMap<string, string>,
): string {
  const replaces = formatAcfTargetList(af.replaces, featureNameById);
  const alters = formatAcfTargetList(af.alters, featureNameById);
  return [
    replaces ? `Replaces: ${replaces}` : "",
    alters ? `Alters: ${alters}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

function buildAcfArchetypeEntries(
  cls: ClassEntry,
  acfFeatures: readonly ArchetypeFeatureEntry[],
  featureEntries: readonly ClassFeatureEntry[],
  allCollEntries: ReadonlyMap<string, any>,
): AcfArchetypeEntry[] {
  const featureNameById = new Map(featureEntries.map((f) => [f.id, f.name]));
  return acfFeatures.map((af) => ({
    id: af.id,
    name: `Alternate Class Feature: ${af.name}`,
    className: acfClassName(af.archetypeId) ?? cls.id,
    system: cls.system,
    sourceBook: af.sourceBook,
    ...(af.edition ? { edition: af.edition } : {}),
    tags: [],
    type: "archetype" as const,
    _acfDesc: formatAcfDescription(af, featureNameById),
    _acfBody:
      allCollEntries.get(contentEntryKey("archetype-feature", af.system, af.id))
        ?.body ?? "",
  }));
}

function collectClassDigests(input: {
  classCollEntry: any;
  favoredClassBonuses: readonly FcbSource[];
  featureEntries: readonly ClassFeatureEntry[];
  featureCollEntries: ReadonlyMap<string, any>;
  traitEntries: readonly ClassTraitEntry[];
  traitCollEntries: ReadonlyMap<string, any>;
  classArchetypes: readonly ArchetypeEntry[];
  archetypeCollEntries: ReadonlyMap<string, any>;
  classArchetypeFeatures: readonly ArchetypeFeatureEntry[];
  archetypeFeatureCollEntries: ReadonlyMap<string, any>;
  allCollEntries: ReadonlyMap<string, any>;
}): string | undefined {
  const digests = [
    input.classCollEntry?.digest,
    ...input.favoredClassBonuses.map(
      ({ article }) =>
        input.allCollEntries.get(
          contentEntryKey("article", article.system, article.id),
        )?.digest,
    ),
    ...input.featureEntries.map(
      (f) => input.featureCollEntries.get(f.id)?.digest,
    ),
    ...input.traitEntries.map((t) => input.traitCollEntries.get(t.id)?.digest),
    ...input.classArchetypes.map(
      (a) => input.archetypeCollEntries.get(a.id)?.digest,
    ),
    ...input.classArchetypeFeatures.map(
      (f) => input.archetypeFeatureCollEntries.get(f.id)?.digest,
    ),
  ].filter(Boolean);
  return digests.length > 0 ? digests.join(":") : undefined;
}

function buildSingleClassPath<TEdition>(
  cls: ClassEntry,
  context: {
    featuresByClassKey: ReadonlyMap<string, ClassFeatureEntry[]>;
    allClassTraits: readonly ClassTraitEntry[];
    allArchetypesList: readonly ArchetypeEntry[];
    allArchetypeFeatures: readonly ArchetypeFeatureEntry[];
    fcbIndex: ReadonlyMap<string, FcbSource[]>;
    bookMetaMap: ReadonlyMap<string, BookMeta>;
    tagMap: ReadonlyMap<string, TagEntry>;
    entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
    allCollEntries: ReadonlyMap<string, any>;
    entryPolicy: EntryPolicy;
    editionApi:
      | {
          getEdition: (cls: ClassEntry) => TEdition | undefined;
          isSuperseded: (cls: ClassEntry) => boolean;
        }
      | undefined;
    supersededTraitIds: Set<string>;
    supersededArchetypeIds: Set<string>;
    cacheKeyFn?: ClassPageEditionHooks<TEdition>["cacheKey"];
  },
) {
  const featureEntries = [
    ...(context.featuresByClassKey.get(systemIdKey(cls.system, cls.id)) ?? []),
  ].sort(compareByLevel);

  const {
    traits: traitEntries,
    archetypes: classArchetypes,
    acfFeatures,
    archetypeFeatures: classArchetypeFeatures,
  } = resolveClassAttachments(cls, featureEntries, {
    classTraits: context.allClassTraits,
    archetypes: context.allArchetypesList,
    archetypeFeatures: context.allArchetypeFeatures,
    bookMetaMap: context.bookMetaMap,
    entryPolicy: context.entryPolicy,
  });

  const featureCollEntries = collectCollEntriesById(
    featureEntries,
    "class-feature",
    context.allCollEntries,
  );
  const traitCollEntries = collectCollEntriesById(
    traitEntries,
    "class-trait",
    context.allCollEntries,
  );
  const acfArchetypes = buildAcfArchetypeEntries(
    cls,
    acfFeatures,
    featureEntries,
    context.allCollEntries,
  );
  const archetypeFeatureCollEntries = collectCollEntriesById(
    classArchetypeFeatures,
    "archetype-feature",
    context.allCollEntries,
  );
  const archetypeCollEntries = collectCollEntriesById(
    classArchetypes,
    "archetype",
    context.allCollEntries,
  );

  const classKey = contentEntryKey("class", cls.system, cls.id);
  const classCollEntry = context.allCollEntries.get(classKey);
  const favoredClassBonuses =
    context.fcbIndex.get(systemIdKey(cls.system, cls.id)) ?? [];
  const digest = collectClassDigests({
    classCollEntry,
    favoredClassBonuses,
    featureEntries,
    featureCollEntries,
    traitEntries,
    traitCollEntries,
    classArchetypes,
    archetypeCollEntries,
    classArchetypeFeatures,
    archetypeFeatureCollEntries,
    allCollEntries: context.allCollEntries,
  });
  const edition = context.editionApi?.getEdition(cls);
  const cacheEntry = context.cacheKeyFn?.(
    digest ? { digest } : undefined,
    edition,
  );

  return {
    params: { system: cls.system, class: cls.id },
    props: {
      cls,
      classCollEntry,
      featureEntries,
      featureCollEntries,
      traitEntries,
      traitCollEntries,
      sourceBook: context.bookMetaMap.get(cls.sourceBook),
      bookMetaMap: context.bookMetaMap,
      tagMap: context.tagMap,
      patchBooks: context.entryPatchSourceBooks.get(classKey) ?? [],
      archetypes: [...classArchetypes, ...acfArchetypes],
      archetypeCollEntries,
      archetypeFeatures: classArchetypeFeatures,
      archetypeFeatureCollEntries,
      edition,
      superseded: {
        cls: context.editionApi?.isSuperseded(cls) ?? false,
        traits: context.supersededTraitIds,
        archetypes: context.supersededArchetypeIds,
      },
      favoredClassBonuses,
    } satisfies Pf1eClassPageProps<TEdition>,
    ...(cacheEntry ?? {}),
  };
}

/** Build static route definitions for all routable PF1e/Spheres class pages. */
export function buildPf1eClassStaticPaths<TEdition = unknown>(
  sources: ClassStaticSources<TEdition>,
) {
  const entryPolicy = sources.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const allClassTraits = [...sources.classTraitMap.values()];
  const allArchetypesList = [...sources.archetypeMap.values()];
  const allArchetypeFeatures = [...sources.archetypeFeatureMap.values()];

  const featuresByClassKey = new Map<string, ClassFeatureEntry[]>();
  for (const feature of sources.classFeatureMap.values()) {
    const key = systemIdKey(feature.system, feature.className);
    const list = featuresByClassKey.get(key) ?? [];
    list.push(feature);
    featuresByClassKey.set(key, list);
  }

  const fcbArticles = [...sources.articleMap.values()]
    .filter(isFcbArticle)
    .map((article) => ({
      article,
      body:
        sources.allCollEntries.get(
          contentEntryKey("article", article.system, article.id),
        )?.body ?? "",
    }));
  const fcbIndex = buildFavoredClassBonusIndex(
    fcbArticles,
    sources.classMap.values(),
    sources.bookMetaMap,
    entryPolicy,
  );

  const editionApi = sources.editionHooks?.buildClassEdition?.(
    sources.classMap.values(),
    sources.bookMetaMap,
  );
  const supersededTraitIds =
    sources.editionHooks?.getSupersededTraitIds?.(
      allClassTraits,
      sources.bookMetaMap,
    ) ?? new Set<string>();
  const supersededArchetypeIds =
    sources.editionHooks?.getSupersededArchetypeIds?.(
      allArchetypesList,
      sources.bookMetaMap,
    ) ?? new Set<string>();

  const routableSystems = new Set(
    getSystemPaths()
      .map((p) => p.params.system)
      .filter(isRoutableClassSystem),
  );
  const classesBySystem = new Map<string, ClassEntry[]>();
  for (const cls of sources.classMap.values()) {
    if (!routableSystems.has(cls.system)) continue;
    const list = classesBySystem.get(cls.system) ?? [];
    list.push(cls);
    classesBySystem.set(cls.system, list);
  }

  const context = {
    featuresByClassKey,
    allClassTraits,
    allArchetypesList,
    allArchetypeFeatures,
    fcbIndex,
    bookMetaMap: sources.bookMetaMap,
    tagMap: sources.tagMap,
    entryPatchSourceBooks: sources.entryPatchSourceBooks,
    allCollEntries: sources.allCollEntries,
    entryPolicy,
    editionApi,
    supersededTraitIds,
    supersededArchetypeIds,
    cacheKeyFn: sources.editionHooks?.cacheKey,
  };

  const paths = [];
  for (const system of routableSystems) {
    for (const cls of classesBySystem.get(system) ?? []) {
      paths.push(buildSingleClassPath(cls, context));
    }
  }
  return paths;
}

function cleanArchetypeDescription(rawText: string): string {
  const firstParagraph =
    rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(
        (line) =>
          line.length > 0 && !/^#{1,6}\s/.test(line) && !/^\|/.test(line),
      ) ?? "";
  const cleaned = firstParagraph
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.length > 150 ? `${cleaned.slice(0, 150)}...` : cleaned;
}

function resolveOptionDescription(arc: ArchetypeEntry, collEntry: any): string {
  const { _acfDesc: acfDesc, _acfBody: acfBody } = arc as ArchetypeEntry & {
    _acfDesc?: string;
    _acfBody?: string;
  };
  if (acfDesc) return acfDesc;
  if (acfBody !== undefined) {
    return cleanArchetypeDescription(acfBody) || "Alternate Class Feature";
  }
  return cleanArchetypeDescription(collEntry?.body ?? "") || arc.name;
}

function buildArchetypeSelectorOptions(
  archetypes: readonly ArchetypeEntry[],
  archetypeCollEntries: ReadonlyMap<string, any>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  classEdition: string | undefined,
  supersededArchetypes: ReadonlySet<string>,
  entryPolicy: EntryPolicy,
): ArchetypeSelectorOption[] {
  return archetypes.map((arc) => {
    const collEntry = archetypeCollEntries.get(arc.id);
    const superseded = supersededArchetypes.has(
      systemIdKey(arc.system, arc.id),
    );
    const rawProvenance = entryPolicy.classifyChildProvenance
      ? entryPolicy.classifyChildProvenance({
          sourceBook: bookMetaMap.get(arc.sourceBook),
          entryEdition: arc.edition,
          system: arc.system,
          ownerEdition: classEdition,
          superseded,
        })
      : entryPolicy.classifyProvenance({
          sourceBook: bookMetaMap.get(arc.sourceBook),
          entryEdition: arc.edition,
          system: arc.system,
          superseded,
        });
    const provenance = compactProvenance(rawProvenance);
    return {
      id: arc.id,
      canonicalId: arc.canonicalId,
      name: arc.name,
      desc: resolveOptionDescription(arc, collEntry),
      prefSystem: provenance ? arc.system : undefined,
      provenance,
      compatibleWith: arc.compatibleWith,
    };
  });
}

function buildClassTableData(
  cls: ClassEntry,
  featureEntries: readonly ClassFeatureEntry[],
  progressionProvider: ClassProgressionProvider,
): {
  allHeaders: string[];
  tableRows: ClassTableRow[];
  isPrestige: boolean;
  progressionTooltips: readonly Pf1eProgressionTooltip[];
} {
  const classTable = parseClassTable(cls.classTable as string | undefined);
  const featuresByLevel = buildFeaturesByLevel([...featureEntries]);
  const progression = progressionProvider.getProgression(cls);
  const maxLevel = cls.maxLevel ?? 20;
  const isPrestige = isPrestigeClass(cls);
  const saveHeaders = classTable?.customSaveHeaders ?? [
    "Fort Save",
    "Ref Save",
    "Will Save",
  ];
  const allHeaders: string[] = [
    "Level",
    "Base Attack Bonus",
    ...saveHeaders,
    "Special",
    ...progression.headers,
    ...(classTable?.extraHeaders || []),
  ];
  const baseFeatureNameMap = new Map(featureEntries.map((f) => [f.id, f.name]));
  const tableRows: ClassTableRow[] = [];

  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    const bab = computeBAB(lvl, cls.babProgression ?? "3/4");
    const saveCells = classTable?.customSaveRows?.[lvl] ?? [
      formatSave(
        computeSave(lvl, cls.fortSaveProgression ?? "poor", isPrestige),
      ),
      formatSave(
        computeSave(lvl, cls.refSaveProgression ?? "poor", isPrestige),
      ),
      formatSave(
        computeSave(lvl, cls.willSaveProgression ?? "poor", isPrestige),
      ),
    ];
    const special = buildSpecialCell(
      featuresByLevel[lvl] || [],
      classTable?.specialSource?.[lvl],
      baseFeatureNameMap,
    );
    const extraVals = classTable?.extraRowData?.[lvl] || [];
    const paddedExtras = (classTable?.extraHeaders || []).map(
      (_, i) => extraVals[i] || "—",
    );
    tableRows.push({
      level: lvl,
      cells: [
        levelOrdinal(lvl),
        formatBAB(bab),
        ...saveCells,
        special,
        ...progression.cellsAtLevel(lvl),
        ...paddedExtras,
      ],
    });
  }

  return {
    allHeaders,
    tableRows,
    isPrestige,
    progressionTooltips: progression.tooltips,
  };
}

function buildClassTocData(input: {
  hasClassTable: boolean;
  featureRendered: readonly RenderedClassFeature[];
  archetypeLinks: readonly ClassArchetypeLinkItem[];
  acfLinks: readonly ClassArchetypeLinkItem[];
  archetypesTocLabel: string;
  favoredClassBonuses: readonly FcbSource[];
}): {
  hasArchetypes: boolean;
  hasFcb: boolean;
  hasOutline: boolean;
  tocOverview: TocItem;
  tocGroups: TocGroup[];
  outlineItems: TocItem[];
} {
  const tocOverview: TocItem = { id: "overview", label: "Overview" };
  const tableTocItem: TocItem = { id: "class-table", label: "Class Table" };
  const tocGroups: TocGroup[] = [];

  if (input.hasClassTable) {
    tocGroups.push({ label: "Progression", categories: [tableTocItem] });
  }
  if (input.featureRendered.length > 0) {
    tocGroups.push({
      label: "Class Features",
      categories: input.featureRendered.map(({ feature, traits }) => {
        const minLevel = Array.isArray(feature.level)
          ? Math.min(...feature.level)
          : feature.level;
        return {
          id: feature.id,
          label: feature.name,
          meta: `${minLevel}${ordinal(minLevel)}`,
          sub:
            traits.length > 0
              ? traits.map(({ trait }) => ({
                  id: trait.id,
                  label: trait.name,
                }))
              : undefined,
        };
      }),
    });
  }

  const hasArchetypes =
    input.archetypeLinks.length > 0 || input.acfLinks.length > 0;
  const archetypesTocItem: TocItem = {
    id: "archetypes",
    label: input.archetypesTocLabel,
  };
  const hasFcb = input.favoredClassBonuses.length > 0;
  const fcbTocItem: TocItem = { id: FCB_SECTION_ID, label: FCB_SECTION_LABEL };
  const classOptionsCategories: TocItem[] = [
    ...(hasArchetypes ? [archetypesTocItem] : []),
    ...(hasFcb ? [fcbTocItem] : []),
  ];
  if (classOptionsCategories.length > 0) {
    tocGroups.push({
      label: "Class Options",
      categories: classOptionsCategories,
    });
  }

  const hasOutline =
    input.hasClassTable ||
    input.featureRendered.length > 0 ||
    hasArchetypes ||
    hasFcb;
  const outlineItems: TocItem[] = [
    tocOverview,
    ...(input.hasClassTable ? [tableTocItem] : []),
    ...input.featureRendered.map(({ feature }) => ({
      id: feature.id,
      label: feature.name,
    })),
    ...(hasArchetypes ? [archetypesTocItem] : []),
    ...(hasFcb ? [fcbTocItem] : []),
  ];

  return {
    hasArchetypes,
    hasFcb,
    hasOutline,
    tocOverview,
    tocGroups,
    outlineItems,
  };
}

function buildArchetypeFeatureHrefs(
  cls: ClassEntry,
  archetypes: readonly ArchetypeEntry[],
  archetypeFeatures: readonly ArchetypeFeatureEntry[],
  urlFn: (path: string) => string,
): Map<string, string> {
  const archetypeClassById = new Map(
    archetypes.map((arc) => [arc.id, arc.className]),
  );
  return new Map(
    archetypeFeatures.map((af) => {
      const ownerClass = af.isAlternateClassFeature
        ? (acfClassName(af.archetypeId) ?? cls.id)
        : (archetypeClassById.get(af.archetypeId) ?? cls.id);
      return [af.id, urlFn(archetypeFeatureDetailPath(af, ownerClass))];
    }),
  );
}

/**
 * Prepare all rendered bodies, table progression, TOC, archetype selector
 * options, and metadata for a PF1e/Spheres class page.
 */
export async function preparePf1eClassRenderData(
  props: Pf1eClassPageProps & { system: string },
  hooks: ClassRenderHooks,
): Promise<Pf1eClassRenderData> {
  const {
    system,
    cls,
    classCollEntry,
    featureEntries,
    featureCollEntries,
    traitEntries,
    traitCollEntries,
    sourceBook,
    bookMetaMap,
    patchBooks,
    archetypes = [],
    archetypeCollEntries = new Map(),
    archetypeFeatures = [],
    superseded,
    favoredClassBonuses,
  } = props;
  const entryPolicy = hooks.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const progressionProvider =
    hooks.progressionProvider ?? DEFAULT_PF1E_PROGRESSION_PROVIDER;
  const urlFn = hooks.urlFn ?? defaultUrl;

  const sysConfig = resolveSystem(system);
  if (!sysConfig) {
    throw new Error(`Unknown system "${system}"`);
  }
  const searchFilter = getSystemSearchFilter(system);
  const classEdition = entryPolicy.resolveEntryEdition
    ? entryPolicy.resolveEntryEdition({
        sourceBook,
        entryEdition: cls.edition,
        system: cls.system,
      })
    : (cls.edition ?? sourceBook?.edition);
  const sourceTitle = (sb: string) => bookMetaMap.get(sb)?.title ?? null;

  const [ClassContent, featureRendered] = await Promise.all([
    hooks.renderEntryContent(classCollEntry),
    Promise.all(
      featureEntries.map(async (feature): Promise<RenderedClassFeature> => {
        const featureTraits = traitEntries.filter(
          (trait) => trait.featureId === feature.id,
        );
        const [rendered, traits] = await Promise.all([
          hooks.renderEmbeddedBody(featureCollEntries.get(feature.id), {
            edition: feature.edition ?? classEdition,
            system: feature.system,
            minHeadingDepth: 3,
            headingIdPrefix: feature.id,
          }),
          Promise.all(
            featureTraits.map(async (trait): Promise<RenderedClassTrait> => {
              const tRendered = await hooks.renderEmbeddedBody(
                traitCollEntries.get(trait.id),
                {
                  edition: trait.edition ?? classEdition,
                  system: trait.system,
                  minHeadingDepth: 4,
                  headingIdPrefix: trait.id,
                },
              );
              return {
                trait,
                Content: tRendered.Content,
                bodyHtml: tRendered.bodyHtml,
                sourceBookTitle: sourceTitle(trait.sourceBook),
              };
            }),
          ),
        ]);
        return {
          feature,
          Content: rendered.Content,
          bodyHtml: rendered.bodyHtml,
          traits,
          sourceBookTitle: sourceTitle(feature.sourceBook),
        };
      }),
    ),
  ]);

  const { allHeaders, tableRows, isPrestige, progressionTooltips } =
    buildClassTableData(cls, featureEntries, progressionProvider);

  const classProvenance = compactProvenance(
    entryPolicy.classifyProvenance({
      sourceBook,
      entryEdition: cls.edition,
      system: cls.system,
      superseded: superseded.cls,
    }),
  );
  const patchBookTitles = resolvePatchBookTitles(patchBooks, bookMetaMap);

  const {
    archetypeLinks,
    acfLinks,
    sectionLabel: archetypesSectionLabel,
    tocLabel: archetypesTocLabel,
  } = buildClassArchetypeLists({
    classSystem: cls.system,
    classId: cls.id,
    classEdition,
    archetypes: archetypes.filter((arc) => !("_acfDesc" in arc)),
    acfFeatures: archetypeFeatures.filter(
      (af) => af.isAlternateClassFeature === true,
    ),
    bookMetaMap,
    supersededArchetypeKeys: superseded.archetypes,
    entryPolicy,
  });

  const toc = buildClassTocData({
    hasClassTable: tableRows.length > 0,
    featureRendered,
    archetypeLinks,
    acfLinks,
    archetypesTocLabel,
    favoredClassBonuses,
  });

  const archetypeOptions = buildArchetypeSelectorOptions(
    archetypes,
    archetypeCollEntries,
    bookMetaMap,
    classEdition,
    superseded.archetypes,
    entryPolicy,
  );
  const archetypeFeatureHrefs = buildArchetypeFeatureHrefs(
    cls,
    archetypes,
    archetypeFeatures,
    urlFn,
  );

  const classRole = isPrestige ? "prestige class" : "class";
  const classSubtitle = cls.subtitle ? ` — ${cls.subtitle}` : "";
  const classSourceNote = sourceBook?.title
    ? ` Source: ${sourceBook.title}.`
    : "";

  return {
    sysConfig,
    searchFilter,
    pageTitle: `${cls.name} — ${sysConfig.label} Wiki`,
    pageDescription:
      cls.summary ??
      cls.description ??
      `${cls.name}${classSubtitle} — ${sysConfig.label} ${classRole} guide, progression table, and class features.${classSourceNote}`,
    crumbs: [
      { label: "Home", href: urlFn("/") },
      { label: sysConfig.label, href: urlFn(`/${system}/`) },
      { label: cls.name },
    ],
    ClassContent,
    classEdition,
    classProvenance,
    patchBookTitles,
    featureRendered,
    allHeaders,
    tableRows,
    isPrestige,
    progressionTooltips,
    archetypesSectionLabel,
    archetypeLinks,
    acfLinks,
    ...toc,
    archetypeOptions,
    archetypeFeatureHrefs,
    articleHrefOf: hooks.articleHrefOf,
  };
}
