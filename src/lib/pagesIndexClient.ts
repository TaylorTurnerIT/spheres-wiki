import { bindCollapseToggle, setCollapsibleState } from "@/lib/collapseClient";

interface PagesIndexState {
  activeSystem: string;
  activeTopic: string;
}

interface PagesIndexDom {
  searchInput: HTMLInputElement | null;
  systemButtons: HTMLButtonElement[];
  topicButtons: HTMLButtonElement[];
  expandAllBtn: HTMLButtonElement | null;
  collapseAllBtn: HTMLButtonElement | null;
  resetBtn: HTMLButtonElement | null;
  statusEl: HTMLElement | null;
  emptyEl: HTMLElement | null;
  rows: HTMLElement[];
  groups: HTMLElement[];
  sections: HTMLElement[];
  toggles: Array<{ btn: HTMLButtonElement; list: HTMLElement }>;
}

function collectGroupToggles(
  root: HTMLElement,
): Array<{ btn: HTMLButtonElement; list: HTMLElement }> {
  const toggles: Array<{ btn: HTMLButtonElement; list: HTMLElement }> = [];
  root
    .querySelectorAll<HTMLButtonElement>(".pages-topic-toggle")
    .forEach((btn) => {
      const groupId = btn.dataset.groupId;
      const list = groupId ? document.getElementById(`${groupId}-list`) : null;
      if (list) toggles.push({ btn, list });
    });
  return toggles;
}

function queryPagesIndexDom(): PagesIndexDom | null {
  const root = document.querySelector<HTMLElement>("[data-pages-index]");
  if (!root) return null;

  return {
    searchInput: document.getElementById(
      "pages-search-input",
    ) as HTMLInputElement | null,
    systemButtons: Array.from(
      root.querySelectorAll<HTMLButtonElement>("[data-pages-system-filter]"),
    ),
    topicButtons: Array.from(
      root.querySelectorAll<HTMLButtonElement>("[data-pages-topic-filter]"),
    ),
    expandAllBtn: document.getElementById(
      "pages-expand-all",
    ) as HTMLButtonElement | null,
    collapseAllBtn: document.getElementById(
      "pages-collapse-all",
    ) as HTMLButtonElement | null,
    resetBtn: document.getElementById(
      "pages-reset-btn",
    ) as HTMLButtonElement | null,
    statusEl: document.getElementById("pages-filter-status"),
    emptyEl: document.getElementById("pages-empty"),
    rows: Array.from(root.querySelectorAll<HTMLElement>("[data-pages-row]")),
    groups: Array.from(
      root.querySelectorAll<HTMLElement>(".pages-topic-group"),
    ),
    sections: Array.from(
      root.querySelectorAll<HTMLElement>("[data-pages-section]"),
    ),
    toggles: collectGroupToggles(root),
  };
}

function syncFilterButtonGroup(
  buttons: HTMLButtonElement[],
  attr: "pagesSystemFilter" | "pagesTopicFilter",
  activeValue: string,
): void {
  for (const btn of buttons) {
    const isActive = (btn.dataset[attr] ?? "all") === activeValue;
    btn.classList.toggle("btn--solid", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  }
}

function matchesSystem(row: HTMLElement, activeSystem: string): boolean {
  if (activeSystem === "all") return true;
  return (
    row.dataset.section === activeSystem || row.dataset.system === activeSystem
  );
}

function matchesTopic(row: HTMLElement, activeTopic: string): boolean {
  return activeTopic === "all" || row.dataset.topic === activeTopic;
}

function matchesQuery(row: HTMLElement, query: string): boolean {
  if (!query) return true;
  return (row.dataset.search ?? "").includes(query);
}

function matchesRow(
  row: HTMLElement,
  state: PagesIndexState,
  query: string,
): boolean {
  if (row.dataset.prefHidden === "true") return false;
  return (
    matchesSystem(row, state.activeSystem) &&
    matchesTopic(row, state.activeTopic) &&
    matchesQuery(row, query)
  );
}

function hasVisibleChild(container: HTMLElement, selector: string): boolean {
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).some(
    (el) => !el.hidden,
  );
}

function expandToggleButton(btn: HTMLButtonElement): void {
  if (btn.getAttribute("aria-expanded") !== "false") return;
  const list = document.getElementById(`${btn.dataset.groupId}-list`);
  if (list) setCollapsibleState(btn, list, true);
}

function expandCollapsedGroup(group: HTMLElement): void {
  const btn = group.querySelector<HTMLButtonElement>(".pages-topic-toggle");
  if (btn) expandToggleButton(btn);
}

function syncTopicGroupsVisibility(
  dom: PagesIndexDom,
  autoExpand: boolean,
): void {
  for (const group of dom.groups) {
    const visible = hasVisibleChild(group, "[data-pages-row]");
    group.hidden = !visible;
    if (autoExpand && visible) expandCollapsedGroup(group);
  }
}

function syncSectionsVisibility(dom: PagesIndexDom): void {
  for (const section of dom.sections) {
    section.hidden = !hasVisibleChild(section, ".pages-topic-group");
  }
}

function applyRowFilter(
  row: HTMLElement,
  state: PagesIndexState,
  query: string,
): { eligible: boolean; visible: boolean } {
  const prefHidden = row.dataset.prefHidden === "true";
  const visible = matchesRow(row, state, query);
  const filterHidden = !prefHidden && !visible;
  row.dataset.filterHidden = String(filterHidden);
  row.hidden = prefHidden || filterHidden;
  return { eligible: !prefHidden, visible };
}

function filterRows(
  rows: HTMLElement[],
  state: PagesIndexState,
  query: string,
): { visibleCount: number; eligibleCount: number } {
  const results = rows.map((row) => applyRowFilter(row, state, query));
  return {
    visibleCount: results.filter((item) => item.visible).length,
    eligibleCount: results.filter((item) => item.eligible).length,
  };
}

function formatFilterAnnouncement(visibleCount: number, total: number): string {
  const noun = total === 1 ? "page" : "pages";
  return `${visibleCount} of ${total} ${noun} match`;
}

function updateStatus(
  dom: PagesIndexDom,
  visibleCount: number,
  eligibleCount: number,
  hasActiveFilter: boolean,
): void {
  if (dom.emptyEl) dom.emptyEl.hidden = visibleCount > 0;
  if (!dom.statusEl) return;
  dom.statusEl.textContent = hasActiveFilter
    ? formatFilterAnnouncement(visibleCount, eligibleCount)
    : "";
}

function applyPagesFilters(dom: PagesIndexDom, state: PagesIndexState): void {
  const query = dom.searchInput?.value.trim().toLowerCase() ?? "";
  const hasActiveFilter =
    state.activeSystem !== "all" ||
    state.activeTopic !== "all" ||
    query.length > 0;
  const { visibleCount, eligibleCount } = filterRows(dom.rows, state, query);
  syncTopicGroupsVisibility(dom, hasActiveFilter);
  syncSectionsVisibility(dom);
  updateStatus(dom, visibleCount, eligibleCount, hasActiveFilter);
}

function isToggleNeeded(btn: HTMLButtonElement, expand: boolean): boolean {
  const group = btn.closest<HTMLElement>(".pages-topic-group");
  if (group?.hidden) return false;
  return btn.getAttribute("aria-expanded") !== String(expand);
}

function setAllGroupsExpanded(dom: PagesIndexDom, expand: boolean): void {
  for (const { btn, list } of dom.toggles) {
    if (isToggleNeeded(btn, expand)) {
      setCollapsibleState(btn, list, expand);
    }
  }
}

function bindFilterGroup(
  buttons: HTMLButtonElement[],
  attr: "pagesSystemFilter" | "pagesTopicFilter",
  onSelect: (value: string) => void,
  signal: AbortSignal,
): void {
  for (const btn of buttons) {
    btn.addEventListener(
      "click",
      () => {
        const value = btn.dataset[attr] ?? "all";
        syncFilterButtonGroup(buttons, attr, value);
        onSelect(value);
      },
      { signal },
    );
  }
}

function bindBulkActions(
  dom: PagesIndexDom,
  onReset: () => void,
  signal: AbortSignal,
): void {
  dom.expandAllBtn?.addEventListener(
    "click",
    () => setAllGroupsExpanded(dom, true),
    { signal },
  );
  dom.collapseAllBtn?.addEventListener(
    "click",
    () => setAllGroupsExpanded(dom, false),
    { signal },
  );
  dom.resetBtn?.addEventListener("click", onReset, { signal });
}

let cleanupPagesIndex = () => {};

function initPagesIndex(): void {
  cleanupPagesIndex();
  cleanupPagesIndex = () => {};

  const dom = queryPagesIndexDom();
  if (!dom) return;

  const controller = new AbortController();
  const { signal } = controller;
  const state: PagesIndexState = { activeSystem: "all", activeTopic: "all" };
  const update = () => applyPagesFilters(dom, state);

  for (const { btn, list } of dom.toggles) {
    bindCollapseToggle(btn, list);
  }

  dom.searchInput?.addEventListener("input", update, { signal });
  bindFilterGroup(
    dom.systemButtons,
    "pagesSystemFilter",
    (value) => {
      state.activeSystem = value;
      update();
    },
    signal,
  );
  bindFilterGroup(
    dom.topicButtons,
    "pagesTopicFilter",
    (value) => {
      state.activeTopic = value;
      update();
    },
    signal,
  );
  bindBulkActions(
    dom,
    () => {
      if (dom.searchInput) dom.searchInput.value = "";
      state.activeSystem = "all";
      state.activeTopic = "all";
      syncFilterButtonGroup(dom.systemButtons, "pagesSystemFilter", "all");
      syncFilterButtonGroup(dom.topicButtons, "pagesTopicFilter", "all");
      update();
    },
    signal,
  );

  document.addEventListener("spheres:preferences-applied", update, { signal });
  if (dom.rows.some((row) => row.dataset.prefHidden === "true")) {
    update();
  }

  cleanupPagesIndex = () => controller.abort();
}

const runtimeKey = "__spheresWikiPagesIndexRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };
if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", () => {
    cleanupPagesIndex();
    cleanupPagesIndex = () => {};
  });
  document.addEventListener("astro:page-load", initPagesIndex);
}
