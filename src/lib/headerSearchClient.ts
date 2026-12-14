// src/lib/headerSearchClient.ts
// Header search bar and quick-search panel client logic.

import { SYSTEMS } from "@/config/site";
import { escapeHtml } from "@/lib/html";
import { getSphereSubtitle } from "@/lib/searchData";
import { url } from "@/lib/url";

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

const CATEGORY_CONFIG: Array<{ key: string; label: string; max: number }> = [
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

const TIER_LABELS: Record<string, string> = {
  base: "Base Ability",
  basic: "Basic",
  advanced: "Advanced",
};

function formatTierLabel(tier: string): string {
  const lower = tier.trim().toLowerCase();
  return TIER_LABELS[lower] ?? tier;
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

function isKnownSystem(seg?: string): boolean {
  return Boolean(seg && Object.hasOwn(SYSTEMS, seg));
}

function extractSlug(itemUrl: string): string {
  const parts = itemUrl.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

function extractSphere(itemUrl: string, metaSphere?: string): string {
  if (metaSphere) return metaSphere;
  const parts = relativeUrlSegments(itemUrl);
  if (parts.length >= 3 && isKnownSystem(parts[0])) {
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

// fallow-ignore-next-line complexity
export function detectEntryType(rawType?: string, itemUrl?: string): string {
  const type = (rawType || "")
    .replace(/^type:/, "")
    .trim()
    .toLowerCase();
  if (type) return type;
  const targetUrl = itemUrl || "";
  if (targetUrl.includes("/magic-items/")) return "magic-item";
  if (targetUrl.includes("/classes/") && targetUrl.includes("/traits/"))
    return "class-trait";
  const parts = relativeUrlSegments(targetUrl);
  if (targetUrl.includes("/classes/") && parts.length >= 4) return "archetype";
  if (targetUrl.includes("/classes/")) return "class";
  if (targetUrl.includes("/feats/")) return "feat";
  if (targetUrl.includes("/articles/")) return "article";
  if (parts.length === 2 && isKnownSystem(parts[0])) return "sphere";
  if (parts.length === 3 && isKnownSystem(parts[0])) return "talent";
  return "other";
}

function formatMagicItemSubtitle({
  subtitle,
  system,
}: HeaderSearchItem): string {
  if (subtitle) return [subtitle, system].filter(Boolean).join(" · ");
  return system ? `${system} · Magic Item` : "Magic Item";
}

// fallow-ignore-next-line complexity
export function formatSubtitle(item: HeaderSearchItem): string {
  const { type, system, sphere, url: itemUrl } = item;

  if (type === "sphere") {
    return getSphereSubtitle(system);
  }

  if (type === "talent" || type === "feat") {
    const parent = extractSphere(itemUrl, sphere);
    if (parent) return `${parent} · ${type}`;
    if (system) return `${system} · ${type}`;
    return type === "talent" ? "Talent" : "Feat";
  }

  if (type === "class") {
    const sub = item.subtitle;
    if (sub) return `Class · ${sub}`;
    return system ? `Class · ${system}` : "Class";
  }

  if (type === "archetype" || type === "class-trait") {
    const cls = extractClassName(itemUrl);
    const label = type === "archetype" ? "Archetype" : "Trait";
    return cls ? `${label} · ${cls}` : label;
  }

  if (type === "article") {
    return system ? `Article · ${system}` : "Article";
  }

  if (type === "magic-item") return formatMagicItemSubtitle(item);

  return system ? `${system} · ${type}` : type;
}

// fallow-ignore-next-line complexity
export function scoreSearchItem(item: HeaderSearchItem, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const title = (item.title || "").toLowerCase();
  const sphere = (item.sphere || "").toLowerCase();
  const subtitle = (item.subtitle || "").toLowerCase();
  const type = item.type;

  let score = 0;

  // Title matching
  if (title === q) {
    score += 1000;
  } else if (title.startsWith(q)) {
    score += 600;
  } else if (
    title.includes(` ${q}`) ||
    title.includes(`(${q}`) ||
    title.includes(`- ${q}`)
  ) {
    score += 400;
  } else if (title.includes(q)) {
    score += 200;
  }

  // Primary entity boosts when matching query prefix
  if (type === "sphere" && (title === q || title.startsWith(q))) {
    score += 800;
  }

  // Associated sphere items (talents/feats in matched sphere)
  if (sphere && (sphere === q || sphere.startsWith(q))) {
    score += 350;
  }

  // Class subtitle association (e.g. "Alteration specialist")
  if (type === "class") {
    if (title.startsWith(q)) score += 500;
    else if (subtitle.toLowerCase().includes(q)) score += 450;
  }

  // Tag matches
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
): Map<string, HeaderSearchItem[]> {
  const groups = new Map<string, HeaderSearchItem[]>();
  for (const cfg of CATEGORY_CONFIG) {
    groups.set(cfg.key, []);
  }

  const sortedItems = query
    ? [...items].sort(
        (a, b) => scoreSearchItem(b, query) - scoreSearchItem(a, query),
      )
    : items;

  for (const item of sortedItems) {
    const key = CATEGORY_CONFIG.some((c) => c.key === item.type)
      ? item.type
      : "other";
    const cfg = CATEGORY_CONFIG.find((c) => c.key === key);
    const list = groups.get(key) ?? [];
    if (!cfg || list.length < cfg.max) {
      list.push(item);
      groups.set(key, list);
    }
  }

  return groups;
}

function extractSphereSlug(itemUrl: string, itemSphere?: string): string {
  if (itemSphere) {
    return itemSphere
      .toLowerCase()
      .trim()
      .replace(/[\s_]+/g, "-");
  }
  const relParts = relativeUrlSegments(itemUrl);
  if (
    relParts.length >= 3 &&
    isKnownSystem(relParts[0]) &&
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
  if (Object.hasOwn(templates, rawKey)) return rawKey;
  const canonical = rawKey.replace(/-sop(?:-\d+)?$/, "");
  return Object.hasOwn(templates, canonical) ? canonical : null;
}

function resolveSphereIcon(
  item: HeaderSearchItem,
  templates: Record<string, string>,
): string | null {
  if (item.type === "sphere") {
    const icon = (item.icon || extractSlug(item.url))
      .toLowerCase()
      .trim()
      .replace(/[\s_]+/g, "-");
    const matched = lookupSphereTemplate(icon, templates);
    if (matched) return matched;
  }
  const sphereSlug = extractSphereSlug(item.url, item.sphere);
  return lookupSphereTemplate(sphereSlug, templates);
}

function resolveSystemId(rawSystem?: string, itemUrl?: string): string {
  if (rawSystem) {
    const s = rawSystem.toLowerCase();
    const match = Object.entries(SYSTEMS).find(
      ([id, cfg]) => s.includes(id) || s.includes(cfg.cssKey),
    );
    if (match) return match[0];
  }
  if (itemUrl) {
    const relParts = relativeUrlSegments(itemUrl);
    if (isKnownSystem(relParts[0])) {
      return relParts[0];
    }
  }
  return "";
}

function resolveSystemLogo(item: HeaderSearchItem): string {
  const sys = resolveSystemId(item.system, item.url);
  return sys ? `system-${sys}` : "system-wiki";
}

// fallow-ignore-next-line complexity
function renderItemIcon(
  item: HeaderSearchItem,
  classImageMap: Record<string, string>,
  sphereIconTemplates: Record<string, string>,
): string {
  const sphereIcon = resolveSphereIcon(item, sphereIconTemplates);
  if (sphereIcon) {
    return `<span class="search-panel-icon-wrap">${sphereIconTemplates[sphereIcon]}</span>`;
  }

  const slug = extractSlug(item.url);
  if (item.type === "class") {
    const imgSrc = classImageMap[slug];
    if (imgSrc) {
      return `<span class="search-panel-icon-wrap"><img src="${escapeHtml(imgSrc)}" class="search-panel-class-img" alt="" width="32" height="32" loading="lazy" /></span>`;
    }
  }

  const systemLogo = resolveSystemLogo(item);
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

// fallow-ignore-next-line complexity
export function renderResultsPanel(
  groups: Map<string, HeaderSearchItem[]>,
  classImageMap: Record<string, string>,
  query: string,
  totalResultsCount = 0,
  sphereIconTemplates: Record<string, string> = {},
  optionIdPrefix = "qs",
): { html: string; totalRendered: number } {
  let totalRendered = 0;
  let html = "";

  for (const cfg of CATEGORY_CONFIG) {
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
      const subtitle = formatSubtitle(item);
      const iconHtml = renderItemIcon(item, classImageMap, sphereIconTemplates);
      const sysId = resolveSystemId(item.system, item.url);
      const dataSys = sysId ? ` data-system="${escapeHtml(sysId)}"` : "";
      const badges = renderBadges(item);

      html += `
        <a id="${escapeHtml(optionId)}" href="${escapeHtml(item.url)}" class="search-panel-item ${isFirst ? "is-selected" : ""}" role="option" data-idx="${idx}" aria-selected="${isFirst ? "true" : "false"}"${dataSys}>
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
