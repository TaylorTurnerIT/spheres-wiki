/**
 * Identity and collision handling adapter for spheres.wiki content entries.
 * Delegates deterministic system-scoped ID assignment and collision auditing
 * to `src/core/content/identity.ts` using `SPHERES_PLUGIN_REGISTRY`.
 */

import {
  assignUniqueEntryIds,
  buildCoreIdentityCollisionReport,
  type CoreIdentityCollision,
  sourceBookInitials,
} from "@spheres-wiki/core/content/identity";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import type { PowerEdition } from "@/spheres/types";
import { SPHERES_PLUGIN_REGISTRY } from "@/spheres/wikiPlugins";

export { canonicalSphereId, contentEntryKey, sourceBookInitials };

type IdentityEntry = {
  type: string;
  id: string;
  system?: string;
  modifies?: string;
  edition?: PowerEdition;
};

export type IdentityRecord<T extends IdentityEntry = IdentityEntry> = {
  sourceBook: string;
  sourceBookTitle?: string;
  publishedDate: string;
  sourceIndex: number;
  edition?: PowerEdition;
  entry: T;
};

type AssignedIdentityRecord<T extends IdentityEntry = IdentityEntry> =
  IdentityRecord<T> & {
    originalId: string;
  };

/**
 * Resolve a class's canonical un-suffixed id for pairing across editions.
 * Same policy as `canonicalSphereId`: explicit canonical id first, then the
 * `-sop` suffix fallback for direct callers/tests.
 */
export function canonicalClassId(classId: string, canonical?: string): string {
  return canonicalSphereId(classId, canonical);
}

/** Assign deterministic, system-scoped ids using the Spheres plugin registry. */
export function assignSystemUniqueIds<T extends IdentityEntry>(
  records: IdentityRecord<T>[],
): AssignedIdentityRecord<T>[] {
  return assignUniqueEntryIds(
    records,
    SPHERES_PLUGIN_REGISTRY,
  ) as AssignedIdentityRecord<T>[];
}

/** Produce a serializable audit of legacy duplicate keys and scoped assignments. */
export function buildIdentityCollisionReport<T extends IdentityEntry>(
  records: IdentityRecord<T>[],
): CoreIdentityCollision[] {
  return buildCoreIdentityCollisionReport(records, SPHERES_PLUGIN_REGISTRY);
}
