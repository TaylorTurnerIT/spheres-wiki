/**
 * Keep the active site tab visible in the sideways-scrolling mobile tab row
 * and toggle a right-edge fade mask cue when more tabs extend past the edge.
 *
 * Scrolls only the nav itself. `scrollIntoView` would also move the page
 * vertically when the tabs are off-screen (hash links, restored scroll).
 */
const EDGE_GAP = 12;
const OVERFLOW_THRESHOLD = 4;

let cleanupTabNav = () => {};

/** Toggles `.has-overflow-right` when the tab row has scrollable content to the right. */
function syncTabOverflow(
  nav: HTMLElement | null = document.querySelector<HTMLElement>(
    ".main > .tab-nav",
  ),
): void {
  if (!nav) return;
  const hasRightOverflow =
    nav.scrollWidth - nav.clientWidth - nav.scrollLeft > OVERFLOW_THRESHOLD;
  nav.classList.toggle("has-overflow-right", hasRightOverflow);
}

export function revealActiveTab(): void {
  const tab = document.querySelector<HTMLElement>(
    ".main > .tab-nav > .tab.active",
  );
  const nav =
    tab?.parentElement ??
    document.querySelector<HTMLElement>(".main > .tab-nav");
  if (!nav) return;
  if (tab) {
    const navBox = nav.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    const pastRight = tabBox.right + EDGE_GAP - navBox.right;
    const pastLeft = tabBox.left - EDGE_GAP - navBox.left;
    if (pastRight > 0) nav.scrollLeft += pastRight;
    else if (pastLeft < 0) nav.scrollLeft += pastLeft;
  }
  syncTabOverflow(nav);
}

function initTabNav(): void {
  cleanupTabNav();
  const nav = document.querySelector<HTMLElement>(".main > .tab-nav");
  if (!nav) {
    cleanupTabNav = () => {};
    return;
  }
  const controller = new AbortController();
  const onUpdate = () => syncTabOverflow(nav);
  nav.addEventListener("scroll", onUpdate, {
    passive: true,
    signal: controller.signal,
  });
  window.addEventListener("resize", onUpdate, {
    passive: true,
    signal: controller.signal,
  });

  // Defer geometry reads out of the synchronous astro:page-load dispatch so
  // they batch with the browser's next layout pass instead of forcing a
  // second layout right after DOM preference filters run.
  let rafId = 0;
  if (typeof requestAnimationFrame === "function") {
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!controller.signal.aborted) revealActiveTab();
    });
  } else {
    revealActiveTab();
  }

  cleanupTabNav = () => {
    if (rafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    controller.abort();
  };
}

if (typeof document !== "undefined") {
  document.addEventListener("astro:before-swap", () => {
    cleanupTabNav();
    cleanupTabNav = () => {};
  });
  document.addEventListener("astro:page-load", initTabNav);
}
