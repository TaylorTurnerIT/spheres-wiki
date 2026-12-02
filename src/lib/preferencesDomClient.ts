import {
  isEntryVisibleForPreferences,
  type PreferenceMap,
  readPreferences,
} from "@/lib/contentPreferences";

function escapeCssId(id: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(id)
    : id.replace(/"/g, '\\"');
}

function cardAnchorId(card: HTMLElement): string {
  return card.id || card.querySelector<HTMLElement>("[id]")?.id || "";
}

function syncLegacySidebarLink(escaped: string, hidden: boolean): void {
  document
    .querySelectorAll<HTMLElement>(`.toc-sidebar a[href="#${escaped}"]`)
    .forEach((link) => {
      const item = link.closest<HTMLElement>("li") ?? link;
      item.hidden = hidden;
    });
}

function syncMainTocLink(escaped: string, hidden: boolean): void {
  document
    .querySelectorAll<HTMLElement>(
      `.toc a[data-toc-item="${escaped}"], .toc a[href="#${escaped}"]`,
    )
    .forEach((link) => {
      link.dataset.prefHidden = String(hidden);
      link.hidden = hidden || link.dataset.filterHidden === "true";
    });
}

function syncTocLinkVisibility(card: HTMLElement, hidden: boolean): void {
  const anchorId = cardAnchorId(card);
  if (!anchorId) return;
  const escaped = escapeCssId(anchorId);
  syncLegacySidebarLink(escaped, hidden);
  syncMainTocLink(escaped, hidden);
}

function syncTocCategoriesAndGroups(): void {
  document
    .querySelectorAll<HTMLElement>(".toc .toc-category")
    .forEach((category) => {
      const subLinks = Array.from(
        category.querySelectorAll<HTMLElement>("[data-toc-item]"),
      );
      if (subLinks.length === 0) return;
      category.hidden = !subLinks.some((link) => !link.hidden);
    });

  document.querySelectorAll<HTMLElement>(".toc .toc-group").forEach((group) => {
    const categories = Array.from(
      group.querySelectorAll<HTMLElement>(".toc-category"),
    );
    if (categories.length === 0) return;
    group.hidden = !categories.some((cat) => !cat.hidden);
  });
}

function syncEmptyContainers(selector: string): void {
  document.querySelectorAll<HTMLElement>(selector).forEach((container) => {
    const cards = Array.from(
      container.querySelectorAll<HTMLElement>(".entry-card-block"),
    );
    if (cards.length === 0) return;
    container.hidden = !cards.some((card) => !card.hidden);
  });
}

function syncCollapsibleSections(): void {
  syncEmptyContainers(".collapsible-section");
  syncEmptyContainers(".section-block");
  syncEmptyContainers(".section-group");
}

/**
 * Apply saved `/preferences/` visibility rules to server-rendered card lists
 * (sphere talent/feat lists, casting traditions, class traits, etc.).
 */
export function applyDomPreferenceFilters(
  prefs: PreferenceMap = readPreferences(),
): number {
  let hiddenCount = 0;
  document
    .querySelectorAll<HTMLElement>("[data-pref-system][data-pref-provenance]")
    .forEach((card) => {
      const visible = isEntryVisibleForPreferences(
        card.dataset.prefSystem,
        card.dataset.prefProvenance,
        prefs,
      );
      card.dataset.prefHidden = String(!visible);
      card.hidden = !visible || card.dataset.filterHidden === "true";
      syncTocLinkVisibility(card, !visible);
      if (!visible) hiddenCount += 1;
    });
  syncCollapsibleSections();
  syncTocCategoriesAndGroups();
  document.dispatchEvent(new CustomEvent("spheres:preferences-applied"));
  return hiddenCount;
}

const runtimeKey = "__spheresWikiPrefDomRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };
if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  document.addEventListener("astro:page-load", () => {
    applyDomPreferenceFilters();
  });
}
