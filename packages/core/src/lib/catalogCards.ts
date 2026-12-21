/**
 * Collapsible EntryCard state, clipboard copy actions, and print expansion
 * helpers for catalog hub pages. Delegates core card mechanics to
 * `entryCardClient.ts` and preserves `history.state` via `urlSync.ts`.
 * Side-effect free on import.
 */
import { CATALOG_PAGE_SELECTOR, CATALOG_ROOT_SELECTOR } from "./catalogFilter";
import {
  extractCardCopyText,
  flashCopyButton,
  isCollapsibleCardOpen,
  resolveCollapsibleToggleTarget,
  setCollapsibleCardOpen,
} from "./entryCardClient";
import { replaceUrlPreservingState } from "./urlSync";

export function setCatalogCardOpen(card: HTMLElement, open: boolean): void {
  if (open && !(card instanceof HTMLDetailsElement)) {
    const pageRoot = card.closest<HTMLElement>(CATALOG_PAGE_SELECTOR);
    if (pageRoot) pageRoot.dataset.sphereReady = "true";
    const catalogRoot = card.closest<HTMLElement>(CATALOG_ROOT_SELECTOR);
    if (catalogRoot) catalogRoot.dataset.sphereReady = "true";
  }
  setCollapsibleCardOpen(card, open);
}

export function setAllCollapsibleCardsOpen(
  overviewCards: readonly HTMLElement[],
  cards: readonly HTMLElement[],
  open: boolean,
): void {
  for (const card of [...overviewCards, ...cards]) {
    if (card.classList.contains("entry-card--collapsible")) {
      setCatalogCardOpen(card, open);
    }
  }
}

function showCopiedFeedback(
  btn: HTMLButtonElement,
  kind: "link" | "text",
): void {
  const name = btn.dataset.anchorName ?? "entry";
  flashCopyButton(btn, {
    defaultIcon: kind === "link" ? "#ui-link" : "#ui-copy",
    defaultLabel: kind === "link" ? "Copy link" : "Copy text",
    defaultAria:
      kind === "link" ? `Copy link to ${name}` : `Copy text of ${name}`,
    copiedLabel: "Copied",
    copiedAria: kind === "link" ? "Link copied" : "Text copied",
    durationMs: 1600,
  });
}

function copyTextToClipboard(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => {});
}

export function bindCardInteractions(
  root: HTMLElement,
  signal: AbortSignal,
  capture: boolean,
): void {
  root.addEventListener(
    "click",
    (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const toggleAction = resolveCollapsibleToggleTarget(target);
      if (toggleAction) {
        setCatalogCardOpen(toggleAction.card, toggleAction.nextOpen);
        if (capture) event.stopPropagation();
        return;
      }

      const anchorBtn = target.closest<HTMLButtonElement>("[data-anchor-copy]");
      if (anchorBtn) {
        const anchorId = anchorBtn.dataset.anchorCopy;
        if (!anchorId) return;
        const encodedAnchor = encodeURIComponent(anchorId);
        const fullUrl = `${window.location.origin}${window.location.pathname}#${encodedAnchor}`;
        replaceUrlPreservingState(`#${encodedAnchor}`);
        copyTextToClipboard(fullUrl);
        showCopiedFeedback(anchorBtn, "link");
        if (capture) event.stopPropagation();
        return;
      }

      const textBtn = target.closest<HTMLButtonElement>("[data-text-copy]");
      if (!textBtn) return;
      const card = textBtn.closest<HTMLElement>(".entry-card-block");
      if (!card) return;
      const copied = extractCardCopyText(card);
      if (!copied) return;
      copyTextToClipboard(copied);
      showCopiedFeedback(textBtn, "text");
      if (capture) event.stopPropagation();
    },
    { signal, capture },
  );

  root.addEventListener(
    "beforematch",
    (event) => {
      const target = event.target as HTMLElement | null;
      const body = target?.closest<HTMLElement>(".entry-card-body");
      const card = body?.closest<HTMLElement>(".entry-card--collapsible");
      if (card && !isCollapsibleCardOpen(card)) {
        setCatalogCardOpen(card, true);
      }
    },
    { signal, capture: true },
  );
}

export function bindPrintExpansion(
  root: HTMLElement,
  signal: AbortSignal,
): void {
  const openedForPrint = new Set<HTMLElement>();

  window.addEventListener(
    "beforeprint",
    () => {
      const collapsibleCards = root.querySelectorAll<HTMLElement>(
        ".entry-card--collapsible",
      );
      for (const card of collapsibleCards) {
        if (!isCollapsibleCardOpen(card)) {
          setCatalogCardOpen(card, true);
          openedForPrint.add(card);
        }
      }
    },
    { signal },
  );

  window.addEventListener(
    "afterprint",
    () => {
      for (const card of openedForPrint) {
        setCatalogCardOpen(card, false);
      }
      openedForPrint.clear();
    },
    { signal },
  );
}
