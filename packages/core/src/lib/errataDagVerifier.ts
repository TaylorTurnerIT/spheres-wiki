import { contentEntryKey } from "./entryKey";

export interface PatchableEntry {
  readonly id: string;
  readonly type: string;
  readonly system?: string;
  readonly sourceBook: string;
  readonly modifies?: string;
  readonly [key: string]: unknown;
}

export interface PatchRecord<T extends PatchableEntry = PatchableEntry> {
  readonly sourceBook: string;
  readonly publishedDate: string;
  readonly sourceIndex: number;
  readonly entry: T;
}

export interface PatchApplyResult {
  readonly resolvedEntries: ReadonlyMap<string, PatchableEntry>;
  readonly entrySourceBook: ReadonlyMap<string, string>;
  readonly entryPatchSourceBooks: ReadonlyMap<string, readonly string[]>;
}

type ErrataViolationCode =
  | "MISSING_TARGET"
  | "DUPLICATE_KEY"
  | "CHAINED_PATCH_UNSUPPORTED"
  | "CYCLE_DETECTED"
  | "INVALID_PUBLISHED_DATE"
  | "NON_DETERMINISTIC_ORDER"
  | "SOURCE_BOOK_MUTATED"
  | "IDENTITY_MUTATED"
  | "MODIFIES_NOT_STRIPPED"
  | "PATCH_PROVENANCE_MISMATCH"
  | "NON_IDEMPOTENT_PATCH"
  | "SAME_DATE_FIELD_CONFLICT";

interface ErrataViolation {
  readonly code: ErrataViolationCode;
  readonly key: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

interface ErrataVerificationReport {
  readonly ok: boolean;
  readonly baseCount: number;
  readonly patchCount: number;
  readonly violations: readonly ErrataViolation[];
}

interface VerifyErrataDagOptions {
  /** Allow patch -> patch -> base chains instead of requiring direct base targets. */
  readonly allowChainedPatches?: boolean;
  /** Optional external resolution result (e.g., from buildSpheresEntryStore) to cross-check. */
  readonly applyResult?: PatchApplyResult;
}

const IMMUTABLE_PATCH_FIELDS = new Set([
  "id",
  "type",
  "system",
  "sourceBook",
  "modifies",
]);

/** Return the sorted list of mutable field keys that a patch overwrites. */
export function patchModifiedFields(patch: PatchableEntry): readonly string[] {
  return Object.keys(patch)
    .filter(
      (key) => !IMMUTABLE_PATCH_FIELDS.has(key) && patch[key] !== undefined,
    )
    .sort();
}

/**
 * Pure deterministic shallow patch application preserving identity and original
 * `sourceBook` attribution while stripping `modifies` (SPEC V21–V23).
 */
export function applySinglePatch<T extends PatchableEntry>(
  base: T,
  patch: PatchableEntry,
): T {
  const merged: Record<string, unknown> = { ...base };
  for (const key of patchModifiedFields(patch)) {
    merged[key] = patch[key];
  }
  merged.id = base.id;
  merged.type = base.type;
  merged.system = base.system;
  merged.sourceBook = base.sourceBook;
  delete merged.modifies;
  return merged as T;
}

function parsePublishedTimestamp(value: string): number {
  if (!value?.trim()) return Number.NaN;
  return Date.parse(value);
}

/**
 * Deterministic chronological ordering for patch records:
 * `(publishedDate, sourceBook, entry.id, sourceIndex)`.
 * Independent of filesystem readdir order whenever `(publishedDate, sourceBook, id)` is unique.
 */
export function comparePatchRecords(
  a: Pick<PatchRecord, "publishedDate" | "sourceBook" | "sourceIndex"> & {
    readonly entry: Pick<PatchableEntry, "id">;
  },
  b: Pick<PatchRecord, "publishedDate" | "sourceBook" | "sourceIndex"> & {
    readonly entry: Pick<PatchableEntry, "id">;
  },
): number {
  const aTime = parsePublishedTimestamp(a.publishedDate);
  const bTime = parsePublishedTimestamp(b.publishedDate);
  const aDate = Number.isNaN(aTime) ? 0 : aTime;
  const bDate = Number.isNaN(bTime) ? 0 : bTime;
  return (
    aDate - bDate ||
    a.sourceBook.localeCompare(b.sourceBook) ||
    a.entry.id.localeCompare(b.entry.id) ||
    a.sourceIndex - b.sourceIndex
  );
}

function canonicalEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length === b.length && a.every((item, i) => canonicalEqual(item, b[i]))
    );
  }
  if (typeof a === "object" && typeof b === "object") {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj)
      .filter((k) => aObj[k] !== undefined)
      .sort();
    const bKeys = Object.keys(bObj)
      .filter((k) => bObj[k] !== undefined)
      .sort();
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every(
      (k, i) => k === bKeys[i] && canonicalEqual(aObj[k], bObj[k]),
    );
  }
  return false;
}

function ownKey(entry: Pick<PatchableEntry, "type" | "system" | "id">): string {
  return contentEntryKey(entry.type, entry.system, entry.id);
}

function targetKeyOf(patch: PatchableEntry): string {
  return contentEntryKey(patch.type, patch.system, patch.modifies ?? "");
}

function partitionRecords(
  records: readonly PatchRecord[],
  violations: ErrataViolation[],
): {
  bases: Map<string, PatchRecord>;
  patches: PatchRecord[];
  patchByOwnKey: Map<string, PatchRecord>;
} {
  const bases = new Map<string, PatchRecord>();
  const patches: PatchRecord[] = [];
  const patchByOwnKey = new Map<string, PatchRecord>();

  for (const record of records) {
    const key = ownKey(record.entry);
    if (record.entry.modifies) {
      patches.push(record);
      const existing = patchByOwnKey.get(key);
      if (existing) {
        violations.push({
          code: "DUPLICATE_KEY",
          key,
          message: `Duplicate patch key "${key}" from "${existing.sourceBook}" and "${record.sourceBook}".`,
          details: {
            firstSourceBook: existing.sourceBook,
            duplicateSourceBook: record.sourceBook,
          },
        });
      } else {
        patchByOwnKey.set(key, record);
      }
    } else {
      const existing = bases.get(key);
      if (existing) {
        violations.push({
          code: "DUPLICATE_KEY",
          key,
          message: `Duplicate base entry key "${key}" from "${existing.sourceBook}" and "${record.sourceBook}".`,
          details: {
            firstSourceBook: existing.sourceBook,
            duplicateSourceBook: record.sourceBook,
          },
        });
      } else {
        bases.set(key, record);
      }
    }
  }
  return { bases, patches, patchByOwnKey };
}

function resolvePatchRoot(
  start: PatchRecord,
  bases: ReadonlyMap<string, PatchRecord>,
  patchByOwnKey: ReadonlyMap<string, PatchRecord>,
  allowChainedPatches: boolean,
  violations: ErrataViolation[],
): string | null {
  const startKey = ownKey(start.entry);
  const visited = new Set<string>([startKey]);
  let current = start;
  let hops = 0;

  while (true) {
    const nextKey = targetKeyOf(current.entry);
    if (visited.has(nextKey)) {
      violations.push({
        code: "CYCLE_DETECTED",
        key: startKey,
        message: `Patch "${startKey}" participates in a cycle involving "${nextKey}".`,
        details: { cycleNode: nextKey },
      });
      return null;
    }

    if (bases.has(nextKey)) {
      if (hops > 0 && !allowChainedPatches) {
        violations.push({
          code: "CHAINED_PATCH_UNSUPPORTED",
          key: startKey,
          message: `Patch "${startKey}" targets another patch instead of a base entry.`,
          details: { target: targetKeyOf(start.entry), root: nextKey },
        });
        return null;
      }
      return nextKey;
    }

    const nextPatch = patchByOwnKey.get(nextKey);
    if (!nextPatch) {
      violations.push({
        code: "MISSING_TARGET",
        key: startKey,
        message: `Patch "${startKey}" references missing target "${nextKey}".`,
        details: { target: nextKey },
      });
      return null;
    }

    visited.add(nextKey);
    current = nextPatch;
    hops += 1;
  }
}

function checkSameDateConflicts(
  rootKey: string,
  orderedPatches: readonly PatchRecord[],
  violations: ErrataViolation[],
): void {
  for (let i = 0; i < orderedPatches.length; i += 1) {
    const a = orderedPatches[i];
    const aTime = parsePublishedTimestamp(a.publishedDate);
    if (Number.isNaN(aTime)) continue;
    const aFields = new Set(patchModifiedFields(a.entry));

    for (let j = i + 1; j < orderedPatches.length; j += 1) {
      const b = orderedPatches[j];
      const bTime = parsePublishedTimestamp(b.publishedDate);
      if (Number.isNaN(bTime) || bTime !== aTime) continue;

      const overlap = patchModifiedFields(b.entry).filter((f) =>
        aFields.has(f),
      );
      if (overlap.length > 0) {
        violations.push({
          code: "SAME_DATE_FIELD_CONFLICT",
          key: rootKey,
          message: `Same-date patches "${ownKey(a.entry)}" and "${ownKey(b.entry)}" overlap on fields [${overlap.join(", ")}].`,
          details: {
            publishedDate: a.publishedDate,
            patchA: ownKey(a.entry),
            patchB: ownKey(b.entry),
            overlappingFields: overlap,
          },
        });
      }
    }
  }
}

function verifyExternalResult(
  rootKey: string,
  base: PatchRecord,
  expectedResolved: PatchableEntry,
  expectedPatchBooks: readonly string[],
  applyResult: PatchApplyResult,
  violations: ErrataViolation[],
): void {
  const actual = applyResult.resolvedEntries.get(rootKey);
  if (!actual) {
    violations.push({
      code: "IDENTITY_MUTATED",
      key: rootKey,
      message: `Resolved entry "${rootKey}" is missing from applyResult.`,
    });
    return;
  }
  if (actual.sourceBook !== base.entry.sourceBook) {
    violations.push({
      code: "SOURCE_BOOK_MUTATED",
      key: rootKey,
      message: `Patch mutated sourceBook of "${rootKey}" from "${base.entry.sourceBook}" to "${actual.sourceBook}".`,
    });
  }
  if (
    actual.id !== base.entry.id ||
    actual.type !== base.entry.type ||
    actual.system !== base.entry.system
  ) {
    violations.push({
      code: "IDENTITY_MUTATED",
      key: rootKey,
      message: `Patch mutated identity fields on "${rootKey}".`,
    });
  }
  if (actual.modifies !== undefined) {
    violations.push({
      code: "MODIFIES_NOT_STRIPPED",
      key: rootKey,
      message: `Resolved entry "${rootKey}" still carries modifies="${actual.modifies}".`,
    });
  }
  if (applyResult.entrySourceBook.get(rootKey) !== base.sourceBook) {
    violations.push({
      code: "SOURCE_BOOK_MUTATED",
      key: rootKey,
      message: `entrySourceBook for "${rootKey}" changed from "${base.sourceBook}" to "${applyResult.entrySourceBook.get(rootKey)}".`,
    });
  }
  const actualPatchBooks = applyResult.entryPatchSourceBooks.get(rootKey) ?? [];
  if (!canonicalEqual(actualPatchBooks, expectedPatchBooks)) {
    violations.push({
      code: "PATCH_PROVENANCE_MISMATCH",
      key: rootKey,
      message: `entryPatchSourceBooks mismatch on "${rootKey}".`,
      details: { expected: expectedPatchBooks, actual: actualPatchBooks },
    });
  }
  if (!canonicalEqual(actual, expectedResolved)) {
    violations.push({
      code: "NON_DETERMINISTIC_ORDER",
      key: rootKey,
      message: `External applyResult for "${rootKey}" diverged from deterministic chronological fold.`,
    });
  }
}

function verifyTargetPatchSequence(
  rootKey: string,
  base: PatchRecord,
  groupPatches: readonly PatchRecord[],
  applyResult: PatchApplyResult | undefined,
  violations: ErrataViolation[],
): void {
  const ordered = [...groupPatches].sort(comparePatchRecords);
  const reversedOrdered = [...groupPatches].reverse().sort(comparePatchRecords);

  checkSameDateConflicts(rootKey, ordered, violations);

  let current = base.entry;
  for (const patch of ordered) {
    const next = applySinglePatch(current, patch.entry);
    const twice = applySinglePatch(next, patch.entry);
    if (!canonicalEqual(next, twice)) {
      violations.push({
        code: "NON_IDEMPOTENT_PATCH",
        key: rootKey,
        message: `Patch "${ownKey(patch.entry)}" is not idempotent on "${rootKey}".`,
      });
    }
    current = next;
  }

  let reversedResolved = base.entry;
  for (const patch of reversedOrdered) {
    reversedResolved = applySinglePatch(reversedResolved, patch.entry);
  }
  const expectedBooks = ordered.map((p) => p.sourceBook);
  const reversedBooks = reversedOrdered.map((p) => p.sourceBook);
  if (
    !canonicalEqual(current, reversedResolved) ||
    !canonicalEqual(expectedBooks, reversedBooks)
  ) {
    violations.push({
      code: "NON_DETERMINISTIC_ORDER",
      key: rootKey,
      message: `Patch application order for "${rootKey}" depends on input record ordering.`,
    });
  }

  if (applyResult) {
    verifyExternalResult(
      rootKey,
      base,
      current,
      expectedBooks,
      applyResult,
      violations,
    );
  }
}

/**
 * Formally verify the five errata/patch DAG invariants (#281):
 * 1. Valid target existence & `(type, system)` scoping
 * 2. Acyclicity (strict DAG terminating at unique base roots)
 * 3. Deterministic chronological total order (valid dates + permutation invariance)
 * 4. Source & identity immutability (SPEC V21–V23)
 * 5. Idempotence & same-date field-overlap confluence
 */
export function verifyErrataDag(
  records: readonly PatchRecord[],
  options: VerifyErrataDagOptions = {},
): ErrataVerificationReport {
  const allowChainedPatches = options.allowChainedPatches ?? false;
  const violations: ErrataViolation[] = [];
  const { bases, patches, patchByOwnKey } = partitionRecords(
    records,
    violations,
  );
  const patchesByRoot = new Map<string, PatchRecord[]>();

  for (const patch of patches) {
    const key = ownKey(patch.entry);
    if (Number.isNaN(parsePublishedTimestamp(patch.publishedDate))) {
      violations.push({
        code: "INVALID_PUBLISHED_DATE",
        key,
        message: `Patch "${key}" has unparseable publishedDate "${patch.publishedDate}".`,
      });
    }

    const rootKey = resolvePatchRoot(
      patch,
      bases,
      patchByOwnKey,
      allowChainedPatches,
      violations,
    );
    if (!rootKey) continue;

    const list = patchesByRoot.get(rootKey);
    if (list) list.push(patch);
    else patchesByRoot.set(rootKey, [patch]);
  }

  for (const [rootKey, base] of bases) {
    const group = patchesByRoot.get(rootKey) ?? [];
    if (group.length > 0) {
      verifyTargetPatchSequence(
        rootKey,
        base,
        group,
        options.applyResult,
        violations,
      );
    } else if (options.applyResult) {
      verifyExternalResult(
        rootKey,
        base,
        base.entry,
        [],
        options.applyResult,
        violations,
      );
    }
  }

  return {
    ok: violations.length === 0,
    baseCount: bases.size,
    patchCount: patches.length,
    violations,
  };
}
