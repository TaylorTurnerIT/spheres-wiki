/**
 * Branded canonical sphere ID (edition suffixes such as `-sop` / `-usop` stripped).
 * Assignable to `string` everywhere while keeping canonical-only APIs type-distinct
 * from raw entry IDs.
 */
export type CanonicalSphereId = string & {
  readonly __brand: "CanonicalSphereId";
};

/**
 * Resolve a sphere's canonical un-suffixed id for shared tags and icons.
 * Uses an explicit canonical id recorded at identity assignment when present,
 * and falls back to stripping `-sop` / `-usop` suffixes for direct callers/tests.
 */
export function canonicalSphereId(
  sphereId: string,
  canonical?: string,
): CanonicalSphereId {
  return (canonical ||
    sphereId.replace(/-(?:sop|usop)(?:-\d+)?$/, "")) as CanonicalSphereId;
}
