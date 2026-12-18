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

export { hasEntryPrerequisites, sortTagsByPriority };

type SphereTagOptions = {
  currentSphereId?: string;
  /** Show sphere identity tags (e.g. "alteration-sphere"). Superseded by includeSphere. */
  showHidden?: boolean;
  /** Alias for showHidden — show sphere identity tags. */
  includeSphere?: boolean;
};

/** Static entry-type → auto-tag mapping. Tier tags are 1:1 (tier name = tag id). */
const ENTRY_TYPE_AUTO_TAGS: Partial<Record<AnyEntry["type"], string>> = {
  talent: "talent",
  feat: "feat",
  sphere: "sphere",
  "class-trait": "class-trait",
  "magic-item": "magic-item",
};

const TALENT_TIER_TAGS = new Set(["base", "basic", "advanced"]);

function hasPrerequisitesFlag(entry: AnyEntry): boolean {
  return "hasPrerequisites" in entry && entry.hasPrerequisites === true;
}

/** Entry-type tag + talent tier tag (e.g. "talent" + "basic"). */
function getEntryTypeAndTierTags(entry: AnyEntry): string[] {
  const tags: string[] = [];
  const typeTag = ENTRY_TYPE_AUTO_TAGS[entry.type];
  if (typeTag) tags.push(typeTag);
  if (
    entry.type === "talent" &&
    entry.tier &&
    TALENT_TIER_TAGS.has(entry.tier)
  ) {
    tags.push(entry.tier);
  }
  if (
    entry.type === "drawback" &&
    (entry.drawbackKind === "sphere" || entry.drawbackKind === "dual-sphere")
  ) {
    tags.push("sphere-specific-drawback");
  }
  if (entry.type === "magic-item") {
    tags.push(getMagicItemCategoryTagId(getCanonicalMagicItemCategory(entry)));
  }
  return tags;
}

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
 * Computes the system-derived auto-tags for an entry: entry-type tag, tier tag,
 * prerequisite flag, and dual-sphere identity tags.
 */
export function getSystemAutoTags(
  entry: AnyEntry,
  _bookMetaMap: ReadonlyMap<string, BookMeta>,
  options?: SphereTagOptions,
): Set<string> {
  const tags = new Set<string>();
  const userTags = lowerEntryTags(entry);
  const isDualSphere = hasDualSphereField(entry);

  for (const t of getEntryTypeAndTierTags(entry)) tags.add(t);
  if (hasPrerequisitesFlag(entry)) tags.add("has-prerequisites");
  if (isDualSphere) tags.add("dual-sphere");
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
