import type {
  EntryPolicy,
  EntryProvenanceInput,
} from "@spheres-wiki/core/contracts/entryPolicy";
import {
  classifyChildCardProvenance,
  classifyEntryProvenance,
  compactProvenance,
  resolveEffectivePowerEdition,
} from "@/spheres/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";
import { editionsMatch } from "@/spheres/lib/magicItemCategories";
import type { BookMeta, PowerEdition } from "@/spheres/types";

/**
 * Spheres Wiki `EntryPolicy` adapter over publisher provenance and Spheres of
 * Power edition supersession (`polished` / `ultimate` / `original`).
 */
export const spheresEntryPolicy: EntryPolicy = {
  classifyProvenance(input: EntryProvenanceInput): string {
    return (
      compactProvenance(
        classifyEntryProvenance(
          input.sourceBook as BookMeta | undefined,
          input.entryEdition as PowerEdition | undefined,
          input.system,
          { supersededByPolished: Boolean(input.superseded) },
        ),
      ) ?? ""
    );
  },
  classifyChildProvenance(input): string {
    return (
      compactProvenance(
        classifyChildCardProvenance(
          input.sourceBook as BookMeta | undefined,
          input.entryEdition as PowerEdition | undefined,
          input.system,
          input.ownerEdition as PowerEdition | undefined,
          Boolean(input.superseded),
        ),
      ) ?? ""
    );
  },
  resolveEntryEdition(input: EntryProvenanceInput): string | undefined {
    return resolveEffectivePowerEdition(
      input.sourceBook as BookMeta | undefined,
      input.entryEdition as PowerEdition | undefined,
      input.system,
    );
  },
  areEditionsCompatible(a?: string, b?: string): boolean {
    return editionsMatch(
      a as PowerEdition | undefined,
      b as PowerEdition | undefined,
    );
  },
  buildSupersededChecker(entries, bookMetaMap, scopeOf) {
    return supersededByPolishedChecker(
      entries as Iterable<any>,
      bookMetaMap as ReadonlyMap<string, BookMeta>,
      scopeOf as ((entry: any) => string | undefined) | undefined,
    );
  },
};
