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
import { buildRenderedSphereDrawbacksCore } from "@spheres-wiki/spheres/lib/spherePageRoutes";
import { SYSTEMS } from "@/config/site";
import { drawbackDetailPath } from "@/spheres/castingTraditions/routes";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import {
  classifyEntryProvenance,
  compactProvenance,
  resolveEffectivePowerEdition,
} from "@/spheres/lib/contentPreferences";
import {
  arePowerEditionsCompatible,
  isPowerEdition,
  supersededEntryKey,
} from "@/spheres/lib/editionCounterparts";
import { canonicalClassId } from "@/spheres/lib/entryIdentity";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import { titleCaseSlug } from "@/spheres/lib/textFormat";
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
  return arePowerEditionsCompatible(entryEdition, sphereEdition, "layered");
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
    isEntryCompatible: (entryEdition, sphereEdition) =>
      isCompatiblePowerEdition(
        isPowerEdition(entryEdition) ? entryEdition : undefined,
        isPowerEdition(sphereEdition) ? sphereEdition : undefined,
      ),
    supersededSphereIds: superseded?.sphereIds,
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

/** Pre-indexed Power sphere drawbacks keyed by target sphere ID. */
interface SphereDrawbackIndex {
  readonly bySphereId: ReadonlyMap<string, readonly DrawbackEntry[]>;
  readonly bookMetaMap?: ReadonlyMap<string, BookMeta>;
}

function pushDrawbackBucket(
  buckets: Map<string, DrawbackEntry[]>,
  sphereId: string,
  drawback: DrawbackEntry,
): void {
  const existing = buckets.get(sphereId);
  if (existing) existing.push(drawback);
  else buckets.set(sphereId, [drawback]);
}

/** Build a sphere-ID index of Power sphere drawbacks once per `getStaticPaths()`. */
export function createSphereDrawbackIndex(
  drawbackMap: ReadonlyMap<string, DrawbackEntry>,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
): SphereDrawbackIndex {
  const bySphereId = new Map<string, DrawbackEntry[]>();
  for (const drawback of drawbackMap.values()) {
    if (drawback.system !== "power") continue;
    if (
      drawback.drawbackKind !== "sphere" &&
      drawback.drawbackKind !== "dual-sphere"
    ) {
      continue;
    }
    const targets = new Set<string>();
    if (drawback.sphere) targets.add(drawback.sphere);
    if (drawback.spheres) {
      for (const s of drawback.spheres) targets.add(s);
    }
    for (const sphereId of targets) {
      pushDrawbackBucket(bySphereId, sphereId, drawback);
    }
  }
  return { bySphereId, bookMetaMap };
}

/** Collect Power sphere-specific drawbacks using a pre-built {@link SphereDrawbackIndex}. */
export function collectSphereDrawbacksFromIndex(
  index: SphereDrawbackIndex,
  system: string,
  sphereId: string,
  sphereEdition?: PowerEdition,
): DrawbackEntry[] {
  if (system !== "power") return [];
  const candidates = index.bySphereId.get(sphereId);
  if (!candidates || candidates.length === 0) return [];
  return candidates
    .filter((drawback) =>
      isCompatiblePowerEdition(
        entryPowerEdition(drawback, index.bookMetaMap),
        sphereEdition,
      ),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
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
  return collectSphereDrawbacksFromIndex(
    createSphereDrawbackIndex(drawbackMap, bookMetaMap),
    system,
    sphereId,
    sphereEdition,
  );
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

/** Pre-indexed sphere-linked archetypes keyed by canonical sphere ID. */
interface SphereArchetypeIndex {
  readonly byCanonicalSphere: ReadonlyMap<string, readonly ArchetypeEntry[]>;
  readonly classIndex: ReadonlyMap<string, ClassEntry>;
  readonly bookMetaMap?: ReadonlyMap<string, BookMeta>;
}

/** Build a canonical-sphere index of archetypes once per `getStaticPaths()`. */
export function createSphereArchetypeIndex(
  archetypes: Iterable<ArchetypeEntry>,
  sphereMap: ReadonlyMap<string, SphereEntry>,
  classMap: ReadonlyMap<string, ClassEntry>,
  bookMetaMap?: ReadonlyMap<string, BookMeta>,
): SphereArchetypeIndex {
  const sphereCanonById = buildSphereCanonicalLookup(sphereMap);
  const classIndex = buildSystemIdIndex(classMap.values());
  const byCanonicalSphere = new Map<string, ArchetypeEntry[]>();
  for (const arc of archetypes) {
    if (!SYSTEMS[arc.system] || !arc.spheres?.length) continue;
    const seenSpheres = new Set<string>();
    for (const rawId of arc.spheres) {
      const resolved = sphereCanonById.get(rawId) ?? canonicalSphereId(rawId);
      if (seenSpheres.has(resolved)) continue;
      seenSpheres.add(resolved);
      const bucket = byCanonicalSphere.get(resolved);
      if (bucket) bucket.push(arc);
      else byCanonicalSphere.set(resolved, [arc]);
    }
  }
  return { byCanonicalSphere, classIndex, bookMetaMap };
}

/** Collect associated archetypes for `currentSphere` from a pre-built index. */
export function collectSphereArchetypesFromIndex(
  index: SphereArchetypeIndex,
  currentSphere: SphereEntry,
  supersededArchetypeKeys?: ReadonlySet<string>,
): AssociatedArchetypeLink[] {
  const targetCanonical = canonicalSphereId(
    currentSphere.id,
    currentSphere.canonicalId,
  );
  const candidates = index.byCanonicalSphere.get(targetCanonical);
  if (!candidates || candidates.length === 0) return [];
  const currentEdition = entryPowerEdition(currentSphere, index.bookMetaMap);
  const deduped = new Map<
    string,
    { arc: ArchetypeEntry; cls: ClassEntry | undefined }
  >();

  for (const arc of candidates) {
    const arcEdition = entryPowerEdition(arc, index.bookMetaMap);
    if (!isCompatiblePowerEdition(arcEdition, currentEdition)) continue;

    const cls = resolveArchetypeClass(arc, index.classIndex);
    if (index.classIndex.size > 0) {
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
      const entryBook = index.bookMetaMap?.get(arc.sourceBook);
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
        className: cls?.name ?? titleCaseSlug(arc.className),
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
  return collectSphereArchetypesFromIndex(
    createSphereArchetypeIndex(archetypes, sphereMap, classMap, bookMetaMap),
    currentSphere,
    supersededArchetypeKeys,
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
  return buildRenderedSphereDrawbacksCore({
    drawbacks,
    drawbackContentMap,
    drawbackHtmlMap,
    drawbackBodyMap,
    bookMetaMap,
    tagMap,
    entryPolicy: spheresEntryPolicy,
    drawbackUrlOf: (d) => url(drawbackDetailPath(d)),
    resolveTagIds: (d) => buildOrderedTagIds(d, bookMetaMap, tagMap),
    supersededDrawbacks,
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
