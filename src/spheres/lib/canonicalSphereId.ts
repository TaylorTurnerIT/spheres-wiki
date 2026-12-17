/**
 * Resolve a sphere's canonical un-suffixed id for shared tags and icons.
 * Uses an explicit canonical id recorded at identity assignment when present,
 * and falls back to stripping `-sop` / `-usop` suffixes for direct callers/tests.
 */
export function canonicalSphereId(
  sphereId: string,
  canonical?: string,
): string {
  return canonical || sphereId.replace(/-(?:sop|usop)(?:-\d+)?$/, "");
}
