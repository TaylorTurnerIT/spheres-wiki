import { visit } from "unist-util-visit";
import { EXCLUDE_SENTINEL } from "@/core/lib/articleToc";

const ARTICLE_FILE_RE = /(?:^|\/)articles\/[^/]+\.md$/;
const SOURCE_EMPHASIS_RE = /^\(Source:\s*([^)]+)\)\s*$/i;
const SOURCE_TEXT_RE = /^(.*?)\s+\(Source:\s*([^)]+)\)\s*$/i;
const BRACKET_SUFFIX_RE = /^(.*?)\s+\[([^\]]+)\]\s*$/;
const CITATION_PATTERNS = [
  /^Spheres of /,
  /\bHB$/,
  /^[A-Z0-9][A-Za-z0-9]*:[A-Za-z0-9]+$/,
];
const SHORT_ACRONYM_RE = /^[A-Z0-9][A-Za-z0-9.-]*$/;
const SHORT_ACRONYM_MIX_RE = /(?:[A-Z].*[A-Z0-9]|[0-9][A-Z])/;
const KNOWN_WORD_CITATIONS = new Set(["Apoc", "Origin", "Warden"]);

interface MdastNode {
  type: string;
  depth?: number;
  value?: string;
  children?: MdastNode[];
}

interface VFileLike {
  path?: string | URL;
  history?: (string | URL)[];
}

function normalizeFilePath(raw: string | URL | undefined): string {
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

function isArticleFile(file: VFileLike | undefined): boolean {
  const candidates = [file?.path, file?.history?.[0]];
  return candidates.some((candidate) =>
    ARTICLE_FILE_RE.test(normalizeFilePath(candidate)),
  );
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isShortAcronymCode(token: string): boolean {
  return (
    token.length <= 12 &&
    SHORT_ACRONYM_RE.test(token) &&
    SHORT_ACRONYM_MIX_RE.test(token)
  );
}

function isDisqualifiedCitation(token: string): boolean {
  return (
    token.length < 2 ||
    token.length > 32 ||
    /^https?:\/\//i.test(token) ||
    token.includes("(") ||
    /^[a-z]/.test(token)
  );
}

function isCitationCode(token: string): boolean {
  if (isDisqualifiedCitation(token)) return false;
  if (KNOWN_WORD_CITATIONS.has(token)) return true;
  if (CITATION_PATTERNS.some((pattern) => pattern.test(token))) return true;
  return isShortAcronymCode(token);
}

function extractNodeText(node: MdastNode): string {
  if (node.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  if (!Array.isArray(node.children)) return "";
  return node.children.map(extractNodeText).join("");
}

function hasTextBefore(children: MdastNode[], endIndex: number): boolean {
  for (let i = 0; i < endIndex; i += 1) {
    if (extractNodeText(children[i]).replaceAll(EXCLUDE_SENTINEL, "").trim()) {
      return true;
    }
  }
  return false;
}

function trimTrailingTextNode(children: MdastNode[]): void {
  const last = children[children.length - 1];
  if (last?.type !== "text" || typeof last.value !== "string") return;
  last.value = last.value.trimEnd();
  if (!last.value) children.pop();
}

function makeSourceSpan(source: string): MdastNode {
  return {
    type: "html",
    value: `<span class="talent-source">${escapeHtml(source.trim())}</span>`,
  };
}

function splitEmphasisSource(children: MdastNode[]): boolean {
  const last = children[children.length - 1];
  if (last?.type !== "emphasis") return false;
  const raw = extractNodeText(last).trim();
  const match = SOURCE_EMPHASIS_RE.exec(raw);
  if (!match || !hasTextBefore(children, children.length - 1)) return false;

  children.pop();
  trimTrailingTextNode(children);
  children.push(makeSourceSpan(match[1]));
  return true;
}

function matchTrailingCitation(
  cleaned: string,
): { before: string; citation: string } | null {
  const sourceMatch = SOURCE_TEXT_RE.exec(cleaned);
  if (sourceMatch) {
    return { before: sourceMatch[1], citation: sourceMatch[2] };
  }
  const bracketMatch = BRACKET_SUFFIX_RE.exec(cleaned);
  if (bracketMatch && isCitationCode(bracketMatch[2].trim())) {
    return { before: bracketMatch[1], citation: bracketMatch[2] };
  }
  return null;
}

function splitTrailingTextCitation(children: MdastNode[]): boolean {
  const last = children[children.length - 1];
  if (last?.type !== "text" || typeof last.value !== "string") return false;

  const hasExclude = last.value.includes(EXCLUDE_SENTINEL);
  const matched = matchTrailingCitation(
    last.value.replaceAll(EXCLUDE_SENTINEL, ""),
  );
  if (!matched) return false;

  const trimmedBefore = matched.before.trimEnd();
  if (!trimmedBefore && !hasTextBefore(children, children.length - 1)) {
    return false;
  }

  const nextValue = hasExclude
    ? `${EXCLUDE_SENTINEL}${trimmedBefore}`
    : trimmedBefore;
  if (nextValue) {
    last.value = nextValue;
  } else {
    children.pop();
  }
  children.push(makeSourceSpan(matched.citation));
  return true;
}

function normalizeHeadingDepth(
  rawDepth: number,
  stack: Array<{ raw: number; normalized: number }>,
): number {
  while (stack.length > 0 && stack[stack.length - 1].raw >= rawDepth) {
    stack.pop();
  }
  const normalized =
    stack.length === 0
      ? rawDepth
      : Math.min(rawDepth, stack[stack.length - 1].normalized + 1);
  stack.push({ raw: rawDepth, normalized });
  return normalized;
}

/**
 * Remark plugin scoped strictly to article Markdown files:
 * 1. Normalizes skipped heading levels downward so headings never jump more
 *    than +1 depth per step while keeping same-level siblings aligned.
 * 2. Splits trailing citation codes (`[Key]`) and `*(Source: ...)*` /
 *    `(Source: ...)` suffixes into inline `<span class="talent-source">` nodes
 *    so Astro's heading collector excludes them from slugs and TOC labels.
 */
export default function remarkArticleHeadings() {
  return (tree: any, file: VFileLike) => {
    if (!isArticleFile(file)) return;

    const depthStack: Array<{ raw: number; normalized: number }> = [];
    visit(tree, "heading", (node: MdastNode) => {
      if (typeof node.depth === "number") {
        node.depth = normalizeHeadingDepth(node.depth, depthStack);
      }
      if (!Array.isArray(node.children) || node.children.length === 0) return;
      if (!splitEmphasisSource(node.children)) {
        splitTrailingTextCitation(node.children);
      }
    });
  };
}
