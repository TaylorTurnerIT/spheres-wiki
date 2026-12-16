import { escapeHtml } from "./html";

const MD_LINK_RE = /\[([^\]]+)\]\(([^)]+)\)/g;
const HTTP_SCHEME_RE = /^https?:\/\//i;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function classifySafeHref(href: string): "external" | "relative" | null {
  if (!href || hasControlChars(href)) return null;
  if (href.startsWith("/")) {
    return href.startsWith("//") || href.startsWith("/\\") ? null : "relative";
  }
  if (!HTTP_SCHEME_RE.test(href)) return null;
  try {
    const parsed = new URL(href);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return "external";
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Convert `[label](href)` markdown links in plain text to HTML anchors —
 * the shared policy for rendering tag descriptions (TagBadge tooltip data,
 * tags index rows). Escapes all plain-text segments, labels, and href
 * attributes, and only emits anchors for `https:`, `http:`, or root-relative
 * `/` URLs. stripLinks=true drops the anchor and keeps the escaped label,
 * for contexts that must not emit links.
 */
export function mdLinksToHtml(
  text: string,
  opts: { stripLinks?: boolean } = {},
): string {
  let out = "";
  let lastIndex = 0;

  for (const match of text.matchAll(MD_LINK_RE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      out += escapeHtml(text.slice(lastIndex, index));
    }

    const safeLabel = escapeHtml(match[1]);
    if (opts.stripLinks) {
      out += safeLabel;
    } else {
      const href = match[2].trim();
      const kind = classifySafeHref(href);
      if (kind === "external") {
        out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`;
      } else if (kind === "relative") {
        out += `<a href="${escapeHtml(href)}">${safeLabel}</a>`;
      } else {
        out += safeLabel;
      }
    }

    lastIndex = index + match[0].length;
  }

  if (lastIndex < text.length) {
    out += escapeHtml(text.slice(lastIndex));
  }

  return out;
}
