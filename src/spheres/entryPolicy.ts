import type {
  EntryPolicy,
  EntryProvenanceInput,
} from "@/core/contracts/entryPolicy";
import {
  classifyEntryProvenance,
  compactProvenance,
} from "@/lib/contentPreferences";
import type { BookMeta, PowerEdition } from "@/lib/types";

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
};
