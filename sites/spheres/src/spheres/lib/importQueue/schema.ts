const QUEUE_STATUS_VALUES = ["pending", "needs-review", "validated"] as const;
export type QueueItemStatus = (typeof QUEUE_STATUS_VALUES)[number];

const QUEUE_CHANGE_TYPE_VALUES = ["new", "updated"] as const;
export type QueueChangeType = (typeof QUEUE_CHANGE_TYPE_VALUES)[number];

export interface QueueItemMetrics {
  recall: number;
  changedNumbers: string[];
  changedNegations: string[];
  warnings: string[];
  quarantinedCount: number;
}

interface ImportQueueItemBase {
  slug: string;
  title: string;
  category: string;
  system: string | null;
  edition: string | null;
  bookSlug: string | null;
  bookTitle: string | null;
  changeType: QueueChangeType;
  status: QueueItemStatus;
  queuedAt: string | null;
  archiveSha: string | null;
  wikidotUrl: string;
  liveHref: string | null;
  metrics: QueueItemMetrics;
  reviewNotes: string | null;
  reviewedAt: string | null;
}

export interface ImportQueueManifestItem extends ImportQueueItemBase {
  entryCount: number;
  summary: string;
}

interface ImportQueueManifestCounts {
  pending: number;
  needsReview: number;
  validated: number;
}

export interface ImportQueueManifest {
  schemaVersion: number;
  generatedAt: string;
  queueSha: string | null;
  count: number;
  counts: ImportQueueManifestCounts;
  items: ImportQueueManifestItem[];
}

export interface ImportQueueRenderedEntry {
  relPath: string;
  id: string;
  name: string;
  type: string;
  system: string | null;
  edition: string | null;
  tags: string[];
  bodyHtml: string;
}

export interface ImportQueueItemPayload extends ImportQueueItemBase {
  entries: ImportQueueRenderedEntry[];
}

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/;
const QUEUE_STATUS_SET = new Set<string>(QUEUE_STATUS_VALUES);
const QUEUE_CHANGE_TYPE_SET = new Set<string>(QUEUE_CHANGE_TYPE_VALUES);
const SUPPORTED_SCHEMA_VERSION = 1;

/** Return true when `value` contains ASCII control characters. */
export function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** Narrow an unknown value to a whitelisted queue item status. */
export function isQueueItemStatus(value: unknown): value is QueueItemStatus {
  return typeof value === "string" && QUEUE_STATUS_SET.has(value);
}

/** Narrow an unknown value to a whitelisted queue change type. */
function isQueueChangeType(value: unknown): value is QueueChangeType {
  return typeof value === "string" && QUEUE_CHANGE_TYPE_SET.has(value);
}

/** Validate a queue item slug before constructing a payload fetch path. */
export function isSafeQueueSlug(
  slug: string | null | undefined,
): slug is string {
  return (
    typeof slug === "string" && SAFE_SLUG_RE.test(slug) && !slug.includes("..")
  );
}

/** Validate a root-relative route path, rejecting protocol-relative and backslash forms. */
export function isSafeRootRelativePath(value: unknown): value is string {
  if (typeof value !== "string" || !value || hasControlChars(value)) {
    return false;
  }
  return (
    value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === "string")
  );
}

function readNullableString(
  obj: Record<string, unknown>,
  key: string,
): { ok: true; value: string | null } | { ok: false } {
  if (!Object.hasOwn(obj, key) || obj[key] === undefined || obj[key] === null) {
    return { ok: true, value: null };
  }
  if (typeof obj[key] !== "string") return { ok: false };
  return { ok: true, value: obj[key] };
}

function readNullableLiveHref(
  obj: Record<string, unknown>,
): { ok: true; value: string | null } | { ok: false } {
  const raw = readNullableString(obj, "liveHref");
  if (!raw.ok) return raw;
  if (raw.value === null) return raw;
  return isSafeRootRelativePath(raw.value) ? raw : { ok: false };
}

function readRequiredString(
  obj: Record<string, unknown>,
  key: string,
): string | null {
  if (!Object.hasOwn(obj, key)) return null;
  const val = obj[key];
  return typeof val === "string" ? val : null;
}

function parseMetrics(raw: unknown): QueueItemMetrics | null {
  if (!isPlainObject(raw)) return null;
  const recall = raw.recall;
  const quarantinedCount = raw.quarantinedCount;
  if (typeof recall !== "number" || !Number.isFinite(recall)) return null;
  if (!isNonNegInt(quarantinedCount)) return null;
  if (!isStringArray(raw.changedNumbers)) return null;
  if (!isStringArray(raw.changedNegations)) return null;
  if (!isStringArray(raw.warnings)) return null;
  return {
    recall,
    changedNumbers: raw.changedNumbers,
    changedNegations: raw.changedNegations,
    warnings: raw.warnings,
    quarantinedCount,
  };
}

function parseManifestCounts(raw: unknown): ImportQueueManifestCounts | null {
  if (!isPlainObject(raw)) return null;
  if (!isNonNegInt(raw.pending)) return null;
  if (!isNonNegInt(raw.needsReview)) return null;
  if (!isNonNegInt(raw.validated)) return null;
  return {
    pending: raw.pending,
    needsReview: raw.needsReview,
    validated: raw.validated,
  };
}

function parseItemBase(
  raw: Record<string, unknown>,
): ImportQueueItemBase | null {
  if (!isSafeQueueSlug(raw.slug as string | null | undefined)) return null;
  if (!isQueueChangeType(raw.changeType)) return null;
  if (!isQueueItemStatus(raw.status)) return null;

  const title = readRequiredString(raw, "title");
  const category = readRequiredString(raw, "category");
  const wikidotUrl = readRequiredString(raw, "wikidotUrl");
  const metrics = parseMetrics(raw.metrics);
  if (title === null || category === null || wikidotUrl === null || !metrics) {
    return null;
  }

  const system = readNullableString(raw, "system");
  const edition = readNullableString(raw, "edition");
  const bookSlug = readNullableString(raw, "bookSlug");
  const bookTitle = readNullableString(raw, "bookTitle");
  const queuedAt = readNullableString(raw, "queuedAt");
  const archiveSha = readNullableString(raw, "archiveSha");
  const liveHref = readNullableLiveHref(raw);
  const reviewNotes = readNullableString(raw, "reviewNotes");
  const reviewedAt = readNullableString(raw, "reviewedAt");
  if (
    !system.ok ||
    !edition.ok ||
    !bookSlug.ok ||
    !bookTitle.ok ||
    !queuedAt.ok ||
    !archiveSha.ok ||
    !liveHref.ok ||
    !reviewNotes.ok ||
    !reviewedAt.ok
  ) {
    return null;
  }

  return {
    slug: raw.slug as string,
    title,
    category,
    system: system.value,
    edition: edition.value,
    bookSlug: bookSlug.value,
    bookTitle: bookTitle.value,
    changeType: raw.changeType,
    status: raw.status,
    queuedAt: queuedAt.value,
    archiveSha: archiveSha.value,
    wikidotUrl,
    liveHref: liveHref.value,
    metrics,
    reviewNotes: reviewNotes.value,
    reviewedAt: reviewedAt.value,
  };
}

function parseManifestItem(raw: unknown): ImportQueueManifestItem | null {
  if (!isPlainObject(raw)) return null;
  const base = parseItemBase(raw);
  if (!base) return null;
  if (!isNonNegInt(raw.entryCount)) return null;
  const summary = readRequiredString(raw, "summary");
  if (summary === null) return null;
  return { ...base, entryCount: raw.entryCount, summary };
}

function parseRenderedEntry(raw: unknown): ImportQueueRenderedEntry | null {
  if (!isPlainObject(raw)) return null;
  const relPath = readRequiredString(raw, "relPath");
  const id = readRequiredString(raw, "id");
  const name = readRequiredString(raw, "name");
  const type = readRequiredString(raw, "type");
  const bodyHtml = readRequiredString(raw, "bodyHtml");
  const system = readNullableString(raw, "system");
  const edition = readNullableString(raw, "edition");
  if (
    relPath === null ||
    id === null ||
    name === null ||
    type === null ||
    bodyHtml === null ||
    !system.ok ||
    !edition.ok ||
    !isStringArray(raw.tags)
  ) {
    return null;
  }
  return {
    relPath,
    id,
    name,
    type,
    system: system.value,
    edition: edition.value,
    tags: raw.tags,
    bodyHtml,
  };
}

/** Strictly parse and validate an import-queue manifest payload. */
export function parseImportQueueManifest(
  raw: unknown,
): ImportQueueManifest | null {
  if (!isPlainObject(raw)) return null;
  if (raw.schemaVersion !== SUPPORTED_SCHEMA_VERSION) return null;
  const generatedAt = readRequiredString(raw, "generatedAt");
  const queueSha = readNullableString(raw, "queueSha");
  const counts = parseManifestCounts(raw.counts);
  if (
    generatedAt === null ||
    !queueSha.ok ||
    !isNonNegInt(raw.count) ||
    !counts ||
    !Array.isArray(raw.items)
  ) {
    return null;
  }
  const items: ImportQueueManifestItem[] = [];
  for (const rawItem of raw.items) {
    const parsed = parseManifestItem(rawItem);
    if (!parsed) return null;
    items.push(parsed);
  }
  return {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    generatedAt,
    queueSha: queueSha.value,
    count: raw.count,
    counts,
    items,
  };
}

/** Strictly parse and validate a single import-queue item preview payload. */
export function parseImportQueueItemPayload(
  raw: unknown,
): ImportQueueItemPayload | null {
  if (!isPlainObject(raw) || !Array.isArray(raw.entries)) return null;
  const base = parseItemBase(raw);
  if (!base) return null;
  const entries: ImportQueueRenderedEntry[] = [];
  for (const rawEntry of raw.entries) {
    const parsed = parseRenderedEntry(rawEntry);
    if (!parsed) return null;
    entries.push(parsed);
  }
  return { ...base, entries };
}
