// Global portal tooltip runtime — uses Popover API (top layer) with .is-visible
// fallback so tooltips render unclipped above all stacking contexts. Drives both
// .tag-wrapper[data-tt-name] and plain-text [data-tooltip] triggers, plus global
// Escape dismissal for standalone .info-tooltip elements outside .pref-segmented.

const TRIGGER_SELECTOR =
  ".tag-wrapper[data-tt-ref], .tag-wrapper[data-tt-name], [data-tooltip]";
const CLOSE_GRACE_MS = 100;
const TOOLTIP_ID = "global-tag-tooltip";
const TOOLTIP_MAP_ID = "tag-tooltip-map";
const TOOLTIP_RUNTIME_KEY = "__spheresWikiTooltipRuntime";

interface TooltipMapRecord {
  n?: string;
  d?: string;
  s?: string;
}

interface TooltipRuntimeHandle {
  cleanup: () => void;
}

type WindowWithTooltipRuntime = typeof window & {
  [TOOLTIP_RUNTIME_KEY]?: TooltipRuntimeHandle;
};

interface TooltipState {
  hasPopover: boolean;
  tooltip: HTMLElement | null;
  nameEl: HTMLElement | null;
  descEl: HTMLElement | null;
  sourceEl: HTMLElement | null;
  activeWrapper: Element | null;
  hoveredWrapper: Element | null;
  isPointerOnTooltip: boolean;
  focusedWrapper: Element | null;
  dismissedTriggers: Set<Element>;
  dynamicDescribedWrapper: Element | null;
  hoveredStandaloneInfo: HTMLElement | null;
  tooltipMap: Record<string, TooltipMapRecord>;
  positionFrame: number;
  closeTimer: ReturnType<typeof setTimeout> | null;
}

function createState(): TooltipState {
  return {
    hasPopover: "showPopover" in HTMLElement.prototype,
    tooltip: null,
    nameEl: null,
    descEl: null,
    sourceEl: null,
    activeWrapper: null,
    hoveredWrapper: null,
    isPointerOnTooltip: false,
    focusedWrapper: null,
    dismissedTriggers: new Set(),
    dynamicDescribedWrapper: null,
    hoveredStandaloneInfo: null,
    tooltipMap: {},
    positionFrame: 0,
    closeTimer: null,
  };
}

function isHovered(el: Element): boolean {
  try {
    return el.matches(":hover");
  } catch {
    return false;
  }
}

function findTrigger(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest(TRIGGER_SELECTOR) : null;
}

function findStandaloneInfo(target: EventTarget | null): HTMLElement | null {
  const info =
    target instanceof Element
      ? target.closest<HTMLElement>(".info-tooltip")
      : null;
  return info && !info.closest(".pref-segmented") ? info : null;
}

function cancelCloseTimer(state: TooltipState): void {
  if (state.closeTimer !== null) {
    clearTimeout(state.closeTimer);
    state.closeTimer = null;
  }
}

function clearDynamicDescribedBy(state: TooltipState): void {
  if (!state.dynamicDescribedWrapper) return;
  state.dynamicDescribedWrapper.removeAttribute("aria-describedby");
  state.dynamicDescribedWrapper = null;
}

function applyDynamicDescribedBy(state: TooltipState, wrapper: Element): void {
  if (state.dynamicDescribedWrapper === wrapper) return;
  clearDynamicDescribedBy(state);
  const existing = wrapper.getAttribute("aria-describedby")?.trim();
  if (!existing) {
    wrapper.setAttribute("aria-describedby", TOOLTIP_ID);
    state.dynamicDescribedWrapper = wrapper;
  }
}

function resetTransientState(state: TooltipState): void {
  state.activeWrapper = null;
  state.hoveredWrapper = null;
  state.isPointerOnTooltip = false;
  state.focusedWrapper = null;
  state.dismissedTriggers.clear();
  state.hoveredStandaloneInfo = null;
}

function readPageTooltipMap(): Record<string, TooltipMapRecord> {
  const el = document.getElementById(TOOLTIP_MAP_ID);
  if (!el?.textContent) return {};
  try {
    const parsed: unknown = JSON.parse(el.textContent);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, TooltipMapRecord>)
      : {};
  } catch {
    return {};
  }
}

function cacheRefs(state: TooltipState): void {
  cancelCloseTimer(state);
  clearDynamicDescribedBy(state);
  const tooltip = document.getElementById(TOOLTIP_ID);
  state.tooltip = tooltip;
  state.nameEl =
    tooltip?.querySelector<HTMLElement>(".tag-tooltip-name") ?? null;
  state.descEl =
    tooltip?.querySelector<HTMLElement>(".tag-tooltip-desc") ?? null;
  state.sourceEl =
    tooltip?.querySelector<HTMLElement>(".tag-tooltip-source") ?? null;
  state.tooltipMap = readPageTooltipMap();
  resetTransientState(state);
}

function openTooltipElement(state: TooltipState): void {
  const { tooltip, hasPopover } = state;
  if (!tooltip) return;
  if (hasPopover) {
    if (!tooltip.matches(":popover-open")) {
      tooltip.showPopover();
    }
  } else {
    tooltip.classList.add("is-visible");
  }
  tooltip.setAttribute("aria-hidden", "false");
}

function closeTooltip(state: TooltipState): void {
  cancelCloseTimer(state);
  cancelAnimationFrame(state.positionFrame);
  clearDynamicDescribedBy(state);
  const { tooltip, hasPopover } = state;
  if (tooltip) {
    if (hasPopover) {
      try {
        if (tooltip.matches(":popover-open")) {
          tooltip.hidePopover();
        }
      } catch {}
    } else {
      tooltip.classList.remove("is-visible");
    }
    tooltip.setAttribute("aria-hidden", "true");
  }
  state.activeWrapper = null;
}

function setTooltipTitle(nameEl: HTMLElement, title: string | undefined): void {
  nameEl.textContent = title ?? "";
  nameEl.style.display = title ? "" : "none";
}

function populateContent(state: TooltipState, wrapper: Element): boolean {
  const d = (wrapper as HTMLElement).dataset;
  if (!state.nameEl || !state.descEl || !state.sourceEl) return false;

  if (d.ttName) {
    setTooltipTitle(state.nameEl, d.ttName);
    state.descEl.innerHTML = d.ttDesc || "";
    state.sourceEl.textContent = d.ttSource || "";
    state.sourceEl.style.display = d.ttSource ? "" : "none";
    return true;
  }

  if (d.ttRef) {
    const entry = state.tooltipMap[d.ttRef];
    if (!entry?.n) return false;
    setTooltipTitle(state.nameEl, entry.n);
    state.descEl.innerHTML = entry.d || "";
    state.sourceEl.textContent = entry.s || "";
    state.sourceEl.style.display = entry.s ? "" : "none";
    return true;
  }

  if (d.tooltip) {
    setTooltipTitle(state.nameEl, d.tooltipTitle);
    state.descEl.textContent = d.tooltip;
    state.sourceEl.textContent = "";
    state.sourceEl.style.display = "none";
    return true;
  }

  return false;
}

function positionAt(state: TooltipState, wrapper: Element): void {
  const { tooltip } = state;
  if (!tooltip) return;

  const gap = 8;
  const margin = 8;
  const rect = wrapper.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const width = tooltip.offsetWidth;
  const height = tooltip.offsetHeight;

  const placeBottom = rect.top - gap - height < margin;
  const top = placeBottom ? rect.bottom + gap : rect.top - gap - height;
  const maxLeft = Math.max(margin, window.innerWidth - margin - width);
  const left = Math.min(Math.max(margin, cx - width / 2), maxLeft);
  const arrowMin = Math.min(14, width / 2);
  const arrowMax = Math.max(arrowMin, width - 14);
  const arrowX = Math.min(Math.max(arrowMin, cx - left - 1), arrowMax);

  tooltip.dataset.placement = placeBottom ? "bottom" : "top";
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
  tooltip.style.setProperty("--tt-arrow-x", `${arrowX}px`);
}

function showAt(state: TooltipState, wrapper: Element): void {
  if (!state.tooltip || !populateContent(state, wrapper)) return;
  cancelCloseTimer(state);
  state.activeWrapper = wrapper;
  applyDynamicDescribedBy(state, wrapper);
  openTooltipElement(state);
  positionAt(state, wrapper);

  cancelAnimationFrame(state.positionFrame);
  state.positionFrame = requestAnimationFrame(() => {
    if (state.activeWrapper === wrapper) positionAt(state, wrapper);
  });
}

function isEligibleCandidate(
  state: TooltipState,
  el: Element | null,
): el is Element {
  return Boolean(el?.isConnected && !state.dismissedTriggers.has(el));
}

function resolveVisibleCandidate(state: TooltipState): Element | null {
  if (isEligibleCandidate(state, state.hoveredWrapper)) {
    return state.hoveredWrapper;
  }
  if (
    state.isPointerOnTooltip &&
    isEligibleCandidate(state, state.activeWrapper)
  ) {
    return state.activeWrapper;
  }
  if (isEligibleCandidate(state, state.focusedWrapper)) {
    return state.focusedWrapper;
  }
  return null;
}

function syncToCandidate(state: TooltipState): void {
  const next = resolveVisibleCandidate(state);
  if (!next) {
    if (state.activeWrapper) closeTooltip(state);
    return;
  }
  if (state.activeWrapper !== next) {
    showAt(state, next);
  } else {
    cancelCloseTimer(state);
  }
}

function scheduleClose(state: TooltipState): void {
  cancelCloseTimer(state);
  state.closeTimer = setTimeout(() => {
    state.closeTimer = null;
    syncToCandidate(state);
  }, CLOSE_GRACE_MS);
}

function isNodeInside(
  container: Element | null,
  node: EventTarget | null,
): boolean {
  return Boolean(container && node instanceof Node && container.contains(node));
}

function clearDismissedIfUnfocused(
  state: TooltipState,
  trigger: Element,
): void {
  if (
    state.focusedWrapper !== trigger &&
    !isNodeInside(trigger, document.activeElement)
  ) {
    state.dismissedTriggers.delete(trigger);
  }
}

function clearDismissedIfUnhovered(
  state: TooltipState,
  trigger: Element,
): void {
  if (state.hoveredWrapper !== trigger && !isHovered(trigger)) {
    state.dismissedTriggers.delete(trigger);
  }
}

function enterHoveredTrigger(state: TooltipState, w: Element): void {
  state.isPointerOnTooltip = false;
  state.hoveredWrapper = w;
  if (state.dismissedTriggers.has(w)) {
    syncToCandidate(state);
    return;
  }
  cancelCloseTimer(state);
  if (w !== state.activeWrapper) showAt(state, w);
}

function handlePortalMouseOver(
  state: TooltipState,
  target: EventTarget | null,
): void {
  if (!state.tooltip) return;
  if (isNodeInside(state.tooltip, target)) {
    state.isPointerOnTooltip = true;
    cancelCloseTimer(state);
    return;
  }

  const w = findTrigger(target);
  if (w) {
    enterHoveredTrigger(state, w);
    return;
  }

  state.isPointerOnTooltip = false;
  const shouldSchedule =
    Boolean(state.hoveredWrapper) ||
    Boolean(
      state.activeWrapper && state.activeWrapper !== state.focusedWrapper,
    );
  state.hoveredWrapper = null;
  if (shouldSchedule) scheduleClose(state);
}

function handleStandaloneMouseOut(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): void {
  const info = findStandaloneInfo(target);
  if (!info || isNodeInside(info, rel)) return;
  if (state.hoveredStandaloneInfo === info) {
    state.hoveredStandaloneInfo = null;
  }
  if (!info.contains(document.activeElement)) {
    delete info.dataset.tooltipDismissed;
  }
}

function exitHoveredTrigger(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): boolean {
  const leftTrigger = findTrigger(target);
  if (!leftTrigger || isNodeInside(leftTrigger, rel)) return false;
  if (state.hoveredWrapper === leftTrigger) state.hoveredWrapper = null;
  clearDismissedIfUnfocused(state, leftTrigger);
  return true;
}

function handlePortalMouseOut(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): void {
  if (!state.tooltip) return;
  const leftTooltip =
    isNodeInside(state.tooltip, target) && !isNodeInside(state.tooltip, rel);
  if (leftTooltip) state.isPointerOnTooltip = false;

  const exitedTrigger = exitHoveredTrigger(state, target, rel);
  if (!state.activeWrapper) return;
  if (
    isNodeInside(state.hoveredWrapper, rel) ||
    isNodeInside(state.tooltip, rel)
  ) {
    return;
  }
  if (exitedTrigger || leftTooltip) scheduleClose(state);
}

function handleStandaloneFocusOut(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): void {
  const info = findStandaloneInfo(target);
  if (!info || isNodeInside(info, rel)) return;
  if (state.hoveredStandaloneInfo !== info && !isHovered(info)) {
    delete info.dataset.tooltipDismissed;
  }
}

function handleTooltipFocusOut(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): boolean {
  if (!isNodeInside(state.tooltip, target)) return false;
  const staysInside =
    isNodeInside(state.tooltip, rel) || isNodeInside(state.activeWrapper, rel);
  if (!staysInside && !state.hoveredWrapper && !state.isPointerOnTooltip) {
    closeTooltip(state);
  }
  return true;
}

function handlePortalFocusOut(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): void {
  if (handleTooltipFocusOut(state, target, rel)) return;

  const focused = state.focusedWrapper;
  if (
    !isNodeInside(focused, target) ||
    isNodeInside(focused, rel) ||
    !focused
  ) {
    return;
  }

  state.focusedWrapper = null;
  clearDismissedIfUnhovered(state, focused);

  const keepOpen =
    isNodeInside(state.tooltip, rel) ||
    Boolean(state.hoveredWrapper) ||
    state.isPointerOnTooltip;
  if (!keepOpen && state.activeWrapper === focused) closeTooltip(state);
}

function dismissPortalOnEscape(state: TooltipState): void {
  if (!state.activeWrapper && !state.hoveredWrapper && !state.focusedWrapper) {
    return;
  }
  if (
    state.activeWrapper &&
    (state.activeWrapper === state.hoveredWrapper ||
      state.activeWrapper === state.focusedWrapper)
  ) {
    state.dismissedTriggers.add(state.activeWrapper);
  }
  if (state.hoveredWrapper) state.dismissedTriggers.add(state.hoveredWrapper);
  if (state.focusedWrapper) state.dismissedTriggers.add(state.focusedWrapper);
  state.isPointerOnTooltip = false;
  closeTooltip(state);
}

function dismissStandaloneOnEscape(state: TooltipState): void {
  const activeInfo = findStandaloneInfo(document.activeElement);
  if (activeInfo) activeInfo.dataset.tooltipDismissed = "true";
  if (state.hoveredStandaloneInfo?.isConnected) {
    state.hoveredStandaloneInfo.dataset.tooltipDismissed = "true";
  }
  for (const hoveredInfo of document.querySelectorAll<HTMLElement>(
    ".info-tooltip:hover",
  )) {
    if (!hoveredInfo.closest(".pref-segmented")) {
      hoveredInfo.dataset.tooltipDismissed = "true";
    }
  }
}

function shouldCloseOnScroll(
  activeWrapper: Element,
  target: EventTarget | null,
): boolean {
  if (
    target === window ||
    target === document ||
    target === document.documentElement ||
    target === document.body
  ) {
    return true;
  }
  return target instanceof Node && target.contains(activeWrapper);
}

function dismissPortalOnPointerDown(
  state: TooltipState,
  target: EventTarget | null,
): void {
  if (!state.activeWrapper) return;
  if (
    isNodeInside(state.tooltip, target) ||
    isNodeInside(state.activeWrapper, target)
  ) {
    return;
  }
  state.isPointerOnTooltip = false;
  if (state.hoveredWrapper === state.activeWrapper) {
    state.hoveredWrapper = null;
  }
  if (state.focusedWrapper === state.activeWrapper) {
    state.dismissedTriggers.add(state.activeWrapper);
  }
  closeTooltip(state);
}

function dismissStandaloneOnPointerDown(
  state: TooltipState,
  target: EventTarget | null,
): void {
  if (
    state.hoveredStandaloneInfo?.isConnected &&
    !isNodeInside(state.hoveredStandaloneInfo, target) &&
    !state.hoveredStandaloneInfo.closest(".pref-segmented")
  ) {
    state.hoveredStandaloneInfo.dataset.tooltipDismissed = "true";
    state.hoveredStandaloneInfo = null;
  }
  const activeInfo = findStandaloneInfo(document.activeElement);
  if (
    activeInfo &&
    !isNodeInside(activeInfo, target) &&
    !activeInfo.closest(".pref-segmented")
  ) {
    activeInfo.dataset.tooltipDismissed = "true";
  }
}

function beforeSwap(state: TooltipState): void {
  closeTooltip(state);
  state.tooltip = null;
  state.nameEl = null;
  state.descEl = null;
  state.sourceEl = null;
  state.tooltipMap = {};
  resetTransientState(state);
}

export function initGlobalTooltipRuntime(): TooltipRuntimeHandle {
  const win = window as WindowWithTooltipRuntime;
  win[TOOLTIP_RUNTIME_KEY]?.cleanup();

  const state = createState();
  const controller = new AbortController();
  const { signal } = controller;

  const onScroll = (e: Event) => {
    if (
      state.activeWrapper &&
      shouldCloseOnScroll(state.activeWrapper, e.target)
    ) {
      closeTooltip(state);
    }
  };

  let initializedOnCurrentDoc = false;
  document.addEventListener(
    "astro:page-load",
    () => {
      if (initializedOnCurrentDoc && state.tooltip?.isConnected) {
        initializedOnCurrentDoc = false;
        return;
      }
      initializedOnCurrentDoc = false;
      cacheRefs(state);
    },
    { signal },
  );
  document.addEventListener(
    "astro:before-swap",
    () => {
      initializedOnCurrentDoc = false;
      beforeSwap(state);
    },
    { signal },
  );

  document.addEventListener(
    "mouseover",
    (e) => {
      const info = findStandaloneInfo(e.target);
      if (info) state.hoveredStandaloneInfo = info;
      handlePortalMouseOver(state, e.target);
    },
    { signal },
  );

  document.addEventListener(
    "mouseout",
    (e) => {
      const rel = (e as MouseEvent).relatedTarget as Node | null;
      handleStandaloneMouseOut(state, e.target, rel);
      handlePortalMouseOut(state, e.target, rel);
    },
    { signal },
  );

  document.addEventListener(
    "focusin",
    (e) => {
      if (isNodeInside(state.tooltip, e.target)) {
        cancelCloseTimer(state);
        return;
      }
      const w = findTrigger(e.target);
      if (!w) return;
      state.focusedWrapper = w;
      if (state.dismissedTriggers.has(w)) {
        syncToCandidate(state);
        return;
      }
      cancelCloseTimer(state);
      showAt(state, w);
    },
    { signal },
  );

  document.addEventListener(
    "focusout",
    (e) => {
      const rel = (e as FocusEvent).relatedTarget as Node | null;
      handleStandaloneFocusOut(state, e.target, rel);
      handlePortalFocusOut(state, e.target, rel);
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      dismissPortalOnEscape(state);
      dismissStandaloneOnEscape(state);
    },
    { signal },
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      dismissPortalOnPointerDown(state, e.target);
      dismissStandaloneOnPointerDown(state, e.target);
    },
    { signal },
  );

  document.addEventListener("scroll", onScroll, {
    capture: true,
    passive: true,
    signal,
  });
  window.addEventListener("scroll", onScroll, { passive: true, signal });

  cacheRefs(state);
  initializedOnCurrentDoc = Boolean(state.tooltip?.isConnected);

  const handle: TooltipRuntimeHandle = {
    cleanup: () => {
      beforeSwap(state);
      controller.abort();
      if (win[TOOLTIP_RUNTIME_KEY]?.cleanup === handle.cleanup) {
        delete win[TOOLTIP_RUNTIME_KEY];
      }
    },
  };
  win[TOOLTIP_RUNTIME_KEY] = handle;
  return handle;
}
