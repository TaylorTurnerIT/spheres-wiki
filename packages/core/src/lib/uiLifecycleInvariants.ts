// Formal Finite State Machine (FSM) specifications and runtime DOM/ARIA
// invariant checkers for core UI lifecycle controllers (#280):
// - Deferred tabs (`TabbedContent` / `tabbedContentClient`)
// - System tab navigation (`TabNav` / `tabNavClient`)
// - Collapsibles (`collapseClient` + `preferencesDomClient`)
// - Quick search combobox (`quickSearch`)
// - Mobile sidebar modal semantics (`sidebarSemantics`)
// - View Transition lifecycle (`initial -> before-swap -> after-swap -> page-load`)

/** @public Single ARIA or lifecycle invariant violation detected in the DOM. */
export interface AriaInvariantViolation {
  readonly surface:
    | "tablist"
    | "tabnav"
    | "collapsible"
    | "quick-search"
    | "sidebar";
  readonly code: string;
  readonly detail: string;
}

/** @public Finite state machine transition table specification. */
export interface FsmSpec<S extends string, E extends string> {
  readonly initial: S;
  readonly states: readonly S[];
  readonly transitions: Readonly<Record<S, Partial<Record<E, S>>>>;
}

/** @public Deferred tab hydration FSM (`idle -> loading -> hydrated | error -> loading`). */
export type DeferredTabState = "idle" | "loading" | "hydrated" | "error";

/** @public Events driving the deferred tab hydration FSM. */
export type DeferredTabEvent =
  | "select"
  | "resolve"
  | "reject"
  | "retry"
  | "abort"
  | "stale_resolve"
  | "stale_reject";

/** @public Formal transition table for deferred tab loading. */
export const DEFERRED_TAB_FSM: FsmSpec<DeferredTabState, DeferredTabEvent> = {
  initial: "idle",
  states: ["idle", "loading", "hydrated", "error"],
  transitions: {
    idle: {
      select: "loading",
      abort: "idle",
      stale_resolve: "idle",
      stale_reject: "idle",
    },
    loading: {
      resolve: "hydrated",
      reject: "error",
      abort: "idle",
      stale_resolve: "loading",
      stale_reject: "loading",
    },
    hydrated: {
      select: "hydrated",
      abort: "hydrated",
      stale_resolve: "hydrated",
      stale_reject: "hydrated",
    },
    error: {
      retry: "loading",
      select: "loading",
      abort: "idle",
      stale_resolve: "error",
      stale_reject: "error",
    },
  },
};

/** @public Collapsible card/section FSM (`collapsed(until-found) <-> expanded | pref_hidden`). */
export type CollapsibleState = "collapsed" | "expanded" | "pref_hidden";

/** @public Events driving the collapsible FSM. */
export type CollapsibleEvent =
  | "toggle"
  | "beforematch"
  | "expand"
  | "collapse"
  | "pref_hide"
  | "pref_restore_collapsed"
  | "pref_restore_expanded";

/** @public Formal transition table for collapsibles. */
export const COLLAPSIBLE_FSM: FsmSpec<CollapsibleState, CollapsibleEvent> = {
  initial: "collapsed",
  states: ["collapsed", "expanded", "pref_hidden"],
  transitions: {
    collapsed: {
      toggle: "expanded",
      beforematch: "expanded",
      expand: "expanded",
      collapse: "collapsed",
      pref_hide: "pref_hidden",
    },
    expanded: {
      toggle: "collapsed",
      beforematch: "expanded",
      expand: "expanded",
      collapse: "collapsed",
      pref_hide: "pref_hidden",
    },
    pref_hidden: {
      beforematch: "pref_hidden",
      pref_hide: "pref_hidden",
      pref_restore_collapsed: "collapsed",
      pref_restore_expanded: "expanded",
    },
  },
};

/** @public View Transition navigation lifecycle states. */
export type ViewTransitionState =
  "initial" | "before_swap" | "after_swap" | "page_load";

/** @public View Transition lifecycle events. */
export type ViewTransitionEvent =
  "astro:before-swap" | "astro:after-swap" | "astro:page-load";

/** @public Formal transition table for Astro View Transitions. */
export const VIEW_TRANSITION_FSM: FsmSpec<
  ViewTransitionState,
  ViewTransitionEvent
> = {
  initial: "initial",
  states: ["initial", "before_swap", "after_swap", "page_load"],
  transitions: {
    initial: {
      "astro:page-load": "page_load",
      "astro:before-swap": "before_swap",
    },
    before_swap: {
      "astro:after-swap": "after_swap",
    },
    after_swap: {
      "astro:page-load": "page_load",
    },
    page_load: {
      "astro:before-swap": "before_swap",
      "astro:page-load": "page_load",
    },
  },
};

/**
 * Verify that every declared state in `spec` is reachable from `spec.initial`
 * and every declared transition targets a declared state.
 *
 * @public
 */
export function verifyFsmCompleteness<S extends string, E extends string>(
  spec: FsmSpec<S, E>,
): string[] {
  const stateSet = new Set<S>(spec.states);
  const errors: string[] = [];
  if (!stateSet.has(spec.initial)) {
    errors.push(`Initial state "${spec.initial}" is not in declared states.`);
    return errors;
  }

  const visited = new Set<S>([spec.initial]);
  const queue: S[] = [spec.initial];
  while (queue.length > 0) {
    const current = queue.shift() as S;
    const edges = spec.transitions[current] ?? {};
    for (const [event, target] of Object.entries(edges) as Array<[E, S]>) {
      if (!stateSet.has(target)) {
        errors.push(
          `Transition (${current}, ${event}) targets undeclared state "${target}".`,
        );
        continue;
      }
      if (!visited.has(target)) {
        visited.add(target);
        queue.push(target);
      }
    }
  }

  for (const state of spec.states) {
    if (!visited.has(state)) {
      errors.push(`State "${state}" is unreachable from "${spec.initial}".`);
    }
  }
  return errors;
}

function validateSingleTabButton(
  tab: HTMLButtonElement,
  violations: AriaInvariantViolation[],
): { selectedSlug: string | null; isFocusable: boolean } {
  const slug = tab.dataset.tab ?? "";
  const selected = tab.getAttribute("aria-selected");
  const isSelected = selected === "true";
  const isActiveClass = tab.classList.contains("active");

  if (selected !== "true" && selected !== "false") {
    violations.push({
      surface: "tablist",
      code: "invalid-aria-selected",
      detail: `Tab "${slug}" has aria-selected="${selected}".`,
    });
  }
  if (isSelected !== isActiveClass) {
    violations.push({
      surface: "tablist",
      code: "active-class-mismatch",
      detail: `Tab "${slug}" active class (${isActiveClass}) disagrees with aria-selected="${selected}".`,
    });
  }

  const tabindex = tab.getAttribute("tabindex");
  const expectedTabindex = isSelected ? "0" : "-1";
  if (tabindex !== expectedTabindex) {
    violations.push({
      surface: "tablist",
      code: isSelected
        ? "selected-tabindex-mismatch"
        : "unselected-tabindex-mismatch",
      detail: `Tab "${slug}" has tabindex="${tabindex}" instead of "${expectedTabindex}".`,
    });
  }

  return {
    selectedSlug: isSelected && slug ? slug : null,
    isFocusable: tabindex === "0",
  };
}

function checkTabButtonInvariants(
  tabs: readonly HTMLButtonElement[],
  violations: AriaInvariantViolation[],
): string[] {
  const selectedSlugs: string[] = [];
  let focusableCount = 0;

  for (const tab of tabs) {
    const result = validateSingleTabButton(tab, violations);
    if (result.selectedSlug) selectedSlugs.push(result.selectedSlug);
    if (result.isFocusable) focusableCount += 1;
  }

  if (tabs.length > 0 && selectedSlugs.length !== 1) {
    violations.push({
      surface: "tablist",
      code: "selected-tab-count",
      detail: `Expected exactly 1 selected tab, found ${selectedSlugs.length}.`,
    });
  }
  if (tabs.length > 0 && focusableCount !== 1) {
    violations.push({
      surface: "tablist",
      code: "roving-tabindex-count",
      detail: `Expected exactly 1 tab with tabindex="0", found ${focusableCount}.`,
    });
  }
  return selectedSlugs;
}

function checkTabPanelInvariants(
  container: ParentNode,
  tabs: readonly HTMLButtonElement[],
  panels: readonly HTMLElement[],
  selectedSlug: string | undefined,
  violations: AriaInvariantViolation[],
): void {
  const visibleSlugs: string[] = [];
  for (const panel of panels) {
    const isActive = panel.classList.contains("active");
    if (panel.hidden === isActive) {
      violations.push({
        surface: "tablist",
        code: "panel-hidden-mismatch",
        detail: `Panel "${panel.dataset.tabPanel ?? ""}" has hidden=${panel.hidden} and active=${isActive}.`,
      });
    }
    if (!panel.hidden && panel.dataset.tabPanel) {
      visibleSlugs.push(panel.dataset.tabPanel);
    }
    const labelledBy = panel.getAttribute("aria-labelledby");
    if (labelledBy && !container.querySelector(`#${labelledBy}`)) {
      violations.push({
        surface: "tablist",
        code: "dangling-aria-labelledby",
        detail: `Panel "${panel.dataset.tabPanel ?? ""}" aria-labelledby="${labelledBy}" has no matching tab.`,
      });
    }
  }

  for (const tab of tabs) {
    const controls = tab.getAttribute("aria-controls");
    if (controls && !container.querySelector(`#${controls}`)) {
      violations.push({
        surface: "tablist",
        code: "dangling-aria-controls",
        detail: `Tab "${tab.dataset.tab ?? ""}" aria-controls="${controls}" has no matching panel.`,
      });
    }
  }

  if (panels.length > 0 && visibleSlugs.length !== 1) {
    violations.push({
      surface: "tablist",
      code: "visible-panel-count",
      detail: `Expected exactly 1 visible panel, found ${visibleSlugs.length}.`,
    });
  }
  if (selectedSlug && visibleSlugs[0] && visibleSlugs[0] !== selectedSlug) {
    violations.push({
      surface: "tablist",
      code: "selected-panel-mismatch",
      detail: `Selected tab "${selectedSlug}" does not match visible panel "${visibleSlugs[0]}".`,
    });
  }
}

/**
 * Validate ARIA and panel visibility invariants for a `TabbedContent` container.
 *
 * @public
 */
export function findTablistAriaViolations(
  container: ParentNode,
): AriaInvariantViolation[] {
  const violations: AriaInvariantViolation[] = [];
  const tabs = Array.from(
    container.querySelectorAll<HTMLButtonElement>(".tab[role='tab'], .tab"),
  );
  const panels = Array.from(
    container.querySelectorAll<HTMLElement>(".tab-panel"),
  );
  const selectedSlugs = checkTabButtonInvariants(tabs, violations);
  checkTabPanelInvariants(
    container,
    tabs,
    panels,
    selectedSlugs[0],
    violations,
  );
  return violations;
}

/**
 * Validate ARIA current-page and overflow invariants for a `TabNav` bar.
 *
 * @public
 */
export function findTabNavAriaViolations(
  nav: HTMLElement,
): AriaInvariantViolation[] {
  const violations: AriaInvariantViolation[] = [];
  const links = Array.from(nav.querySelectorAll<HTMLElement>(".tab"));
  let currentCount = 0;

  for (const link of links) {
    const isActive = link.classList.contains("active");
    const isCurrent = link.getAttribute("aria-current") === "page";
    if (isCurrent) currentCount += 1;
    if (isActive !== isCurrent) {
      violations.push({
        surface: "tabnav",
        code: "active-aria-current-mismatch",
        detail: `TabNav link "${link.textContent?.trim() ?? ""}" active=${isActive} disagrees with aria-current="page" (${isCurrent}).`,
      });
    }
  }
  if (currentCount > 1) {
    violations.push({
      surface: "tabnav",
      code: "multiple-aria-current",
      detail: `TabNav has ${currentCount} links marked aria-current="page".`,
    });
  }
  const expectedOverflow =
    nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 4;
  if (nav.classList.contains("has-overflow-right") !== expectedOverflow) {
    violations.push({
      surface: "tabnav",
      code: "overflow-class-mismatch",
      detail: `has-overflow-right=${nav.classList.contains("has-overflow-right")} disagrees with scroll geometry (${expectedOverflow}).`,
    });
  }
  return violations;
}

/**
 * Validate ARIA and `hidden="until-found"` invariants on a collapsible toggle pair.
 *
 * @public
 */
export function findCollapsibleAriaViolations(
  btn: HTMLElement,
  target: HTMLElement,
): AriaInvariantViolation[] {
  const violations: AriaInvariantViolation[] = [];
  const expanded = btn.getAttribute("aria-expanded");
  const ariaHidden = target.getAttribute("aria-hidden");
  const hiddenAttr = target.getAttribute("hidden");
  const controls = btn.getAttribute("aria-controls");

  if (controls && target.id && controls !== target.id) {
    violations.push({
      surface: "collapsible",
      code: "controls-id-mismatch",
      detail: `Button aria-controls="${controls}" does not match target id="${target.id}".`,
    });
  }
  if (expanded !== "true" && expanded !== "false") {
    violations.push({
      surface: "collapsible",
      code: "invalid-aria-expanded",
      detail: `Toggle aria-expanded="${expanded}" must be "true" or "false".`,
    });
    return violations;
  }

  if (btn.hidden) {
    if (
      !target.hidden ||
      hiddenAttr === "until-found" ||
      ariaHidden !== "true"
    ) {
      violations.push({
        surface: "collapsible",
        code: "pref-hidden-mismatch",
        detail: `Preference-hidden toggle has inconsistent target hidden="${hiddenAttr}" aria-hidden="${ariaHidden}".`,
      });
    }
    return violations;
  }

  const isExpanded = expanded === "true";
  if (btn.classList.contains("is-collapsed") === isExpanded) {
    violations.push({
      surface: "collapsible",
      code: "collapsed-class-mismatch",
      detail: `Button aria-expanded="${expanded}" disagrees with .is-collapsed.`,
    });
  }
  if (ariaHidden !== String(!isExpanded)) {
    violations.push({
      surface: "collapsible",
      code: "aria-hidden-mismatch",
      detail: `Target aria-hidden="${ariaHidden}" disagrees with aria-expanded="${expanded}".`,
    });
  }
  if (isExpanded && hiddenAttr !== null) {
    violations.push({
      surface: "collapsible",
      code: "expanded-still-hidden",
      detail: `Expanded section still has hidden="${hiddenAttr}".`,
    });
  }
  if (!isExpanded && hiddenAttr !== "until-found") {
    violations.push({
      surface: "collapsible",
      code: "collapsed-missing-until-found",
      detail: `Collapsed section has hidden="${hiddenAttr}" instead of "until-found".`,
    });
  }
  return violations;
}

/**
 * Validate ARIA combobox, active-descendant, and option selection invariants
 * for a `quickSearch` input + results panel pair.
 *
 * @public
 */
export function findQuickSearchAriaViolations(
  input: HTMLInputElement,
  resultsDiv: HTMLElement,
): AriaInvariantViolation[] {
  const violations: AriaInvariantViolation[] = [];
  const expanded = input.getAttribute("aria-expanded");
  if (expanded !== String(!resultsDiv.hidden)) {
    violations.push({
      surface: "quick-search",
      code: "expanded-hidden-mismatch",
      detail: `Input aria-expanded="${expanded}" disagrees with resultsDiv.hidden=${resultsDiv.hidden}.`,
    });
  }

  const items = Array.from(
    resultsDiv.querySelectorAll<HTMLElement>(".search-panel-item"),
  );
  const selectedItems = items.filter(
    (item) =>
      item.classList.contains("is-selected") ||
      item.getAttribute("aria-selected") === "true",
  );
  for (const item of items) {
    const isSel = item.classList.contains("is-selected");
    const ariaSel = item.getAttribute("aria-selected");
    if (ariaSel !== null && (ariaSel === "true") !== isSel) {
      violations.push({
        surface: "quick-search",
        code: "option-selection-mismatch",
        detail: `Result item "${item.id}" class is-selected=${isSel} disagrees with aria-selected="${ariaSel}".`,
      });
    }
  }
  if (selectedItems.length > 1) {
    violations.push({
      surface: "quick-search",
      code: "multiple-selected-options",
      detail: `Expected at most 1 selected option, found ${selectedItems.length}.`,
    });
  }

  const activeId = input.getAttribute("aria-activedescendant");
  if (expanded !== "true") {
    if (activeId !== null) {
      violations.push({
        surface: "quick-search",
        code: "collapsed-activedescendant",
        detail: `Collapsed combobox retains aria-activedescendant="${activeId}".`,
      });
    }
    if (selectedItems.length > 0) {
      violations.push({
        surface: "quick-search",
        code: "collapsed-selected-option",
        detail: "Collapsed combobox retains selected result item.",
      });
    }
    return violations;
  }

  if (activeId !== null) {
    const activeEl = selectedItems.find((el) => el.id === activeId);
    if (!activeEl) {
      violations.push({
        surface: "quick-search",
        code: "dangling-activedescendant",
        detail: `aria-activedescendant="${activeId}" does not match the active selected option inside resultsDiv.`,
      });
    }
  } else if (selectedItems.length > 0 && selectedItems[0].id) {
    violations.push({
      surface: "quick-search",
      code: "missing-activedescendant",
      detail: `Selected option "${selectedItems[0].id}" is not reflected in aria-activedescendant.`,
    });
  }

  return violations;
}

/**
 * Validate modal/hidden ARIA invariants on the responsive site sidebar.
 *
 * @public
 */
export function findSidebarModalAriaViolations(
  sidebar: HTMLElement,
  opts: { readonly mobile: boolean; readonly open: boolean },
): AriaInvariantViolation[] {
  const violations: AriaInvariantViolation[] = [];
  const role = sidebar.getAttribute("role");
  const modal = sidebar.getAttribute("aria-modal");
  const hidden = sidebar.getAttribute("aria-hidden");

  if (!opts.mobile) {
    if (role !== null || modal !== null || hidden !== null) {
      violations.push({
        surface: "sidebar",
        code: "desktop-modal-leak",
        detail: `Desktop sidebar leaked modal attrs (role=${role}, aria-modal=${modal}, aria-hidden=${hidden}).`,
      });
    }
    return violations;
  }

  if (opts.open) {
    if (role !== "dialog" || modal !== "true" || hidden !== "false") {
      violations.push({
        surface: "sidebar",
        code: "mobile-open-modal-mismatch",
        detail: `Open mobile sidebar expected dialog/true/false, got role=${role}, aria-modal=${modal}, aria-hidden=${hidden}.`,
      });
    }
  } else if (role !== null || modal !== null || hidden !== "true") {
    violations.push({
      surface: "sidebar",
      code: "mobile-closed-modal-mismatch",
      detail: `Closed mobile sidebar expected null/null/true, got role=${role}, aria-modal=${modal}, aria-hidden=${hidden}.`,
    });
  }
  return violations;
}
