import { SYSTEMS } from "@/config/site";
import {
  readPreferences,
  savePreferences,
} from "@/spheres/lib/contentPreferences";
import {
  dispatchUnverifiedImportsChanged,
  type ImportQueueManifest,
  type ImportQueueManifestItem,
  type QueueChangeType,
  type QueueItemMetrics,
  type QueueItemStatus,
  resolveBaseHref,
  syncUnverifiedImportsAttribute,
  UNVERIFIED_IMPORTS_CHANGED_EVENT,
} from "@/spheres/lib/importQueueNavClient";

interface ImportQueueRenderedEntry {
  relPath: string;
  id: string;
  name: string;
  type: string;
  system: string | null;
  edition: string | null;
  tags: string[];
  bodyHtml: string;
}

export interface ImportQueueItemPayload {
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
  entries: ImportQueueRenderedEntry[];
}

interface ImportQueueFilters {
  query: string;
  system: string;
  category: string;
  status: string;
  changeType: string;
}

interface PageElements {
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

interface ControllerState {
  manifestData: ImportQueueManifest | null;
  generation: number;
}

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/;
const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const HTTP_SCHEME_RE = /^https?:\/\//i;
const MAILTO_SCHEME_RE = /^mailto:/i;
const NON_NEG_INT_RE = /^\d+$/;

const ALLOWED_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "details",
  "dfn",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "ins",
  "kbd",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "q",
  "s",
  "samp",
  "section",
  "small",
  "span",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "time",
  "tr",
  "u",
  "ul",
  "var",
  "wbr",
]);

const DROP_SUBTREE_TAGS = new Set([
  "applet",
  "area",
  "audio",
  "base",
  "button",
  "canvas",
  "datalist",
  "embed",
  "fieldset",
  "form",
  "frame",
  "frameset",
  "head",
  "iframe",
  "img",
  "input",
  "label",
  "legend",
  "link",
  "map",
  "math",
  "meta",
  "noscript",
  "object",
  "optgroup",
  "option",
  "output",
  "picture",
  "portal",
  "script",
  "select",
  "source",
  "style",
  "svg",
  "template",
  "textarea",
  "title",
  "track",
  "video",
]);

const SAFE_ALIGN_VALUES = new Set(["left", "center", "right", "justify"]);
const SAFE_SCOPE_VALUES = new Set(["row", "col", "rowgroup", "colgroup"]);

/** Validate a queue item slug before constructing a payload fetch path. */
export function isSafeQueueSlug(
  slug: string | null | undefined,
): slug is string {
  return (
    typeof slug === "string" && SAFE_SLUG_RE.test(slug) && !slug.includes("..")
  );
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed) || !HTTP_SCHEME_RE.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeQueueHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;
  if (trimmed.startsWith("#")) return true;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\");
  }
  if (HTTP_SCHEME_RE.test(trimmed)) return isSafeHttpUrl(trimmed);
  if (MAILTO_SCHEME_RE.test(trimmed)) {
    try {
      return new URL(trimmed).protocol === "mailto:";
    } catch {
      return false;
    }
  }
  return false;
}

function copySafeEnumAttr(
  src: Element,
  dst: Element,
  attrName: string,
  allowed: ReadonlySet<string>,
): void {
  const val = src.getAttribute(attrName)?.trim().toLowerCase();
  if (val && allowed.has(val)) dst.setAttribute(attrName, val);
}

function copySafeIntAttr(src: Element, dst: Element, attrName: string): void {
  const val = src.getAttribute(attrName)?.trim();
  if (val && NON_NEG_INT_RE.test(val)) dst.setAttribute(attrName, val);
}

function copyAnchorAttributes(src: Element, dst: Element): void {
  const rawHref = src.getAttribute("href");
  if (!rawHref || !isSafeQueueHref(rawHref)) return;
  dst.setAttribute("href", rawHref.trim());
  dst.setAttribute("rel", "noopener noreferrer");
  if (src.getAttribute("target")?.trim() === "_blank") {
    dst.setAttribute("target", "_blank");
  }
}

function copyTableCellAttributes(src: Element, dst: Element): void {
  copySafeIntAttr(src, dst, "colspan");
  copySafeIntAttr(src, dst, "rowspan");
  copySafeEnumAttr(src, dst, "align", SAFE_ALIGN_VALUES);
  copySafeEnumAttr(src, dst, "scope", SAFE_SCOPE_VALUES);
}

function copyAllowedAttributes(src: Element, dst: Element, tag: string): void {
  const title = src.getAttribute("title");
  if (title !== null) dst.setAttribute("title", title);

  if (tag === "a") {
    copyAnchorAttributes(src, dst);
  } else if (tag === "th" || tag === "td") {
    copyTableCellAttributes(src, dst);
  } else if (tag === "col" || tag === "colgroup") {
    copySafeIntAttr(src, dst, "span");
    copySafeEnumAttr(src, dst, "align", SAFE_ALIGN_VALUES);
  } else if (tag === "ol") {
    copySafeIntAttr(src, dst, "start");
  } else if (tag === "li") {
    copySafeIntAttr(src, dst, "value");
  } else if (tag === "details" && src.hasAttribute("open")) {
    dst.setAttribute("open", "");
  } else if (tag === "time") {
    const dt = src.getAttribute("datetime");
    if (dt !== null) dst.setAttribute("datetime", dt);
  } else if (tag === "blockquote" || tag === "q") {
    const cite = src.getAttribute("cite");
    if (cite && isSafeHttpUrl(cite)) dst.setAttribute("cite", cite.trim());
  }
}

function sanitizeNodeTree(sourceRoot: Node, targetParent: Node): void {
  for (const node of Array.from(sourceRoot.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      targetParent.appendChild(document.createTextNode(node.nodeValue ?? ""));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    if (el.namespaceURI && el.namespaceURI !== XHTML_NAMESPACE) continue;
    const tag = el.localName.toLowerCase();
    if (DROP_SUBTREE_TAGS.has(tag)) continue;
    if (!ALLOWED_TAGS.has(tag)) {
      sanitizeNodeTree(el, targetParent);
      continue;
    }
    const clean = document.createElement(tag);
    copyAllowedAttributes(el, clean, tag);
    sanitizeNodeTree(el, clean);
    targetParent.appendChild(clean);
  }
}

function stripAllHtmlFallback(html: string): string {
  return html
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|template|noscript|audio|video|picture)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      "",
    )
    .replace(/<[^>]*>/g, "");
}

/**
 * Sanitize pre-rendered import-queue HTML with a strict tag and attribute allowlist.
 * Blocks all external media (`img`, `picture`, `source`, `track`, `audio`, `video`),
 * strips DOM-clobbering (`id`, `name`), tracking (`ping`), styling, and handler
 * attributes, restricts `<a href>` schemes, and enforces `rel="noopener noreferrer"`.
 */
export function sanitizeQueueHtml(html: string): string {
  if (!html) return "";
  if (typeof document === "undefined") {
    return stripAllHtmlFallback(html);
  }
  const input = document.createElement("template");
  input.innerHTML = html;
  const output = document.createElement("template");
  sanitizeNodeTree(input.content, output.content);
  return output.innerHTML;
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

function formatSystemLabel(system: string | null): string {
  if (!system) return "General";
  return SYSTEMS[system]?.label ?? system;
}

function formatCategoryLabel(category: string): string {
  return category
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatStatusLabel(status: QueueItemStatus): string {
  if (status === "needs-review") return "Needs Review";
  if (status === "validated") return "Validated";
  return "Pending";
}

function formatChangeLabel(changeType: QueueChangeType): string {
  return changeType === "updated" ? "Updated" : "New";
}

function formatRecall(recall: number): string {
  const clamped = Math.max(
    0,
    Math.min(1, Number.isFinite(recall) ? recall : 1),
  );
  return `${Math.round(clamped * 100)}%`;
}

function buildDriftSummary(metrics?: QueueItemMetrics | null): string {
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

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function resolveLivePageUrl(
  liveHref: string | null | undefined,
  baseUrl: string,
): string | null {
  if (!liveHref || !/^\/(?!\/)/.test(liveHref)) return null;
  return resolveBaseHref(liveHref, baseUrl.replace(/\/+$/, ""));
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

function populateDynamicFilters(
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

function createCardMetaLine(item: ImportQueueManifestItem): HTMLElement {
  const metaLine = document.createElement("div");
  metaLine.className = "iq-card-meta";
  const parts = [
    item.bookTitle ?? item.bookSlug ?? "Unassigned source",
    `${item.entryCount} ${item.entryCount === 1 ? "entry" : "entries"}`,
    `Recall ${formatRecall(item.metrics?.recall ?? 1)}`,
  ];
  const drift = buildDriftSummary(item.metrics);
  if (drift) parts.push(`Drift: ${drift}`);
  metaLine.textContent = parts.join(" · ");
  return metaLine;
}

function createQueueCard(
  item: ImportQueueManifestItem,
  onOpen: (slug: string) => void,
): HTMLElement {
  const card = document.createElement("article");
  card.className = "iq-card";
  card.dataset.slug = item.slug;

  const head = document.createElement("div");
  head.className = "iq-card-head";

  const titleLink = document.createElement("a");
  titleLink.className = "iq-card-title";
  titleLink.href = `?slug=${encodeURIComponent(item.slug)}`;
  titleLink.textContent = item.title || item.slug;
  titleLink.addEventListener("click", (event) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    onOpen(item.slug);
  });

  const badges = document.createElement("div");
  badges.className = "iq-card-badges";
  badges.append(
    createBadge(formatStatusLabel(item.status), `iq-badge--${item.status}`),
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
    createMetaChip("Recall", formatRecall(item.metrics?.recall ?? 1)),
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
  body.innerHTML = sanitizeQueueHtml(entry.bodyHtml);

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

function queryElements(root: HTMLElement): PageElements {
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

function setStatusMessage(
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

function updateSummaryCounts(
  els: PageElements,
  manifest: ImportQueueManifest,
): void {
  if (els.countPending) {
    els.countPending.textContent = String(manifest.counts?.pending ?? 0);
  }
  if (els.countReview) {
    els.countReview.textContent = String(manifest.counts?.needsReview ?? 0);
  }
  if (els.countActive) {
    els.countActive.textContent = String(manifest.count ?? 0);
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

function applyPreviewLinks(
  els: PageElements,
  item: ImportQueueItemPayload,
  baseUrl: string,
): void {
  const wikidotHref = safeExternalUrl(item.wikidotUrl);
  if (els.wikidotLink) {
    if (wikidotHref) {
      els.wikidotLink.href = wikidotHref;
      els.wikidotLink.hidden = false;
    } else {
      els.wikidotLink.removeAttribute("href");
      els.wikidotLink.hidden = true;
    }
  }

  const liveHref = resolveLivePageUrl(item.liveHref, baseUrl);
  if (els.liveLink) {
    if (liveHref) {
      els.liveLink.href = liveHref;
      els.liveLink.hidden = false;
    } else {
      els.liveLink.removeAttribute("href");
      els.liveLink.hidden = true;
    }
  }
}

function renderPreviewPayload(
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
  applyPreviewLinks(els, item, baseUrl);
  renderPreviewEntries(els.entriesEl, item.entries ?? []);
}

async function fetchJson<T>(urlStr: string): Promise<T | null> {
  if (typeof fetch !== "function") return null;
  try {
    const res = await fetch(urlStr, { credentials: "same-origin" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function renderQueueCards(
  els: PageElements,
  manifestData: ImportQueueManifest | null,
  onOpen: (slug: string) => void,
): void {
  if (!els.listEl || !manifestData) return;
  const items = manifestData.items ?? [];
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

function resetDisabledState(els: PageElements): void {
  setStatusMessage(els.statusBox, "");
  els.listEl?.replaceChildren();
  els.entriesEl?.replaceChildren();
  if (els.previewEl) els.previewEl.hidden = true;
  if (els.listView) els.listView.hidden = false;
}

function showListMode(els: PageElements): void {
  if (els.previewEl) els.previewEl.hidden = true;
  if (els.listView) els.listView.hidden = false;
}

function showPreviewMode(els: PageElements): void {
  if (els.listView) els.listView.hidden = true;
  if (els.previewEl) els.previewEl.hidden = false;
}

function toggleUnverifiedImportsPref(enabled: boolean): void {
  const prefs = readPreferences();
  prefs.showUnverifiedImports = enabled;
  savePreferences(prefs);
  syncUnverifiedImportsAttribute(enabled);
  dispatchUnverifiedImportsChanged(enabled);
}

function updateUrlSlug(slug: string | null): void {
  const nextUrl = new URL(window.location.href);
  if (slug) nextUrl.searchParams.set("slug", slug);
  else nextUrl.searchParams.delete("slug");
  history.pushState(null, "", nextUrl.toString());
}

function createController(els: PageElements): () => void {
  const controller = new AbortController();
  const manifestUrl =
    els.root.dataset.manifestUrl ?? "/import-queue/manifest.json";
  const rawItemsBase = els.root.dataset.itemsBaseUrl ?? "/import-queue/items/";
  const itemsBaseUrl = rawItemsBase.endsWith("/")
    ? rawItemsBase
    : `${rawItemsBase}/`;
  const baseUrl = els.root.dataset.baseUrl ?? "/";
  const state: ControllerState = { manifestData: null, generation: 0 };

  const isActive = (gen: number) =>
    !controller.signal.aborted &&
    gen === state.generation &&
    readPreferences().showUnverifiedImports;

  const openSlug = (slug: string) => {
    if (!isSafeQueueSlug(slug)) return;
    updateUrlSlug(slug);
    syncFromLocation();
  };

  const ensureManifestLoaded = async (gen: number) => {
    if (state.manifestData) {
      renderQueueCards(els, state.manifestData, openSlug);
      return;
    }
    setStatusMessage(els.statusBox, "Loading unverified import queue…");
    const data = await fetchJson<ImportQueueManifest>(manifestUrl);
    if (!isActive(gen)) return;
    if (!data) {
      els.listEl?.replaceChildren();
      setStatusMessage(
        els.statusBox,
        "Could not load the import queue manifest.",
        true,
      );
      return;
    }
    state.manifestData = data;
    updateSummaryCounts(els, data);
    populateDynamicFilters(els, data.items ?? []);
    renderQueueCards(els, data, openSlug);
  };

  const loadPreview = async (slug: string, gen: number) => {
    showPreviewMode(els);
    els.entriesEl?.replaceChildren();
    setStatusMessage(els.statusBox, "Loading queued item preview…");
    const itemUrl = `${itemsBaseUrl}${encodeURIComponent(slug)}.json`;
    const payload = await fetchJson<ImportQueueItemPayload>(itemUrl);
    if (!isActive(gen)) return;
    if (!payload) {
      showListMode(els);
      setStatusMessage(
        els.statusBox,
        `Could not load preview for "${slug}".`,
        true,
      );
      return;
    }
    setStatusMessage(els.statusBox, "");
    renderPreviewPayload(els, payload, baseUrl);
  };

  const syncFromLocation = () => {
    state.generation += 1;
    const gen = state.generation;
    const enabled = readPreferences().showUnverifiedImports;
    syncUnverifiedImportsAttribute(enabled);
    if (els.gate) els.gate.hidden = enabled;
    if (els.workspace) els.workspace.hidden = !enabled;
    if (!enabled) {
      resetDisabledState(els);
      return;
    }
    const slug = new URLSearchParams(window.location.search).get("slug");
    if (slug !== null && slug !== "") {
      if (!isSafeQueueSlug(slug)) {
        showListMode(els);
        setStatusMessage(els.statusBox, "Invalid queue item slug.", true);
        return;
      }
      void loadPreview(slug, gen);
      return;
    }
    showListMode(els);
    void ensureManifestLoaded(gen);
  };

  const onFilterChange = () =>
    renderQueueCards(els, state.manifestData, openSlug);
  const opts = { signal: controller.signal };
  els.enableBtn?.addEventListener(
    "click",
    () => toggleUnverifiedImportsPref(true),
    opts,
  );
  els.disableBtn?.addEventListener(
    "click",
    () => toggleUnverifiedImportsPref(false),
    opts,
  );
  els.backBtn?.addEventListener(
    "click",
    () => {
      updateUrlSlug(null);
      syncFromLocation();
    },
    opts,
  );
  els.searchInput?.addEventListener("input", onFilterChange, opts);
  els.systemSelect?.addEventListener("change", onFilterChange, opts);
  els.categorySelect?.addEventListener("change", onFilterChange, opts);
  els.statusSelect?.addEventListener("change", onFilterChange, opts);
  els.changeSelect?.addEventListener("change", onFilterChange, opts);
  window.addEventListener("popstate", syncFromLocation, opts);
  document.addEventListener(
    UNVERIFIED_IMPORTS_CHANGED_EVENT,
    syncFromLocation,
    opts,
  );

  syncFromLocation();
  return () => {
    state.generation += 1;
    controller.abort();
  };
}

let cleanupImportQueuePage = () => {};

/** Initialize the `/import-queue/` page controller if present in the DOM. */
export function initImportQueuePage(): () => void {
  cleanupImportQueuePage();
  const root = document.querySelector<HTMLElement>("[data-import-queue-page]");
  if (!root) {
    cleanupImportQueuePage = () => {};
    return cleanupImportQueuePage;
  }
  cleanupImportQueuePage = createController(queryElements(root));
  return cleanupImportQueuePage;
}

const runtimeKey = "__spheresWikiImportQueuePageRuntime";
const win = typeof window !== "undefined" ? (window as any) : null;
if (typeof document !== "undefined" && !win?.[runtimeKey]) {
  if (win) win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", () => {
    cleanupImportQueuePage();
    cleanupImportQueuePage = () => {};
  });
  document.addEventListener("astro:page-load", () => {
    initImportQueuePage();
  });
}
