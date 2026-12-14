/**
 * Focused normalization, class-progression equivalence, and same-page 4-gram
 * helpers for per-entry Wikidot validation. Kept separate from
 * `entry-validation.mjs` to preserve low per-file complexity.
 */
import {
  NEGATION_TOKEN_RE,
  NUMBER_TOKEN_RE,
  tokenizeRules,
} from "./entry-validation-diff.mjs";

const UNCONFIRMED_NOTE_RE =
  /^\s*\*Note:\s*(?:Originally tagged|Source attribution)\b[^*\n]*\bunconfirmed\.\*\s*$/gim;
const DETAILS_SUMMARY_RE =
  /<summary>\s*Show\b[^<\n]*\(\s*\d+\s+entries?\s*\)\s*<\/summary>/gi;
const WIKIDOT_FOOTNOTE_DEF_RE =
  /^\s*(?:[*_]{0,2}(\d+)[:.)][*_]*|[*_]*\((\d+)\)[*_]*)\s*[A-Za-z]/;
const WIKIDOT_HAS_FOOTNOTE_RE = /\^\^[^^\n]{1,6}\^\^|<sup>\s*\d+\s*<\/sup>/i;
const LEADING_DASH_NUM_RE = /^(\s*)-(\d+\s+(?:pt|gp|sp|cp|pp)\b)/gim;

export const REPLACES_ALTERS_LINE_RE =
  /^\s*This\s+(?:ability\s+)?(?:replaces|alters)\s+[A-Za-z0-9'’ ,-]+(?:\s+and\s+(?:replaces|alters)\s+[A-Za-z0-9'’ ,-]+)?\.?\s*$/im;
const REPLACES_ALTERS_PROSE_GUARD_RE =
  /[()]|\b(?:options?|normal|but|counts?|purposes?|for)\b/i;
const REPLACES_ALTERS_NOISE_RE =
  /\b(?:this(?:\s+ability)?|replaces|alters|modifies|and|the|class\s+features?)\b/gi;
const COLONLESS_CLASS_SKILLS_RE = /^\s*\*\*Class Skills\*\*\s*$/im;
const PROFICIENCIES_BLOCK_RE =
  /^\s*\*\*Proficiencies:\*\*[^\n]*(?:\r?\n+(?!\s*(?:\*\*|#{1,6}\s|\|\||----))[^\n]+)*/gim;
const STARTING_AGE_LINE_RE =
  /^\s*\*\*Starting Age:\*\*\s*(?:Intuitive|Trained|Self-Taught)\.?\s*$/gim;
const WITHOUT_TRADITION_LINE_RE =
  /^\s*\*\*Without\s+(?:a\s+)?Trade\s+Traditions?:\*\*[^\n]*(?:\r?\n+(?!\s*(?:\*\*|#{1,6}\s|\|\||----))[^\n]+)*/gim;

/** Strip converter unconfirmed-source notes and collapsible table count wrappers. */
function stripEditorialWrapperNoise(blockText, sliceText) {
  let cleanSlice = String(sliceText ?? "").replace(UNCONFIRMED_NOTE_RE, "");
  if (!/\bshow\b[^.\n]*\b\d+\s+entries\b/i.test(blockText)) {
    cleanSlice = cleanSlice.replace(DETAILS_SUMMARY_RE, "");
  }
  return cleanSlice;
}

/**
 * Normalize line-leading `-20 pt buy` (Wikidot bullet without space) to `- 20 pt buy`
 * only when the Markdown slice already contains an identical spaced bullet.
 */
function normalizeCompactBulletNumbers(blockText, sliceText) {
  return String(blockText ?? "").replace(
    LEADING_DASH_NUM_RE,
    (full, indent, rest) => {
      const escaped = rest.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const hasSpacedBullet = new RegExp(`(?:^|\\n)\\s*-\\s+${escaped}`, "i");
      return hasSpacedBullet.test(sliceText) ? `${indent}- ${rest}` : full;
    },
  );
}

/**
 * Strip footnote numbers `(1)` / `**1:**` on slice lines when that exact number
 * has an explicit footnote definition line and a paired footnote tag in source/slice.
 */
function collectValidFootnoteNumbers(lines, blockText, sliceText) {
  const defs = new Set();
  for (const line of lines) {
    const num =
      line.match(WIKIDOT_FOOTNOTE_DEF_RE)?.[1] ??
      line.match(WIKIDOT_FOOTNOTE_DEF_RE)?.[2];
    if (num) defs.add(num);
  }
  if (defs.size === 0) return [];
  const hasWiki = WIKIDOT_HAS_FOOTNOTE_RE.test(blockText);
  return [...defs].filter((num) => {
    if (hasWiki) return true;
    const paren = new RegExp(`\\(\\s*${num}\\s*\\)`).test(sliceText);
    const sup = new RegExp(`<sup>\\s*${num}\\s*<\\/sup>`, "i").test(sliceText);
    return paren || sup;
  });
}

function stripPairedFootnotes(blockText, sliceText) {
  const lines = String(sliceText ?? "").split(/\r?\n/);
  const validNums = collectValidFootnoteNumbers(lines, blockText, sliceText);
  if (validNums.length === 0) return String(sliceText ?? "");
  return lines
    .map((line) => {
      let out = line;
      for (const num of validNums) {
        out = out
          .replace(
            new RegExp(
              `^(\\s*)(?:[*_]{0,2}${num}[:.)]?[*_]*|[*_]*\\(${num}\\)[*_]*)\\s*`,
            ),
            "$1",
          )
          .replace(new RegExp(`\\s*\\(${num}\\)`, "g"), "");
      }
      return out;
    })
    .join("\n");
}

function buildExpandedHeaderRow(groupLine, subLine, sliceTableHeader) {
  const rawParts = groupLine
    .trim()
    .slice(2, -2)
    .split(/(\|{2,})~/);
  const expanded = [];
  for (let j = 0; j < rawParts.length; j += 2) {
    const sep = j > 0 ? rawParts[j - 1] : "||";
    const span = Math.max(1, Math.floor(sep.length / 2));
    const label = rawParts[j].replace(/^\s*~\s*/, "").trim();
    for (let k = 0; k < span; k++) expanded.push(label);
  }
  const subs = parseWikiCells(subLine);
  if (subs.length !== expanded.length) return null;
  const sliceCols = sliceTableHeader
    ? sliceTableHeader
        .trim()
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim())
    : [];
  const merged = expanded.map((lbl, idx) => {
    const sub = subs[idx];
    if (lbl && sub) return `${lbl} (${sub})`;
    if (lbl && !sub && sliceCols[idx] === "") return "";
    return lbl || sub;
  });
  return `||~ ${merged.join(" ||~ ")} ||`;
}

function findExpandedColspanRow(lines, cleanSlice) {
  const sliceHeader = cleanSlice
    .split(/\r?\n/)
    .find(
      (l, idx, arr) =>
        /^\s*\|.+\|\s*$/.test(l) &&
        /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(arr[idx + 1] ?? ""),
    );
  for (let i = 0; i + 1 < lines.length; i++) {
    if (
      !/^\s*\|\|.*\|\|\|\|~/.test(lines[i]) ||
      !/^\s*\|\|~/.test(lines[i + 1])
    ) {
      continue;
    }
    const row = buildExpandedHeaderRow(lines[i], lines[i + 1], sliceHeader);
    if (row) return { row, headerLine: i, nextData: lines[i + 2] ?? "" };
  }
  return null;
}

function sliceRawBlockLines(block, parsedSource) {
  if (block?.line == null || !parsedSource?.lines) return null;
  const slice = parsedSource.lines.slice(block.line, block.endLine);
  return slice.some((l) => /\|\|\|\|~/.test(l)) ? slice : null;
}

function expandColspanHeaders(blockText, sliceText, block, parsedSource) {
  if (!/\n\s*\|(?:\s*:?-+:?\s*\|)+/.test(sliceText)) return blockText;
  const srcSlice = sliceRawBlockLines(block, parsedSource);
  const lines = String(blockText).split(/\r?\n/);
  const found = findExpandedColspanRow(srcSlice ?? lines, sliceText);
  if (!found) return blockText;
  if (!srcSlice) {
    lines.splice(found.headerLine, 2, found.row);
    return lines.join("\n");
  }
  const idx = lines.findIndex(
    (l) => l.trim() && l.trim() === found.nextData.trim(),
  );
  if (idx >= 0) lines.splice(idx, 0, found.row);
  return lines.join("\n");
}

/** Preprocess both archive slice and Markdown slice before token diffing. */
export function preprocessValidationTexts(
  blockText,
  sliceText,
  block = null,
  parsedSource = null,
) {
  const cleanSlice0 = stripEditorialWrapperNoise(blockText, sliceText);
  const cleanSlice = stripPairedFootnotes(blockText, cleanSlice0);
  const expandedBlock = expandColspanHeaders(
    blockText,
    cleanSlice,
    block,
    parsedSource,
  );
  const cleanBlock = normalizeCompactBulletNumbers(expandedBlock, cleanSlice);
  return { cleanBlock, cleanSlice };
}

/** Strip Drawback-feat boon listing in structured traditions validated via `fm.notes`. */
export function stripDrawbackFeatBoonsLine(sliceText, fm) {
  if (!Array.isArray(fm?.notes) || fm.notes.length === 0) return sliceText;
  return String(sliceText ?? "").replace(
    /^\s*\*\*Boons\s*\(Drawback Feats?\):\*\*[^\n]*$/gim,
    "",
  );
}

/** Join colonless `**Class Skills**\nSkills...` into one line for metadata extraction. */
function joinColonlessClassSkills(proseText) {
  return String(proseText ?? "").replace(
    /^\s*\*\*Class Skills\*\*\s*\r?\n+([^\n]+)/gim,
    "**Class Skills:** $1",
  );
}

/**
 * Remove duplicate base-class metadata lines already validated by separate ported
 * class-feature items (Proficiencies, Without a Trade Tradition, Starting Age).
 */
export function filterClassRootBoilerplate(
  proseText,
  entryBody,
  fm,
  page,
  item,
) {
  let out = joinColonlessClassSkills(proseText);
  if (
    fm?.hitDie != null &&
    fm.babProgression &&
    !fm.isPrestige &&
    !/^\s*\*\*Starting Age:/im.test(entryBody)
  ) {
    out = out.replace(STARTING_AGE_LINE_RE, "");
  }
  const isClassRoot =
    page?.category === "class" &&
    (item?.kind === "class" || item?.id === page.slug);
  if (!isClassRoot) return out;
  const hasSeparateProficiencies = (page.items ?? []).some(
    (other) =>
      other !== item &&
      other.status === "ported" &&
      other.repo_path &&
      other.repo_path !== item.repo_path &&
      /proficienc/i.test(other.id ?? ""),
  );
  if (hasSeparateProficiencies && !/^\s*\*\*Proficiencies:/im.test(entryBody)) {
    out = out.replace(PROFICIENCIES_BLOCK_RE, "");
  }
  const hasSeparateWithoutTrad = (page.items ?? []).some(
    (other) =>
      other !== item &&
      other.status === "ported" &&
      other.repo_path &&
      /without-?(?:a-)?trade-?traditions?/i.test(other.id ?? ""),
  );
  if (
    hasSeparateWithoutTrad &&
    !/^\s*\*\*Without\s+(?:a\s+)?Trade\s+Traditions?:/im.test(entryBody)
  ) {
    out = out.replace(WITHOUT_TRADITION_LINE_RE, "");
  }
  return out;
}

export function isCleanReplacesAltersLine(line) {
  return (
    REPLACES_ALTERS_LINE_RE.test(line) &&
    !REPLACES_ALTERS_PROSE_GUARD_RE.test(line)
  );
}

export function stripReplacesAltersNoise(line) {
  return line.replace(REPLACES_ALTERS_NOISE_RE, "");
}

function expectedBab(level, progression) {
  if (progression === "full") return level;
  if (progression === "3/4") return Math.floor((level * 3) / 4);
  if (progression === "1/2") return Math.floor(level / 2);
  return null;
}

function expectedSave(level, progression, isPrestige) {
  if (progression === "good") {
    return isPrestige ? Math.floor((level + 1) / 2) : 2 + Math.floor(level / 2);
  }
  if (progression === "poor") {
    return Math.floor((level + (isPrestige ? 1 : 0)) / 3);
  }
  return null;
}

function parseWikiCells(line) {
  const inner = line.trim().slice(2, -2);
  return inner.split("||").map((c) => c.replace(/^\s*~\s*/, "").trim());
}

function parseSignedInt(cell) {
  const m = String(cell ?? "").match(/^[+-]?\d+/);
  return m ? Number.parseInt(m[0], 10) : null;
}

function checkSaveCols(cells, headerIdx, fm, level, issues) {
  const saves = [
    ["fort", fm.fortSaveProgression],
    ["ref", fm.refSaveProgression],
    ["will", fm.willSaveProgression],
  ];
  for (const [key, prog] of saves) {
    const idx = headerIdx[key];
    const exp = expectedSave(level, prog, Boolean(fm.isPrestige));
    if (idx >= 0 && exp != null && parseSignedInt(cells[idx]) !== exp) {
      issues.push(`table:L${level}-${key}`);
    }
  }
}

function checkExtraTableCols(cells, headerIdx, tableData, level, issues) {
  const extraRow = tableData.extraRowData?.[String(level)] ?? [];
  for (let i = 0; i < headerIdx.extras.length; i++) {
    const colIdx = headerIdx.extras[i];
    if (colIdx < 0 || i >= extraRow.length) continue;
    const wikiToks = tokenizeRules(cells[colIdx]).filter((t) =>
      NUMBER_TOKEN_RE.test(t),
    );
    const fmToks = tokenizeRules(String(extraRow[i] ?? "")).filter((t) =>
      NUMBER_TOKEN_RE.test(t),
    );
    if (wikiToks.join(",") !== fmToks.join(",")) {
      issues.push(`table:L${level}-col${i}`);
    }
  }
}

function verifyClassTableRow(cells, headerIdx, fm, tableData) {
  const level = parseSignedInt(cells[headerIdx.level]);
  if (!level || level < 1 || level > 20) return null;
  const issues = [];
  const expBab = expectedBab(level, fm.babProgression);
  if (
    headerIdx.bab >= 0 &&
    expBab != null &&
    parseSignedInt(cells[headerIdx.bab]) !== expBab
  ) {
    issues.push(`table:L${level}-bab`);
  }
  checkSaveCols(cells, headerIdx, fm, level, issues);
  checkExtraTableCols(cells, headerIdx, tableData, level, issues);
  return issues;
}

function findWikiClassTableBounds(lines) {
  const headerIdx = lines.findIndex(
    (l) =>
      /^\s*\|\|/.test(l) &&
      /Base Attack Bonus/i.test(l) &&
      /\bLevel\b/i.test(l),
  );
  if (headerIdx < 0) return null;
  let end = headerIdx + 1;
  while (end < lines.length && /^\s*\|\|/.test(lines[end])) end++;
  const start =
    headerIdx > 0 && /^\s*\*\*Table[:\s]/i.test(lines[headerIdx - 1])
      ? headerIdx - 1
      : headerIdx;
  return { start, headerIdx, end };
}

/**
 * When a class `.md` stores its progression table in `fm.classTable` JSON rather than
 * in Markdown body prose, validate every Wikidot table row numerically and strip
 * the table from prose only if every cell matches.
 */
export function applyClassTableEquivalence(proseText, fm, sliceText) {
  if (!fm?.classTable || /\|\s*Base Attack Bonus\s*\|/i.test(sliceText)) {
    return { proseText, tableIssues: [] };
  }
  const lines = String(proseText ?? "").split(/\r?\n/);
  const bounds = findWikiClassTableBounds(lines);
  if (!bounds) return { proseText, tableIssues: [] };

  let tableData;
  try {
    tableData =
      typeof fm.classTable === "string"
        ? JSON.parse(fm.classTable)
        : fm.classTable;
  } catch {
    return { proseText, tableIssues: [] };
  }

  const headers = parseWikiCells(lines[bounds.headerIdx]).map((h) =>
    h.toLowerCase(),
  );
  const headerIdx = {
    level: headers.findIndex((h) => /\blevel\b/.test(h)),
    bab: headers.findIndex((h) => /base attack bonus/.test(h)),
    fort: headers.findIndex((h) => /\bfort/.test(h)),
    ref: headers.findIndex((h) => /\bref/.test(h)),
    will: headers.findIndex((h) => /\bwill/.test(h)),
    extras: (tableData.extraHeaders ?? []).map((eh) =>
      headers.indexOf(String(eh).toLowerCase()),
    ),
  };
  if (headerIdx.level < 0) return { proseText, tableIssues: [] };

  const issues = [];
  for (let i = bounds.headerIdx + 1; i < bounds.end; i++) {
    const cells = parseWikiCells(lines[i]);
    if (cells.every((c) => /^-+$/.test(c) || c === "")) continue;
    const rowIssues = verifyClassTableRow(cells, headerIdx, fm, tableData);
    if (rowIssues) issues.push(...rowIssues);
  }
  if (issues.length > 0) return { proseText, tableIssues: issues };

  const stripped = [
    ...lines.slice(0, bounds.start),
    ...lines.slice(bounds.end),
  ];
  return { proseText: stripped.join("\n"), tableIssues: [] };
}

/** Build or return a cached Set of 4-word token n-grams across the entire archive page. */
function getPageGramSet4(parsedSource) {
  if (!parsedSource) return null;
  if (parsedSource._pageGramSet4) return parsedSource._pageGramSet4;
  const fullText = (parsedSource.lines ?? []).join("\n");
  const tokens = tokenizeRules(fullText);
  const grams = new Set();
  for (let i = 0; i + 4 <= tokens.length; i++) {
    grams.add(tokens.slice(i, i + 4).join(" "));
  }
  parsedSource._pageGramSet4 = grams;
  return grams;
}

function markGramCoverage(merged, pageGramSet4) {
  const covered = new Array(merged.length).fill(false);
  for (let i = 0; i + 4 <= merged.length; i++) {
    if (!pageGramSet4.has(merged.slice(i, i + 4).join(" "))) continue;
    for (let k = i; k < i + 4; k++) covered[k] = true;
  }
  return covered;
}

function checkBoundedUncoveredGaps(merged, covered, start, end) {
  let coveredCount = 0;
  let gap = 0;
  for (let idx = start; idx < end; idx++) {
    if (covered[idx]) {
      coveredCount++;
      gap = 0;
      continue;
    }
    if (
      NUMBER_TOKEN_RE.test(merged[idx]) ||
      NEGATION_TOKEN_RE.test(merged[idx])
    ) {
      return false;
    }
    if (++gap > 4) return false;
  }
  return coveredCount / (end - start) >= 0.9;
}

function isWindowCoveredByPage(win, pageGramSet4) {
  const { left, tokens, right } = win;
  const merged = [...left, ...tokens, ...right];
  if (merged.length < 4) return false;
  const covered = markGramCoverage(merged, pageGramSet4);
  const start = left.length;
  const end = start + tokens.length;
  if (tokens.length >= 15) {
    return checkBoundedUncoveredGaps(merged, covered, start, end);
  }
  return covered.slice(start, end).every(Boolean);
}

function windowRequiresPageCheck(win, ignoreEdgeExtra) {
  if (ignoreEdgeExtra && win.atEdge) return false;
  if (win.tokens.length >= 4) return true;
  return win.tokens.some(
    (t) => NUMBER_TOKEN_RE.test(t) || NEGATION_TOKEN_RE.test(t),
  );
}

/**
 * True when recall >= threshold, zero deletions/substitutions affected numbers or
 * negations, and every non-trivial or rule-bearing insertion window exists verbatim
 * as 4-word n-grams on the same archive page.
 */
export function hasOnlyPageBackedExtras({
  diff,
  changedNumbers,
  changedNegations,
  ignoreEdgeExtra,
  parsedSource,
  recallThreshold,
}) {
  if (diff.recall < recallThreshold || diff.hasDeletedSpecial) return false;
  if (
    changedNumbers.some((c) => !c.startsWith("+")) ||
    changedNegations.some((c) => !c.startsWith("+"))
  ) {
    return false;
  }
  const pageGrams = getPageGramSet4(parsedSource);
  if (!pageGrams?.size) return false;
  return (diff.insWindows ?? [])
    .filter((w) => windowRequiresPageCheck(w, ignoreEdgeExtra))
    .every((w) => isWindowCoveredByPage(w, pageGrams));
}
