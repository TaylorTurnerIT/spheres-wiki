// Core search manifest builder driven by `EntryKindDescriptor[]` + `EntryPolicy`.
import type { CoreBookMeta, CoreEntryStore } from "../contracts/entryPlugin";
import type { EntryPolicy } from "../contracts/entryPolicy";
import type { EntryKindDescriptor } from "../contracts/searchRegistry";
import { compactProvenance } from "./preferencesUi";
import {
  type CompactSearchManifest,
  slugifyManifestTitle,
} from "./searchManifestDecoder";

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
  book?: string;
  summary?: string;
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

function buildFrequencyTable(
  values: Iterable<string>,
  includeEmpty = false,
): {
  table: string[];
  index: Map<string, number>;
} {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (!value && !includeEmpty) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const table = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value]) => value);
  const index = new Map(table.map((value, i) => [value, i]));
  return { table, index };
}

function splitManifestUrl(rawUrl: string): [string, string] {
  if (rawUrl.length > 1 && rawUrl.endsWith("/")) {
    const slash = rawUrl.lastIndexOf("/", rawUrl.length - 2);
    if (slash >= 0) {
      return [rawUrl.slice(0, slash + 1), rawUrl.slice(slash + 1, -1)];
    }
  }
  return ["", rawUrl];
}

function parseEntryTagIds(rawTags: string | undefined): string[] {
  if (!rawTags) return [];
  return rawTags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function buildTagDictionaries(entries: readonly ManifestEntry[]): {
  tagIds: string[];
  tagCombos: number[][];
  entryTagIndices: number[];
} {
  const parsedLists = entries.map((e) => parseEntryTagIds(e.tags));
  const tagDict = buildFrequencyTable(parsedLists.flat());
  const comboKeys = parsedLists.map((list) =>
    list.map((tag) => tagDict.index.get(tag) ?? 0).join(","),
  );
  const comboDict = buildFrequencyTable(comboKeys);
  const tagCombos = comboDict.table.map((key) =>
    key.split(",").map((part) => Number(part)),
  );
  const entryTagIndices = comboKeys.map((key) =>
    key ? (comboDict.index.get(key) ?? -1) : -1,
  );
  return { tagIds: tagDict.table, tagCombos, entryTagIndices };
}

type ContextTuple = readonly [number, number, number, number, number, number];

function buildContextDictionaries(
  entries: readonly ManifestEntry[],
  prefixes: readonly string[],
) {
  const pfxDict = buildFrequencyTable(prefixes);
  const sysDict = buildFrequencyTable(
    entries.map((e) => e.system),
    true,
  );
  const tpDict = buildFrequencyTable(
    entries.map((e) => e.type),
    true,
  );
  const sphDict = buildFrequencyTable(entries.map((e) => e.sphere ?? ""));
  const provDict = buildFrequencyTable(entries.map((e) => e.provenance ?? ""));
  const bkDict = buildFrequencyTable(entries.map((e) => e.book ?? ""));

  const ctxKeys = entries.map((e, i) =>
    [
      prefixes[i] ? (pfxDict.index.get(prefixes[i]) ?? -1) : -1,
      sysDict.index.get(e.system) ?? 0,
      tpDict.index.get(e.type) ?? 0,
      e.sphere ? (sphDict.index.get(e.sphere) ?? -1) : -1,
      e.provenance ? (provDict.index.get(e.provenance) ?? -1) : -1,
      e.book ? (bkDict.index.get(e.book) ?? -1) : -1,
    ].join(","),
  );
  const ctxDict = buildFrequencyTable(ctxKeys);
  const ctxTuples: ContextTuple[] = ctxDict.table.map((key) => {
    const [a, b, c, d, e, f] = key.split(",").map(Number);
    return [a, b, c, d, e, f];
  });
  return {
    sysDict,
    tpDict,
    sphDict,
    provDict,
    bkDict,
    pfxDict,
    ctxTuples,
    ctxCol: ctxKeys.map((key) => ctxDict.index.get(key) ?? 0),
  };
}

/**
 * Encode a search manifest into the v2 compact columnar/dictionary format
 * served by `/search/data.json` (deduplicates repeated fields, URL prefixes,
 * tag combinations, and title-matching URL slugs; drops unused icon/image fields).
 */
export function encodeCompactSearchManifest(
  entries: readonly ManifestEntry[],
): CompactSearchManifest {
  const splitUrls = entries.map((e) => splitManifestUrl(e.url));
  const ctx = buildContextDictionaries(
    entries,
    splitUrls.map(([pfx]) => pfx),
  );
  const subDict = buildFrequencyTable(entries.map((e) => e.subtitle ?? ""));
  const { tagIds, tagCombos, entryTagIndices } = buildTagDictionaries(entries);

  const slugCol: (string | 0)[] = [];
  const titleCol: string[] = [];
  const subSparse: number[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const [pfx, slug] = splitUrls[i];
    const isDefaultSlug =
      pfx !== "" && slug !== "" && slug === slugifyManifestTitle(entry.title);
    slugCol.push(isDefaultSlug ? 0 : slug);
    titleCol.push(entry.title);
    if (entry.subtitle) {
      subSparse.push(i, subDict.index.get(entry.subtitle) ?? 0);
    }
  }

  return {
    v: 2,
    sys: ctx.sysDict.table,
    tp: ctx.tpDict.table,
    sph: ctx.sphDict.table,
    prov: ctx.provDict.table,
    sub: subDict.table,
    bk: ctx.bkDict.table,
    pfx: ctx.pfxDict.table,
    tagIds,
    tagCombos,
    ctx: ctx.ctxTuples,
    c: {
      ctx: ctx.ctxCol,
      tag: entryTagIndices,
      sub: subSparse,
      title: titleCol,
      slug: slugCol,
    },
  };
}
