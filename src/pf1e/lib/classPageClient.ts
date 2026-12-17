/**
 * Client controller for class and archetype pages:
 * - trait catalog toggles via `collapseClient`, so collapsed traits stay
 *   reachable by browser Find-in-page (`hidden="until-found"`)
 * - inline text filter for large trait catalogs
 * - anchor jumps that open the catalog (and clear a filter) around the target
 * - mobile outline auto-close
 * - AbortController teardown on Astro View Transition swap (SPEC V25/V77)
 */
import { getClientEntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import {
  bindCollapseToggle,
  setCollapsibleState,
} from "@spheres-wiki/core/lib/collapseClient";

/** ArchetypeSwapper fires this after it rebuilds the class feature cards. */
export const CLASS_FEATURES_RESET_EVENT = "spheres:class-features-reset";

let controller: AbortController | null = null;
let boundToggles = new WeakSet<HTMLButtonElement>();

function catalogTarget(btn: HTMLButtonElement): HTMLElement | null {
  return document.getElementById(btn.getAttribute("aria-controls") ?? "");
}

function bindTraitCatalogs(signal: AbortSignal): void {
  const toggles = document.querySelectorAll<HTMLButtonElement>(
    ".trait-catalog-toggle",
  );
  for (const btn of toggles) {
    const target = catalogTarget(btn);
    if (!target || boundToggles.has(btn)) continue;
    boundToggles.add(btn);
    bindCollapseToggle(btn, target, btn.dataset.featureId, signal);
  }
}

function matchesTrait(card: HTMLElement, query: string): boolean {
  return (card.textContent ?? "").toLowerCase().includes(query);
}

function applyTraitCardFilter(
  card: HTMLElement,
  query: string,
): { eligible: boolean; visible: boolean } {
  const prefHidden = card.dataset.prefHidden === "true";
  const filterHidden = !prefHidden && !matchesTrait(card, query);
  card.dataset.filterHidden = String(filterHidden);
  card.hidden = prefHidden || filterHidden;
  return { eligible: !prefHidden, visible: !card.hidden };
}

function updateTraitFilterUi(
  catalog: HTMLElement,
  query: string,
  visible: number,
  eligible: number,
): void {
  const empty = catalog.querySelector<HTMLElement>("[data-trait-filter-empty]");
  if (empty) empty.hidden = visible > 0 || eligible === 0;
  const status = catalog.querySelector("[data-trait-filter-status]");
  if (status) {
    status.textContent = query ? `${visible} of ${eligible} match` : "";
  }
}

function applyTraitFilter(input: HTMLInputElement): void {
  const catalog = input.closest<HTMLElement>(".trait-catalog");
  if (!catalog) return;
  const query = input.value.trim().toLowerCase();
  const cards = Array.from(
    catalog.querySelectorAll<HTMLElement>(":scope > .entry-card-block"),
  );
  const stats = cards.map((card) => applyTraitCardFilter(card, query));
  const eligible = stats.filter((item) => item.eligible).length;
  const visible = stats.filter((item) => item.visible).length;
  updateTraitFilterUi(catalog, query, visible, eligible);
}

function clearTraitFilter(wrapper: HTMLElement): void {
  const input = wrapper.querySelector<HTMLInputElement>("[data-trait-filter]");
  if (!input) return;
  input.value = "";
  applyTraitFilter(input);
}

function scrollWhenExpanded(wrapper: HTMLElement, target: HTMLElement): void {
  const scroll = () => target.scrollIntoView?.({ block: "start" });
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    requestAnimationFrame(scroll);
    return;
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    wrapper.removeEventListener("transitionend", onEnd);
    scroll();
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === wrapper && event.propertyName === "max-height") {
      finish();
    }
  };
  wrapper.addEventListener("transitionend", onEnd);
  setTimeout(finish, 300);
}

/** Make an anchor target inside a trait catalog visible. */
function revealTraitAnchor(id: string): void {
  const target = id ? document.getElementById(id) : null;
  const wrapper = target?.closest<HTMLElement>(".trait-catalog-wrapper");
  if (!target || !wrapper || target.dataset.prefHidden === "true") return;
  if (target.hidden) clearTraitFilter(wrapper);
  const btn = document.querySelector<HTMLButtonElement>(
    `.trait-catalog-toggle[aria-controls="${wrapper.id}"]`,
  );
  if (!btn || btn.hidden || btn.getAttribute("aria-expanded") !== "false") {
    return;
  }
  setCollapsibleState(btn, wrapper, true, btn.dataset.featureId);
  scrollWhenExpanded(wrapper, target);
}

function revealCurrentHash(): void {
  revealTraitAnchor(decodeURIComponent(window.location.hash.slice(1)));
}

function handleClick(event: Event): void {
  const link = (event.target as Element).closest?.('a[href^="#"]');
  if (!link) return;
  const outline = link.closest<HTMLDetailsElement>("details.sphere-mobile-toc");
  if (outline) outline.open = false;
  const rawHash = link.getAttribute("href")?.slice(1) ?? "";
  try {
    revealTraitAnchor(decodeURIComponent(rawHash));
  } catch {
    revealTraitAnchor(rawHash);
  }
}

function handleInput(event: Event): void {
  const input = event.target;
  if (input instanceof HTMLInputElement && "traitFilter" in input.dataset) {
    applyTraitFilter(input);
  }
}

export function teardownClassPage(): void {
  controller?.abort();
  controller = null;
  boundToggles = new WeakSet();
}

export function initializeClassPage(): void {
  teardownClassPage();
  controller = new AbortController();
  const { signal } = controller;

  bindTraitCatalogs(signal);
  document.addEventListener("click", handleClick, { signal });
  document.addEventListener("input", handleInput, { signal });
  document.addEventListener(
    CLASS_FEATURES_RESET_EVENT,
    () => {
      bindTraitCatalogs(signal);
      getClientEntryPolicy().applyDomFilters(undefined, { notify: false });
    },
    { signal },
  );
  window.addEventListener("hashchange", revealCurrentHash, { signal });
  revealCurrentHash();
}

const runtimeKey = "__spheresWikiClassPageRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };
if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", teardownClassPage);
  document.addEventListener("astro:page-load", initializeClassPage);
}
