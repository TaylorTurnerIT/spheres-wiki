// Global portal tooltip runtime — uses Popover API (top layer) with .is-visible
// fallback so tooltips render unclipped above all stacking contexts. Drives
// .tag-wrapper[data-tt-name], plain-text [data-tooltip] triggers, and the
// unified inline dismissal FSM for both standalone .info-tooltip and
// .pref-segmented option groups.

import { mountPersistentRuntime } from "./pageLifecycle";

const TRIGGER_SELECTOR =
  ".tag-wrapper[data-tt-ref], .tag-wrapper[data-tt-name], [data-tooltip]";
const CLOSE_GRACE_MS = 100;
const TOOLTIP_ID = "global-tag-tooltip";
const TOOLTIP_MAP_ID = "tag-tooltip-map";
const HTTP_SCHEME_RE = /^https?:\/\//i;
const SKIP_SUBTREE_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "TEMPLATE",
  "SVG",
  "MATH",
]);
const TABBABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface TooltipMapRecord {
  n?: string;
  d?: string;
  s?: string;
}

interface TooltipRuntimeHandle {
  cleanup: () => void;
}

interface InlineTooltipScope {
  readonly el: HTMLElement;
  readonly kind: "standalone" | "segmented";
  readonly option: Element | null;
}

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
  dismissedTriggers: WeakSet<Element>;
  dynamicDescribedWrapper: Element | null;
  hoveredInlineScope: InlineTooltipScope | null;
  dismissedSegOptions: WeakMap<HTMLElement, Element | null>;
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
    dismissedTriggers: new WeakSet(),
    dynamicDescribedWrapper: null,
    hoveredInlineScope: null,
    dismissedSegOptions: new WeakMap(),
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

function closestSegOption(target: EventTarget | null): Element | null {
  return target instanceof Element
    ? target.closest(".sphere-seg-option")
    : null;
}

function resolveInlineScope(
  target: EventTarget | null,
): InlineTooltipScope | null {
  if (!(target instanceof Element)) return null;
  const segmented = target.closest<HTMLElement>(".pref-segmented");
  if (segmented) {
    return {
      el: segmented,
      kind: "segmented",
      option: target.closest(".sphere-seg-option"),
    };
  }
  const info = target.closest<HTMLElement>(".info-tooltip");
  if (info) {
    return { el: info, kind: "standalone", option: null };
  }
  return null;
}

function hasControlChars(value: string): boolean {
  return Array.from(value).some((ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}

function classifySafeHref(rawHref: string): "external" | "relative" | null {
  const href = rawHref.trim();
  if (!href || hasControlChars(href)) return null;
  if (href.startsWith("/")) {
    return href.startsWith("//") || href.startsWith("/\\") ? null : "relative";
  }
  if (!HTTP_SCHEME_RE.test(href)) return null;
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? "external"
      : null;
  } catch {
    return null;
  }
}

function appendSafeNodes(source: Node, target: Node): void {
  for (const node of Array.from(source.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.textContent ?? ""));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP_SUBTREE_TAGS.has(tag)) continue;

    if (tag === "A") {
      const rawHref = el.getAttribute("href") ?? "";
      const kind = classifySafeHref(rawHref);
      if (kind) {
        const anchor = document.createElement("a");
        anchor.setAttribute("href", rawHref.trim());
        if (kind === "external") {
          anchor.setAttribute("target", "_blank");
          anchor.setAttribute("rel", "noopener noreferrer");
        }
        appendSafeNodes(el, anchor);
        target.appendChild(anchor);
        continue;
      }
    }
    appendSafeNodes(el, target);
  }
}

function renderSafeTooltipDesc(descEl: HTMLElement, rawHtml: string): void {
  descEl.replaceChildren();
  if (!rawHtml) return;
  const parsed = new DOMParser().parseFromString(rawHtml, "text/html");
  appendSafeNodes(parsed.body, descEl);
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
  state.dismissedTriggers = new WeakSet();
  state.hoveredInlineScope = null;
  state.dismissedSegOptions = new WeakMap();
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
    try {
      if (!tooltip.matches(":popover-open")) {
        tooltip.showPopover();
      }
    } catch {
      tooltip.classList.add("is-visible");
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
    }
    tooltip.classList.remove("is-visible");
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
    renderSafeTooltipDesc(state.descEl, d.ttDesc || "");
    state.sourceEl.textContent = d.ttSource || "";
    state.sourceEl.style.display = d.ttSource ? "" : "none";
    return true;
  }

  if (d.ttRef) {
    const entry = state.tooltipMap[d.ttRef];
    if (!entry?.n) return false;
    setTooltipTitle(state.nameEl, entry.n);
    renderSafeTooltipDesc(state.descEl, entry.d || "");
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

function isNodeInside(
  container: Element | null,
  node: EventTarget | null,
): boolean {
  return Boolean(container && node instanceof Node && container.contains(node));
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
  if (
    isNodeInside(state.tooltip, document.activeElement) &&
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

function getTooltipLinks(tooltip: HTMLElement | null): HTMLAnchorElement[] {
  if (!tooltip) return [];
  return Array.from(
    tooltip.querySelectorAll<HTMLAnchorElement>("a[href]"),
  ).filter((link) => link.isConnected);
}

function isTabbableCandidate(
  el: HTMLElement,
  tooltip: HTMLElement | null,
): boolean {
  if (tooltip?.contains(el)) return false;
  if (el.closest("[hidden], [inert], [aria-hidden='true']")) return false;
  return true;
}

function focusNextTabbableAfter(
  anchor: Element,
  tooltip: HTMLElement | null,
): void {
  const tabbables = Array.from(
    document.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR),
  ).filter((el) => isTabbableCandidate(el, tooltip));
  const idx = tabbables.indexOf(anchor as HTMLElement);
  const next = idx >= 0 ? tabbables[idx + 1] : undefined;
  if (next) {
    next.focus();
  } else if (anchor instanceof HTMLElement) {
    anchor.blur();
  }
}

function handleTooltipTabKey(
  state: TooltipState,
  event: KeyboardEvent,
): boolean {
  if (event.key !== "Tab" || !state.activeWrapper || !state.tooltip)
    return false;
  const links = getTooltipLinks(state.tooltip);
  if (links.length === 0) return false;

  const target = event.target;
  if (!event.shiftKey && isNodeInside(state.activeWrapper, target)) {
    event.preventDefault();
    cancelCloseTimer(state);
    links[0].focus();
    return true;
  }

  if (event.shiftKey && target === links[0]) {
    event.preventDefault();
    if (state.activeWrapper instanceof HTMLElement) {
      state.activeWrapper.focus();
    }
    return true;
  }

  if (!event.shiftKey && target === links[links.length - 1]) {
    event.preventDefault();
    const wrapper = state.activeWrapper;
    closeTooltip(state);
    focusNextTabbableAfter(wrapper, state.tooltip);
    return true;
  }

  return false;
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

function clearInlineDismissal(
  state: TooltipState,
  scope: InlineTooltipScope,
): void {
  delete scope.el.dataset.tooltipDismissed;
  if (scope.kind === "segmented") {
    state.dismissedSegOptions.delete(scope.el);
  }
}

function dismissInlineScope(
  state: TooltipState,
  scope: InlineTooltipScope,
): void {
  scope.el.dataset.tooltipDismissed = "true";
  if (scope.kind === "segmented") {
    state.dismissedSegOptions.set(
      scope.el,
      scope.option ?? closestSegOption(document.activeElement),
    );
  }
}

function handleInlineEnter(
  state: TooltipState,
  target: EventTarget | null,
): void {
  const scope = resolveInlineScope(target);
  if (!scope) return;
  state.hoveredInlineScope = scope;
  if (scope.kind === "segmented" && scope.option) {
    const dismissedOpt = state.dismissedSegOptions.get(scope.el);
    if (dismissedOpt !== undefined && scope.option !== dismissedOpt) {
      clearInlineDismissal(state, scope);
    }
  }
}

function handleInlineLeave(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): void {
  const scope = resolveInlineScope(target);
  if (!scope) return;
  const leftScope = !isNodeInside(scope.el, rel);
  const leftOption =
    scope.kind === "segmented" &&
    scope.option &&
    !isNodeInside(scope.option, rel);
  if (!leftScope && !leftOption) return;

  if (state.hoveredInlineScope?.el === scope.el) {
    state.hoveredInlineScope = null;
  }
  if (!scope.el.contains(document.activeElement)) {
    clearInlineDismissal(state, scope);
  }
}

function handleInlineFocusIn(
  state: TooltipState,
  target: EventTarget | null,
): void {
  const scope = resolveInlineScope(target);
  if (scope?.kind === "segmented") {
    clearInlineDismissal(state, scope);
  }
}

function handleInlineFocusOut(
  state: TooltipState,
  target: EventTarget | null,
  rel: Node | null,
): void {
  const scope = resolveInlineScope(target);
  if (!scope || isNodeInside(scope.el, rel)) return;
  if (scope.kind === "segmented") {
    clearInlineDismissal(state, scope);
    return;
  }
  if (state.hoveredInlineScope?.el !== scope.el && !isHovered(scope.el)) {
    clearInlineDismissal(state, scope);
  }
}

function handleInlineChange(
  state: TooltipState,
  target: EventTarget | null,
): void {
  const scope = resolveInlineScope(target);
  if (scope?.kind === "segmented") {
    clearInlineDismissal(state, scope);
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
  const focusedInTooltip = isNodeInside(state.tooltip, document.activeElement);
  const returnTarget =
    focusedInTooltip && state.activeWrapper?.isConnected
      ? state.activeWrapper
      : null;

  if (!state.activeWrapper && !state.hoveredWrapper && !state.focusedWrapper) {
    return;
  }
  if (
    state.activeWrapper &&
    (focusedInTooltip ||
      state.activeWrapper === state.hoveredWrapper ||
      state.activeWrapper === state.focusedWrapper)
  ) {
    state.dismissedTriggers.add(state.activeWrapper);
  }
  if (state.hoveredWrapper) state.dismissedTriggers.add(state.hoveredWrapper);
  if (state.focusedWrapper) state.dismissedTriggers.add(state.focusedWrapper);
  state.isPointerOnTooltip = false;
  closeTooltip(state);

  if (returnTarget instanceof HTMLElement) {
    returnTarget.focus();
  }
}

function dismissInlineOnEscape(state: TooltipState): void {
  const activeScope = resolveInlineScope(document.activeElement);
  if (activeScope) dismissInlineScope(state, activeScope);

  if (state.hoveredInlineScope?.el.isConnected) {
    dismissInlineScope(state, state.hoveredInlineScope);
  }

  for (const hovered of document.querySelectorAll<HTMLElement>(
    ".info-tooltip:hover, .pref-segmented:hover",
  )) {
    const scope = resolveInlineScope(hovered);
    if (scope) dismissInlineScope(state, scope);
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

function dismissInlineOnPointerDown(
  state: TooltipState,
  target: EventTarget | null,
): void {
  const hovered = state.hoveredInlineScope;
  if (
    hovered?.kind === "standalone" &&
    hovered.el.isConnected &&
    !isNodeInside(hovered.el, target)
  ) {
    clearInlineDismissal(state, hovered);
    hovered.el.dataset.tooltipDismissed = "true";
    state.hoveredInlineScope = null;
  }
  const activeScope = resolveInlineScope(document.activeElement);
  if (
    activeScope?.kind === "standalone" &&
    !isNodeInside(activeScope.el, target)
  ) {
    activeScope.el.dataset.tooltipDismissed = "true";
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
  const lifecycle = mountPersistentRuntime("core:global-tooltip", (ctx) => {
    const state = createState();
    const { signal } = ctx;

    const onScroll = (e: Event) => {
      if (
        state.activeWrapper &&
        shouldCloseOnScroll(state.activeWrapper, e.target)
      ) {
        closeTooltip(state);
      }
    };

    let initializedOnCurrentDoc = false;
    ctx.onPageLoad(() => {
      if (initializedOnCurrentDoc && state.tooltip?.isConnected) {
        initializedOnCurrentDoc = false;
        return;
      }
      initializedOnCurrentDoc = false;
      cacheRefs(state);
    });
    ctx.onBeforeSwap(() => {
      initializedOnCurrentDoc = false;
      beforeSwap(state);
    });

    document.addEventListener(
      "mouseover",
      (e) => {
        handleInlineEnter(state, e.target);
        handlePortalMouseOver(state, e.target);
      },
      { signal },
    );

    document.addEventListener(
      "pointerover",
      (e) => {
        handleInlineEnter(state, e.target);
      },
      { signal },
    );

    document.addEventListener(
      "mouseout",
      (e) => {
        const rel = (e as MouseEvent).relatedTarget as Node | null;
        handleInlineLeave(state, e.target, rel);
        handlePortalMouseOut(state, e.target, rel);
      },
      { signal },
    );

    document.addEventListener(
      "pointerout",
      (e) => {
        const rel = (e as PointerEvent).relatedTarget as Node | null;
        handleInlineLeave(state, e.target, rel);
      },
      { signal },
    );

    document.addEventListener(
      "focusin",
      (e) => {
        handleInlineFocusIn(state, e.target);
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
        if (w !== state.activeWrapper) {
          showAt(state, w);
        }
      },
      { signal },
    );

    document.addEventListener(
      "focusout",
      (e) => {
        const rel = (e as FocusEvent).relatedTarget as Node | null;
        handleInlineFocusOut(state, e.target, rel);
        handlePortalFocusOut(state, e.target, rel);
      },
      { signal },
    );

    document.addEventListener(
      "change",
      (e) => {
        handleInlineChange(state, e.target);
      },
      { signal },
    );

    // Block .info-tooltip clicks inside .pref-segmented labels from toggling radios.
    document.addEventListener(
      "click",
      (e) => {
        if (!(e.target instanceof Element)) return;
        const info = e.target.closest(".info-tooltip");
        if (info?.closest(".pref-segmented")) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      { capture: true, signal },
    );

    document.addEventListener(
      "keydown",
      (e) => {
        if (handleTooltipTabKey(state, e)) return;
        if (e.key !== "Escape") return;
        dismissPortalOnEscape(state);
        dismissInlineOnEscape(state);
      },
      { signal },
    );

    document.addEventListener(
      "pointerdown",
      (e) => {
        dismissPortalOnPointerDown(state, e.target);
        dismissInlineOnPointerDown(state, e.target);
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

    return () => beforeSwap(state);
  });

  return {
    cleanup: () => lifecycle.dispose(),
  };
}
