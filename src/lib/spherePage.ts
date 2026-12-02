import type { SectionResult } from "@/lib/categorize";
import {
  classifyBookProvenance,
  compactProvenance,
} from "@/lib/contentPreferences";
import { getFeatUrl } from "@/lib/featCategories";
import { buildOrderedTagIds } from "@/lib/tags";
import type {
  BookMeta,
  DrawbackEntry,
  FeatEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "@/lib/types";
import { url } from "@/lib/url";

export interface SphereInventoryCounts {
  baseCount: number;
  talentCount: number;
  featCount: number;
  bookCount: number;
}

export interface SphereTierOption {
  value: "all" | "basic" | "advanced" | "feat";
  label: string;
  count: number;
}

export interface SphereFilterOption {
  value: string;
  label: string;
  count: number;
}

export interface SphereFilterFacets {
  tierOptions: SphereTierOption[];
  tagOptions: SphereFilterOption[];
  bookOptions: SphereFilterOption[];
}

export interface DualSphereEntryLink {
  id: string;
  name: string;
  href: string;
}

export interface DualSphereGroup {
  id: string;
  name: string;
  icon: string;
  entries: DualSphereEntryLink[];
}

export interface RenderedSphereDrawback {
  id: string;
  anchorId: string;
  name: string;
  href: string;
  sourceBookTitle?: string;
  tagIds: string[];
  Content: unknown;
  provenance?: string;
}

const EXCLUDED_FILTER_TAGS = new Set([
  "talent",
  "feat",
  "base",
  "basic",
  "advanced",
  "sphere",
]);

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Label for advanced-tier talents in each system's own terminology. */
export function advancedTierLabel(system: string): string {
  if (system === "might") return "Legendary";
  if (system === "guile") return "Exceptional";
  return "Advanced";
}

/** Plain-language summary of a sphere's contents (zero middle dots or em-dashes). */
export function buildSphereInventorySummary(
  counts: SphereInventoryCounts,
): string {
  const parts: string[] = [];
  if (counts.baseCount > 0) {
    parts.push(pluralize(counts.baseCount, "base ability", "base abilities"));
  }
  if (counts.talentCount > 0) {
    parts.push(pluralize(counts.talentCount, "talent", "talents"));
  }
  if (counts.featCount > 0) {
    parts.push(pluralize(counts.featCount, "feat", "feats"));
  }

  const entrySummary =
    parts.length > 0 ? parts.join(", ") : "Reference rules and overview";
  if (counts.bookCount > 1) {
    return `${entrySummary} across ${counts.bookCount} books`;
  }
  return entrySummary;
}

/** Per-page meta/OG description for sphere routes (SPEC V6, #108). */
export function buildSphereMetaDescription(
  sphereName: string,
  systemLabel: string,
  rawDescription: string | undefined,
  counts: SphereInventoryCounts,
): string {
  const cleaned = rawDescription?.trim();
  const summary = buildSphereInventorySummary(counts);
  if (cleaned) {
    const trimmed = cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
    return `${trimmed} ${sphereName} sphere (${systemLabel}): ${summary}.`;
  }
  return `${sphereName} sphere for ${systemLabel}: ${summary}.`;
}

function buildTierOptions(
  system: string,
  sectionTalents: TalentEntry[],
  feats: FeatEntry[],
): SphereTierOption[] {
  const basicCount = sectionTalents.filter((t) => t.tier === "basic").length;
  const advancedCount = sectionTalents.filter(
    (t) => t.tier === "advanced",
  ).length;
  const featCount = feats.length;
  const total = basicCount + advancedCount + featCount;

  const options: SphereTierOption[] = [
    { value: "all", label: "All", count: total },
  ];
  if (basicCount > 0) {
    options.push({ value: "basic", label: "Basic", count: basicCount });
  }
  if (advancedCount > 0) {
    options.push({
      value: "advanced",
      label: advancedTierLabel(system),
      count: advancedCount,
    });
  }
  if (featCount > 0) {
    options.push({ value: "feat", label: "Feats", count: featCount });
  }
  return options;
}

function collectFilterTagsForEntry(
  entry: TalentEntry | FeatEntry,
  bookMetaMap: Map<string, BookMeta>,
  tagMap: Map<string, TagEntry>,
  currentSphereId: string,
): string[] {
  const currentSphereTag = `${currentSphereId}-sphere`;
  return buildOrderedTagIds(entry, bookMetaMap, tagMap, {
    currentSphereId,
  }).filter((id) => !EXCLUDED_FILTER_TAGS.has(id) && id !== currentSphereTag);
}

/** Compute tag, book, and tier facets for the sphere catalog workbench. */
export function buildSphereFilterFacets(
  system: string,
  sphere: SphereEntry,
  sectionTalents: TalentEntry[],
  feats: FeatEntry[],
  tagMap: Map<string, TagEntry>,
  bookMetaMap: Map<string, BookMeta>,
): { facets: SphereFilterFacets; entryFilterTags: Map<string, string[]> } {
  const allEntries: Array<TalentEntry | FeatEntry> = [
    ...sectionTalents,
    ...feats,
  ];
  const tagCounts = new Map<string, number>();
  const bookCounts = new Map<string, number>();
  const entryFilterTags = new Map<string, string[]>();

  for (const entry of allEntries) {
    const key = `${entry.type}:${entry.id}`;
    const tags = collectFilterTagsForEntry(
      entry,
      bookMetaMap,
      tagMap,
      sphere.id,
    );
    entryFilterTags.set(key, tags);
    for (const tagId of tags) {
      tagCounts.set(tagId, (tagCounts.get(tagId) ?? 0) + 1);
    }
    if (entry.sourceBook) {
      bookCounts.set(
        entry.sourceBook,
        (bookCounts.get(entry.sourceBook) ?? 0) + 1,
      );
    }
  }

  const tagOptions: SphereFilterOption[] = [...tagCounts.entries()]
    .map(([value, count]) => ({
      value,
      label: tagMap.get(value)?.label ?? value,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const bookOptions: SphereFilterOption[] = [...bookCounts.entries()]
    .map(([value, count]) => ({
      value,
      label: bookMetaMap.get(value)?.title ?? value,
      count,
    }))
    .sort((a, b) => {
      if (a.value === sphere.sourceBook) return -1;
      if (b.value === sphere.sourceBook) return 1;
      return b.count - a.count || a.label.localeCompare(b.label);
    });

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

/** Collect partner spheres and their linked dual-sphere entries on this sphere. */
export function collectDualSpheres(
  talents: TalentEntry[],
  feats: FeatEntry[],
  sphereMap: Map<string, SphereEntry>,
  currentSphere: SphereEntry,
): DualSphereGroup[] {
  const systemSpheres = new Map<string, SphereEntry>();
  for (const s of sphereMap.values()) {
    if (s.system === currentSphere.system) systemSpheres.set(s.id, s);
  }

  const grouped = new Map<string, Map<string, DualSphereEntryLink>>();
  for (const entry of [...talents, ...feats]) {
    for (const partnerId of collectPartnerIds(
      entry,
      currentSphere.id,
      systemSpheres,
    )) {
      const links =
        grouped.get(partnerId) ?? new Map<string, DualSphereEntryLink>();
      if (!links.has(entry.id)) {
        links.set(entry.id, {
          id: entry.id,
          name: entry.name,
          href: `#${entry.id}`,
        });
      }
      grouped.set(partnerId, links);
    }
  }

  return [...grouped.entries()]
    .flatMap(([id, links]) => {
      const partner = systemSpheres.get(id);
      if (!partner) return [];
      return [
        {
          id,
          name: partner.name,
          icon: partner.icon,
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
  drawbackMap: Map<string, DrawbackEntry>,
  system: string,
  sphereId: string,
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
    const targetsSphere =
      drawback.sphere === sphereId ||
      Boolean(drawback.spheres?.includes(sphereId));
    if (targetsSphere) matches.push(drawback);
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name));
}

/** Build EntryCard view models for sphere-specific drawbacks. */
export function buildRenderedSphereDrawbacks(
  drawbacks: DrawbackEntry[],
  drawbackContentMap: Map<string, unknown>,
  bookMetaMap: Map<string, BookMeta>,
  tagMap: Map<string, TagEntry>,
): RenderedSphereDrawback[] {
  return drawbacks.map((d) => {
    const entryBook = bookMetaMap.get(d.sourceBook);
    return {
      id: d.id,
      anchorId: `drawback-${d.id}`,
      name: d.name,
      href: url(`/power/casting-traditions/#${d.id}`),
      sourceBookTitle: entryBook?.title,
      tagIds: buildOrderedTagIds(d, bookMetaMap, tagMap),
      Content: drawbackContentMap.get(d.id),
      provenance: compactProvenance(classifyBookProvenance(entryBook)),
    };
  });
}

export interface RenderedSphereCard {
  id: string;
  name: string;
  href: string;
  sourceBookTitle?: string;
  tagIds: string[];
  Content: unknown;
  provenance?: string;
  catalogData: {
    tier: string;
    tags: string[];
    book: string;
  };
}

export interface RenderedSphereSection {
  label: string;
  categories: Array<{
    id: string;
    label: string;
    cards: RenderedSphereCard[];
  }>;
}

export interface BuildRenderedSectionsInput {
  system: string;
  sphereId: string;
  sections: SectionResult[];
  talentById: Map<string, TalentEntry>;
  featById: Map<string, FeatEntry>;
  talentContentMap: Map<string, unknown>;
  featContentMap: Map<string, unknown>;
  entryFilterTags: Map<string, string[]>;
  bookMetaMap: Map<string, BookMeta>;
  tagMap: Map<string, TagEntry>;
}

function resolveCardTarget(
  entryRef: { id: string; type: "talent" | "feat" },
  input: BuildRenderedSectionsInput,
): {
  entry: TalentEntry | FeatEntry;
  href: string;
  content: unknown;
  tier: string;
} | null {
  if (entryRef.type === "talent") {
    const talent = input.talentById.get(entryRef.id);
    if (!talent) return null;
    return {
      entry: talent,
      href: url(`/${input.system}/${input.sphereId}/${talent.id}/`),
      content: input.talentContentMap.get(entryRef.id),
      tier: talent.tier,
    };
  }
  const feat = input.featById.get(entryRef.id);
  if (!feat) return null;
  return {
    entry: feat,
    href: url(getFeatUrl(feat, input.tagMap)),
    content: input.featContentMap.get(entryRef.id),
    tier: "feat",
  };
}

function buildRenderedCard(
  entryRef: { id: string; type: "talent" | "feat" },
  input: BuildRenderedSectionsInput,
): RenderedSphereCard | null {
  const resolved = resolveCardTarget(entryRef, input);
  if (!resolved) return null;

  const { entry, href, content, tier } = resolved;
  const entryBook = input.bookMetaMap.get(entry.sourceBook);

  return {
    id: entry.id,
    name: entry.name,
    href,
    sourceBookTitle: entryBook?.title,
    tagIds: buildOrderedTagIds(entry, input.bookMetaMap, input.tagMap, {
      currentSphereId: input.sphereId,
    }),
    Content: content,
    provenance: compactProvenance(classifyBookProvenance(entryBook)),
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
