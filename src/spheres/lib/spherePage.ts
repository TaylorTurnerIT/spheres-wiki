import { SYSTEMS } from "@/config/site";
import { extractEntrySummary } from "@/core/lib/entrySummary";
import {
  buildSystemIdIndex,
  systemCssKey,
  systemIdKey,
} from "@/core/lib/systems";
import { url } from "@/core/lib/url";
import { archetypeDetailPath } from "@/pf1e/lib/classAttachments";
import { getFeatUrl } from "@/pf1e/lib/featCategories";
import { drawbackDetailPath } from "@/spheres/castingTraditions/routes";
import type { SectionResult } from "@/spheres/lib/categorize";
import {
  classifyEntryProvenance,
  compactProvenance,
  resolveEffectivePowerEdition,
} from "@/spheres/lib/contentPreferences";
import { supersededEntryKey } from "@/spheres/lib/editionCounterparts";
import {
  canonicalClassId,
  canonicalSphereId,
} from "@/spheres/lib/entryIdentity";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import type {
  ArchetypeEntry,
  BookMeta,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "@/spheres/types";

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

const EXCLUDED_FILTER_TAGS = new Set([
  "talent",
  "feat",
  "base",
  "basic",
  "advanced",
  "sphere",
]);

/** Label for advanced-tier talents in each system's own terminology. */
export function advancedTierLabel(system: string): string {
  return SYSTEMS[system]?.advancedTierLabel ?? "Advanced";
}

/** Per-page meta/OG description for sphere routes (SPEC V6, #108). */
export function buildSphereMetaDescription(
  sphereName: string,
  systemLabel: string,
  rawDescription: string | undefined,
): string {
  const cleaned = rawDescription?.trim();
  if (!cleaned) {
    return `${sphereName} sphere overview, talents, and feats for ${systemLabel} on Spheres Wiki.`;
  }
  const trimmed = cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
  return `${trimmed} ${sphereName} sphere reference for ${systemLabel}.`;
}

function buildTierOptions(
  system: string,
  sectionTalents: TalentEntry[],
  feats: FeatEntry[],
): SphereTierOption[] {
  const candidates: Array<{ when: boolean; option: SphereTierOption }> = [
    { when: true, option: { value: "all", label: "All" } },
    {
      when: sectionTalents.some((t) => t.tier === "basic"),
      option: { value: "basic", label: "Basic" },
    },
    {
      when: sectionTalents.some((t) => t.tier === "advanced"),
      option: { value: "advanced", label: advancedTierLabel(system) },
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

/**
 * Whether an entry's effective Power edition may appear on a sphere page of
 * `sphereEdition`. Original is isolated from Polished and Ultimate. A Polished
 * entry may also appear on an Ultimate sphere page, because a Polished rework
 * can name an unchanged Ultimate sphere as its dual sphere. Edition-neutral
 * entries (`undefined`) appear on every sphere page.
 */
export function isCompatiblePowerEdition(
  entryEdition: PowerEdition | undefined,
  sphereEdition: PowerEdition | undefined,
): boolean {
  return (
    sphereEdition === undefined ||
    entryEdition === undefined ||
    entryEdition === sphereEdition ||
    (entryEdition === "polished" && sphereEdition === "ultimate")
  );
}

function entryPowerEdition(
  entry: Pick<
    SphereEntry | TalentEntry | FeatEntry | DrawbackEntry | ArchetypeEntry,
    "sourceBook" | "edition" | "system"
  >,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
): PowerEdition | undefined {
  return resolveEffectivePowerEdition(
    bookMetaMap?.get(entry.sourceBook),
    entry.edition,
    entry.system,
  );
}

function collectFilterTagsForEntry(
  entry: TalentEntry | FeatEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  tagMap: ReadonlyMap<string, TagEntry>,
  sphere: SphereEntry,
): string[] {
  const currentSphereTag = `${sphere.id}-sphere`;
  const canonicalTag = `${canonicalSphereId(sphere.id, sphere.canonicalId)}-sphere`;
  return buildOrderedTagIds(entry, bookMetaMap, tagMap, {
    currentSphereId: sphere.id,
  }).filter(
    (id) =>
      !EXCLUDED_FILTER_TAGS.has(id) &&
      id !== currentSphereTag &&
      id !== canonicalTag,
  );
}

/** Compute tag, book, and tier facets for the sphere catalog workbench. */
export function buildSphereFilterFacets(
  system: string,
  sphere: SphereEntry,
  sectionTalents: TalentEntry[],
  feats: FeatEntry[],
  tagMap: ReadonlyMap<string, TagEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): { facets: SphereFilterFacets; entryFilterTags: Map<string, string[]> } {
  const allEntries: Array<TalentEntry | FeatEntry> = [
    ...sectionTalents,
    ...feats,
  ];
  const tagCounts = new Map<string, number>();
  const bookCounts = new Map<string, number>();
  const entryFilterTags = new Map<string, string[]>();

  for (const entry of allEntries) {
    const tags = collectFilterTagsForEntry(entry, bookMetaMap, tagMap, sphere);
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
      tierOptions: buildTierOptions(system, sectionTalents, feats),
      tagOptions,
      bookOptions,
    },
    entryFilterTags,
  };
}

function collectPartnerIds(
  entry: TalentEntry | FeatEntry,
  currentSphereId: string,
  systemSpheres: Map<string, SphereEntry>,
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

function dualEntryProvenance(
  entry: {
    sourceBook: string;
    edition?: PowerEdition;
    system: string;
  },
  bookMetaMap: ReadonlyMap<string, BookMeta> | undefined,
  supersededByPolished: boolean,
): string | undefined {
  if (!bookMetaMap && !entry.edition && !supersededByPolished) {
    return undefined;
  }
  const prov = compactProvenance(
    classifyEntryProvenance(
      bookMetaMap?.get(entry.sourceBook),
      entry.edition,
      entry.system,
      { supersededByPolished },
    ),
  );
  return prov || undefined;
}

function compatibleSystemSpheres(
  sphereMap: ReadonlyMap<string, SphereEntry>,
  system: string,
  currentEdition: PowerEdition | undefined,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
): Map<string, SphereEntry> {
  const systemSpheres = new Map<string, SphereEntry>();
  for (const s of sphereMap.values()) {
    if (s.system !== system) continue;
    const edition = entryPowerEdition(s, bookMetaMap);
    if (!isCompatiblePowerEdition(edition, currentEdition)) continue;
    systemSpheres.set(s.id, s);
  }
  return systemSpheres;
}

type SupersededDualSets = {
  sphereIds?: ReadonlySet<string>;
  talentKeys?: ReadonlySet<string>;
  featKeys?: ReadonlySet<string>;
};

function dualEntrySuperseded(
  entry: TalentEntry | FeatEntry,
  superseded?: SupersededDualSets,
): boolean {
  const keys =
    entry.type === "feat" ? superseded?.featKeys : superseded?.talentKeys;
  return Boolean(keys?.has(supersededEntryKey(entry)));
}

function addDualEntryLinks(
  grouped: Map<string, Map<string, DualSphereEntryLink>>,
  partnerIds: string[],
  entry: TalentEntry | FeatEntry,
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

/** Collect partner spheres and their linked dual-sphere entries on this sphere. */
export function collectDualSpheres(
  talents: TalentEntry[],
  feats: FeatEntry[],
  sphereMap: ReadonlyMap<string, SphereEntry>,
  currentSphere: SphereEntry,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
  superseded?: SupersededDualSets,
): DualSphereGroup[] {
  const currentEdition = entryPowerEdition(currentSphere, bookMetaMap);
  const systemSpheres = compatibleSystemSpheres(
    sphereMap,
    currentSphere.system,
    currentEdition,
    bookMetaMap,
  );
  const grouped = new Map<string, Map<string, DualSphereEntryLink>>();

  for (const entry of [...talents, ...feats]) {
    if (
      !isCompatiblePowerEdition(
        entryPowerEdition(entry, bookMetaMap),
        currentEdition,
      )
    ) {
      continue;
    }
    const provenance = dualEntryProvenance(
      entry,
      bookMetaMap,
      dualEntrySuperseded(entry, superseded),
    );
    const partners = collectPartnerIds(entry, currentSphere.id, systemSpheres);
    addDualEntryLinks(grouped, partners, entry, provenance);
  }

  return [...grouped.entries()]
    .flatMap(([id, links]) => {
      const partner = systemSpheres.get(id);
      if (!partner) return [];
      const provenance = dualEntryProvenance(
        partner,
        bookMetaMap,
        Boolean(superseded?.sphereIds?.has(partner.id)),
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

/** Collect Power sphere-specific drawbacks that apply to this sphere. */
export function collectSphereDrawbacks(
  drawbackMap: ReadonlyMap<string, DrawbackEntry>,
  system: string,
  sphereId: string,
  sphereEdition?: PowerEdition,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
): DrawbackEntry[] {
  if (system !== "power") return [];
  const matches: DrawbackEntry[] = [];
  for (const drawback of drawbackMap.values()) {
    if (drawback.system !== "power") continue;
    if (
      drawback.drawbackKind !== "sphere" &&
      drawback.drawbackKind !== "dual-sphere"
    ) {
      continue;
    }
    if (
      !isCompatiblePowerEdition(
        entryPowerEdition(drawback, bookMetaMap),
        sphereEdition,
      )
    ) {
      continue;
    }
    const targetsSphere =
      drawback.sphere === sphereId ||
      Boolean(drawback.spheres?.includes(sphereId));
    if (targetsSphere) matches.push(drawback);
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name));
}

function buildSphereCanonicalLookup(
  sphereMap: ReadonlyMap<string, SphereEntry>,
): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const sphere of sphereMap.values()) {
    lookup.set(sphere.id, canonicalSphereId(sphere.id, sphere.canonicalId));
  }
  return lookup;
}

function resolveArchetypeClass(
  arc: ArchetypeEntry,
  classIndex: ReadonlyMap<string, ClassEntry>,
): ClassEntry | undefined {
  const canonical = canonicalClassId(arc.className, arc.canonicalClassName);
  return (
    classIndex.get(systemIdKey(arc.system, arc.className)) ??
    classIndex.get(systemIdKey(arc.system, canonical)) ??
    classIndex.get(systemIdKey("pf1e", arc.className)) ??
    classIndex.get(systemIdKey("pf1e", canonical))
  );
}

function isPrimaryCanonicalArchetype(arc: ArchetypeEntry): boolean {
  return arc.canonicalId === undefined || arc.canonicalId === arc.id;
}

function shouldReplaceArchetypeCandidate(
  existing: ArchetypeEntry,
  candidate: ArchetypeEntry,
): boolean {
  const existingPrimary = isPrimaryCanonicalArchetype(existing);
  const candidatePrimary = isPrimaryCanonicalArchetype(candidate);
  if (candidatePrimary !== existingPrimary) return candidatePrimary;
  return candidate.id.localeCompare(existing.id) < 0;
}

function fallbackClassLabel(classId: string): string {
  return classId
    .split("-")
    .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1)}` : ""))
    .join(" ");
}

/**
 * Collect archetypes associated with `currentSphere` (via `spheres` frontmatter),
 * matching across canonical sphere IDs and compatible Power editions while
 * deduplicating same-edition reprints and resolving provenance for preferences.
 */
export function collectSphereArchetypes(
  archetypes: Iterable<ArchetypeEntry>,
  sphereMap: ReadonlyMap<string, SphereEntry>,
  currentSphere: SphereEntry,
  classMap: ReadonlyMap<string, ClassEntry>,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
  supersededArchetypeKeys?: ReadonlySet<string>,
): AssociatedArchetypeLink[] {
  const targetCanonical = canonicalSphereId(
    currentSphere.id,
    currentSphere.canonicalId,
  );
  const currentEdition = entryPowerEdition(currentSphere, bookMetaMap);
  const sphereCanonById = buildSphereCanonicalLookup(sphereMap);
  const classIndex = buildSystemIdIndex(classMap.values());
  const deduped = new Map<
    string,
    { arc: ArchetypeEntry; cls: ClassEntry | undefined }
  >();

  for (const arc of archetypes) {
    if (!SYSTEMS[arc.system] || !arc.spheres?.length) continue;
    const targetsSphere = arc.spheres.some((rawId) => {
      const resolved = sphereCanonById.get(rawId) ?? canonicalSphereId(rawId);
      return resolved === targetCanonical;
    });
    if (!targetsSphere) continue;

    const arcEdition = entryPowerEdition(arc, bookMetaMap);
    if (!isCompatiblePowerEdition(arcEdition, currentEdition)) continue;

    const cls = resolveArchetypeClass(arc, classIndex);
    if (classIndex.size > 0) {
      if (!cls || (!SYSTEMS[cls.system] && cls.system !== "pf1e")) continue;
    }

    const dedupKey = [
      arc.system,
      canonicalClassId(arc.className, arc.canonicalClassName),
      arc.canonicalId ?? arc.id,
      arcEdition ?? "",
    ].join(":");

    const existing = deduped.get(dedupKey);
    if (!existing || shouldReplaceArchetypeCandidate(existing.arc, arc)) {
      deduped.set(dedupKey, { arc, cls });
    }
  }

  return [...deduped.values()]
    .map(({ arc, cls }) => {
      const entryBook = bookMetaMap?.get(arc.sourceBook);
      const superseded = Boolean(
        supersededArchetypeKeys?.has(supersededEntryKey(arc)),
      );
      const provenance = compactProvenance(
        classifyEntryProvenance(entryBook, arc.edition, arc.system, {
          supersededByPolished: superseded,
        }),
      );
      const sysConfig = SYSTEMS[arc.system];
      return {
        id: arc.id,
        name: arc.name,
        href: url(archetypeDetailPath(arc)),
        classId: arc.className,
        className: cls?.name ?? fallbackClassLabel(arc.className),
        system: arc.system,
        systemLabel: sysConfig?.shortLabel ?? sysConfig?.label ?? arc.system,
        systemCssKey: systemCssKey(arc.system),
        ...(entryBook?.title ? { sourceBookTitle: entryBook.title } : {}),
        ...(provenance ? { provenance } : {}),
      };
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.className.localeCompare(b.className) ||
        a.id.localeCompare(b.id),
    );
}

/** Build EntryCard view models for sphere-specific drawbacks. */
export function buildRenderedSphereDrawbacks(
  drawbacks: DrawbackEntry[],
  drawbackContentMap: Map<string, unknown>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  tagMap: ReadonlyMap<string, TagEntry>,
  drawbackBodyMap?: Map<string, string>,
  supersededDrawbacks?: ReadonlySet<string>,
  drawbackHtmlMap?: Map<string, string>,
): RenderedSphereDrawback[] {
  return drawbacks.map((d) => {
    const entryBook = bookMetaMap.get(d.sourceBook);
    const summary =
      extractEntrySummary(drawbackBodyMap?.get(d.id)) ?? undefined;
    const bodyHtml = drawbackHtmlMap?.get(d.id);
    return {
      id: d.id,
      anchorId: `drawback-${d.id}`,
      name: d.name,
      href: url(drawbackDetailPath(d)),
      sourceBookTitle: entryBook?.title,
      tagIds: buildOrderedTagIds(d, bookMetaMap, tagMap),
      Content: drawbackContentMap.get(d.id),
      ...(bodyHtml ? { bodyHtml } : {}),
      provenance: compactProvenance(
        classifyEntryProvenance(entryBook, d.edition, d.system, {
          supersededByPolished:
            supersededDrawbacks?.has(supersededEntryKey(d)) ?? false,
        }),
      ),
      ...(summary ? { summary } : {}),
    };
  });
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

interface BuildRenderedSectionsInput {
  system: string;
  sphereId: string;
  sections: SectionResult[];
  talentById: Map<string, TalentEntry>;
  featById: Map<string, FeatEntry>;
  talentContentMap: Map<string, unknown>;
  featContentMap: Map<string, unknown>;
  talentHtmlMap?: Map<string, string>;
  featHtmlMap?: Map<string, string>;
  talentBodyMap?: Map<string, string>;
  featBodyMap?: Map<string, string>;
  entryFilterTags: Map<string, string[]>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  tagMap: ReadonlyMap<string, TagEntry>;
  /** `{system}:{id}` keys of talents and feats that a Polished rework replaces. */
  supersededTalents?: ReadonlySet<string>;
  supersededFeats?: ReadonlySet<string>;
}

function resolveCardTarget(
  entryRef: { id: string; type: "talent" | "feat" },
  input: BuildRenderedSectionsInput,
): {
  entry: TalentEntry | FeatEntry;
  href: string;
  content: unknown;
  bodyHtml?: string;
  body?: string;
  tier: string;
} | null {
  if (entryRef.type === "talent") {
    const talent = input.talentById.get(entryRef.id);
    if (!talent) return null;
    return {
      entry: talent,
      href: url(`/${input.system}/${input.sphereId}/${talent.id}/`),
      content: input.talentContentMap.get(entryRef.id),
      bodyHtml: input.talentHtmlMap?.get(entryRef.id),
      body: input.talentBodyMap?.get(entryRef.id),
      tier: talent.tier,
    };
  }
  const feat = input.featById.get(entryRef.id);
  if (!feat) return null;
  return {
    entry: feat,
    href: url(getFeatUrl(feat, input.tagMap)),
    content: input.featContentMap.get(entryRef.id),
    bodyHtml: input.featHtmlMap?.get(entryRef.id),
    body: input.featBodyMap?.get(entryRef.id),
    tier: "feat",
  };
}

function resolveCardSummary(
  entry: TalentEntry | FeatEntry,
  body: string | undefined,
): string | undefined {
  if (entry.type === "feat" && entry.summary?.trim()) {
    return entry.summary.trim();
  }
  return extractEntrySummary(body) ?? undefined;
}

function buildRenderedCard(
  entryRef: { id: string; type: "talent" | "feat" },
  input: BuildRenderedSectionsInput,
): RenderedSphereCard | null {
  const resolved = resolveCardTarget(entryRef, input);
  if (!resolved) return null;

  const { entry, href, content, bodyHtml, body, tier } = resolved;
  const entryBook = input.bookMetaMap.get(entry.sourceBook);
  const summary = resolveCardSummary(entry, body);
  const superseded =
    entryRef.type === "talent"
      ? input.supersededTalents
      : input.supersededFeats;

  return {
    id: entry.id,
    name: entry.name,
    href,
    sourceBookTitle: entryBook?.title,
    tagIds: buildOrderedTagIds(entry, input.bookMetaMap, input.tagMap, {
      currentSphereId: input.sphereId,
    }),
    Content: content,
    ...(bodyHtml ? { bodyHtml } : {}),
    provenance: compactProvenance(
      classifyEntryProvenance(entryBook, entry.edition, entry.system, {
        supersededByPolished:
          superseded?.has(supersededEntryKey(entry)) ?? false,
      }),
    ),
    ...(summary ? { summary } : {}),
    catalogData: {
      tier,
      tags: input.entryFilterTags.get(`${entryRef.type}:${entryRef.id}`) ?? [],
      book: entry.sourceBook,
    },
  };
}

/** Resolve all category entries into pre-computed EntryCard view models. */
export function buildRenderedSphereSections(
  input: BuildRenderedSectionsInput,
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
