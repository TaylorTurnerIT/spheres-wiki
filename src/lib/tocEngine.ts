/**
 * Shared TOC scroll-spy engine.
 *
 * Both sidebar TOC presentations (`TableOfContents.astro` grouped rail and
 * `ArticleTOC.astro` nested article tree) speak the same DOM contract —
 * `[data-toc-section]` categories containing `[data-toc-item]` sub-links —
 * and previously each carried its own copy of this logic. This module is the
 * single implementation; presentation-specific behavior (accordion animation,
 * sidebar auto-scroll) is supplied via hooks.
 */

/**
 * Fire on `document` after page content or TOC entries are replaced, so the
 * sidebar rebuilds its engine against the new elements.
 */
export const TOC_REFRESH_EVENT = "spheres:toc-refresh";

const PRIORITY_CLASSES = [
  "talent-entry",
  "entry-card-block",
  "base-ability-block",
  "class-feature-block",
  "archetype-feature-block",
  "article-section",
  "wiki-note",
  "section-heading-text",
  "page-title",
  "class-traits-section",
  "equipment-section",
];

function hasPriorityClass(el: Element): boolean {
  return PRIORITY_CLASSES.some((cls) => el.classList.contains(cls));
}

function getElementByIdFallback(id: string): HTMLElement | null {
  try {
    return document.getElementById(id);
  } catch {
    return null;
  }
}

function buildIdTargetMap(): Map<string, HTMLElement> {
  const map = new Map<string, HTMLElement>();
  for (const el of document.querySelectorAll<HTMLElement>("[id]")) {
    const id = el.id;
    if (!id) continue;
    const existing = map.get(id);
    if (!existing || (!hasPriorityClass(existing) && hasPriorityClass(el))) {
      map.set(id, el);
    }
  }
  return map;
}

function resolveTarget(
  id: string | undefined,
  targetMap: Map<string, HTMLElement>,
): HTMLElement | null {
  if (!id) return null;
  return targetMap.get(id) ?? getElementByIdFallback(id);
}

interface SubLinkEntry {
  link: HTMLAnchorElement;
  target: HTMLElement;
}

interface HeadingEntry {
  cat: HTMLElement;
  heading: HTMLElement;
  subItems: SubLinkEntry[];
}

function resolveSubItems(
  cat: HTMLElement,
  targetMap: Map<string, HTMLElement>,
): SubLinkEntry[] {
  const items: SubLinkEntry[] = [];
  for (const link of cat.querySelectorAll<HTMLAnchorElement>(
    "[data-toc-item]",
  )) {
    const target = resolveTarget(link.dataset.tocItem, targetMap);
    if (target) items.push({ link, target });
  }
  return items;
}

function resolveHeadings(
  categories: HTMLElement[],
  targetMap: Map<string, HTMLElement>,
): HeadingEntry[] {
  return categories
    .map((cat) => ({
      cat,
      heading: resolveTarget(cat.dataset.tocSection, targetMap),
      subItems: resolveSubItems(cat, targetMap),
    }))
    .filter((s): s is HeadingEntry => s.heading !== null);
}

const COLLAPSED_OR_HIDDEN_SELECTOR =
  '[hidden], [hidden="until-found"], [aria-hidden="true"]';

function isTargetHiddenOrCollapsed(el: HTMLElement): boolean {
  return el.hidden || el.closest(COLLAPSED_OR_HIDDEN_SELECTOR) !== null;
}

function findCurrentSection(
  headings: HeadingEntry[],
  threshold: number,
): HTMLElement | null {
  let firstVisible: HTMLElement | null = null;
  let current: HTMLElement | null = null;
  for (const { cat, heading } of headings) {
    if (cat.hidden || isTargetHiddenOrCollapsed(heading)) continue;
    if (!firstVisible) firstVisible = cat;
    if (heading.getBoundingClientRect().top <= threshold) {
      current = cat;
    }
  }
  return current ?? firstVisible;
}

function isSubLinkInViewport(el: HTMLElement, threshold: number): boolean {
  if (isTargetHiddenOrCollapsed(el)) return false;
  const rect = el.getBoundingClientRect();
  return rect.height > 0 && rect.top <= threshold;
}

function findCurrentSubLink(
  subItems: SubLinkEntry[],
  threshold: number,
): HTMLAnchorElement | null {
  let active: HTMLAnchorElement | null = null;
  for (const { link, target } of subItems) {
    if (
      !isTargetHiddenOrCollapsed(link) &&
      isSubLinkInViewport(target, threshold)
    ) {
      active = link;
    }
  }
  return active;
}

function isNavHidden(nav: HTMLElement): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.getComputedStyle !== "function"
  ) {
    return false;
  }
  return window.getComputedStyle(nav).display === "none";
}

export interface TocEngineOptions {
  nav: HTMLElement;
  /** Applies the active-section state. Default: toggle `is-active` on categories. */
  applyActive?: (categories: HTMLElement[], active: HTMLElement | null) => void;
  /** Called after every state application (active section + sub-link resolved). */
  onChange?: (
    active: HTMLElement | null,
    activeSub: HTMLAnchorElement | null,
  ) => void;
}

export interface TocEngine {
  recalc: () => void;
  stop: () => void;
}

function defaultApplyActive(
  categories: HTMLElement[],
  active: HTMLElement | null,
) {
  for (const cat of categories) {
    cat.classList.toggle("is-active", cat === active);
  }
}

export function createTocEngine(opts: TocEngineOptions): TocEngine | null {
  const { nav, applyActive = defaultApplyActive, onChange } = opts;
  const categories = [
    ...nav.querySelectorAll<HTMLElement>("[data-toc-section]"),
  ];
  if (categories.length === 0) return null;
  const targetMap = buildIdTargetMap();
  const headings = resolveHeadings(categories, targetMap);
  if (headings.length === 0) return null;

  const allSubLinks = [
    ...nav.querySelectorAll<HTMLAnchorElement>("[data-toc-item]"),
  ];
  const allSubItems = headings.flatMap((h) => h.subItems);

  function recalc() {
    if (isNavHidden(nav)) return;
    const vh = window.innerHeight;
    const active = findCurrentSection(headings, vh * 0.25);
    const activeSub = findCurrentSubLink(allSubItems, vh * 0.15);
    applyActive(categories, active);
    for (const link of allSubLinks)
      link.classList.toggle("is-current", link === activeSub);
    onChange?.(active, activeSub);
  }

  const observer = new IntersectionObserver(recalc, {
    rootMargin: "-5% 0px -5% 0px",
    threshold: [0, 1],
  });
  for (const { heading } of headings) observer.observe(heading);

  let rafPending = false;
  let rafId: number | null = null;
  const scrollHandler = () => {
    if (rafPending) return;
    rafPending = true;
    rafId = requestAnimationFrame(() => {
      recalc();
      rafPending = false;
      rafId = null;
    });
  };
  window.addEventListener("scroll", scrollHandler, { passive: true });
  window.addEventListener("resize", scrollHandler, { passive: true });
  recalc();

  return {
    recalc,
    stop() {
      observer.disconnect();
      window.removeEventListener("scroll", scrollHandler);
      window.removeEventListener("resize", scrollHandler);
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafPending = false;
      rafId = null;
    },
  };
}
