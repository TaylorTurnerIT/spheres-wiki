/**
 * MediaWiki wikitext snapshot -> `NormalizedSourceDoc` adapter (#368).
 */
import { stripHiddenPromptContent } from "../../lib/content-security.mjs";
import { normalizeQuotes } from "../core/markup.mjs";
import { slugifySourceTitle } from "../fetch/archiveStore.mjs";
import {
  createNormalizedDoc,
  decodeHtmlEntities,
  extractSourceBooksFromText,
} from "./normalizedDoc.mjs";

const SAFE_MAGIC_WORDS_RE =
  /__(?:TOC|NOTOC|FORCETOC|NOEDITSECTION|HIDDENCAT|NEWSECTIONLINK)__/g;
const CATEGORY_LINK_RE = /\[\[Category:([^|\]]+)(?:\|[^\]]*)?\]\]/gi;
const TEMPLATE_RE = /\{\{([^{}]*)\}\}/g;
const WIKI_TABLE_RE = /\{\|[^\n]*\n([\s\S]*?)\n\|\}/g;
const SAFE_DISPLAY_TEMPLATE_RE = /^(?:DISPLAYTITLE|DEFAULTSORT|SHORTDESC)\s*:/i;

function resolveWikiHref(target, baseUrl) {
  const cleanTarget = target.trim().replace(/ /g, "_");
  if (!cleanTarget) return "#";
  if (cleanTarget.startsWith("#")) return cleanTarget;
  const wikiPath = `/wiki/${encodeURIComponent(cleanTarget).replace(/%23/gi, "#").replace(/%3A/gi, ":")}`;
  if (!baseUrl) return wikiPath;
  try {
    return new URL(wikiPath, baseUrl).href;
  } catch {
    return wikiPath;
  }
}

function extractCategories(wikitext, seedCategories = []) {
  const found = new Set(seedCategories);
  const stripped = wikitext.replace(CATEGORY_LINK_RE, (_m, cat) => {
    const clean = cat.trim();
    if (clean) found.add(clean);
    return "";
  });
  return { text: stripped, categories: [...found] };
}

function extractTemplates(wikitext, warnings) {
  let text = wikitext;
  let prev;
  // Loop handles single-level nested templates cleanly.
  do {
    prev = text;
    text = text.replace(TEMPLATE_RE, (_full, inner) => {
      const trimmed = inner.trim();
      if (SAFE_DISPLAY_TEMPLATE_RE.test(trimmed)) return "";
      const name = trimmed.split("|")[0].trim() || "unnamed";
      const snippet =
        trimmed.length > 60 ? `${trimmed.slice(0, 60)}...` : trimmed;
      warnings.push(`Unparsed template: {{${snippet}}}`);
      return `<!-- stripped-template:${name} -->`;
    });
  } while (text !== prev);
  return text.replace(/<!-- stripped-template:[^>]*-->/g, "");
}

function convertInlineFormatting(line, baseUrl) {
  let out = decodeHtmlEntities(line);
  out = out
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<ref\b[^>]*>([\s\S]*?)<\/ref>/gi, " ($1)")
    .replace(/<ref\b[^>]*\/>/gi, "")
    .replace(/<\/?(?:b|strong)\b[^>]*>/gi, "**")
    .replace(/<\/?(?:i|em)\b[^>]*>/gi, "*")
    .replace(/<\/?(?:span|div|small|big|center|font|p)\b[^>]*>/gi, "");

  // External MediaWiki links: [https://... label] or [https://...]
  out = out.replace(
    /(?<!\[)\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]+))?\](?!\])/gi,
    (_m, href, label) => (label ? `[${label.trim()}](${href})` : href),
  );

  // Internal MediaWiki links: [[Target|Label]] or [[Target]]
  out = out.replace(
    /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
    (_m, target, label) => {
      const cleanTarget = target.trim();
      if (/^(?:File|Image|Media):/i.test(cleanTarget)) {
        return label ? label.trim() : "";
      }
      const display = (label ?? cleanTarget).trim();
      return `[${display}](${resolveWikiHref(cleanTarget, baseUrl)})`;
    },
  );

  // Emphasis: ''''' -> ***, ''' -> **, '' -> *
  out = out
    .replace(/'''''([^'\n]+?)'''''/g, "***$1***")
    .replace(/'''([^'\n]+?)'''/g, "**$1**")
    .replace(/''([^'\n]+?)''/g, "*$1*");

  return out;
}

function stripCellAttrs(rawCell) {
  const trimmed = rawCell.trim();
  const singlePipe = trimmed.indexOf("|");
  if (singlePipe === -1) return trimmed;
  const before = trimmed.slice(0, singlePipe);
  // Only strip prefix when it looks like HTML/CSS cell attributes (e.g. scope="col", style="...", align=center).
  if (
    /\b(?:style|class|align|valign|scope|colspan|rowspan|width|id)\s*=/i.test(
      before,
    )
  ) {
    return trimmed.slice(singlePipe + 1).trim();
  }
  return trimmed;
}

function parseTableRowCells(lines, warnings, baseUrl) {
  const cells = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const isHeader = trimmed.startsWith("!");
    const marker = isHeader ? "!" : "|";
    const splitter = isHeader ? "!!" : "||";
    if (!trimmed.startsWith(marker)) continue;
    const payload = trimmed.slice(1);
    for (const part of payload.split(splitter)) {
      if (/\browspan\s*=/i.test(part)) {
        warnings.push("MediaWiki table contains rowspan attribute");
      }
      const text = stripCellAttrs(part);
      cells.push(convertInlineFormatting(text, baseUrl).trim());
    }
  }
  return cells;
}

function convertSingleMediaWikiTable(body, baseUrl, warnings) {
  const rows = [];
  let caption = "";
  let currentLines = [];

  const flushRow = () => {
    if (currentLines.length === 0) return;
    const cells = parseTableRowCells(currentLines, warnings, baseUrl);
    if (cells.length > 0) rows.push(cells);
    currentLines = [];
  };

  for (const rawLine of body.split("\n")) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("|+")) {
      caption = convertInlineFormatting(trimmed.slice(2).trim(), baseUrl);
      continue;
    }
    if (trimmed.startsWith("|-")) {
      flushRow();
      continue;
    }
    if (trimmed.startsWith("!") || trimmed.startsWith("|")) {
      currentLines.push(trimmed);
    }
  }
  flushRow();

  if (rows.length === 0) {
    warnings.push("Empty or unparsed MediaWiki table");
    return "";
  }

  const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const padRow = (row) => {
    const padded = [...row];
    while (padded.length < colCount) padded.push("");
    return `| ${padded.join(" | ")} |`;
  };
  const sepRow = `| ${Array(colCount).fill("---").join(" | ")} |`;
  const lines = [padRow(rows[0]), sepRow, ...rows.slice(1).map(padRow)];
  return caption
    ? `\n**${caption}**\n\n${lines.join("\n")}\n`
    : `\n${lines.join("\n")}\n`;
}

function convertTables(wikitext, baseUrl, warnings) {
  const converted = wikitext.replace(WIKI_TABLE_RE, (_full, body) =>
    convertSingleMediaWikiTable(body, baseUrl, warnings),
  );
  if (/^\s*\{\|/m.test(converted)) {
    warnings.push("Unclosed MediaWiki table markup");
  }
  return converted;
}

function convertBlockLine(line, baseUrl) {
  const headingMatch = line.match(/^(={2,6})\s*(.+?)\s*\1\s*$/);
  if (headingMatch) {
    const level = headingMatch[1].length;
    return `${"#".repeat(level)} ${convertInlineFormatting(headingMatch[2], baseUrl)}`;
  }

  const listMatch = line.match(/^([*#]+)\s+(.+)$/);
  if (listMatch) {
    const depth = listMatch[1].length - 1;
    const indent = "  ".repeat(depth);
    const bullet = listMatch[1].endsWith("#") ? "1." : "-";
    return `${indent}${bullet} ${convertInlineFormatting(listMatch[2], baseUrl)}`;
  }

  if (/^----+\s*$/.test(line.trim())) return "---";
  return convertInlineFormatting(line, baseUrl);
}

function extractOglBlock(text) {
  const matches = text.match(
    /(?:^|\n)(?:Section 15[^\n]*(?:\n[^\n]+){0,4}|[^\n]*©\s*\d{4}[^\n]*)/gi,
  );
  return matches ? matches.map((m) => m.trim()).join("\n") : "";
}

/**
 * Convert a raw MediaWiki wikitext snapshot into a `NormalizedSourceDoc`.
 */
export function normalizeMediaWikiSnapshot(snapshot) {
  const warnings = [];
  const baseUrl = snapshot?.url ?? "";
  let text = stripHiddenPromptContent(
    normalizeQuotes(String(snapshot?.rawContent ?? "")),
  ).replace(/\r\n?/g, "\n");

  text = text.replace(SAFE_MAGIC_WORDS_RE, "");
  const catResult = extractCategories(text, snapshot?.categories ?? []);
  text = catResult.text;
  text = extractTemplates(text, warnings);
  text = convertTables(text, baseUrl, warnings);

  const markdown = text
    .split("\n")
    .map((line) => convertBlockLine(line, baseUrl))
    .join("\n");

  const detectedSourceBooks = extractSourceBooksFromText(markdown);
  const rawOglText = extractOglBlock(markdown);

  return createNormalizedDoc({
    source: snapshot?.source ?? "lom",
    id: snapshot?.slug || slugifySourceTitle(snapshot?.title),
    title: snapshot?.title ?? "Untitled",
    url: baseUrl,
    fetchedAt: snapshot?.fetchedAt ?? "",
    revid: snapshot?.revid,
    categories: catResult.categories,
    markdown,
    detectedSourceBooks,
    rawOglText,
    warnings,
  });
}
