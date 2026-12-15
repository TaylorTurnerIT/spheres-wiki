/**
 * Identity and collision handling for content entries.
 *
 * An entry id is unique within an entry type and system.  Different systems
 * may reuse the same id.  When two entries from the same system and type use
 * the same id, the oldest entry keeps the original id and later entries get a
 * source-book suffix (for example `ability-sop`).
 */

import type { PowerEdition } from "./types";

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

export type AssignedIdentityRecord<T extends IdentityEntry = IdentityEntry> =
  IdentityRecord<T> & {
    originalId: string;
  };

type IdentityCollision = {
  legacyKey: string;
  scopedKey: string;
  entries: Array<{
    sourceBook: string;
    sourceBookTitle?: string;
    system?: string;
    publishedDate: string;
    sourceIndex: number;
    originalId: string;
    assignedId: string;
  }>;
};

/** Key used by typed resolved maps and raw collection-entry caches. */
export function contentEntryKey(
  type: string,
  system: string | undefined,
  id: string,
): string {
  return `${type}:${system ?? "_"}:${id}`;
}

/**
 * Resolve a sphere's canonical un-suffixed id for shared tags and icons.
 * Uses an explicit canonical id recorded at identity assignment when present,
 * and falls back to stripping `-sop` suffixes for direct callers/tests.
 */
export function canonicalSphereId(
  sphereId: string,
  canonical?: string,
): string {
  return canonical || sphereId.replace(/-(?:sop|usop)(?:-\d+)?$/, "");
}

/**
 * Resolve a class's canonical un-suffixed id for pairing across editions.
 * Same policy as `canonicalSphereId`: explicit canonical id first, then the
 * `-sop` suffix fallback for direct callers/tests.
 */
export function canonicalClassId(classId: string, canonical?: string): string {
  return canonicalSphereId(classId, canonical);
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

function recordEdition<T extends IdentityEntry>(
  record: IdentityRecord<T>,
): PowerEdition | undefined {
  if (record.entry.system !== "power") return undefined;
  return record.entry.edition ?? record.edition;
}

function editionRank<T extends IdentityEntry>(
  record: IdentityRecord<T>,
): number {
  const edition = recordEdition(record);
  if (edition === "polished") return 0;
  if (edition === "original") return 2;
  return 1;
}

/** Compare records chronologically by publishedDate, then sourceBook and sourceIndex. */
export function compareRecordsByPublishedDate(
  a: Pick<IdentityRecord, "publishedDate" | "sourceBook" | "sourceIndex">,
  b: Pick<IdentityRecord, "publishedDate" | "sourceBook" | "sourceIndex">,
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

function compareRecords<T extends IdentityEntry>(
  a: IdentityRecord<T>,
  b: IdentityRecord<T>,
): number {
  const aEdition = editionRank(a);
  const bEdition = editionRank(b);
  if (aEdition !== bEdition) return aEdition - bEdition;
  return compareRecordsByPublishedDate(a, b);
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

type RecordPredicate = (record: AssignedIdentityRecord) => boolean;

/**
 * Candidate predicates by edition, most specific first. A Polished entry
 * falls back to Ultimate, so rework entries keep binding to unchanged Ultimate
 * spheres and classes. Ultimate never falls back to Polished. An edition-neutral
 * entry stays with its own book, then neutral records, then Ultimate, so
 * third-party supplements keep their USoP-era parents.
 */
function relatedPredicates(
  sourceBook: string,
  edition: PowerEdition | undefined,
): RecordPredicate[] {
  const sameBook: RecordPredicate = (r) => r.sourceBook === sourceBook;
  const inEdition = (wanted: PowerEdition | undefined): RecordPredicate => {
    return (r) => recordEdition(r) === wanted;
  };
  const sameBookIn = (wanted: PowerEdition | undefined): RecordPredicate => {
    return (r) => sameBook(r) && recordEdition(r) === wanted;
  };
  if (edition === "polished") {
    return [
      sameBookIn("polished"),
      inEdition("polished"),
      sameBookIn("ultimate"),
      inEdition("ultimate"),
      sameBookIn(undefined),
      inEdition(undefined),
      sameBook,
    ];
  }
  if (edition === "ultimate" || edition === "original") {
    return [
      sameBookIn(edition),
      inEdition(edition),
      sameBookIn(undefined),
      inEdition(undefined),
      sameBook,
      // Original never falls back to Polished ahead of Ultimate.
      inEdition("ultimate"),
    ];
  }
  return [
    sameBookIn(undefined),
    sameBook,
    inEdition(undefined),
    inEdition("ultimate"),
  ];
}

function pickRelatedRecord(
  candidates: AssignedIdentityRecord[],
  sourceBook: string,
  edition: PowerEdition | undefined,
): AssignedIdentityRecord {
  for (const matches of relatedPredicates(sourceBook, edition)) {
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
  edition: PowerEdition | undefined,
  byAssignedId: Map<string, AssignedIdentityRecord[]>,
  byOriginalId: Map<string, AssignedIdentityRecord[]>,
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
    return pickRelatedRecord(pool, pinnedSourceBook ?? sourceBook, edition)
      .entry.id;
  }

  const assigned = byAssignedId.get(key);
  if (assigned?.length === 1) return assigned[0].entry.id;

  return id;
}

type RelatedIdRewriter = (
  type: string,
  id: unknown,
  pinnedSourceBook?: string,
) => unknown;
type RelationshipRewriter = (
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
) => void;

function rewriteSphereField(
  entry: Record<string, unknown>,
  field: "sphere" | "dualSphere",
  canonicalField: "canonicalSphere" | "canonicalDualSphere",
  rewrite: RelatedIdRewriter,
): void {
  const original = entry[field];
  const rewritten = rewrite("sphere", original);
  entry[field] = rewritten;
  if (typeof original === "string" && rewritten !== original) {
    entry[canonicalField] = original;
  }
}

function rewriteIncompatibleId(
  id: unknown,
  rewrite: RelatedIdRewriter,
): unknown {
  if (typeof id !== "string") return id;
  const asDrawback = rewrite("drawback", id);
  if (asDrawback !== id) return asDrawback;
  return rewrite("boon", id);
}

function rewriteIncompatibleList(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
): void {
  if (Array.isArray(entry.incompatible)) {
    entry.incompatible = entry.incompatible.map((id) =>
      rewriteIncompatibleId(id, rewrite),
    );
  }
}

const PREDICATE_ID_FIELDS = ["drawback", "boon"] as const;
const PREDICATE_LIST_FIELDS = ["all", "any"] as const;
const REF_KIND_TO_TYPE: Record<string, string> = {
  drawback: "drawback",
  "sphere-drawback": "drawback",
  boon: "boon",
  feat: "feat",
  talent: "talent",
};

function entryRefTargetType(
  kind: unknown,
  defaultType: string | undefined,
): string | undefined {
  if (typeof kind === "string" && kind in REF_KIND_TO_TYPE) {
    return REF_KIND_TO_TYPE[kind];
  }
  return defaultType;
}

function rewritePredicateLeaf(
  pred: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
): Record<string, unknown> | undefined {
  for (const field of PREDICATE_ID_FIELDS) {
    if (typeof pred[field] === "string") {
      return { ...pred, [field]: rewrite(field, pred[field]) };
    }
  }
  return undefined;
}

function rewritePredicateList(
  pred: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
): Record<string, unknown> | undefined {
  for (const field of PREDICATE_LIST_FIELDS) {
    const list = pred[field];
    if (Array.isArray(list)) {
      return {
        ...pred,
        [field]: list.map((child) => rewriteTraditionPredicate(child, rewrite)),
      };
    }
  }
  return undefined;
}

function rewriteTraditionPredicate(
  predicate: unknown,
  rewrite: RelatedIdRewriter,
): unknown {
  if (!predicate || typeof predicate !== "object") return predicate;
  const pred = predicate as Record<string, unknown>;
  const leaf = rewritePredicateLeaf(pred, rewrite);
  if (leaf) return leaf;
  const list = rewritePredicateList(pred, rewrite);
  if (list) return list;
  if (pred.not && typeof pred.not === "object") {
    return { ...pred, not: rewriteTraditionPredicate(pred.not, rewrite) };
  }
  return predicate;
}

function rewriteEntryRef(
  ref: unknown,
  defaultType: string | undefined,
  rewrite: RelatedIdRewriter,
): unknown {
  if (!ref || typeof ref !== "object") return ref;
  const item = ref as Record<string, unknown>;
  if (typeof item.id !== "string") return ref;
  const targetType = entryRefTargetType(item.kind, defaultType);
  if (!targetType) return ref;
  const pinnedBook =
    typeof item.sourceBook === "string" ? item.sourceBook : undefined;
  return { ...item, id: rewrite(targetType, item.id, pinnedBook) };
}

function rewriteEntryRefList(
  refs: unknown,
  defaultType: string | undefined,
  rewrite: RelatedIdRewriter,
): unknown {
  if (!Array.isArray(refs)) return refs;
  return refs.map((ref) => rewriteEntryRef(ref, defaultType, rewrite));
}

function rewriteTraditionRules(
  rules: unknown,
  rewrite: RelatedIdRewriter,
): unknown {
  if (!Array.isArray(rules)) return rules;
  return rules.map((rule) => {
    if (!rule || typeof rule !== "object") return rule;
    const item = rule as Record<string, unknown>;
    if (item.when === undefined) return rule;
    return { ...item, when: rewriteTraditionPredicate(item.when, rewrite) };
  });
}

function rewriteChoiceOption(
  option: unknown,
  defaultGrantType: string | undefined,
  rewrite: RelatedIdRewriter,
): unknown {
  if (!option || typeof option !== "object") return option;
  const item = option as Record<string, unknown>;
  const hasGrants = Array.isArray(item.grants);
  const hasRequires = item.requires !== undefined;
  if (!hasGrants && !hasRequires) return option;
  return {
    ...item,
    ...(hasGrants
      ? { grants: rewriteEntryRefList(item.grants, defaultGrantType, rewrite) }
      : {}),
    ...(hasRequires
      ? { requires: rewriteTraditionPredicate(item.requires, rewrite) }
      : {}),
  };
}

function rewriteTraditionChoices(
  choices: unknown,
  rewrite: RelatedIdRewriter,
): unknown {
  if (!Array.isArray(choices)) return choices;
  return choices.map((choice) => {
    if (!choice || typeof choice !== "object") return choice;
    const item = choice as Record<string, unknown>;
    if (!Array.isArray(item.options)) return choice;
    const defaultGrantType = entryRefTargetType(item.selector, undefined);
    return {
      ...item,
      options: item.options.map((opt) =>
        rewriteChoiceOption(opt, defaultGrantType, rewrite),
      ),
    };
  });
}

function rewriteTraditionModifiers(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
): void {
  if (Array.isArray(entry.rules)) {
    entry.rules = rewriteTraditionRules(entry.rules, rewrite);
  }
  if (Array.isArray(entry.choices)) {
    entry.choices = rewriteTraditionChoices(entry.choices, rewrite);
  }
}

function rewriteClassField(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
): void {
  const original = entry.className;
  const rewritten = rewrite("class", original);
  entry.className = rewritten;
  if (typeof original === "string" && rewritten !== original) {
    entry.canonicalClassName = original;
  }
}

const ACF_ARCHETYPE_SUFFIX = "-alternate-class-features";

function rewriteFeatureIdList(
  entry: Record<string, unknown>,
  field: string,
  canonicalField: string,
  rewrite: RelatedIdRewriter,
): void {
  const original = entry[field];
  if (!Array.isArray(original)) return;
  const rewritten = original.map((id) => rewrite("class-feature", id));
  entry[field] = rewritten;
  if (rewritten.some((id, index) => id !== original[index])) {
    entry[canonicalField] = [...original];
  }
}

function rewriteArchetypeFeatureTarget(
  entry: Record<string, unknown>,
  rewrite: RelatedIdRewriter,
): unknown {
  if (
    entry.isAlternateClassFeature === true &&
    typeof entry.archetypeId === "string" &&
    entry.archetypeId.endsWith(ACF_ARCHETYPE_SUFFIX)
  ) {
    const baseClassId = entry.archetypeId.slice(
      0,
      -ACF_ARCHETYPE_SUFFIX.length,
    );
    const rewritten = `${rewrite("class", baseClassId)}${ACF_ARCHETYPE_SUFFIX}`;
    if (rewritten !== entry.archetypeId) {
      entry.canonicalArchetypeId = entry.archetypeId;
    }
    return rewritten;
  }
  const rewritten = rewrite("archetype", entry.archetypeId);
  if (
    typeof entry.archetypeId === "string" &&
    rewritten !== entry.archetypeId
  ) {
    entry.canonicalArchetypeId = entry.archetypeId;
  }
  return rewritten;
}

const RELATIONSHIP_REWRITERS: Record<string, RelationshipRewriter> = {
  talent: (entry, rewrite) => {
    rewriteSphereField(entry, "sphere", "canonicalSphere", rewrite);
    rewriteSphereField(entry, "dualSphere", "canonicalDualSphere", rewrite);
  },
  feat: (entry, rewrite) => {
    rewriteSphereField(entry, "sphere", "canonicalSphere", rewrite);
    rewriteSphereField(entry, "dualSphere", "canonicalDualSphere", rewrite);
  },
  "class-feature": (entry, rewrite) => {
    rewriteClassField(entry, rewrite);
  },
  "class-trait": (entry, rewrite) => {
    rewriteClassField(entry, rewrite);
    const originalFeatureId = entry.featureId;
    const rewrittenFeatureId = rewrite("class-feature", originalFeatureId);
    entry.featureId = rewrittenFeatureId;
    if (
      typeof originalFeatureId === "string" &&
      rewrittenFeatureId !== originalFeatureId
    ) {
      entry.canonicalFeatureId = originalFeatureId;
    }
  },
  archetype: (entry, rewrite) => {
    rewriteClassField(entry, rewrite);
    if (Array.isArray(entry.spheres)) {
      entry.spheres = entry.spheres.map((sphere) => rewrite("sphere", sphere));
    }
  },
  "archetype-feature": (entry, rewrite) => {
    entry.archetypeId = rewriteArchetypeFeatureTarget(entry, rewrite);
    rewriteFeatureIdList(entry, "replaces", "canonicalReplaces", rewrite);
    rewriteFeatureIdList(entry, "alters", "canonicalAlters", rewrite);
    rewriteFeatureIdList(
      entry,
      "nonExclusiveTargets",
      "canonicalNonExclusiveTargets",
      rewrite,
    );
  },
  drawback: (entry, rewrite) => {
    rewriteSphereField(entry, "sphere", "canonicalSphere", rewrite);
    if (Array.isArray(entry.spheres)) {
      entry.spheres = entry.spheres.map((sphere) => rewrite("sphere", sphere));
    }
    rewriteIncompatibleList(entry, rewrite);
    if (entry.requires !== undefined) {
      entry.requires = rewriteTraditionPredicate(entry.requires, rewrite);
    }
    rewriteTraditionModifiers(entry, rewrite);
  },
  boon: (entry, rewrite) => {
    rewriteIncompatibleList(entry, rewrite);
    if (entry.requires !== undefined) {
      entry.requires = rewriteTraditionPredicate(entry.requires, rewrite);
    }
    rewriteTraditionModifiers(entry, rewrite);
  },
  tradition: (entry, rewrite) => {
    if (Array.isArray(entry.drawbacks)) {
      entry.drawbacks = rewriteEntryRefList(
        entry.drawbacks,
        "drawback",
        rewrite,
      );
    }
    if (Array.isArray(entry.sphereDrawbacks)) {
      entry.sphereDrawbacks = rewriteEntryRefList(
        entry.sphereDrawbacks,
        "drawback",
        rewrite,
      );
    }
    if (Array.isArray(entry.boons)) {
      entry.boons = rewriteEntryRefList(entry.boons, "boon", rewrite);
    }
    rewriteTraditionModifiers(entry, rewrite);
  },
};

function rewriteEntryRelationships<T extends IdentityEntry>(
  record: AssignedIdentityRecord<T>,
  byAssignedId: Map<string, AssignedIdentityRecord[]>,
  byOriginalId: Map<string, AssignedIdentityRecord[]>,
): AssignedIdentityRecord<T> {
  const entry = record.entry as IdentityEntry & Record<string, unknown>;
  const system = entry.system;
  const sourceBook = record.sourceBook;
  const edition = recordEdition(record);
  const rewrite: RelatedIdRewriter = (type, id, pinnedSourceBook) =>
    typeof id === "string"
      ? rewriteRelatedId(
          type,
          system,
          id,
          sourceBook,
          edition,
          byAssignedId,
          byOriginalId,
          pinnedSourceBook,
        )
      : id;

  const rewritten: Record<string, unknown> = { ...entry };

  if (typeof entry.modifies === "string") {
    rewritten.modifies = rewrite(entry.type, entry.modifies);
  }

  RELATIONSHIP_REWRITERS[entry.type]?.(rewritten, rewrite);

  return { ...record, entry: rewritten as T };
}

function assignSingleRecord<T extends IdentityEntry>(
  record: IdentityRecord<T>,
  claims: Map<string, string>,
  used: Set<string>,
): AssignedIdentityRecord<T> {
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

function indexAssignedRecords<T extends IdentityEntry>(
  assigned: AssignedIdentityRecord<T>[],
) {
  const byAssignedId = new Map<string, AssignedIdentityRecord[]>();
  const byOriginalId = new Map<string, AssignedIdentityRecord[]>();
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

/**
 * Assign deterministic, system-scoped ids without dropping any entry.
 * Explicit ids are reserved before generated suffixes are chosen, so a
 * generated id can never steal an id already present in the content corpus.
 */
export function assignSystemUniqueIds<T extends IdentityEntry>(
  records: IdentityRecord<T>[],
): AssignedIdentityRecord<T>[] {
  const ordered = [...records].sort(compareRecords);
  const used = new Set<string>();
  const claims = new Map<string, string>();

  // Reserve explicit ids first. This preserves an id that a later source has
  // already deliberately chosen, even if it resembles a generated suffix.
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
    rewriteEntryRelationships(record, byAssignedId, byOriginalId),
  );
}

/**
 * Produce a serializable audit of legacy duplicate keys and their scoped
 * assignments.  The legacy grouping preserves the historical corpus report;
 * the scoped grouping is the release invariant that must be collision-free.
 */
export function buildIdentityCollisionReport<T extends IdentityEntry>(
  records: IdentityRecord<T>[],
): IdentityCollision[] {
  const assigned = assignSystemUniqueIds(records);
  const groups = new Map<string, AssignedIdentityRecord<T>[]>();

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
