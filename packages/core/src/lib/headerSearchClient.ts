// Core header search bar and quick-search panel client logic.
// Driven entirely by `SearchClientConfig` (zero site-config imports).

import {
  getSearchClientConfig,
  resolveSystemGroupLabel,
  type SearchClientConfig,
} from "../contracts/searchRegistry";
import { hasOwnKey, ownGet } from "./asyncState";
import { escapeHtml } from "./html";
import { formatRecentKindLabel, type RecentPageItem } from "./recentPages";
import { sanitizeHref } from "./safeDom";
import { slugifyManifestTitle } from "./searchManifestDecoder";
import { url } from "./url";

export interface HeaderSearchItem {
  url: string;
  title: string;
  type: string;
  sphere?: string;
  system?: string;
  tier?: string;
  tags?: string[];
  provenance?: string;
  icon?: string;
  subtitle?: string;
}

interface QuickCategory {
  key: string;
  label: string;
  max: number;
}

const DEFAULT_QUICK_CATEGORIES: readonly QuickCategory[] = [
  { key: "sphere", label: "SPHERES", max: 2 },
  { key: "talent", label: "TALENTS", max: 2 },
  { key: "feat", label: "FEATS", max: 2 },
  { key: "magic-item", label: "MAGIC ITEMS", max: 2 },
  { key: "class", label: "CLASSES", max: 2 },
  { key: "archetype", label: "ARCHETYPES", max: 2 },
  { key: "class-trait", label: "TRAITS", max: 2 },
  { key: "article", label: "ARTICLES", max: 2 },
  { key: "other", label: "OTHER", max: 2 },
];

function quickCategoriesFor(
  config: SearchClientConfig,
): readonly QuickCategory[] {
  const configured = config.kinds
    .filter(
      (k) =>
        (k.quickMax !== undefined && k.quickMax > 0) ||
        k.indexMode === "manifest-only",
    )
    .map((k) => ({
      key: k.id,
      label: k.quickLabel ?? (k.pluralLabel ?? k.label).toUpperCase(),
      max: k.quickMax && k.quickMax > 0 ? k.quickMax : 2,
    }));
  if (configured.length === 0) return DEFAULT_QUICK_CATEGORIES;
  return [...configured, { key: "other", label: "OTHER", max: 2 }];
}

const TIER_LABELS: Record<string, string> = {
  base: "Base Ability",
  basic: "Basic",
  advanced: "Advanced",
};

function formatTierLabel(tier: string): string {
  const lower = tier.trim().toLowerCase();
  return ownGet(TIER_LABELS, lower) ?? tier;
}

function relativeUrlSegments(itemUrl: string): string[] {
  const baseSegments = (import.meta.env?.BASE_URL ?? "/")
    .split("/")
    .filter(Boolean);
  const parts = itemUrl.split("/").filter(Boolean);
  const hasBasePrefix =
    baseSegments.length > 0 && baseSegments.every((seg, i) => parts[i] === seg);
  return hasBasePrefix ? parts.slice(baseSegments.length) : parts;
}

function isKnownSystem(
  seg: string | undefined,
  config: SearchClientConfig,
): boolean {
  return Boolean(seg && hasOwnKey(config.systems, seg));
}

function extractSlug(itemUrl: string): string {
  const parts = itemUrl.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

function extractSphere(
  itemUrl: string,
  metaSphere: string | undefined,
  config: SearchClientConfig,
): string {
  if (metaSphere) return metaSphere;
  const parts = relativeUrlSegments(itemUrl);
  if (parts.length >= 3 && isKnownSystem(parts[0], config)) {
    const slug = parts[1];
    return slug.charAt(0).toUpperCase() + slug.slice(1);
  }
  return "";
}

function extractClassName(itemUrl: string): string {
  const parts = relativeUrlSegments(itemUrl);
  const classIdx = parts.indexOf("classes");
  if (classIdx !== -1 && parts[classIdx + 1]) {
    const raw = parts[classIdx + 1];
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  return "";
}

export function detectEntryType(
  rawType?: string,
  itemUrl?: string,
  config: SearchClientConfig = getSearchClientConfig(),
): string {
  const type = (rawType || "")
    .replace(/^type:/, "")
    .trim()
    .toLowerCase();
  if (type) return type;
  const targetUrl = itemUrl || "";
  if (targetUrl.includes("/magic-items/")) return "magic-item";
  if (targetUrl.includes("/classes/") && targetUrl.includes("/traits/")) {
    return "class-trait";
  }
  const parts = relativeUrlSegments(targetUrl);
  if (targetUrl.includes("/classes/") && parts.length >= 4) return "archetype";
  if (targetUrl.includes("/classes/")) return "class";
  if (targetUrl.includes("/feats/")) return "feat";
  if (targetUrl.includes("/articles/")) return "article";
  if (parts.length === 2 && isKnownSystem(parts[0], config)) return "sphere";
  if (parts.length === 3 && isKnownSystem(parts[0], config)) return "talent";
  return "other";
}

function formatMagicItemSubtitle({
  subtitle,
  system,
}: HeaderSearchItem): string {
  if (subtitle) return [subtitle, system].filter(Boolean).join(" · ");
  return system ? `${system} · Magic Item` : "Magic Item";
}

function formatTalentOrFeatSubtitle(
  item: HeaderSearchItem,
  config: SearchClientConfig,
): string {
  const parent = extractSphere(item.url, item.sphere, config);
  if (parent) return `${parent} · ${item.type}`;
  if (item.system) return `${item.system} · ${item.type}`;
  return item.type === "talent" ? "Talent" : "Feat";
}

function formatClassSubtitle(item: HeaderSearchItem): string {
  if (item.subtitle) return `Class · ${item.subtitle}`;
  return item.system ? `Class · ${item.system}` : "Class";
}

function formatClassAttachmentSubtitle(item: HeaderSearchItem): string {
  const cls = extractClassName(item.url);
  const label = item.type === "archetype" ? "Archetype" : "Trait";
  return cls ? `${label} · ${cls}` : label;
}

export function formatSubtitle(
  item: HeaderSearchItem,
  config: SearchClientConfig = getSearchClientConfig(),
): string {
  switch (item.type) {
    case "sphere":
      return resolveSystemGroupLabel(config, item.system, "Sphere");
    case "talent":
    case "feat":
      return formatTalentOrFeatSubtitle(item, config);
    case "class":
      return formatClassSubtitle(item);
    case "archetype":
    case "class-trait":
      return formatClassAttachmentSubtitle(item);
    case "article":
      return item.system ? `Article · ${item.system}` : "Article";
    case "magic-item":
      return formatMagicItemSubtitle(item);
    default: {
      const kindLabel = ownGet(config.kindLabels, item.type) ?? item.type;
      if (item.subtitle) {
        return [item.subtitle, item.system].filter(Boolean).join(" · ");
      }
      return item.system ? `${item.system} · ${kindLabel}` : kindLabel;
    }
  }
}

function scoreTitleMatch(title: string, q: string): number {
  if (title === q) return 1000;
  if (title.startsWith(q)) return 600;
  if (
    title.includes(` ${q}`) ||
    title.includes(`(${q}`) ||
    title.includes(`- ${q}`)
  ) {
    return 400;
  }
  return title.includes(q) ? 200 : 0;
}

function scoreEntityBoost(
  item: HeaderSearchItem,
  title: string,
  sphere: string,
  subtitle: string,
  q: string,
): number {
  let boost = 0;
  if (item.type === "sphere" && (title === q || title.startsWith(q))) {
    boost += 800;
  }
  if (sphere && (sphere === q || sphere.startsWith(q))) {
    boost += 350;
  }
  if (item.type === "class") {
    if (title.startsWith(q)) boost += 500;
    else if (subtitle.includes(q)) boost += 450;
  }
  return boost;
}

export function scoreSearchItem(item: HeaderSearchItem, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const title = (item.title || "").toLowerCase();
  const sphere = (item.sphere || "").toLowerCase();
  const subtitle = (item.subtitle || "").toLowerCase();

  let score =
    scoreTitleMatch(title, q) +
    scoreEntityBoost(item, title, sphere, subtitle, q);
  if (
    item.tags?.some(
      (t) => t.toLowerCase() === q || t.toLowerCase().startsWith(q),
    )
  ) {
    score += 100;
  }
  return score;
}

export function groupSearchResults(
  items: HeaderSearchItem[],
  query = "",
  config: SearchClientConfig = getSearchClientConfig(),
): Map<string, HeaderSearchItem[]> {
  const categories = quickCategoriesFor(config);
  const groups = new Map<string, HeaderSearchItem[]>();
  for (const cfg of categories) {
    groups.set(cfg.key, []);
  }

  const sortedItems = query
    ? [...items].sort(
        (a, b) => scoreSearchItem(b, query) - scoreSearchItem(a, query),
      )
    : items;

  for (const item of sortedItems) {
    const key = categories.some((c) => c.key === item.type)
      ? item.type
      : "other";
    const cfg = categories.find((c) => c.key === key);
    const list = groups.get(key) ?? [];
    if (!cfg || list.length < cfg.max) {
      list.push(item);
      groups.set(key, list);
    }
  }

  return groups;
}

function extractSphereSlug(
  itemUrl: string,
  itemSphere: string | undefined,
  config: SearchClientConfig,
): string {
  if (itemSphere) {
    return itemSphere
      .toLowerCase()
      .trim()
      .replace(/[\s_]+/g, "-");
  }
  const relParts = relativeUrlSegments(itemUrl);
  if (
    relParts.length >= 3 &&
    isKnownSystem(relParts[0], config) &&
    !["classes", "feats", "magic-items", "articles", "tags"].includes(
      relParts[1],
    )
  ) {
    return relParts[1]
      .toLowerCase()
      .trim()
      .replace(/[\s_]+/g, "-");
  }
  return "";
}

function lookupSphereTemplate(
  rawKey: string,
  templates: Record<string, string>,
): string | null {
  if (!rawKey) return null;
  if (hasOwnKey(templates, rawKey)) return rawKey;
  const canonical = rawKey.replace(/-sop(?:-\d+)?$/, "");
  return hasOwnKey(templates, canonical) ? canonical : null;
}

function resolveSphereIcon(
  item: HeaderSearchItem,
  templates: Record<string, string>,
  config: SearchClientConfig,
): string | null {
  if (item.type === "sphere") {
    const icon = (item.icon || extractSlug(item.url))
      .toLowerCase()
      .trim()
      .replace(/[\s_]+/g, "-");
    const matched = lookupSphereTemplate(icon, templates);
    if (matched) return matched;
  }
  const sphereSlug = extractSphereSlug(item.url, item.sphere, config);
  return lookupSphereTemplate(sphereSlug, templates);
}

function resolveSystemId(
  rawSystem: string | undefined,
  itemUrl: string | undefined,
  config: SearchClientConfig,
): string {
  if (rawSystem) {
    const s = rawSystem.toLowerCase();
    const match = Object.entries(config.systems).find(
      ([id, cfg]) => s.includes(id) || s.includes(cfg.cssKey),
    );
    if (match) return match[0];
  }
  if (itemUrl) {
    const relParts = relativeUrlSegments(itemUrl);
    if (isKnownSystem(relParts[0], config)) {
      return relParts[0];
    }
  }
  return "";
}

function resolveSystemLogo(
  item: HeaderSearchItem,
  config: SearchClientConfig,
): string {
  const sys = resolveSystemId(item.system, item.url, config);
  return sys ? `system-${sys}` : "system-wiki";
}

function renderItemIcon(
  item: HeaderSearchItem,
  classImageMap: Record<string, string>,
  sphereIconTemplates: Record<string, string>,
  config: SearchClientConfig,
): string {
  const sphereIcon = resolveSphereIcon(item, sphereIconTemplates, config);
  const sphereTemplate = sphereIcon
    ? ownGet(sphereIconTemplates, sphereIcon)
    : undefined;
  if (sphereTemplate) {
    return `<span class="search-panel-icon-wrap">${sphereTemplate}</span>`;
  }

  const slug = extractSlug(item.url);
  if (item.type === "class") {
    const rawImgSrc = ownGet(classImageMap, slug);
    const imgSrc = rawImgSrc ? sanitizeHref(rawImgSrc, "") : "";
    if (imgSrc) {
      return `<span class="search-panel-icon-wrap"><img src="${escapeHtml(imgSrc)}" class="search-panel-class-img" alt="" width="32" height="32" loading="lazy" /></span>`;
    }
  }

  const systemLogo = resolveSystemLogo(item, config);
  return `<span class="search-panel-icon-wrap"><svg class="search-panel-sphere-icon" width="32" height="32" aria-hidden="true"><use href="#si-${escapeHtml(systemLogo)}"/></svg></span>`;
}

function renderBadges(item: HeaderSearchItem): string {
  let out = "";
  if (item.tier) {
    out += `<span class="search-badge">${escapeHtml(formatTierLabel(item.tier))}</span>`;
  }
  if (item.tags && item.tags.length > 0) {
    const mainTag =
      item.tags.find((t) => {
        const lower = t.toLowerCase();
        return (
          lower === "base" ||
          lower === "advanced" ||
          lower === "utility" ||
          lower === "legendary"
        );
      }) || item.tags[0];
    if (mainTag && mainTag.toLowerCase() !== (item.tier || "").toLowerCase()) {
      const label = formatTierLabel(mainTag);
      out += `<span class="search-badge">${escapeHtml(label)}</span>`;
    }
  }
  return out;
}

export function renderSearchErrorPanel(query: string): string {
  return `
      <div class="search-panel-empty search-panel-error" role="status">Search index unavailable for "${escapeHtml(query)}". Press Enter to try full search.</div>
      <div class="search-panel-footer" role="presentation" style="flex-wrap:wrap;gap:6px 12px">
        <span class="search-panel-see-all-spacer"></span>
        <div class="search-panel-hints" style="flex-wrap:wrap;gap:4px 10px">
          <span class="search-panel-hint">↵ full search</span>
          <span class="search-panel-hint">esc close</span>
        </div>
      </div>
    `;
}

export function renderResultsPanel(
  groups: Map<string, HeaderSearchItem[]>,
  classImageMap: Record<string, string>,
  query: string,
  totalResultsCount = 0,
  sphereIconTemplates: Record<string, string> = {},
  optionIdPrefix = "qs",
  config: SearchClientConfig = getSearchClientConfig(),
): { html: string; totalRendered: number } {
  const categories = quickCategoriesFor(config);
  let totalRendered = 0;
  let html = "";

  for (const cfg of categories) {
    const items = groups.get(cfg.key);
    if (!items || items.length === 0) continue;

    const headingId = `${optionIdPrefix}-group-${cfg.key}`;
    html += `<div class="search-panel-group" role="group" aria-labelledby="${escapeHtml(headingId)}">`;
    html += `<div class="search-panel-group-header" id="${escapeHtml(headingId)}" role="presentation">${escapeHtml(cfg.label)}</div>`;
    html += `<div class="search-panel-group-items" role="presentation">`;

    for (const item of items) {
      const idx = totalRendered++;
      const isFirst = idx === 0;
      const optionId = `${optionIdPrefix}-option-${idx}`;
      const subtitle = formatSubtitle(item, config);
      const iconHtml = renderItemIcon(
        item,
        classImageMap,
        sphereIconTemplates,
        config,
      );
      const sysId = resolveSystemId(item.system, item.url, config);
      const dataSys = sysId ? ` data-system="${escapeHtml(sysId)}"` : "";
      const badges = renderBadges(item);

      html += `
        <a id="${escapeHtml(optionId)}" href="${escapeHtml(sanitizeHref(item.url))}" class="search-panel-item ${isFirst ? "is-selected" : ""}" role="option" data-idx="${idx}" aria-selected="${isFirst ? "true" : "false"}"${dataSys}>
          ${iconHtml}
          <div class="search-panel-item-text">
            <span class="search-panel-item-title">${escapeHtml(item.title)}</span>
            <div class="search-panel-item-sub-row">
              <span class="search-panel-item-sub">${escapeHtml(subtitle)}</span>
              ${badges}
            </div>
          </div>
        </a>
      `;
    }

    html += `</div></div>`;
  }

  if (totalRendered === 0) {
    html = `
      <div class="search-panel-empty" role="status">No results found for "${escapeHtml(query)}"</div>
      <div class="search-panel-footer" role="presentation" style="flex-wrap:wrap;gap:6px 12px">
        <span class="search-panel-see-all-spacer"></span>
        <div class="search-panel-hints" style="flex-wrap:wrap;gap:4px 10px">
          <span class="search-panel-hint">esc close</span>
          <span class="search-panel-hint">/ to focus</span>
        </div>
      </div>
    `;
    return { html, totalRendered: 0 };
  }

  const seeAllLink =
    totalResultsCount > totalRendered
      ? `<a href="${url(`/search/?q=${encodeURIComponent(query)}`)}" class="search-panel-see-all">See all ${totalResultsCount} results →</a>`
      : `<span class="search-panel-see-all-spacer"></span>`;

  html += `
    <div class="search-panel-footer" role="presentation" style="flex-wrap:wrap;gap:6px 12px">
      ${seeAllLink}
      <div class="search-panel-hints" style="flex-wrap:wrap;gap:4px 10px">
        <span class="search-panel-hint">↑ ↓ navigate</span>
        <span class="search-panel-hint">↵ open</span>
        <span class="search-panel-hint">esc close</span>
        <span class="search-panel-hint">/ to focus</span>
      </div>
    </div>
  `;

  return { html, totalRendered };
}

function toRecentSearchItem(
  item: RecentPageItem,
  config: SearchClientConfig,
): HeaderSearchItem {
  const sysLabel = item.system
    ? ownGet(config.systems, item.system)?.label
    : undefined;
  return {
    url: item.path,
    title: item.title,
    type: item.kind || detectEntryType(undefined, item.path, config),
    system: sysLabel ?? item.system,
  };
}

function formatRecentSubtitle(
  item: RecentPageItem,
  searchItem: HeaderSearchItem,
  config: SearchClientConfig,
): string {
  if (item.kind === "system") {
    return (
      (item.system && ownGet(config.systems, item.system)?.label) || "System"
    );
  }
  if (item.kind === "hub") return "Index";
  if (item.kind === "tag") return "Tag";
  if (
    item.kind &&
    ![
      "sphere",
      "talent",
      "feat",
      "class",
      "archetype",
      "class-trait",
      "article",
      "magic-item",
    ].includes(item.kind)
  ) {
    const label = formatRecentKindLabel(item.kind, config);
    const sysLabel = item.system && ownGet(config.systems, item.system)?.label;
    return sysLabel ? `${sysLabel} · ${label}` : label;
  }
  return formatSubtitle(searchItem, config);
}

/**
 * Renders the empty-query "Pinned & Recent" quick-jump section inside the
 * quick-search dropdown with pin/unpin toggles and a Clear button.
 */
export function renderRecentResultsPanel(
  items: readonly RecentPageItem[],
  classImageMap: Record<string, string>,
  sphereIconTemplates: Record<string, string> = {},
  optionIdPrefix = "qs",
  config: SearchClientConfig = getSearchClientConfig(),
): { html: string; totalRendered: number } {
  if (items.length === 0) return { html: "", totalRendered: 0 };

  const headingId = `${optionIdPrefix}-recent-heading`;
  let html = `<div class="search-panel-group search-panel-recent-group" role="group" aria-labelledby="${escapeHtml(headingId)}">`;
  html += `<div class="search-panel-group-header search-panel-recent-header" id="${escapeHtml(headingId)}" role="presentation">`;
  html += `<span class="search-panel-recent-heading-text">Pinned &amp; Recent</span>`;
  html += `<button type="button" class="search-panel-clear-btn" data-recent-clear aria-label="Clear recent and pinned pages">Clear</button>`;
  html += `</div>`;
  html += `<div class="search-panel-group-items" role="presentation">`;

  items.forEach((item, idx) => {
    const optionId = `${optionIdPrefix}-recent-${idx}`;
    const searchItem = toRecentSearchItem(item, config);
    const subtitle = formatRecentSubtitle(item, searchItem, config);
    const iconHtml = renderItemIcon(
      searchItem,
      classImageMap,
      sphereIconTemplates,
      config,
    );
    const sysId = resolveSystemId(searchItem.system, item.path, config);
    const dataSys = sysId ? ` data-system="${escapeHtml(sysId)}"` : "";
    const pinLabel = item.pinned ? `Unpin ${item.title}` : `Pin ${item.title}`;
    const pinnedBadge = item.pinned
      ? `<span class="search-badge search-badge--pinned">Pinned</span>`
      : "";

    const safePath = escapeHtml(sanitizeHref(item.path));
    html += `
      <div class="search-panel-recent-row"${dataSys}>
        <a id="${escapeHtml(optionId)}" href="${safePath}" class="search-panel-item search-panel-recent-link" role="option" data-idx="${idx}" aria-selected="false"${dataSys}>
          ${iconHtml}
          <div class="search-panel-item-text">
            <span class="search-panel-item-title">${escapeHtml(item.title)}</span>
            <div class="search-panel-item-sub-row">
              <span class="search-panel-item-sub">${escapeHtml(subtitle)}</span>
              ${pinnedBadge}
            </div>
          </div>
        </a>
        <button
          type="button"
          class="search-panel-pin-btn${item.pinned ? " is-pinned" : ""}"
          data-recent-pin="${escapeHtml(item.path)}"
          aria-pressed="${item.pinned ? "true" : "false"}"
          aria-label="${escapeHtml(pinLabel)}"
          title="${item.pinned ? "Unpin page" : "Pin page"}"
        >
          <svg class="search-panel-pin-icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><use href="#ui-pin"/></svg>
        </button>
      </div>
    `;
  });

  html += `</div></div>`;
  html += `
    <div class="search-panel-footer" role="presentation">
      <span class="search-panel-see-all-spacer"></span>
      <div class="search-panel-hints">
        <span class="search-panel-hint">↑ ↓ navigate</span>
        <span class="search-panel-hint">↵ open</span>
        <span class="search-panel-hint">esc close</span>
      </div>
    </div>
  `;

  return { html, totalRendered: items.length };
}

export interface DecodedQuickManifestEntry {
  url: string;
  title: string;
  system: string;
  type: string;
  sphere?: string;
  provenance?: string;
  subtitle?: string;
  tags?: string;
  icon?: string;
}

function decodeQuickManifestTuple(
  tuple: readonly unknown[],
  table: readonly string[],
): DecodedQuickManifestEntry {
  const title = typeof tuple[0] === "string" ? tuple[0] : "";
  const slugOrUrl = tuple[1];
  const pfxIdx = typeof tuple[2] === "number" ? tuple[2] : -1;
  const sysIdx = typeof tuple[3] === "number" ? tuple[3] : -1;
  const typeIdx = typeof tuple[4] === "number" ? tuple[4] : -1;
  const strAt = (pos: number): string | undefined => {
    const idx = tuple[pos];
    return typeof idx === "number" && idx >= 0 ? table[idx] : undefined;
  };
  const pfx = pfxIdx >= 0 ? (table[pfxIdx] ?? "") : "";
  const slug =
    slugOrUrl === 0 ? slugifyManifestTitle(title) : String(slugOrUrl ?? "");
  const entry: DecodedQuickManifestEntry = {
    url: pfxIdx >= 0 ? `${pfx}${slug}/` : slug,
    title,
    system: sysIdx >= 0 ? (table[sysIdx] ?? "") : "",
    type: typeIdx >= 0 ? (table[typeIdx] ?? "") : "",
  };
  const sphere = strAt(5);
  const provenance = strAt(6);
  const subtitle = strAt(7);
  const tags = strAt(8);
  const icon = strAt(9);
  if (sphere) entry.sphere = sphere;
  if (provenance) entry.provenance = provenance;
  if (subtitle) entry.subtitle = subtitle;
  if (tags) entry.tags = tags;
  if (icon) entry.icon = icon;
  return entry;
}

/**
 * Decode quick-manifest entries from either the v2 packed tuple + string-table
 * payload (`{ v: 2, s, entries }`) or legacy object-entry arrays.
 *
 * @public
 */
export function decodeQuickManifestEntries(
  payload: unknown,
): DecodedQuickManifestEntry[] {
  if (!payload || typeof payload !== "object") return [];
  const typed = payload as {
    v?: unknown;
    s?: unknown;
    entries?: unknown;
  };
  if (!Array.isArray(typed.entries)) return [];
  if (typed.v === 2 && Array.isArray(typed.s)) {
    const table = typed.s as string[];
    return typed.entries.map((row) =>
      Array.isArray(row)
        ? decodeQuickManifestTuple(row, table)
        : (row as DecodedQuickManifestEntry),
    );
  }
  return typed.entries as DecodedQuickManifestEntry[];
}
