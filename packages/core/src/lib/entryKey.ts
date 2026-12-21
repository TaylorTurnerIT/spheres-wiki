import type { ScopedEntryKey } from "../contracts/entryPlugin";

/** Canonical key used by typed entry stores, errata provenance maps, and raw collection caches. */
export function contentEntryKey(
  type: string,
  system: string | undefined,
  id: string,
): string {
  return `${type}:${system ?? "_"}:${id}`;
}

/** Branded key used inside per-type entry store maps: `${system ?? ""}:${id}`. */
export function toScopedEntryKey(
  system: string | undefined,
  id: string,
): ScopedEntryKey {
  return `${system ?? ""}:${id}` as ScopedEntryKey;
}
