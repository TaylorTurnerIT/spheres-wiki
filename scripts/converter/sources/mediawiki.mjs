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
const WIKI_TABLE_RE = /\{\|[^\n]*\n([\s\S]*?)\n\|\}/g;
const SAFE_DISPLAY_TEMPLATE_RE = /^(?:DISPLAYTITLE|DEFAULTSORT|SHORTDESC)\s*:/i;
const INFOBOX_NAME_RE = /^infobox(?:\s+(.+))?$/i;

const STRIP_TEMPLATE_NAMES = new Set([
  "related",
  "pub content",
  "header retold",
  "header errata",
  "header universal",
  "header update",
  "header original",
  "archetype list",
  "disambig",
  "fcoc",
  "footer source",
  "format list page",
  "veil list",
  "class parent",
]);

const FIRST_ARG_TEMPLATE_NAMES = new Set([
  "pl",
  "pll",
  "nwb",
  "wiki desc",
  "discipline exchange",
  "pagename nd link",
]);

const LAST_DISPLAY_TEMPLATE_NAMES = new Set([
  "lcl",
  "hl",
  "hll",
  "sl",
  "sll",
  "lcil",
  "lci",
  "spl",
  "wsq",
  "co",
  "cf",
  "ct",
  "linkable",
]);

const LIST_TEMPLATE_NAMES = new Set([
  "aonlist",
  "pllist",
  "hllist",
  "hlllist",
  "llist",
]);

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

function findTemplateClose(text, openIndex) {
  let depth = 1;
  let i = openIndex + 2;
  while (i < text.length - 1 && depth > 0) {
    if (text[i] === "{" && text[i + 1] === "{") {
      depth++;
      i += 2;
      continue;
    }
    if (text[i] === "}" && text[i + 1] === "}") {
      depth--;
      if (depth === 0) return i + 2;
      i += 2;
      continue;
    }
    i++;
  }
  return -1;
}

function splitTopLevelPipes(inner) {
  const parts = [];
  let start = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < inner.length; i++) {
    const pair = inner.slice(i, i + 2);
    if (pair === "{{") {
      braceDepth++;
      i++;
      continue;
    }
    if (pair === "}}" && braceDepth > 0) {
      braceDepth--;
      i++;
      continue;
    }
    if (pair === "[[") {
      bracketDepth++;
      i++;
      continue;
    }
    if (pair === "]]" && bracketDepth > 0) {
      bracketDepth--;
      i++;
      continue;
    }
    if (inner[i] === "|" && braceDepth === 0 && bracketDepth === 0) {
      parts.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(inner.slice(start));
  return parts;
}

function stripWikiLinksToLabel(text) {
  return String(text ?? "").replace(
    /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
    (_m, target, label) => (label ?? target).trim(),
  );
}

function cleanInfoboxValue(raw, ctx) {
  const resolved = transformTemplates(String(raw ?? ""), ctx, {
    inInfobox: true,
  });
  return decodeHtmlEntities(stripWikiLinksToLabel(resolved))
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseInfoboxTemplate(rawKind, args, ctx) {
  const kind = (rawKind || "generic").trim().toLowerCase();
  const fields = {};
  for (const part of args) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const val = cleanInfoboxValue(part.slice(eq + 1), ctx);
    if (key && val) fields[key] = val;
  }
  return { kind, fields };
}

function extractSourceBooksFromInfobox(infobox) {
  if (!infobox?.fields) return [];
  const books = [];
  const pubs = [];
  for (const [key, value] of Object.entries(infobox.fields)) {
    if (/^sourcebook\d*$/i.test(key)) books.push(value);
    else if (/^sourcepub\d*$/i.test(key)) pubs.push(value);
  }
  return [...books, ...pubs];
}

function formatFlavorBlock(raw) {
  const parts = String(raw ?? "")
    .split(/<br\s*\/?>|\n+/i)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";
  return parts.map((part) => `*${part}*`).join("\n\n");
}

function formatListTemplate(args) {
  const items = [];
  let conj = null;
  let conjItem = null;
  for (const rawArg of args) {
    const trimmed = rawArg.trim();
    if (!trimmed) continue;
    const named = trimmed.match(/^(x|or|and)\s*=\s*(.+)$/i);
    if (named) {
      const key = named[1].toLowerCase();
      if (key === "or" || key === "and") {
        conj = key;
        conjItem = named[2].trim();
      }
      continue;
    }
    items.push(trimmed);
  }
  if (conjItem) {
    if (items.length === 0) return conjItem;
    if (items.length === 1) return `${items[0]} ${conj} ${conjItem}`;
    return `${items.join(", ")}, ${conj} ${conjItem}`;
  }
  return items.join(", ");
}

function pickNamedDisplay(args, fallbackIndex = 0) {
  const first = args[0]?.trim() ?? "";
  const second = args[1]?.trim() ?? "";
  if (fallbackIndex === 0) return first;
  return second || first;
}

function resolveSimpleTemplate(lowerName, rawArgs, ctx) {
  if (STRIP_TEMPLATE_NAMES.has(lowerName)) return "";
  if (lowerName === "pagename") return ctx.pageTitle;
  const resolvedArgs = rawArgs.map((arg) => transformTemplates(arg, ctx));
  if (lowerName === "flavor") return formatFlavorBlock(resolvedArgs.join(" "));
  if (lowerName === "role") return `**Role:** ${resolvedArgs.join(" ").trim()}`;
  if (lowerName === "parent class") {
    return `**Parent Class:** ${resolvedArgs.join(" ").trim()}`;
  }
  if (lowerName === "prerequisite" || lowerName === "prerequisites") {
    return `**Prerequisites:** ${resolvedArgs.join("|").trim()}`;
  }
  if (lowerName === "chakra bind") {
    const slot = resolvedArgs[0]?.trim() ?? "";
    const extra = resolvedArgs.slice(1).join(" ").trim();
    return extra
      ? `**Chakra Bind (${slot}):** ${extra}`
      : `**Chakra Bind (${slot}):**`;
  }
  if (lowerName === "aon") {
    const display = resolvedArgs[2]?.trim();
    const name = resolvedArgs[1]?.trim();
    const cat = resolvedArgs[0]?.trim();
    return display || name || cat || "";
  }
  if (lowerName === "see") {
    return `*See also: ${resolvedArgs.filter(Boolean).join(", ").trim()}*`;
  }
  if (lowerName === "main") {
    return `*Main article: ${resolvedArgs.filter(Boolean).join(", ").trim()}*`;
  }
  if (LIST_TEMPLATE_NAMES.has(lowerName))
    return formatListTemplate(resolvedArgs);
  if (FIRST_ARG_TEMPLATE_NAMES.has(lowerName)) {
    return pickNamedDisplay(resolvedArgs, 0);
  }
  if (LAST_DISPLAY_TEMPLATE_NAMES.has(lowerName)) {
    return pickNamedDisplay(resolvedArgs, 1);
  }
  return null;
}

function handleSingleTemplate(inner, ctx, options = {}) {
  const trimmed = inner.trim();
  if (!trimmed) return "";
  if (SAFE_DISPLAY_TEMPLATE_RE.test(trimmed)) return "";
  const parts = splitTopLevelPipes(trimmed);
  const rawName = parts[0].trim();
  const lowerName = rawName.toLowerCase();
  const args = parts.slice(1);

  const infoboxMatch = rawName.match(INFOBOX_NAME_RE);
  if (infoboxMatch) {
    const parsed = parseInfoboxTemplate(infoboxMatch[1], args, ctx);
    if (!ctx.infobox) ctx.infobox = parsed;
    return "";
  }

  const handled = resolveSimpleTemplate(lowerName, args, ctx);
  if (handled !== null) return handled;

  if (options.inInfobox) {
    const resolvedArgs = args.map((arg) =>
      transformTemplates(arg, ctx, options),
    );
    return resolvedArgs[resolvedArgs.length - 1]?.trim() || rawName;
  }

  const snippet = trimmed.length > 60 ? `${trimmed.slice(0, 60)}...` : trimmed;
  ctx.warnings.push(`Unparsed template: {{${snippet}}}`);
  return "";
}

function transformTemplates(wikitext, ctx, options = {}) {
  let out = "";
  let cursor = 0;
  while (cursor < wikitext.length) {
    const open = wikitext.indexOf("{{", cursor);
    if (open === -1) {
      out += wikitext.slice(cursor);
      break;
    }
    if (wikitext[open + 2] === "{") {
      out += wikitext.slice(cursor, open + 3);
      cursor = open + 3;
      continue;
    }
    const close = findTemplateClose(wikitext, open);
    if (close === -1) {
      out += wikitext.slice(cursor);
      break;
    }
    out += wikitext.slice(cursor, open);
    const inner = wikitext.slice(open + 2, close - 2);
    out += handleSingleTemplate(inner, ctx, options);
    cursor = close;
  }
  return out;
}

function stripReferenceTags(wikitext) {
  return wikitext
    .replace(/<references\b[^>]*>[\s\S]*?<\/references>/gi, "")
    .replace(/<references\b[^>]*\/>/gi, "")
    .replace(/<section\b[^>]*\/>/gi, "")
    .replace(/<\/?(?:poem|nowiki)\b[^>]*>/gi, "");
}

function extractTemplates(wikitext, warnings, pageTitle = "") {
  const ctx = { warnings, pageTitle, infobox: null };
  const text = transformTemplates(stripReferenceTags(wikitext), ctx);
  return { text, infobox: ctx.infobox };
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
  const tplResult = extractTemplates(text, warnings, snapshot?.title ?? "");
  text = tplResult.text;
  text = convertTables(text, baseUrl, warnings);

  const markdown = text
    .split("\n")
    .map((line) => convertBlockLine(line, baseUrl))
    .join("\n");

  const detectedSourceBooks = [
    ...extractSourceBooksFromInfobox(tplResult.infobox),
    ...extractSourceBooksFromText(markdown),
  ];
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
    infobox: tplResult.infobox,
    rawOglText,
    warnings,
  });
}
