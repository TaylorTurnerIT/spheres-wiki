// Per-request SSR collector for deduplicating repeated TagBadge tooltips into
// one non-executable `<script type="application/json" id="tag-tooltip-map">` per page.

export interface TagTooltipEntry {
  readonly n: string;
  readonly d?: string;
  readonly s?: string;
}

const TOOLTIP_MAP_SYMBOL = Symbol.for("spheres-wiki:tag-tooltip-map");

type LocalsWithTooltips = Record<symbol, Map<string, TagTooltipEntry>>;

export function initTagTooltipCollector(locals: object): void {
  (locals as LocalsWithTooltips)[TOOLTIP_MAP_SYMBOL] = new Map();
}

export function registerTagTooltip(
  locals: object | undefined,
  key: string,
  entry: TagTooltipEntry,
): boolean {
  const map = (locals as LocalsWithTooltips | undefined)?.[TOOLTIP_MAP_SYMBOL];
  if (!map) return false;
  if (!map.has(key)) {
    map.set(key, entry);
  }
  return true;
}

export function getTagTooltipMap(
  locals: object | undefined,
): ReadonlyMap<string, TagTooltipEntry> | undefined {
  return (locals as LocalsWithTooltips | undefined)?.[TOOLTIP_MAP_SYMBOL];
}
