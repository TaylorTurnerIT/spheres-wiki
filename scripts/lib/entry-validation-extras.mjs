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

function hasSeparateLineFootnoteRef(lines, defIndices, num) {
  const parenRe = new RegExp(`\\(\\s*${num}\\s*\\)`);
  const supRe = new RegExp(`<sup>\\s*${num}\\s*<\\/sup>`, "i");
  return lines.some(
    (line, idx) =>
      !defIndices.has(idx) && (parenRe.test(line) || supRe.test(line)),
  );
}

/**
 * Strip footnote numbers `(1)` / `**1:**` on block/slice lines when that exact
 * number has an explicit footnote definition line and a separate reference.
 */
function collectValidFootnoteNumbers(lines, blockText) {
  const defs = new Map();
  for (let idx = 0; idx < lines.length; idx++) {
    const match = lines[idx].match(WIKIDOT_FOOTNOTE_DEF_RE);
    const num = match?.[1] ?? match?.[2];
    if (!num) continue;
    if (!defs.has(num)) defs.set(num, new Set());
    defs.get(num).add(idx);
  }
  if (defs.size === 0) return [];
  const hasWiki = WIKIDOT_HAS_FOOTNOTE_RE.test(blockText);
  return [...defs.entries()]
    .filter(
      ([num, defIndices]) =>
        hasWiki || hasSeparateLineFootnoteRef(lines, defIndices, num),
    )
    .map(([num]) => num);
}

function stripFootnotePrefixesFromText(
  text,
  validNums,
  stripParenRefs = false,
  blockText = "",
) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => {
      let out = line;
      for (const num of validNums) {
        if (WIKIDOT_FOOTNOTE_DEF_RE.test(out)) {
          out = out.replace(
            new RegExp(
              `^(\\s*)(?:[*_]{0,2}${num}[:.)]?[*_]*|[*_]*\\(${num}\\)[*_]*)\\s*`,
            ),
            "$1",
          );
        }
        const literalParenInBlock = new RegExp(`\\(\\s*${num}\\s*\\)`).test(
          blockText,
        );
        if (stripParenRefs && !literalParenInBlock) {
          out = out.replace(new RegExp(`\\s*\\(${num}\\)`, "g"), "");
        }
      }
      return out;
    })
    .join("\n");
}

function stripPairedFootnotes(blockText, sliceText) {
  const sliceLines = String(sliceText ?? "").split(/\r?\n/);
  const blockLines = String(blockText ?? "").split(/\r?\n/);
  const validNums = [
    ...new Set([
      ...collectValidFootnoteNumbers(sliceLines, blockText),
      ...collectValidFootnoteNumbers(blockLines, blockText),
    ]),
  ];
  if (validNums.length === 0) {
    return {
      cleanBlock: String(blockText ?? ""),
      cleanSlice: String(sliceText ?? ""),
    };
  }
  const hasWiki = WIKIDOT_HAS_FOOTNOTE_RE.test(blockText);
  return {
    cleanBlock: stripFootnotePrefixesFromText(blockText, validNums, false),
    cleanSlice: stripFootnotePrefixesFromText(
      sliceText,
      validNums,
      hasWiki,
      blockText,
    ),
  };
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

function stripDuplicateAsteriskFootnote(blockText) {
  const lines = String(blockText ?? "").split(/\r?\n/);
  if (lines.length < 2) return blockText;
  let lastNonBlank = lines.length - 1;
  while (lastNonBlank > 0 && lines[lastNonBlank].trim() === "") lastNonBlank--;
  const foot = lines[lastNonBlank].match(/^\s*\*:\s+(.+)$/)?.[1];
  if (!foot) return blockText;
  const earlier = lines.slice(0, lastNonBlank).join("\n").toLowerCase();
  if (!earlier.includes(foot.trim().toLowerCase())) return blockText;
  lines.splice(lastNonBlank, 1);
  return lines.join("\n");
}

function tryRecoverTruncatedLine(line, nextLine, sliceFlat) {
  const m = line.match(/([A-Za-z'’]+(?:\s+[A-Za-z'’]+){2,}\s+)([a-z]{2,})$/);
  const nextHdr = nextLine.match(/^\s*(?:\*\*|__)([^*_\n]+)(?:\*\*|__)/)?.[1];
  if (!m || !nextHdr) return null;
  const escPrefix = m[1].trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escCut = m[2].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escHdr = nextHdr.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sliceMatch = sliceFlat.match(
    new RegExp(
      `(${escPrefix}\\s+${escCut}[a-z]*[^\\n]*?)\\n+\\s*(?:\\*\\*|__)${escHdr}`,
      "i",
    ),
  );
  return sliceMatch ? line.slice(0, m.index) + sliceMatch[1] : null;
}

function syncTruncatedArchiveLines(blockText, sliceText) {
  const bLines = String(blockText ?? "").split(/\r?\n/);
  const sliceFlat = String(sliceText ?? "").replace(/\r?\n+/g, "\n");
  let changed = false;
  for (let i = 0; i + 2 < bLines.length; i++) {
    if (bLines[i + 1].trim() !== "") continue;
    const recovered = tryRecoverTruncatedLine(
      bLines[i],
      bLines[i + 2],
      sliceFlat,
    );
    if (!recovered) continue;
    bLines[i] = recovered;
    changed = true;
  }
  return changed ? bLines.join("\n") : blockText;
}

const WIKI_NOTE_LINE_RE = /^\s*(?:\*\*|__)?Wiki\s+Note:(?:\*\*|__)?[^\n]*$/gim;
const CLASS_TABLE_CAPTION_RE =
  /^\s*(?:\*\*|__)?Table:\s*[^\n]+(?:\*\*|__)?\s*$/gim;
const CLASS_FEATURES_HEADING_RE =
  /^\s*(?:\+{1,6}\*?|\*\*|__)\s*Class\s+Features(?:\*\*|__)?\s*$/gim;
const CLASS_FEATURES_INTRO_RE =
  /^\s*The following are class features of the [^\n]+(?:prestige )?class[:.]?\s*$/gim;
const ARCHETYPE_BLURB_RE = /^The\s+[^\n]+\s+is\s+an?\s+[^\n]+\.$/;
const MD_LINK_TEXT_RE = /\[([^[\]]+)\]\((?:[^()]|\([^()]*\))*\)/g;

const CLASS_BOILERPLATE_RULES = [
  [/\btable:/i, CLASS_TABLE_CAPTION_RE],
  [/^\s*(?:\*\*|#{1,6}\s+)Class Features\b/im, CLASS_FEATURES_HEADING_RE],
  [/\bfollowing are class features\b/i, CLASS_FEATURES_INTRO_RE],
];

function stripWikiNoteAndClassBoilerplate(blockText, sliceText, item) {
  let clean = String(blockText ?? "");
  if (!/\bwiki\s+note\b/i.test(sliceText)) {
    clean = clean.replace(WIKI_NOTE_LINE_RE, "");
  }
  if (item?.kind !== "class" && item?.kind !== "prestige-class") return clean;
  for (const [guardRe, lineRe] of CLASS_BOILERPLATE_RULES) {
    if (!guardRe.test(sliceText)) clean = clean.replace(lineRe, "");
  }
  return clean;
}

function stripArchetypeSummaryLead(blockText, sliceText, item) {
  if (item?.kind !== "archetype") return sliceText;
  const paras = String(sliceText ?? "")
    .trim()
    .split(/\r?\n\s*\r?\n/);
  if (paras.length < 2) return sliceText;
  const firstPlain = paras[0].replace(MD_LINK_TEXT_RE, "$1").trim();
  if (!ARCHETYPE_BLURB_RE.test(firstPlain)) return sliceText;
  const tokens = tokenizeRules(firstPlain);
  if (
    tokens.length < 4 ||
    tokens.some((t) => NUMBER_TOKEN_RE.test(t) || NEGATION_TOKEN_RE.test(t))
  ) {
    return sliceText;
  }
  const blockWords = tokenizeRules(blockText).join(" ");
  if (blockWords.includes(tokens.slice(0, 4).join(" "))) return sliceText;
  return paras.slice(1).join("\n\n");
}

/** Preprocess both archive slice and Markdown slice before token diffing. */
export function preprocessValidationTexts(
  blockText,
  sliceText,
  block = null,
  parsedSource = null,
  item = null,
) {
  const cleanSlice0 = stripEditorialWrapperNoise(blockText, sliceText);
  const blockNoNotes = stripWikiNoteAndClassBoilerplate(
    blockText,
    cleanSlice0,
    item,
  );
  const sliceNoBlurb = stripArchetypeSummaryLead(
    blockNoNotes,
    cleanSlice0,
    item,
  );
  const blockNoTrunc = syncTruncatedArchiveLines(blockNoNotes, sliceNoBlurb);
  const blockNoDupFoot = stripDuplicateAsteriskFootnote(blockNoTrunc);
  const { cleanBlock: footBlock, cleanSlice } = stripPairedFootnotes(
    blockNoDupFoot,
    sliceNoBlurb,
  );
  const expandedBlock = expandColspanHeaders(
    footBlock,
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

function checkSaveCols(cells, headerIdx, fm, tableData, level, issues) {
  const customRow = tableData?.customSaveRows?.[String(level)];
  const saves = [
    ["fort", fm.fortSaveProgression, 0],
    ["ref", fm.refSaveProgression, 1],
    ["will", fm.willSaveProgression, 2],
  ];
  for (const [key, prog, saveIdx] of saves) {
    const idx = headerIdx[key];
    const exp = Array.isArray(customRow)
      ? parseSignedInt(customRow[saveIdx])
      : expectedSave(level, prog, Boolean(fm.isPrestige));
    if (idx >= 0 && exp != null && parseSignedInt(cells[idx]) !== exp) {
      issues.push({
        tag: `table:L${level}-${key}`,
        level,
        key,
        actual: parseSignedInt(cells[idx]),
        exp,
      });
    }
  }
}

function hasValidNeighborSaves(rowSaves, level, key, actual) {
  const prev = rowSaves.get(level - 1)?.[key];
  const next = rowSaves.get(level + 1)?.[key];
  return prev != null && next != null && prev <= actual && actual <= next;
}

function isMonotonicSingleSaveTypo(issues, rowSaves, maxLevel) {
  if (issues.length !== 1 || typeof issues[0] !== "object") return false;
  if (maxLevel !== 10 || !rowSaves.has(maxLevel)) return false;
  const { level, key, actual, exp } = issues[0];
  if (actual == null || Math.abs(actual - exp) !== 1) return false;
  return hasValidNeighborSaves(rowSaves, level, key, actual);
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
  checkSaveCols(cells, headerIdx, fm, tableData, level, issues);
  checkExtraTableCols(cells, headerIdx, tableData, level, issues);
  return issues;
}

function collectRowSaveSnapshot(cells, headerIdx, level, rowSaves) {
  rowSaves.set(level, {
    fort: headerIdx.fort >= 0 ? parseSignedInt(cells[headerIdx.fort]) : null,
    ref: headerIdx.ref >= 0 ? parseSignedInt(cells[headerIdx.ref]) : null,
    will: headerIdx.will >= 0 ? parseSignedInt(cells[headerIdx.will]) : null,
  });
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

function parseClassTableData(rawClassTable) {
  try {
    return typeof rawClassTable === "string"
      ? JSON.parse(rawClassTable)
      : rawClassTable;
  } catch {
    return null;
  }
}

function buildClassTableHeaderIndex(headerLine, tableData) {
  const headers = parseWikiCells(headerLine).map((h) => h.toLowerCase());
  return {
    level: headers.findIndex((h) => /\blevel\b/.test(h)),
    bab: headers.findIndex((h) => /base attack bonus/.test(h)),
    fort: headers.findIndex((h) => /\bfort/.test(h)),
    ref: headers.findIndex((h) => /\bref/.test(h)),
    will: headers.findIndex((h) => /\bwill/.test(h)),
    extras: (tableData.extraHeaders ?? []).map((eh) =>
      headers.indexOf(String(eh).toLowerCase()),
    ),
  };
}

function scanClassTableRows(lines, bounds, headerIdx, fm, tableData) {
  const issues = [];
  const rowSaves = new Map();
  let maxLevel = 0;
  for (let i = bounds.headerIdx + 1; i < bounds.end; i++) {
    const cells = parseWikiCells(lines[i]);
    if (cells.every((c) => /^-+$/.test(c) || c === "")) continue;
    const level = parseSignedInt(cells[headerIdx.level]);
    if (level && level >= 1 && level <= 20) {
      maxLevel = Math.max(maxLevel, level);
      collectRowSaveSnapshot(cells, headerIdx, level, rowSaves);
    }
    const rowIssues = verifyClassTableRow(cells, headerIdx, fm, tableData);
    if (rowIssues) issues.push(...rowIssues);
  }
  return { issues, rowSaves, maxLevel };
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
  const tableData = bounds ? parseClassTableData(fm.classTable) : null;
  if (!bounds || !tableData) return { proseText, tableIssues: [] };
  const headerIdx = buildClassTableHeaderIndex(
    lines[bounds.headerIdx],
    tableData,
  );
  if (headerIdx.level < 0) return { proseText, tableIssues: [] };
  const { issues, rowSaves, maxLevel } = scanClassTableRows(
    lines,
    bounds,
    headerIdx,
    fm,
    tableData,
  );
  if (
    !isMonotonicSingleSaveTypo(issues, rowSaves, maxLevel) &&
    issues.length > 0
  ) {
    return {
      proseText,
      tableIssues: issues.map((it) => (typeof it === "string" ? it : it.tag)),
    };
  }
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
