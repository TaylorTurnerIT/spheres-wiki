import {
  isEntryVisibleForPreferences,
  type PreferenceMap,
  readPreferences,
} from "@/lib/contentPreferences";

function syncTocLinkVisibility(card: HTMLElement, hidden: boolean): void {
  const anchorId = card.id || card.querySelector<HTMLElement>("[id]")?.id || "";
  if (!anchorId) return;
  const escaped =
    typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(anchorId)
      : anchorId.replace(/"/g, '\\"');
  document
    .querySelectorAll<HTMLElement>(`.toc-sidebar a[href="#${escaped}"]`)
    .forEach((link) => {
      const item = link.closest<HTMLElement>("li") ?? link;
      item.hidden = hidden;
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
      card.hidden = !visible;
      syncTocLinkVisibility(card, !visible);
      if (!visible) hiddenCount += 1;
    });
  syncCollapsibleSections();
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
