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

function escapeAttrValue(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/([ #;?%&,.+*~':"!^$[\]()=>|/@\\])/g, "\\$1");
}

function safeDecodeHash(rawHash: string): string {
  try {
    return decodeURIComponent(rawHash);
  } catch {
    return rawHash;
  }
}

function scrollWhenExpanded(
  wrapper: HTMLElement,
  target: HTMLElement,
  signal: AbortSignal,
): void {
  if (signal.aborted) return;
  const scroll = () => {
    if (!signal.aborted) target.scrollIntoView?.({ block: "start" });
  };
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    const rafId = requestAnimationFrame(scroll);
    signal.addEventListener("abort", () => cancelAnimationFrame(rafId), {
      once: true,
    });
    return;
  }
  let done = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    done = true;
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
      timeoutId = undefined;
    }
    wrapper.removeEventListener("transitionend", onEnd);
    signal.removeEventListener("abort", cleanup);
  };
  const finish = () => {
    if (done || signal.aborted) return;
    cleanup();
    scroll();
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === wrapper && event.propertyName === "max-height") {
      finish();
    }
  };
  wrapper.addEventListener("transitionend", onEnd, { signal });
  timeoutId = setTimeout(finish, 300);
  signal.addEventListener("abort", cleanup, { once: true });
}

function findCatalogToggle(controlsId: string): HTMLButtonElement | null {
  try {
    return document.querySelector<HTMLButtonElement>(
      `.trait-catalog-toggle[aria-controls="${escapeAttrValue(controlsId)}"]`,
    );
  } catch {
    // Fallback for environments whose CSS selector parser rejects `\"` inside quoted attributes.
    return (
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          ".trait-catalog-toggle[aria-controls]",
        ),
      ).find((el) => el.getAttribute("aria-controls") === controlsId) ?? null
    );
  }
}

/** Make an anchor target inside a trait catalog visible. */
function revealTraitAnchor(id: string, signal: AbortSignal): void {
  const target = id ? document.getElementById(id) : null;
  const wrapper = target?.closest<HTMLElement>(".trait-catalog-wrapper");
  if (!target || !wrapper || target.dataset.prefHidden === "true") return;
  if (target.hidden) clearTraitFilter(wrapper);
  const btn = findCatalogToggle(wrapper.id);
  if (!btn || btn.hidden || btn.getAttribute("aria-expanded") !== "false") {
    return;
  }
  setCollapsibleState(btn, wrapper, true, btn.dataset.featureId);
  scrollWhenExpanded(wrapper, target, signal);
}

function revealCurrentHash(signal: AbortSignal): void {
  revealTraitAnchor(safeDecodeHash(window.location.hash.slice(1)), signal);
}

function handleClick(event: Event, signal: AbortSignal): void {
  const link = (event.target as Element).closest?.('a[href^="#"]');
  if (!link) return;
  const outline = link.closest<HTMLDetailsElement>("details.sphere-mobile-toc");
  if (outline) outline.open = false;
  const rawHash = link.getAttribute("href")?.slice(1) ?? "";
  revealTraitAnchor(safeDecodeHash(rawHash), signal);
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
  document.addEventListener("click", (event) => handleClick(event, signal), {
    signal,
  });
  document.addEventListener("input", handleInput, { signal });
  document.addEventListener(
    CLASS_FEATURES_RESET_EVENT,
    () => {
      bindTraitCatalogs(signal);
      getClientEntryPolicy().applyDomFilters(undefined, { notify: false });
    },
    { signal },
  );
  window.addEventListener("hashchange", () => revealCurrentHash(signal), {
    signal,
  });
  revealCurrentHash(signal);
}

const runtimeKey = "__spheresWikiClassPageRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };
if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", teardownClassPage);
  document.addEventListener("astro:page-load", initializeClassPage);
}
