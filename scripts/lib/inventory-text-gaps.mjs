/**
 * Source paragraphs whose text is in no content file. Item status comes from
 * entry and block matches; this finds text that was dropped inside or beside a
 * ported entry. Pure functions: the caller reads the files.
 */
import {
  ALTERNATE_VERSION_TABS,
  normalizeText,
  sourceLines,
  trackTab,
} from "./inventory-evidence.mjs";

const GRAM_WORDS = 4;
/** Shorter lines are labels and list stubs, too short to judge. */
const MIN_PARAGRAPH_WORDS = 12;
/** A paragraph with fewer of its word runs than this in the repo is absent. */
const ABSENT_SHARE = 0.3;
const EXCERPT_CHARS = 110;

/** Tables, Wikidot modules, citations, source lines, and wiki navigation. */
const SKIPPED_LINE_RE =
  /^\s*(?:\|\||\[\[|\^\^|(?:\*\*)?Source\b)|random\.org|click the header|this wiki|^\s*\*\*See Also|can be found on the .{0,60}\[\[\[|find the relevant .{0,60}\[\[\[|^\s*See \[\[\[|^\s*(?:\*\*|\/\/)?Wiki Note/i;
const HEADING_RE = /^(\++)\*?\s+(.*)$/;

/** A grouping header; each entry below it states its own requirement. */
const LEVEL_HEADER_RE =
  /^the following .{0,40} require you to be \d+\w\w level/;

const KIND_RULES = [
  ["level-header", ({ words }) => LEVEL_HEADER_RE.test(words)],
  ["favored-class", ({ section }) => /favored class/i.test(section)],
  ["role-flavor", ({ words }) => words.startsWith("role ")],
  ["archetype-summary", ({ section }) => /archetype/i.test(section)],
];

function wordRuns(words, size = GRAM_WORDS) {
  const list = words.split(" ");
  const runs = [];
  for (let i = 0; i + size <= list.length; i++) {
    runs.push(list.slice(i, i + size).join(" "));
  }
  return runs;
}

/** Every run of words in the given normalized texts. */
export function buildWordRunSet(texts, size) {
  const set = new Set();
  for (const text of texts) {
    for (const run of wordRuns(text.trim(), size)) set.add(run);
  }
  return set;
}

function headingTitle(raw) {
  return raw.replace(/\[\[[^\]]*\]\]|\[[^\]]*\]|##[a-z0-9]+\||##/gi, "").trim();
}

function trackHeading(stack, line) {
  const match = line.match(HEADING_RE);
  if (!match) return false;
  const level = match[1].length;
  while (stack.length && stack.at(-1).level >= level) stack.pop();
  stack.push({ level, title: headingTitle(match[2]) });
  return true;
}

function paragraphKind(section, words) {
  const found = KIND_RULES.find(([, test]) => test({ section, words }));
  return found ? found[0] : "rules";
}

function absentParagraph(line, runSet) {
  if (SKIPPED_LINE_RE.test(line)) return null;
  const words = normalizeText(line);
  if (words.split(" ").length < MIN_PARAGRAPH_WORDS) return null;
  const runs = wordRuns(words);
  const found = runs.filter((run) => runSet.has(run)).length;
  return found / runs.length < ABSENT_SHARE ? words : null;
}

/** The paragraphs of one archive page that no content file holds. */
export function findTextGaps(source, runSet) {
  const headings = [];
  const gaps = [];
  let tab = null;
  for (const [index, line] of sourceLines(source).entries()) {
    tab = trackTab(line, tab);
    if (ALTERNATE_VERSION_TABS.includes(tab)) continue;
    if (trackHeading(headings, line)) continue;
    const words = absentParagraph(line, runSet);
    if (!words) continue;
    const section = headings.map((heading) => heading.title).join(" > ");
    gaps.push({
      line: index + 1,
      kind: paragraphKind(section, words),
      section,
      excerpt: line.trim().slice(0, EXCERPT_CHARS),
    });
  }
  return gaps;
}
