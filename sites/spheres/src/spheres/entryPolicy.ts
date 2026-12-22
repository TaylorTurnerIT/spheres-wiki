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
import {
  arePowerEditionsCompatible,
  type EditionCompatibilityMode,
  isPowerEdition,
  supersededByPolishedChecker,
} from "@/spheres/lib/editionCounterparts";
import type { BookMeta, PowerEdition } from "@/spheres/types";

const ENTRY_POLICY_EDITION_MODE: EditionCompatibilityMode = "symmetric";

function toPowerEdition(value: string | undefined): PowerEdition | undefined {
  return isPowerEdition(value) ? value : undefined;
}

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
          toPowerEdition(input.entryEdition),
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
          toPowerEdition(input.entryEdition),
          input.system,
          toPowerEdition(input.ownerEdition),
          Boolean(input.superseded),
        ),
      ) ?? ""
    );
  },
  resolveEntryEdition(input: EntryProvenanceInput): string | undefined {
    return resolveEffectivePowerEdition(
      input.sourceBook as BookMeta | undefined,
      toPowerEdition(input.entryEdition),
      input.system,
    );
  },
  areEditionsCompatible(a?: string, b?: string): boolean {
    return arePowerEditionsCompatible(
      toPowerEdition(a),
      toPowerEdition(b),
      ENTRY_POLICY_EDITION_MODE,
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
