/**
 * d20pfsrd HTML snapshot -> `NormalizedSourceDoc` adapter (#368).
 */
import {
  stripDangerousHtmlBlocks,
  stripHiddenPromptContent,
} from "../../lib/content-security.mjs";
import { slugifySourceTitle } from "../fetch/archiveStore.mjs";
import {
  createNormalizedDoc,
  decodeHtmlEntities,
  extractSourceBooksFromText,
} from "./normalizedDoc.mjs";

const CHROME_TAG_NAMES = ["nav", "aside", "header", "footer"];
const CHROME_ATTR_RE =
  /\b(?:class|id)\s*=\s*["'][^"']*(?:sidebar|site-header|site-footer|sharedaddy|jp-relatedposts|share-buttons|social|ad-container|advert|widget|ogn-childpages|breadcrumbs|article-meta|right-col|left-col|sub-menu|nav-menu|copyright-bar)[^"']*["']/i;
const OGL_SECTION15_ATTR_RE =
  /\b(?:class|id)\s*=\s*["'][^"']*(?:ogn-)?(?:section-?15|ogl-notice|copyright)[^"']*["']/i;
const OGL_COPYRIGHT_CUE_RE =
  /(?:©|\(c\)|copyright\s+\d{4}|open\s+game\s+license|authors?:|pathfinder\s+(?:roleplaying\s+game|rpg))/i;
const OGL_HEADING_ONLY_RE = /^section\s+15(?:\s*:\s*copyright\s+notice)?$/i;
const OGL_HEADING_RE =
  /<h[1-6]\b[^>]*>[^<]*Section\s+15[^<]*<\/h[1-6]>([\s\S]*?)(?=<h[1-6]\b|<\/article>|<\/main>|<\/div>\s*<\/div>|$)/i;

function stripTagsToPlainText(html) {
  return decodeHtmlEntities(
    String(html ?? "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) =>
      line
        .replace(/\s+/g, " ")
        .replace(/\s+([,.;:])/g, "$1")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

function findMatchingCloseTag(html, tagName, openEnd) {
  const tagRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, "gi");
  tagRe.lastIndex = openEnd;
  let depth = 1;
  let match;
  while ((match = tagRe.exec(html)) !== null) {
    if (match[1] === "/") depth--;
    else if (!match[0].endsWith("/>")) depth++;
    if (depth === 0) return { start: match.index, end: tagRe.lastIndex };
  }
  return null;
}

function stripBalancedTag(html, tagName, attrPredicate) {
  const openRe = new RegExp(`<${tagName}\\b([^>]*)>`, "gi");
  let out = "";
  let cursor = 0;
  let match;

  while ((match = openRe.exec(html)) !== null) {
    if (match.index < cursor) continue;
    if (attrPredicate && !attrPredicate(match[1])) continue;
    const close = findMatchingCloseTag(html, tagName, openRe.lastIndex);
    if (!close) continue;
    out += html.slice(cursor, match.index);
    cursor = close.end;
    openRe.lastIndex = close.end;
  }
  return out + html.slice(cursor);
}

function extractFollowingCopyrightSiblings(html, startPos) {
  const parts = [];
  let cursor = startPos;
  const siblingRe = /^\s*<(p|div)\b[^>]*>/i;
  while (cursor < html.length) {
    const rest = html.slice(cursor);
    const openMatch = rest.match(siblingRe);
    if (!openMatch) break;
    const tag = openMatch[1].toLowerCase();
    const openEnd = cursor + openMatch[0].length;
    const close = findMatchingCloseTag(html, tag, openEnd);
    if (!close) break;
    const plain = stripTagsToPlainText(html.slice(openEnd, close.start));
    if (!plain || !OGL_COPYRIGHT_CUE_RE.test(plain)) break;
    parts.push(plain);
    cursor = close.end;
  }
  return parts;
}

function collectBalancedOglContainers(html) {
  const chunks = [];
  const openRe = /<(div|p|section)\b([^>]*)>/gi;
  let cursor = 0;
  let match;

  while ((match = openRe.exec(html)) !== null) {
    if (match.index < cursor) continue;
    if (!OGL_SECTION15_ATTR_RE.test(match[2])) continue;
    const tag = match[1].toLowerCase();
    const openEnd = openRe.lastIndex;
    const close = findMatchingCloseTag(html, tag, openEnd);
    if (!close) continue;
    const plain = stripTagsToPlainText(html.slice(openEnd, close.start));
    if (plain) {
      const combined = [plain];
      const lines = plain.split("\n").filter(Boolean);
      const headingOnly =
        lines.length === 1 && OGL_HEADING_ONLY_RE.test(lines[0]);
      if (headingOnly) {
        combined.push(...extractFollowingCopyrightSiblings(html, close.end));
      }
      chunks.push(combined.join("\n"));
    }
    cursor = close.end;
    openRe.lastIndex = close.end;
  }
  return chunks;
}

function extractOglText(sanitizedHtml) {
  const chunks = collectBalancedOglContainers(sanitizedHtml);
  const headingMatch = sanitizedHtml.match(OGL_HEADING_RE);
  if (headingMatch) {
    const plain = stripTagsToPlainText(headingMatch[1]);
    if (plain && !chunks.some((chunk) => chunk.includes(plain))) {
      chunks.push(`Section 15\n${plain}`);
    }
  }
  if (chunks.length === 0) {
    const plainAll = stripTagsToPlainText(sanitizedHtml);
    const sec15Match = plainAll.match(
      /(?:^|\n)(Section 15[^\n]*(?:\n[^\n]+){0,6}|COPYRIGHT NOTICE[\s\S]{0,600})/i,
    );
    if (sec15Match) chunks.push(sec15Match[1].trim());
  }
  return [...new Set(chunks)].join("\n\n");
}

function detectBooksFromOgl(rawOglText, fallbackMarkdown) {
  const books = new Set(extractSourceBooksFromText(fallbackMarkdown));
  for (const line of String(rawOglText ?? "").split("\n")) {
    const trimmed = line.replace(/^[-*]\s*/, "").trim();
    if (!trimmed) continue;
    if (/^section\s+15\b/i.test(trimmed)) continue;
    if (/^open game license/i.test(trimmed)) continue;
    if (/^copyright notice$/i.test(trimmed)) continue;
    // Match classic OGL Section 15 entries: "Book Title. © 2015, Publisher; Author: ..."
    const titleMatch = trimmed.match(
      /^(.+?)[.,]?\s*(?:©|\(c\)|copyright)\s*\d{4}/i,
    );
    if (titleMatch) {
      const candidate = titleMatch[1].replace(/[.,;\s]+$/, "").trim();
      if (candidate) books.add(candidate);
    }
  }
  return [...books];
}

function extractBalancedInner(html, tagName, attrRe) {
  const openRe = new RegExp(`<${tagName}\\b([^>]*)>`, "gi");
  let match;
  while ((match = openRe.exec(html)) !== null) {
    if (attrRe && !attrRe.test(match[1])) continue;
    const close = findMatchingCloseTag(html, tagName, openRe.lastIndex);
    if (close) return html.slice(openRe.lastIndex, close.start);
  }
  return null;
}

function extractMainArticleHtml(html) {
  return (
    extractBalancedInner(html, "article", null) ??
    extractBalancedInner(html, "main", null) ??
    extractBalancedInner(
      html,
      "div",
      /(?:id|class)\s*=\s*["'][^"']*article-content[^"']*["']/i,
    ) ??
    extractBalancedInner(html, "body", null) ??
    html
  );
}

function stripChrome(html) {
  let out = html;
  for (const tag of CHROME_TAG_NAMES) {
    out = stripBalancedTag(out, tag, null);
  }
  out = stripBalancedTag(out, "div", (attrs) => CHROME_ATTR_RE.test(attrs));
  out = stripBalancedTag(out, "section", (attrs) => CHROME_ATTR_RE.test(attrs));
  return out;
}

function resolveLinkHref(rawHref, baseUrl) {
  const decoded = decodeHtmlEntities(rawHref).trim();
  if (!decoded || /^(?:javascript|vbscript|data):/i.test(decoded)) return null;
  if (decoded.startsWith("#")) return decoded;
  if (!baseUrl) return decoded;
  try {
    return new URL(decoded, baseUrl).href;
  } catch {
    return decoded;
  }
}

function convertInlineHtml(html, baseUrl) {
  let out = String(html ?? "");
  out = out.replace(
    /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, d, s, u, inner) => {
      const label = convertInlineHtml(inner, baseUrl).trim();
      const href = resolveLinkHref(d ?? s ?? u ?? "", baseUrl);
      if (!label) return "";
      return href ? `[${label}](${href})` : label;
    },
  );
  out = out
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**")
    .replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, "*$1*")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(out)
    .replace(/[ \t]+/g, " ")
    .trim();
}

function parseTableRow(rowHtml, baseUrl, warnings) {
  const cells = [];
  for (const match of rowHtml.matchAll(
    /<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
  )) {
    const attrs = match[2];
    if (/\browspan\s*=/i.test(attrs)) {
      warnings.push("HTML table contains rowspan attribute");
    }
    const text = convertInlineHtml(match[3], baseUrl);
    cells.push(text);
    const colspanMatch = attrs.match(/\bcolspan\s*=\s*["']?(\d+)/i);
    const span = colspanMatch
      ? Math.max(1, Number.parseInt(colspanMatch[1], 10))
      : 1;
    for (let k = 1; k < span; k++) cells.push("");
  }
  return cells;
}

function convertHtmlTable(tableHtml, baseUrl, warnings) {
  const captionMatch = tableHtml.match(
    /<caption\b[^>]*>([\s\S]*?)<\/caption>/i,
  );
  const caption = captionMatch
    ? convertInlineHtml(captionMatch[1], baseUrl)
    : "";
  const rows = [];

  for (const rowMatch of tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = parseTableRow(rowMatch[1], baseUrl, warnings);
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) {
    warnings.push("Empty or unparsed HTML table");
    return "";
  }

  const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const pad = (row) => {
    const next = [...row];
    while (next.length < colCount) next.push("");
    return `| ${next.join(" | ")} |`;
  };
  const sep = `| ${Array(colCount).fill("---").join(" | ")} |`;
  const lines = [pad(rows[0]), sep, ...rows.slice(1).map(pad)];
  return caption
    ? `\n\n**${caption}**\n\n${lines.join("\n")}\n\n`
    : `\n\n${lines.join("\n")}\n\n`;
}

function convertListHtml(listHtml, ordered, baseUrl) {
  const items = [];
  for (const match of listHtml.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const text = convertInlineHtml(match[1], baseUrl);
    if (!text) continue;
    items.push(ordered ? `1. ${text}` : `- ${text}`);
  }
  return items.length > 0 ? `\n\n${items.join("\n")}\n\n` : "\n";
}

function convertBlockHtml(html, baseUrl, warnings) {
  let out = html.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, body) =>
    convertHtmlTable(body, baseUrl, warnings),
  );
  out = out
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl, inner) => {
      const heading = convertInlineHtml(inner, baseUrl);
      return heading ? `\n\n${"#".repeat(Number(lvl))} ${heading}\n\n` : "\n";
    })
    .replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_m, body) =>
      convertListHtml(body, false, baseUrl),
    )
    .replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, body) =>
      convertListHtml(body, true, baseUrl),
    )
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
      const text = convertInlineHtml(inner, baseUrl);
      return text ? `\n\n> ${text}\n\n` : "\n";
    })
    .replace(/<hr\s*\/?>/gi, "\n\n---\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_m, inner) => {
      const text = convertInlineHtml(inner, baseUrl);
      return text ? `\n\n${text}\n\n` : "\n";
    });

  // Preserve any inline links/emphasis left outside <p> wrappers, then strip remaining tags.
  out = out
    .replace(/<\/?(?:div|section|span|article|main|body|html)\b[^>]*>/gi, "\n")
    .split("\n")
    .map((line) =>
      /<[a-z]/i.test(line) ? convertInlineHtml(line, baseUrl) : line,
    )
    .join("\n");

  return decodeHtmlEntities(out);
}

/**
 * Convert a raw d20pfsrd HTML snapshot into a `NormalizedSourceDoc`.
 */
export function normalizeD20pfsrdSnapshot(snapshot) {
  const warnings = [];
  const baseUrl = snapshot?.url ?? "";
  const sanitized = stripDangerousHtmlBlocks(
    stripHiddenPromptContent(String(snapshot?.rawContent ?? "")),
  ).replace(/\r\n?/g, "\n");

  // Extract OGL Section 15 before stripping footer/chrome blocks.
  const rawOglText = extractOglText(sanitized);

  const mainCandidate = stripChrome(extractMainArticleHtml(sanitized));
  const markdown = convertBlockHtml(mainCandidate, baseUrl, warnings);
  const detectedSourceBooks = detectBooksFromOgl(rawOglText, markdown);

  return createNormalizedDoc({
    source: snapshot?.source ?? "d20pfsrd",
    id: snapshot?.slug || slugifySourceTitle(snapshot?.title),
    title: snapshot?.title ?? "Untitled",
    url: baseUrl,
    fetchedAt: snapshot?.fetchedAt ?? "",
    revid: snapshot?.revid,
    categories: snapshot?.categories ?? [],
    markdown,
    detectedSourceBooks,
    rawOglText,
    warnings,
  });
}
