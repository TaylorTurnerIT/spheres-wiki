import { resolveEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import {
  buildSystemIdIndex,
  systemCssKey,
  systemIdKey,
} from "@spheres-wiki/core/lib/systems";
import { url } from "@spheres-wiki/core/lib/url";
import { archetypeDetailPath } from "@spheres-wiki/pf1e/lib/classAttachments";
import { getFeatUrl } from "@spheres-wiki/pf1e/lib/featCategories";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import type { SectionResult } from "@spheres-wiki/spheres/lib/categorize";
import {
  type AssociatedArchetypeLink,
  buildRenderedSphereSectionsCore,
  buildSphereFilterFacetsCore,
  buildSphereMetaDescription,
  collectDualSpheresCore,
  type DualSphereGroup,
  type RenderedSphereDrawback,
  type SphereFilterFacets,
} from "@spheres-wiki/spheres/lib/sphereCatalog";
import { SYSTEMS } from "@/config/site";
import { drawbackDetailPath } from "@/spheres/castingTraditions/routes";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import {
  classifyEntryProvenance,
  compactProvenance,
  resolveEffectivePowerEdition,
} from "@/spheres/lib/contentPreferences";
import { supersededEntryKey } from "@/spheres/lib/editionCounterparts";
import { canonicalClassId } from "@/spheres/lib/entryIdentity";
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

export { buildSphereMetaDescription };

/** Label for advanced-tier talents in each system's own terminology. */
export function advancedTierLabel(system: string): string {
  return SYSTEMS[system]?.advancedTierLabel ?? "Advanced";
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

/** Compute tag, book, and tier facets for the sphere catalog workbench. */
export function buildSphereFilterFacets(
  system: string,
  sphere: SphereEntry,
  sectionTalents: TalentEntry[],
  feats: FeatEntry[],
  tagMap: ReadonlyMap<string, TagEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): { facets: SphereFilterFacets; entryFilterTags: Map<string, string[]> } {
  return buildSphereFilterFacetsCore({
    system,
    sphere,
    sectionTalents,
    feats,
    tagMap,
    bookMetaMap,
    advancedTierLabel,
    resolveTagIds: (entry, sphereId) =>
      buildOrderedTagIds(
        entry as TalentEntry | FeatEntry,
        bookMetaMap,
        tagMap,
        { currentSphereId: sphereId },
      ),
  });
}

type SupersededDualSets = {
  sphereIds?: ReadonlySet<string>;
  talentKeys?: ReadonlySet<string>;
  featKeys?: ReadonlySet<string>;
};

/** Collect partner spheres and their linked dual-sphere entries on this sphere. */
export function collectDualSpheres(
  talents: TalentEntry[],
  feats: FeatEntry[],
  sphereMap: ReadonlyMap<string, SphereEntry>,
  currentSphere: SphereEntry,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
  superseded?: SupersededDualSets,
): DualSphereGroup[] {
  return collectDualSpheresCore({
    talents,
    feats,
    sphereMap,
    currentSphere,
    bookMetaMap,
    entryPolicy: spheresEntryPolicy,
    isSuperseded: (entry) => {
      if (entry.type === "sphere") {
        return Boolean(superseded?.sphereIds?.has(entry.id));
      }
      const keys =
        entry.type === "feat" ? superseded?.featKeys : superseded?.talentKeys;
      return Boolean(keys?.has(supersededEntryKey(entry)));
    },
  });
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
    const summary = resolveEntrySummary(d.summary, drawbackBodyMap?.get(d.id));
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

/** Resolve all category entries into pre-computed EntryCard view models. */
export function buildRenderedSphereSections(input: BuildRenderedSectionsInput) {
  return buildRenderedSphereSectionsCore({
    ...input,
    entryPolicy: spheresEntryPolicy,
    featUrlOf: (feat) => url(getFeatUrl(feat as FeatEntry, input.tagMap)),
    resolveTagIds: (entry, sphereId) =>
      buildOrderedTagIds(
        entry as TalentEntry | FeatEntry,
        input.bookMetaMap,
        input.tagMap,
        { currentSphereId: sphereId },
      ),
    isSuperseded: (entry) => {
      const superseded =
        entry.type === "feat" ? input.supersededFeats : input.supersededTalents;
      return Boolean(superseded?.has(supersededEntryKey(entry)));
    },
  });
}
