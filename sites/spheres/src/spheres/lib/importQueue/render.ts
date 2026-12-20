import {
  buildDriftSummary,
  filterQueueItems,
  formatCategoryLabel,
  formatChangeLabel,
  formatRecall,
  formatStatusLabel,
  formatSystemLabel,
  getStatusBadgeClass,
  type ImportQueueFilters,
} from "@/spheres/lib/importQueue/filters";
import {
  resolveLivePageUrl,
  safeWikidotUrl,
} from "@/spheres/lib/importQueue/safeUrl";
import { sanitizeQueueHtml } from "@/spheres/lib/importQueue/sanitize";
import {
  type ImportQueueItemPayload,
  type ImportQueueManifest,
  type ImportQueueManifestItem,
  type ImportQueueRenderedEntry,
  isQueueItemStatus,
} from "@/spheres/lib/importQueue/schema";

export interface PageElements {
  root: HTMLElement;
  gate: HTMLElement | null;
  workspace: HTMLElement | null;
  enableBtn: HTMLButtonElement | null;
  disableBtn: HTMLButtonElement | null;
  countPending: HTMLElement | null;
  countReview: HTMLElement | null;
  countActive: HTMLElement | null;
  listView: HTMLElement | null;
  searchInput: HTMLInputElement | null;
  systemSelect: HTMLSelectElement | null;
  categorySelect: HTMLSelectElement | null;
  statusSelect: HTMLSelectElement | null;
  changeSelect: HTMLSelectElement | null;
  statusBox: HTMLElement | null;
  listEl: HTMLElement | null;
  previewEl: HTMLElement | null;
  backBtn: HTMLButtonElement | null;
  reviewNotesEl: HTMLElement | null;
  previewTitleEl: HTMLElement | null;
  previewMetaEl: HTMLElement | null;
  wikidotLink: HTMLAnchorElement | null;
  liveLink: HTMLAnchorElement | null;
  entriesEl: HTMLElement | null;
}

/** Query all import-queue page controls beneath the given root element. */
export function queryElements(root: HTMLElement): PageElements {
  return {
    root,
    gate: root.querySelector<HTMLElement>("[data-iq-gate]"),
    workspace: root.querySelector<HTMLElement>("[data-iq-workspace]"),
    enableBtn: root.querySelector<HTMLButtonElement>("#iq-enable-btn"),
    disableBtn: root.querySelector<HTMLButtonElement>("#iq-disable-btn"),
    countPending: root.querySelector<HTMLElement>("[data-iq-count-pending]"),
    countReview: root.querySelector<HTMLElement>("[data-iq-count-review]"),
    countActive: root.querySelector<HTMLElement>("[data-iq-count-active]"),
    listView: root.querySelector<HTMLElement>("[data-iq-list-view]"),
    searchInput: root.querySelector<HTMLInputElement>("#iq-search"),
    systemSelect: root.querySelector<HTMLSelectElement>("#iq-filter-system"),
    categorySelect: root.querySelector<HTMLSelectElement>(
      "#iq-filter-category",
    ),
    statusSelect: root.querySelector<HTMLSelectElement>("#iq-filter-status"),
    changeSelect: root.querySelector<HTMLSelectElement>("#iq-filter-change"),
    statusBox: root.querySelector<HTMLElement>("[data-iq-status]"),
    listEl: root.querySelector<HTMLElement>("[data-iq-list]"),
    previewEl: root.querySelector<HTMLElement>("[data-iq-preview]"),
    backBtn: root.querySelector<HTMLButtonElement>("#iq-back-btn"),
    reviewNotesEl: root.querySelector<HTMLElement>("[data-iq-review-notes]"),
    previewTitleEl: root.querySelector<HTMLElement>("[data-iq-preview-title]"),
    previewMetaEl: root.querySelector<HTMLElement>("[data-iq-preview-meta]"),
    wikidotLink: root.querySelector<HTMLAnchorElement>(
      "[data-iq-wikidot-link]",
    ),
    liveLink: root.querySelector<HTMLAnchorElement>("[data-iq-live-link]"),
    entriesEl: root.querySelector<HTMLElement>("[data-iq-preview-entries]"),
  };
}

/** Update the polite status banner above the queue list or preview pane. */
export function setStatusMessage(
  statusBox: HTMLElement | null,
  message: string,
  isError = false,
): void {
  if (!statusBox) return;
  if (!message) {
    statusBox.textContent = "";
    statusBox.hidden = true;
    statusBox.classList.remove("iq-status--error");
    return;
  }
  statusBox.textContent = message;
  statusBox.hidden = false;
  statusBox.classList.toggle("iq-status--error", isError);
}

/** Mirror manifest summary counts into the workspace header stats. */
export function updateSummaryCounts(
  els: PageElements,
  manifest: ImportQueueManifest,
): void {
  if (els.countPending) {
    els.countPending.textContent = String(manifest.counts.pending);
  }
  if (els.countReview) {
    els.countReview.textContent = String(manifest.counts.needsReview);
  }
  if (els.countActive) {
    els.countActive.textContent = String(manifest.count);
  }
}

function controlValue(el: { value: string } | null): string {
  return el ? el.value : "";
}

function readFilterState(els: PageElements): ImportQueueFilters {
  return {
    query: controlValue(els.searchInput),
    system: controlValue(els.systemSelect),
    category: controlValue(els.categorySelect),
    status: controlValue(els.statusSelect),
    changeType: controlValue(els.changeSelect),
  };
}

function populateSelectOptions(
  select: HTMLSelectElement | null,
  defaultLabel: string,
  options: Array<{ value: string; label: string }>,
): void {
  if (!select) return;
  const prev = select.value;
  const fragment = document.createDocumentFragment();
  const def = document.createElement("option");
  def.value = "";
  def.textContent = defaultLabel;
  fragment.append(def);
  for (const opt of options) {
    const el = document.createElement("option");
    el.value = opt.value;
    el.textContent = opt.label;
    fragment.append(el);
  }
  select.replaceChildren(fragment);
  select.value = options.some((opt) => opt.value === prev) ? prev : "";
}

/** Populate system and category filter selects from loaded manifest items. */
export function populateDynamicFilters(
  els: PageElements,
  items: readonly ImportQueueManifestItem[],
): void {
  const systemValues = new Set<string>();
  const categoryValues = new Set<string>();
  for (const item of items) {
    systemValues.add(item.system ?? "__none__");
    if (item.category) categoryValues.add(item.category);
  }
  const sysOptions = [...systemValues]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({
      value,
      label: value === "__none__" ? "General" : formatSystemLabel(value),
    }));
  const catOptions = [...categoryValues]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: formatCategoryLabel(value) }));
  populateSelectOptions(els.systemSelect, "All systems", sysOptions);
  populateSelectOptions(els.categorySelect, "All categories", catOptions);
}

function createBadge(text: string, variantClass = ""): HTMLElement {
  const span = document.createElement("span");
  span.className = variantClass ? `iq-badge ${variantClass}` : "iq-badge";
  span.textContent = text;
  return span;
}

function createMetaChip(label: string, value: string): HTMLElement {
  const item = document.createElement("div");
  item.className = "iq-meta-item";
  const dt = document.createElement("span");
  dt.className = "iq-meta-label";
  dt.textContent = label;
  const dd = document.createElement("span");
  dd.className = "iq-meta-value";
  dd.textContent = value;
  item.append(dt, dd);
  return item;
}

function createCardMetaLine(item: ImportQueueManifestItem): HTMLElement {
  const metaLine = document.createElement("div");
  metaLine.className = "iq-card-meta";
  const parts = [
    item.bookTitle ?? item.bookSlug ?? "Unassigned source",
    `${item.entryCount} ${item.entryCount === 1 ? "entry" : "entries"}`,
    `Recall ${formatRecall(item.metrics.recall)}`,
  ];
  const drift = buildDriftSummary(item.metrics);
  if (drift) parts.push(`Drift: ${drift}`);
  metaLine.textContent = parts.join(" · ");
  return metaLine;
}

function isModifiedClick(event: MouseEvent): boolean {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  );
}

function createQueueCard(
  item: ImportQueueManifestItem,
  onOpen: (slug: string) => void,
): HTMLElement {
  const card = document.createElement("article");
  card.className = "iq-card";
  card.dataset.slug = item.slug;
  if (isQueueItemStatus(item.status)) {
    card.dataset.status = item.status;
  }

  const head = document.createElement("div");
  head.className = "iq-card-head";

  const titleLink = document.createElement("a");
  titleLink.className = "iq-card-title";
  titleLink.href = `?slug=${encodeURIComponent(item.slug)}`;
  titleLink.textContent = item.title || item.slug;
  titleLink.addEventListener("click", (event) => {
    if (isModifiedClick(event)) return;
    event.preventDefault();
    onOpen(item.slug);
  });

  const badges = document.createElement("div");
  badges.className = "iq-card-badges";
  badges.append(
    createBadge(
      formatStatusLabel(item.status),
      getStatusBadgeClass(item.status),
    ),
    createBadge(formatChangeLabel(item.changeType)),
    createBadge(formatSystemLabel(item.system)),
    createBadge(formatCategoryLabel(item.category)),
  );
  head.append(titleLink, badges);
  card.append(head, createCardMetaLine(item));

  if (item.summary) {
    const summaryEl = document.createElement("p");
    summaryEl.className = "iq-card-summary";
    summaryEl.textContent = item.summary;
    card.append(summaryEl);
  }

  if (item.reviewNotes) {
    const notesEl = document.createElement("p");
    notesEl.className = "iq-card-notes";
    notesEl.textContent = `Review note: ${item.reviewNotes}`;
    card.append(notesEl);
  }

  return card;
}

/** Render filtered manifest cards into the queue list container. */
export function renderQueueCards(
  els: PageElements,
  manifestData: ImportQueueManifest | null,
  onOpen: (slug: string) => void,
): void {
  if (!els.listEl || !manifestData) return;
  const items = manifestData.items;
  if (items.length === 0) {
    els.listEl.replaceChildren();
    setStatusMessage(
      els.statusBox,
      "No unverified imports are currently awaiting verification.",
    );
    return;
  }
  const filtered = filterQueueItems(items, readFilterState(els));
  if (filtered.length === 0) {
    els.listEl.replaceChildren();
    setStatusMessage(
      els.statusBox,
      "No queued imports match the active filters.",
    );
    return;
  }
  setStatusMessage(els.statusBox, "");
  els.listEl.replaceChildren(
    ...filtered.map((item) => createQueueCard(item, onOpen)),
  );
}

function renderPreviewMeta(
  container: HTMLElement | null,
  item: ImportQueueItemPayload,
): void {
  if (!container) return;
  const chips: HTMLElement[] = [
    createMetaChip("Status", formatStatusLabel(item.status)),
    createMetaChip("Change", formatChangeLabel(item.changeType)),
    createMetaChip("System", formatSystemLabel(item.system)),
    createMetaChip("Category", formatCategoryLabel(item.category)),
    createMetaChip("Source Book", item.bookTitle ?? item.bookSlug ?? "Unknown"),
    createMetaChip("Recall", formatRecall(item.metrics.recall)),
  ];
  const drift = buildDriftSummary(item.metrics);
  if (drift) chips.push(createMetaChip("Drift Warnings", drift));
  container.replaceChildren(...chips);
}

function createPreviewEntryCard(entry: ImportQueueRenderedEntry): HTMLElement {
  const card = document.createElement("article");
  card.className = "iq-preview-entry";

  const header = document.createElement("div");
  header.className = "iq-preview-entry-head";

  const name = document.createElement("h3");
  name.className = "iq-preview-entry-title";
  name.textContent = entry.name || entry.id;

  const meta = document.createElement("span");
  meta.className = "iq-preview-entry-meta";
  const metaParts = [entry.type];
  if (entry.edition) metaParts.push(entry.edition);
  metaParts.push(entry.relPath);
  meta.textContent = metaParts.join(" · ");

  header.append(name, meta);

  const body = document.createElement("div");
  body.className = "entry-description";
  body.replaceChildren(sanitizeQueueHtml(entry.bodyHtml));

  card.append(header, body);
  return card;
}

function renderPreviewEntries(
  container: HTMLElement | null,
  entries: readonly ImportQueueRenderedEntry[],
): void {
  if (!container) return;
  if (entries.length === 0) {
    const empty = document.createElement("p");
    empty.className = "iq-empty";
    empty.textContent =
      "No rendered Markdown entries were attached to this queued item.";
    container.replaceChildren(empty);
    return;
  }
  container.replaceChildren(...entries.map(createPreviewEntryCard));
}

function applyOptionalLink(
  linkEl: HTMLAnchorElement | null,
  href: string | null,
): void {
  if (!linkEl) return;
  if (href) {
    linkEl.href = href;
    linkEl.hidden = false;
  } else {
    linkEl.removeAttribute("href");
    linkEl.hidden = true;
  }
}

/** Populate the preview pane header, external links, and sanitized entry cards. */
export function renderPreviewPayload(
  els: PageElements,
  item: ImportQueueItemPayload,
  baseUrl: string,
): void {
  if (els.previewTitleEl) {
    els.previewTitleEl.textContent = item.title || item.slug;
  }
  if (els.reviewNotesEl) {
    if (item.reviewNotes) {
      els.reviewNotesEl.textContent = `Review notes: ${item.reviewNotes}`;
      els.reviewNotesEl.hidden = false;
    } else {
      els.reviewNotesEl.textContent = "";
      els.reviewNotesEl.hidden = true;
    }
  }
  renderPreviewMeta(els.previewMetaEl, item);
  applyOptionalLink(els.wikidotLink, safeWikidotUrl(item.wikidotUrl));
  applyOptionalLink(els.liveLink, resolveLivePageUrl(item.liveHref, baseUrl));
  renderPreviewEntries(els.entriesEl, item.entries);
}

/** Switch the workspace to list mode. */
export function showListMode(els: PageElements): void {
  if (els.previewEl) els.previewEl.hidden = true;
  if (els.listView) els.listView.hidden = false;
}

/** Switch the workspace to item preview mode. */
export function showPreviewMode(els: PageElements): void {
  if (els.listView) els.listView.hidden = true;
  if (els.previewEl) els.previewEl.hidden = false;
}

/** Clear rendered queue state when the Unverified Imports setting is turned off. */
export function resetDisabledState(els: PageElements): void {
  setStatusMessage(els.statusBox, "");
  els.listEl?.replaceChildren();
  els.entriesEl?.replaceChildren();
  showListMode(els);
}
