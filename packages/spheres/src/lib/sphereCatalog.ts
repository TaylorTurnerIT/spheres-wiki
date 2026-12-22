// Pure ruleset-agnostic sphere catalog, facet, dual-sphere, and card builders.
// Zero dependencies on `@/pf1e/`, `@/config/site`, or `PowerEdition`; edition,
// URL, tier-label, and tag-ordering policies are injected via parameters.
import {
  DEFAULT_ENTRY_POLICY,
  type EntryPolicy,
} from "@spheres-wiki/core/contracts/entryPolicy";
import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import { compactProvenance } from "@spheres-wiki/core/lib/preferencesUi";
import {
  buildCoreOrderedTagIds,
  lowerEntryTags,
} from "@spheres-wiki/core/lib/tags";
import { url } from "@spheres-wiki/core/lib/url";
import { canonicalSphereId } from "./canonicalSphereId";
import type { SectionResult } from "./categorize";
import type {
  CoreBookMeta,
  CoreTagEntry,
  SphereEntryLike,
  SphereFeatLike,
  TalentEntryLike,
} from "./sphereTypes";

interface SphereTierOption {
  value: "all" | "basic" | "advanced" | "feat";
  label: string;
}

interface SphereFilterOption {
  value: string;
  label: string;
}

export interface SphereFilterFacets {
  tierOptions: SphereTierOption[];
  tagOptions: SphereFilterOption[];
  bookOptions: SphereFilterOption[];
}

interface DualSphereEntryLink {
  id: string;
  name: string;
  href: string;
  provenance?: string;
}

export interface DualSphereGroup {
  id: string;
  name: string;
  icon: string;
  provenance?: string;
  entries: DualSphereEntryLink[];
}

export interface AssociatedArchetypeLink {
  id: string;
  name: string;
  href: string;
  classId: string;
  className: string;
  system: string;
  systemLabel: string;
  systemCssKey: string;
  sourceBookTitle?: string;
  provenance?: string;
}

export interface RenderedSphereDrawback {
  id: string;
  anchorId: string;
  name: string;
  href: string;
  sourceBookTitle?: string;
  tagIds: string[];
  Content: unknown;
  bodyHtml?: string;
  provenance?: string;
  summary?: string;
}

interface RenderedSphereCard {
  id: string;
  name: string;
  href: string;
  sourceBookTitle?: string;
  tagIds: string[];
  Content: unknown;
  bodyHtml?: string;
  provenance?: string;
  summary?: string;
  catalogData: {
    tier: string;
    tags: string[];
    book: string;
  };
}

interface RenderedSphereSection {
  label: string;
  categories: Array<{
    id: string;
    label: string;
    cards: RenderedSphereCard[];
  }>;
}

const EXCLUDED_FILTER_TAGS = new Set([
  "talent",
  "feat",
  "base",
  "basic",
  "advanced",
  "sphere",
]);

/** Per-page meta/OG description for sphere routes (SPEC V6, #108). */
export function buildSphereMetaDescription(
  sphereName: string,
  systemLabel: string,
  rawDescription: string | undefined,
  siteName = "Spheres Wiki",
): string {
  const cleaned = rawDescription?.trim();
  if (!cleaned) {
    return `${sphereName} sphere overview, talents, and feats for ${systemLabel} on ${siteName}.`;
  }
  const trimmed = cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
  return `${trimmed} ${sphereName} sphere reference for ${systemLabel}.`;
}

// Portable fallback when callers omit `resolveTagIds`; `packages/spheres` cannot import site `SPHERES_PLUGIN_REGISTRY`.
function buildDefaultSphereTagIds(
  entry: TalentEntryLike | SphereFeatLike,
  tagMap: ReadonlyMap<string, CoreTagEntry>,
): string[] {
  const autoTags = new Set<string>();
  const userTags = lowerEntryTags(entry);
  autoTags.add(entry.type);
  if (entry.type === "talent" && entry.tier) {
    autoTags.add(entry.tier);
  }
  if (entry.hasPrerequisites === true) {
    autoTags.add("has-prerequisites");
  }
  const isDualSphere = entry.dualSphere != null && entry.dualSphere !== "";
  if (isDualSphere) {
    autoTags.add("dual-sphere");
  }
  if (
    entry.sphere &&
    (isDualSphere || userTags.some((id) => id.endsWith("-sphere")))
  ) {
    autoTags.add(
      `${canonicalSphereId(entry.sphere, entry.canonicalSphere)}-sphere`,
    );
  }
  if (isDualSphere && entry.dualSphere && entry.dualSphere !== "any") {
    autoTags.add(
      `${canonicalSphereId(entry.dualSphere, entry.canonicalDualSphere)}-sphere`,
    );
  }
  return buildCoreOrderedTagIds(entry, autoTags, tagMap);
}

function buildTierOptions(
  system: string,
  sectionTalents: readonly TalentEntryLike[],
  feats: readonly SphereFeatLike[],
  getAdvancedTierLabel: (system: string) => string,
): SphereTierOption[] {
  const candidates: Array<{ when: boolean; option: SphereTierOption }> = [
    { when: true, option: { value: "all", label: "All" } },
    {
      when: sectionTalents.some((t) => t.tier === "basic"),
      option: { value: "basic", label: "Basic" },
    },
    {
      when: sectionTalents.some((t) => t.tier === "advanced"),
      option: { value: "advanced", label: getAdvancedTierLabel(system) },
    },
    {
      when: feats.length > 0,
      option: { value: "feat", label: "Feats" },
    },
  ];
  return candidates.filter((c) => c.when).map((c) => c.option);
}

function incrementCount(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function compareByCountThenLabel(
  a: SphereFilterOption,
  b: SphereFilterOption,
  counts: Map<string, number>,
): number {
  const diff = (counts.get(b.value) ?? 0) - (counts.get(a.value) ?? 0);
  return diff !== 0 ? diff : a.label.localeCompare(b.label);
}

function compareBookOptions(
  a: SphereFilterOption,
  b: SphereFilterOption,
  primaryBook: string,
  counts: Map<string, number>,
): number {
  if (a.value === primaryBook) return -1;
  if (b.value === primaryBook) return 1;
  return compareByCountThenLabel(a, b, counts);
}

interface BuildSphereFilterFacetsInput {
  system: string;
  sphere: SphereEntryLike;
  sectionTalents: readonly TalentEntryLike[];
  feats: readonly SphereFeatLike[];
  tagMap: ReadonlyMap<string, CoreTagEntry>;
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>;
  advancedTierLabel?: (system: string) => string;
  resolveTagIds?: (
    entry: TalentEntryLike | SphereFeatLike,
    sphereId: string,
  ) => string[];
}

function collectFilterTagsForEntry(
  entry: TalentEntryLike | SphereFeatLike,
  tagMap: ReadonlyMap<string, CoreTagEntry>,
  sphere: SphereEntryLike,
  resolveTagIds?: BuildSphereFilterFacetsInput["resolveTagIds"],
): string[] {
  const currentSphereTag = `${sphere.id}-sphere`;
  const canonicalTag = `${canonicalSphereId(sphere.id, sphere.canonicalId)}-sphere`;
  const ordered = resolveTagIds
    ? resolveTagIds(entry, sphere.id)
    : buildDefaultSphereTagIds(entry, tagMap);
  return ordered.filter(
    (id) =>
      !EXCLUDED_FILTER_TAGS.has(id) &&
      id !== currentSphereTag &&
      id !== canonicalTag,
  );
}

/** Compute tag, book, and tier facets for the sphere catalog workbench. */
export function buildSphereFilterFacetsCore(
  input: BuildSphereFilterFacetsInput,
): { facets: SphereFilterFacets; entryFilterTags: Map<string, string[]> } {
  const {
    system,
    sphere,
    sectionTalents,
    feats,
    tagMap,
    bookMetaMap,
    advancedTierLabel = () => "Advanced",
    resolveTagIds,
  } = input;
  const allEntries: Array<TalentEntryLike | SphereFeatLike> = [
    ...sectionTalents,
    ...feats,
  ];
  const tagCounts = new Map<string, number>();
  const bookCounts = new Map<string, number>();
  const entryFilterTags = new Map<string, string[]>();

  for (const entry of allEntries) {
    const tags = collectFilterTagsForEntry(
      entry,
      tagMap,
      sphere,
      resolveTagIds,
    );
    entryFilterTags.set(`${entry.type}:${entry.id}`, tags);
    for (const tagId of tags) {
      incrementCount(tagCounts, tagId);
    }
    if (entry.sourceBook) {
      incrementCount(bookCounts, entry.sourceBook);
    }
  }

  const tagOptions: SphereFilterOption[] = [...tagCounts.keys()]
    .map((value) => ({
      value,
      label: tagMap.get(value)?.label ?? value,
    }))
    .sort((a, b) => compareByCountThenLabel(a, b, tagCounts));

  const bookOptions: SphereFilterOption[] = [...bookCounts.keys()]
    .map((value) => ({
      value,
      label: bookMetaMap.get(value)?.title ?? value,
    }))
    .sort((a, b) => compareBookOptions(a, b, sphere.sourceBook, bookCounts));

  return {
    facets: {
      tierOptions: buildTierOptions(
        system,
        sectionTalents,
        feats,
        advancedTierLabel,
      ),
      tagOptions,
      bookOptions,
    },
    entryFilterTags,
  };
}

function resolveEntryEdition(
  entry: { sourceBook: string; edition?: string; system?: string },
  bookMetaMap: ReadonlyMap<string, CoreBookMeta> | undefined,
  policy: EntryPolicy,
): string | undefined {
  const book = bookMetaMap?.get(entry.sourceBook);
  if (policy.resolveEntryEdition) {
    return policy.resolveEntryEdition({
      sourceBook: book,
      entryEdition: entry.edition,
      system: entry.system,
    });
  }
  return entry.edition ?? book?.edition;
}

function editionsCompatible(
  entryEdition: string | undefined,
  targetEdition: string | undefined,
  policy: EntryPolicy,
): boolean {
  if (policy.areEditionsCompatible) {
    return policy.areEditionsCompatible(entryEdition, targetEdition);
  }
  return true;
}

function classifyEntryProvenanceWithPolicy(
  entry: { sourceBook: string; edition?: string; system?: string },
  bookMetaMap: ReadonlyMap<string, CoreBookMeta> | undefined,
  policy: EntryPolicy,
  superseded: boolean,
): string | undefined {
  if (!bookMetaMap && !entry.edition && !superseded) {
    return undefined;
  }
  return compactProvenance(
    policy.classifyProvenance({
      sourceBook: bookMetaMap?.get(entry.sourceBook),
      entryEdition: entry.edition,
      system: entry.system,
      superseded,
    }),
  );
}

function isPartnerSphereCompatible(
  partner: SphereEntryLike,
  partnerEdition: string | undefined,
  currentEdition: string | undefined,
  policy: EntryPolicy,
  supersededSphereIds?: ReadonlySet<string>,
): boolean {
  if (!editionsCompatible(partnerEdition, currentEdition, policy)) {
    return false;
  }
  if (currentEdition === "polished" && supersededSphereIds?.has(partner.id)) {
    return false;
  }
  return true;
}

function compatibleSystemSpheres(
  sphereSource: ReadonlyMap<string, SphereEntryLike>,
  system: string,
  currentEdition: string | undefined,
  bookMetaMap: ReadonlyMap<string, CoreBookMeta> | undefined,
  policy: EntryPolicy,
  supersededSphereIds?: ReadonlySet<string>,
): Map<string, SphereEntryLike> {
  const systemSpheres = new Map<string, SphereEntryLike>();
  for (const s of sphereSource.values()) {
    if (s.system !== system) continue;
    const edition = resolveEntryEdition(s, bookMetaMap, policy);
    if (
      !isPartnerSphereCompatible(
        s,
        edition,
        currentEdition,
        policy,
        supersededSphereIds,
      )
    ) {
      continue;
    }
    systemSpheres.set(s.id, s);
  }
  return systemSpheres;
}

function collectPartnerIds(
  entry: TalentEntryLike | SphereFeatLike,
  currentSphereId: string,
  systemSpheres: Map<string, SphereEntryLike>,
): string[] {
  return [entry.sphere, entry.dualSphere].filter(
    (id): id is string =>
      typeof id === "string" &&
      id.length > 0 &&
      id !== "any" &&
      id !== currentSphereId &&
      systemSpheres.has(id),
  );
}

function addDualEntryLinks(
  grouped: Map<string, Map<string, DualSphereEntryLink>>,
  partnerIds: string[],
  entry: TalentEntryLike | SphereFeatLike,
  provenance: string | undefined,
): void {
  for (const partnerId of partnerIds) {
    const links =
      grouped.get(partnerId) ?? new Map<string, DualSphereEntryLink>();
    if (!links.has(entry.id)) {
      links.set(entry.id, {
        id: entry.id,
        name: entry.name,
        href: `#${entry.id}`,
        ...(provenance ? { provenance } : {}),
      });
    }
    grouped.set(partnerId, links);
  }
}

interface CollectDualSpheresInput {
  talents: readonly TalentEntryLike[];
  feats: readonly SphereFeatLike[];
  sphereMap: ReadonlyMap<string, SphereEntryLike>;
  currentSphere: SphereEntryLike;
  /** Optional pre-filtered map of spheres for `currentSphere.system`. */
  systemSpheres?: ReadonlyMap<string, SphereEntryLike>;
  bookMetaMap?: ReadonlyMap<string, CoreBookMeta>;
  entryPolicy?: EntryPolicy;
  /** Directional compatibility check for dual-sphere entries on the host sphere. */
  isEntryCompatible?: (
    entryEdition: string | undefined,
    sphereEdition: string | undefined,
  ) => boolean;
  /** Superseded sphere IDs excluded as partner spheres on Polished sphere pages. */
  supersededSphereIds?: ReadonlySet<string>;
  isSuperseded?: (
    entry: TalentEntryLike | SphereFeatLike | SphereEntryLike,
  ) => boolean;
}

/** Collect partner spheres and their linked dual-sphere entries on this sphere. */
export function collectDualSpheresCore(
  input: CollectDualSpheresInput,
): DualSphereGroup[] {
  const {
    talents,
    feats,
    sphereMap,
    currentSphere,
    systemSpheres: prefilteredSpheres,
    bookMetaMap,
    entryPolicy = DEFAULT_ENTRY_POLICY,
    isEntryCompatible,
    supersededSphereIds,
    isSuperseded,
  } = input;
  const currentEdition = resolveEntryEdition(
    currentSphere,
    bookMetaMap,
    entryPolicy,
  );
  const systemSpheres = compatibleSystemSpheres(
    prefilteredSpheres ?? sphereMap,
    currentSphere.system,
    currentEdition,
    bookMetaMap,
    entryPolicy,
    supersededSphereIds,
  );
  const grouped = new Map<string, Map<string, DualSphereEntryLink>>();

  for (const entry of [...talents, ...feats]) {
    const entryEdition = resolveEntryEdition(entry, bookMetaMap, entryPolicy);
    const compatible = isEntryCompatible
      ? isEntryCompatible(entryEdition, currentEdition)
      : editionsCompatible(entryEdition, currentEdition, entryPolicy);
    if (!compatible) {
      continue;
    }
    const provenance = classifyEntryProvenanceWithPolicy(
      entry,
      bookMetaMap,
      entryPolicy,
      Boolean(isSuperseded?.(entry)),
    );
    const partners = collectPartnerIds(entry, currentSphere.id, systemSpheres);
    addDualEntryLinks(grouped, partners, entry, provenance);
  }

  return [...grouped.entries()]
    .flatMap(([id, links]) => {
      const partner = systemSpheres.get(id);
      if (!partner) return [];
      const provenance = classifyEntryProvenanceWithPolicy(
        partner,
        bookMetaMap,
        entryPolicy,
        Boolean(isSuperseded?.(partner)),
      );
      return [
        {
          id,
          name: partner.name,
          icon: partner.icon,
          ...(provenance ? { provenance } : {}),
          entries: [...links.values()].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        },
      ];
    })
    .sort(
      (a, b) =>
        b.entries.length - a.entries.length || a.name.localeCompare(b.name),
    );
}

interface BuildRenderedSphereSectionsInput {
  system: string;
  sphereId: string;
  sections: readonly SectionResult[];
  talentById: ReadonlyMap<string, TalentEntryLike>;
  featById: ReadonlyMap<string, SphereFeatLike>;
  talentContentMap: ReadonlyMap<string, unknown>;
  featContentMap: ReadonlyMap<string, unknown>;
  talentHtmlMap?: ReadonlyMap<string, string>;
  featHtmlMap?: ReadonlyMap<string, string>;
  talentBodyMap?: ReadonlyMap<string, string>;
  featBodyMap?: ReadonlyMap<string, string>;
  entryFilterTags: ReadonlyMap<string, string[]>;
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>;
  tagMap: ReadonlyMap<string, CoreTagEntry>;
  entryPolicy?: EntryPolicy;
  talentUrlOf?: (talent: TalentEntryLike) => string;
  featUrlOf?: (feat: SphereFeatLike) => string;
  resolveTagIds?: (
    entry: TalentEntryLike | SphereFeatLike,
    sphereId: string,
  ) => string[];
  isSuperseded?: (entry: TalentEntryLike | SphereFeatLike) => boolean;
}

function defaultFeatUrl(feat: SphereFeatLike): string {
  const category = feat.category ?? feat.sphere ?? "general";
  return url(`/${feat.system}/feats/${category}/${feat.id}/`);
}

function resolveCardTarget(
  entryRef: { id: string; type: "talent" | "feat" },
  input: BuildRenderedSphereSectionsInput,
): {
  entry: TalentEntryLike | SphereFeatLike;
  href: string;
  content: unknown;
  bodyHtml?: string;
  body?: string;
  tier: string;
} | null {
  if (entryRef.type === "talent") {
    const talent = input.talentById.get(entryRef.id);
    if (!talent) return null;
    const href = input.talentUrlOf
      ? input.talentUrlOf(talent)
      : url(`/${input.system}/${input.sphereId}/${talent.id}/`);
    return {
      entry: talent,
      href,
      content: input.talentContentMap.get(entryRef.id),
      bodyHtml: input.talentHtmlMap?.get(entryRef.id),
      body: input.talentBodyMap?.get(entryRef.id),
      tier: talent.tier,
    };
  }
  const feat = input.featById.get(entryRef.id);
  if (!feat) return null;
  const href = input.featUrlOf ? input.featUrlOf(feat) : defaultFeatUrl(feat);
  return {
    entry: feat,
    href,
    content: input.featContentMap.get(entryRef.id),
    bodyHtml: input.featHtmlMap?.get(entryRef.id),
    body: input.featBodyMap?.get(entryRef.id),
    tier: "feat",
  };
}

function resolveCardSummary(
  entry: TalentEntryLike | SphereFeatLike,
  body: string | undefined,
): string | undefined {
  return resolveEntrySummary(entry.summary, body);
}

function buildRenderedCard(
  entryRef: { id: string; type: "talent" | "feat" },
  input: BuildRenderedSphereSectionsInput,
): RenderedSphereCard | null {
  const resolved = resolveCardTarget(entryRef, input);
  if (!resolved) return null;

  const { entry, href, content, bodyHtml, body, tier } = resolved;
  const entryBook = input.bookMetaMap.get(entry.sourceBook);
  const summary = resolveCardSummary(entry, body);
  const policy = input.entryPolicy ?? DEFAULT_ENTRY_POLICY;
  const provenance = compactProvenance(
    policy.classifyProvenance({
      sourceBook: entryBook,
      entryEdition: entry.edition,
      system: entry.system,
      superseded: Boolean(input.isSuperseded?.(entry)),
    }),
  );
  const tagIds = input.resolveTagIds
    ? input.resolveTagIds(entry, input.sphereId)
    : buildDefaultSphereTagIds(entry, input.tagMap);

  return {
    id: entry.id,
    name: entry.name,
    href,
    sourceBookTitle: entryBook?.title,
    tagIds,
    Content: content,
    ...(bodyHtml ? { bodyHtml } : {}),
    provenance,
    ...(summary ? { summary } : {}),
    catalogData: {
      tier,
      tags: input.entryFilterTags.get(`${entryRef.type}:${entryRef.id}`) ?? [],
      book: entry.sourceBook,
    },
  };
}

/** Resolve all category entries into pre-computed EntryCard view models. */
export function buildRenderedSphereSectionsCore(
  input: BuildRenderedSphereSectionsInput,
): RenderedSphereSection[] {
  return input.sections.map((sec) => ({
    label: sec.label,
    categories: sec.categories.map((cat) => ({
      id: cat.id,
      label: cat.label,
      cards: cat.entries
        .map((ref) => buildRenderedCard(ref, input))
        .filter((card): card is RenderedSphereCard => card !== null),
    })),
  }));
}
