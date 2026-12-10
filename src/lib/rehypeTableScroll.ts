/**
 * Rehype plugin that wraps rendered Markdown `<table>` elements in
 * `<div class="table-scroll">` so wide tables scroll horizontally on narrow
 * viewports. Skips tables already inside `.table-scroll`, `.class-table-wrap`,
 * or `.browse-table-wrap`.
 */

const SKIP_WRAPPER_CLASSES = new Set([
  "table-scroll",
  "class-table-wrap",
  "browse-table-wrap",
]);

const STANDALONE_RAW_TABLE_RE = /^\s*<table\b[\s\S]*<\/table>\s*$/i;

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function hasSkipWrapperClass(node: HastNode): boolean {
  const raw = node.properties?.className ?? node.properties?.class;
  if (Array.isArray(raw)) {
    return raw.some(
      (cls) => typeof cls === "string" && SKIP_WRAPPER_CLASSES.has(cls),
    );
  }
  if (typeof raw === "string") {
    return raw.split(/\s+/).some((cls) => SKIP_WRAPPER_CLASSES.has(cls));
  }
  return false;
}

function createTableScrollWrapper(tableNode: HastNode): HastNode {
  return {
    type: "element",
    tagName: "div",
    properties: { className: ["table-scroll"] },
    children: [tableNode],
  };
}

function isTableElement(node: HastNode): boolean {
  return node.type === "element" && node.tagName?.toLowerCase() === "table";
}

function isStandaloneRawTable(node: HastNode): boolean {
  return (
    node.type === "raw" &&
    typeof node.value === "string" &&
    STANDALONE_RAW_TABLE_RE.test(node.value)
  );
}

function wrapTablesInNode(node: HastNode, insideWrapper: boolean): void {
  if (!Array.isArray(node.children)) return;

  for (let i = 0; i < node.children.length; i += 1) {
    const child = node.children[i];
    if (isTableElement(child) || isStandaloneRawTable(child)) {
      if (!insideWrapper) {
        node.children[i] = createTableScrollWrapper(child);
      }
      continue;
    }

    if (child.type === "element") {
      wrapTablesInNode(child, insideWrapper || hasSkipWrapperClass(child));
    }
  }
}

export default function rehypeTableScroll() {
  return (tree: any) => {
    wrapTablesInNode(tree as HastNode, false);
  };
}
