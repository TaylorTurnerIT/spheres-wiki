import type {
  CoreAssignedRecord,
  CoreIdentityEntry,
  CoreIdentityRecord,
  EditionOrderingPolicy,
  RelatedIdRewriteCallback,
} from "../contracts/entryPlugin";
import { contentEntryKey } from "../lib/entryKey";
import type { ComposedWikiPlugins } from "./pluginRegistry";

export interface CoreIdentityCollision {
  readonly legacyKey: string;
  readonly scopedKey: string;
  readonly entries: readonly {
    readonly sourceBook: string;
    readonly sourceBookTitle?: string;
    readonly system?: string;
    readonly publishedDate: string;
    readonly sourceIndex: number;
    readonly originalId: string;
    readonly assignedId: string;
  }[];
}

function systemScope(system: string | undefined): string {
  return system ?? "_";
}

function scopedIdKey(
  type: string,
  system: string | undefined,
  id: string,
): string {
  return `${type}:${systemScope(system)}:${id}`;
}

/**
 * Return clean lowercase initials suitable for a kebab-case id suffix.
 * Unicode accents and punctuation are removed; a slug fallback guarantees a
 * usable result for a title containing no ASCII letters or digits.
 */
export function sourceBookInitials(
  sourceBookTitle: string | undefined,
  sourceBookSlug: string,
): string {
  const source = sourceBookTitle || sourceBookSlug;
  const ascii = source.normalize("NFKD").replace(/[^\p{ASCII}]/gu, "");
  const words = ascii.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const initials = words
    .map((word) => word[0])
    .join("")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  if (initials) return initials;

  const fallback = sourceBookSlug
    .normalize("NFKD")
    .replace(/[^\p{ASCII}]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return fallback || "source";
}

/** Compare records chronologically by publishedDate, then sourceBook and sourceIndex. */
export function compareRecordsByPublishedDate(
  a: Pick<CoreIdentityRecord, "publishedDate" | "sourceBook" | "sourceIndex">,
  b: Pick<CoreIdentityRecord, "publishedDate" | "sourceBook" | "sourceIndex">,
): number {
  const aTime = Date.parse(a.publishedDate);
  const bTime = Date.parse(b.publishedDate);
  const aDate = Number.isNaN(aTime) ? 0 : aTime;
  const bDate = Number.isNaN(bTime) ? 0 : bTime;
  return (
    aDate - bDate ||
    a.sourceBook.localeCompare(b.sourceBook) ||
    a.sourceIndex - b.sourceIndex
  );
}

function nextAvailableId(
  type: string,
  originalId: string,
  suffix: string,
  scope: string,
  used: Set<string>,
): string {
  const base = `${originalId}-${suffix}`;
  let candidate = base;
  let attempt = 2;
  while (used.has(scopedIdKey(type, scope, candidate))) {
    candidate = `${base}-${attempt}`;
    attempt += 1;
  }
  return candidate;
}

function pickRelatedRecord(
  candidates: CoreAssignedRecord[],
  sourceBook: string,
  edition: string | undefined,
  policy: EditionOrderingPolicy | undefined,
): CoreAssignedRecord {
  const predicates = policy
    ? policy.relatedPredicates(sourceBook, edition)
    : [(record: CoreAssignedRecord) => record.sourceBook === sourceBook];
  for (const matches of predicates) {
    const match = candidates.find(matches);
    if (match) return match;
  }
  return candidates[0];
}

function rewriteRelatedId(
  type: string,
  system: string | undefined,
  id: string | undefined,
  sourceBook: string,
  edition: string | undefined,
  byAssignedId: Map<string, CoreAssignedRecord[]>,
  byOriginalId: Map<string, CoreAssignedRecord[]>,
  policy: EditionOrderingPolicy | undefined,
  pinnedSourceBook?: string,
): string | undefined {
  if (!id) return id;

  const key = scopedIdKey(type, system, id);
  const original = byOriginalId.get(key);
  if (original?.length) {
    const pinned = pinnedSourceBook
      ? original.filter((record) => record.sourceBook === pinnedSourceBook)
      : [];
    const pool = pinned.length > 0 ? pinned : original;
    return pickRelatedRecord(
      pool,
      pinnedSourceBook ?? sourceBook,
      edition,
      policy,
    ).entry.id;
  }

  const assigned = byAssignedId.get(key);
  if (assigned?.length === 1) return assigned[0].entry.id;

  return id;
}

function assignSingleRecord<T extends CoreIdentityEntry>(
  record: CoreIdentityRecord<T>,
  claims: Map<string, string>,
  used: Set<string>,
): CoreAssignedRecord<T> {
  const originalId = record.entry.id;
  if (record.entry.modifies) return { ...record, originalId };

  const claimKey = scopedIdKey(
    record.entry.type,
    record.entry.system,
    originalId,
  );
  let assignedId = claims.get(claimKey);
  if (!assignedId) {
    assignedId = originalId;
    claims.set(claimKey, assignedId);
  } else {
    const suffix = sourceBookInitials(
      record.sourceBookTitle,
      record.sourceBook,
    );
    assignedId = nextAvailableId(
      record.entry.type,
      originalId,
      suffix,
      systemScope(record.entry.system),
      used,
    );
  }

  used.add(scopedIdKey(record.entry.type, record.entry.system, assignedId));
  const canonicalField =
    assignedId !== originalId ? { canonicalId: originalId } : {};
  return {
    ...record,
    originalId,
    entry: { ...record.entry, id: assignedId, ...canonicalField },
  };
}

function indexAssignedRecords<T extends CoreIdentityEntry>(
  assigned: CoreAssignedRecord<T>[],
) {
  const byAssignedId = new Map<string, CoreAssignedRecord[]>();
  const byOriginalId = new Map<string, CoreAssignedRecord[]>();

  for (const record of assigned) {
    if (record.entry.modifies) continue;
    const assignedKey = scopedIdKey(
      record.entry.type,
      record.entry.system,
      record.entry.id,
    );
    const originalKey = scopedIdKey(
      record.entry.type,
      record.entry.system,
      record.originalId,
    );
    const assignedList = byAssignedId.get(assignedKey) ?? [];
    assignedList.push(record);
    byAssignedId.set(assignedKey, assignedList);
    const originalList = byOriginalId.get(originalKey) ?? [];
    originalList.push(record);
    byOriginalId.set(originalKey, originalList);
  }
  return { byAssignedId, byOriginalId };
}

function rewriteEntryRelationships<T extends CoreIdentityEntry>(
  record: CoreAssignedRecord<T>,
  byAssignedId: Map<string, CoreAssignedRecord[]>,
  byOriginalId: Map<string, CoreAssignedRecord[]>,
  registry: ComposedWikiPlugins,
): CoreAssignedRecord<T> {
  const entry = record.entry as CoreIdentityEntry & Record<string, unknown>;
  const system = entry.system;
  const sourceBook = record.sourceBook;
  const policy = registry.editionPolicy;
  const edition = policy
    ? policy.effectiveEdition(
        entry,
        record.edition
          ? {
              slug: sourceBook,
              title: "",
              publisher: "",
              publishedDate: record.publishedDate,
              edition: record.edition,
            }
          : undefined,
      )
    : record.edition;

  const rewrite: RelatedIdRewriteCallback = (type, id, pinnedSourceBook) =>
    typeof id === "string"
      ? rewriteRelatedId(
          type,
          system,
          id,
          sourceBook,
          edition,
          byAssignedId,
          byOriginalId,
          policy,
          pinnedSourceBook,
        )
      : id;

  let rewritten: Record<string, unknown> = { ...entry };
  if (typeof entry.modifies === "string") {
    rewritten.modifies = rewrite(entry.type, entry.modifies);
  }

  const typeDef = registry.entryTypesByType.get(entry.type);
  if (typeDef?.rewriteRelationships) {
    rewritten = typeDef.rewriteRelationships(rewritten, rewrite);
  }

  return { ...record, entry: rewritten as T };
}

/** Rewrite a single relationship ID field and record its original value on collision rename. */
export function rewriteFieldWithCanonical(
  entry: Record<string, unknown>,
  targetType: string,
  field: string,
  canonicalField: string,
  rewrite: RelatedIdRewriteCallback,
): void {
  const original = entry[field];
  const rewritten = rewrite(targetType, original);
  entry[field] = rewritten;
  if (typeof original === "string" && rewritten !== original) {
    entry[canonicalField] = original;
  }
}

/** Rewrite an array of relationship IDs and record the original array on any collision rename. */
export function rewriteIdListWithCanonical(
  entry: Record<string, unknown>,
  targetType: string,
  field: string,
  canonicalField: string,
  rewrite: RelatedIdRewriteCallback,
): void {
  const original = entry[field];
  if (!Array.isArray(original)) return;
  const rewritten = original.map((id) => rewrite(targetType, id));
  entry[field] = rewritten;
  if (rewritten.some((id, index) => id !== original[index])) {
    entry[canonicalField] = [...original];
  }
}

/**
 * Assign deterministic, system-scoped ids without dropping any entry.
 * Explicit ids are reserved before generated suffixes are chosen, and
 * cross-entry relationships are rewritten via plugin `EntryTypeDef` hooks.
 */
export function assignUniqueEntryIds<T extends CoreIdentityEntry>(
  records: readonly CoreIdentityRecord<T>[],
  registry: ComposedWikiPlugins,
): CoreAssignedRecord<T>[] {
  const compare = registry.editionPolicy
    ? (a: CoreIdentityRecord<T>, b: CoreIdentityRecord<T>) =>
        registry.editionPolicy?.compareRecords(a, b) ?? 0
    : compareRecordsByPublishedDate;
  const ordered = [...records].sort(compare);
  const used = new Set<string>();
  const claims = new Map<string, string>();

  for (const record of ordered) {
    if (record.entry.modifies) continue;
    used.add(
      scopedIdKey(record.entry.type, record.entry.system, record.entry.id),
    );
  }

  const assigned = ordered.map((record) =>
    assignSingleRecord(record, claims, used),
  );
  const { byAssignedId, byOriginalId } = indexAssignedRecords(assigned);

  return assigned.map((record) =>
    rewriteEntryRelationships(record, byAssignedId, byOriginalId, registry),
  );
}

/**
 * Produce a serializable audit of legacy duplicate keys and their scoped
 * assignments using the composed plugin registry.
 */
export function buildCoreIdentityCollisionReport<T extends CoreIdentityEntry>(
  records: readonly CoreIdentityRecord<T>[],
  registry: ComposedWikiPlugins,
): CoreIdentityCollision[] {
  const assigned = assignUniqueEntryIds(records, registry);
  const groups = new Map<string, CoreAssignedRecord<T>[]>();

  for (const record of assigned) {
    if (record.entry.modifies) continue;
    const legacyKey = `${record.entry.type}:${record.originalId}`;
    const group = groups.get(legacyKey) ?? [];
    group.push(record);
    groups.set(legacyKey, group);
  }

  return [...groups]
    .filter(([, group]) => group.length > 1)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([legacyKey, group]) => {
      const first = group[0];
      return {
        legacyKey,
        scopedKey: contentEntryKey(
          first.entry.type,
          first.entry.system,
          first.originalId,
        ),
        entries: group.map((record) => ({
          sourceBook: record.sourceBook,
          ...(record.sourceBookTitle
            ? { sourceBookTitle: record.sourceBookTitle }
            : {}),
          ...(record.entry.system ? { system: record.entry.system } : {}),
          publishedDate: record.publishedDate,
          sourceIndex: record.sourceIndex,
          originalId: record.originalId,
          assignedId: record.entry.id,
        })),
      };
    });
}
