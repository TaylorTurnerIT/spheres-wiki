/**
 * Unified Class, Prestige Class, Feature, Trait & FCB Wikidot -> Markdown parser.
 *
 * Zero-config across Power, Might, Guile, Champions, Original (`old-*`), and
 * Prestige classes: uses header-name progression table detection, preserves all
 * rules prose (Starting Age, Proficiencies, Without a Trade Tradition, Skill Ranks
 * clauses), handles nested/level-gated/bold traits, routes supplement traits
 * via `resolveBookFromSource`, and emits FCB articles cleanly under V26 rules.
 */
import { validateClassTable } from "../../lib/class-table-validation.mjs";
import {
  prepareParserInput,
  resolveEditionField,
  resolveUniqueExistingBook,
} from "../core/edition.mjs";
import {
  extractDtrpgIds,
  isKnownCitationToken,
  resolveBookFromSource,
} from "../core/lexicon.mjs";
import {
  cleanInlineMarkdown,
  convertWikidotToMarkdown,
  extractEditionTabs,
  normalizeQuotes,
  slugifyId,
  stripWikidotColor,
} from "../core/markup.mjs";

const POWER_CORE_BOOKS = new Set([
  "ultimate-spheres-of-power",
  "spheres-of-power",
  "the-wraith",
]);
const POWER_EDITIONS_SET = new Set(["original", "ultimate", "polished"]);

const CLASS_CITATION_ALIASES = new Map([
  ["gen. hb", "generals-handbook"],
  ["gen hb", "generals-handbook"],
  ["gravecaller hb", "gravecallers-handbook"],
  ["wm", "expanded-spheres-weaves-of-war"],
  ["cc2", "card-casting-2-counters-and-control"],
  ["h&b", "diamond-spheres-hustle-and-bustle"],
  ["wop", "worlds-of-power"],
  ["lc:ra", "lost-champions-reaper-apocrypha"],
  ["ts:wat", "treasures-of-the-spheres-weapons-and-tools"],
  ["arcforge", "arcforge-players-compendium"],
]);

const ABILITY_DESCRIPTOR_BRACKETS = new Set([
  "plan",
  "policy",
  "phrase",
  "tension",
  "super",
  "approach",
  "darkness",
  "channeling",
  "ravel",
  "drawback",
  "imbue",
  "finish",
  "link",
  "combat",
  "utility",
  "skill",
]);

const ABILITY_TYPE_MAP = {
  ex: "extraordinary",
  su: "supernatural",
  sp: "spell-like",
};

const ORDINAL_WORDS = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
};

const SKIPPED_SECTION_RE =
  /^(?:.*alternate\s+class\s+features|.*archetypes|other\s+class\s+archetypes|.*feats|new\s+(?:drake\s+)?feat|class\s+equipment|(?:new\s+)?magic(?:al)?\s+items|appendix|note:|related\s+talents|half-aberration\s+\(template\))/i;
const FCB_HEADING_RE = /^favored\s+class\s+(?:bonuses|options)$/i;
const CLASS_FEATURES_H1_RE =
  /^(?:class\s+(?:features|abilities)|prestige\s+class\s*:)/i;

// ─── General cleaning & system/book helpers ──────────────────────────────────

function cleanTitleText(raw) {
  return normalizeQuotes(stripWikidotColor(raw))
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
    .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
    .replace(/\s*\[[^\]]+\]/g, "")
    .replace(/^[-–—]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanClassName(rawTitle, slug) {
  const base = rawTitle || slug.replace(/^old-/, "").replace(/-/g, " ");
  const cleaned = cleanTitleText(base)
    .replace(/^Old\s+/i, "")
    .replace(/\s*\(Prestige\s+Class\)\s*$/i, "")
    .trim();
  return cleaned || slug;
}

function parseHeadingLine(line) {
  const match = line.trim().match(/^(\+{1,6})\*?\s+(.+)$/);
  return match ? { level: match[1].length, rawTitle: match[2].trim() } : null;
}

function isPromoDivStart(attrs) {
  return (
    /class\s*=\s*"[^"]*noselect/i.test(attrs) ||
    /float\s*:\s*right/i.test(attrs)
  );
}

function stripDivsOnLine(line, stack) {
  let out = "";
  let pos = 0;
  for (const m of line.matchAll(/\[\[(\/?)div_?(?:\b([^\]]*))?\]\]/gi)) {
    if (!stack.some(Boolean)) out += line.slice(pos, m.index);
    if (m[1] === "/") stack.pop();
    else stack.push(stack.some(Boolean) || isPromoDivStart(m[2] ?? ""));
    pos = m.index + m[0].length;
  }
  if (!stack.some(Boolean)) out += line.slice(pos);
  return out;
}

function stripPromoLinesCleanly(rawText) {
  const base = normalizeQuotes(String(rawText ?? ""))
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u202f\u2060]/g, " ")
    .replace(/\[\[module\b[^\]]*\]\][\s\S]*?\[\[\/module\]\]\n?/gi, "")
    .replace(/\[\[module\b[^\]]*\]\]\n?/gi, "")
    .replace(/\[\[html\]\][\s\S]*?\[\[\/html\]\]\n?/gi, "")
    .replace(/\[\[\/?(?:toc|tabview|tab|=|f<|f>)\b[^\]]*\]\]/gi, "")
    .replace(/\[\[(?:include|image)\b[^\]]*\]\]/gi, "");

  const stack = [];
  const kept = [];
  for (const line of base.split("\n")) {
    const hadPromo = stack.some(Boolean);
    const cleaned = stripDivsOnLine(line, stack);
    const hasDiv = /\[\[\/?div_?(?:\b[^\]]*)?\]\]/i.test(line);
    if (cleaned.trim() !== "" || (!hadPromo && !hasDiv)) kept.push(cleaned);
  }
  return kept.join("\n");
}

const TAB_EDITION_SWAPS = {
  original: {
    replace: "ultimate-spheres-of-power",
    fallback: "spheres-of-power",
  },
  ultimate: {
    replace: "spheres-of-power",
    fallback: "ultimate-spheres-of-power",
  },
};

function resolveTabBook(tabEdition, tabRawText, defaultBook, lexicon) {
  const byId = extractDtrpgIds(tabRawText)
    .map((id) => lexicon.dtrpgIdToBook.get(id))
    .find(Boolean);
  if (byId) return byId;

  const swap = TAB_EDITION_SWAPS[tabEdition];
  if (swap) {
    return !defaultBook || defaultBook === swap.replace
      ? swap.fallback
      : defaultBook;
  }
  if (tabEdition === "polished") {
    return lexicon.bookMeta.get(defaultBook)?.edition === "polished"
      ? defaultBook
      : "diamond-polished-spheres-dark-sphere";
  }
  return defaultBook ?? "spheres-of-power-wiki";
}

const SYSTEM_FEATURE_PATTERNS = [
  [/^\+{2}\s*(?:##[^|]+\|)?Blended\s+Training\b/im, "champions"],
  [/^\+{2}\s*(?:##[^|]+\|)?Casting\b/im, "power"],
  [/^\+{2}\s*(?:##[^|]+\|)?Skill\s+Expertise\b/im, "guile"],
];

function detectSystemFromFeatures(text, classification, bookSlug, edition) {
  if (POWER_EDITIONS_SET.has(edition) || POWER_CORE_BOOKS.has(bookSlug)) {
    return "power";
  }
  if (/\|\|[~ ]*(?:Blended\s+Talents\/Spells|Combat\s*&\s*Magic)/i.test(text)) {
    return "champions";
  }
  const sys = classification?.system ?? null;
  if (sys && sys !== "pf1e") return sys;
  const hit = SYSTEM_FEATURE_PATTERNS.find(([re]) => re.test(text));
  return hit ? hit[1] : "might";
}

// ─── Progression table parsing ───────────────────────────────────────────────

function cleanRawPipeSegment(segment) {
  return normalizeQuotes(
    stripWikidotColor(segment.trimStart().replace(/^~\s*/, "")).trim(),
  )
    .replace(/^\*\*|\*\*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitPipeRowWithSpans(rawLine) {
  const parts = rawLine.trim().split("||");
  if (parts.length < 2) return [];
  const inner = parts.slice(1, parts.at(-1)?.trim() === "" ? -1 : parts.length);
  const cells = [];
  let span = 1;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "" && i + 1 < inner.length) {
      span++;
      continue;
    }
    cells.push({ text: cleanRawPipeSegment(inner[i]), span });
    span = 1;
  }
  return cells;
}

function expandRowCells(parsedCells) {
  const out = [];
  for (const cell of parsedCells) {
    out.push(cell.text);
    for (let k = 1; k < cell.span; k++) out.push("");
  }
  return out;
}

function mergeSuperCellGroup(cell, sub, startIdx) {
  const merged = [];
  for (let k = 0; k < cell.span; k++) {
    const s = sub[startIdx + k] ?? "";
    merged.push(cell.text && s ? `${cell.text} (${s})` : s || cell.text);
  }
  return merged;
}

function tryMergeTableHeaders(row0, row1) {
  const hasSuper =
    row0.some((c) => c.span > 1) &&
    row0.some((c) => c.text !== "") &&
    !/^(?:Class\s+)?Level$/i.test(row0[0]?.text ?? "");
  if (!hasSuper) return null;

  const total0 = row0.reduce((sum, c) => sum + c.span, 0);
  const total1 = row1.reduce((sum, c) => sum + c.span, 0);
  if (total0 !== total1) return null;

  const sub = expandRowCells(row1);
  const merged = [];
  let idx = 0;
  for (const cell of row0) {
    merged.push(...mergeSuperCellGroup(cell, sub, idx));
    idx += cell.span;
  }
  return merged;
}

function isProgressionHeaderRow(line) {
  const cells = expandRowCells(splitPipeRowWithSpans(line));
  if (cells.length < 5) return false;
  return (
    cells.some((c) => /^(?:Class\s+)?Level$/i.test(c)) &&
    cells.some((c) => /^(?:Base\s+Attack(?:\s+Bonus)?|BAB)$/i.test(c))
  );
}

function extractProgressionTableRange(lines) {
  const hdrIdx = lines.findIndex(
    (l) => l.trim().startsWith("||") && isProgressionHeaderRow(l),
  );
  if (hdrIdx === -1) return null;

  const hasSuper =
    hdrIdx > 0 &&
    lines[hdrIdx - 1].trim().startsWith("||") &&
    !isProgressionHeaderRow(lines[hdrIdx - 1]);
  const startIdx = hasSuper ? hdrIdx - 1 : hdrIdx;
  let endIdx = hdrIdx + 1;
  while (endIdx < lines.length && lines[endIdx].trim().startsWith("||")) {
    endIdx++;
  }
  return {
    startIdx,
    endIdx,
    hdrIdx,
    tableLines: lines.slice(startIdx, endIdx),
  };
}

function buildHeaderList(tableLines, hasSuperRow) {
  if (!hasSuperRow) {
    return {
      headers: expandRowCells(splitPipeRowWithSpans(tableLines[0])),
      dataStart: 1,
    };
  }
  const r0 = splitPipeRowWithSpans(tableLines[0]);
  const r1 = splitPipeRowWithSpans(tableLines[1]);
  const merged = tryMergeTableHeaders(r0, r1);
  return { headers: merged ?? expandRowCells(r1), dataStart: 2 };
}

function isStandardCastingClass(headers, isPrestige, allText) {
  if (isPrestige) return false;
  if (/\+\+\s*(?:##[^|]+\|)?Blended\s+Training\b/im.test(allText)) return false;
  const hasCl = headers.some((h) => /^(?:Base\s+)?Caster\s+Level$/i.test(h));
  const hasPureMt = headers.some((h) => /^(?:Magic\s+)?Talents$/i.test(h));
  const hasBlended = headers.some((h) =>
    /Blended|Skill\s+Talents|Combat\s+Talents|\bAny\b|\bUtility\b/i.test(h),
  );
  return hasCl && hasPureMt && !hasBlended;
}

function locateTableColumns(headers, isStandardCaster) {
  const findIdx = (re) => headers.findIndex((h) => re.test(h));
  const cols = {
    level: findIdx(/^(?:Class\s+)?Level$/i),
    bab: findIdx(/^(?:Base\s+Attack(?:\s+Bonus)?|BAB)$/i),
    fort: findIdx(/^Fort(?:itude)?(?:\s+Save)?$/i),
    ref: findIdx(/^Ref(?:lex)?(?:\s+Save)?$/i),
    will: findIdx(/^Will(?:\s+Save)?$/i),
    goodSaves: findIdx(/^Good\s+Saves?$/i),
    poorSaves: findIdx(/^Poor\s+Saves?$/i),
    special: findIdx(/^Special$/i),
    cl: findIdx(/^(?:Base\s+)?Caster\s+Level$/i),
    mt: findIdx(/^(?:Magic\s+)?Talents$/i),
    spellPool: findIdx(/^Spell\s+Pool$/i),
  };
  const omitted = new Set([
    cols.level,
    cols.bab,
    cols.fort,
    cols.ref,
    cols.will,
    cols.goodSaves,
    cols.poorSaves,
    cols.special,
    ...(isStandardCaster ? [cols.cl, cols.mt, cols.spellPool] : []),
  ]);
  const extraIdxs = headers
    .map((_, i) => i)
    .filter((i) => !omitted.has(i) && headers[i] !== "");
  return { cols, extraIdxs, extraHeaders: extraIdxs.map((i) => headers[i]) };
}

function parseLeadingSignedInt(raw) {
  const match = String(raw ?? "").match(/[+-]?\d+/);
  return match ? Number.parseInt(match[0], 10) : Number.NaN;
}

function cleanTableCellText(raw) {
  return normalizeQuotes(stripWikidotColor(raw ?? ""))
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
    .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
    .replace(/\[\[footnote\]\][\s\S]*?\[\[\/footnote\]\]/gi, "")
    .replace(/\^\^[^^]+\^\^/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function recordRowNumerics(cells, cols, level, state) {
  state.bab[level] = parseLeadingSignedInt(cells[cols.bab]);
  if (cols.fort >= 0)
    state.fort[level] = parseLeadingSignedInt(cells[cols.fort]);
  if (cols.ref >= 0) state.ref[level] = parseLeadingSignedInt(cells[cols.ref]);
  if (cols.will >= 0)
    state.will[level] = parseLeadingSignedInt(cells[cols.will]);
  if (cols.cl >= 0) state.cl[level] = parseLeadingSignedInt(cells[cols.cl]);
}

function populateSpecialAndExtras(
  cells,
  cols,
  extraIdxs,
  customSaveIdxs,
  level,
  state,
) {
  if (customSaveIdxs.length > 0) {
    state.customSaveRows[level] = customSaveIdxs.map((idx) =>
      cleanTableCellText(cells[idx] ?? ""),
    );
  }
  const sp =
    cols.special >= 0 ? cleanTableCellText(cells[cols.special] ?? "") : "";
  if (sp) state.specialSource[level] = sp;
  if (extraIdxs.length > 0) {
    state.extraRowData[level] = extraIdxs.map(
      (idx) => cleanTableCellText(cells[idx] ?? "") || "—",
    );
  }
}

function applySingleDataRow(line, cols, extraIdxs, customSaveIdxs, state) {
  const cells = expandRowCells(splitPipeRowWithSpans(line));
  const level = parseLeadingSignedInt(cells[cols.level] ?? "");
  const invalid =
    Number.isNaN(level) ||
    level < 1 ||
    level > 20 ||
    Object.hasOwn(state.bab, level);
  if (invalid) return;
  state.maxLevel = Math.max(state.maxLevel, level);
  recordRowNumerics(cells, cols, level, state);
  populateSpecialAndExtras(
    cells,
    cols,
    extraIdxs,
    customSaveIdxs,
    level,
    state,
  );
}

function parseTableDataRows(dataLines, cols, extraIdxs, headers) {
  const state = {
    bab: {},
    fort: {},
    ref: {},
    will: {},
    cl: {},
    specialSource: {},
    extraRowData: {},
    customSaveRows: {},
    maxLevel: 0,
  };
  const customSaveIdxs = [cols.goodSaves, cols.poorSaves].filter(
    (idx) => idx >= 0,
  );
  for (const line of dataLines) {
    applySingleDataRow(line, cols, extraIdxs, customSaveIdxs, state);
  }
  const customSaveHeaders =
    customSaveIdxs.length > 0
      ? customSaveIdxs.map((idx) => headers[idx])
      : null;
  return { ...state, customSaveHeaders };
}

function inferBabProgression(babByLevel, maxLevel) {
  if (babByLevel[1] === 1 && babByLevel[maxLevel] === maxLevel) return "full";
  const lMax = babByLevel[maxLevel];
  if (lMax === Math.floor(maxLevel * 0.75)) return "3/4";
  if (lMax === Math.floor(maxLevel * 0.5)) return "half";
  if (lMax >= Math.floor(maxLevel * 0.9)) return "full";
  return lMax > Math.floor(maxLevel * 0.6) ? "3/4" : "half";
}

function computeExpectedSave(level, prog, isPrestige) {
  if (isPrestige) {
    return prog === "good"
      ? Math.floor((level + 1) / 2)
      : Math.floor((level + 1) / 3);
  }
  return prog === "good" ? 2 + Math.floor(level / 2) : Math.floor(level / 3);
}

function inferSaveProgression(saveByLevel, maxLevel, isPrestige) {
  if (!Object.hasOwn(saveByLevel, maxLevel)) return "poor";
  const levels = Array.from({ length: maxLevel }, (_, i) => i + 1);
  const matches = (prog) =>
    levels.every(
      (lvl) => saveByLevel[lvl] === computeExpectedSave(lvl, prog, isPrestige),
    );
  if (matches("good")) return "good";
  if (matches("poor")) return "poor";
  return saveByLevel[maxLevel] >=
    computeExpectedSave(maxLevel, "good", isPrestige)
    ? "good"
    : "poor";
}

function needsCustomSaveRows(parsed, saveProgs, maxLevel, isPrestige) {
  const [fortP, refP, willP] = saveProgs;
  const levels = Array.from({ length: maxLevel }, (_, i) => i + 1);
  return levels.some(
    (lvl) =>
      parsed.fort[lvl] !== computeExpectedSave(lvl, fortP, isPrestige) ||
      parsed.ref[lvl] !== computeExpectedSave(lvl, refP, isPrestige) ||
      parsed.will[lvl] !== computeExpectedSave(lvl, willP, isPrestige),
  );
}

function buildStandardCustomSaveRows(parsed, maxLevel) {
  const rows = {};
  const fmt = (val) => (val >= 0 ? `+${val}` : String(val));
  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    rows[lvl] = [
      fmt(parsed.fort[lvl] ?? 0),
      fmt(parsed.ref[lvl] ?? 0),
      fmt(parsed.will[lvl] ?? 0),
    ];
  }
  return rows;
}

function inferCasterTier(clByLevel, maxLevel, isStandardCaster) {
  if (!isStandardCaster || maxLevel < 20) return "none";
  const clMax = clByLevel[maxLevel];
  if (clMax >= 20) return "high";
  if (clMax >= 15) return "mid";
  return clMax >= 10 ? "low" : "none";
}

function buildValidatedClassTable(
  parsed,
  extraHeaders,
  saveProgs,
  isPrestige,
  relPath,
) {
  const classTable = {
    extraHeaders,
    specialSource: parsed.specialSource,
    extraRowData: parsed.extraRowData,
  };
  if (parsed.customSaveHeaders) {
    classTable.customSaveHeaders = parsed.customSaveHeaders;
    classTable.customSaveRows = parsed.customSaveRows;
  } else if (
    needsCustomSaveRows(parsed, saveProgs, parsed.maxLevel, isPrestige)
  ) {
    classTable.customSaveRows = buildStandardCustomSaveRows(
      parsed,
      parsed.maxLevel,
    );
  }
  const classTableJson = JSON.stringify(classTable);
  return {
    classTableJson,
    tableErrors: validateClassTable(classTableJson, relPath),
  };
}

function inferTableProgressions(parsed, cols, isPrestige, isStandardCaster) {
  const saveFor = (colIdx, values) =>
    colIdx >= 0
      ? inferSaveProgression(values, parsed.maxLevel, isPrestige)
      : "poor";
  return {
    babProgression: inferBabProgression(parsed.bab, parsed.maxLevel),
    fortSaveProgression: saveFor(cols.fort, parsed.fort),
    refSaveProgression: saveFor(cols.ref, parsed.ref),
    willSaveProgression: saveFor(cols.will, parsed.will),
    casterTier: inferCasterTier(parsed.cl, parsed.maxLevel, isStandardCaster),
  };
}

function parseProgressionTable(lines, allText, category, relPath) {
  const range = extractProgressionTableRange(lines);
  if (!range) return null;
  const { headers, dataStart } = buildHeaderList(
    range.tableLines,
    range.hdrIdx > range.startIdx,
  );
  const { cols: prelimCols } = locateTableColumns(headers, false);
  const prelimRows = parseTableDataRows(
    range.tableLines.slice(dataStart),
    prelimCols,
    [],
    headers,
  );
  if (prelimRows.maxLevel === 0) return null;

  const isPrestige = category === "prestige-class" || prelimRows.maxLevel <= 10;
  const isStandardCaster = isStandardCastingClass(headers, isPrestige, allText);
  const { cols, extraIdxs, extraHeaders } = locateTableColumns(
    headers,
    isStandardCaster,
  );
  const parsed = parseTableDataRows(
    range.tableLines.slice(dataStart),
    cols,
    extraIdxs,
    headers,
  );
  const progs = inferTableProgressions(
    parsed,
    cols,
    isPrestige,
    isStandardCaster,
  );
  const { classTableJson, tableErrors } = buildValidatedClassTable(
    parsed,
    extraHeaders,
    [
      progs.fortSaveProgression,
      progs.refSaveProgression,
      progs.willSaveProgression,
    ],
    isPrestige,
    relPath,
  );

  return {
    startIdx: range.startIdx,
    endIdx: range.endIdx,
    isPrestige,
    maxLevel: parsed.maxLevel,
    ...progs,
    specialSource: parsed.specialSource,
    classTableJson,
    tableErrors,
  };
}

// ─── Class intro & stat block parsing ────────────────────────────────────────

function splitOutsideParens(text, sepRe) {
  const parts = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && depth > 0) depth--;
    else if (depth === 0) {
      const m = text.slice(i).match(sepRe);
      if (m && m.index === 0) {
        parts.push(text.slice(last, i));
        i += m[0].length - 1;
        last = i + 1;
      }
    }
  }
  parts.push(text.slice(last));
  return parts;
}

function cleanSkillToken(raw) {
  return normalizeQuotes(stripWikidotColor(raw))
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
    .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
    .replace(/\s*\((?:Str|Dex|Con|Int|Wis|Cha)\)\s*$/i, "")
    .replace(/;\s*(?:Str|Dex|Con|Int|Wis|Cha)\)/i, ")")
    .replace(/^and\s+/i, "")
    .replace(/\.\s*$/, "")
    .trim();
}

function extractSkillSegment(rawSkillsText) {
  const clean = cleanInlineMarkdown(rawSkillsText).trim();
  if (/^None\b/i.test(clean)) return { skillPart: "", hasExtraProse: true };

  const tradeSplit = clean.match(/\bas well as\s+([^.]+)\./i);
  if (tradeSplit && /trade tradition/i.test(clean)) {
    return { skillPart: tradeSplit[1], hasExtraProse: true };
  }

  const afterHeader = clean
    .replace(/^[^.]*?class skills(?:\s*\([^)]+\))?\s+(?:are|include)\s+/i, "")
    .trim();
  const extraIdx = afterHeader.search(
    /\.\s+(?:In addition|If this|If the|Plus additional|plus additional)|,\s*plus additional/i,
  );
  if (extraIdx !== -1) {
    return { skillPart: afterHeader.slice(0, extraIdx), hasExtraProse: true };
  }
  return {
    skillPart: afterHeader
      .replace(
        /,\s*chosen at character creation\.?$/i,
        " (chosen at character creation)",
      )
      .replace(/\.\s*$/, ""),
    hasExtraProse: /plus additional/i.test(afterHeader),
  };
}

function parseClassSkillsLine(rawSkillsText) {
  const { skillPart, hasExtraProse } = extractSkillSegment(rawSkillsText);
  if (!skillPart) return { skills: [], hasExtraProse };
  const skills = [];
  for (const chunk of splitOutsideParens(skillPart, /^,\s*/)) {
    for (const part of splitOutsideParens(chunk, /^\s+and\s+/i)) {
      const cleaned = cleanSkillToken(part);
      if (cleaned && !skills.includes(cleaned)) skills.push(cleaned);
    }
  }
  return { skills, hasExtraProse };
}

function joinWrappedClassSkillsLine(lines, idx) {
  const inline = lines[idx]
    .trim()
    .replace(/^\*\*Class\s+Skills:?\*\*:?\s*/i, "")
    .trim();
  if (inline) return { text: inline, consumed: 0 };
  let nextIdx = idx + 1;
  while (nextIdx < lines.length && !lines[nextIdx].trim()) nextIdx++;
  return nextIdx < lines.length
    ? { text: lines[nextIdx].trim(), consumed: nextIdx - idx }
    : { text: "", consumed: 0 };
}

function matchScalarStatField(trimmed, state) {
  const align = trimmed.match(/^\*\*Alignment:?\*\*:?\s*(.+)$/i);
  if (align) {
    state.alignment = cleanInlineMarkdown(align[1])
      .replace(/\.\s*$/, "")
      .trim();
    return true;
  }
  const hd = trimmed.match(/^\*\*Hit\s+(?:Die|Dice):?\*\*:?\s*d(\d+)/i);
  if (hd) {
    state.hitDie = Number.parseInt(hd[1], 10);
    return true;
  }
  const wealth = trimmed.match(/^\*\*Starting\s+Wealth:?\*\*:?\s*(.+)$/i);
  if (wealth) {
    state.startingWealth = cleanInlineMarkdown(wealth[1]).trim();
    return true;
  }
  return false;
}

function matchStatFieldLine(trimmed, lines, idx, state) {
  if (matchScalarStatField(trimmed, state)) return 0;

  const ranks = trimmed.match(
    /^\*\*(?:Skill\s+Ranks\s+(?:Per|at\s+Each)\s+Level|Skills?\s+Points\s+at\s+(?:Each|every)\s+Level):?\*\*:?\s*(\d+)(.*)$/i,
  );
  if (ranks) {
    state.skillRanks = Number.parseInt(ranks[1], 10);
    if (ranks[2].replace(/^\s*\+\s*Int(?:\s+modifier)?\.?\s*/i, "").trim()) {
      state.keptLines.push(trimmed);
      state.sourceLines.push(lines[idx]);
    }
    return 0;
  }
  if (/^\*\*Class\s+Skills:?\*\*:?/i.test(trimmed)) {
    const { text, consumed } = joinWrappedClassSkillsLine(lines, idx);
    const { skills, hasExtraProse } = parseClassSkillsLine(text);
    state.classSkills = skills;
    if (hasExtraProse) {
      const kept = consumed > 0 ? `${trimmed}\n${text}` : trimmed;
      state.keptLines.push(kept);
      state.sourceLines.push(kept);
    }
    return consumed;
  }
  return null;
}

function extractStatBlockAndBody(lines) {
  const state = {
    alignment: undefined,
    hitDie: undefined,
    startingWealth: undefined,
    skillRanks: undefined,
    classSkills: [],
    proficiencyLine: null,
    keptLines: [],
    sourceLines: [],
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (
      /^\*\*Table:\s*/i.test(trimmed) ||
      /^\*\*Class\s+Features\*\*\s*$/i.test(trimmed)
    ) {
      continue;
    }
    const prof = trimmed.match(
      /^\*\*(?:Proficiencies|Weapon\s+and\s+Armor\s+Proficienc(?:y|ies)):?\*\*:?\s*(.+)$/i,
    );
    if (prof) {
      state.proficiencyLine = prof[1].trim();
      continue;
    }
    const consumed = matchStatFieldLine(trimmed, lines, i, state);
    if (consumed !== null) {
      i += consumed;
      continue;
    }
    state.keptLines.push(lines[i]);
    state.sourceLines.push(lines[i]);
  }
  return state;
}

// ─── Citation, level & trait heading helpers ─────────────────────────────────

function expandCitationTokens(rawToken) {
  return rawToken
    .split(/[,/]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (part) =>
        CLASS_CITATION_ALIASES.get(normalizeQuotes(part).toLowerCase()) ?? part,
    );
}

function classifyBrackets(rawTitle, lexicon) {
  const citationKeys = [];
  const descriptorTags = [];

  for (const m of rawTitle.matchAll(/\[([^\]]+)\]/g)) {
    const inner = m[1].trim();
    if (!inner || inner.startsWith("[")) continue;
    const parts = normalizeQuotes(inner)
      .toLowerCase()
      .split(/[,/]/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.every((p) => ABILITY_DESCRIPTOR_BRACKETS.has(p))) {
      for (const p of parts) descriptorTags.push(slugifyId(p));
    } else {
      citationKeys.push(
        ...expandCitationTokens(inner).filter(
          (k) => k || isKnownCitationToken(k) || lexicon.bookMeta.has(k),
        ),
      );
    }
  }
  return {
    citationKeys,
    descriptorTags,
    stripped: rawTitle.replace(/\s*\[[^\]]+\]/g, "").trim(),
  };
}

function extractParenGroups(text) {
  const groups = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") {
      if (depth === 0) start = i;
      depth++;
    } else if (text[i] === ")" && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        groups.push({ start, end: i + 1, inner: text.slice(start + 1, i) });
        start = -1;
      }
    }
  }
  return groups;
}

function stripParenMetadata(stripped, tags) {
  let requires = null;
  let head = "";
  let cursor = 0;
  for (const grp of extractParenGroups(stripped)) {
    const token = grp.inner.trim();
    const mappedType = ABILITY_TYPE_MAP[token.toLowerCase()];
    const reqMatch = token.match(/^requires\s+(.+)$/i);
    if (!mappedType && !reqMatch) continue;
    head += stripped.slice(cursor, grp.start);
    if (mappedType && !tags.includes(mappedType)) tags.push(mappedType);
    if (reqMatch) requires = reqMatch[1].trim();
    cursor = grp.end;
  }
  return { head: head + stripped.slice(cursor), requires };
}

function parseTraitHeading(rawTitle, lexicon) {
  const unwrapped = normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
    .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
    .trim()
    .replace(/^\/\/(.+)\/\/$/, "$1")
    .trim();

  const { citationKeys, descriptorTags, stripped } = classifyBrackets(
    unwrapped,
    lexicon,
  );
  const tags = [...descriptorTags];
  const { head: rawHead, requires } = stripParenMetadata(stripped, tags);
  const name = rawHead
    .replace(/^[-–—]\s*/, "")
    .replace(/\*+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    name,
    slug: slugifyId(name),
    citationKeys,
    requires,
    tags: [...new Set(tags)].sort(),
  };
}

function extractBodySourceInfo(lines) {
  const sourceMatches = [];
  const dtrpgIds = [];
  const cleanLines = [];
  let requiresFromBody = null;
  const inlineSourceRe =
    /\s*\^\^\s*(?:\*{1,2})?Source:(?:\*{1,2})?\s*([^^\n]+?)\s*\^\^/gi;

  for (const line of lines) {
    const trimmed = line.trim();
    const fullSrc = trimmed.match(
      /^(?:\^\^\s*)?(?:\*{1,2})?Source:(?:\*{1,2})?\s*([^^\n]+?)(?:\^\^)?$/i,
    );
    if (fullSrc) {
      sourceMatches.push(fullSrc[1].trim());
      dtrpgIds.push(...extractDtrpgIds(fullSrc[1]));
      continue;
    }
    const reqMatch = trimmed.match(/^\*\*Requires?:\*\*\s*(.+)$/i);
    if (reqMatch && !requiresFromBody) {
      requiresFromBody = reqMatch[1].trim();
      continue;
    }
    const updated = line.replace(inlineSourceRe, (_m, src) => {
      sourceMatches.push(src.trim());
      dtrpgIds.push(...extractDtrpgIds(src));
      return "";
    });
    cleanLines.push(updated.trimEnd());
  }
  return {
    sourceLine: sourceMatches[0] ?? "",
    dtrpgIds,
    requiresFromBody,
    cleanLines,
  };
}

function resolveItemBook({
  citationKeys,
  sourceLine,
  dtrpgIds,
  defaultBook,
  lexicon,
}) {
  if (citationKeys.length === 0 && !sourceLine && dtrpgIds.length === 0) {
    return { slug: defaultBook, matchedBy: "default-book" };
  }
  const directAlias = citationKeys.find((k) => lexicon.bookMeta.has(k));
  if (directAlias) return { slug: directAlias, matchedBy: "short-key" };

  return resolveBookFromSource({
    lexicon,
    bracketKeys: citationKeys,
    sourceLine,
    dtrpgIds,
    defaultBook,
  });
}

function parseLevelGateHeading(rawTitle) {
  const clean = cleanTitleText(rawTitle);
  const m =
    clean.match(/^(\d+)(?:st|nd|rd|th)[- ]Level$/i) ??
    clean.match(/^Level\s+(\d+)$/i);
  return m ? Number.parseInt(m[1], 10) : null;
}

function normalizeFeatureTokens(name) {
  const bare = cleanTitleText(name)
    .replace(/\s*\((?:Ex|Su|Sp)(?:\/(?:Ex|Su|Sp))*\)\s*$/i, "")
    .trim()
    .toLowerCase();
  const singular = bare.endsWith("s") ? bare.slice(0, -1) : bare;
  return [...new Set([bare, singular].filter(Boolean))];
}

function matchBodyLevelPattern(bodyText) {
  const firstPara = bodyText.split(/\n{2,}/)[0] ?? "";
  const numMatch =
    firstPara.match(
      /(?:^|\.\s+)(?:At|Starting at|Beginning at|Once per day at)\s+(\d+)(?:st|nd|rd|th)\s+level\b/im,
    ) ??
    firstPara.match(
      /(?:^|\.\s+)(?:At|Starting at|Beginning at)\s+level\s+(\d+)\b/im,
    );
  if (numMatch) return Number.parseInt(numMatch[1], 10);

  const word = firstPara.match(
    /(?:^|\.\s+)(?:At|Starting at|Beginning at)\s+([a-z]+)\s+level\b/im,
  );
  return (word && ORDINAL_WORDS[word[1].toLowerCase()]) || 1;
}

function resolveFeatureLevels(featureName, bodyText, specialSource, maxLevel) {
  const escaped = normalizeFeatureTokens(featureName).map((t) =>
    t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  const re = new RegExp(
    `(?:^|,\\s*)(?:${escaped.join("|")})(?:\\b|\\s|\\(|,)`,
    "i",
  );
  const levels = [];
  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    if (re.test(specialSource[lvl] ?? "")) levels.push(lvl);
  }
  if (levels.length === 1) return levels[0];
  return levels.length > 1 ? levels : matchBodyLevelPattern(bodyText);
}

// ─── Trait & feature extraction ──────────────────────────────────────────────

function formatTraitRequires(opts, parsed, requiresFromBody, classId) {
  const parts = [
    opts.levelGate ? `${classId} ${opts.levelGate}` : null,
    parsed.requires,
    requiresFromBody,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

function recordTraitOrQuarantine(
  resolved,
  parsed,
  rawName,
  featureId,
  cleanLines,
  opts,
  ctx,
) {
  if (resolved.matchedBy === "quarantine" || !resolved.slug) {
    ctx.quarantined.push({
      classId: ctx.classId,
      name: rawName,
      featureId,
      reason: resolved.warning ?? "Unresolved trait source",
    });
    return;
  }
  const traitSlug = opts.slugFn ? opts.slugFn(parsed.slug) : parsed.slug;
  const sourceBlock = cleanLines.join("\n").trim();
  ctx.traitRecords.push({
    baseId: `${ctx.classId}-${traitSlug}`,
    scopePrefix: opts.scopePrefix ?? null,
    name: rawName,
    featureId,
    bookSlug: resolved.slug,
    tags: parsed.tags,
    requires: formatTraitRequires(
      opts,
      parsed,
      opts.requiresFromBody,
      ctx.classId,
    ),
    body: convertWikidotToMarkdown(sourceBlock, {
      linkResolver: ctx.linkResolver,
    }),
    sourceBlock,
  });
}

function resolveExistingTraitBook(resolved, parsed, opts, ctx) {
  if (
    resolved.matchedBy !== "quarantine" ||
    !/^Delegating citation\b/.test(resolved.warning ?? "")
  ) {
    return resolved;
  }
  const traitSlug = opts.slugFn ? opts.slugFn(parsed.slug) : parsed.slug;
  const baseSubpath = `${ctx.systemDir}/class-traits/${ctx.classId}/${ctx.classId}-${traitSlug}.md`;
  const scopedSubpath = opts.scopePrefix
    ? `${ctx.systemDir}/class-traits/${ctx.classId}/${ctx.classId}-${opts.scopePrefix}-${traitSlug}.md`
    : null;
  const hit =
    resolveUniqueExistingBook(ctx.contentDir, baseSubpath) ??
    resolveUniqueExistingBook(ctx.contentDir, scopedSubpath);
  return hit ? { slug: hit, matchedBy: "existing-book" } : resolved;
}

function buildTraitRecord(rawTitle, rawLines, featureId, opts, ctx) {
  const parsed = parseTraitHeading(rawTitle, ctx.lexicon);
  const rawName = opts.displayNameFn
    ? opts.displayNameFn(parsed.name)
    : parsed.name;
  const { sourceLine, dtrpgIds, requiresFromBody, cleanLines } =
    extractBodySourceInfo(rawLines);
  const resolved = resolveExistingTraitBook(
    resolveItemBook({
      citationKeys: [...parsed.citationKeys, ...(opts.extraCitations ?? [])],
      sourceLine: sourceLine || opts.parentSourceLine || "",
      dtrpgIds,
      defaultBook: ctx.primaryBook,
      lexicon: ctx.lexicon,
    }),
    parsed,
    opts,
    ctx,
  );
  recordTraitOrQuarantine(
    resolved,
    parsed,
    rawName,
    featureId,
    cleanLines,
    { ...opts, requiresFromBody },
    ctx,
  );
}

function splitAtHeadingLevel(lines, targetLevel) {
  const preamble = [];
  const blocks = [];
  let current = null;
  for (const line of lines) {
    const h = parseHeadingLine(line);
    if (h?.level === targetLevel) {
      if (current) blocks.push(current);
      current = { rawTitle: h.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else preamble.push(line);
  }
  if (current) blocks.push(current);
  return { preamble, blocks };
}

function extractH3TraitGroup(h3, featureId, ctx, opts) {
  const gatedLevel = parseLevelGateHeading(h3.rawTitle);
  const subH4 = splitAtHeadingLevel(h3.lines, 4);
  if (gatedLevel !== null) {
    for (const t of subH4.blocks) {
      buildTraitRecord(
        t.rawTitle,
        t.lines,
        featureId,
        { ...opts, levelGate: gatedLevel },
        ctx,
      );
    }
    return;
  }
  const subH5 =
    subH4.blocks.length === 0 ? splitAtHeadingLevel(h3.lines, 5) : null;
  const children =
    subH4.blocks.length > 0 ? subH4.blocks : (subH5?.blocks ?? []);
  if (children.length > 0) {
    for (const t of children)
      buildTraitRecord(t.rawTitle, t.lines, featureId, opts, ctx);
  } else {
    buildTraitRecord(h3.rawTitle, h3.lines, featureId, opts, ctx);
  }
}

function extractLevelGatedTraits(lines, featureId, ctx, opts = {}) {
  const { preamble, blocks: h3Blocks } = splitAtHeadingLevel(lines, 3);
  const topH4 = splitAtHeadingLevel(preamble, 4);
  for (const t of topH4.blocks) {
    buildTraitRecord(t.rawTitle, t.lines, featureId, opts, ctx);
  }
  for (const h3 of h3Blocks) {
    extractH3TraitGroup(h3, featureId, ctx, opts);
  }
  return [...topH4.preamble];
}

function extractIncanterStyleSpecs(lines, featureId, ctx) {
  const { preamble, blocks: h3Blocks } = splitAtHeadingLevel(lines, 3);
  for (const h3 of h3Blocks) {
    const { preamble: mainLines, blocks: h4Subs } = splitAtHeadingLevel(
      h3.lines,
      4,
    );
    buildTraitRecord(
      h3.rawTitle,
      mainLines,
      featureId,
      {
        displayNameFn: (n) =>
          `${n.replace(/^Incanter\s+Sphere\s+Specialization:\s*/i, "")} Sphere Specialization`,
        slugFn: (s) =>
          `sphere-specialization-${s.replace(/^incanter-sphere-specialization-/, "")}`,
      },
      ctx,
    );
    for (const sub of h4Subs) {
      buildTraitRecord(sub.rawTitle, sub.lines, featureId, {}, ctx);
    }
  }
  return preamble;
}

function splitBoldLines(lines, boldRe) {
  const kept = [];
  const blocks = [];
  let current = null;
  for (const line of lines) {
    const m = line.trim().match(boldRe);
    if (m) {
      if (current) blocks.push(current);
      current = { rawTitle: m[1].trim(), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else kept.push(line);
  }
  if (current) blocks.push(current);
  return { kept, blocks };
}

function extractBoldSpecializationTraits(lines, featureId, ctx) {
  const boldRe =
    /^\*\*([^*]+?\(\d+(?:-\d+)?\s+specialization\s+points?\)(?:\s*\[[^\]]+\])?)\*\*\s*$/i;
  const { kept, blocks } = splitBoldLines(lines, boldRe);
  for (const b of blocks)
    buildTraitRecord(b.rawTitle, b.lines, featureId, {}, ctx);
  return kept;
}

function extractSequenceBoldTraits(lines, featureId, ctx) {
  const { preamble, blocks: h4Blocks } = splitAtHeadingLevel(lines, 4);
  const boldTraitRe =
    /^\*\*([^*]+?\((?:finish|imbue|link)(?:\s+component)?\)[^*]*)\*\*\s*$/i;
  for (const h4 of h4Blocks) {
    const { blocks } = splitBoldLines(h4.lines, boldTraitRe);
    for (const b of blocks)
      buildTraitRecord(b.rawTitle, b.lines, featureId, {}, ctx);
  }
  return preamble;
}

function isListContainerHeading(name) {
  return /^(?:List\s+of\s+|Mastermind\s+(?:Conspiracies|Tricks)|Integrated\s+Techniques|Imbue\s+Sequence)/i.test(
    name,
  );
}

function resolveFeatureScopePrefix(featureName) {
  return /^(?:Integrated\s+Techniques|Imbue\s+Sequence|Skill\s+Attunement)/i.test(
    featureName,
  )
    ? slugifyId(featureName)
    : null;
}

function extractFeatureTraits(featureName, lines, featureId, ctx) {
  if (/^List\s+of\s+Sphere\s+Specializations$/i.test(featureName)) {
    return {
      keptLines: extractIncanterStyleSpecs(lines, featureId, ctx),
      hasTraits: true,
    };
  }
  if (/^Incanter\s+Specializations$/i.test(featureName)) {
    const afterH4 = extractLevelGatedTraits(lines, featureId, ctx);
    const afterBold = extractBoldSpecializationTraits(afterH4, featureId, ctx);
    return {
      keptLines: afterBold,
      hasTraits: ctx.traitRecords.some((t) => t.featureId === featureId),
    };
  }
  if (
    /^Sequence\b/i.test(featureName) &&
    lines.some((l) => /\((?:finish|imbue|link)\)/i.test(l))
  ) {
    const countBefore = ctx.traitRecords.length;
    const kept = extractSequenceBoldTraits(lines, featureId, ctx);
    if (ctx.traitRecords.length > countBefore)
      return { keptLines: kept, hasTraits: true };
  }

  const hasH3 = lines.some((l) => parseHeadingLine(l)?.level === 3);
  const hasH4 = lines.some((l) => parseHeadingLine(l)?.level === 4);
  if (!hasH4 && !(hasH3 && isListContainerHeading(featureName))) {
    return { keptLines: lines, hasTraits: false };
  }

  const countBefore = ctx.traitRecords.length;
  const keptLines = extractLevelGatedTraits(lines, featureId, ctx, {
    scopePrefix: resolveFeatureScopePrefix(featureName),
  });
  return { keptLines, hasTraits: ctx.traitRecords.length > countBefore };
}

function findMatchingExistingFeature(candidateName, ctx) {
  const bare = cleanTitleText(candidateName).toLowerCase();
  const singular = bare.endsWith("ies")
    ? `${bare.slice(0, -3)}y`
    : bare.endsWith("s")
      ? bare.slice(0, -1)
      : bare;
  return ctx.features.find((f) => {
    const fBare = cleanTitleText(f.name)
      .replace(/\s*\((?:Ex|Su|Sp)\)\s*$/i, "")
      .toLowerCase();
    return fBare === bare || fBare === singular || bare.endsWith(fBare);
  });
}

function mergeIntoExistingFeature(existing, body, sourceBlock, hasTraits) {
  if (body) {
    existing.body = existing.body ? `${existing.body}\n\n${body}` : body;
    existing.sourceBlock = existing.sourceBlock
      ? `${existing.sourceBlock}\n\n${sourceBlock}`
      : sourceBlock;
  }
  if (hasTraits) existing.isTraitContainer = true;
}

function resolveFeatureBook(sourceLine, ctx) {
  if (!sourceLine) return ctx.primaryBook;
  const resolved = resolveItemBook({
    citationKeys: [],
    sourceLine,
    dtrpgIds: extractDtrpgIds(sourceLine),
    defaultBook: ctx.primaryBook,
    lexicon: ctx.lexicon,
  });
  return resolved.slug ?? ctx.primaryBook;
}

function addOrMergeFeature({ rawTitle, lines, specialSource, maxLevel, ctx }) {
  const name = cleanTitleText(rawTitle);
  if (!name || SKIPPED_SECTION_RE.test(name)) return;
  if (FCB_HEADING_RE.test(name)) {
    ctx.fcbBlocks.push(lines.join("\n"));
    return;
  }

  const featureId = `${ctx.classId}-${slugifyId(name)}`;
  const isAliasContainer =
    /^(?:Mastermind\s+(?:Tricks|Conspiracies)|Courser\s+Ventures|Conduit\s+Wonders)$/i.test(
      name,
    );
  const existing =
    ctx.features.find((f) => f.id === featureId) ??
    (isAliasContainer ? findMatchingExistingFeature(name, ctx) : null);

  const targetId = existing ? existing.id : featureId;
  const { keptLines, hasTraits } = extractFeatureTraits(
    name,
    lines,
    targetId,
    ctx,
  );
  const { sourceLine, cleanLines } = extractBodySourceInfo(keptLines);
  const sourceBlock = cleanLines.join("\n").trim();
  const body = convertWikidotToMarkdown(sourceBlock, {
    linkResolver: ctx.linkResolver,
  });

  if (existing) {
    mergeIntoExistingFeature(existing, body, sourceBlock, hasTraits);
    return;
  }
  ctx.features.push({
    id: targetId,
    name,
    level: resolveFeatureLevels(name, body, specialSource, maxLevel),
    isTraitContainer: hasTraits,
    bookSlug: resolveFeatureBook(sourceLine, ctx),
    body,
    sourceBlock,
  });
}

function extractBoldFeaturesFromLines(lines, specialSource, maxLevel, ctx) {
  const blocks = [];
  let current = null;
  const boldFeatureRe =
    /^\*\*([A-Z][^*\n:]{2,55}?)(?::\*\*|\*\*:)\s+([\s\S]+)$/;
  const nonFeatureRe =
    /^(?:Note\b|Wiki Note|Author|Alignment|Hit\s+Die|Starting|Skill|Class\s+Skills|Requirements|Personal\s+Battery|Crafting|Installing)/i;

  for (const line of lines) {
    const m = line.trim().match(boldFeatureRe);
    if (m && !nonFeatureRe.test(m[1])) {
      if (current) blocks.push(current);
      current = { rawTitle: m[1].trim(), lines: [m[2].trim()] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  for (const b of blocks) {
    addOrMergeFeature({
      rawTitle: b.rawTitle,
      lines: b.lines,
      specialSource,
      maxLevel,
      ctx,
    });
  }
}

function processSingleStrifeH2(h2, strifeId, nuanceId, ctx) {
  const { preamble, blocks: h3Blocks } = splitAtHeadingLevel(h2.lines, 3);
  const strifeLines = [...preamble];
  for (const h3 of h3Blocks) {
    if (/^Nuances$/i.test(cleanTitleText(h3.rawTitle))) {
      for (const n of splitAtHeadingLevel(h3.lines, 4).blocks) {
        buildTraitRecord(n.rawTitle, n.lines, nuanceId, {}, ctx);
      }
    } else {
      strifeLines.push(`+++ ${h3.rawTitle}`, ...h3.lines);
    }
  }
  buildTraitRecord(h2.rawTitle, strifeLines, strifeId, {}, ctx);
}

function processDissidentStrifesSection(h1Lines, ctx) {
  const strifeFeat = findMatchingExistingFeature("Strife", ctx);
  const nuanceFeat = findMatchingExistingFeature("Nuance", ctx);
  if (strifeFeat) strifeFeat.isTraitContainer = true;
  if (nuanceFeat) nuanceFeat.isTraitContainer = true;
  const strifeId = strifeFeat?.id ?? `${ctx.classId}-strife`;
  const nuanceId = nuanceFeat?.id ?? `${ctx.classId}-nuance`;

  for (const h2 of splitAtHeadingLevel(h1Lines, 2).blocks) {
    processSingleStrifeH2(h2, strifeId, nuanceId, ctx);
  }
}

function processSingleInventionH2(h2, specialSource, maxLevel, ctx) {
  const name = cleanTitleText(h2.rawTitle);
  const featureId = `${ctx.classId}-${slugifyId(name)}`;
  const scope = slugifyId(name).replace(/^improved-/, "");
  const { preamble, blocks: h3Blocks } = splitAtHeadingLevel(h2.lines, 3);
  const featLines = [...preamble];
  let hasTraits = false;

  for (const h3 of h3Blocks) {
    if (/^Improvements$/i.test(cleanTitleText(h3.rawTitle))) {
      for (const t of splitAtHeadingLevel(h3.lines, 4).blocks) {
        buildTraitRecord(
          t.rawTitle,
          t.lines,
          featureId,
          { scopePrefix: scope },
          ctx,
        );
        hasTraits = true;
      }
    } else {
      featLines.push(`+++ ${h3.rawTitle}`, ...h3.lines);
    }
  }

  const sourceBlock = featLines.join("\n").trim();
  const body = convertWikidotToMarkdown(sourceBlock, {
    linkResolver: ctx.linkResolver,
  });
  ctx.features.push({
    id: featureId,
    name,
    level: resolveFeatureLevels(name, body, specialSource, maxLevel),
    isTraitContainer: hasTraits,
    bookSlug: ctx.primaryBook,
    body,
    sourceBlock,
  });
}

function processInventionsSection(h1Lines, specialSource, maxLevel, ctx) {
  for (const h2 of splitAtHeadingLevel(h1Lines, 2).blocks) {
    processSingleInventionH2(h2, specialSource, maxLevel, ctx);
  }
}

function processConduitFontsSection(h1Lines, specialSource, maxLevel, ctx) {
  const fontFeat = findMatchingExistingFeature("Internal Font", ctx);
  if (fontFeat) fontFeat.isTraitContainer = true;
  const fontId = fontFeat?.id ?? `${ctx.classId}-internal-font`;

  for (const h2 of splitAtHeadingLevel(h1Lines, 2).blocks) {
    if (/^Conduit\s+Wonders$/i.test(cleanTitleText(h2.rawTitle))) {
      addOrMergeFeature({
        rawTitle: h2.rawTitle,
        lines: h2.lines,
        specialSource,
        maxLevel,
        ctx,
      });
    } else {
      buildTraitRecord(
        h2.rawTitle,
        h2.lines,
        fontId,
        { displayNameFn: (n) => `${n} Font`, slugFn: (s) => `${s}-font` },
        ctx,
      );
    }
  }
}

function resolveExtraSectionBook(h1Title, h1Lines, ctx) {
  const parsedH1 = parseTraitHeading(h1Title, ctx.lexicon);
  if (parsedH1.citationKeys.length === 0) {
    return { slug: ctx.primaryBook, matchedBy: "default-book" };
  }
  const { sourceLine, dtrpgIds } = extractBodySourceInfo(h1Lines);
  return resolveItemBook({
    citationKeys: parsedH1.citationKeys,
    sourceLine,
    dtrpgIds,
    defaultBook: ctx.primaryBook,
    lexicon: ctx.lexicon,
  });
}

function ensureExtraSectionFeature(
  title,
  h1Lines,
  bookSlug,
  hasSubTraits,
  specialSource,
  maxLevel,
  ctx,
) {
  const matchedFeat = findMatchingExistingFeature(title, ctx);
  if (matchedFeat) {
    if (hasSubTraits) matchedFeat.isTraitContainer = true;
    return matchedFeat.id;
  }
  const targetId = `${ctx.classId}-${slugifyId(title)}`;
  const preamble = [];
  for (const l of h1Lines) {
    if (parseHeadingLine(l)) break;
    preamble.push(l);
  }
  const sourceBlock = preamble.join("\n").trim();
  const body = convertWikidotToMarkdown(sourceBlock, {
    linkResolver: ctx.linkResolver,
  });
  ctx.features.push({
    id: targetId,
    name: title,
    level: resolveFeatureLevels(title, body, specialSource, maxLevel),
    isTraitContainer: hasSubTraits,
    bookSlug,
    body,
    sourceBlock,
  });
  return targetId;
}

function extractExtraSectionTraits(h1Lines, targetId, ctx) {
  const { blocks: h2s } = splitAtHeadingLevel(h1Lines, 2);
  if (h2s.length > 0) {
    for (const h2 of h2s)
      buildTraitRecord(h2.rawTitle, h2.lines, targetId, {}, ctx);
  } else {
    extractLevelGatedTraits(h1Lines, targetId, ctx);
  }
}

function processExtraH1Section(h1Title, h1Lines, specialSource, maxLevel, ctx) {
  const title = cleanTitleText(h1Title);
  const sectionBook = resolveExtraSectionBook(h1Title, h1Lines, ctx);
  if (sectionBook.matchedBy === "quarantine") {
    ctx.quarantined.push({
      classId: ctx.classId,
      name: title,
      featureId: `${ctx.classId}-${slugifyId(title)}`,
      reason: sectionBook.warning ?? "Unresolved section source",
    });
    return;
  }

  if (/^Strifes$/i.test(title)) {
    processDissidentStrifesSection(h1Lines, ctx);
    return;
  }
  if (/^(?:Inventions|Independent Invention)$/i.test(title)) {
    processInventionsSection(h1Lines, specialSource, maxLevel, ctx);
    return;
  }
  if (/^Conduit\s+Fonts$/i.test(title)) {
    processConduitFontsSection(h1Lines, specialSource, maxLevel, ctx);
    return;
  }

  const hasSubTraits = h1Lines.some((l) => {
    const lv = parseHeadingLine(l)?.level;
    return lv === 2 || lv === 3 || lv === 4;
  });
  const targetId = ensureExtraSectionFeature(
    title,
    h1Lines,
    sectionBook.slug,
    hasSubTraits,
    specialSource,
    maxLevel,
    ctx,
  );
  if (hasSubTraits) extractExtraSectionTraits(h1Lines, targetId, ctx);
}

// ─── FCB formatting & item emission ──────────────────────────────────────────

function formatFcbSection(rawFcbBlocks, linkResolver) {
  const combined = rawFcbBlocks.join("\n\n").trim();
  if (!combined) return null;
  const md = convertWikidotToMarkdown(combined, { linkResolver })
    .replace(/\n{2,}---+\s*$/g, "")
    .trim();
  if (!md) return null;
  const normalized = md.replace(
    /([^\n])\n(?=\*\*[^*\n]+(?::\*\*|\*\*:))/g,
    "$1\n\n",
  );
  return { body: normalized, sourceBlock: combined };
}

function disambiguateTraitIds(traitRecords) {
  const counts = new Map();
  for (const t of traitRecords)
    counts.set(t.baseId, (counts.get(t.baseId) ?? 0) + 1);
  const seen = new Map();
  return traitRecords.map((t) => {
    const classPrefix = t.baseId.split("-")[0];
    const rest = t.baseId.slice(classPrefix.length + 1);
    let candidateId = t.scopePrefix
      ? `${classPrefix}-${t.scopePrefix}-${rest}`
      : t.baseId;
    if ((counts.get(t.baseId) ?? 0) > 1 && !t.scopePrefix) {
      candidateId = `${t.baseId}-${t.featureId.replace(/^[^-]+-/, "")}`;
    }
    const n = (seen.get(candidateId) ?? 0) + 1;
    seen.set(candidateId, n);
    return { ...t, id: n > 1 ? `${candidateId}-${n}` : candidateId };
  });
}

function assignDefinedFields(target, pairs) {
  for (const [key, val] of pairs) {
    if (val !== undefined && val !== "") target[key] = val;
  }
  return target;
}

function buildClassEntryItem(p) {
  const ed = resolveEditionField(
    p.edition,
    p.systemDir,
    p.primaryBook,
    p.lexicon,
  );
  const frontmatter = assignDefinedFields(
    {
      id: p.classId,
      name: p.classDisplayName,
      tags: p.tableInfo.isPrestige ? ["prestige"] : [],
      casterTier: p.tableInfo.casterTier,
      babProgression: p.tableInfo.babProgression,
      fortSaveProgression: p.tableInfo.fortSaveProgression,
      refSaveProgression: p.tableInfo.refSaveProgression,
      willSaveProgression: p.tableInfo.willSaveProgression,
      classTable: p.tableInfo.classTableJson,
    },
    [
      ["edition", ed],
      ["isPrestige", p.tableInfo.isPrestige ? true : undefined],
      ["maxLevel", p.tableInfo.isPrestige ? p.tableInfo.maxLevel : undefined],
      ["hitDie", p.statBlock.hitDie],
      ["alignment", p.statBlock.alignment],
      ["startingWealth", p.statBlock.startingWealth],
      ["skillRanks", p.statBlock.skillRanks],
      [
        "classSkills",
        p.statBlock.classSkills.length > 0
          ? p.statBlock.classSkills
          : undefined,
      ],
    ],
  );
  return {
    relPath: `${p.primaryBook}/${p.systemDir}/classes/${p.classId}.md`,
    frontmatter,
    body: p.classBody || `${p.classDisplayName} class overview.`,
    sourceBlock: p.classSourceBlock,
  };
}

function buildFeatureItems(p) {
  return p.ctx.features.map((feat) => {
    const ed = resolveEditionField(
      p.edition,
      p.systemDir,
      feat.bookSlug,
      p.lexicon,
    );
    return {
      relPath: `${feat.bookSlug}/${p.systemDir}/class-features/${p.classId}/${feat.id}.md`,
      frontmatter: {
        id: feat.id,
        name: feat.name,
        ...(ed ? { edition: ed } : {}),
        className: p.classId,
        level: feat.level,
        tags: [],
        ...(feat.isTraitContainer ? { isTraitContainer: true } : {}),
      },
      body: feat.body || feat.name,
      sourceBlock: feat.sourceBlock,
    };
  });
}

function buildTraitItems(p) {
  return disambiguateTraitIds(p.ctx.traitRecords).map((trait) => {
    const ed = resolveEditionField(
      p.edition,
      p.systemDir,
      trait.bookSlug,
      p.lexicon,
    );
    return {
      relPath: `${trait.bookSlug}/${p.systemDir}/class-traits/${p.classId}/${trait.id}.md`,
      frontmatter: {
        id: trait.id,
        name: trait.name,
        ...(ed ? { edition: ed } : {}),
        className: p.classId,
        featureId: trait.featureId,
        tags: trait.tags,
        ...(trait.requires ? { requires: trait.requires } : {}),
      },
      body: trait.body || trait.name,
      sourceBlock: trait.sourceBlock,
    };
  });
}

function buildFcbItems(p) {
  const fcb = formatFcbSection(p.ctx.fcbBlocks, p.linkResolver);
  if (!fcb) return [];
  const ed = resolveEditionField(
    p.edition,
    p.systemDir,
    p.primaryBook,
    p.lexicon,
  );
  return [
    {
      relPath: `${p.primaryBook}/${p.systemDir}/articles/${p.classId}-fcbs.md`,
      frontmatter: {
        id: `${p.classId}-fcbs`,
        name: `${p.classDisplayName} Favored Class Options`,
        ...(ed ? { edition: ed } : {}),
        tags: [],
      },
      body: fcb.body,
      sourceBlock: fcb.sourceBlock,
    },
  ];
}

function buildAllPlannedItems(params) {
  return [
    buildClassEntryItem(params),
    ...buildFeatureItems(params),
    ...buildTraitItems(params),
    ...buildFcbItems(params),
  ];
}

// ─── Top-level orchestration ─────────────────────────────────────────────────

function splitTopSections(cleanedText) {
  const introLines = [];
  const h1Sections = [];
  let current = null;
  for (const line of cleanedText.split("\n")) {
    const h = parseHeadingLine(line);
    if (h?.level === 1) {
      if (current) h1Sections.push(current);
      current = { rawTitle: h.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else introLines.push(line);
  }
  if (current) h1Sections.push(current);
  return { introLines, h1Sections };
}

function isPrestigeArchetypeOnly(text, tableInfo) {
  if (tableInfo) return false;
  return (
    !/\*\*Hit\s+(?:Die|Dice):?\*\*:?\s*d\d+/i.test(text) &&
    /\bThis\s+(?:ability\s+)?replaces\b/i.test(text)
  );
}

function locateTableInSections(
  introLines,
  h1Sections,
  classFeaturesIdx,
  cleanedText,
  category,
  relPath,
) {
  if (classFeaturesIdx >= 0) {
    const inSec = parseProgressionTable(
      h1Sections[classFeaturesIdx].lines,
      cleanedText,
      category,
      relPath,
    );
    if (inSec) return { tableInfo: inSec, sourceIdx: classFeaturesIdx };
  }
  const inIntro = parseProgressionTable(
    introLines,
    cleanedText,
    category,
    relPath,
  );
  if (inIntro) return { tableInfo: inIntro, sourceIdx: -1 };
  for (let i = 0; i < h1Sections.length; i++) {
    if (i === classFeaturesIdx) continue;
    const inH1 = parseProgressionTable(
      h1Sections[i].lines,
      cleanedText,
      category,
      relPath,
    );
    if (inH1) return { tableInfo: inH1, sourceIdx: i };
  }
  return { tableInfo: null, sourceIdx: -1 };
}

function extractPreH2Features(
  preH2AfterTable,
  hasH2,
  inSec,
  hasExplicitFeaturesH1,
  tableInfo,
  ctx,
) {
  const { preamble: h3Preamble, blocks: h3Blocks } = splitAtHeadingLevel(
    preH2AfterTable,
    3,
  );
  const featureH3s = h3Blocks.filter(
    (b) => !/^Cybernetic\s+Paths$/i.test(cleanTitleText(b.rawTitle)),
  );
  const traitH3s = h3Blocks.filter((b) =>
    /^Cybernetic\s+Paths$/i.test(cleanTitleText(b.rawTitle)),
  );

  if (featureH3s.length > 0) {
    for (const b of featureH3s) {
      addOrMergeFeature({
        rawTitle: b.rawTitle,
        lines: b.lines,
        specialSource: tableInfo.specialSource,
        maxLevel: tableInfo.maxLevel,
        ctx,
      });
    }
  } else if (!hasH2) {
    const boldSrc =
      inSec && !hasExplicitFeaturesH1 ? h3Preamble : preH2AfterTable;
    extractBoldFeaturesFromLines(
      boldSrc,
      tableInfo.specialSource,
      tableInfo.maxLevel,
      ctx,
    );
  }

  for (const h3 of traitH3s) {
    const parentFeat = findMatchingExistingFeature(h3.rawTitle, ctx);
    if (parentFeat) {
      parentFeat.isTraitContainer = true;
      extractLevelGatedTraits(
        [`+++ ${h3.rawTitle}`, ...h3.lines],
        parentFeat.id,
        ctx,
      );
    }
  }
}

function extractFeaturesFromSearchLines(
  featureSearchLines,
  tableEndIdx,
  inSec,
  hasExplicitFeaturesH1,
  tableInfo,
  ctx,
) {
  const hasH2 = featureSearchLines.some(
    (l) => parseHeadingLine(l)?.level === 2,
  );
  const { preamble: h2Preamble, blocks: h2Blocks } = hasH2
    ? splitAtHeadingLevel(featureSearchLines, 2)
    : { preamble: featureSearchLines, blocks: [] };
  const preH2AfterTable = inSec ? h2Preamble.slice(tableEndIdx) : h2Preamble;

  extractPreH2Features(
    preH2AfterTable,
    hasH2,
    inSec,
    hasExplicitFeaturesH1,
    tableInfo,
    ctx,
  );
  for (const block of h2Blocks) {
    addOrMergeFeature({
      rawTitle: block.rawTitle,
      lines: block.lines,
      specialSource: tableInfo.specialSource,
      maxLevel: tableInfo.maxLevel,
      ctx,
    });
  }
}

function collectPostTableStatLines(classFeaturesSec, inIntro, tableEndIdx) {
  if (!classFeaturesSec || inIntro) return [];
  const statRe =
    /^\*\*(?:Alignment|Hit\s+(?:Die|Dice)|Starting\s+Wealth|Starting\s+Age|Skill\s+Ranks|Class\s+Skills|Weapon\s+and\s+Armor\s+Proficienc)/i;
  const out = [];
  for (let i = tableEndIdx; i < classFeaturesSec.lines.length; i++) {
    const l = classFeaturesSec.lines[i];
    if (parseHeadingLine(l)) break;
    if (statRe.test(l.trim())) out.push(l);
  }
  return out;
}

function extractPreTableIntro(
  introLines,
  classFeaturesSec,
  inIntro,
  tableInfo,
) {
  if (!classFeaturesSec) return introLines.slice(0, tableInfo.startIdx);
  return inIntro
    ? introLines.filter(
        (_, idx) => idx < tableInfo.startIdx || idx >= tableInfo.endIdx,
      )
    : [...introLines, ...classFeaturesSec.lines.slice(0, tableInfo.startIdx)];
}

function processAdditionalH1Sections(
  h1Sections,
  effectiveFeaturesIdx,
  statBlock,
  tableInfo,
  ctx,
) {
  for (let idx = 0; idx < h1Sections.length; idx++) {
    if (idx === effectiveFeaturesIdx) continue;
    const sec = h1Sections[idx];
    const title = cleanTitleText(sec.rawTitle);
    if (SKIPPED_SECTION_RE.test(title)) continue;
    if (FCB_HEADING_RE.test(title)) {
      ctx.fcbBlocks.push(sec.lines.join("\n"));
      continue;
    }
    if (/^Requirements$/i.test(title)) {
      const reqSrc = sec.lines.join("\n").trim();
      if (reqSrc) {
        statBlock.keptLines.push("### Requirements", "", reqSrc);
        statBlock.sourceLines.push(reqSrc);
      }
      continue;
    }
    processExtraH1Section(
      sec.rawTitle,
      sec.lines,
      tableInfo.specialSource,
      tableInfo.maxLevel,
      ctx,
    );
  }
}

function appendInlineProficiencyFeature(
  statBlock,
  ctx,
  linkResolver,
  defaultBook,
) {
  if (
    !statBlock.proficiencyLine ||
    ctx.features.some((f) => /proficienc/i.test(f.name))
  ) {
    return;
  }
  ctx.features.unshift({
    id: `${ctx.classId}-weapon-and-armor-proficiencies`,
    name: "Weapon and Armor Proficiencies",
    level: 1,
    isTraitContainer: false,
    bookSlug: defaultBook,
    body: convertWikidotToMarkdown(statBlock.proficiencyLine, { linkResolver }),
    sourceBlock: statBlock.proficiencyLine,
  });
}

function checkTableOrArchetypeReject(
  cleanedText,
  tableInfo,
  classId,
  classDisplayName,
) {
  if (isPrestigeArchetypeOnly(cleanedText, tableInfo)) {
    return {
      items: [],
      skippedTabs: [{ title: "prestige-archetype", includeTarget: classId }],
      quarantined: [],
    };
  }
  if (!tableInfo) {
    return {
      items: [],
      skippedTabs: [],
      quarantined: [
        {
          classId,
          name: classDisplayName,
          reason: "Missing progression table",
        },
      ],
    };
  }
  if (tableInfo.tableErrors?.length > 0) {
    return {
      items: [],
      skippedTabs: [],
      quarantined: [
        {
          classId,
          name: classDisplayName,
          reason: `Invalid progression table: ${tableInfo.tableErrors.join("; ")}`,
        },
      ],
    };
  }
  return null;
}

function parseClassSegment({
  classId,
  classDisplayName,
  rawSegment,
  classification,
  defaultBook,
  edition,
  lexicon,
  linkResolver,
  contentDir,
}) {
  const cleanedText = stripPromoLinesCleanly(rawSegment);
  const { introLines, h1Sections } = splitTopSections(cleanedText);
  const classFeaturesIdx = h1Sections.findIndex((s) =>
    CLASS_FEATURES_H1_RE.test(cleanTitleText(s.rawTitle)),
  );
  const systemDir = detectSystemFromFeatures(
    cleanedText,
    classification,
    defaultBook,
    edition,
  );
  const relPath = `${defaultBook}/${systemDir}/classes/${classId}.md`;
  const { tableInfo, sourceIdx } = locateTableInSections(
    introLines,
    h1Sections,
    classFeaturesIdx,
    cleanedText,
    classification?.category,
    relPath,
  );

  const rejected = checkTableOrArchetypeReject(
    cleanedText,
    tableInfo,
    classId,
    classDisplayName,
  );
  if (rejected) return rejected;

  const effectiveIdx = classFeaturesIdx >= 0 ? classFeaturesIdx : sourceIdx;
  const classFeaturesSec = effectiveIdx >= 0 ? h1Sections[effectiveIdx] : null;
  const inIntro = sourceIdx === -1;
  const combinedIntro = [
    ...extractPreTableIntro(introLines, classFeaturesSec, inIntro, tableInfo),
    ...collectPostTableStatLines(classFeaturesSec, inIntro, tableInfo.endIdx),
  ];
  const statBlock = extractStatBlockAndBody(combinedIntro);
  const ctx = {
    classId,
    primaryBook: defaultBook,
    systemDir,
    contentDir,
    lexicon,
    linkResolver,
    features: [],
    traitRecords: [],
    fcbBlocks: [],
    quarantined: [],
  };

  extractFeaturesFromSearchLines(
    classFeaturesSec
      ? classFeaturesSec.lines
      : introLines.slice(tableInfo.endIdx),
    inIntro ? 0 : tableInfo.endIdx,
    Boolean(classFeaturesSec && !inIntro),
    classFeaturesIdx >= 0,
    tableInfo,
    ctx,
  );
  processAdditionalH1Sections(
    h1Sections,
    effectiveIdx,
    statBlock,
    tableInfo,
    ctx,
  );
  appendInlineProficiencyFeature(statBlock, ctx, linkResolver, defaultBook);

  const items = buildAllPlannedItems({
    classId,
    classDisplayName,
    primaryBook: defaultBook,
    systemDir,
    edition,
    statBlock,
    tableInfo,
    classBody: convertWikidotToMarkdown(statBlock.keptLines.join("\n"), {
      linkResolver,
    }),
    classSourceBlock: statBlock.sourceLines.join("\n").trim(),
    ctx,
    lexicon,
    linkResolver,
  });
  return { items, skippedTabs: [], quarantined: ctx.quarantined };
}

function parseEditionTabbedClass(tabInfo, baseOpts) {
  const items = [];
  const skippedTabs = [];
  const quarantined = [];
  for (const tab of tabInfo.tabs) {
    if (tab.isIncludeOnly) {
      skippedTabs.push({ title: tab.title, includeTarget: tab.includeTarget });
      continue;
    }
    const tabBook = resolveTabBook(
      tab.edition,
      tab.rawText,
      baseOpts.defaultBook,
      baseOpts.lexicon,
    );
    const combinedRaw = [
      tabInfo.sharedPreface,
      tab.rawText,
      tabInfo.sharedSuffix,
    ]
      .filter(Boolean)
      .join("\n\n");
    const res = parseClassSegment({
      ...baseOpts,
      rawSegment: combinedRaw,
      defaultBook: tabBook,
      edition: tab.edition,
    });
    items.push(...res.items);
    skippedTabs.push(...res.skippedTabs);
    quarantined.push(...res.quarantined);
  }
  return { items, skippedTabs, quarantined };
}

/**
 * Parse a Wikidot class or prestige-class page into planned class,
 * class-feature, class-trait, and FCB article Markdown items.
 * @param {{ slug?: string, rawText?: string, classification?: { category?: string, system?: string | null, edition?: string | null, defaultBook?: string | null }, lexicon?: import("../core/lexicon.mjs").BookLexicon, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} [input]
 * @returns {{ items: Array<{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, tags?: string[], [key: string]: unknown }, body: string, sourceBlock: string }>, skippedTabs: Array<{ title: string, includeTarget: string | null }>, quarantined: Array<Record<string, unknown>> }}
 */
export function parseClassPage(input = {}) {
  const { cleanSlug, activeLexicon, activeResolver, header } =
    prepareParserInput(input);
  const classId = slugifyId(
    cleanSlug.replace(/^old-/, "").replace(/-class$/, ""),
  );
  const classDisplayName = cleanClassName(header.title, cleanSlug);
  const defaultBook =
    input.classification?.defaultBook ?? "spheres-of-power-wiki";
  const tabInfo = extractEditionTabs(header.bodyText);

  if (tabInfo.hasEditionTabs) {
    return parseEditionTabbedClass(tabInfo, {
      classId,
      classDisplayName,
      classification: input.classification,
      defaultBook,
      lexicon: activeLexicon,
      linkResolver: activeResolver,
      contentDir: input.contentDir,
    });
  }
  return parseClassSegment({
    classId,
    classDisplayName,
    rawSegment: header.bodyText,
    classification: input.classification,
    defaultBook,
    edition: input.classification?.edition ?? null,
    lexicon: activeLexicon,
    linkResolver: activeResolver,
    contentDir: input.contentDir,
  });
}
