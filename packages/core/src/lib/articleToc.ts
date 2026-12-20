/** Invisible marker `remarkStripTocFlags` substitutes for `{.toc-exclude}`.
 *  Survives into Astro's `headings` array (unlike plain stripping, which
 *  runs before Astro collects headings) but renders as nothing on the page. */
export const EXCLUDE_SENTINEL = "​";

export interface TocNode {
  id: string;
  label: string;
  depth: number;
  children: TocNode[];
}

export interface RenderedHeading {
  depth: number;
  slug: string;
  text: string;
}

/**
 * Turns Astro's flat `headings` array (from `render(entry)`) into a nested
 * tree. A heading becomes a child of the nearest still-open ancestor with a
 * strictly shallower depth; otherwise it starts a new root. This handles
 * non-monotonic depth jumps (h2 -> h5 directly, a later h2 sibling after a
 * deep h3 subtree, etc.) with no fixed level mapping.
 */
export function buildTocTree(headings: RenderedHeading[]): TocNode[] {
  const filtered = headings.filter((h) => !h.text.includes(EXCLUDE_SENTINEL));
  if (filtered.length === 0) return [];

  // Promote the shallowest depth present to root level when an article has no
  // H1/H2 headings (e.g. H3/H4-only articles like skill-rules.md).
  const minDepth = Math.min(...filtered.map((h) => h.depth));
  const rootThreshold = Math.max(2, minDepth);

  const roots: TocNode[] = [];
  const stack: TocNode[] = [];

  for (const h of filtered) {
    // Promote headings at or shallower than rootThreshold to root (depth 2),
    // while preserving deeper heading depths so sub-levels nest cleanly.
    const depth = h.depth <= rootThreshold ? 2 : h.depth;

    const label = h.text.replaceAll(EXCLUDE_SENTINEL, "").trim();
    const node: TocNode = { id: h.slug, label, depth, children: [] };

    while (stack.length && stack[stack.length - 1].depth >= depth) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }

  return roots;
}

function flattenTocChildren(
  nodes: TocNode[],
): Array<{ id: string; label: string }> {
  return nodes.flatMap((node) => [
    { id: node.id, label: node.label },
    ...flattenTocChildren(node.children),
  ]);
}

export function toMobileTocItems(items: TocNode[]) {
  return items.map((item) => ({
    id: item.id,
    label: item.label,
    children: flattenTocChildren(item.children),
  }));
}
