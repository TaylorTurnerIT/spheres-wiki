/**
 * Shared collapse/expand behavior for section toggles.
 *
 * One implementation of the max-height slide animation +
 * aria-expanded/is-collapsed/aria-hidden/hidden="until-found" bookkeeping used
 * by the sphere-index section toggles, pages index, and archetypes index.
 * Listens for `beforematch` so browser Find-in-page automatically reveals
 * collapsed sections, and dispatches `class-feature-collapse` (when a
 * sectionId is provided) so the sidebar TOC and page-level toggle-all controls
 * stay synchronized.
 */

const activeCleanup = new WeakMap<HTMLElement, () => void>();
const boundButtonControllers = new WeakMap<
  HTMLButtonElement,
  AbortController
>();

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
  const cancel = () => {
    cancelAnimationFrame(frameId);
  };
  const frameId = requestAnimationFrame(() => {
    if (activeCleanup.get(target) === cancel) {
      activeCleanup.delete(target);
    }
    target.style.maxHeight = "0";
  });
  activeCleanup.set(target, cancel);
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

function setHiddenUntilFound(target: HTMLElement, collapsed: boolean): void {
  if (collapsed) {
    target.setAttribute("hidden", "until-found");
  } else {
    target.removeAttribute("hidden");
  }
}

function applyExpandedMetadata(
  btn: HTMLButtonElement,
  target: HTMLElement,
  expand: boolean,
  sectionId?: string,
): void {
  btn.setAttribute("aria-expanded", String(expand));
  btn.classList.toggle("is-collapsed", !expand);
  target.setAttribute("aria-hidden", String(!expand));
  if (sectionId) {
    document.dispatchEvent(
      new CustomEvent("class-feature-collapse", {
        detail: { id: sectionId, collapsed: !expand },
      }),
    );
  }
}

function isPreferenceHidden(
  btn: HTMLButtonElement,
  target: HTMLElement,
): boolean {
  return (
    btn.hidden ||
    (target.hidden && target.getAttribute("hidden") !== "until-found")
  );
}

function expandForBeforeMatch(
  btn: HTMLButtonElement,
  target: HTMLElement,
  sectionId?: string,
): void {
  if (isPreferenceHidden(btn, target)) return;
  const alreadyExpanded =
    btn.getAttribute("aria-expanded") === "true" &&
    target.getAttribute("hidden") !== "until-found" &&
    target.getAttribute("aria-hidden") !== "true";
  if (alreadyExpanded) return;

  clearPendingTransition(target);
  setHiddenUntilFound(target, false);
  applyImmediateState(target, true);
  applyExpandedMetadata(btn, target, true, sectionId);
}

export function setCollapsibleState(
  btn: HTMLButtonElement,
  target: HTMLElement,
  expand: boolean,
  sectionId?: string,
): void {
  const wasExpanded = btn.getAttribute("aria-expanded") !== "false";
  if (expand) setHiddenUntilFound(target, false);
  animate(target, expand, wasExpanded);
  if (!expand) setHiddenUntilFound(target, true);
  applyExpandedMetadata(btn, target, expand, sectionId);
}

function createButtonBindingSignal(
  btn: HTMLButtonElement,
  externalSignal?: AbortSignal,
): AbortSignal {
  boundButtonControllers.get(btn)?.abort();
  const bindingController = new AbortController();
  boundButtonControllers.set(btn, bindingController);
  if (externalSignal) {
    if (externalSignal.aborted) {
      bindingController.abort();
    } else {
      externalSignal.addEventListener(
        "abort",
        () => bindingController.abort(),
        {
          once: true,
          signal: bindingController.signal,
        },
      );
    }
  }
  return bindingController.signal;
}

export function bindCollapseToggle(
  btn: HTMLButtonElement,
  target: HTMLElement,
  sectionId?: string,
  signal?: AbortSignal,
): void {
  const bindingSignal = createButtonBindingSignal(btn, signal);
  const prefHidden = isPreferenceHidden(btn, target);
  const isCollapsed =
    prefHidden ||
    btn.getAttribute("aria-expanded") === "false" ||
    target.getAttribute("aria-hidden") === "true" ||
    target.getAttribute("hidden") === "until-found";
  if (!prefHidden) {
    setHiddenUntilFound(target, isCollapsed);
    btn.setAttribute("aria-expanded", String(!isCollapsed));
    btn.classList.toggle("is-collapsed", isCollapsed);
    target.setAttribute("aria-hidden", String(isCollapsed));
    applyImmediateState(target, !isCollapsed);
  } else {
    btn.setAttribute("aria-expanded", "false");
    btn.classList.add("is-collapsed");
    target.setAttribute("aria-hidden", "true");
    applyImmediateState(target, false);
  }
  const listenerOptions = { signal: bindingSignal };
  btn.addEventListener(
    "click",
    () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      setCollapsibleState(btn, target, !expanded, sectionId);
    },
    listenerOptions,
  );
  target.addEventListener(
    "beforematch",
    () => {
      expandForBeforeMatch(btn, target, sectionId);
    },
    listenerOptions,
  );
}
