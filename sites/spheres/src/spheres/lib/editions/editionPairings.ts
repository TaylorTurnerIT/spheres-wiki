import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import {
  archetypeFeatureDetailPath,
  classFeatureDetailPath,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import { getFeatUrl } from "@spheres-wiki/pf1e/lib/featCategories";
import {
  boonDetailPath,
  drawbackDetailPath,
  traditionDetailPath,
} from "@/spheres/castingTraditions/routes";
import {
  canonicalClassId,
  canonicalSphereId,
} from "@/spheres/lib/entryIdentity";
import type {
  ArchetypeEntry,
  BookMeta,
  BoonEntry,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  DrawbackEntry,
  FeatEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
  TalentEntry,
  TraditionEntry,
} from "@/spheres/types";
import {
  type EditionPairing,
  type EditionScope,
  findEditionEntry,
  indexPowerEditions,
  otherEditions,
  powerEntryEdition,
} from "./editionCore";
import { EDITIONS, type EditionInfo, makeEditionInfo } from "./editionUi";

export const SPHERE_PAIRING: EditionPairing<SphereEntry> = {
  hrefOf: (sphere) => `/${sphere.system}/${sphere.id}/`,
};

export const CLASS_PAIRING: EditionPairing<ClassEntry> = {
  hrefOf: (cls) => `/${cls.system}/classes/${cls.id}/`,
};

export const CLASS_FEATURE_PAIRING: EditionPairing<ClassFeatureEntry> = {
  scopeOf: (feature) =>
    canonicalClassId(feature.className, feature.canonicalClassName),
  hrefOf: classFeatureDetailPath,
};

export const CLASS_TRAIT_PAIRING: EditionPairing<ClassTraitEntry> = {
  scopeOf: (trait) =>
    canonicalClassId(trait.className, trait.canonicalClassName),
  hrefOf: (trait) =>
    `/${trait.system}/classes/${trait.className}/traits/${trait.id}/`,
};

export const ARCHETYPE_PAIRING: EditionPairing<ArchetypeEntry> = {
  scopeOf: (archetype) =>
    canonicalClassId(archetype.className, archetype.canonicalClassName),
  hrefOf: (archetype) =>
    `/${archetype.system}/classes/${archetype.className}/${archetype.id}/`,
};

type ArchetypeFeaturePairingRecord = {
  id: string;
  canonicalId?: string;
  system: string;
  sourceBook: string;
  edition?: PowerEdition;
  className: string;
  canonicalClassName?: string;
  archetypeId: string;
  canonicalArchetypeId?: string;
  isAlternateClassFeature?: boolean;
};

/** Archetype features pair within their canonical class and archetype (or ACF) scope. */
export const ARCHETYPE_FEATURE_PAIRING: EditionPairing<ArchetypeFeaturePairingRecord> =
  {
    scopeOf: (feature) => {
      const cls = canonicalClassId(
        feature.className,
        feature.canonicalClassName,
      );
      if (feature.isAlternateClassFeature) return `${cls}:acf`;
      const arc = canonicalClassId(
        feature.archetypeId,
        feature.canonicalArchetypeId,
      );
      return `${cls}:${arc}`;
    },
    hrefOf: (feature) => archetypeFeatureDetailPath(feature, feature.className),
  };

/** Drawbacks pair within their kind/sphere scope so general and sphere drawbacks never cross-pair. */
export const DRAWBACK_PAIRING: EditionPairing<DrawbackEntry> = {
  scopeOf: (drawback) => {
    if (drawback.drawbackKind === "sphere" && drawback.sphere) {
      return canonicalSphereId(drawback.sphere, drawback.canonicalSphere);
    }
    if (drawback.drawbackKind === "dual-sphere") {
      return (drawback.spheres ?? [])
        .map((s) => canonicalSphereId(s))
        .sort()
        .join("+");
    }
    return "general";
  },
  hrefOf: drawbackDetailPath,
};

export const BOON_PAIRING: EditionPairing<BoonEntry> = {
  hrefOf: boonDetailPath,
};

export const TRADITION_PAIRING: EditionPairing<TraditionEntry> = {
  hrefOf: traditionDetailPath,
};

/** Feats pair by canonical id alone; the feat route comes from its category. */
export function featPairing(
  tagMap: ReadonlyMap<string, TagEntry>,
): EditionPairing<FeatEntry> {
  return { hrefOf: (feat) => getFeatUrl(feat, tagMap) };
}

/** The sphere that a talent's own route lives under. */
function talentHref(talent: TalentEntry, sphereId: string): string {
  return `/${talent.system}/${sphereId}/${talent.id}/`;
}

/** A talent has a route under its sphere, a named dual sphere, or any sphere. */
function talentRoutesTo(talent: TalentEntry, sphereId: string): boolean {
  return (
    talent.sphere === sphereId ||
    talent.dualSphere === sphereId ||
    talent.dualSphere === "any"
  );
}

/**
 * Every sphere of the talent's system whose page lists the talent. With a
 * `{system}:{id}` sphere index, only `dualSphere: "any"` talents scan the
 * full sphere list; other talents resolve their one or two spheres directly.
 */
export function talentRouteSpheres(
  talent: TalentEntry,
  spheres: Iterable<SphereEntry>,
  sphereIndex?: ReadonlyMap<string, SphereEntry>,
): SphereEntry[] {
  if (sphereIndex && talent.dualSphere !== "any") {
    const named = new Set([talent.sphere, talent.dualSphere]);
    return [...named].flatMap((id) => {
      const sphere = id
        ? sphereIndex.get(systemIdKey(talent.system, id))
        : undefined;
      return sphere ? [sphere] : [];
    });
  }
  return Array.from(spheres).filter(
    (sphere) =>
      sphere.system === talent.system && talentRoutesTo(talent, sphere.id),
  );
}

type TalentEditionIndex = {
  bookMetaMap: ReadonlyMap<string, BookMeta>;
  /** Talents by edition, canonical sphere, and canonical id. */
  talents: Map<string, TalentEntry>;
  /** Spheres by edition and canonical id. */
  spheres: Map<string, SphereEntry>;
  /** "system:id" of every sphere that has a route. */
  sphereKeys: Set<string>;
};

/** A talent pairs within its canonical sphere. */
export const TALENT_SCOPE: EditionScope<TalentEntry> = (talent) =>
  canonicalSphereId(talent.sphere, talent.canonicalSphere);

/** Build once per `getStaticPaths()`; each talent route then looks itself up. */
export function buildTalentEditionIndex(
  talents: Iterable<TalentEntry>,
  spheres: Iterable<SphereEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): TalentEditionIndex {
  const sphereList = Array.from(spheres);
  return {
    bookMetaMap,
    talents: indexPowerEditions(talents, bookMetaMap, TALENT_SCOPE),
    spheres: indexPowerEditions(sphereList, bookMetaMap),
    sphereKeys: new Set(
      sphereList.map((sphere) => systemIdKey(sphere.system, sphere.id)),
    ),
  };
}

/**
 * The other edition's sphere for a route. A talent that spans spheres keeps its
 * counterpart on the matching sphere when the other talent routes there too, and
 * falls back to the other talent's own sphere. `undefined` means no route.
 */
function counterpartSphereId(
  other: TalentEntry,
  route: SphereEntry,
  edition: PowerEdition,
  index: TalentEditionIndex,
): string | undefined {
  const matched = findEditionEntry(route, edition, index.spheres);
  const candidates = [matched?.id, other.sphere];
  return candidates.find(
    (sphereId): sphereId is string =>
      sphereId !== undefined &&
      index.sphereKeys.has(systemIdKey(other.system, sphereId)) &&
      talentRoutesTo(other, sphereId),
  );
}

/** Edition data for one talent route (`route` is the sphere in its URL). */
export function talentEditionInfo(
  talent: TalentEntry,
  route: SphereEntry,
  index: TalentEditionIndex,
): EditionInfo | undefined {
  const currentEdition = powerEntryEdition(talent, index.bookMetaMap);
  if (!currentEdition) return undefined;
  const counterparts = otherEditions(currentEdition).flatMap((edition) => {
    const other = findEditionEntry(
      talent,
      edition,
      index.talents,
      TALENT_SCOPE,
    );
    const sphereId = other && counterpartSphereId(other, route, edition, index);
    return other && sphereId
      ? [
          {
            edition,
            label: EDITIONS[edition].label,
            href: talentHref(other, sphereId),
          },
        ]
      : [];
  });
  return makeEditionInfo(currentEdition, counterparts);
}
