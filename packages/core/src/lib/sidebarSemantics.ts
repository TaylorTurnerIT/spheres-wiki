const SIDEBAR_FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function isNodeVisible(node: HTMLElement): boolean {
  if (node.hidden) return false;
  if (node.hasAttribute("inert")) return false;
  if (node.getAttribute("aria-hidden") === "true") return false;
  if (typeof getComputedStyle === "function") {
    const style = getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return false;
    }
  }
  return true;
}

function isElementVisibleInContainer(
  el: HTMLElement,
  container: HTMLElement,
): boolean {
  const rawTabIndex = el.getAttribute("tabindex");
  if (rawTabIndex !== null && Number.parseInt(rawTabIndex, 10) < 0) {
    return false;
  }
  let node: HTMLElement | null = el;
  while (node && node !== container) {
    if (!isNodeVisible(node)) return false;
    node = node.parentElement;
  }
  return true;
}

/** Return focusable elements inside `container` that are currently visible and enabled. */
export function getVisibleFocusableElements(
  container: HTMLElement,
): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(SIDEBAR_FOCUSABLE_SELECTOR),
  ).filter((el) => isElementVisibleInContainer(el, container));
}

/** Trap `Tab` / `Shift+Tab` focus within visible focusables inside `container`. */
export function trapFocusInContainer(
  container: HTMLElement,
  e: KeyboardEvent,
): void {
  const focusable = getVisibleFocusableElements(container);
  if (focusable.length === 0) {
    e.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  const inside = active instanceof HTMLElement && focusable.includes(active);
  if (e.shiftKey) {
    if (!inside || active === first) {
      e.preventDefault();
      last.focus();
    }
  } else if (!inside || active === last) {
    e.preventDefault();
    first.focus();
  }
}

/** Apply the desktop landmark or mobile modal semantics for the shared sidebar. */
export function setSidebarSemantics(
  sidebar: HTMLElement,
  mobile: boolean,
  open: boolean,
): void {
  if (!mobile) {
    sidebar.classList.remove("open");
    sidebar.removeAttribute("role");
    sidebar.removeAttribute("aria-modal");
    sidebar.removeAttribute("aria-hidden");
    return;
  }

  sidebar.setAttribute("aria-hidden", String(!open));
  if (open) {
    sidebar.setAttribute("role", "dialog");
    sidebar.setAttribute("aria-modal", "true");
  } else {
    sidebar.removeAttribute("role");
    sidebar.removeAttribute("aria-modal");
  }
}
