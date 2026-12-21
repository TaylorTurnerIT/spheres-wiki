/**
 * Post-sanitization rehype plugin that upgrades `Author's Note:` and
 * `Wiki Note:` paragraphs (and blockquotes starting with them) into semantic
 * `<aside class="note-callout note-callout--{author|wiki}">` callout blocks
 * referencing Game-icons.net sprite symbols (`#ui-feather`, `#ui-bookmarklet`).
 *
 * Runs AFTER `rehypeSanitizeContent` so untrusted markdown never needs wider
 * `<aside>` or `<svg><use>` sanitization rules.
 */

type NoteKind = "author" | "wiki";

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

interface ParsedNoteLabel {
  kind: NoteKind;
  label: string;
  matchedLength: number;
  hasColon: boolean;
}

const NOTE_META: Record<NoteKind, { title: string; symbol: string }> = {
  author: { title: "Author's Note", symbol: "#ui-feather" },
  wiki: { title: "Wiki Note", symbol: "#ui-bookmarklet" },
};

const NOTE_PREFIX_RE =
  /^(author(?:['’]?s|s['’]?)?|wiki)\s+note(?:\s*(?:\(([^)]+)\)|[-–—]\s*([^:\n]+)))?\s*(:)?\s*/i;

const LEADING_COLON_WS_RE = /^\s*:\s*/;
const LEADING_WS_RE = /^\s+/;

function isElement(node: HastNode | undefined, tagName?: string): boolean {
  if (node?.type !== "element") return false;
  return tagName ? node.tagName?.toLowerCase() === tagName : true;
}

function isWhitespaceText(node: HastNode | undefined): boolean {
  return (
    node?.type === "text" &&
    typeof node.value === "string" &&
    node.value.trim() === ""
  );
}

function firstNonEmptyIndex(children: readonly HastNode[]): number {
  for (let i = 0; i < children.length; i += 1) {
    if (!isWhitespaceText(children[i])) return i;
  }
  return -1;
}

function parseNotePrefix(text: string): ParsedNoteLabel | null {
  const m = NOTE_PREFIX_RE.exec(text);
  if (!m) return null;
  const kind: NoteKind = m[1].toLowerCase().startsWith("author")
    ? "author"
    : "wiki";
  const qualifier = (m[2] ?? m[3] ?? "").trim();
  const baseTitle = NOTE_META[kind].title;
  const label = qualifier ? `${baseTitle} — ${qualifier}` : baseTitle;
  return {
    kind,
    label,
    matchedLength: m[0].length,
    hasColon: Boolean(m[4]),
  };
}

function findDeepestFirstText(node: HastNode): {
  parent: HastNode;
  index: number;
  node: HastNode;
} | null {
  if (!Array.isArray(node.children)) return null;
  const idx = firstNonEmptyIndex(node.children);
  if (idx === -1) return null;
  const child = node.children[idx];
  if (child.type === "text" && typeof child.value === "string") {
    return { parent: node, index: idx, node: child };
  }
  if (isElement(child, "strong") || isElement(child, "em")) {
    return findDeepestFirstText(child);
  }
  return null;
}

function hasAnyVisibleContent(node: HastNode): boolean {
  if (node.type === "text") {
    return typeof node.value === "string" && node.value.trim().length > 0;
  }
  if (node.type !== "element") return false;
  if (node.tagName === "br" || node.tagName === "hr") return false;
  if (!Array.isArray(node.children) || node.children.length === 0) return false;
  return node.children.some(hasAnyVisibleContent);
}

function trimLeadingText(children: HastNode[], stripColon: boolean): void {
  const idx = firstNonEmptyIndex(children);
  if (idx === -1) return;
  const next = children[idx];
  if (next.type !== "text" || typeof next.value !== "string") return;
  const re = stripColon ? LEADING_COLON_WS_RE : LEADING_WS_RE;
  next.value = next.value.replace(re, "");
  if (next.value.length === 0) {
    children.splice(idx, 1);
  }
}

function nextSiblingStartsWithColon(
  children: readonly HastNode[],
  afterIndex: number,
): boolean {
  for (let i = afterIndex + 1; i < children.length; i += 1) {
    const sibling = children[i];
    if (isWhitespaceText(sibling)) continue;
    return (
      sibling.type === "text" &&
      typeof sibling.value === "string" &&
      LEADING_COLON_WS_RE.test(sibling.value)
    );
  }
  return false;
}

function stripPlainTextNotePrefix(
  children: HastNode[],
  idx: number,
  first: HastNode,
): { kind: NoteKind; label: string } | null {
  if (first.type !== "text" || typeof first.value !== "string") return null;
  const parsed = parseNotePrefix(first.value);
  if (!parsed?.hasColon) return null;
  first.value = first.value.slice(parsed.matchedLength);
  if (first.value.length === 0) children.splice(idx, 1);
  return { kind: parsed.kind, label: parsed.label };
}

function stripFormattedNotePrefix(
  children: HastNode[],
  idx: number,
  first: HastNode,
): { kind: NoteKind; label: string } | null {
  if (!isElement(first, "strong") && !isElement(first, "em")) return null;
  const leaf = findDeepestFirstText(first);
  if (!leaf || typeof leaf.node.value !== "string") return null;

  const parsed = parseNotePrefix(leaf.node.value);
  if (!parsed) return null;

  const remaining = leaf.node.value.slice(parsed.matchedLength);
  const colonOutside =
    !parsed.hasColon &&
    remaining.trim().length === 0 &&
    nextSiblingStartsWithColon(children, idx);

  if (!parsed.hasColon && !colonOutside) return null;

  leaf.node.value = remaining;
  if (!hasAnyVisibleContent(first)) {
    children.splice(idx, 1);
    trimLeadingText(children, colonOutside);
  } else {
    trimLeadingText(leaf.parent.children ?? [], false);
  }

  return { kind: parsed.kind, label: parsed.label };
}

function stripParagraphNotePrefix(
  p: HastNode,
): { kind: NoteKind; label: string } | null {
  if (!isElement(p, "p") || !Array.isArray(p.children)) return null;
  const idx = firstNonEmptyIndex(p.children);
  if (idx === -1) return null;
  const first = p.children[idx];
  return (
    stripPlainTextNotePrefix(p.children, idx, first) ??
    stripFormattedNotePrefix(p.children, idx, first)
  );
}

function buildCalloutAside(
  kind: NoteKind,
  label: string,
  bodyNodes: HastNode[],
): HastNode {
  const { symbol } = NOTE_META[kind];
  return {
    type: "element",
    tagName: "aside",
    properties: { className: ["note-callout", `note-callout--${kind}`] },
    children: [
      {
        type: "element",
        tagName: "div",
        properties: { className: ["note-callout-head"] },
        children: [
          {
            type: "element",
            tagName: "svg",
            properties: {
              className: ["note-callout-icon"],
              viewBox: "0 0 512 512",
              ariaHidden: "true",
            },
            children: [
              {
                type: "element",
                tagName: "use",
                properties: { href: symbol },
                children: [],
              },
            ],
          },
          {
            type: "element",
            tagName: "span",
            properties: { className: ["note-callout-label"] },
            children: [{ type: "text", value: label }],
          },
        ],
      },
      {
        type: "element",
        tagName: "div",
        properties: { className: ["note-callout-body"] },
        children: bodyNodes,
      },
    ],
  };
}

function tryUpgradeBlockquote(node: HastNode): HastNode | null {
  if (!isElement(node, "blockquote") || !Array.isArray(node.children)) {
    return null;
  }
  const firstIdx = firstNonEmptyIndex(node.children);
  if (firstIdx === -1) return null;
  // Clone before stripping so label-only blockquotes never mutate the input AST.
  const firstClone = structuredClone(node.children[firstIdx]);
  const matched = stripParagraphNotePrefix(firstClone);
  if (!matched) return null;

  const bodyNodes: HastNode[] = [];
  for (let i = 0; i < node.children.length; i += 1) {
    const child = i === firstIdx ? firstClone : node.children[i];
    if (isWhitespaceText(child)) continue;
    if (i === firstIdx && !hasAnyVisibleContent(child)) continue;
    bodyNodes.push(child);
  }
  if (bodyNodes.length === 0) return null;
  return buildCalloutAside(matched.kind, matched.label, bodyNodes);
}

function tryUpgradeParagraph(node: HastNode): HastNode | null {
  // Clone before stripping so label-only paragraphs never mutate into empty <p></p>.
  const candidate = structuredClone(node);
  const matched = stripParagraphNotePrefix(candidate);
  if (!matched || !hasAnyVisibleContent(candidate)) return null;
  return buildCalloutAside(matched.kind, matched.label, [candidate]);
}

function hasClass(node: HastNode, className: string): boolean {
  const raw = node.properties?.className ?? node.properties?.class;
  if (Array.isArray(raw)) return raw.includes(className);
  if (typeof raw === "string") return raw.split(/\s+/).includes(className);
  return false;
}

function transformChildren(node: HastNode): void {
  if (!Array.isArray(node.children)) return;
  for (let i = 0; i < node.children.length; i += 1) {
    const child = node.children[i];
    if (child.type !== "element") continue;
    if (hasClass(child, "note-callout")) continue;

    const upgraded = tryUpgradeBlockquote(child) ?? tryUpgradeParagraph(child);
    if (upgraded) {
      node.children[i] = upgraded;
      continue;
    }

    transformChildren(child);
  }
}

export default function rehypeNoteCallouts() {
  return (tree: unknown) => {
    transformChildren(tree as HastNode);
  };
}
