// Client controller for the compact Recent & Pinned Quick-Jump strip
// rendered below search bars on Home and /search/.

import {
  getSearchClientConfig,
  resolveSearchClientConfig,
  type SearchClientConfig,
} from "../contracts/searchRegistry";
import { escapeHtml } from "./html";
import { readStoredShowRecentHistory } from "./preferencesUi";
import {
  clearRecentInStorage,
  formatRecentKindLabel,
  getMaxVisibleRecentPages,
  getVisibleRecentPages,
  RECENT_PAGES_CHANGED_EVENT,
  type RecentPageItem,
  readRecentPages,
} from "./recentPages";

const FADE_FALLBACK_MS = 350;
const HERO_DEFAULT_MAX_WIDTH = 620;

interface StripTransitionState {
  rafOuter?: number;
  rafInner?: number;
  hideTimer?: ReturnType<typeof setTimeout>;
  onHideEnd?: (event: TransitionEvent) => void;
}

const stripTransitions = new WeakMap<HTMLElement, StripTransitionState>();

function cancelStripTransitions(container: HTMLElement): void {
  const state = stripTransitions.get(container);
  if (!state) return;
  if (state.rafOuter !== undefined) cancelAnimationFrame(state.rafOuter);
  if (state.rafInner !== undefined) cancelAnimationFrame(state.rafInner);
  if (state.hideTimer !== undefined) clearTimeout(state.hideTimer);
  if (state.onHideEnd) {
    container.removeEventListener("transitionend", state.onHideEnd);
  }
  stripTransitions.delete(container);
  delete container.dataset.fadingOut;
}

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function hasOpacityTransition(container: HTMLElement): boolean {
  if (prefersReducedMotion() || typeof getComputedStyle !== "function") {
    return false;
  }
  const durations = getComputedStyle(container).transitionDuration;
  if (!durations) return false;
  return durations.split(",").some((part) => {
    const val = Number.parseFloat(part);
    return Number.isFinite(val) && val > 0;
  });
}

function renderRecentJumpStripHtml(
  items: readonly RecentPageItem[],
  config: SearchClientConfig = getSearchClientConfig(),
  isHero = false,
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
      const ariaParts = [
        item.title,
        item.pinned ? "Pinned" : "",
        kindLabel,
      ].filter(Boolean);
      return `<a href="${escapeHtml(item.path)}" class="recent-jump-chip${cssClass}"${dataSys} aria-label="${escapeHtml(ariaParts.join(" · "))}" data-astro-prefetch="hover">${pinIcon}<span class="recent-jump-title">${escapeHtml(item.title)}</span></a>`;
    })
    .join("");

  const clearBtn = `<button type="button" class="recent-jump-clear-btn" data-recent-jump-clear aria-label="Clear recent pages" data-tooltip="Clear recent pages"><svg class="recent-jump-clear-icon" width="14" height="14" viewBox="0 0 512 512" aria-hidden="true"><use href="#ui-broom"/></svg></button>`;
  if (isHero) {
    return `<div class="recent-jump-header"><span class="recent-jump-label">Recent</span>${clearBtn}</div><div class="recent-jump-list">${chips}</div>`;
  }
  return `<div class="recent-jump-list">${chips}${clearBtn}</div>`;
}

function resolveHeroMaxChipsWidth(container: HTMLElement): number {
  const stripStyle = getComputedStyle(container);
  const padLeft = Number.parseFloat(stripStyle.paddingLeft) || 0;
  const padRight = Number.parseFloat(stripStyle.paddingRight) || 0;
  const searchWrap =
    container.parentElement?.querySelector<HTMLElement>(".hero-search-wrap");
  const parsedMax = Number.parseFloat(stripStyle.maxWidth);
  const fallbackMax =
    Number.isFinite(parsedMax) && parsedMax > 0
      ? parsedMax
      : HERO_DEFAULT_MAX_WIDTH;
  const capWidth = searchWrap?.clientWidth || fallbackMax;
  return capWidth - padLeft - padRight;
}

/**
 * Keeps the hero recent strip strictly within the search bar width on a single
 * row by dropping trailing chips that would overflow.
 */
export function trimOverflowingHeroChips(container: HTMLElement): void {
  if (
    !container.classList.contains("recent-jump-strip--hero") ||
    typeof getComputedStyle !== "function"
  ) {
    return;
  }
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 768px)").matches
  ) {
    return;
  }
  const list = container.querySelector<HTMLElement>(".recent-jump-list");
  if (!list) return;
  const listStyle = getComputedStyle(list);
  if (listStyle.flexWrap !== "nowrap") return;

  const chips = Array.from(
    list.querySelectorAll<HTMLElement>(".recent-jump-chip"),
  );
  if (chips.length <= 1) return;

  const maxChipsWidth = resolveHeroMaxChipsWidth(container);
  if (maxChipsWidth <= 0) return;

  const gap = Number.parseFloat(listStyle.columnGap || listStyle.gap) || 8;
  let usedWidth = 0;
  let cutoff = chips.length;
  for (let i = 0; i < chips.length; i += 1) {
    const chipWidth = chips[i].getBoundingClientRect().width;
    if (chipWidth <= 0) return;
    const nextWidth = i === 0 ? chipWidth : usedWidth + gap + chipWidth;
    if (i > 0 && nextWidth > maxChipsWidth + 0.5) {
      cutoff = i;
      break;
    }
    usedWidth = nextWidth;
  }
  for (let j = cutoff; j < chips.length; j += 1) {
    chips[j].remove();
  }
}

function hideStrip(container: HTMLElement): void {
  cancelStripTransitions(container);
  if (typeof document !== "undefined") {
    delete document.documentElement.dataset.hasRecent;
  }
  const isShown =
    !container.hidden && container.classList.contains("is-visible");
  if (!isShown || !hasOpacityTransition(container)) {
    container.classList.remove("is-visible", "is-instant");
    container.innerHTML = "";
    container.hidden = true;
    return;
  }

  container.classList.remove("is-instant");
  container.dataset.fadingOut = "true";
  container.classList.remove("is-visible");

  const finalize = () => {
    cancelStripTransitions(container);
    container.innerHTML = "";
    container.hidden = true;
  };
  const onHideEnd = (event: TransitionEvent) => {
    if (event.target === container && event.propertyName === "opacity") {
      finalize();
    }
  };
  const hideTimer = setTimeout(finalize, FADE_FALLBACK_MS);
  container.addEventListener("transitionend", onHideEnd);
  stripTransitions.set(container, { hideTimer, onHideEnd });
}

function revealStrip(
  container: HTMLElement,
  wasHidden: boolean,
  immediate = false,
): void {
  if (immediate) {
    container.classList.add("is-instant", "is-visible");
    return;
  }
  container.classList.remove("is-instant");
  if (!wasHidden && container.classList.contains("is-visible")) return;
  if (
    !hasOpacityTransition(container) ||
    typeof requestAnimationFrame !== "function"
  ) {
    container.classList.add("is-visible");
    return;
  }

  const state: StripTransitionState = {};
  state.rafOuter = requestAnimationFrame(() => {
    state.rafInner = requestAnimationFrame(() => {
      stripTransitions.delete(container);
      container.classList.add("is-visible");
    });
  });
  stripTransitions.set(container, state);
}

export interface RecentJumpStripOptions {
  /** Stamp visible synchronously without double-rAF opacity fade (cold load / View Transition swap). */
  immediate?: boolean;
}

export function syncRecentJumpStrip(
  container: HTMLElement,
  config?: SearchClientConfig,
  viewportWidth: number = typeof window !== "undefined"
    ? window.innerWidth
    : 1280,
  options: RecentJumpStripOptions = {},
): void {
  if (!readStoredShowRecentHistory()) {
    hideStrip(container);
    return;
  }
  const resolvedConfig = config ?? resolveSearchClientConfig(container);
  const visible = getVisibleRecentPages(readRecentPages(), viewportWidth);
  if (visible.length === 0) {
    hideStrip(container);
    return;
  }

  const isHero = container.classList.contains("recent-jump-strip--hero");
  const wasHidden = container.hidden || container.dataset.fadingOut === "true";
  if (typeof document !== "undefined") {
    document.documentElement.dataset.hasRecent = "true";
  }
  cancelStripTransitions(container);
  container.innerHTML = renderRecentJumpStripHtml(
    visible,
    resolvedConfig,
    isHero,
  );
  if (options.immediate) {
    container.classList.add("is-instant", "is-visible");
  }
  container.hidden = false;
  trimOverflowingHeroChips(container);
  revealStrip(container, wasHidden, Boolean(options.immediate));
}

export function attachRecentJumpStrip(
  container: HTMLElement,
  signal: AbortSignal,
  config?: SearchClientConfig,
  options: RecentJumpStripOptions = {},
): void {
  const render = (immediate = false) =>
    syncRecentJumpStrip(container, config, undefined, { immediate });
  const isHero = container.classList.contains("recent-jump-strip--hero");
  let activeLimit = getMaxVisibleRecentPages(
    typeof window !== "undefined" ? window.innerWidth : 1280,
  );
  let lastParentWidth = -1;

  render(Boolean(options.immediate));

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

  document.addEventListener(RECENT_PAGES_CHANGED_EVENT, () => render(false), {
    signal,
  });
  window.addEventListener(
    "resize",
    () => {
      const nextLimit = getMaxVisibleRecentPages(window.innerWidth);
      const nextParentWidth = container.parentElement?.clientWidth ?? 0;
      if (
        nextLimit !== activeLimit ||
        (isHero && lastParentWidth >= 0 && nextParentWidth !== lastParentWidth)
      ) {
        activeLimit = nextLimit;
        lastParentWidth = nextParentWidth;
        render(true);
      } else if (lastParentWidth < 0) {
        lastParentWidth = nextParentWidth;
      }
    },
    { signal, passive: true },
  );
  signal.addEventListener("abort", () => cancelStripTransitions(container));
}
