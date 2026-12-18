// src/lib/inferFromPath.ts
// Thin adapter delegating path inference to the composed WikiPlugin registry.

import { inferEntryFromPath } from "@spheres-wiki/core/content/pluginRegistry";
import {
  inferArchetypeFeaturePath,
  inferArchetypePath,
  inferClassFeaturePath,
  inferClassPath,
  inferClassTraitPath,
  inferFeatPath,
  inferMagicItemPath,
} from "@spheres-wiki/pf1e/plugins/pf1ePlugin";
import {
  inferBoonPath,
  inferDrawbackPath,
  inferSpherePath,
  inferTalentPath,
  inferTraditionPath,
} from "@/spheres/plugins/spheresPlugin";
import {
  SPHERES_KNOWN_SYSTEMS,
  SPHERES_PLUGIN_REGISTRY,
  STAGED_SYSTEMS,
} from "@/spheres/wikiPlugins";

export { STAGED_SYSTEMS };

type EntryType =
  | "sphere"
  | "talent"
  | "feat"
  | "class"
  | "class-feature"
  | "class-trait"
  | "archetype"
  | "archetype-feature"
  | "article"
  | "tag"
  | "drawback"
  | "boon"
  | "tradition"
  | "magic-item";

type InferredFields = {
  type?: EntryType;
  id?: string;
  sphere?: string;
  className?: string;
  featureId?: string;
  archetypeId?: string;
  category?: string;
  system?: string;
  drawbackKind?: "general" | "sphere" | "dual-sphere";
  traditionKind?: "standard" | "custom" | "card" | "variant";
};

type WithSystem = (fields: InferredFields) => InferredFields;

function wrapResult(
  result: Record<string, unknown> | null,
  withSystem: WithSystem,
): InferredFields | undefined {
  return result ? withSystem(result as InferredFields) : undefined;
}

export function resolveSphereEntry(
  parts: string[],
  withSystem: WithSystem,
): InferredFields | undefined {
  return wrapResult(
    inferTalentPath(parts) ?? inferFeatPath(parts) ?? inferSpherePath(parts),
    withSystem,
  );
}

export function resolveArchetypeEntry(
  parts: string[],
  withSystem: WithSystem,
): InferredFields | undefined {
  return wrapResult(
    inferArchetypeFeaturePath(parts) ?? inferArchetypePath(parts),
    withSystem,
  );
}

export function resolveClassEntry(
  parts: string[],
  withSystem: WithSystem,
): InferredFields | undefined {
  return wrapResult(
    inferClassTraitPath(parts) ??
      inferClassFeaturePath(parts) ??
      inferClassPath(parts),
    withSystem,
  );
}

export function resolveMagicItemEntry(
  parts: string[],
  withSystem: WithSystem,
): InferredFields | undefined {
  return wrapResult(inferMagicItemPath(parts), withSystem);
}

export function resolveCastingTraditionEntry(
  parts: string[],
  withSystem: WithSystem,
): InferredFields | undefined {
  return wrapResult(
    inferBoonPath(parts) ??
      inferDrawbackPath(parts) ??
      inferTraditionPath(parts),
    withSystem,
  );
}

/**
 * Infers structural metadata from an Astro content entry's file id using the
 * composed `WikiPlugin` path-inference registry.
 */
export function inferFromPath(fileId: string): InferredFields {
  return inferEntryFromPath(
    SPHERES_PLUGIN_REGISTRY,
    fileId,
    SPHERES_KNOWN_SYSTEMS,
  ) as InferredFields;
}
