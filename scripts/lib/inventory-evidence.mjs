/**
 * Text evidence for the Wikidot inventory.
 *
 * A name match alone can hide a real gap, so these helpers extract an item's own
 * block from the archive page and check that its words are present in the repo
 * files of the same page or owner. Pure functions: the caller reads the files.
 */

/** Share of an item's source chunks that must exist in one repo file. */
export const PRESENT_COVERAGE = 0.85;
/** Below `PRESENT_COVERAGE` but at or above this, the port is incomplete. */
const PARTIAL_COVERAGE = 0.4;

/**
 * Wikidot tabs that restate the page for a different book. Their text is weighed
 * separately (`alternateVersionText`), not as part of each item.
 */
export const ALTERNATE_VERSION_TABS = ["Gleam of Eternity"];

const TAB_RE = /^\s*\[\[tab\s+([^\]]+)\]\]/i;
const TAB_END_RE = /^\s*\[\[\/tab\]\]/i;

export const CHUNK_WORDS = 8;
const MIN_EVIDENCE_WORDS = 3;
const RESTATEMENT_OVERLAP = 0.8;
const MIN_BARE_WORDS = 6;

const LINK_RULES = [
  // Links first, so a URL never reaches the word list.
  [/\[\[\[[^\]|]*\|([^\]]*)\]\]\]/g, "$1"],
  [/\[\[\[([^\]]*)\]\]\]/g, "$1"],
  // Source superscripts (`^^ARG^^`) are citations, not rules text.
  [/\^\^[^^\n]*\^\^|<sup>[^<\n]*<\/sup>/g, ""],
  // Some pages glue the book code to the word (`sphereUSoP`).
  [/(?<=[a-z)])(?:USoP|UP|UE|UM|UC|APG)\b/g, ""],
  [/\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1"],
  // Book codes such as `[SA:MRT]` or `[SM—]`, which ported bodies drop.
  [/\[(?=[^\]]*[A-Z])[A-Z0-9][A-Za-z0-9:—'’ ]{0,14}\]/g, ""],
  [/\((?:SoP|USoP|SoM|SoG)\)/g, ""],
];

const MARKUP_RULES = [
  ...LINK_RULES,
  [/\[\*?(?:https?:\/\/|\/)[^\s\]]*\s+([^\]]*)\]/g, "$1"],
  [/\[\[\/?[^\]]*\]\]/g, " "],
  [/<[^<>\n]*>/g, " "],
  [/https?:\/\/\S+/g, " "],
  [/##[a-z0-9]+\|/gi, " "],
  [/##|\*\*|\/\/|__|\^\^|@@/g, ""],
  [/['’‘`*_]/g, ""],
];

function applyRules(raw, rules) {
  let text = String(raw);
  for (const [pattern, replacement] of rules) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

/** Reduce Wikidot or Markdown text to a space-separated lowercase word list. */
export function normalizeText(raw) {
  const words = applyRules(raw, MARKUP_RULES)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  return words ? words.join(" ") : "";
}

// ─── Source page anchors ─────────────────────────────────────────────────────

const HEADING_RE = /^(\+{1,6})\*?\s+(.*)$/;
const COLOR_HEADING_RE = /^##[a-z0-9]+\|(.+?)##\s*$/i;
const LEAD_RE = /^\s*((?:[*#]+|-)\s+)?(\*\*|__|\/\/)(.+?)\2(.*)$/;
const BULLET_RE = /^\s*(?:[*#]+|-)\s+(.+)$/;
const LABEL_RE = /^([A-Z][A-Za-z'’ ]{2,40}: .*)$/;
const TABLE_ROW_RE = /^\s*\|\|/;

function stripParentheticals(text) {
  let current = text;
  let next = current.replace(/\([^()]*\)/g, "");
  while (next !== current) {
    current = next;
    next = current.replace(/\([^()]*\)/g, "");
  }
  return current;
}

function stripQualifiers(title) {
  const plain = title
    .replace(/##[a-z0-9]+\|/gi, "")
    .replace(/##/g, "")
    .replace(/\[[^\]]*\]/g, "");
  return stripParentheticals(plain)
    .replace(/[\s:.*†]+$/g, "")
    .trim();
}

function invertCommaName(title) {
  const match = title.match(/^([^,]+),\s*([^,]+)$/);
  return match ? `${match[2]} ${match[1]}` : null;
}

/** `Glorious Evolution package)` lost the start of its `(... package)`. */
function dropTruncatedQualifier(title) {
  if (title.includes("(") || !title.endsWith(")")) return null;
  return title.replace(/\s+\S+\)$/, "");
}

/** Every normalized form under which a title or item name may be written. */
export function titleKeys(rawTitle) {
  const title = applyRules(rawTitle, LINK_RULES);
  const bare = stripQualifiers(title);
  const forms = [
    title,
    bare,
    invertCommaName(bare),
    // `Arcane Tension: text` and truncated `Name (Su) package)` inventory names.
    stripQualifiers(title.split(/:\s/)[0]),
    stripQualifiers(title.split("(")[0]),
    dropTruncatedQualifier(title),
  ].filter(Boolean);
  return [...new Set(forms.map(normalizeText).filter(Boolean))];
}

function tableCells(line) {
  return line
    .split("||")
    .map((cell) => cell.replace(/^[~=<>]+\s*/, "").trim())
    .filter(Boolean);
}

/**
 * A lead-in alone on its line (`**Thunder**`) is a title. It owns the field and
 * list lead-ins below it (`**Trigger:** …`), which are one level deeper.
 */
/** `**Sentinel, Siccatite (CR 8)**` opens a stat block with bold field lines. */
const STAT_BLOCK_TITLE_RE = /\(CR [^)]*\)\s*$/;

function leadLevel(marker, delim, title, rest) {
  if (marker || delim === "//" || rest.replace(/[\s\u00a0:]+/g, "")) return 8;
  return STAT_BLOCK_TITLE_RE.test(title) ? 6 : 7;
}

function leadAnchor([, marker, delim, title, rest]) {
  const level = leadLevel(marker, delim, title, rest);
  return { kind: "bold", level, listItem: Boolean(marker), title, rest };
}

function classifyLine(line) {
  const colored = line.match(COLOR_HEADING_RE);
  if (colored) return { kind: "heading", level: 6, title: colored[1] };
  const heading = line.match(HEADING_RE);
  if (heading) {
    return { kind: "heading", level: heading[1].length, title: heading[2] };
  }
  const lead = line.match(LEAD_RE);
  if (lead) return leadAnchor(lead);
  if (TABLE_ROW_RE.test(line)) {
    const [first] = tableCells(line);
    if (first) return { kind: "row", level: 9, title: first };
  }
  const bullet = line.match(BULLET_RE);
  if (bullet) return { kind: "bullet", level: 10, title: bullet[1] };
  // An unmarked `Name: text` paragraph opens with its name, like a bullet.
  const label = line.match(LABEL_RE);
  if (label) return { kind: "bullet", level: 10, title: label[1] };
  return null;
}

/** The tab that is open after this line. */
export function trackTab(line, current) {
  if (TAB_END_RE.test(line)) return null;
  return line.match(TAB_RE)?.[1].trim() ?? current;
}

const HEADING_ROLE_PREFIX_RE =
  /^(?:Prestige Class|Base Class|Class|Archetype):\s+(.+)$/i;

/** `**Master: Elemental Defense**` is also filed under `Elemental Defense`. */
function anchorKeys({ kind, title }) {
  const ranked = kind === "bold" ? title.match(/^\w+:\s+(.+)$/)?.[1] : null;
  const rolePrefixed =
    kind === "heading" ? title.match(HEADING_ROLE_PREFIX_RE)?.[1] : null;
  const keys = [
    ...titleKeys(title),
    ...(ranked ? titleKeys(ranked) : []),
    ...(rolePrefixed ? titleKeys(rolePrefixed) : []),
  ];
  return [...new Set(keys)];
}

function addAnchor(state, found, index) {
  const { stack } = state;
  while (stack.length && stack.at(-1).level >= found.level) stack.pop();
  state.anchors.push({
    ...found,
    line: index,
    alternate: ALTERNATE_VERSION_TABS.includes(state.tab),
    keys: anchorKeys(found),
    ancestors: stack.flatMap((parent) => parent.keys),
  });
  if (found.kind === "heading") stack.push(state.anchors.at(-1));
}

/** Index the headings, bold lead-ins, and table rows of one archive page. */
const MODULE_OPEN_RE = /^\s*\[\[(html|code|module)\b[^\]]*\]\]/i;
const MODULE_CLOSE_RE = /\[\[\/(html|code|module)\]\]/i;
const SIDEBOX_OPEN_RE = /\[\[div\b[^\]]*(?:noselect|float:\s*right)[^\]]*\]\]/i;
const SIDEBOX_CLOSE_RE = /\[\[\/div\]\]/i;

function stripSideBoxLine(line, state) {
  if (state.inSideBox) {
    const closeIdx = line.search(SIDEBOX_CLOSE_RE);
    if (closeIdx < 0) return "[[module]]";
    state.inSideBox = false;
    const tail = line.slice(closeIdx + 8);
    return tail.trim() ? tail : "[[module]]";
  }
  const openMatch = line.match(SIDEBOX_OPEN_RE);
  if (!openMatch) return line;
  const before = line.slice(0, openMatch.index);
  const afterOpen = line.slice(openMatch.index + openMatch[0].length);
  const closeIdx = afterOpen.search(SIDEBOX_CLOSE_RE);
  if (closeIdx < 0) {
    state.inSideBox = true;
    return before.trim() ? before : "[[module]]";
  }
  const joined = `${before}${afterOpen.slice(closeIdx + 8)}`;
  return joined.trim() ? joined : "[[module]]";
}

/**
 * Page lines with the body of each script, code widget, or floated sidebox
 * blanked, so that line numbers stay true and widget/sidebox chrome is never
 * read as rules.
 */
function isSingleLineBlock(line, lines, index) {
  if (MODULE_CLOSE_RE.test(line)) return true;
  if (/^\s*\[\[module(?:\b[^\]]*\/)?\]\]\s*$/i.test(line)) return true;
  for (let j = index + 1; j < lines.length; j++) {
    if (MODULE_CLOSE_RE.test(lines[j])) return false;
    if (MODULE_OPEN_RE.test(lines[j])) return true;
  }
  return true;
}

export function sourceLines(text) {
  const state = { inModule: false, inSideBox: false };
  const rawLines = String(text).split(/\r?\n/);
  return rawLines.map((line, index) => {
    if (state.inModule) {
      if (MODULE_CLOSE_RE.test(line)) state.inModule = false;
      return "[[module]]";
    }
    if (MODULE_OPEN_RE.test(line)) {
      state.inModule = !isSingleLineBlock(line, rawLines, index);
      return "[[module]]";
    }
    return stripSideBoxLine(line, state);
  });
}

export function parseSourcePage(text) {
  const lines = sourceLines(text);
  const state = { anchors: [], stack: [], tab: null };
  for (const [index, line] of lines.entries()) {
    state.tab = trackTab(line, state.tab);
    const tabTitle = line.match(TAB_RE)?.[1].trim();
    if (tabTitle && !ALTERNATE_VERSION_TABS.includes(tabTitle)) {
      addAnchor(state, { kind: "heading", level: 0, title: tabTitle }, index);
    }
    const found = classifyLine(line);
    if (found) addAnchor(state, found, index);
  }
  const byKey = new Map();
  const bullets = [];
  for (let position = 0; position < state.anchors.length; position++) {
    const anchor = state.anchors[position];
    const entry = { anchor, position };
    if (anchor.kind === "bullet") {
      bullets.push({ ...entry, normTitle: normalizeText(anchor.title) });
      continue;
    }
    for (const key of anchor.keys) {
      const list = byKey.get(key);
      if (list) list.push(entry);
      else byKey.set(key, [entry]);
    }
  }
  return {
    lines,
    anchors: state.anchors,
    _index: { byKey, bullets },
  };
}

/** Alternate book versions with raw lines preserved for paragraph chunking. */
export function alternateVersionBlocks(text) {
  const versions = new Map();
  let tab = null;
  for (const line of String(text).split(/\r?\n/)) {
    tab = trackTab(line, tab);
    if (!ALTERNATE_VERSION_TABS.includes(tab) || TAB_RE.test(line)) continue;
    const list = versions.get(tab) ?? [];
    list.push(line);
    versions.set(tab, list);
  }
  return [...versions].map(([name, lines]) => ({
    tab: name,
    lines,
    words: normalizeText(lines.join("\n")),
  }));
}

/** The words of each alternate book version on a page, one entry per tab. */
export function alternateVersionText(text) {
  return alternateVersionBlocks(text).map(({ tab, words }) => ({ tab, words }));
}

// ─── Item blocks ─────────────────────────────────────────────────────────────

const ONE_LINE_KINDS = new Set(["row", "bullet"]);

function endsBlock(anchor, next) {
  return next.level <= anchor.level;
}

/** `+++ War Talent Types` explains later talents, not the rule above it. */
const TYPES_HEADING_RE = /^\s*\+{2,4}\*?\s.*Talent Types/i;

/**
 * Every block stops at a tab boundary and at a talent types heading. Plain lead-ins also stop at a rule line,
 * and list lead-ins at a blank line.
 */
function breaksBlock(anchor, line) {
  if (TAB_RE.test(line) || TAB_END_RE.test(line)) return true;
  if (TYPES_HEADING_RE.test(line)) return true;
  if (anchor.kind !== "bold") return false;
  return anchor.listItem ? line.trim() === "" : line.startsWith("----");
}

function blockEnd(parsed, position) {
  const anchor = parsed.anchors[position];
  if (ONE_LINE_KINDS.has(anchor.kind)) return anchor.line + 1;
  const next = parsed.anchors.find(
    (other, i) => i > position && endsBlock(anchor, other),
  );
  const limit = next?.line ?? parsed.lines.length;
  for (let line = anchor.line + 1; line < limit; line++) {
    if (breaksBlock(anchor, parsed.lines[line])) return line;
  }
  return limit;
}

const NOISE_LINE_RE =
  /^\s*(?:\^\^.*\^\^|\[\[.*\]\]|-{4,}|(?:\*\*|__)?Source:.*|\$\d+(?:\.\d\d)?)\s*$/i;

/** `++++ Arcane Tension: The power princess may…` keeps its text in the title. */
const INLINE_HEADING_RE = /^[^:]{2,60}:\s+((?:\S+\s+){7,}\S.*)$/;

function openingText({ kind, title, rest }) {
  if (kind === "bold") return rest ?? "";
  return title.match(INLINE_HEADING_RE)?.[1] ?? "";
}

const HEADER_ROW_RE = /^\s*(?:\|\|+~[^|]*)+\|\|\s*$/;
const MERGED_CELL_RE = /^\s*\|\|.*\|\|\|\|~/;

/** A header with merged cells is laid out differently in Markdown. */
function withoutMergedHeaders(lines) {
  if (!lines.some((line) => MERGED_CELL_RE.test(line))) return lines;
  return lines.filter((line) => !HEADER_ROW_RE.test(line));
}

const POINTER_SENTENCE_RE =
  /\bSee \[\[\[[^\]]*\]\]\] for more information[^.\n]*\./g;

function blockText(parsed, position) {
  const anchor = parsed.anchors[position];
  if (ONE_LINE_KINDS.has(anchor.kind)) return parsed.lines[anchor.line];
  const lead = openingText(anchor);
  const body = parsed.lines
    .slice(anchor.line + 1, blockEnd(parsed, position))
    .filter((line) => !NOISE_LINE_RE.test(line));
  const text = [lead, ...withoutMergedHeaders(body)].join("\n");
  return text.replace(POINTER_SENTENCE_RE, "");
}

function singular(key) {
  return key.replace(/(?:es|s)$/, "");
}

function underPrefix(anchor, prefix) {
  const want = singular(prefix);
  if (anchor.ancestors.some((key) => key.includes(want))) return true;
  const words = prefix.split(" ").map(singular).filter(Boolean);
  return (
    words.length >= 2 &&
    anchor.ancestors.some((key) => words.every((w) => key.includes(w)))
  );
}

function sectionScore(anchor, section) {
  const parts = String(section ?? "")
    .split(/[>/]/)
    .flatMap((part) => titleKeys(part.trim()));
  return parts.filter((part) => anchor.ancestors.includes(part)).length;
}

/** `FCB: Orc`, `Sphere Specialization: Open Hand`, and `Font of Cognizance`. */
function splitPrefixedName(name) {
  const colon = name.match(/^([^:]{2,40}):\s+(.+)$/);
  if (colon) return { prefix: colon[1], rest: colon[2] };
  const spec = name.match(/^(.+?)\s+Sphere Specialization$/i);
  if (spec) {
    return { prefix: "List of Sphere Specializations", rest: spec[1] };
  }
  const of = name.match(/^(\w+) of (?:the )?(.+)$/i);
  return of ? { prefix: of[1], rest: of[2] } : null;
}

function prefixKey(prefix) {
  const key = normalizeText(stripQualifiers(prefix));
  return key === "fcb" ? "favored class bonus" : key;
}

function lookupByKeys(parsed, keys) {
  const seen = new Set();
  const hits = [];
  for (const key of keys) {
    for (const entry of parsed._index.byKey.get(key) ?? []) {
      if (seen.has(entry.position)) continue;
      seen.add(entry.position);
      hits.push(entry);
    }
  }
  hits.sort((a, b) => a.position - b.position);
  return hits;
}

/** `FCB (Any Race): Gain a ...` names the race and the start of its benefit. */
function benefitHits(parsed, name) {
  const match = name.match(
    /^(?:FCB|Favored Class Bonus) \(([^)]*)\):\s*(.+)$/i,
  );
  if (!match) return null;
  const keys = titleKeys(match[1]);
  const benefit = normalizeText(match[2].replace(/\.{3}$|…$/, ""));
  const hits = lookupByKeys(parsed, keys).filter(({ anchor }) =>
    normalizeText(anchor.rest ?? "").startsWith(benefit),
  );
  return { hits, keys };
}

/** A plain bullet is a definition only when it opens with the whole name. */
function bulletHits(parsed, name) {
  const benefit = name
    .replace(/^(?:FCB|Favored Class Bonus)(?: \([^)]*\))?:\s*/i, "")
    .replace(/\.{3}$|…$/, "");
  const key = normalizeText(benefit);
  const hits = parsed._index.bullets.filter(({ normTitle }) =>
    normTitle.startsWith(key),
  );
  return { hits, keys: [key] };
}

function nestedHits(parsed, name) {
  const split = splitPrefixedName(name);
  if (!split) return { hits: [], keys: [] };
  const keys = titleKeys(split.rest);
  const prefix = prefixKey(split.prefix);
  const hits = lookupByKeys(parsed, keys).filter(({ anchor }) =>
    underPrefix(anchor, prefix),
  );
  return { hits, keys };
}

/** `Fate Wild Magic Table` is the `Wild Magic Table` of the Fate page. */
function headingName(item) {
  const name = String(item.name ?? item.id);
  return name.replace(/^.+ (Wild Magic Table)$/i, "$1");
}

const TRAILING_TITLE_SUFFIX_RE = /\s+(?:Core Rules|Rules|Overview)$/i;
const SECTION_FALLBACK_KINDS = new Set(["rule", "option"]);

function strippedSuffixKeys(raw) {
  const noRule = raw.replace(TRAILING_TITLE_SUFFIX_RE, "").trim();
  const noSphere = noRule.replace(/\s+Sphere$/i, "").trim();
  const forms = [noRule, noSphere].filter(
    (v) => v && v.toLowerCase() !== raw.trim().toLowerCase(),
  );
  return [...new Set(forms.flatMap(titleKeys))];
}

function compositeFallbackKeys(name) {
  const bare = stripQualifiers(name);
  const parts = bare
    .split(/\s+(?:&|\/)\s+|\s*\/\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
  if (parts.length < 2) return [];
  return [
    ...new Set(
      parts.flatMap((part) => [
        ...titleKeys(part),
        ...strippedSuffixKeys(part),
      ]),
    ),
  ];
}

function proficiencyAliasKeys(bareNorm) {
  if (
    bareNorm === "weapon and armor proficiencies" ||
    bareNorm === "weapon and armor proficiency"
  ) {
    return ["proficiencies"];
  }
  if (bareNorm === "proficiencies") {
    return ["weapon and armor proficiencies", "weapon and armor proficiency"];
  }
  return [];
}

function fallbackTitleKeys(item, name) {
  const keys = [
    ...strippedSuffixKeys(name),
    ...compositeFallbackKeys(name),
    ...proficiencyAliasKeys(normalizeText(name)),
  ];
  const trimmed = String(name).trim();
  if (/^old\s+/i.test(trimmed)) {
    keys.push(...titleKeys(trimmed.replace(/^old\s+/i, "")));
  }
  if (item.kind === "sphere") keys.push(...titleKeys(`${name} Sphere`));
  const specMatch = trimmed.match(/^(.+?)\s+Sphere\s+Specialization$/i);
  if (specMatch) {
    keys.push(...titleKeys(`Incanter Sphere Specialization: ${specMatch[1]}`));
  }
  if (
    normalizeText(name) === "wild magic table" &&
    normalizeText(item.section ?? "") === "wild magic"
  ) {
    keys.unshift(...titleKeys("Wild Magic"));
  }
  return [...new Set(keys)];
}

function sectionFallbackHits(parsed, item) {
  if (!SECTION_FALLBACK_KINDS.has(item.kind) || !item.section) return null;
  const rawParts = String(item.section)
    .split(/[>/]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .reverse();
  const subParts = rawParts.flatMap((part) =>
    part
      .split(/\s*&\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2),
  );
  const keys = [
    ...new Set([
      ...rawParts.flatMap(titleKeys),
      ...subParts.flatMap(titleKeys),
    ]),
  ];
  const hits = lookupByKeys(parsed, keys);
  return hits.length > 0 ? { hits, keys } : null;
}

function candidateAnchors(parsed, item) {
  const name = headingName(item);
  const fcb = benefitHits(parsed, name);
  if (fcb?.hits.length) return fcb;
  // `Tailored Advice: Bluster` is the child, not the `Tailored Advice` parent.
  const nested = nestedHits(parsed, name);
  if (nested.hits.length > 0) return nested;
  const keys = titleKeys(name);
  const hits = lookupByKeys(parsed, keys);
  if (hits.length > 0) return { hits, keys };
  const fbKeys = fallbackTitleKeys(item, name);
  const fbHits = lookupByKeys(parsed, fbKeys);
  if (fbHits.length > 0) return { hits: fbHits, keys: fbKeys };
  const bullets = bulletHits(parsed, name);
  if (bullets.hits.length > 0) return bullets;
  return sectionFallbackHits(parsed, item) ?? bullets;
}

/** Prefer the main version of a page over its alternate book version. */
function mainVersionFirst(hits) {
  const main = hits.filter(({ anchor }) => !anchor.alternate);
  return main.length > 0 ? main : hits;
}

function definitionsFirst(all) {
  const hits = mainVersionFirst(all);
  const definitions = hits.filter(({ anchor }) => anchor.kind !== "row");
  return definitions.length > 0 ? definitions : hits;
}

function bestSectionHits(hits, section) {
  const scored = hits.map((hit) => ({
    ...hit,
    score: sectionScore(hit.anchor, section),
  }));
  const top = Math.max(...scored.map((hit) => hit.score));
  return scored.filter((hit) => hit.score === top);
}

/** The names one item may be written under, without any qualifier or prefix. */
export function itemNameKeys(item) {
  const name = String(item.name ?? item.id);
  const rest = splitPrefixedName(name)?.rest;
  const noOld = /^old\s+/i.test(name.trim())
    ? name.trim().replace(/^old\s+/i, "")
    : null;
  return [
    ...new Set([
      ...titleKeys(name),
      ...(rest ? titleKeys(rest) : []),
      ...(noOld ? titleKeys(noOld) : []),
    ]),
  ];
}

function preferExactNameHits(hits, item) {
  if (hits.length <= 1) return hits;
  const fullNorm = normalizeText(String(item.name ?? item.id));
  if (!fullNorm) return hits;
  const exact = hits.filter(({ anchor }) => anchor.keys.includes(fullNorm));
  return exact.length > 0 && exact.length < hits.length ? exact : hits;
}

/**
 * The source blocks that define one inventory item. An empty list means the item
 * could not be located, so no claim about it is possible.
 */
export function findSourceBlocks(parsed, item) {
  const { hits, keys } = candidateAnchors(parsed, item);
  if (hits.length === 0) return [];
  const scopedHits = preferExactNameHits(definitionsFirst(hits), item);
  return bestSectionHits(scopedHits, item.section).map(
    ({ anchor, position }) => {
      const text = blockText(parsed, position);
      const endLine = blockEnd(parsed, position);
      return {
        // The source may invert a name (`Sentinel, Plutonium`).
        line: anchor.line + 1,
        endLine,
        anchorKind: anchor.kind,
        anchorRest: anchor.rest ?? "",
        nameKeys: [
          ...new Set([...keys, ...itemNameKeys(item), ...anchor.keys]),
        ],
        words: normalizeText(text),
        title: normalizeText(anchor.title),
        text,
      };
    },
  );
}

// ─── Coverage ────────────────────────────────────────────────────────────────

function chunkWords(words) {
  const list = words.split(" ");
  if (list.length <= CHUNK_WORDS) return [words];
  const chunks = [];
  for (let i = 0; i + CHUNK_WORDS <= list.length; i += CHUNK_WORDS) {
    chunks.push(list.slice(i, i + CHUNK_WORDS).join(" "));
  }
  if (list.length % CHUNK_WORDS) {
    chunks.push(list.slice(-CHUNK_WORDS).join(" "));
  }
  return chunks;
}

/** Paragraphs shorter than this are labels. */
const MIN_CHUNK_WORDS = 4;

/**
 * Chunk each paragraph on its own. A block is often split into several entries,
 * and a chunk across that boundary would never be found.
 */
const TITLE_LINE_RE = /^\s*\++\*?\s/;
/** `The following tricks require 14th level` is each entry's prerequisite. */
const LEVEL_HEADER_LINE_RE = /^\s*The following .{0,40}requires? .{0,20}level/i;

function isRulesLine(line) {
  return !TITLE_LINE_RE.test(line) && !LEVEL_HEADER_LINE_RE.test(line);
}

function paragraphsOf(lines) {
  return lines
    .filter(isRulesLine)
    .map(normalizeText)
    .filter((words) => words.split(" ").length >= MIN_CHUNK_WORDS);
}

const SENTENCE_END_RE = /(?<=[.!?])\s+(?=[A-Z(*/])/;

function blockParagraphs(block) {
  const paragraphs = paragraphsOf(block.text.split("\n"));
  return paragraphs.length ? paragraphs : [block.words];
}

/** `See [[[General Feats]]]. (...)` sends the reader to another page. */
const POINTER_LINE_RE = /^\s*See \[\[\[/;
/** Prerequisites are often reordered or reworded, or held in frontmatter. */
const PREREQUISITE_LINE_RE = /^\s*\*\*Prerequisites?\b/i;

/**
 * The lines that the repo must hold. Markdown lays tables out differently, so a
 * row is not one of them.
 */
function ruleLines(block) {
  return block.text
    .split("\n")
    .filter(
      (line) =>
        !TABLE_ROW_RE.test(line) &&
        !POINTER_LINE_RE.test(line) &&
        !PREREQUISITE_LINE_RE.test(line),
    );
}

/** A text this long is a rule, not a label or a list stub. */
const RULE_WORDS = 16;
/**
 * A sentence with fewer of its chunks than this is lost. One shared phrase of
 * another rule must not stand for the whole sentence.
 */
const HELD_SENTENCE_SHARE = 0.5;

const SHORT_RUN_WORDS = 4;
const NEARLY_HELD_SHARE = 0.9;

/**
 * A one-word fix breaks the long chunks of a short sentence but leaves almost
 * every word inside a short run that the repo holds. A changed number or
 * negation is never a typo fix.
 */
function nearlyHeld(words, holds) {
  const list = words.split(" ");
  const held = list.map(() => false);
  for (let i = 0; i + SHORT_RUN_WORDS <= list.length; i++) {
    const run = list.slice(i, i + SHORT_RUN_WORDS).join(" ");
    if (holds(run)) held.fill(true, i, i + SHORT_RUN_WORDS);
  }
  const missed = list.filter((_, i) => !held[i]);
  const altered = missed.some(
    (word) => NUMBER_WORD_RE.test(word) || NEGATION_WORD_RE.test(word),
  );
  return !altered && missed.length <= list.length * (1 - NEARLY_HELD_SHARE);
}

/** True when `holds` finds no chunk, or less than `share` of the chunks. */
function isLost(words, holds, share) {
  if (words.split(" ").length < RULE_WORDS) return false;
  const chunks = chunkWords(words);
  const found = chunks.filter(holds).length;
  return found === 0 || found < chunks.length * share;
}

/**
 * True when a rules paragraph is absent, or when most of one rules sentence is.
 * A paragraph also covers a run of short sentences. `near` finds short runs.
 */
function dropsRuleText(block, holds, near = holds) {
  const lines = ruleLines(block);
  const sentences = lines.flatMap((line) => line.split(SENTENCE_END_RE));
  return (
    paragraphsOf(lines).some((words) => isLost(words, holds, 0)) ||
    paragraphsOf(sentences).some(
      (words) =>
        isLost(words, holds, HELD_SENTENCE_SHARE) && !nearlyHeld(words, near),
    )
  );
}

/**
 * A short text can match by chance, so it needs its name. A long one is proof
 * on its own: a collective heading (`Agent Ploys`) is often split into entries.
 */
const SELF_EVIDENT_WORDS = 80;

function hasName(block, docs) {
  if (block.words.split(" ").length >= SELF_EVIDENT_WORDS) return true;
  return block.nameKeys.some((key) =>
    docs.some((doc) => doc.words.includes(` ${key} `)),
  );
}

/**
 * A short block is only evidence together with its name, as one phrase. A table
 * row already starts with the name.
 */
function shortChunks(block) {
  const named = block.nameKeys.map((key) =>
    block.words.startsWith(`${key} `)
      ? block.words
      : `${key} ${block.words}`.trim(),
  );
  // A long enough body is specific without its name: a port may rename it.
  const long = block.words.split(" ").length >= MIN_BARE_WORDS;
  return [...named, ...(long ? [block.words] : [])].filter((phrase) =>
    isSpecific(phrase, block),
  );
}

/** A two-word `Sphere: Spellhacking` field is specific: it has name and value. */
function isSpecific(phrase, block) {
  const words = phrase.split(" ").length;
  if (words >= MIN_EVIDENCE_WORDS) return true;
  return (
    words === 2 && block.nameKeys.some((key) => phrase.startsWith(`${key} `))
  );
}

/** Words whose change alters a rule. */
const NUMBER_WORD_RE =
  /^(?:\d+(?:d\d+|st|nd|rd|th)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twice|half)$/;
const NEGATION_WORD_RE = /^(?:not|no|cannot|never)$/;
const CONTEXT_WORDS = 2;

function inDocs(docs, phrase) {
  return docs.some((doc) => doc.words.includes(` ${phrase} `));
}

/** What the repo may hold in place of `word` and still contradict the source. */
function contradicts(word, substitute) {
  if (substitute === word) return false;
  if (NEGATION_WORD_RE.test(word)) return true;
  return NUMBER_WORD_RE.test(substitute ?? "");
}

/**
 * True when the repo has the words around a number or negation, but with
 * another value between them (or with the negation removed). Table rows have no
 * ordinary words around a number, so they are not judged.
 */
function isChanged(list, i, docs) {
  const word = list[i];
  if (!NUMBER_WORD_RE.test(word) && !NEGATION_WORD_RE.test(word)) return false;
  const left = list.slice(Math.max(0, i - CONTEXT_WORDS), i);
  const right = list.slice(i + 1, i + 1 + CONTEXT_WORDS);
  const ordinary = [...left, ...right].filter((w) => !NUMBER_WORD_RE.test(w));
  if (ordinary.length < CONTEXT_WORDS) return false;
  if (inDocs(docs, [...left, word, ...right].join(" "))) return false;
  const gap = new RegExp(
    ` ${left.join(" ")} (?:([a-z0-9]+) )?${right.join(" ")} `,
    "g",
  );
  return docs.some((doc) =>
    [...doc.words.matchAll(gap)].some((m) => contradicts(word, m[1])),
  );
}

/** Full coverage needs no second look; otherwise a changed rule caps it. */
function cappedCoverage(coverage, block, docs) {
  if (coverage === 1) return coverage;
  const list = block.words.split(" ");
  const changed = list.some((_, i) => isChanged(list, i, docs));
  const holds = (chunk) => inDocs(docs, chunk);
  if (!changed && !dropsRuleText(block, holds)) return coverage;
  return Math.min(coverage, PRESENT_COVERAGE - 0.01);
}

function bestCount(docs, chunks) {
  let best = { count: 0, relRepo: null };
  for (const doc of docs) {
    const count = chunks.filter((c) => doc.words.includes(` ${c} `)).length;
    if (count > best.count) best = { count, relRepo: doc.relRepo };
  }
  return best;
}

/**
 * Share of a block's chunks found anywhere in the page or owner files. One rules
 * block is often split over several files, so the chunks are counted together.
 */
function scoreBlock(block, docs) {
  if (!hasName(block, docs)) return { coverage: 0, relRepo: null };
  if (block.words.split(" ").length < CHUNK_WORDS) {
    const best = bestCount(docs, shortChunks(block));
    return { coverage: best.count > 0 ? 1 : 0, relRepo: best.relRepo };
  }
  const paragraphs = blockParagraphs(block);
  const chunks = paragraphs.flatMap(chunkWords);
  const found = chunks.filter((chunk) => inDocs(docs, chunk));
  return {
    coverage: cappedCoverage(found.length / chunks.length, block, docs),
    relRepo: bestCount(docs, chunks).relRepo,
  };
}

function wordOverlap(a, b) {
  const left = new Set(a.split(" "));
  const right = new Set(b.split(" "));
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / Math.max(left.size, right.size);
}

/** Group blocks that restate one rule (a page often repeats it in two tabs). */
function groupRestatements(blocks) {
  const groups = [];
  for (const block of blocks) {
    const group = groups.find(
      (g) => wordOverlap(g[0].words, block.words) >= RESTATEMENT_OVERLAP,
    );
    if (group) group.push(block);
    else groups.push([block]);
  }
  return groups;
}

function verdictFor(coverage) {
  if (coverage >= PRESENT_COVERAGE) return "present";
  return coverage >= PARTIAL_COVERAGE ? "partial" : "absent";
}

/** Wrap a repo file's text so that phrase lookups respect word boundaries. */
export function toEvidenceDocument(relRepo, text) {
  return { relRepo, words: ` ${normalizeText(text)} ` };
}

/**
 * Decide whether the repo already holds an item's source text. Every distinct
 * rule under the item's name must pass, so an ambiguous name never hides a gap.
 */
export function weighEvidence(allBlocks, docs) {
  const blocks = allBlocks.filter((block) => block.words !== "");
  if (blocks.length === 0) return { verdict: "unlocated", coverage: 0 };
  const results = groupRestatements(blocks).map((group) =>
    group
      .map((block) => scoreBlock(block, docs))
      .reduce((a, b) => (b.coverage > a.coverage ? b : a)),
  );
  const worst = results.reduce((a, b) => (b.coverage < a.coverage ? b : a));
  return { verdict: verdictFor(worst.coverage), ...worst };
}

/** A nested `++` to `++++` heading starts another entry; `+++++` does not. */
const NESTED_ENTRY_RE = /^\s*\+{1,4}\*?\s/;

/** The block without the entries nested under it; they have their own rows. */
export function ownText(block) {
  const lines = block.text.split("\n");
  const end = lines.findIndex((line) => NESTED_ENTRY_RE.test(line));
  if (end < 0) return block;
  const text = lines.slice(0, end).join("\n");
  return { ...block, text, words: normalizeText(text) };
}

/**
 * True when rules text of the item's own source block is in no content file.
 * `runs` holds the `CHUNK_WORDS` runs of the content to search, and `own` is the
 * matched entry. A heading with the item's exact name wins, so `Feat (Revised)`
 * is not proven by `Feat`.
 */
export function losesRulesText(allBlocks, name, runs, own = { words: "" }) {
  const want = normalizeText(name);
  // The text after a `Table:` heading belongs to the rule around the table.
  if (want.startsWith("table ")) return false;
  const exact = allBlocks.filter((block) => block.title === want);
  const blocks = (exact.length ? exact : allBlocks).filter((b) => b.words);
  const holds = (chunk) => runs.has(chunk);
  const near = (run) => inDocs([own], run);
  // Cut first, so that nested text cannot make two rules look alike.
  return groupRestatements(blocks.map(ownText)).some((group) =>
    group.every((block) => dropsRuleText(block, holds, near)),
  );
}

/** Share of a long text found in the page files, ignoring item boundaries. */
function textCoverage(words, docs) {
  const chunks = chunkWords(words);
  const found = chunks.filter((chunk) =>
    docs.some((doc) => doc.words.includes(` ${chunk} `)),
  );
  return found.length / chunks.length;
}

/** Share of a tab's paragraph chunks found in the page files (split-file safe). */
export function paragraphTextCoverage(lines, docs) {
  const chunks = paragraphsOf(lines).flatMap(chunkWords);
  if (chunks.length === 0) {
    return textCoverage(normalizeText(lines.join("\n")), docs);
  }
  const found = chunks.filter((chunk) => inDocs(docs, chunk));
  return found.length / chunks.length;
}
