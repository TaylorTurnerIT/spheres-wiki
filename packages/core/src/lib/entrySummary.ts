/**
 * Build-time plain-text 1-line summary extractor for entry Markdown bodies.
 *
 * Strips metadata lines, non-prose blocks, and card field labels, converts
 * inline Markdown to plain text, and extracts the first sentence capped at a
 * word boundary.
 */

const MAX_SUMMARY_LENGTH = 160;

const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
const HTML_TABLE_RE = /<table\b[\s\S]*?<\/table>/gi;
const HTML_SOURCE_P_RE =
  /<p\b[^>]*\bclass\s*=\s*["'][^"']*\bsource\b[^"']*["'][^>]*>[\s\S]*?<\/p>/gi;
const FENCED_CODE_RE = /```[\s\S]*?```/g;

const HEADING_LINE_RE = /^#{1,6}\s/;
const HR_LINE_RE = /^(?:[-*_]\s*){3,}$/;
const BLOCKQUOTE_LINE_RE = /^>/;
const TABLE_LINE_RE = /^\|/;
const TABLE_SEP_RE = /^:?-{3,}:?(?:\s*\|\s*:?-{3,}:?)+$/;
const SOURCE_LINE_RE = /^(?:\*{1,2}|_{1,2})?Source\s*:/i;
const PREREQ_LINE_RE =
  /^(?:\*{1,2}|_{1,2})?Prerequisites?(?:\*{1,2}|_{1,2})?\s*:/i;

const PREREQ_MARKER_RE =
  /^\s*(?:\*\*|__)?Prerequisites?(?:\(s\))?(?::(?:\*\*|__)?|(?:\*\*|__)\s*:)/im;

/** Detect whether an entry's markdown body declares a Prerequisites line. */
export function hasEntryPrerequisites(body: string | undefined): boolean {
  return typeof body === "string" && PREREQ_MARKER_RE.test(body);
}

const LEADING_LABEL_RE =
  /^(?:\*{1,2}|_{1,2})?(?:Benefits?|Normal|Special|Effect|Note)(?:\*{1,2}|_{1,2})?\s*:\s*(?:\*{1,2}|_{1,2})?\s*/i;

const LIST_MARKER_RE = /^(?:[-*+]|\d+\.)\s+/;

const REF_TOKEN_RE =
  /@(?:[a-z0-9-]+:)?(?:talent|feat|sphere|class|ability|article|archetype|class-trait|tag|magic-item):([a-z0-9-]+)(?:#[a-z0-9-]+)?/gi;

const ABBREVIATIONS = new Set([
  "ft",
  "lb",
  "lbs",
  "eg",
  "ie",
  "e.g",
  "i.e",
  "etc",
  "vs",
  "max",
  "min",
  "approx",
  "avg",
  "lv",
  "lvl",
  "cl",
  "hp",
  "ac",
  "dc",
  "no",
  "vol",
  "ch",
  "p",
  "pp",
  "st",
  "dr",
  "mr",
  "ms",
  "mrs",
]);

const ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&mdash;": "—",
  "&ndash;": "–",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&ldquo;": "“",
  "&rdquo;": "”",
};

const ENTITY_RE =
  /&(?:amp|lt|gt|quot|#39|apos|nbsp|mdash|ndash|rsquo|lsquo|ldquo|rdquo);/g;

function stripBlockArtifacts(markdown: string): string {
  return markdown
    .replace(HTML_COMMENT_RE, "")
    .replace(HTML_TABLE_RE, "\n")
    .replace(HTML_SOURCE_P_RE, "\n")
    .replace(FENCED_CODE_RE, "\n");
}

function isSkippableLine(trimmed: string): boolean {
  return (
    HEADING_LINE_RE.test(trimmed) ||
    HR_LINE_RE.test(trimmed) ||
    BLOCKQUOTE_LINE_RE.test(trimmed) ||
    TABLE_LINE_RE.test(trimmed) ||
    TABLE_SEP_RE.test(trimmed) ||
    SOURCE_LINE_RE.test(trimmed) ||
    PREREQ_LINE_RE.test(trimmed)
  );
}

function collectFirstProseParagraph(cleaned: string): string | null {
  const lines = cleaned.split(/\r?\n/);
  const buffer: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || isSkippableLine(trimmed)) {
      if (buffer.length > 0) break;
      continue;
    }
    const withoutListMarker =
      buffer.length === 0 ? trimmed.replace(LIST_MARKER_RE, "") : trimmed;
    buffer.push(withoutListMarker);
  }

  if (buffer.length === 0) return null;
  return buffer.join(" ");
}

function stripLeadingLabels(text: string): string {
  let result = text.trim();
  while (LEADING_LABEL_RE.test(result)) {
    result = result.replace(LEADING_LABEL_RE, "").trim();
  }
  return result;
}

function replaceMarkdownLinks(text: string): string {
  // Strip images ![alt](url) and links [label](url), supporting one level of nested parens in URLs.
  return text
    .replace(/!\[([^\]]*)\]\((?:[^()\s]|\([^()]*\))*\)/g, "$1")
    .replace(/\[([^\]]+)\]\((?:[^()\s]|\([^()]*\))*\)/g, "$1");
}

function stripInlineMarkdown(text: string): string {
  return replaceMarkdownLinks(text)
    .replace(REF_TOKEN_RE, (_match, id: string) => id.replaceAll("-", " "))
    .replace(/<[^>]+>/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*{1,3}|_{1,2}|~~)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(ENTITY_RE, (entity) => ENTITY_MAP[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

function isDecimalPeriod(text: string, index: number): boolean {
  const prev = text[index - 1] ?? "";
  const next = text[index + 1] ?? "";
  return /\d/.test(prev) && /\d/.test(next);
}

function isAbbreviationPeriod(text: string, index: number): boolean {
  const prefix = text.slice(0, index);
  const match = prefix.match(/([A-Za-z]+(?:\.[A-Za-z]+)*)$/);
  if (!match) return false;
  return ABBREVIATIONS.has(match[1].toLowerCase());
}

const SENTENCE_TERMINATOR_RE = /[.!?]/;
const CLOSING_PUNCT_RE = /["'”’\])]/;

function isNonTerminalPeriod(text: string, index: number): boolean {
  return (
    text[index] === "." &&
    (isDecimalPeriod(text, index) || isAbbreviationPeriod(text, index))
  );
}

function findBoundaryEnd(text: string, index: number): number {
  let nextIdx = index + 1;
  while (nextIdx < text.length && CLOSING_PUNCT_RE.test(text[nextIdx])) {
    nextIdx += 1;
  }
  return nextIdx;
}

function isSentenceBoundary(
  text: string,
  index: number,
  parenDepth: number,
): boolean {
  if (parenDepth > 0 || !SENTENCE_TERMINATOR_RE.test(text[index])) {
    return false;
  }
  if (isNonTerminalPeriod(text, index)) return false;

  const end = findBoundaryEnd(text, index);
  return end >= text.length || /\s/.test(text[end]);
}

function extractFirstSentence(text: string): string {
  let parenDepth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")" && parenDepth > 0) {
      parenDepth -= 1;
    } else if (isSentenceBoundary(text, i, parenDepth)) {
      return text.slice(0, findBoundaryEnd(text, i)).trim();
    }
  }
  return text;
}

export function truncateAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const limit = maxLen - 1;
  const slice = text.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,;:(\-—–]+$/u, "")}…`;
}

/**
 * Extract a concise 1-line plain-text summary from an entry's Markdown body.
 * Returns `null` when no prose content is available.
 */
export function extractEntrySummary(
  markdownBody: string | undefined,
): string | null {
  if (!markdownBody) return null;
  const cleaned = stripBlockArtifacts(markdownBody);
  const paragraph = collectFirstProseParagraph(cleaned);
  if (!paragraph) return null;

  const withoutLabels = stripLeadingLabels(paragraph);
  const plain = stripInlineMarkdown(withoutLabels);
  if (!plain) return null;

  const firstSentence = extractFirstSentence(plain);
  return truncateAtWordBoundary(firstSentence, MAX_SUMMARY_LENGTH);
}

/**
 * Resolve an entry's display summary, preferring an explicit frontmatter
 * `summary` when non-empty and falling back to build-time body extraction.
 */
export function resolveEntrySummary(
  explicitSummary: string | undefined,
  markdownBody: string | undefined,
): string | undefined {
  const trimmed = explicitSummary?.trim();
  if (trimmed) return trimmed;
  return extractEntrySummary(markdownBody) ?? undefined;
}
