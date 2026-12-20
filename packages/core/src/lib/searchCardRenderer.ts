// Canonical EntryCard-compatible renderer for dynamically loaded /search/
// cards (searchClient.ts). Mirrors EntryCard.astro (collapsible, closed by
// default) so SSR <EntryCard> and client-rendered cards share identical DOM
// and CSS with zero layout shift.

import { ownGet } from "./asyncState";
import { escapeHtml } from "./html";
import { sanitizeHref, sanitizePagefindExcerptHtml } from "./safeDom";
import { slugifyManifestTitle } from "./searchManifestDecoder";

export interface SearchCardSystemMeta {
  readonly key: string;
  readonly label: string;
  readonly cssKey: string;
}

interface SearchCardInput {
  readonly url: string;
  readonly title: string;
  readonly system: string;
  readonly type: string;
  readonly sphere?: string;
  readonly book?: string;
  readonly tier?: string;
  readonly tags?: string;
  readonly summary?: string;
  readonly excerptHtml?: string;
  readonly cardIndex?: number;
}

export interface SearchCardRenderContext {
  readonly systemMetaByLabel: Readonly<Record<string, SearchCardSystemMeta>>;
  readonly kindLabels: Readonly<Record<string, string>>;
  readonly hasTag: (tagId: string) => boolean;
  readonly resolveTagHtml: (tagId: string, fallbackLabel?: string) => string;
}

export function parseSearchTags(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Compute the ordered tag list shown inside a search result EntryCard:
 * system tag (e.g. `power`), entry kind (`talent`/`feat`/…), sphere identity
 * tag (`alteration-sphere`), tier (`basic`/`advanced`/`base`), and entry tags.
 */
export function buildSearchCardTagIds(
  input: Pick<SearchCardInput, "system" | "type" | "sphere" | "tier" | "tags">,
  ctx: Pick<SearchCardRenderContext, "systemMetaByLabel" | "hasTag">,
): string[] {
  const out: string[] = [];
  const pushUnique = (id: string) => {
    if (id && !out.includes(id)) out.push(id);
  };

  const sysEntry = ownGet(ctx.systemMetaByLabel, input.system);
  if (sysEntry && ctx.hasTag(sysEntry.key)) {
    pushUnique(sysEntry.key);
  }

  const parsedTags = parseSearchTags(input.tags);
  if (input.type) pushUnique(input.type);

  const tier = (input.tier ?? "").trim();
  if (tier) pushUnique(tier);

  if (input.sphere && input.type !== "sphere") {
    const sphereTagId = `${slugifyManifestTitle(input.sphere)}-sphere`;
    if (ctx.hasTag(sphereTagId)) {
      pushUnique(sphereTagId);
    }
  }

  for (const tag of parsedTags) {
    pushUnique(tag);
  }
  return out;
}

function renderTagBadgeList(
  tagIds: readonly string[],
  ctx: Pick<SearchCardRenderContext, "kindLabels" | "resolveTagHtml">,
): string {
  if (tagIds.length === 0) return "";
  const badges = tagIds
    .map((tagId) => {
      const fallbackLabel = ownGet(ctx.kindLabels, tagId);
      return ctx.resolveTagHtml(tagId, fallbackLabel);
    })
    .join("");
  return `<div class="talent-header-bottom">${badges}</div>`;
}

function sanitizeExcerptHtmlSafe(rawHtml: string): string {
  if (typeof DOMParser !== "undefined" && typeof document !== "undefined") {
    return sanitizePagefindExcerptHtml(rawHtml);
  }
  // Zero-DOM strict fallback (Node SSR / unit tests): allow only balanced bare <mark> tags.
  const escaped = escapeHtml(rawHtml);
  let depth = 0;
  return escaped.replace(/&lt;(\/?mark)&gt;/gi, (_match, tag: string) => {
    if (tag.toLowerCase() === "mark") {
      depth += 1;
      return "<mark>";
    }
    if (depth > 0) {
      depth -= 1;
      return "</mark>";
    }
    return "";
  });
}

function renderPreviewSpan(input: SearchCardInput): string {
  if (input.excerptHtml) {
    const safeExcerpt = sanitizeExcerptHtmlSafe(input.excerptHtml);
    return `<span class="entry-card-preview" data-pagefind-ignore>${safeExcerpt}</span>`;
  }
  if (input.summary) {
    return `<span class="entry-card-preview" data-pagefind-ignore>${escapeHtml(input.summary)}</span>`;
  }
  return "";
}

/**
 * Render a collapsible EntryCard-compatible search result card.
 * Mirrors EntryCard.astro on main: the title is a direct link (`a.talent-name`),
 * the chevron button (`button.entry-card-toggle`) stretches across the summary
 * header via `::after` to toggle in-place lazy expansion, and tags remain
 * clickable above the toggle overlay.
 */
export function renderSearchCard(
  input: SearchCardInput,
  ctx: SearchCardRenderContext,
): string {
  const title = input.title || "Untitled";
  const system = input.system ?? "";
  const sysEntry = ownGet(ctx.systemMetaByLabel, system);
  const sysClass = sysEntry?.cssKey ? ` ${escapeHtml(sysEntry.cssKey)}` : "";

  const book = (input.book ?? "").trim();
  const sourceHtml = book
    ? `<span class="talent-source">${escapeHtml(book)}</span>`
    : "";

  const tagIds = buildSearchCardTagIds(input, ctx);
  const tagsHtml = renderTagBadgeList(tagIds, ctx);
  const previewHtml = renderPreviewSpan(input);

  const safeHref = escapeHtml(sanitizeHref(input.url));
  const safeTitle = escapeHtml(title);
  const bodyId =
    input.cardIndex !== undefined ? `sp-card-${input.cardIndex}-body` : "";
  const controlsAttr = bodyId ? ` aria-controls="${bodyId}"` : "";
  const bodyIdAttr = bodyId ? ` id="${bodyId}"` : "";

  return `<div class="entry-card-block accent-card entry-card--collapsible sp-result${sysClass}" data-entry-card="" data-open="false" data-entry-href="${safeHref}" data-entry-name="${safeTitle}"><div class="talent-header entry-card-summary"><div class="entry-header-main"><div class="talent-header-top"><h2 class="entry-card-heading"><a href="${safeHref}" class="talent-name" data-astro-prefetch="hover">${safeTitle}</a></h2></div>${tagsHtml}</div>${sourceHtml}<button type="button" class="entry-card-toggle" aria-expanded="false"${controlsAttr} aria-label="Toggle ${safeTitle}"><span class="entry-chevron" aria-hidden="true"></span></button></div>${previewHtml}<div class="entry-card-body"${bodyIdAttr} hidden="until-found"></div></div>`;
}

/** Canonical EntryCard footer rendered below expanded search result bodies. */
export function renderExpandedCardFooter(href: string, name: string): string {
  const safeHref = escapeHtml(sanitizeHref(href));
  const safeName = escapeHtml(name);
  return `<div class="entry-card-footer"><a href="${safeHref}" class="entry-detail-link" data-astro-prefetch="hover"><span>Open full page</span><span class="entry-detail-arrow" aria-hidden="true">&rarr;</span></a><div class="entry-card-footer-actions"><button type="button" class="entry-copy-btn" data-sp-copy-link="${safeHref}" data-sp-copy-name="${safeName}" aria-label="Copy link to ${safeName}" title="Copy link"><svg class="entry-action-icon" aria-hidden="true"><use href="#ui-link" /></svg><span class="entry-copy-label">Copy link</span></button><button type="button" class="entry-copy-btn" data-sp-copy-text="" data-sp-copy-name="${safeName}" aria-label="Copy text of ${safeName}" title="Copy text"><svg class="entry-action-icon" aria-hidden="true"><use href="#ui-copy" /></svg><span class="entry-copy-label">Copy text</span></button></div></div>`;
}
