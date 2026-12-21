import { visit } from "unist-util-visit";

const HEADING_TAG_RE = /^h([1-6])$/i;

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: readonly HastNode[];
}

interface HastElement {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
}

export function extractHastText(node: {
  type?: string;
  value?: string;
  children?: readonly {
    type?: string;
    value?: string;
    children?: readonly unknown[];
  }[];
}): string {
  if (node?.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  if (!Array.isArray(node?.children)) return "";
  let out = "";
  for (const child of node.children) {
    out += extractHastText(
      child as {
        type?: string;
        value?: string;
        children?: readonly {
          type?: string;
          value?: string;
          children?: readonly unknown[];
        }[];
      },
    );
  }
  return out;
}

export function slugifyHeading(text: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

interface VFileLike {
  path?: string | URL;
  history?: (string | URL)[];
}

interface NormalizeHeadingsOptions {
  minDepth?: number;
  resolveMinDepth?: (filePath: string) => number | null;
  preserveVisualSize?: boolean;
}

export function normalizeVFilePath(raw: string | URL | undefined): string {
  if (!raw) return "";
  if (raw instanceof URL) return raw.pathname.replace(/\\/g, "/");
  if (raw.startsWith("file://")) {
    try {
      return new URL(raw).pathname.replace(/\\/g, "/");
    } catch {
      return raw.replace(/\\/g, "/");
    }
  }
  return raw.replace(/\\/g, "/");
}

function resolveTargetMinDepth(
  options: NormalizeHeadingsOptions | undefined,
  file: VFileLike | undefined,
): number | null {
  if (typeof options?.minDepth === "number") return options.minDepth;
  if (!options?.resolveMinDepth) return null;
  const candidates = [file?.path, file?.history?.[0]];
  for (const candidate of candidates) {
    const normalized = normalizeVFilePath(candidate);
    if (!normalized) continue;
    const resolved = options.resolveMinDepth(normalized);
    if (typeof resolved === "number") return resolved;
  }
  return null;
}

const VISUAL_HEADING_CLASSES: Readonly<Record<number, string>> = {
  2: "prose-heading-as-h2",
  3: "prose-heading-as-h3",
  4: "prose-heading-as-h4",
  5: "prose-heading-as-h5",
  6: "prose-heading-as-h6",
};

function addHeadingVisualClass(node: HastElement, rawDepth: number): void {
  const cls = VISUAL_HEADING_CLASSES[rawDepth];
  if (!cls) return;
  node.properties ??= {};
  const existing = node.properties.className;
  if (Array.isArray(existing)) {
    if (!existing.includes(cls)) existing.push(cls);
    return;
  }
  if (typeof existing === "string" && existing.trim()) {
    const parts = existing.trim().split(/\s+/);
    if (!parts.includes(cls)) parts.push(cls);
    node.properties.className = parts;
    return;
  }
  node.properties.className = [cls];
}

function nextNormalizedDepth(
  rawDepth: number,
  minDepth: number,
  stack: Array<{ raw: number; normalized: number }>,
): number {
  while (stack.length > 0 && stack[stack.length - 1].raw >= rawDepth) {
    stack.pop();
  }
  const normalized =
    stack.length === 0
      ? minDepth
      : Math.min(6, stack[stack.length - 1].normalized + 1);
  stack.push({ raw: rawDepth, normalized });
  return normalized;
}

/**
 * Returns true if any heading in a sequence falls below `minDepth`, starts deeper
 * than `minDepth`, or jumps by more than one heading level.
 */
export function hasHeadingHierarchySkip(
  headings: ReadonlyArray<{ depth: number }>,
  minDepth = 2,
): boolean {
  let prev = 0;
  for (const heading of headings) {
    const depth = heading.depth;
    if (depth < minDepth) return true;
    if (prev === 0 && depth > minDepth) return true;
    if (prev > 0 && depth > prev + 1) return true;
    prev = depth;
  }
  return false;
}

/**
 * Rehype plugin that normalizes heading levels so no heading falls below
 * `minDepth` or jumps by more than +1 depth per step, while attaching
 * `.prose-heading-as-h{raw}` to preserve original visual typography.
 */
export default function rehypeNormalizeHeadings(
  options?: NormalizeHeadingsOptions,
) {
  const preserveVisualSize = options?.preserveVisualSize !== false;
  return (tree: HastNode, file?: VFileLike) => {
    const minDepth = resolveTargetMinDepth(options, file);
    if (minDepth === null) return;

    const stack: Array<{ raw: number; normalized: number }> = [];
    visit(tree, "element", (node: HastElement) => {
      const match =
        typeof node.tagName === "string"
          ? HEADING_TAG_RE.exec(node.tagName)
          : null;
      if (!match) return;
      const raw = Number(match[1]);
      const normalized = nextNormalizedDepth(raw, minDepth, stack);
      if (normalized === raw) return;
      node.tagName = `h${normalized}`;
      if (preserveVisualSize) {
        addHeadingVisualClass(node, raw);
      }
    });
  };
}
