// Client controller for the compact Recent & Pinned Quick-Jump strip
// rendered below search bars on Home and /search/.

import {
  getSearchClientConfig,
  resolveSearchClientConfig,
  type SearchClientConfig,
} from "@/core/contracts/searchRegistry";
import { escapeHtml } from "@/core/lib/html";
import {
  clearRecentInStorage,
  formatRecentKindLabel,
  getMaxVisibleRecentPages,
  getVisibleRecentPages,
  RECENT_PAGES_CHANGED_EVENT,
  type RecentPageItem,
  readRecentPages,
} from "@/core/lib/recentPages";

function renderRecentJumpStripHtml(
  items: readonly RecentPageItem[],
  config: SearchClientConfig = getSearchClientConfig(),
): string {
  if (items.length === 0) return "";
  const chips = items
    .map((item) => {
      const dataSys = item.system
        ? ` data-system="${escapeHtml(item.system)}"`
        : "";
      const cssClass = item.cssKey ? ` ${escapeHtml(item.cssKey)}` : "";
      const kindLabel = formatRecentKindLabel(item.kind, config);
      const pinIcon = item.pinned
        ? `<svg class="recent-jump-pin" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><use href="#ui-pin"/></svg>`
        : "";
      const kindSpan = kindLabel
        ? `<span class="recent-jump-kind">${escapeHtml(kindLabel)}</span>`
        : "";
      const ariaParts = [
        item.title,
        item.pinned ? "Pinned" : "",
        kindLabel,
      ].filter(Boolean);
      return `<a href="${escapeHtml(item.path)}" class="recent-jump-chip${cssClass}"${dataSys} aria-label="${escapeHtml(ariaParts.join(" · "))}" data-astro-prefetch="hover">${pinIcon}<span class="recent-jump-title">${escapeHtml(item.title)}</span>${kindSpan}</a>`;
    })
    .join("");

  return `<div class="recent-jump-head"><span class="recent-jump-label eyebrow">Quick Jump</span><button type="button" class="recent-jump-clear-btn" data-recent-jump-clear aria-label="Clear quick jump history" data-tooltip="Clear quick jump history"><svg class="recent-jump-clear-icon" width="14" height="14" viewBox="0 0 512 512" aria-hidden="true"><use href="#ui-broom"/></svg></button></div><div class="recent-jump-list">${chips}</div>`;
}

export function syncRecentJumpStrip(
  container: HTMLElement,
  config?: SearchClientConfig,
  viewportWidth: number = typeof window !== "undefined"
    ? window.innerWidth
    : 1280,
): void {
  const resolvedConfig = config ?? resolveSearchClientConfig(container);
  const visible = getVisibleRecentPages(readRecentPages(), viewportWidth);
  if (visible.length === 0) {
    container.innerHTML = "";
    container.hidden = true;
    return;
  }
  container.innerHTML = renderRecentJumpStripHtml(visible, resolvedConfig);
  container.hidden = false;
}

export function attachRecentJumpStrip(
  container: HTMLElement,
  signal: AbortSignal,
  config?: SearchClientConfig,
): void {
  const render = () => syncRecentJumpStrip(container, config);
  let activeLimit = getMaxVisibleRecentPages(
    typeof window !== "undefined" ? window.innerWidth : 1280,
  );

  render();

  container.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const clearBtn = target.closest<HTMLButtonElement>(
        "[data-recent-jump-clear]",
      );
      if (!clearBtn) return;
      clearRecentInStorage();
    },
    { signal },
  );

  document.addEventListener(RECENT_PAGES_CHANGED_EVENT, render, { signal });
  window.addEventListener(
    "resize",
    () => {
      const nextLimit = getMaxVisibleRecentPages(window.innerWidth);
      if (nextLimit !== activeLimit) {
        activeLimit = nextLimit;
        render();
      }
    },
    { signal, passive: true },
  );
}
