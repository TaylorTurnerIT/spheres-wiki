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
import { escapeHtml } from "@spheres-wiki/core/lib/html";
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
import type {
  CoreArticleEntry as ArticleEntry,
  TocGroup,
  TocItem,
} from "@spheres-wiki/core/types";
import {
  type ClassProgressionProvider,
  DEFAULT_PF1E_PROGRESSION_PROVIDER,
  type Pf1eProgressionTooltip,
} from "../contracts/classProgression";
import type {
  Pf1eArchetypeEntry as ArchetypeEntry,
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
  Pf1eClassTraitEntry as ClassTraitEntry,
  Pf1eContentComponent,
} from "../types";
import {
  archetypeFeatureDetailPath,
  buildClassArchetypeLists,
  buildClassAttachmentIndex,
  type ClassArchetypeLinkItem,
  type ClassAttachmentIndex,
  type FeatureAliasMap,
  resolveClassAttachments,
} from "./classAttachments";
import {
  buildFeaturesByLevel,
  computeBAB,
  computeSave,
  formatBAB,
  formatSave,
  isPrestigeClass,
  levelOrdinal,
  parseClassTable,
} from "./classProgression";
import {
  buildFavoredClassBonusIndex,
  FCB_SECTION_ID,
  FCB_SECTION_LABEL,
  type FcbSource,
  isFcbArticle,
} from "./favoredClassBonuses";
import {
  acfClassName,
  classifyChildProvenance,
  collectCollEntriesById,
  resolveEntryEdition,
} from "./pf1eEntryHelpers";
import { buildSpecialCell } from "./specialFeatureLink";

/** Discriminated selector option for a real class archetype. */
export interface StandardArchetype<
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
> {
  readonly kind: "archetype";
  readonly entry: TArchetype;
}

/** Discriminated selector option representing a standalone Alternate Class Feature group. */
export interface AlternateClassFeatureGroup {
  readonly kind: "acf";
  readonly id: string;
  readonly name: string;
  readonly className: string;
  readonly system: string;
  readonly sourceBook: string;
  readonly edition?: string;
  readonly description: string;
  readonly body: string;
}

/** Discriminated union of selectable archetype/ACF entries on a class page. */
export type ClassArchetypeOption<
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
> = StandardArchetype<TArchetype> | AlternateClassFeatureGroup;

/** Pre-rendered archetype feature payload forwarded to `ArchetypeSwapper.astro`. */
export interface RenderedArchetypeFeature<
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
> {
  readonly feature: TArchetypeFeature;
  readonly Content: Pf1eContentComponent;
  readonly bodyHtml?: string;
}

interface ClassPageEditionHooks<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TBook extends BookMeta = BookMeta,
> {
  buildClassEdition?: (
    classes: Iterable<TClass>,
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => {
    getEdition: (cls: TClass) => TEdition | undefined;
    isSuperseded: (cls: TClass) => boolean;
  };
  getSupersededTraitIds?: (
    traits: readonly TTrait[],
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => Set<string>;
  getSupersededArchetypeIds?: (
    archetypes: readonly TArchetype[],
    bookMetaMap: ReadonlyMap<string, TBook>,
  ) => Set<string>;
  cacheKey?: (
    collEntry: { digest?: string } | undefined,
    edition: TEdition | undefined,
  ) => Record<string, unknown>;
}

export interface Pf1eClassPageProps<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  cls: TClass;
  classCollEntry: RawCollectionEntry | undefined;
  featureEntries: TClassFeature[];
  featureCollEntries: Map<string, RawCollectionEntry>;
  traitEntries: TTrait[];
  traitCollEntries: Map<string, RawCollectionEntry>;
  sourceBook: TBook | undefined;
  archetypes: ClassArchetypeOption<TArchetype>[];
  archetypeFeatures: TArchetypeFeature[];
  archetypeFeatureCollEntries: Map<string, RawCollectionEntry>;
  archetypeCollEntries: Map<string, RawCollectionEntry>;
  tagMap: ReadonlyMap<string, TTag>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  patchBooks: readonly string[];
  edition?: TEdition;
  /** Polished reworks replace the Ultimate class, traits, or archetypes */
  superseded: { cls: boolean; traits: Set<string>; archetypes: Set<string> };
  favoredClassBonuses: FcbSource[];
}

interface ClassStaticSources<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
> {
  classMap: ReadonlyMap<string, TClass>;
  classFeatureMap: ReadonlyMap<string, TClassFeature>;
  classTraitMap: ReadonlyMap<string, TTrait>;
  archetypeMap: ReadonlyMap<string, TArchetype>;
  archetypeFeatureMap: ReadonlyMap<string, TArchetypeFeature>;
  articleMap: ReadonlyMap<string, ArticleEntry>;
  bookMetaMap: ReadonlyMap<string, TBook>;
  tagMap: ReadonlyMap<string, TTag>;
  entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  entryPolicy?: EntryPolicy;
  featureAliases?: FeatureAliasMap;
  editionHooks?: ClassPageEditionHooks<
    TEdition,
    TClass,
    TTrait,
    TArchetype,
    TBook
  >;
}

interface RenderedClassTrait {
  trait: ClassTraitEntry;
  Content: Pf1eContentComponent;
  bodyHtml?: string;
  sourceBookTitle: string | null;
}

interface RenderedClassFeature {
  feature: ClassFeatureEntry;
  Content: Pf1eContentComponent;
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
  progressionProvider?: ClassProgressionProvider;
  entryPolicy?: EntryPolicy;
  articleHrefOf?: (article: ArticleEntry) => string;
  urlFn?: (path: string) => string;
  /** Skip inline archetype feature rendering when served via a lazy JSON endpoint. */
  skipArchetypeFeatureRender?: boolean;
}

export interface Pf1eClassRenderData {
  sysConfig: WikiSystemConfig;
  searchFilter: string;
  pageTitle: string;
  pageDescription: string;
  crumbs: { label: string; href?: string }[];
  ClassContent: Pf1eContentComponent;
  classEdition: string | undefined;
  classProvenance: string | undefined;
  patchBookTitles: string[];
  featureRendered: RenderedClassFeature[];
  renderedArchetypeFeatures: RenderedArchetypeFeature[];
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

function buildAcfGroups(
  cls: ClassEntry,
  acfFeatures: readonly ArchetypeFeatureEntry[],
  featureEntries: readonly ClassFeatureEntry[],
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>,
): AlternateClassFeatureGroup[] {
  const featureNameById = new Map(featureEntries.map((f) => [f.id, f.name]));
  return acfFeatures.map((af) => ({
    kind: "acf",
    id: af.id,
    name: `Alternate Class Feature: ${af.name}`,
    className: acfClassName(af.archetypeId) ?? cls.id,
    system: cls.system,
    sourceBook: af.sourceBook,
    ...(af.edition ? { edition: af.edition } : {}),
    description: formatAcfDescription(af, featureNameById),
    body:
      allCollEntries.get(contentEntryKey("archetype-feature", af.system, af.id))
        ?.body ?? "",
  }));
}

function collectClassDigests(input: {
  classCollEntry: RawCollectionEntry | undefined;
  favoredClassBonuses: readonly FcbSource[];
  featureEntries: readonly ClassFeatureEntry[];
  featureCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  traitEntries: readonly ClassTraitEntry[];
  traitCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  classArchetypes: readonly ArchetypeEntry[];
  archetypeCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  classArchetypeFeatures: readonly ArchetypeFeatureEntry[];
  archetypeFeatureCollEntries: ReadonlyMap<string, RawCollectionEntry>;
  allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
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

function buildSingleClassPath<
  TEdition,
  TClass extends ClassEntry,
  TClassFeature extends ClassFeatureEntry,
  TTrait extends ClassTraitEntry,
  TArchetype extends ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry,
  TBook extends BookMeta,
  TTag extends TagEntry,
>(
  cls: TClass,
  context: {
    featuresByClassKey: ReadonlyMap<string, TClassFeature[]>;
    attachmentIndex: ClassAttachmentIndex<
      TTrait,
      TArchetype,
      TArchetypeFeature
    >;
    fcbIndex: ReadonlyMap<string, FcbSource[]>;
    bookMetaMap: ReadonlyMap<string, TBook>;
    tagMap: ReadonlyMap<string, TTag>;
    entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
    allCollEntries: ReadonlyMap<string, RawCollectionEntry>;
    entryPolicy: EntryPolicy;
    featureAliases?: FeatureAliasMap;
    editionApi:
      | {
          getEdition: (cls: TClass) => TEdition | undefined;
          isSuperseded: (cls: TClass) => boolean;
        }
      | undefined;
    supersededTraitIds: Set<string>;
    supersededArchetypeIds: Set<string>;
    cacheKeyFn?: ClassPageEditionHooks<
      TEdition,
      TClass,
      TTrait,
      TArchetype,
      TBook
    >["cacheKey"];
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
    classTraits: [],
    archetypes: [],
    archetypeFeatures: [],
    bookMetaMap: context.bookMetaMap,
    entryPolicy: context.entryPolicy,
    featureAliases: context.featureAliases,
    index: context.attachmentIndex,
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
  const standardArchetypes: StandardArchetype<TArchetype>[] =
    classArchetypes.map((entry) => ({ kind: "archetype", entry }));
  const acfGroups = buildAcfGroups(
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
      archetypes: [...standardArchetypes, ...acfGroups],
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
    } satisfies Pf1eClassPageProps<
      TEdition,
      TClass,
      TClassFeature,
      TTrait,
      TArchetype,
      TArchetypeFeature,
      TBook,
      TTag
    >,
    ...(cacheEntry ?? {}),
  };
}

/** Build static route definitions for all routable PF1e/Spheres class pages. */
export function buildPf1eClassStaticPaths<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(
  sources: ClassStaticSources<
    TEdition,
    TClass,
    TClassFeature,
    TTrait,
    TArchetype,
    TArchetypeFeature,
    TBook,
    TTag
  >,
) {
  const entryPolicy = sources.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const allClassTraits = [...sources.classTraitMap.values()];
  const allArchetypesList = [...sources.archetypeMap.values()];
  const allArchetypeFeatures = [...sources.archetypeFeatureMap.values()];

  const attachmentIndex = buildClassAttachmentIndex({
    classTraits: allClassTraits,
    archetypes: allArchetypesList,
    archetypeFeatures: allArchetypeFeatures,
    featureAliases: sources.featureAliases,
  });

  const featuresByClassKey = new Map<string, TClassFeature[]>();
  for (const feature of sources.classFeatureMap.values()) {
    const key = systemIdKey(feature.system, feature.className);
    const list = featuresByClassKey.get(key);
    if (list) list.push(feature);
    else featuresByClassKey.set(key, [feature]);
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
  const classesBySystem = new Map<string, TClass[]>();
  for (const cls of sources.classMap.values()) {
    if (!routableSystems.has(cls.system)) continue;
    const list = classesBySystem.get(cls.system);
    if (list) list.push(cls);
    else classesBySystem.set(cls.system, [cls]);
  }

  const context = {
    featuresByClassKey,
    attachmentIndex,
    fcbIndex,
    bookMetaMap: sources.bookMetaMap,
    tagMap: sources.tagMap,
    entryPatchSourceBooks: sources.entryPatchSourceBooks,
    allCollEntries: sources.allCollEntries,
    entryPolicy,
    featureAliases: sources.featureAliases,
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

function resolveOptionDescription(
  option: ClassArchetypeOption,
  collEntry: RawCollectionEntry | undefined,
): string {
  switch (option.kind) {
    case "acf":
      if (option.description) return option.description;
      return (
        cleanArchetypeDescription(option.body) || "Alternate Class Feature"
      );
    case "archetype":
      return (
        cleanArchetypeDescription(collEntry?.body ?? "") || option.entry.name
      );
  }
}

function optionIdentity(option: ClassArchetypeOption): {
  id: string;
  canonicalId?: string;
  name: string;
  system: string;
  sourceBook: string;
  edition?: string;
  compatibleWith?: string[];
} {
  if (option.kind === "acf") return option;
  return option.entry;
}

function buildArchetypeSelectorOptions(
  options: readonly ClassArchetypeOption[],
  archetypeCollEntries: ReadonlyMap<string, RawCollectionEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  classEdition: string | undefined,
  supersededArchetypes: ReadonlySet<string>,
  entryPolicy: EntryPolicy,
): ArchetypeSelectorOption[] {
  return options.map((option) => {
    const meta = optionIdentity(option);
    const collEntry =
      option.kind === "archetype"
        ? archetypeCollEntries.get(meta.id)
        : undefined;
    const provenance = classifyChildProvenance(
      meta,
      classEdition,
      bookMetaMap,
      entryPolicy,
      supersededArchetypes,
    );
    return {
      id: meta.id,
      canonicalId: meta.canonicalId,
      name: meta.name,
      desc: resolveOptionDescription(option, collEntry),
      prefSystem: provenance ? meta.system : undefined,
      provenance,
      compatibleWith: meta.compatibleWith,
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
  const classTable = parseClassTable(cls.classTable);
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
    const customSaves = classTable?.customSaveRows?.[lvl];
    const saveCells = customSaves
      ? customSaves.map((cell) => escapeHtml(cell))
      : [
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
    const paddedExtras = (classTable?.extraHeaders || []).map((_, i) =>
      extraVals[i] ? escapeHtml(extraVals[i]) : "—",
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

export function buildArchetypeFeatureHrefs(
  cls: ClassEntry,
  standardArchetypes: readonly ArchetypeEntry[],
  archetypeFeatures: readonly ArchetypeFeatureEntry[],
  urlFn: (path: string) => string,
): Map<string, string> {
  const archetypeClassById = new Map(
    standardArchetypes.map((arc) => [arc.id, arc.className]),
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

function groupTraitsByFeatureId(
  traits: readonly ClassTraitEntry[],
): Map<string, ClassTraitEntry[]> {
  const grouped = new Map<string, ClassTraitEntry[]>();
  for (const trait of traits) {
    const list = grouped.get(trait.featureId);
    if (list) list.push(trait);
    else grouped.set(trait.featureId, [trait]);
  }
  return grouped;
}

/**
 * Prepare all rendered bodies, table progression, TOC, archetype selector
 * options, and metadata for a PF1e/Spheres class page.
 */
export async function preparePf1eClassRenderData<
  TEdition = unknown,
  TClass extends ClassEntry = ClassEntry,
  TClassFeature extends ClassFeatureEntry = ClassFeatureEntry,
  TTrait extends ClassTraitEntry = ClassTraitEntry,
  TArchetype extends ArchetypeEntry = ArchetypeEntry,
  TArchetypeFeature extends ArchetypeFeatureEntry = ArchetypeFeatureEntry,
  TBook extends BookMeta = BookMeta,
  TTag extends TagEntry = TagEntry,
>(
  props: Pf1eClassPageProps<
    TEdition,
    TClass,
    TClassFeature,
    TTrait,
    TArchetype,
    TArchetypeFeature,
    TBook,
    TTag
  > & { system: string },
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
    archetypeFeatureCollEntries = new Map(),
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
  const classEdition = resolveEntryEdition(cls, bookMetaMap, entryPolicy);
  const sourceTitle = (sb: string) => bookMetaMap.get(sb)?.title ?? null;
  const traitsByFeatureId = groupTraitsByFeatureId(traitEntries);

  const [ClassContent, featureRendered, renderedArchetypeFeatures] =
    await Promise.all([
      hooks.renderEntryContent(classCollEntry),
      Promise.all(
        featureEntries.map(async (feature): Promise<RenderedClassFeature> => {
          const featureTraits = traitsByFeatureId.get(feature.id) ?? [];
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
      hooks.skipArchetypeFeatureRender
        ? Promise.resolve<RenderedArchetypeFeature[]>([])
        : Promise.all(
            archetypeFeatures.map(
              async (feature): Promise<RenderedArchetypeFeature> => {
                const afRendered = await hooks.renderEmbeddedBody(
                  archetypeFeatureCollEntries.get(feature.id),
                  {
                    edition: feature.edition ?? classEdition,
                    system: feature.system,
                    minHeadingDepth: 3,
                    headingIdPrefix: feature.id,
                  },
                );
                return {
                  feature,
                  Content: afRendered.Content,
                  bodyHtml: afRendered.bodyHtml,
                };
              },
            ),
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
  const standardArchetypes = archetypes
    .filter(
      (opt): opt is StandardArchetype<TArchetype> => opt.kind === "archetype",
    )
    .map((opt) => opt.entry);

  const {
    archetypeLinks,
    acfLinks,
    sectionLabel: archetypesSectionLabel,
    tocLabel: archetypesTocLabel,
  } = buildClassArchetypeLists({
    classSystem: cls.system,
    classId: cls.id,
    classEdition,
    archetypes: standardArchetypes,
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
    standardArchetypes,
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
    renderedArchetypeFeatures,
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
