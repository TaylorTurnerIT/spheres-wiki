/**
 * Pure token normalization, ordered diffing, and rule-change analysis for
 * per-entry Wikidot archive validation. Zero file I/O; single-core fast path.
 */
import crypto from "node:crypto";

const MAX_MYERS_EDITS = 300;
const ANCHOR_GRAM = 4;
const MAX_SAMPLES = 3;

export const NUMBER_TOKEN_RE =
  /^(?:[+-]?\d+(?:d\d+|st|nd|rd|th)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|once|twice|thrice|half)$/;
export const NEGATION_TOKEN_RE =
  /^(?:not|no|cannot|cant|never|without|unless|except|only|instead|neither|nor)$/;

const CLEAN_RULES = [
  // Wikidot and Markdown links -> display text only.
  [/\[\[\[old-[^\]|]*\|Old\s+([^\]]+)\]\]\]/gi, "$1"],
  [/\[\[\[Old\s+([^\]]+)\]\]\]/gi, "$1"],
  [/\[\[\[[^\]|]*\|([^\]]*)\]\]\]/g, "$1"],
  [/\[\[\[([^\]]*)\]\]\]/g, "$1"],
  [/\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1"],
  [/\[\*?(?:https?:\/\/|\/)[^\s\]]*\s+([^\]]*)\]/g, "$1"],
  // Standalone Markdown talent/section transclusion shortcodes (`[Talent Name]`).
  [/^\s*\[[^\]\n]+\]\s*$/gm, ""],
  // Source citation lines wrapped in superscripts, plus short inline citation tags.
  // Keep multi-word `^^**Note:** ...^^` / `^^**Clarification:** ...^^` / `^^**Errata:** ...^^` rules prose.
  [
    /\^\^\s*(?:\*\*|__)?Source:[^^\n]*\^\^|<sup>\s*(?:\*\*|__)?Source:[^<\n]*<\/sup>/gi,
    "",
  ],
  [/(\^\^|<sup>)\s*(?:\*\*|__)?\d+:(?:\*\*|__)?\s*/gi, "$1"],
  [
    /\^\^(?!\s*(?:\*\*|__)?(?:(?:Wiki\s+)?Note|Clarification|Author|Errata))[^^\n]{1,20}\^\^|<sup>[^<\n]{1,20}<\/sup>/gi,
    "",
  ],
  [/[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g, " "],
  // Glued book codes (`sphereUSoP`, `progressionSoG`) and book citations.
  [/(?<=[a-z)])(?:USoP|SoG|SoM|ACG|UP|UE|UM|UC|APG)\b/g, ""],
  [/\((?:SoP|UE|GMG|PPC:USH|MSoP\/MSoM)\)/g, ""],
  [/^\s*\*\*Addendum\s*\(\*Baron['’]s Imposing Mausoleum\*\):\*\*\s*/gim, ""],
  [/\[(?=[^\]]*[A-Z])[A-Z0-9][A-Za-z0-9:—'’ ]{0,14}\]/g, ""],
  [
    /\[(?:Apoc[:;]|SA:|SM[—-]|DRS\b|(?:\*\*|__)?Source:|Errata|Baron['’]s|Lost Champions|Arcforge Addendum|Spheres of Guile|[^\]]*\bHB(?:\s+addendum)?\b)[^\]]*\]/gi,
    "",
  ],
  // Strip Wikidot `# ` and Markdown `1. `-`9. ` ordered-list markers.
  [/^\s*(?:[1-9]\.|#)\s+/gm, ""],
  // Normalize uppercase `SP` abbreviation <-> `spell point(s)` (case-sensitive for `SP`).
  [/\bSP\b/g, "spell point"],
  [/\bspell points?\b/gi, "spell point"],
  // Wikidot footnote directives, block directives, HTML tags, URLs, color markers, and formatting punctuation.
  [/\[\[footnote\]\][\s\S]*?\[\[\/footnote\]\]/gi, ""],
  [/\[\[\/?[^\]]*\]\]/g, " "],
  [/<[^<>\n]*>/g, " "],
  [/https?:\/\/\S+/g, " "],
  [/##[a-z0-9]+\|/gi, " "],
  // Normalize standard English negative contractions before apostrophe stripping
  // so `can't` vs `cannot` and `don't` vs `do not` keep identical polarity.
  [/\bcan['’‘]t\b/gi, "cannot"],
  [/\bwon['’‘]t\b/gi, "will not"],
  [
    /\b(do|does|did|is|are|was|were|have|has|had|could|should|would|must)n['’‘]t\b/gi,
    "$1 not",
  ],
  // Strip thousands commas inside numeric values (`1,000,000` -> `1000000`).
  [/(\d),(\d{3})\b/g, "$1$2"],
  [/(\d),(\d{3})\b/g, "$1$2"],
  [/##|\*\*|\/\/|__|\^\^|@@/g, ""],
  [/['’‘`*_]/g, ""],
  // Collapse Wikidot doubled-word stutter typos and common variant spellings.
  [/\b(such as)\s+\1\b/gi, "$1"],
  [
    /\b(one|cannot|to|are|action|as|it|and|skill|of|the|potion|gizmos|against)\s+\1\b/gi,
    "$1",
  ],
  [/\bdiscernable\b/gi, "discernible"],
  [/\btargetting\b/gi, "targeting"],
  // Collapse Wikidot space between sign and digit (`Gain + 1/6th` -> `Gain +1/6th`).
  [
    /\b(gain|gains|add|adds|by|a|an|of|to|bonus|penalty|additional)\s+([+-])\s+(\d)/gi,
    "$1 $2$3",
  ],
  // Normalize Unicode minus / en-dash before standalone digits.
  [/(?<![a-zA-Z0-9])[−–](?=\d)/g, "-"],
];

const TOKEN_RE = /(?<![a-z0-9])[+-]\d+(?:d\d+)?|[a-z0-9]+/g;

const LEAK_RULES = [
  ["wikidot-link", /\[\[\[/],
  [
    "wikidot-directive",
    /\[\[(?:\/?(?:tabview|tab|collapsible|div|span|module|include|f<|f>))\b/i,
  ],
  ["wikidot-color", /##[0-9a-fA-F]{6}\|/],
  ["wikidot-table-header", /\|\|~/],
  ["raw-source-line", /^\s*(?:\*{1,2})?Source:\s+\S/im],
];

/** Short 16-hex-char SHA-256 digest for compact deterministic proof records. */
export function shortSha256(text) {
  return crypto
    .createHash("sha256")
    .update(String(text), "utf8")
    .digest("hex")
    .slice(0, 16);
}

/** Reduce Wikidot or Markdown rules prose to ordered lowercase tokens. */
export function tokenizeRules(raw) {
  let text = String(raw ?? "");
  for (const [pattern, replacement] of CLEAN_RULES) {
    text = text.replace(pattern, replacement);
  }
  const normalized = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  return normalized.match(TOKEN_RE) ?? [];
}

/** Detect raw Wikidot syntax or `*Source:*` leftovers in a Markdown body. */
export function detectRawMarkupLeaks(rawBody) {
  const text = String(rawBody ?? "");
  return LEAK_RULES.filter(([, re]) => re.test(text)).map(([code]) => code);
}

// ─── Fast bounded Myers diff ──────────────────────────────────────────────────

function pickMoveDown(v, k, d, offset) {
  if (k === -d) return true;
  if (k === d) return false;
  return v[k - 1 + offset] < v[k + 1 + offset];
}

function advanceSnake(a, b, startX, startY) {
  let x = startX;
  let y = startY;
  while (x < a.length && y < b.length && a[x] === b[y]) {
    x++;
    y++;
  }
  return x;
}

function pushDiagonalReverse(edits, a, x, y, stopX, stopY) {
  let cx = x;
  let cy = y;
  while (cx > stopX && cy > stopY) {
    edits.push({ kind: "equal", token: a[cx - 1] });
    cx--;
    cy--;
  }
  return [cx, cy];
}

function backtrackMyers(trace, a, b) {
  let x = a.length;
  let y = b.length;
  const edits = [];
  for (let d = trace.length - 1; d > 0; d--) {
    const v = trace[d];
    const k = x - y;
    const prevK = pickMoveDown(v, k, d, d) ? k + 1 : k - 1;
    const prevX = v[prevK + d];
    const prevY = prevX - prevK;
    [x, y] = pushDiagonalReverse(edits, a, x, y, prevX, prevY);
    if (x === prevX) {
      edits.push({ kind: "ins", token: b[y - 1] });
      y--;
    } else {
      edits.push({ kind: "del", token: a[x - 1] });
      x--;
    }
  }
  pushDiagonalReverse(edits, a, x, y, 0, 0);
  edits.reverse();
  return edits;
}

function groupEdits(edits) {
  const hunks = [];
  for (const { kind, token } of edits) {
    const prev = hunks.at(-1);
    if (prev && prev.kind === kind) prev.tokens.push(token);
    else hunks.push({ kind, tokens: [token] });
  }
  return hunks;
}

function myersStep(a, b, v, d, offset) {
  for (let k = -d; k <= d; k += 2) {
    const startX = pickMoveDown(v, k, d, offset)
      ? v[k + 1 + offset]
      : v[k - 1 + offset] + 1;
    const x = advanceSnake(a, b, startX, startX - k);
    v[k + offset] = x;
    if (x >= a.length && x - k >= b.length) return true;
  }
  return false;
}

function myersDiff(a, b, maxD = MAX_MYERS_EDITS) {
  if (Math.abs(a.length - b.length) > maxD) return null;
  const limit = Math.min(maxD, a.length + b.length);
  const offset = limit + 1;
  const v = new Int32Array(2 * offset + 1);
  const trace = [];
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice(offset - d, offset + d + 1));
    if (myersStep(a, b, v, d, offset)) {
      return groupEdits(backtrackMyers(trace, a, b));
    }
  }
  return null;
}

function buildGramSet(tokens, size) {
  const grams = new Set();
  for (let i = 0; i + size <= tokens.length; i++) {
    grams.add(tokens.slice(i, i + size).join(" "));
  }
  return grams;
}

function markMatchedByGrams(tokens, gramSet, size) {
  const matched = tokens.map(() => false);
  if (size < 2) return matched;
  for (let i = 0; i + size <= tokens.length; i++) {
    if (gramSet.has(tokens.slice(i, i + size).join(" "))) {
      matched.fill(true, i, i + size);
    }
  }
  return matched;
}

/** Linear-time ordered fallback when edit distance exceeds `MAX_MYERS_EDITS`. */
function fallbackGramDiff(a, b) {
  const size = Math.min(ANCHOR_GRAM, a.length, b.length);
  const aMatched = markMatchedByGrams(a, buildGramSet(b, size), size);
  const bMatched = markMatchedByGrams(b, buildGramSet(a, size), size);
  const edits = [];
  for (let i = 0; i < a.length; i++) {
    edits.push({ kind: aMatched[i] ? "equal" : "del", token: a[i] });
  }
  for (let i = 0; i < b.length; i++) {
    if (!bMatched[i]) edits.push({ kind: "ins", token: b[i] });
  }
  return groupEdits(edits);
}

/** Compare two ordered token arrays into grouped equal/del/ins hunks. */
function diffTokens(sourceTokens, targetTokens) {
  if (
    sourceTokens.length === targetTokens.length &&
    sourceTokens.every((t, i) => t === targetTokens[i])
  ) {
    return {
      hunks:
        sourceTokens.length > 0
          ? [{ kind: "equal", tokens: sourceTokens }]
          : [],
      isFallback: false,
    };
  }
  const exact = myersDiff(sourceTokens, targetTokens);
  if (exact) return { hunks: exact, isFallback: false };
  return {
    hunks: fallbackGramDiff(sourceTokens, targetTokens),
    isFallback: true,
  };
}

// ─── Diff analysis ────────────────────────────────────────────────────────────

function collectSpecialDiffs(delTokens, insTokens, re, out) {
  const delSet = delTokens.filter((t) => re.test(t));
  const insSet = insTokens.filter((t) => re.test(t));
  const maxPairs = Math.max(delSet.length, insSet.length);
  for (let i = 0; i < maxPairs; i++) {
    const left = delSet[i];
    const right = insSet[i];
    if (left && right && left !== right) out.push(`${left} -> ${right}`);
    else if (left && !right) out.push(`-${left}`);
    else if (!left && right) out.push(`+${right}`);
  }
}

function pushSample(samples, tokens) {
  if (samples.length >= MAX_SAMPLES || tokens.length === 0) return;
  const excerpt = tokens.slice(0, 10).join(" ");
  samples.push(tokens.length > 10 ? `${excerpt} ...` : excerpt);
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function recordSpecialPair(state, delTokens, insTokens) {
  collectSpecialDiffs(
    delTokens,
    insTokens,
    NUMBER_TOKEN_RE,
    state.changedNumbers,
  );
  collectSpecialDiffs(
    delTokens,
    insTokens,
    NEGATION_TOKEN_RE,
    state.changedNegations,
  );
}

function hasSpecialToken(tokens) {
  return tokens.some(
    (tok) => NUMBER_TOKEN_RE.test(tok) || NEGATION_TOKEN_RE.test(tok),
  );
}

function recordHunk(state, hunk, ignoreSpecial, prev, next, atEdge) {
  if (hunk.kind === "del") {
    state.missingWords += hunk.tokens.length;
    pushSample(state.missingSamples, hunk.tokens);
    recordSpecialPair(state, hunk.tokens, []);
    if (hasSpecialToken(hunk.tokens)) state.hasDeletedSpecial = true;
    return;
  }
  state.extraWords += hunk.tokens.length;
  pushSample(state.extraSamples, hunk.tokens);
  if (!ignoreSpecial) recordSpecialPair(state, [], hunk.tokens);
  state.insWindows.push({
    tokens: hunk.tokens,
    left: prev?.kind === "equal" ? prev.tokens.slice(-3) : [],
    right: next?.kind === "equal" ? next.tokens.slice(0, 3) : [],
    atEdge,
  });
}

function recordReplacedHunk(state, delTokens, insTokens, prev, next) {
  state.missingWords += delTokens.length;
  state.extraWords += insTokens.length;
  pushSample(state.missingSamples, delTokens);
  pushSample(state.extraSamples, insTokens);
  recordSpecialPair(state, delTokens, insTokens);
  if (hasSpecialToken(delTokens)) {
    state.hasDeletedSpecial = true;
  }
  state.insWindows.push({
    tokens: insTokens,
    left: prev?.kind === "equal" ? prev.tokens.slice(-3) : [],
    right: next?.kind === "equal" ? next.tokens.slice(0, 3) : [],
    atEdge: false,
  });
}

function applyReplacementOrSingleHunk(
  hunks,
  i,
  state,
  ignoreEdgeExtra,
  isFallback,
) {
  const hunk = hunks[i];
  if (hunk.kind === "equal") {
    state.matched += hunk.tokens.length;
    return 0;
  }
  const next = hunks[i + 1];
  if (hunk.kind === "del" && next?.kind === "ins") {
    recordReplacedHunk(
      state,
      hunk.tokens,
      next.tokens,
      hunks[i - 1],
      hunks[i + 2],
    );
    return 1;
  }
  const atEdge = !isFallback && (i === 0 || i === hunks.length - 1);
  recordHunk(
    state,
    hunk,
    hunk.kind === "ins" && ignoreEdgeExtra && atEdge,
    hunks[i - 1],
    next,
    atEdge,
  );
  return 0;
}

/**
 * Analyze ordered token differences between source rules and repo entry text.
 */
export function analyzeTokenDiff(
  sourceTokens,
  targetTokens,
  { ignoreEdgeExtra = false } = {},
) {
  const { hunks, isFallback } = diffTokens(sourceTokens, targetTokens);
  const state = {
    matched: 0,
    missingWords: 0,
    extraWords: 0,
    missingSamples: [],
    extraSamples: [],
    changedNumbers: [],
    changedNegations: [],
    hasDeletedSpecial: false,
    insWindows: [],
  };

  for (let i = 0; i < hunks.length; i++) {
    i += applyReplacementOrSingleHunk(
      hunks,
      i,
      state,
      ignoreEdgeExtra,
      isFallback,
    );
  }

  const sourceCount = sourceTokens.length;
  const targetCount = targetTokens.length;
  return {
    sourceWords: sourceCount,
    entryWords: targetCount,
    matchedWords: state.matched,
    missingWords: state.missingWords,
    extraWords: state.extraWords,
    recall: sourceCount > 0 ? round4(state.matched / sourceCount) : 1,
    precision:
      targetCount > 0 ? Math.min(1, round4(state.matched / targetCount)) : 1,
    missingSamples: state.missingSamples,
    extraSamples: state.extraSamples,
    changedNumbers: [...new Set(state.changedNumbers)].slice(0, 8),
    changedNegations: [...new Set(state.changedNegations)].slice(0, 8),
    hasDeletedSpecial: state.hasDeletedSpecial,
    insWindows: state.insWindows,
  };
}
