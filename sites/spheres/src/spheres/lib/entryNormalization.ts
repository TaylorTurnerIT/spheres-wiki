import { mergeNormalizedEntry } from "@spheres-wiki/core/contracts/entryPlugin";
import { inferFromPath } from "@/spheres/lib/inferFromPath";

/**
 * Merge raw frontmatter with path-derived identity fields.
 *
 * Path inference wins for fields encoded by the directory (`type`, `id`,
 * `system`, and relationship fields). Legacy root-level entries may still
 * supply `system` through frontmatter or book metadata when the path has no
 * system segment. Callers add the owning book as `sourceBook` after this
 * normalization step.
 */
export function normalizeEntryData(
  raw: Record<string, unknown>,
  fileId: string,
  bookSystem?: string,
): Record<string, unknown> {
  return mergeNormalizedEntry(raw, inferFromPath(fileId), bookSystem);
}
