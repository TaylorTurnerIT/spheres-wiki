/**
 * Shared collapse/expand behavior for section toggles.
 *
 * One implementation of the max-height slide animation +
 * aria-expanded/is-collapsed/aria-hidden/inert bookkeeping used by the
 * sphere-index section toggles, pages index, and archetypes index.
 * Dispatches `class-feature-collapse` (when a sectionId is provided) so the
 * sidebar TOC and page-level toggle-all controls stay synchronized.
 */

const activeCleanup = new WeakMap<HTMLElement, () => void>();

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function clearPendingTransition(target: HTMLElement): void {
  const cleanup = activeCleanup.get(target);
  if (cleanup) {
    cleanup();
    activeCleanup.delete(target);
  }
}

function applyImmediateState(target: HTMLElement, expand: boolean): void {
  target.style.maxHeight = expand ? "" : "0";
  target.style.overflow = expand ? "visible" : "hidden";
}

function animateCollapse(target: HTMLElement): void {
  target.style.overflow = "hidden";
  target.style.maxHeight = `${target.scrollHeight}px`;
  // Force style flush so collapsing transitions smoothly from current height.
  void target.offsetHeight;
  const frameId = requestAnimationFrame(() => {
    target.style.maxHeight = "0";
  });
  activeCleanup.set(target, () => {
    cancelAnimationFrame(frameId);
  });
}

function animateExpand(target: HTMLElement): void {
  target.style.overflow = "hidden";
  target.style.maxHeight = `${target.scrollHeight}px`;

  const finish = () => {
    target.removeEventListener("transitionend", onTransitionEnd);
    clearTimeout(fallbackTimer);
    if (activeCleanup.get(target) === cancel) {
      activeCleanup.delete(target);
    }
    target.style.maxHeight = "";
    target.style.overflow = "visible";
  };

  const onTransitionEnd = (event: TransitionEvent) => {
    if (event.target !== target || event.propertyName !== "max-height") return;
    finish();
  };

  const fallbackTimer = setTimeout(finish, 360);
  const cancel = () => {
    target.removeEventListener("transitionend", onTransitionEnd);
    clearTimeout(fallbackTimer);
  };

  target.addEventListener("transitionend", onTransitionEnd);
  activeCleanup.set(target, cancel);
}

function animate(
  target: HTMLElement,
  expand: boolean,
  wasExpanded: boolean,
): void {
  clearPendingTransition(target);
  if (wasExpanded === expand || prefersReducedMotion()) {
    applyImmediateState(target, expand);
    return;
  }
  if (expand) animateExpand(target);
  else animateCollapse(target);
}

export function setCollapsibleState(
  btn: HTMLButtonElement,
  target: HTMLElement,
  expand: boolean,
  sectionId?: string,
): void {
  const wasExpanded = btn.getAttribute("aria-expanded") !== "false";
  animate(target, expand, wasExpanded);
  btn.setAttribute("aria-expanded", String(expand));
  btn.classList.toggle("is-collapsed", !expand);
  target.setAttribute("aria-hidden", String(!expand));
  target.inert = !expand;
  if (sectionId) {
    document.dispatchEvent(
      new CustomEvent("class-feature-collapse", {
        detail: { id: sectionId, collapsed: !expand },
      }),
    );
  }
}

export function bindCollapseToggle(
  btn: HTMLButtonElement,
  target: HTMLElement,
  sectionId?: string,
  signal?: AbortSignal,
): void {
  const isCollapsed = target.getAttribute("aria-hidden") === "true";
  target.inert = isCollapsed;
  if (isCollapsed) {
    applyImmediateState(target, false);
  }
  btn.addEventListener(
    "click",
    () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      setCollapsibleState(btn, target, !expanded, sectionId);
    },
    signal ? { signal } : undefined,
  );
}
