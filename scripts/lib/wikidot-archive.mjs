/**
 * Deterministic Wikidot archive `.txt` -> validated Markdown converter.
 * Shared by archive-conversion scripts so every converted page obeys
 * `scripts/validate.mjs` body rules and Zod frontmatter contracts.
 */
import { stringify as stringifyYaml } from "yaml";
import { convertWikidotTable, normalizeQuotes } from "./wikidot-markup.mjs";

const CITATION_BRACKET_RE =
  /\s*\[(?:Apoc|SUE|Alienist HB|DRS|LG|SM—|RW HB|LotS|SA:BG|CotS|SoG|Jester['’]s HB|3PP)[^\]]*\]/g;
const STRUCTURAL_LINE_RE =
  /^\[\[(?:\/?(?:module|tabview|tab|toc|=|div|include|image|f<|f>|size|span|a)|>|<|\/<|\/>|\/f<|\/f>)\b/i;

/** Convert a page slug or heading into a V2/V59-safe lowercase kebab-case id. */
export function slugifyArchiveId(raw) {
  const cleaned = normalizeQuotes(String(raw))
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) return "untitled";
  const prefix6 = cleaned.slice(0, 6);
  const looksLikeHexColor =
    prefix6.length === 6 &&
    /^[0-9a-f]+$/.test(prefix6) &&
    /[0-9]/.test(prefix6);
  return looksLikeHexColor ? `entry-${cleaned}` : cleaned;
}

/** Convert a Wikidot `[[collapsible ...]]` opening line into HTML `<details>`. */
function formatCollapsibleOpen(trimmed) {
  const showMatch = trimmed.match(/show\s*=\s*"([^"]*)"/i);
  const label = normalizeQuotes(showMatch?.[1] ?? "Details")
    .replace(/^\+\s*/, "")
    .trim();
  return [`<details>`, `<summary>${label || "Details"}</summary>`, ""];
}

/** Convert a Wikidot `[[tab Title]]` line into a Markdown H3 heading. */
function formatTabHeading(trimmed) {
  const match = trimmed.match(/^\[\[tab\s+([^\]]+)\]\]$/i);
  if (!match) return null;
  return `### ${cleanInlineText(match[1].trim())}`;
}

/** Convert a Wikidot `+` heading into a Markdown `#` heading (shifted to H2..H6). */
function formatWikidotHeading(trimmed, minLevel) {
  const match = trimmed.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  const depth = Math.min(Math.max(match[1].length - minLevel + 2, 2), 6);
  return `${"#".repeat(depth)} ${cleanInlineText(match[2].trim())}`;
}

/** Strip/convert inline Wikidot markup so `scripts/validate.mjs` passes cleanly. */
export function cleanInlineText(raw) {
  let line = normalizeQuotes(raw).replace(/[\u00a0\u202f\u2060]/g, " ");
  line = line.replace(/<INCLUDED-PAGE\b[^>]*>/gi, "");
  line = line.replace(/##[^|#\n]+\|([^#\n]+)##/g, "$1");
  line = line.replace(/##[0-9a-fA-F]{6}\|/g, "");
  line = line.replace(
    /\[\[\/?(?:span|size|a|f<|f>|div|note)\b[^\]]*\]\]/gi,
    "",
  );
  line = line.replace(/\[\[\[[^\]|]+\|([^\]]+)\]\]\]/g, "$1");
  line = line.replace(/\[\[\[([^\]]+)\]\]\]/g, "$1");
  line = line.replace(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, "[$2]($1)");
  line = line.replace(/\[\[footnote\]\]([\s\S]*?)\[\[\/footnote\]\]/g, "$1");
  line = line.replace(
    /\^\^\s*(?:\*\*)?(?:Wiki Note|Note|Clarification|Source):([^^]+)\^\^/gi,
    "",
  );
  line = line.replace(
    /<sup>\s*(?:\*\*)?(?:Wiki Note|Note|Clarification|Source):([\s\S]*?)<\/sup>/gi,
    "$1",
  );
  line = line.replace(/\^\^([^\s^][^\n^]*)\^\^/g, "<sup>$1</sup>");
  line = line.replace(CITATION_BRACKET_RE, "");
  line = line.replace(/__([^_\n]{1,120})__/g, "*$1*");
  line = line.replace(/(^|[^:/a-zA-Z0-9])\/\/([^\s/][^/\n]*)\/\//g, "$1*$2*");
  line = line.replace(/^(\s*)\* /, "$1- ");
  line = line.replace(/[ \t]+_[ \t]*$/g, "");
  line = line.replace(/(\*\*[^*\n]+:\*\*)([A-Za-z])/g, "$1 $2");
  return line;
}

function findMinHeadingLevel(lines) {
  let minLevel = 6;
  for (const line of lines) {
    const match = line.trim().match(/^(\+{1,6})\*?\s+\S/);
    if (match) minLevel = Math.min(minLevel, match[1].length);
  }
  return minLevel;
}

function flushTable(tableBuffer, out) {
  if (tableBuffer.length === 0) return;
  if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
  for (const row of convertWikidotTable(tableBuffer)) {
    out.push(cleanInlineText(row));
  }
  tableBuffer.length = 0;
  out.push("");
}

function ensurePrecedingBlank(out) {
  if (out.length > 0 && out[out.length - 1].trim() !== "") {
    out.push("");
  }
}

function handleBlockDirective(trimmed, state, out) {
  if (/^\[\[collapsible\b/i.test(trimmed)) {
    ensurePrecedingBlank(out);
    out.push(...formatCollapsibleOpen(trimmed));
    return true;
  }
  if (/^\[\[\/collapsible\]\]$/i.test(trimmed)) {
    ensurePrecedingBlank(out);
    out.push("</details>", "");
    return true;
  }
  if (/^\[\[note\]\]$/i.test(trimmed)) {
    state.inNote = true;
    ensurePrecedingBlank(out);
    return true;
  }
  if (/^\[\[\/note\]\]$/i.test(trimmed)) {
    state.inNote = false;
    out.push("");
    return true;
  }
  if (/^\[\[code\b/i.test(trimmed) || /^\[\[\/code\]\]$/i.test(trimmed)) {
    out.push("```");
    return true;
  }
  const tabHeading = formatTabHeading(trimmed);
  if (tabHeading) {
    ensurePrecedingBlank(out);
    out.push(tabHeading, "");
    return true;
  }
  return false;
}

function isSkippedLine(trimmed) {
  if (/^\^\^\s*Source:/i.test(trimmed)) return true;
  if (/^<INCLUDED-PAGE\b/i.test(trimmed)) return true;
  if (STRUCTURAL_LINE_RE.test(trimmed)) return true;
  return false;
}

function collapseBlankLines(lines) {
  const out = [];
  let blanks = 0;
  for (const line of lines) {
    if (line.trim() === "") {
      blanks++;
      if (blanks <= 1) out.push("");
    } else {
      blanks = 0;
      out.push(line.trimEnd());
    }
  }
  while (out.length > 0 && out[0] === "") out.shift();
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

function appendCleanedLine(rawLine, state, out) {
  const cleaned = cleanInlineText(rawLine);
  if (/^\s*#{1,6}\s+\S/.test(cleaned)) ensurePrecedingBlank(out);
  if (/^\s*- /.test(cleaned)) {
    const prev = out[out.length - 1] ?? "";
    if (prev.trim() !== "" && !/^\s*- /.test(prev) && !prev.startsWith("|")) {
      out.push("");
    }
  }
  out.push(state.inNote && cleaned.trim() ? `> ${cleaned.trim()}` : cleaned);
}

function processNonTableLine(rawLine, trimmed, minHeading, state, out) {
  if (handleBlockDirective(trimmed, state, out) || isSkippedLine(trimmed)) {
    return;
  }
  if (/^(?:-{3,}|~{4,}|={3,})$/.test(trimmed)) {
    ensurePrecedingBlank(out);
    out.push("---", "");
    return;
  }
  const heading = formatWikidotHeading(trimmed, minHeading);
  if (heading) {
    ensurePrecedingBlank(out);
    out.push(heading, "");
    return;
  }
  appendCleanedLine(rawLine, state, out);
}

/** Convert raw Wikidot page text into clean, `validate.mjs`-compliant Markdown. */
export function convertArchiveBody(rawText) {
  const rawLines = String(rawText).replace(/\r\n?/g, "\n").split("\n");
  const minHeading = findMinHeadingLevel(rawLines);
  const out = [];
  const tableBuffer = [];
  const state = { inNote: false };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("||")) {
      tableBuffer.push(trimmed);
      continue;
    }
    flushTable(tableBuffer, out);
    processNonTableLine(rawLine, trimmed, minHeading, state, out);
  }

  flushTable(tableBuffer, out);
  return collapseBlankLines(out);
}

/** Serialize frontmatter + converted Markdown body into a complete `.md` file. */
export function formatArchiveEntry({ id, name, extraFrontmatter = {}, body }) {
  const frontmatter = {
    id,
    name: normalizeQuotes(name).trim(),
    ...extraFrontmatter,
  };
  const yamlBlock = stringifyYaml(frontmatter).trimEnd();
  return `---\n${yamlBlock}\n---\n\n${body.trim()}\n`;
}
