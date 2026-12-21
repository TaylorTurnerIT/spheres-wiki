/**
 * Pure filtering, URL parameter parsing, and shared selector constants for
 * `/{system}/{sphere}/` and generic catalog hub pages. Side-effect free.
 */
import { type CardView, DEFAULT_CARD_VIEW } from "./preferencesUi";

export const CATALOG_PAGE_SELECTOR = "[data-catalog-page], [data-sphere-page]";
export const CATALOG_ROOT_SELECTOR =
  "[data-catalog-root], [data-sphere-catalog]";
export const CATALOG_CARD_SELECTOR =
  "[data-catalog-card], [data-sphere-catalog-card]";
export const FILTER_DEBOUNCE_MS = 120;

export interface SphereFilterState {
  q: string;
  tier: string;
  tag: string;
  book: string;
  view: CardView;
}

export const DEFAULT_STATE: SphereFilterState = {
  q: "",
  tier: "all",
  tag: "all",
  book: "all",
  view: DEFAULT_CARD_VIEW,
};

const cardSearchCache = new WeakMap<HTMLElement, string>();

export function normalizeQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

function getCardSearchText(card: HTMLElement): string {
  const cached = cardSearchCache.get(card);
  if (cached !== undefined) return cached;
  const text = (card.textContent ?? "").replace(/\s+/g, " ").toLowerCase();
  cardSearchCache.set(card, text);
  return text;
}

export function hasActiveFilters(state: SphereFilterState): boolean {
  return (
    state.q.length > 0 ||
    state.tier !== "all" ||
    state.tag !== "all" ||
    state.book !== "all"
  );
}

/** Return whether a catalog card matches the current filter state. */
export function matchesSphereCard(
  card: HTMLElement,
  state: SphereFilterState,
): boolean {
  if (card.dataset.prefHidden === "true") return false;
  if (state.tier !== "all" && card.dataset.entryTier !== state.tier) {
    return false;
  }
  if (state.book !== "all" && card.dataset.entryBook !== state.book) {
    return false;
  }
  if (state.tag !== "all") {
    const tags = (card.dataset.entryTags ?? "").split(",");
    if (!tags.includes(state.tag)) return false;
  }
  if (state.q && !getCardSearchText(card).includes(state.q)) {
    return false;
  }
  return true;
}

export function parseView(
  raw: string | null | undefined,
  fallback: CardView = DEFAULT_CARD_VIEW,
): CardView {
  if (raw === "compact") return "compact";
  if (raw === "full") return "full";
  return fallback;
}

/** Parse catalog filter parameters from a URL query string against valid facets. */
export function readStateFromUrl(
  search: string,
  validTiers: Set<string>,
  validTags: Set<string>,
  validBooks: Set<string>,
  defaultView: CardView = DEFAULT_CARD_VIEW,
): SphereFilterState {
  const params = new URLSearchParams(search);
  const q = normalizeQuery(params.get("q") ?? "");
  const tierParam = params.get("tier") ?? "all";
  const tagParam = params.get("tag") ?? "all";
  const bookParam = params.get("book") ?? "all";
  const viewParam = parseView(params.get("view"), defaultView);

  return {
    q,
    tier: validTiers.has(tierParam) ? tierParam : "all",
    tag: validTags.has(tagParam) ? tagParam : "all",
    book: validBooks.has(bookParam) ? bookParam : "all",
    view: viewParam,
  };
}

/** Serialize non-default catalog filter state into URL search params. */
export function buildFilterSearchParams(
  state: SphereFilterState,
  defaultView: CardView = DEFAULT_CARD_VIEW,
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.tier !== "all") params.set("tier", state.tier);
  if (state.tag !== "all") params.set("tag", state.tag);
  if (state.book !== "all") params.set("book", state.book);
  if (state.view !== defaultView) params.set("view", state.view);
  return params;
}
