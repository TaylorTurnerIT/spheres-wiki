// Public EntryPolicy and split display-preference contracts for @spheres-wiki/core.
// Separates universal UI settings (shareable via a first-party .spheres.wiki cookie)
// from PF1e provenance rules and site-specific edition policies.

export type CoreCardView = "full" | "compact";

/**
 * Universal reading settings shared across wikis in the same root domain.
 * @public Contract for Gate 2 split UI preference extraction.
 */
export interface CoreUiPreferences {
  readonly theme: string;
  readonly contentScale: number;
  readonly cardView: CoreCardView;
}

export interface EntryProvenanceInput {
  readonly sourceBook?: {
    readonly slug?: string;
    readonly publisher?: string;
    readonly publishedDate?: string;
    readonly edition?: string;
  };
  readonly entryEdition?: string;
  readonly system?: string;
  readonly superseded?: boolean;
}

/**
 * Optional site/PF1e policy injected into core and PF1e components so generic
 * shells never import PowerEdition or Spheres edition counterparts directly.
 */
export interface EntryPolicy {
  classifyProvenance(input: EntryProvenanceInput): string;
}

/** Default no-op policy for single-edition or core-only wikis. */
export const DEFAULT_ENTRY_POLICY: EntryPolicy = {
  classifyProvenance() {
    return "";
  },
};
