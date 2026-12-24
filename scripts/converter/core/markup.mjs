/**
 * Lossless Wikidot -> Markdown engine for the unified converter.
 *
 * Consolidates header parsing, edition-tab splitting, sidebox stripping,
 * heading-tree slicing, block/pipe table conversion (including colspans),
 * URL-safe inline markup, and `scripts/validate.mjs`-compliant normalization.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  escapeHtmlText,
  sanitizeWikidotRawHtml,
  stripDangerousHtmlBlocks,
  stripHiddenPromptContent,
} from "../../lib/content-security.mjs";
import { ensureV59SafeId } from "../../lib/entry-id.mjs";
import { isKnownCitationToken, listSubdirectories } from "./lexicon.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../../../sites/spheres/src/content",
);
const LIVE_SYSTEMS = ["power", "might", "guile", "champions"];

const EDITION_TAB_MAP = new Map([
  ["ultimate", "ultimate"],
  ["original", "original"],
  ["polished", "polished"],
  ["polished dark", "polished"],
  ["diamond-polished", "polished"],
  ["diamond polished", "polished"],
  ["gleam of eternity", "gleam-of-eternity"],
]);

const STATIC_WIKIDOT_ROUTES = new Map([
  ["spheres of power", "/power/"],
  ["spheres of might", "/might/"],
  ["spheres of guile", "/guile/"],
  ["champions of the spheres", "/champions/"],
  ["champion feats", "/feats/"],
  ["sphere feats", "/feats/"],
  ["combat feats", "/feats/"],
  ["anathema feats", "/tags/anathema/"],
  ["chance feats", "/tags/chance/"],
  ["ritual feats", "/tags/ritual/"],
  ["wild magic feats", "/tags/wild-magic/"],
  ["advanced talents", "@power:article:about-advanced-magic#advanced-talents"],
  ["feats", "/feats/"],
  ["casting traditions", "/power/casting-traditions/"],
]);

const DIRECTIVE_NAME_RE =
  /^\/?(?:collapsible|note|div|tabview|tab|toc|table|row|h?cell|code|module|html|include|image|footnote|span|size|a|f<|f>|=)\b/i;

const linkResolverCache = new Map();

/** Normalize smart/curly quotes and apostrophes to ASCII equivalents. */
export function normalizeQuotes(str) {
  return String(str ?? "")
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"');
}

/** Convert a slug or heading into a V2/V59-safe lowercase kebab-case id. */
export function slugifyId(raw) {
  const cleaned = normalizeQuotes(raw)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) return "untitled";
  return ensureV59SafeId(cleaned);
}

/** Strip Wikidot `##color|text##` wrappers and stray `##RRGGBB|` prefixes. */
export function stripWikidotColor(text) {
  let out = String(text ?? "");
  let prev;
  do {
    prev = out;
    out = out.replace(/##[^|#\n]+\|([^#\n]*?)##/g, "$1");
  } while (out !== prev);
  return out.replace(/##[0-9a-fA-F]{6}\|/g, "");
}

/**
 * Parse leading archive metadata (`title:`, `parent:`, `tags:`, etc.).
 */
export function parseArchiveHeader(rawText) {
  const lines = stripHiddenPromptContent(rawText)
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const meta = {};
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const match = line.match(/^([a-zA-Z][a-zA-Z0-9_-]*):(.*)$/);
    if (!match || line.includes("://")) break;
    meta[match[1].toLowerCase()] = normalizeQuotes(match[2]).trim();
    index++;
  }

  const tags = meta.tags
    ? meta.tags
        .split(/[,\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  return {
    title: meta.title ?? "",
    parent: meta.parent ?? "",
    tags,
    meta,
    bodyText: lines.slice(index).join("\n"),
  };
}

function parseSingleTabMatch(match) {
  const title = normalizeQuotes(match[1]).trim();
  const edition = EDITION_TAB_MAP.get(title.toLowerCase()) ?? null;
  const content = match[2].trim();
  const nonEmpty = content
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const includeMatch =
    nonEmpty.length === 1
      ? nonEmpty[0].match(/^\[\[include\s+([^\]]+)\]\]$/i)
      : null;
  return {
    title,
    edition,
    rawText: content,
    isIncludeOnly: Boolean(includeMatch),
    includeTarget: includeMatch?.[1]?.trim() ?? null,
  };
}

/**
 * Detect and extract edition tabs (`[[tab Ultimate]]`, `[[tab Original]]`,
 * `[[tab Diamond-Polished]]`, `[[tab Gleam of Eternity]]`, etc.) so mixed-edition
 * pages never merge tabs. Content-only tabs return `hasEditionTabs: false`.
 */
export function extractEditionTabs(rawText) {
  const normalized = String(rawText ?? "").replace(/\r\n?/g, "\n");
  const tabviewMatch = normalized.match(
    /\[\[tabview\]\]([\s\S]*?)\[\[\/tabview\]\]/i,
  );
  if (!tabviewMatch) {
    return {
      hasEditionTabs: false,
      sharedPreface: "",
      sharedSuffix: "",
      tabs: [],
    };
  }

  const startIdx = tabviewMatch.index;
  const endIdx = startIdx + tabviewMatch[0].length;
  const tabs = [
    ...tabviewMatch[1].matchAll(
      /\[\[tab\s+([^\]]+)\]\]([\s\S]*?)\[\[\/tab\]\]/gi,
    ),
  ].map(parseSingleTabMatch);
  const hasEditionTabs = tabs.some((t) => t.edition !== null);

  return {
    hasEditionTabs,
    sharedPreface: normalized.slice(0, startIdx).trim(),
    sharedSuffix: normalized.slice(endIdx).trim(),
    tabs: hasEditionTabs ? tabs : [],
  };
}

/**
 * @typedef {{ level: number, title: string, rawTitle: string, lines: string[], children: HeadingTreeNode[] }} HeadingTreeNode
 */

/**
 * Split raw lines (or text) into a heading-level tree, immune to `[[div]]` nesting.
 * @param {string | string[]} input
 * @returns {HeadingTreeNode}
 */
export function splitHeadingTree(input) {
  const lines = Array.isArray(input)
    ? input
    : String(input ?? "")
        .replace(/\r\n?/g, "\n")
        .split("\n");
  /** @type {HeadingTreeNode} */
  const root = { level: 0, title: "", rawTitle: "", lines: [], children: [] };
  /** @type {HeadingTreeNode[]} */
  const stack = [root];

  for (const line of lines) {
    const match = line.trim().match(/^(\+{1,6})\*?\s+(.+)$/);
    if (!match) {
      stack[stack.length - 1].lines.push(line);
      continue;
    }
    const level = match[1].length;
    const rawTitle = match[2].trim();
    const title = normalizeQuotes(stripWikidotColor(rawTitle)).trim();
    /** @type {HeadingTreeNode} */
    const node = { level, title, rawTitle, lines: [], children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }

  return root;
}

// ─── Repo internal link resolver ─────────────────────────────────────────────

function recordLinkTarget(buckets, key, ref) {
  if (!key) return;
  const set = buckets.get(key) ?? new Set();
  set.add(ref);
  buckets.set(key, set);
}

function registerIdVariants(buckets, id, ref) {
  const lower = id.toLowerCase();
  recordLinkTarget(buckets, lower, ref);
  recordLinkTarget(buckets, lower.replace(/-/g, " "), ref);
}

function hasModifiesField(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return Boolean(fm && /^modifies\s*:/m.test(fm[1]));
}

function scanDirectoryEntries(dirPath, refPrefix, buckets) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    if (hasModifiesField(path.join(dirPath, entry.name))) continue;
    const id = entry.name.slice(0, -3);
    registerIdVariants(buckets, id, `${refPrefix}${id}`);
  }
}

/**
 * List sphere IDs present in a `{book}/{system}/spheres` directory.
 * @param {string} spheresDir
 * @returns {string[]}
 */
export function listSphereIdsInDir(spheresDir) {
  if (!fs.existsSync(spheresDir)) return [];
  const ids = [];
  for (const entry of fs.readdirSync(spheresDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md")) {
      ids.push(entry.name.slice(0, -3));
    } else if (
      entry.isDirectory() &&
      fs.existsSync(path.join(spheresDir, entry.name, `${entry.name}.md`))
    ) {
      ids.push(entry.name);
    }
  }
  return ids;
}

function scanSphereEntries(spheresDir, system, buckets) {
  for (const id of listSphereIdsInDir(spheresDir)) {
    registerIdVariants(buckets, id, `@${system}:sphere:${id}`);
  }
}

function finalizeUniqueBuckets(buckets) {
  const unique = new Map();
  for (const [key, refs] of buckets) {
    if (refs.size === 1) unique.set(key, [...refs][0]);
  }
  return unique;
}

/**
 * Build a cached internal link resolver from `src/content`.
 * Resolves to `@<system>:<type>:<id>` (or static route) ONLY when unambiguous.
 */
export function buildRepoLinkResolver(contentDir = DEFAULT_CONTENT_DIR) {
  const resolvedDir = path.resolve(contentDir);
  if (linkResolverCache.has(resolvedDir)) {
    return linkResolverCache.get(resolvedDir);
  }

  const buckets = new Map();
  const books = listSubdirectories(resolvedDir);
  for (const sys of LIVE_SYSTEMS) {
    for (const book of books) {
      const bookDir = path.join(resolvedDir, book);
      scanSphereEntries(path.join(bookDir, sys, "spheres"), sys, buckets);
      scanDirectoryEntries(
        path.join(bookDir, sys, "classes"),
        `@${sys}:class:`,
        buckets,
      );
      scanDirectoryEntries(
        path.join(bookDir, sys, "articles"),
        `@${sys}:article:`,
        buckets,
      );
    }
  }

  const uniqueMap = finalizeUniqueBuckets(buckets);
  const resolver = (rawTarget) => {
    const norm = normalizeQuotes(String(rawTarget ?? ""))
      .trim()
      .replace(/^old[- ]+/i, "")
      .replace(/\s+sphere$/i, "")
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (!norm) return null;
    if (STATIC_WIKIDOT_ROUTES.has(norm)) return STATIC_WIKIDOT_ROUTES.get(norm);
    return uniqueMap.get(norm) ?? uniqueMap.get(slugifyId(norm)) ?? null;
  };

  linkResolverCache.set(resolvedDir, resolver);
  return resolver;
}

// ─── Block & sidebox preprocessing ───────────────────────────────────────────

function isPromoDivAttrs(attrs) {
  return (
    /class\s*=\s*"[^"]*noselect/i.test(attrs) ||
    /float\s*:\s*right/i.test(attrs)
  );
}

function stripPromoDivsFromLine(line, divStack) {
  let out = "";
  let cursor = 0;

  for (const match of line.matchAll(/\[\[(\/?)div_?(?:\b([^\]]*))?\]\]/gi)) {
    if (!divStack.some((d) => d.isPromo)) {
      out += line.slice(cursor, match.index);
    }
    if (match[1] === "/") {
      divStack.pop();
    } else {
      const parentPromo = divStack.some((d) => d.isPromo);
      divStack.push({
        isPromo: parentPromo || isPromoDivAttrs(match[2] ?? ""),
      });
    }
    cursor = match.index + match[0].length;
  }

  if (!divStack.some((d) => d.isPromo)) out += line.slice(cursor);
  return out;
}

function stripDivsAndBoilerplate(rawText) {
  const text = stripDangerousHtmlBlocks(
    stripHiddenPromptContent(normalizeQuotes(rawText)),
  )
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u202f\u2060]/g, " ")
    .replace(/<INCLUDED-PAGE\b[^>]*>/gi, "")
    .replace(/\[\[module\b[^\]]*\]\][\s\S]*?\[\[\/module\]\]\n?/gi, "")
    .replace(/\[\[module\b[^\]]*\]\]\n?/gi, "")
    .replace(/\[\[html\]\][\s\S]*?\[\[\/html\]\]\n?/gi, "")
    .replace(/\[\[\/?(?:toc|=|f<|f>|size|span|a)\b[^\]]*\]\]/gi, "")
    .replace(/\[\[(?:image|include)\b[^\]]*\]\]/gi, "");

  const divStack = [];
  const out = [];
  for (const line of text.split("\n")) {
    const hadPromo = divStack.some((d) => d.isPromo);
    const cleaned = stripPromoDivsFromLine(line, divStack);
    const hasTag = /\[\[\/?div_?(?:\b[^\]]*)?\]\]/i.test(line);
    if (cleaned.trim() !== "" || (!hadPromo && !hasTag)) out.push(cleaned);
  }
  return out.join("\n");
}

function formatBlockCell(match) {
  const prefix = match[1].toLowerCase() === "hcell" ? "~ " : "";
  const content = match[2].replace(/\s+/g, " ").trim();
  return `${prefix}${content}`;
}

function convertBlockTableRow(rowBody) {
  const cells = [
    ...rowBody.matchAll(/\[\[(h?cell)\b[^\]]*\]\]([\s\S]*?)\[\[\/\1\]\]/gi),
  ].map(formatBlockCell);
  return cells.length > 0 ? `||${cells.join(" || ")} ||` : "";
}

function convertBlockTables(text) {
  return text.replace(
    /\[\[table\b[^\]]*\]\]([\s\S]*?)\[\[\/table\]\]/gi,
    (_m, body) =>
      [...body.matchAll(/\[\[row\b[^\]]*\]\]([\s\S]*?)\[\[\/row\]\]/gi)]
        .map((m) => convertBlockTableRow(m[1]))
        .filter(Boolean)
        .join("\n"),
  );
}

function joinMultilineSuperscripts(text) {
  return text.replace(
    /^\^\^([^^\n]+(?:\n(?!\s*\n)[^^\n]+)*)\^\^/gm,
    (_m, inner) => `^^${inner.replace(/\s*\n\s*/g, " ").trim()}^^`,
  );
}

function isPipeRowBreak(trimmed) {
  return !trimmed || /^\+{1,6}\*?\s/.test(trimmed) || trimmed.startsWith("||");
}

function stripTrailingUnderscore(line) {
  return line.replace(/[ \t]+_[ \t]*$/, "").trim();
}

function appendPipeContinuation(rowBuffer, trimmed, out) {
  const piece = stripTrailingUnderscore(trimmed);
  const next = piece ? `${rowBuffer} ${piece}` : rowBuffer;
  if (trimmed.endsWith("||")) {
    out.push(next);
    return null;
  }
  return next;
}

function joinMultilinePipeRows(lines) {
  const out = [];
  let rowBuffer = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (rowBuffer !== null && isPipeRowBreak(trimmed)) {
      out.push(rowBuffer);
      rowBuffer = null;
    }
    if (rowBuffer !== null) {
      rowBuffer = appendPipeContinuation(rowBuffer, trimmed, out);
      continue;
    }
    if (trimmed.startsWith("||") && !trimmed.endsWith("||")) {
      rowBuffer = stripTrailingUnderscore(trimmed);
      continue;
    }
    out.push(rawLine);
  }
  if (rowBuffer !== null) out.push(rowBuffer);
  return out;
}

// ─── Inline markup (URL-safe) ────────────────────────────────────────────────

function maskUrls(text) {
  const urls = [];
  const masked = text.replace(/https?:\/\/[^\s)>\]"']+/g, (url) => {
    const token = `@@SPHERES_URL_${urls.length}@@`;
    urls.push(url);
    return token;
  });
  return { masked, urls };
}

function unmaskUrls(text, urls) {
  return text.replace(
    /@@SPHERES_URL_(\d+)@@/g,
    (_m, idx) => urls[Number(idx)] ?? "",
  );
}

function stripDoubleBracketCitation(full, inner) {
  const trimmed = inner.trim();
  if (DIRECTIVE_NAME_RE.test(trimmed)) return full;
  const parts = trimmed.split(/[,;]/).map((p) => p.trim());
  return parts.every((p) => isKnownCitationToken(p)) ? "" : `[[[${trimmed}]]]`;
}

function stripCitationBrackets(text) {
  let out = text.replace(
    /\*\*\[([A-Za-z0-9: '&-]+\s+addition)\]\*\*/gi,
    "**$1**",
  );
  out = out.replace(
    /\s*\[\s*\[\*?https?:\/\/[^\s\]]+\s+([^\]]+)\]\s*\]/g,
    (full, label) => (isKnownCitationToken(label) ? "" : full),
  );
  out = out.replace(
    /(?<!\[)\[\[([^[\]]+)\]\](?!\])/g,
    stripDoubleBracketCitation,
  );
  return out.replace(/\s*(?<!\[)\[(?!\[)([^[\]]+)\](?!\])/g, (full, inner) => {
    const parts = inner.split(/[,;/]/).map((p) => p.trim());
    return parts.every((p) => isKnownCitationToken(p)) ? "" : full;
  });
}

function convertWikilink(rawTarget, rawLabel, linkResolver) {
  const target = rawTarget.trim();
  const display = (rawLabel ?? target.replace(/^old\s+/i, "")).trim();
  const href = linkResolver ? linkResolver(target) : null;
  return href ? `[${display}](${href})` : display;
}

function convertExternalLink(rawUrl, rawLabel, linkResolver) {
  const url = rawUrl.trim();
  const label = rawLabel.trim();
  const wikiMatch = url.match(
    /^https?:\/\/spheresofpower\.wikidot\.com\/([^/?#]+)/i,
  );
  if (wikiMatch && linkResolver) {
    const resolved = linkResolver(wikiMatch[1]);
    if (resolved) return `[${label}](${resolved})`;
  }
  return `[${label}](${url})`;
}

function convertSuperscripts(line) {
  return line
    .replace(/\^\^\s*(?:\*\*)?Source:(?:\*\*)?[^^\n]*\^\^/gi, "")
    .replace(
      /\^\^\s*(?:\*\*)?(Wiki Note|Clarification|Author(?:'s)? Note|Special Thanks|Note):(?:\*\*)?\s*([^^\n]+)\^\^/gi,
      (_m, label, rest) => `**${label}:** ${rest.trim()}`,
    )
    .replace(
      /\^\^([^\s^][^\n^]*)\^\^/g,
      (_m, inner) => `<sup>${inner.trim()}</sup>`,
    );
}

function applyEmphasisRules(masked) {
  return masked
    .replace(/\/\/\*\*([^*]+?)\*\*\/\//g, "***$1***")
    .replace(/\*\*\/\/((?:(?!\/\/)[^\n])+?)\/\/\*\*/g, "***$1***")
    .replace(/(^|[^:/a-zA-Z0-9])\/\/(\S(?:(?!\/\/)[^\n]*?\S)?)\/\//g, "$1*$2*")
    .replace(/(^|[^a-zA-Z0-9_])__([^_\n]+?)__(?![a-zA-Z0-9_])/g, "$1*$2*")
    .replace(
      /(^|[^-\w])--([^\s-](?:(?!--)[^\n])*?[^\s-]|[^\s-])--(?![-\w])/g,
      "$1~~$2~~",
    );
}

/** Convert inline Wikidot syntax into clean Markdown with URL protection. */
export function cleanInlineMarkdown(rawLine, options = {}) {
  const linkResolver = options.linkResolver ?? null;
  let line = stripHiddenPromptContent(
    normalizeQuotes(stripWikidotColor(rawLine)),
  )
    .replace(/[\u00a0\u202f\u2060]/g, " ")
    .replace(/\[\[\/?(?:span|size|a|f<|f>|div_?)\b[^\]]*\]\]/gi, "")
    .replace(/\[\[footnote\]\]([\s\S]*?)\[\[\/footnote\]\]/g, " ($1)")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?(?:span|font|b|i|u|strong|em)\b[^>]*>/gi, "");

  line = sanitizeWikidotRawHtml(line);
  line = stripCitationBrackets(line);
  line = convertSuperscripts(line);

  line = line
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, (_m, t, l) =>
      convertWikilink(t, l, linkResolver),
    )
    .replace(/\[\[\[([^\]]+)\]\]\]/g, (_m, t) =>
      convertWikilink(t, null, linkResolver),
    )
    .replace(/\[\*?((?:https?:\/\/|\/)[^\s\]]+)\s+([^\]]+)\]/g, (_m, u, l) =>
      convertExternalLink(u, l, linkResolver),
    );

  const { masked, urls } = maskUrls(line);
  line = unmaskUrls(applyEmphasisRules(masked), urls);

  return line
    .replace(/\s*\*\*Source:\*\*\s*(?:\[[^\]]+\]\([^)]+\)|[^\n]+)$/i, "")
    .replace(/(\*\*[^*\n]+:\*\*)([A-Za-z])/g, "$1 $2")
    .replace(/[ \t]+_[ \t]*$/, "")
    .trimEnd();
}

// ─── Pipe table conversion (colspans & row-headers) ──────────────────────────

function parsePipeCells(rawLine) {
  const parts = rawLine.trim().split("||");
  if (parts.length < 2) return [];
  const inner = parts.slice(1, parts.at(-1)?.trim() === "" ? -1 : parts.length);
  const cells = [];
  let spanCount = 1;

  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "" && i + 1 < inner.length) {
      spanCount++;
      continue;
    }
    const trimmedSeg = inner[i].trimStart();
    const isHeader = trimmedSeg.startsWith("~");
    const text = trimmedSeg.replace(/^~\s*/, "").trim();
    cells.push({ text, isHeader, span: spanCount });
    spanCount = 1;
  }
  return cells;
}

function expandCells(cells, options) {
  const out = [];
  for (const cell of cells) {
    out.push(cleanInlineMarkdown(cell.text, options));
    for (let k = 1; k < cell.span; k++) out.push("");
  }
  return out;
}

function rowColCount(row) {
  return row.reduce((sum, c) => sum + c.span, 0);
}

function formatMergedHeaderCell(superText, subText) {
  if (superText && subText) return `${superText} (${subText})`;
  return superText || subText;
}

function tryMergeSuperHeader(row0, row1, options) {
  const hasSpan = row0.some((c) => c.span > 1);
  if (!hasSpan || !row1.every((c) => c.isHeader)) return null;
  if (rowColCount(row0) !== rowColCount(row1)) return null;

  const merged = [];
  let colIdx = 0;
  for (const superCell of row0) {
    const superText = cleanInlineMarkdown(superCell.text, options);
    for (let k = 0; k < superCell.span; k++) {
      const subText = cleanInlineMarkdown(row1[colIdx]?.text ?? "", options);
      merged.push(formatMergedHeaderCell(superText, subText));
      colIdx++;
    }
  }
  return merged;
}

/**
 * Expand Wikidot `||~ ||||~ ...` colspan super-headers into flat header text
 * matching `convertPipeTable` so token-conservation diffs don't report false drifts.
 * @param {string} rawText
 * @returns {string}
 */
export function expandPipeSuperHeadersForDiff(rawText) {
  const lines = String(rawText ?? "").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i].trim();
    const next = lines[i + 1]?.trim() ?? "";
    if (cur.startsWith("||") && next.startsWith("||")) {
      const r0 = parsePipeCells(cur);
      const r1 = parsePipeCells(next);
      const merged =
        r0.length > 0 && r0.every((c) => c.isHeader)
          ? tryMergeSuperHeader(r0, r1, {})
          : null;
      if (merged) {
        out.push(`| ${merged.join(" | ")} |`);
        i++;
        continue;
      }
    }
    out.push(lines[i]);
  }
  return out.join("\n");
}

function isRowHeaderOnly(parsedRows) {
  if (parsedRows.length < 2) return false;
  return parsedRows.every(
    (row) =>
      row.length >= 2 &&
      row[0].isHeader &&
      row.slice(1).every((cell) => !cell.isHeader),
  );
}

function convertRowHeaderTable(parsedRows, options) {
  const colCount = rowColCount(parsedRows[0]);
  const out = [
    `| ${Array(colCount).fill("").join(" | ")} |`,
    `| ${Array(colCount).fill("---").join(" | ")} |`,
  ];
  for (const row of parsedRows) {
    const expanded = expandCells(row, options);
    if (expanded[0]) expanded[0] = `**${expanded[0]}**`;
    out.push(`| ${expanded.join(" | ")} |`);
  }
  return out;
}

function appendPipeBodyRows(
  parsedRows,
  startIdx,
  maxCols,
  hasInitialHeader,
  out,
  options,
) {
  let hasSeparator = hasInitialHeader;
  for (let i = startIdx; i < parsedRows.length; i++) {
    const expanded = expandCells(parsedRows[i], options);
    while (expanded.length < maxCols) expanded.push("");
    out.push(`| ${expanded.join(" | ")} |`);
    if (
      !hasSeparator &&
      (parsedRows[i].some((c) => c.isHeader) || i === startIdx)
    ) {
      out.push(`| ${expanded.map(() => "---").join(" | ")} |`);
      hasSeparator = true;
    }
  }
}

function convertPipeTable(tableLines, options) {
  const parsedRows = tableLines.map(parsePipeCells).filter((r) => r.length > 0);
  if (parsedRows.length === 0) return [];
  if (isRowHeaderOnly(parsedRows))
    return convertRowHeaderTable(parsedRows, options);

  const out = [];
  let startIdx = 0;
  if (parsedRows.length >= 2 && parsedRows[0].every((c) => c.isHeader)) {
    const mergedHeader = tryMergeSuperHeader(
      parsedRows[0],
      parsedRows[1],
      options,
    );
    if (mergedHeader) {
      out.push(
        `| ${mergedHeader.join(" | ")} |`,
        `| ${mergedHeader.map(() => "---").join(" | ")} |`,
      );
      startIdx = 2;
    }
  }

  const maxCols = parsedRows.reduce(
    (max, r) => Math.max(max, rowColCount(r)),
    0,
  );
  appendPipeBodyRows(
    parsedRows,
    startIdx,
    maxCols,
    out.length > 0,
    out,
    options,
  );
  return out;
}

// ─── Line-by-line body conversion ────────────────────────────────────────────

function findMinHeadingLevel(lines) {
  let minLevel = 6;
  let inCode = false;
  for (const line of lines) {
    const trimmed = line.trim().replace(/^>\s*/, "");
    if (/^\[\[code\b/i.test(trimmed)) inCode = true;
    else if (/^\[\[\/code\]\]$/i.test(trimmed)) inCode = false;
    else if (!inCode) {
      const match = trimmed.match(/^(\+{1,6})\*?\s+\S/);
      if (match) minLevel = Math.min(minLevel, match[1].length);
    }
  }
  return minLevel;
}

function ensureBlankLine(out) {
  if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
}

function flushTable(tableBuffer, out, options, state) {
  if (tableBuffer.length === 0) return;
  ensureBlankLine(out);
  const rows = convertPipeTable(tableBuffer, options);
  const prefix = state?.tableQuotePrefix ?? "";
  out.push(...(prefix ? rows.map((r) => `${prefix}${r}`) : rows), "");
  tableBuffer.length = 0;
  if (state) state.tableQuotePrefix = "";
}

function pushCodeLine(rawLine, out) {
  const cleaned = sanitizeWikidotRawHtml(
    stripHiddenPromptContent(stripWikidotColor(normalizeQuotes(rawLine))),
  );
  if (/^(?:-{4,}|~{4,})[ \t]*$/.test(cleaned.trim())) {
    ensureBlankLine(out);
    out.push("---");
    return;
  }
  const heading = cleaned.trim().match(/^(\+{1,6})\*?\s+(.*)$/);
  if (heading) {
    const depth = Math.min(6, heading[1].length + 1);
    out.push(`${"#".repeat(depth)} ${heading[2]}`);
    return;
  }
  out.push(
    /^\s*\* /.test(cleaned) ? cleaned.replace(/^(\s*)\* /, "$1- ") : cleaned,
  );
}

function handleCollapsibleOrNote(trimmed, state, out) {
  if (/^\[\[collapsible\b/i.test(trimmed)) {
    const showMatch = trimmed.match(/show\s*=\s*"([^"]*)"/i);
    const rawLabel = stripHiddenPromptContent(
      normalizeQuotes(showMatch?.[1] ?? "Details"),
    )
      .replace(/^\+\s*/, "")
      .trim();
    const label = escapeHtmlText(rawLabel || "Details");
    ensureBlankLine(out);
    out.push("<details>", `<summary>${label}</summary>`, "");
    return true;
  }
  if (/^\[\[\/collapsible\]\]$/i.test(trimmed)) {
    ensureBlankLine(out);
    out.push("</details>", "");
    return true;
  }
  if (/^\[\[note\]\]$/i.test(trimmed)) {
    state.inNote = true;
    ensureBlankLine(out);
    return true;
  }
  if (/^\[\[\/note\]\]$/i.test(trimmed)) {
    state.inNote = false;
    out.push("");
    return true;
  }
  return false;
}

function handleDirectiveLine(trimmed, state, out, options) {
  const codeOpen = trimmed.match(/^\[\[code\b[^\]]*\]\](.*)$/i);
  if (codeOpen) {
    state.inCode = true;
    ensureBlankLine(out);
    out.push("```");
    if (codeOpen[1].trim()) pushCodeLine(codeOpen[1].trim(), out);
    return true;
  }
  if (/^\[\[\/code\]\]$/i.test(trimmed)) {
    state.inCode = false;
    out.push("```", "");
    return true;
  }
  if (handleCollapsibleOrNote(trimmed, state, out)) return true;

  const tabOpen = trimmed.match(/^\[\[tab\s+([^\]]+)\]\]$/i);
  if (tabOpen) {
    ensureBlankLine(out);
    out.push(`## ${cleanInlineMarkdown(tabOpen[1].trim(), options)}`, "");
    return true;
  }
  return /^\[\[\/?(?:tabview|tab)\]\]$/i.test(trimmed);
}

function isSourceOnlyLine(trimmed) {
  return (
    /^\^\^\s*(?:\*{1,2})?Source:(?:\*{1,2})?/i.test(trimmed) ||
    /^\s*\*Source:[^*\n]+\*\s*$/i.test(trimmed)
  );
}

function normalizeBulletMarker(rawLine) {
  const starMatch = rawLine.match(/^([ \t]*)\* (.*)$/);
  if (starMatch) {
    const spaces = starMatch[1].replace(/\t/g, "  ").length;
    const indent = spaces === 1 ? "  " : " ".repeat(spaces);
    return `${indent}- ${starMatch[2]}`;
  }
  if (/^--[ \t]+/.test(rawLine)) {
    return `  - ${rawLine.replace(/^--[ \t]+/, "")}`;
  }
  if (/^--[A-Za-z]/.test(rawLine) && !/^--(?:[^-\n]|-(?!-))+--/.test(rawLine)) {
    return `  - ${rawLine.slice(2)}`;
  }
  return rawLine;
}

function appendOrderedLine(orderedMatch, state, out, options) {
  state.orderedCount++;
  const prev = out[out.length - 1] ?? "";
  if (out.length > 0 && prev.trim() !== "" && !/^\s*\d+\.\s+/.test(prev)) {
    out.push("");
  }
  const content = cleanInlineMarkdown(orderedMatch[2], options);
  const line = `${orderedMatch[1]}${state.orderedCount}. ${content}`;
  out.push(state.inNote ? `> ${line}` : line);
}

function shouldSeparateListTransition(cleaned, prev) {
  const isBullet = /^\s*- /.test(cleaned);
  const prevIsList = /^\s*(?:- |\d+\. )/.test(prev);
  if (isBullet && prev.trim() !== "" && !prevIsList && !prev.startsWith("|")) {
    return true;
  }
  return !isBullet && cleaned.trim() !== "" && prevIsList;
}

function processListOrProseLine(rawLine, state, out, options) {
  if (/^\s*(?:\*|#)\s*$/.test(rawLine)) {
    state.orderedCount = 0;
    out.push("");
    return;
  }
  const orderedMatch = rawLine.match(/^(\s*)#\s+(.+)$/);
  if (orderedMatch) {
    appendOrderedLine(orderedMatch, state, out, options);
    return;
  }
  state.orderedCount = 0;
  const rawCleaned = cleanInlineMarkdown(
    normalizeBulletMarker(rawLine),
    options,
  );
  const cleaned = /^\s*(?:[-*] |\d+\. )/.test(rawCleaned)
    ? rawCleaned
    : rawCleaned.replace(/^[ \t]+/, "");
  if (shouldSeparateListTransition(cleaned, out[out.length - 1] ?? "")) {
    out.push("");
  }
  out.push(state.inNote && cleaned.trim() ? `> ${cleaned.trim()}` : cleaned);
}

function formatHeadingLine(headingMatch, state, options, quotePrefix) {
  const depth = Math.min(
    6,
    Math.max(2, headingMatch[1].length - state.minHeading + 2),
  );
  const text = cleanInlineMarkdown(headingMatch[2].trim(), options);
  return `${quotePrefix}${"#".repeat(depth)} ${text}`;
}

function processQuotedStructuralLine(trimmed, state, out, options) {
  const qMatch = trimmed.match(/^>\s?(.*)$/);
  if (!qMatch) return false;
  const inner = qMatch[1].trim();
  if (inner.startsWith("||")) {
    if (state.tableBuffer.length > 0 && state.tableQuotePrefix !== "> ") {
      flushTable(state.tableBuffer, out, options, state);
    }
    state.orderedCount = 0;
    state.tableQuotePrefix = "> ";
    state.tableBuffer.push(inner);
    return true;
  }
  const headingMatch = inner.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!headingMatch) return false;
  flushTable(state.tableBuffer, out, options, state);
  state.orderedCount = 0;
  out.push(formatHeadingLine(headingMatch, state, options, "> "));
  return true;
}

function appendPipeRowToBuffer(trimmed, state, out, options) {
  if (!trimmed.startsWith("||")) return false;
  if (state.tableBuffer.length > 0 && state.tableQuotePrefix !== "") {
    flushTable(state.tableBuffer, out, options, state);
  }
  state.orderedCount = 0;
  state.tableQuotePrefix = "";
  state.tableBuffer.push(trimmed);
  return true;
}

function processRuleOrHeadingLine(trimmed, state, out, options) {
  if (/^(?:-{4,}|~{4,}|={4,})$/.test(trimmed)) {
    state.orderedCount = 0;
    ensureBlankLine(out);
    if (out.at(-1) !== "---") out.push("---", "");
    return true;
  }
  const headingMatch = trimmed.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!headingMatch) return false;
  state.orderedCount = 0;
  ensureBlankLine(out);
  out.push(formatHeadingLine(headingMatch, state, options, ""), "");
  return true;
}

function processBodyLine(rawLine, state, out, options) {
  const trimmed = rawLine.trim();
  if (state.inCode && !/^\[\[\/code\]\]$/i.test(trimmed)) {
    pushCodeLine(rawLine, out);
    return;
  }
  if (
    appendPipeRowToBuffer(trimmed, state, out, options) ||
    processQuotedStructuralLine(trimmed, state, out, options)
  ) {
    return;
  }
  flushTable(state.tableBuffer, out, options, state);
  if (
    handleDirectiveLine(trimmed, state, out, options) ||
    isSourceOnlyLine(trimmed)
  ) {
    state.orderedCount = 0;
    return;
  }
  if (!processRuleOrHeadingLine(trimmed, state, out, options)) {
    processListOrProseLine(rawLine, state, out, options);
  }
}

function mergeOrSeparateTablePair(result, seg) {
  const nextRows = seg.split("\n");
  const firstCells = nextRows[0]
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
  if (firstCells.some((c) => /\bcont\./i.test(c)) && nextRows.length >= 3) {
    result[result.length - 1] = [result.at(-1), ...nextRows.slice(2)].join(
      "\n",
    );
    return;
  }
  result.push("---", seg);
}

function normalizeAdjacentTables(text) {
  const spaced = text.replace(
    /^(\*\*[^\n]+\*\*)\n(\|[^\n]+\|\n\|[\s:|-]+\|)/gm,
    "$1\n\n$2",
  );
  if (!/\|\s*\n(?:\s*\n)+\s*\|/.test(spaced)) return spaced;

  const result = [];
  for (const seg of spaced.split(/\n{2,}/)) {
    const isTable = /^\|.*\|$/.test(seg.split("\n")[0]?.trim() ?? "");
    const prev = result.at(-1);
    const prevIsTable =
      prev !== undefined &&
      /^\|.*\|$/.test(prev.split("\n").at(-1)?.trim() ?? "");
    if (isTable && prevIsTable) mergeOrSeparateTablePair(result, seg);
    else result.push(seg);
  }
  return result.join("\n\n");
}

function collapseBlankLines(lines) {
  return lines
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Strip Wikidot directives, promo sideboxes, and convert block tables before
 * section/feature splitting or Markdown conversion.
 * @param {string} rawText
 * @returns {string}
 */
export function preprocessWikidotBlocks(rawText) {
  return convertBlockTables(stripDivsAndBoilerplate(rawText));
}

/**
 * Convert raw Wikidot page text (without archive headers) into clean,
 * `scripts/validate.mjs`-compliant Markdown.
 */
export function convertWikidotToMarkdown(rawText, options = {}) {
  const withTables = preprocessWikidotBlocks(rawText);
  const joined = joinMultilineSuperscripts(withTables);
  const lines = joinMultilinePipeRows(joined.split("\n"));
  const state = {
    minHeading: findMinHeadingLevel(lines),
    tableBuffer: [],
    tableQuotePrefix: "",
    inNote: false,
    inCode: false,
    orderedCount: 0,
  };
  const out = [];

  for (const line of lines) {
    processBodyLine(line, state, out, options);
  }
  flushTable(state.tableBuffer, out, options, state);

  return normalizeAdjacentTables(collapseBlankLines(out));
}
