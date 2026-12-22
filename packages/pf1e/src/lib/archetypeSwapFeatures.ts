import type { Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry } from "../types";
import type { RenderedSwapFeature } from "./archetypeSwapDom";

export interface CompatibleArchetypeRef {
  id: string;
  canonicalId?: string;
  compatibleWith?: readonly string[];
}

export function archetypeFeaturesEndpointPath(
  system: string,
  classId: string,
): string {
  return `/${system}/classes/${classId}/archetype-features.json`;
}

export function buildCompatibleByArchetype(
  options: readonly CompatibleArchetypeRef[],
): Map<string, string[]> {
  const actualIdByCanonical = new Map(
    options.map((opt) => [opt.canonicalId ?? opt.id, opt.id]),
  );
  return new Map(
    options
      .filter((opt) => opt.compatibleWith && opt.compatibleWith.length > 0)
      .map((opt) => [
        opt.id,
        (opt.compatibleWith as readonly string[]).map(
          (partner) => actualIdByCanonical.get(partner) ?? partner,
        ),
      ]),
  );
}

export function serializeArchetypeSwapFeature(
  feature: ArchetypeFeatureEntry,
  compatibleByArchetype: ReadonlyMap<string, readonly string[]>,
  hrefs?: ReadonlyMap<string, string>,
  html = "",
): RenderedSwapFeature {
  const archetypeId = feature.isAlternateClassFeature
    ? feature.id
    : feature.archetypeId;
  const href = hrefs?.get(feature.id);
  const nonExclusiveTargets = feature.nonExclusiveTargets ?? [];
  const compatibleWith = compatibleByArchetype.get(archetypeId) ?? [];

  return {
    featureId: feature.id,
    name: feature.name,
    ...(href ? { href } : {}),
    archetypeId,
    level: feature.level,
    replaces: feature.replaces ?? [],
    alters: feature.alters ?? [],
    mutuallyExclusive: feature.mutuallyExclusive !== false,
    ...(nonExclusiveTargets.length > 0 ? { nonExclusiveTargets } : {}),
    ...(compatibleWith.length > 0
      ? { compatibleWith: [...compatibleWith] }
      : {}),
    classOverrides: feature.classOverrides ?? {},
    html,
  };
}

export function buildSwapFeaturePayload(
  archetypeFeatures: readonly ArchetypeFeatureEntry[],
  options: readonly CompatibleArchetypeRef[],
  hrefs: ReadonlyMap<string, string> | undefined,
  renderedHtmlById: ReadonlyMap<string, string>,
): RenderedSwapFeature[] {
  const compatibleByArchetype = buildCompatibleByArchetype(options);
  return archetypeFeatures.map((feature) =>
    serializeArchetypeSwapFeature(
      feature,
      compatibleByArchetype,
      hrefs,
      renderedHtmlById.get(feature.id) ?? "",
    ),
  );
}
