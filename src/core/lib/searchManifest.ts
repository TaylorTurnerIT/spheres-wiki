// Core search manifest builder driven by `EntryKindDescriptor[]` + `EntryPolicy`.
import type {
  CoreBookMeta,
  CoreEntryStore,
} from "@/core/contracts/entryPlugin";
import type { EntryPolicy } from "@/core/contracts/entryPolicy";
import type { EntryKindDescriptor } from "@/core/contracts/searchRegistry";
import { compactProvenance } from "@/core/lib/preferencesUi";

export type ManifestEntry = {
  url: string;
  title: string;
  system: string;
  type: string;
  sphere?: string;
  tags?: string;
  provenance?: string;
  icon?: string;
  subtitle?: string;
  image?: string;
};

interface ManifestSourceEntry {
  readonly id: string;
  readonly sourceBook: string;
  readonly canonicalId?: string;
  readonly edition?: string;
  readonly system?: string;
}

/**
 * Build the browse-all search manifest by iterating registered `EntryKindDescriptor`s
 * against a `CoreEntryStore` and classifying provenance through `EntryPolicy`.
 */
export function buildCoreSearchManifest<
  TBook extends CoreBookMeta,
  TStore extends CoreEntryStore<TBook, any, any>,
>(
  store: TStore,
  kinds: readonly EntryKindDescriptor<any, TStore>[],
  entryPolicy: EntryPolicy,
  buildSuperseded?: <TEntry>(
    entries: Iterable<TEntry>,
    bookMetaMap: ReadonlyMap<string, TBook>,
    scopeOf?: (entry: TEntry) => string | undefined,
    cascadeIds?: ReadonlySet<string>,
  ) => (entry: TEntry) => boolean,
): ManifestEntry[] {
  const manifest: ManifestEntry[] = [];

  for (const kind of kinds) {
    if (!kind.getManifestFields) continue;
    const all = Array.from(kind.getEntries(store));
    const cascadeIds = kind.getCascadeIds?.(store);
    const isSuperseded =
      buildSuperseded?.(all, store.books, kind.getScopeKey, cascadeIds) ??
      entryPolicy.buildSupersededChecker?.(
        all,
        store.books,
        kind.getScopeKey,
      ) ??
      (() => false);

    for (const entry of all as ManifestSourceEntry[]) {
      const fields = kind.getManifestFields(entry, store);
      if (!fields) continue;
      const item: ManifestEntry = {
        ...fields,
        type: kind.id,
      };
      const provenance = compactProvenance(
        entryPolicy.classifyProvenance({
          sourceBook: store.books.get(entry.sourceBook),
          entryEdition: entry.edition,
          system: entry.system,
          superseded: isSuperseded(entry),
        }),
      );
      if (provenance) item.provenance = provenance;
      manifest.push(item);
    }
  }

  return manifest;
}
