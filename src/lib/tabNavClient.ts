/**
 * Keep the active site tab visible in the sideways-scrolling mobile tab row.
 *
 * Scrolls only the nav itself. `scrollIntoView` would also move the page
 * vertically when the tabs are off-screen (hash links, restored scroll).
 */
const EDGE_GAP = 12;

export function revealActiveTab(): void {
  const tab = document.querySelector<HTMLElement>(
    ".main > .tab-nav > .tab.active",
  );
  const nav = tab?.parentElement;
  if (!tab || !nav) return;
  const navBox = nav.getBoundingClientRect();
  const tabBox = tab.getBoundingClientRect();
  const pastRight = tabBox.right + EDGE_GAP - navBox.right;
  const pastLeft = tabBox.left - EDGE_GAP - navBox.left;
  if (pastRight > 0) nav.scrollLeft += pastRight;
  else if (pastLeft < 0) nav.scrollLeft += pastLeft;
}

if (typeof document !== "undefined") {
  document.addEventListener("astro:page-load", revealActiveTab);
}
