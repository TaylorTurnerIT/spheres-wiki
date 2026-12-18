/**
 * Shared content security guards and sanitizers for the Wikidot converter,
 * content validator, and import-queue promotion CLI (#267, #268).
 */

const WIKIDOT_COMMENT_BLOCK_RE = /\[!--[\s\S]*?--\]/g;
const WIKIDOT_COMMENT_OPEN_RE = /\[!--/g;
const HTML_COMMENT_BLOCK_RE = /<!--[\s\S]*?-->/g;
const HTML_COMMENT_OPEN_RE = /<!--/g;
const INVISIBLE_UNICODE_RE =
  /[\u{E0000}-\u{E007F}\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu;
const DANGEROUS_HTML_BLOCK_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const RAW_HTML_TAG_OPEN_RE = /<(\/?[a-zA-Z][a-zA-Z0-9:-]*)(?=[\s/>]|$)/g;
const MARKDOWN_EXT_IMAGE_RE =
  /!\[([^\]]*)\]\(\s*(?:https?:)?\/\/[^)\s]+\s*\)/gi;
const MARKDOWN_UNSAFE_LINK_RE =
  /\[([^\]]+)\]\(\s*(?:javascript|vbscript|data):(?:[^()]*|\([^()]*\))*\)/gi;

const HTML_ENTITY_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const SVG_OR_MATH_RE = /<\s*(?:svg|math)\b/i;

/**
 * Security validation rules enforced across `scripts/validate.mjs`,
 * `scripts/converter/core/pipeline.mjs`, and `scripts/promote-import-queue.mjs`.
 */
export const CONTENT_SECURITY_RULES = [
  {
    name: "Wikidot hidden comment",
    re: /\[!--/,
    hint: "remove Wikidot [!-- ... --] comments from content files",
  },
  {
    name: "HTML comment",
    re: /<!--/,
    hint: "remove HTML <!-- ... --> comments (use --- between adjacent Markdown tables)",
  },
  {
    name: "Invisible Unicode control character",
    re: /[\u{E0000}-\u{E007F}\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u,
    hint: "remove invisible Unicode tag, zero-width, BOM, or bidirectional control characters",
  },
  {
    name: "Dangerous raw HTML tag",
    re: /<\s*(?:script|iframe|object|embed|style|link|meta|form|base|applet|template|noscript|img|audio|video|source|input|textarea|button|select)\b/i,
    hint: "remove executable, media, or unsafe raw HTML tags",
  },
  {
    name: "Inline HTML event handler",
    re: /<[^>]*\bon[a-z]+\s*=/i,
    hint: "remove inline on*= HTML event handler attributes",
  },
  {
    name: "Unsafe URL protocol",
    re: /(?:href|src|action|formaction|xlink:href)\s*=\s*["']?\s*(?:javascript|vbscript|data):|\]\(\s*(?:javascript|vbscript|data):/i,
    hint: "replace javascript:, vbscript:, or data: URLs with safe https:// or internal links",
  },
  {
    name: "External Markdown image",
    re: /!\[[^\]]*\]\(\s*(?:https?:)?\/\//i,
    hint: "remove external hotlinked Markdown images (SPEC V11/V12)",
  },
];

/** Escape HTML special characters for safe interpolation inside raw HTML text. */
export function escapeHtmlText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ENTITY_MAP[ch]);
}

/**
 * Strip stealth prompt-injection carriers: Wikidot comments, HTML comments,
 * Unicode tag characters, zero-width characters, BOM, and bidirectional controls.
 */
export function stripHiddenPromptContent(value) {
  return String(value ?? "")
    .replace(WIKIDOT_COMMENT_BLOCK_RE, "")
    .replace(WIKIDOT_COMMENT_OPEN_RE, "")
    .replace(HTML_COMMENT_BLOCK_RE, "")
    .replace(HTML_COMMENT_OPEN_RE, "")
    .replace(INVISIBLE_UNICODE_RE, "");
}

/** Strip dangerous multi-line raw HTML blocks together with their body. */
export function stripDangerousHtmlBlocks(value) {
  return String(value ?? "").replace(DANGEROUS_HTML_BLOCK_RE, "");
}

/**
 * Strip dangerous raw HTML blocks, neutralize unsafe Markdown links and
 * external image hotlinks, and escape any remaining raw HTML tag openers
 * (including tags split across lines) before emitting converter-owned tags.
 */
export function sanitizeWikidotRawHtml(value) {
  return stripDangerousHtmlBlocks(value)
    .replace(MARKDOWN_EXT_IMAGE_RE, (_m, alt) => alt.trim())
    .replace(MARKDOWN_UNSAFE_LINK_RE, (_m, label) => label)
    .replace(RAW_HTML_TAG_OPEN_RE, "&lt;$1");
}

function isBuiltInContentPath(relPath) {
  const normalized = String(relPath ?? "").replaceAll("\\", "/");
  return (
    normalized.startsWith("__built-in__/") ||
    normalized.startsWith("src/content/__built-in__/") ||
    normalized.startsWith("sites/spheres/src/content/__built-in__/")
  );
}

/**
 * Return security rule violations found in Markdown content (frontmatter + body).
 * Inline `<svg>` / `<math>` is rejected outside `__built-in__/`.
 */
export function findContentSecurityViolations(content, relPath = "") {
  const text = String(content ?? "");
  const violations = CONTENT_SECURITY_RULES.filter((rule) =>
    rule.re.test(text),
  ).map((rule) => ({ name: rule.name, hint: rule.hint }));

  if (!isBuiltInContentPath(relPath) && SVG_OR_MATH_RE.test(text)) {
    violations.push({
      name: "Raw SVG or MathML tag",
      hint: "remove raw <svg>/<math> markup outside __built-in__ content",
    });
  }
  return violations;
}
