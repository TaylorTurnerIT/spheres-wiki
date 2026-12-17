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
  /** Classify a child card (e.g. class trait or FCB row) relative to its owner page's edition. */
  classifyChildProvenance?(
    input: EntryProvenanceInput & { readonly ownerEdition?: string },
  ): string;
  /** Resolve an entry's effective edition (undefined when editionless or not applicable). */
  resolveEntryEdition?(input: EntryProvenanceInput): string | undefined;
  /** Optional edition compatibility predicate (defaults to always compatible). */
  areEditionsCompatible?(a?: string, b?: string): boolean;
  /** Optional supersession checker for a collection of entries. */
  buildSupersededChecker?<TEntry>(
    entries: Iterable<TEntry>,
    bookMetaMap: ReadonlyMap<string, { readonly edition?: string }>,
    scopeOf?: (entry: TEntry) => string | undefined,
  ): (entry: TEntry) => boolean;
}

/** Default no-op policy for single-edition or core-only wikis. */
export const DEFAULT_ENTRY_POLICY: EntryPolicy = {
  classifyProvenance() {
    return "";
  },
  classifyChildProvenance() {
    return "";
  },
  resolveEntryEdition(input) {
    return input.entryEdition ?? input.sourceBook?.edition;
  },
  areEditionsCompatible() {
    return true;
  },
};

/**
 * Optional browser-side entry visibility & filter policy registered once by a
 * site shell (e.g., `SpheresWikiPage.astro`) so core client modules
 * (`browseFilterClient`, `quickSearch`, `searchClient`, `tabbedContentClient`,
 * `classPageClient`, `ArchetypeSwapper`) never import site preference modules.
 */
export interface ClientEntryPolicy {
  /** Whether a single item with optional `system` and `provenance` is visible under active user preferences. */
  isEntryVisible(system?: string, provenance?: string): boolean;
  /** Whether any preference filter is actively hiding entries. */
  hasActiveContentFilters(): boolean;
  /** Pagefind filter map for the active user preferences (`not` / `any` filter clauses). */
  buildSearchFilters(): Record<string, unknown>;
  /** Apply DOM-level preference visibility filters to an optional root element. */
  applyDomFilters(root?: ParentNode, options?: { notify?: boolean }): void;
  /** Subscribe to preference-applied DOM updates; returns an unsubscribe function. */
  onPreferencesApplied(listener: () => void): () => void;
  /** Optional human-readable notice when results are hidden by user preferences. */
  hiddenResultsNotice?(hiddenCount: number): string;
}

const DEFAULT_CLIENT_ENTRY_POLICY: ClientEntryPolicy = {
  isEntryVisible() {
    return true;
  },
  hasActiveContentFilters() {
    return false;
  },
  buildSearchFilters() {
    return {};
  },
  applyDomFilters() {},
  onPreferencesApplied() {
    return () => {};
  },
};

let activeClientEntryPolicy: ClientEntryPolicy = DEFAULT_CLIENT_ENTRY_POLICY;

export function registerClientEntryPolicy(policy: ClientEntryPolicy): void {
  activeClientEntryPolicy = policy;
}

export function getClientEntryPolicy(): ClientEntryPolicy {
  return activeClientEntryPolicy;
}
