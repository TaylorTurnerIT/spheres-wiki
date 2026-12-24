import {
  type ContentPreferences,
  hasActivePreferenceExclusions,
  isEntryVisibleForPreferences,
  readPreferences,
} from "@/spheres/lib/contentPreferences";

function cardAnchorId(card: HTMLElement): string {
  return card.id || card.querySelector<HTMLElement>("[id]")?.id || "";
}

function pushMapItem<T>(map: Map<string, T[]>, key: string, item: T): void {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

function indexLegacySidebarLinks(doc: Document): Map<string, HTMLElement[]> {
  const map = new Map<string, HTMLElement[]>();
  doc
    .querySelectorAll<HTMLAnchorElement>(
      '.toc-sidebar a[href^="#"], .sphere-mobile-toc a[href^="#"]',
    )
    .forEach((link) => {
      const id = link.getAttribute("href")?.slice(1);
      if (!id) return;
      pushMapItem(map, id, link.closest<HTMLElement>("li") ?? link);
    });
  return map;
}

function indexMainTocLinks(doc: Document): Map<string, HTMLElement[]> {
  const map = new Map<string, HTMLElement[]>();
  doc
    .querySelectorAll<HTMLElement>('.toc a[data-toc-item], .toc a[href^="#"]')
    .forEach((link) => {
      const itemKey = link.dataset.tocItem;
      const hrefAttr = link.getAttribute("href");
      const hrefKey = hrefAttr?.startsWith("#") ? hrefAttr.slice(1) : undefined;
      if (itemKey) pushMapItem(map, itemKey, link);
      if (hrefKey && hrefKey !== itemKey) pushMapItem(map, hrefKey, link);
    });
  return map;
}

function syncTocLinkVisibility(
  card: HTMLElement,
  hidden: boolean,
  legacyLinks: Map<string, HTMLElement[]>,
  mainLinks: Map<string, HTMLElement[]>,
): void {
  const anchorId = cardAnchorId(card);
  if (!anchorId) return;
  for (const item of legacyLinks.get(anchorId) ?? []) {
    item.hidden = hidden;
  }
  for (const link of mainLinks.get(anchorId) ?? []) {
    link.dataset.prefHidden = String(hidden);
    link.hidden = hidden || link.dataset.filterHidden === "true";
  }
}

function isTargetSectionHidden(target: HTMLElement | null): boolean {
  if (!target) return false;
  return target.closest('[hidden]:not([hidden="until-found"])') !== null;
}

function syncMobileTocVisibility(doc: Document): void {
  doc
    .querySelectorAll<HTMLElement>(".sphere-mobile-toc a[href^='#']")
    .forEach((link) => {
      const id = link.getAttribute("href")?.slice(1);
      if (!id) return;
      const target = doc.getElementById(id);
      if (!target) return;
      link.hidden = isTargetSectionHidden(target);
    });
  doc
    .querySelectorAll<HTMLElement>(".sphere-mobile-toc-group")
    .forEach((group) => {
      const links = Array.from(
        group.querySelectorAll<HTMLElement>(".sphere-mobile-toc-link"),
      );
      if (links.length === 0) return;
      group.hidden = !links.some((link) => !link.hidden);
    });
}

function syncTocCategoriesAndGroups(doc: Document): void {
  doc
    .querySelectorAll<HTMLElement>(".toc .toc-category")
    .forEach((category) => {
      const catLink = category.querySelector<HTMLElement>(".toc-cat-link");
      const subLinks = Array.from(
        category.querySelectorAll<HTMLElement>("[data-toc-item]"),
      );
      if (subLinks.length > 0) {
        // Keep class-feature TOC categories visible when their own section is
        // still visible on the page, even if all child traits are filtered out.
        const targetId = category.dataset.tocSection;
        const target = targetId ? doc.getElementById(targetId) : null;
        if (target?.classList.contains("class-feature") && !target.hidden) {
          category.hidden = false;
          return;
        }
        category.hidden = !subLinks.some((link) => !link.hidden);
        return;
      }
      if (catLink?.dataset.prefHidden !== undefined) {
        category.hidden = catLink.hidden;
      } else {
        const targetId = category.dataset.tocSection;
        const target = targetId ? doc.getElementById(targetId) : null;
        if (target) {
          category.hidden = isTargetSectionHidden(target);
        }
      }
    });

  doc.querySelectorAll<HTMLElement>(".toc .toc-group").forEach((group) => {
    const categories = Array.from(
      group.querySelectorAll<HTMLElement>(".toc-category"),
    );
    if (categories.length === 0) return;
    group.hidden = !categories.some((cat) => !cat.hidden);
  });

  syncMobileTocVisibility(doc);
}

function syncEmptyContainers(
  doc: Document,
  selector: string,
  itemSelector = ".entry-card-block",
): void {
  doc.querySelectorAll<HTMLElement>(selector).forEach((container) => {
    if (container.dataset.prefHidden === "true") {
      container.hidden = true;
      return;
    }
    const items = Array.from(
      container.querySelectorAll<HTMLElement>(itemSelector),
    );
    if (items.length === 0) return;
    container.hidden = !items.some((item) => !item.hidden);
  });
}

function restoreCatalogWrapper(
  wrapper: HTMLElement,
  toggle: HTMLElement | null,
  allPrefHidden: boolean,
): void {
  if (allPrefHidden) {
    wrapper.hidden = true;
    wrapper.setAttribute("aria-hidden", "true");
  } else if (toggle?.getAttribute("aria-expanded") === "false") {
    wrapper.setAttribute("hidden", "until-found");
    wrapper.setAttribute("aria-hidden", "true");
  } else {
    wrapper.hidden = false;
    wrapper.setAttribute("aria-hidden", "false");
  }
}

function syncTraitCatalogVisibility(doc: Document): void {
  doc
    .querySelectorAll<HTMLElement>(".trait-catalog-wrapper")
    .forEach((wrapper) => {
      const items = Array.from(
        wrapper.querySelectorAll<HTMLElement>(".entry-card-block"),
      );
      if (items.length === 0) return;
      const allPrefHidden = items.every(
        (item) => item.dataset.prefHidden === "true",
      );
      const toggle = doc.querySelector<HTMLElement>(
        `.trait-catalog-toggle[aria-controls="${wrapper.id}"]`,
      );
      if (toggle) toggle.hidden = allPrefHidden;
      restoreCatalogWrapper(wrapper, toggle, allPrefHidden);
    });
}

function syncCollapsibleSections(doc: Document): void {
  syncEmptyContainers(doc, ".collapsible-section");
  syncEmptyContainers(doc, ".dual-sphere-card", ".dual-sphere-entries > li");
  syncEmptyContainers(
    doc,
    ".section-block",
    ".entry-card-block, .dual-sphere-card, .associated-archetype-card",
  );
  syncEmptyContainers(doc, ".section-group", ".section-block");
  syncEmptyContainers(doc, "[data-sphere-related]", ".section-group");
  syncEmptyContainers(doc, ".class-archetypes-group", "li");
  syncEmptyContainers(doc, ".class-archetypes", "li");
  syncEmptyContainers(doc, ".arc-class-group", ".arc-entry");
  // Reads the class groups' hidden state, so it must run after the line above.
  syncEmptyContainers(doc, ".arc-system-block", ".arc-class-group");
  syncEmptyContainers(doc, ".arc-section", ".arc-class-group");
  syncTraitCatalogVisibility(doc);
}

/** Provenance tokens that the default Polished mode can hide or reveal. */
const EDITION_TOKEN_SELECTOR = [
  "edition:original",
  "original",
  "edition:polished",
  "superseded:polished",
]
  .map((token) => `[data-pref-provenance~="${token}"]`)
  .join(", ");

function needsPreferencePass(
  doc: Document,
  prefs: ContentPreferences,
): boolean {
  if (hasActivePreferenceExclusions(prefs)) return true;
  if (doc.querySelector('[data-pref-hidden="true"]') !== null) return true;
  return doc.querySelector(EDITION_TOKEN_SELECTOR) !== null;
}

/**
 * Apply saved `/preferences/` visibility rules to server-rendered card lists
 * (sphere talent/feat lists, casting traditions, class traits, etc.).
 */
export function applyDomPreferenceFilters(
  prefs: ContentPreferences = readPreferences(undefined, {
    includeUiCookie: false,
  }),
  options: { notify?: boolean; doc?: Document } = {},
): number {
  const doc = options.doc ?? document;
  if (!needsPreferencePass(doc, prefs)) return 0;

  const cards = doc.querySelectorAll<HTMLElement>(
    "[data-pref-system][data-pref-provenance]",
  );
  if (cards.length === 0) return 0;

  const legacyLinks = indexLegacySidebarLinks(doc);
  const mainLinks = indexMainTocLinks(doc);
  let hiddenCount = 0;

  cards.forEach((card) => {
    const visible = isEntryVisibleForPreferences(
      card.dataset.prefSystem,
      card.dataset.prefProvenance,
      prefs,
    );
    const nextHidden = !visible || card.dataset.filterHidden === "true";
    if (!visible) {
      if (card.dataset.prefHidden !== "true") card.dataset.prefHidden = "true";
      if (!card.hidden) card.hidden = true;
      hiddenCount += 1;
    } else {
      if (card.dataset.prefHidden === "true") card.dataset.prefHidden = "false";
      if (card.hidden !== nextHidden) card.hidden = nextHidden;
    }
    syncTocLinkVisibility(card, !visible, legacyLinks, mainLinks);
  });

  syncCollapsibleSections(doc);
  syncTocCategoriesAndGroups(doc);
  if (options.notify !== false && doc === document) {
    document.dispatchEvent(new CustomEvent("spheres:preferences-applied"));
  }
  return hiddenCount;
}
