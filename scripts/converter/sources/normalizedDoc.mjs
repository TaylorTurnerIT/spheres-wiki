/**
 * Shared normalized source document contract and Markdown cleanup helpers
 * for multi-source content adapters (#368).
 */
import { stripHiddenPromptContent } from "../../lib/content-security.mjs";
import { normalizeQuotes } from "../core/markup.mjs";

const NAMED_HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  copy: "©",
  hellip: "...",
  bull: "-",
  middot: "·",
  times: "×",
};

/**
 * Artifact rules catching leftover MediaWiki wikitext or scraped WordPress/HTML chrome.
 */
export const SOURCE_ARTIFACT_RULES = [
  { name: "MediaWiki template call", re: /\{\{[^}\n]+\}\}/ },
  { name: "MediaWiki category link", re: /\[\[Category:[^\]]+\]\]/i },
  { name: "MediaWiki table opener", re: /^\s*\{\|/m },
  {
    name: "MediaWiki magic word",
    re: /__(?:TOC|NOTOC|FORCETOC|NOEDITSECTION|HIDDENCAT|NEWSECTIONLINK)__/,
  },
  { name: "Raw script tag", re: /<\s*script\b/i },
  { name: "Raw style tag", re: /<\s*style\b/i },
  {
    name: "WordPress chrome marker",
    re: /\bclass\s*=\s*["'][^"']*(?:wp-block-|sidebar|site-header|site-footer|sharedaddy|jp-relatedposts)/i,
  },
];

/** Return violated `SOURCE_ARTIFACT_RULES` names found in `markdown`. */
export function findSourceArtifacts(markdown) {
  const text = String(markdown ?? "");
  return SOURCE_ARTIFACT_RULES.filter((rule) => rule.re.test(text)).map(
    (rule) => rule.name,
  );
}

/** Decode common named and numeric HTML entities. */
export function decodeHtmlEntities(input) {
  return String(input ?? "").replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (full, entity) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : full;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : full;
      }
      return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? full;
    },
  );
}

/** Normalize line endings, quotes, whitespace, and invisible control characters. */
export function normalizeSourceMarkdown(markdown) {
  const cleaned = stripHiddenPromptContent(
    normalizeQuotes(String(markdown ?? "")),
  )
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u202f]/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned;
}

/** Split normalized Markdown into ordered heading sections. */
export function extractMarkdownSections(markdown) {
  const lines = String(markdown ?? "").split("\n");
  const sections = [];
  let current = { level: 0, heading: "", lines: [] };

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (!match) {
      current.lines.push(line);
      continue;
    }
    const content = current.lines.join("\n").trim();
    if (current.heading || content) {
      sections.push({
        level: current.level,
        heading: current.heading,
        content,
      });
    }
    current = {
      level: match[1].length,
      heading: match[2].trim(),
      lines: [],
    };
  }

  const tail = current.lines.join("\n").trim();
  if (current.heading || tail) {
    sections.push({
      level: current.level,
      heading: current.heading,
      content: tail,
    });
  }
  return sections;
}

function splitGfmRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isGfmSeparatorLine(line) {
  const cells = splitGfmRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Extract GFM pipe tables as `{ headers, rows }[]`. */
function extractMarkdownTables(markdown) {
  const lines = String(markdown ?? "").split("\n");
  const tables = [];

  for (let i = 0; i + 1 < lines.length; i++) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (
      !headerLine.includes("|") ||
      !sepLine.includes("|") ||
      !isGfmSeparatorLine(sepLine)
    ) {
      continue;
    }
    const headers = splitGfmRow(headerLine);
    const rows = [];
    let cursor = i + 2;
    while (cursor < lines.length) {
      const rowLine = lines[cursor].trim();
      if (!rowLine?.includes("|")) break;
      rows.push(splitGfmRow(rowLine));
      cursor++;
    }
    tables.push({ headers, rows });
    i = cursor - 1;
  }
  return tables;
}

/** Extract inline Markdown links `[label](href)`. */
function extractMarkdownLinks(markdown) {
  const links = [];
  for (const match of String(markdown ?? "").matchAll(
    /(?<!!)\[([^\]\n]+)\]\(([^)\s]+)\)/g,
  )) {
    links.push({ label: match[1].trim(), href: match[2].trim() });
  }
  return links;
}

const SOURCE_LINE_RE =
  /^\s*(?:[*_]{1,3})?(?:Source(?:\s+Book)?|Publisher|Book)\s*:(?:[*_]{1,3})?\s*(.+)$/gim;

function cleanDetectedBookName(raw) {
  const stripped = raw
    .replace(/\[([^\]\n]+)\]\([^)\n]+\)/g, "$1")
    .replace(/[*_`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // Strip trailing year/copyright/page metadata when separated by period or semicolon
  return stripped.split(/[;\n]/)[0].trim();
}

/** Extract candidate source book names from `Source:` / `Publisher:` lines. */
export function extractSourceBooksFromText(text) {
  const found = new Set();
  for (const match of String(text ?? "").matchAll(SOURCE_LINE_RE)) {
    const cleaned = cleanDetectedBookName(match[1]);
    if (cleaned) found.add(cleaned);
  }
  return [...found];
}

/**
 * Assemble a canonical `NormalizedSourceDoc` object.
 * @returns {{
 *   source: string,
 *   id: string,
 *   title: string,
 *   url: string,
 *   fetchedAt: string,
 *   revid?: number,
 *   categories: string[],
 *   markdown: string,
 *   sections: Array<{ level: number, heading: string, content: string }>,
 *   tables: Array<{ headers: string[], rows: string[][] }>,
 *   rawLinks: Array<{ label: string, href: string }>,
 *   detectedSourceBooks: string[],
 *   infobox: { kind: string, fields: Record<string, string> } | null,
 *   rawOglText: string,
 *   warnings: string[],
 * }}
 */
export function createNormalizedDoc({
  source,
  id,
  title,
  url,
  fetchedAt,
  revid,
  categories = [],
  markdown = "",
  detectedSourceBooks = [],
  infobox = null,
  rawOglText = "",
  warnings = [],
}) {
  const normalizedMarkdown = normalizeSourceMarkdown(markdown);
  return {
    source,
    id,
    title,
    url,
    fetchedAt,
    ...(revid !== undefined ? { revid } : {}),
    categories: [
      ...new Set(categories.map((c) => String(c).trim()).filter(Boolean)),
    ],
    markdown: normalizedMarkdown,
    sections: extractMarkdownSections(normalizedMarkdown),
    tables: extractMarkdownTables(normalizedMarkdown),
    rawLinks: extractMarkdownLinks(normalizedMarkdown),
    detectedSourceBooks: [
      ...new Set(
        detectedSourceBooks.map((b) => String(b).trim()).filter(Boolean),
      ),
    ],
    infobox: infobox ?? null,
    rawOglText: normalizeSourceMarkdown(rawOglText),
    warnings: [
      ...new Set(warnings.map((w) => String(w).trim()).filter(Boolean)),
    ],
  };
}
