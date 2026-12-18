/** Canonical key used by typed entry stores, errata provenance maps, and raw collection caches. */
export function contentEntryKey(
  type: string,
  system: string | undefined,
  id: string,
): string {
  return `${type}:${system ?? "_"}:${id}`;
}
