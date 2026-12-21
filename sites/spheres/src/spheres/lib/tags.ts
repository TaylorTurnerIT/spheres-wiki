import { getPluginAutoTags } from "@spheres-wiki/core/content/pluginRegistry";
import { hasEntryPrerequisites } from "@spheres-wiki/core/lib/entrySummary";
import {
  buildCoreOrderedTagIds,
  lowerEntryTags,
  sortTagsByPriority,
} from "@spheres-wiki/core/lib/tags";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import {
  getCanonicalMagicItemCategory,
  getMagicItemCategoryTagId,
} from "@/spheres/lib/magicItemCategories";
import type { AnyEntry, BookMeta, TagEntry } from "@/spheres/types";
import { SPHERES_PLUGIN_REGISTRY } from "@/spheres/wikiPlugins";

export { hasEntryPrerequisites, sortTagsByPriority };

type SphereTagOptions = {
  currentSphereId?: string;
  /** Show sphere identity tags (e.g. "alteration-sphere"). Superseded by includeSphere. */
  showHidden?: boolean;
  /** Alias for showHidden — show sphere identity tags. */
  includeSphere?: boolean;
};

function hasDualSphereField(entry: AnyEntry): boolean {
  if (entry.type === "drawback" && entry.drawbackKind === "dual-sphere") {
    return true;
  }
  return (
    "dualSphere" in entry && entry.dualSphere != null && entry.dualSphere !== ""
  );
}

function getPrimarySphereTag(
  entry: AnyEntry & { sphere?: string; canonicalSphere?: string },
  isDualSphere: boolean,
  userTags: string[],
  options?: SphereTagOptions,
): string | undefined {
  if (!entry.sphere) return undefined;
  const showHidden = !!(options?.showHidden || options?.includeSphere);
  const isMultiSphere =
    isDualSphere || userTags.some((id) => id.endsWith("-sphere"));
  if (!showHidden && !isMultiSphere) return undefined;
  return `${canonicalSphereId(entry.sphere, entry.canonicalSphere)}-sphere`;
}

function getDualSphereIdentityTag(
  entry: AnyEntry & { dualSphere?: string; canonicalDualSphere?: string },
  isDualSphere: boolean,
): string | undefined {
  if (!isDualSphere || !entry.dualSphere || entry.dualSphere === "any") {
    return undefined;
  }
  return `${canonicalSphereId(entry.dualSphere, entry.canonicalDualSphere)}-sphere`;
}

function getSphereIdentityTags(
  entry: AnyEntry,
  isDualSphere: boolean,
  userTags: string[],
  options?: SphereTagOptions,
): string[] {
  if (entry.type !== "talent" && entry.type !== "feat") return [];
  const tags: string[] = [];
  const primary = getPrimarySphereTag(entry, isDualSphere, userTags, options);
  if (primary) tags.push(primary);
  const dual = getDualSphereIdentityTag(entry, isDualSphere);
  if (dual) tags.push(dual);
  return tags;
}

/**
 * Computes the system-derived auto-tags for an entry by delegating intrinsic
 * tags to `SPHERES_PLUGIN_REGISTRY` `autoTags` hooks and adding site-only
 * magic-item category and visibility-gated sphere identity tags.
 */
export function getSystemAutoTags(
  entry: AnyEntry,
  _bookMetaMap: ReadonlyMap<string, BookMeta>,
  options?: SphereTagOptions,
): Set<string> {
  const tags = new Set<string>(
    getPluginAutoTags(
      SPHERES_PLUGIN_REGISTRY,
      entry as unknown as { type: string } & Record<string, unknown>,
    ),
  );
  const userTags = lowerEntryTags(entry);
  const isDualSphere = hasDualSphereField(entry);

  if (entry.type === "magic-item") {
    tags.add(getMagicItemCategoryTagId(getCanonicalMagicItemCategory(entry)));
  }
  for (const t of getSphereIdentityTags(
    entry,
    isDualSphere,
    userTags,
    options,
  )) {
    tags.add(t);
  }

  return tags;
}

export function buildOrderedTagIds(
  entry: AnyEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  tagMap: ReadonlyMap<string, TagEntry>,
  options?: SphereTagOptions,
): string[] {
  const autoTags = getSystemAutoTags(entry, bookMetaMap, options);
  return buildCoreOrderedTagIds(entry, autoTags, tagMap, options);
}
