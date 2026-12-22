// Client-safe browse table column descriptors and row types for @spheres-wiki/core.
// Kept separate from `browseRow.ts` so client scripts never pull `virtual:wiki-config/site`.

/** Rows rendered into the static HTML; the tail is served by the catalog's
    data.json and rendered client-side. */
export const BROWSE_SSR_CAP = 300;

export type BrowseOption = { value: string; text: string };

export type BrowseDetailTooltip = {
  key: string;
  title: string;
  text: string;
  ariaLabel?: string;
};

type BrowseColumnKind = "name" | "tags" | "system" | "text" | "summary";

export type BrowseSortType = "text" | "number" | "price";

export interface BrowseColumn {
  key: string;
  label: string;
  kind: BrowseColumnKind;
  width?: string;
  className?: string;
  /** How this column sorts when clicked. Defaults to `"price"` for `key === "price"`, otherwise `"text"`. */
  sortType?: BrowseSortType;
  /** Whether clicking the column header sorts by this column. Defaults to `true`. */
  sortable?: boolean;
}

export function resolveColumnSortType(
  col: Pick<BrowseColumn, "key" | "sortType">,
): BrowseSortType {
  if (col.sortType) return col.sortType;
  return col.key === "price" ? "price" : "text";
}

export const DEFAULT_BROWSE_COLUMNS: readonly BrowseColumn[] = [
  {
    key: "name",
    label: "Name",
    kind: "name",
    width: "20%",
    className: "browse-cell-name",
  },
  {
    key: "tags",
    label: "Tags",
    kind: "tags",
    width: "20%",
    className: "browse-cell-tags",
  },
  {
    key: "prerequisites",
    label: "Prerequisites",
    kind: "text",
    width: "25%",
    className: "browse-cell-prereq",
  },
  {
    key: "summary",
    label: "Summary",
    kind: "summary",
    width: "35%",
    className: "browse-cell-summary",
  },
];

export function browseColumnClass(
  col: Pick<BrowseColumn, "key" | "kind" | "className">,
): string {
  if (col.className) return col.className;
  if (col.kind === "name") return "browse-cell-name";
  if (col.kind === "tags") return "browse-cell-tags";
  if (col.kind === "system") return "browse-cell-system";
  if (col.kind === "summary") return "browse-cell-summary";
  return `browse-cell-${col.key}`;
}

export interface BrowseRow {
  /** Unique row key — the canonical href. */
  key: string;
  id: string;
  name: string;
  /** Optional tag id when column 1 renders as a TagBadge instead of plain link text. */
  nameTagId?: string;
  system: string;
  /** Multi-system entries (e.g. `/tags/`): overrides single `system` badge + filter data. */
  systems?: string[];
  /** CSS namespace key for `--clr-ns` coloring. */
  cssKey: string;
  category: string;
  categoryLabel: string;
  sphere?: string;
  sphereLabel?: string;
  sourceBook: string;
  sourceBookTitle: string;
  provenance: string;
  /** Full tag ids carried for filtering (`data-tags`) and filter option lists. */
  tags: string[];
  /** Optional subset of `tags` rendered in the Tags column; defaults to `tags`. */
  displayTags?: string[];
  /** Per-column plain-text cell values keyed by `BrowseColumn.key`. */
  cells?: Record<string, string>;
  /** Optional per-column hrefs keyed by `BrowseColumn.key` (rendered as plain text links). */
  cellLinks?: Record<string, string>;
  /** Optional per-column tooltips keyed by `BrowseColumn.key`. */
  cellTooltips?: Record<string, BrowseDetailTooltip>;
  /** Fallback detail text for default 4-column tables. */
  detail?: string;
  /** Optional portal tooltip attached to the fallback detail text. */
  detailTooltip?: BrowseDetailTooltip;
  summary: string;
  /** Optional trusted HTML summary (rendered via `set:html`, falls back to `summary`). */
  summaryHtml?: string;
  href: string;
  /** Sort key for price ordering; absent when the price is not a number. */
  priceValue?: number;
  /** More text that the search box matches. */
  extraSearch?: string;
}

/** A row that names its third column `detail`, `prerequisites` (feats), or uses `cells`. */
export type BrowseTableRow = BrowseRow & { prerequisites?: string };
