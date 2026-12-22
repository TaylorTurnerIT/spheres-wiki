import { SYSTEMS } from "@/config/site";
import type {
  ImportQueueManifestItem,
  QueueChangeType,
  QueueItemMetrics,
  QueueItemStatus,
} from "@/spheres/lib/importQueue/schema";

export interface ImportQueueFilters {
  query: string;
  system: string;
  category: string;
  status: string;
  changeType: string;
}

const STATUS_BADGE_CLASSES: Record<QueueItemStatus, string> = {
  pending: "iq-badge--pending",
  "needs-review": "iq-badge--needs-review",
  validated: "iq-badge--validated",
};

const STATUS_LABELS: Record<QueueItemStatus, string> = {
  pending: "Pending",
  "needs-review": "Needs Review",
  validated: "Validated",
};

const CHANGE_LABELS: Record<QueueChangeType, string> = {
  new: "New",
  updated: "Updated",
};

/** Return the whitelisted badge modifier class for a queue status. */
export function getStatusBadgeClass(status: string): string {
  return Object.hasOwn(STATUS_BADGE_CLASSES, status)
    ? STATUS_BADGE_CLASSES[status as QueueItemStatus]
    : "";
}

/** Return the human label for a queue status. */
export function formatStatusLabel(status: QueueItemStatus): string {
  return Object.hasOwn(STATUS_LABELS, status)
    ? STATUS_LABELS[status]
    : "Pending";
}

/** Return the human label for a queue change type. */
export function formatChangeLabel(changeType: QueueChangeType): string {
  return Object.hasOwn(CHANGE_LABELS, changeType)
    ? CHANGE_LABELS[changeType]
    : "New";
}

/** Format a system key using the site registry, defaulting null to General. */
export function formatSystemLabel(system: string | null): string {
  if (!system) return "General";
  return Object.hasOwn(SYSTEMS, system) ? SYSTEMS[system].label : system;
}

/** Convert a kebab-case category slug into display title words. */
export function formatCategoryLabel(category: string): string {
  return category
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Format a recall ratio clamped to 0..100%. */
export function formatRecall(recall: number): string {
  const clamped = Math.max(
    0,
    Math.min(1, Number.isFinite(recall) ? recall : 1),
  );
  return `${Math.round(clamped * 100)}%`;
}

/** Build a compact drift warning string from item verification metrics. */
export function buildDriftSummary(metrics?: QueueItemMetrics | null): string {
  if (!metrics) return "";
  const parts: string[] = [];
  if (metrics.changedNumbers.length > 0) {
    parts.push(`${metrics.changedNumbers.length} number change(s)`);
  }
  if (metrics.changedNegations.length > 0) {
    parts.push(`${metrics.changedNegations.length} negation change(s)`);
  }
  if (metrics.warnings.length > 0) {
    parts.push(`${metrics.warnings.length} warning(s)`);
  }
  if (metrics.quarantinedCount > 0) {
    parts.push(`${metrics.quarantinedCount} quarantined`);
  }
  return parts.join(", ");
}

function matchesSearchQuery(
  item: ImportQueueManifestItem,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const fields = [
    item.title,
    item.slug,
    item.bookTitle ?? "",
    item.bookSlug ?? "",
    item.category,
    item.system ?? "",
    item.summary,
  ];
  return fields.some((field) => field.toLowerCase().includes(needle));
}

function matchesFacets(
  item: ImportQueueManifestItem,
  filters: ImportQueueFilters,
): boolean {
  const itemSystem = item.system ?? "__none__";
  const pairs: ReadonlyArray<readonly [string, string]> = [
    [filters.system, itemSystem],
    [filters.category, item.category],
    [filters.status, item.status],
    [filters.changeType, item.changeType],
  ];
  return pairs.every(([want, got]) => !want || got === want);
}

/** Filter manifest summary items by search query and facet selects. */
export function filterQueueItems(
  items: readonly ImportQueueManifestItem[],
  filters: ImportQueueFilters,
): ImportQueueManifestItem[] {
  return items.filter(
    (item) =>
      matchesFacets(item, filters) && matchesSearchQuery(item, filters.query),
  );
}
