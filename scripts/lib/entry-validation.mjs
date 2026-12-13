/**
 * Per-entry Wikidot archive comparison and proof record builder.
 * Pure functions over parsed archive pages and raw Markdown file contents.
 */
import { parse as parseYaml } from "yaml";
import {
  analyzeTokenDiff,
  detectRawMarkupLeaks,
  NEGATION_TOKEN_RE,
  NUMBER_TOKEN_RE,
  shortSha256,
  tokenizeRules,
} from "./entry-validation-diff.mjs";
import {
  findSourceBlocks,
  normalizeText,
  ownText,
  titleKeys,
  toEvidenceDocument,
} from "./inventory-evidence.mjs";
import {
  checkStructuredTradition,
  holdsClassStat,
  holdsTradition,
} from "./inventory-structured.mjs";

export const RECALL_THRESHOLD = 0.95;
export const PRECISION_THRESHOLD = 0.9;
const MIN_EXTRA_FOR_MISMATCH = 5;

const FM_RULE_FIELDS = [
  "name",
  "prerequisites",
  "requires",
  "price",
  "aura",
  "casterLevel",
  "slot",
  "weight",
  "scaling",
  "constructionRequirements",
  "cost",
  "hitDie",
  "alignment",
  "startingWealth",
  "skillRanks",
  "classSkills",
  "babProgression",
  "fortSaveProgression",
  "refSaveProgression",
  "willSaveProgression",
  "casterTier",
  "cam",
  "drawbacks",
  "boons",
  "spheres",
  "associatedSphere",
  "grants",
  "choices",
  "bonusSpellPoints",
  "bonusTalent",
  "incompatible",
  "replaces",
  "alters",
  "level",
  "tier",
  "tags",
];

const SOURCE_LINE_RE =
  /^\s*(?:\*{1,2}|__|\/\/|\^\^)?\s*(?:\*{1,2}|__)?Source\s*:/i;
const PREREQ_LINE_RE = /^\s*(?:\*{1,2}|__)?Prerequisites?\s*[:*]/im;
const ITEM_STAT_LINE_RE =
  /^\s*(?:\*{1,2}|__)?(?:Price|Aura|CL|Caster Level|Slot|Weight|Cost|Requirements|Construction Requirements)\b/im;
const CLASS_META_LINE_RE =
  /^\s*(?:\*{1,2}|__)?(?:Alignment|Hit Die|Hit Dice|Starting Wealth|Class Skills|Skill Ranks per Level)\s*[:*]/im;
const TRADITION_META_LINE_RE =
  /^\s*(?:\*{1,2}|__)?(?:Associated Spheres?|Feat|Bonus Talents?|Bonus Spell Points?|Incompatible)\s*[:*]/im;
const NOTE_SUP_LINE_RE =
  /^\s*\^\^\s*(?:\*{1,2}|__)?(?:(?:Wiki\s+)?Note|Clarification|Author'?s? Note|\d+:)/i;
const CHROME_NOISE_RE =
  /^\s*(?:\[\[.*\]\]|-{4,}|(?:\*\*|__)?Source:.*|\$\d+(?:\.\d\d)?|\^\^[^^\n]{1,20}\^\^)\s*$/i;
const WIKIDOT_HEADING_RE = /^\s*(?:\+{1,6}\*?\s|##[a-z0-9]+\|.+##\s*$)/i;
const WIKIDOT_BOLD_TITLE_RE = /^\s*(?:\*\*|__)([^*\n_]{2,90}?)(?:\*\*|__)/;
const WIKIDOT_POINTER_RE =
  /\bSee \[\[\[[^\]]*\]\]\] for more information[^.\n]*\./g;
const WIKIDOT_HEADER_ROW_RE = /^\s*(?:\|\|+~[^|]*)+\|\|\s*$/;
const WIKIDOT_MERGED_CELL_RE = /^\s*\|\|.*\|\|\|\|~/;
const PAGE_ROOT_KINDS = new Set([
  "archetype",
  "class",
  "prestige-class",
  "sphere",
]);
const STRUCTURED_STAT_NAME_RE =
  /^(?:hit (?:die|dice)|skill (?:ranks|points))\b/i;

const MD_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const MD_BOLD_LEAD_RE = /^\s*([-*+]\s+)?\*\*([^*\n]{2,90}?)\*\*(.*)$/;
const MD_ROW_RE = /^\s*\|(.+)\|\s*$/;
const MD_ROW_SEP_RE = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/;
const MD_BULLET_RE = /^\s*[-*+]\s+(.+)$/;

const META_LABEL_TOKENS = new Set([
  "prerequisite",
  "prerequisites",
  "price",
  "aura",
  "cl",
  "caster",
  "level",
  "slot",
  "weight",
  "cost",
  "requirements",
  "construction",
  "alignment",
  "hit",
  "die",
  "dice",
  "starting",
  "wealth",
  "class",
  "skills",
  "skill",
  "ranks",
  "per",
  "associated",
  "sphere",
  "spheres",
  "feat",
  "bonus",
  "talent",
  "talents",
  "spell",
  "point",
  "points",
  "incompatible",
]);

function parseYamlSafe(rawYaml) {
  try {
    return parseYaml(rawYaml) ?? {};
  } catch {
    return {};
  }
}

function flattenValue(value) {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(flattenValue).join(" ");
  if (typeof value === "object") {
    return Object.values(value).map(flattenValue).join(" ");
  }
  return String(value);
}

function buildGramIndex(tokens, size = 4) {
  const index = new Map();
  for (let i = 0; i + size <= tokens.length; i++) {
    const gram = tokens.slice(i, i + size).join(" ");
    const list = index.get(gram);
    if (list) list.push(i);
    else index.set(gram, [i]);
  }
  return index;
}

/** Split a repo Markdown file into cached YAML frontmatter, body, anchors, and tokens. */
export function parseMarkdownEntry(rawMarkdown) {
  const raw = String(rawMarkdown ?? "");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const fm = match ? parseYamlSafe(match[1]) : {};
  const body = match ? match[2] : raw;
  const fmParts = FM_RULE_FIELDS.map((key) => flattenValue(fm[key])).filter(
    Boolean,
  );
  if (fm.hitDie != null) fmParts.push(`d${fm.hitDie}`);
  if (Array.isArray(fm.spheres) && fm.spheres.includes("universal")) {
    fmParts.push("see text any");
  }
  let mdIndex = null;
  let bodyTokens = null;
  let gramIndex4 = null;
  let evidenceDoc = null;
  return {
    frontmatter: fm,
    body,
    frontmatterTokens: tokenizeRules(fmParts.join(" ")),
    raw,
    entryHash: shortSha256(raw),
    leaks: detectRawMarkupLeaks(body),
    getMdIndex() {
      mdIndex ??= buildMarkdownIndex(body);
      return mdIndex;
    },
    getBodyTokens() {
      bodyTokens ??= tokenizeRules(body);
      return bodyTokens;
    },
    getGramIndex4() {
      gramIndex4 ??= buildGramIndex(this.getBodyTokens(), 4);
      return gramIndex4;
    },
    getEvidenceDoc(relRepo) {
      evidenceDoc ??= toEvidenceDocument(relRepo, raw);
      return evidenceDoc;
    },
  };
}

function stripLeadingTitle(body, item, fm) {
  const lines = body.split(/\r?\n/);
  const firstIdx = lines.findIndex((line) => line.trim() !== "");
  if (firstIdx < 0) return body;
  const heading = lines[firstIdx].trim().match(MD_HEADING_RE)?.[2];
  if (!heading) return body;
  const wanted = new Set([
    ...titleKeys(item.name ?? item.id),
    ...(fm.name ? titleKeys(fm.name) : []),
  ]);
  if (!titleKeys(heading).some((key) => wanted.has(key))) return body;
  return lines.slice(firstIdx + 1).join("\n");
}

// ─── Shared-file Markdown slicing ─────────────────────────────────────────────

function classifyMdBold(line) {
  const bold = line.match(MD_BOLD_LEAD_RE);
  if (!bold) return null;
  const listItem = Boolean(bold[1]);
  const title = bold[2];
  const rest = bold[3] ?? "";
  const isInline =
    listItem || Boolean(rest.trim()) || title.trim().endsWith(":");
  return { kind: "bold", level: isInline ? 8 : 7, listItem, title, rest };
}

function classifyMdRow(line) {
  if (!MD_ROW_RE.test(line) || MD_ROW_SEP_RE.test(line)) return null;
  const first = line
    .split("|")
    .map((cell) => cell.trim())
    .find(Boolean);
  return first ? { kind: "row", level: 9, title: first } : null;
}

function classifyMdLine(line) {
  const heading = line.match(MD_HEADING_RE);
  if (heading) {
    return { kind: "heading", level: heading[1].length, title: heading[2] };
  }
  const bold = classifyMdBold(line);
  if (bold) return bold;
  const row = classifyMdRow(line);
  if (row) return row;
  const bullet = line.match(MD_BULLET_RE);
  return bullet ? { kind: "bullet", level: 10, title: bullet[1] } : null;
}

function parseMarkdownAnchors(body) {
  const lines = body.split(/\r?\n/);
  const anchors = [];
  for (let i = 0; i < lines.length; i++) {
    const found = classifyMdLine(lines[i]);
    if (!found) continue;
    anchors.push({ ...found, line: i, keys: titleKeys(found.title) });
  }
  return { lines, anchors };
}

function mdBlockEnd(parsed, pos) {
  const anchor = parsed.anchors[pos];
  if (anchor.kind === "row" || anchor.kind === "bullet") return anchor.line + 1;
  const next = parsed.anchors.find(
    (other, idx) => idx > pos && other.level <= anchor.level,
  );
  const limit = next?.line ?? parsed.lines.length;
  if (anchor.kind === "bold" && anchor.listItem) {
    for (let i = anchor.line + 1; i < limit; i++) {
      if (parsed.lines[i].trim() === "") return i;
    }
  }
  return limit;
}

function sliceMdAnchor(parsed, pos) {
  const anchor = parsed.anchors[pos];
  if (anchor.kind === "row" || anchor.kind === "bullet") {
    return parsed.lines[anchor.line];
  }
  const end = mdBlockEnd(parsed, pos);
  const lead = anchor.kind === "bold" ? (anchor.rest ?? "") : "";
  const rest = parsed.lines.slice(anchor.line + 1, end);
  return [lead, ...rest].join("\n");
}

function buildMarkdownIndex(body) {
  const parsed = parseMarkdownAnchors(body);
  const byKey = new Map();
  const bullets = [];
  for (let i = 0; i < parsed.anchors.length; i++) {
    const anchor = parsed.anchors[i];
    if (anchor.kind === "bullet") {
      bullets.push({ normTitle: normalizeText(anchor.title), pos: i });
      continue;
    }
    for (const key of anchor.keys) {
      const list = byKey.get(key);
      if (list) list.push(i);
      else byKey.set(key, [i]);
    }
  }
  return { parsed, byKey, bullets };
}

function findChildAnchorsByKeys(parsed, startLine, endLine, keySet) {
  const slices = [];
  for (let i = 0; i < parsed.anchors.length; i++) {
    const anchor = parsed.anchors[i];
    if (anchor.line <= startLine) continue;
    if (anchor.line >= endLine) break;
    if (anchor.keys.some((k) => keySet.has(k))) {
      slices.push(sliceMdAnchor(parsed, i));
    }
  }
  return slices;
}

function collectAnchorPositions(byKey, wantedKeys) {
  const positions = new Set();
  for (const key of wantedKeys) {
    for (const pos of byKey.get(key) ?? []) positions.add(pos);
  }
  return [...positions];
}

function fcbPageKeySet(item, page) {
  if (item.kind !== "fcb" || !page) return null;
  const keys = new Set([
    ...titleKeys(page.title ?? ""),
    ...titleKeys(page.slug ?? ""),
  ]);
  return keys.size > 0 ? keys : null;
}

function sliceAnchorPositions(parsed, positions, pageKeys) {
  const slices = [];
  for (const pos of positions) {
    slices.push(sliceMdAnchor(parsed, pos));
    if (!pageKeys) continue;
    const anchor = parsed.anchors[pos];
    slices.push(
      ...findChildAnchorsByKeys(
        parsed,
        anchor.line,
        mdBlockEnd(parsed, pos),
        pageKeys,
      ),
    );
  }
  return slices;
}

function findMatchingMdSections(parsedEntry, item, sourceBlock, page) {
  const { parsed, byKey, bullets } = parsedEntry.getMdIndex();
  const wanted = new Set([
    ...titleKeys(item.name ?? item.id),
    ...(sourceBlock.nameKeys ?? []),
  ]);
  const positions = collectAnchorPositions(byKey, wanted);
  if (positions.length > 0) {
    return sliceAnchorPositions(parsed, positions, fcbPageKeySet(item, page));
  }
  const key = normalizeText(item.name ?? item.id);
  return bullets
    .filter((bullet) => bullet.normTitle.startsWith(key))
    .map((bullet) => sliceMdAnchor(parsed, bullet.pos));
}

function collectWindowHits(srcTokens, bodyTokens, gramSize, gramIndex4) {
  const hitSet = new Set();
  if (gramSize === 4 && gramIndex4) {
    for (let i = 0; i + 4 <= srcTokens.length; i++) {
      const gram = srcTokens.slice(i, i + 4).join(" ");
      for (const pos of gramIndex4.get(gram) ?? []) hitSet.add(pos);
    }
    return [...hitSet].sort((a, b) => a - b);
  }
  const srcGrams = new Set();
  for (let i = 0; i + gramSize <= srcTokens.length; i++) {
    srcGrams.add(srcTokens.slice(i, i + gramSize).join(" "));
  }
  for (let i = 0; i + gramSize <= bodyTokens.length; i++) {
    if (srcGrams.has(bodyTokens.slice(i, i + gramSize).join(" "))) {
      hitSet.add(i);
    }
  }
  return [...hitSet].sort((a, b) => a - b);
}

function findDensestSpan(hitIndices, maxSpan, gramSize, bodyLen) {
  let bestStart = hitIndices[0];
  let bestEnd = Math.min(bodyLen, hitIndices[0] + maxSpan);
  let bestCount = 0;
  let right = 0;
  for (let left = 0; left < hitIndices.length; left++) {
    while (
      right < hitIndices.length &&
      hitIndices[right] - hitIndices[left] <= maxSpan
    ) {
      right++;
    }
    const count = right - left;
    if (count > bestCount) {
      bestCount = count;
      bestStart = hitIndices[left];
      bestEnd = Math.min(bodyLen, hitIndices[right - 1] + gramSize);
    }
  }
  return [bestStart, bestEnd];
}

/** Find the tightest contiguous token window in `bodyTokens` matching `srcTokens`. */
function extractBestWindow(srcTokens, bodyTokens, gramIndex4 = null) {
  if (srcTokens.length === 0 || bodyTokens.length === 0) return [];
  const gramSize = Math.min(4, srcTokens.length, bodyTokens.length);
  const hitIndices = collectWindowHits(
    srcTokens,
    bodyTokens,
    gramSize,
    gramIndex4,
  );
  if (hitIndices.length === 0) return [];
  const maxSpan = Math.max(srcTokens.length * 2, srcTokens.length + 40);
  const [bestStart, bestEnd] = findDensestSpan(
    hitIndices,
    maxSpan,
    gramSize,
    bodyTokens.length,
  );
  const pad = Math.min(12, Math.ceil(srcTokens.length * 0.15));
  return bodyTokens.slice(
    Math.max(0, bestStart - pad),
    Math.min(bodyTokens.length, bestEnd + pad),
  );
}

// ─── Metadata separation ──────────────────────────────────────────────────────

function hasPrereqInFm(fm) {
  return Boolean(fm.prerequisites || fm.requires);
}

function hasItemStatsInFm(fm) {
  return Boolean(
    fm.price || fm.aura || fm.casterLevel || fm.slot || fm.weight || fm.cost,
  );
}

function hasClassMetaInFm(fm) {
  return Boolean(
    fm.hitDie ||
      fm.alignment ||
      fm.startingWealth ||
      fm.skillRanks ||
      fm.classSkills,
  );
}

function hasTraditionMetaInFm(fm) {
  return Boolean(
    fm.spheres ||
      fm.associatedSphere ||
      fm.grants ||
      fm.choices ||
      fm.bonusSpellPoints ||
      fm.bonusTalent ||
      fm.incompatible,
  );
}

function activeMetadataPatterns(entryBody, fm) {
  const rules = [
    [!PREREQ_LINE_RE.test(entryBody) && hasPrereqInFm(fm), PREREQ_LINE_RE],
    [
      !ITEM_STAT_LINE_RE.test(entryBody) && hasItemStatsInFm(fm),
      ITEM_STAT_LINE_RE,
    ],
    [
      !CLASS_META_LINE_RE.test(entryBody) && hasClassMetaInFm(fm),
      CLASS_META_LINE_RE,
    ],
    [
      !TRADITION_META_LINE_RE.test(entryBody) && hasTraditionMetaInFm(fm),
      TRADITION_META_LINE_RE,
    ],
  ];
  return rules.filter(([enabled]) => enabled).map(([, re]) => re);
}

function splitSourceMetadata(blockText, entryBody, fm) {
  const movePatterns = activeMetadataPatterns(entryBody, fm);
  const proseLines = [];
  const metaLines = [];
  for (const line of String(blockText ?? "").split(/\r?\n/)) {
    if (SOURCE_LINE_RE.test(line)) continue;
    if (movePatterns.some((re) => re.test(line))) {
      metaLines.push(line);
      continue;
    }
    proseLines.push(line);
  }
  return {
    proseText: proseLines.join("\n"),
    metaText: metaLines.join("\n"),
    usedMetadataSplit: metaLines.length > 0,
  };
}

function hasSingleSelectChoice(fm) {
  return (
    Array.isArray(fm?.choices) &&
    fm.choices.some((c) => c?.max === 1 && (c.options?.length ?? 0) >= 2)
  );
}

function checkMovedMetadata(metaText, fmTokens, fm = {}) {
  const rawTokens = tokenizeRules(metaText);
  const dropChoiceOr =
    hasSingleSelectChoice(fm) && /^\s*(?:\*\*|__)?Feat\s*:/im.test(metaText);
  const contentTokens = rawTokens.filter(
    (tok) => !META_LABEL_TOKENS.has(tok) && !(dropChoiceOr && tok === "or"),
  );
  if (contentTokens.length === 0) {
    return {
      ok: true,
      exact: true,
      missingNumbers: [],
      missingNegations: [],
      missingSamples: [],
    };
  }
  const fmSet = new Set(fmTokens);
  const missing = contentTokens.filter((tok) => !fmSet.has(tok));
  const missingNumbers = missing.filter((tok) => NUMBER_TOKEN_RE.test(tok));
  const missingNegations = missing.filter((tok) => NEGATION_TOKEN_RE.test(tok));
  const recall = (contentTokens.length - missing.length) / contentTokens.length;
  return {
    ok:
      recall >= RECALL_THRESHOLD &&
      missingNumbers.length === 0 &&
      missingNegations.length === 0,
    exact: missing.length === 0,
    missingNumbers: missingNumbers.map((num) => `meta:-${num}`),
    missingNegations: missingNegations.map((neg) => `meta:-${neg}`),
    missingSamples:
      missing.length > 0 ? [`meta: ${missing.slice(0, 8).join(" ")}`] : [],
  };
}

// ─── Verdict calculation ──────────────────────────────────────────────────────

function hasBadPrecision(diff, checkPrecision) {
  return (
    checkPrecision &&
    diff.precision < PRECISION_THRESHOLD &&
    diff.extraWords >= MIN_EXTRA_FOR_MISMATCH
  );
}

function hasRuleMismatch({
  leaks,
  metaOk,
  changedNumbers,
  changedNegations,
  diff,
  checkPrecision,
}) {
  return (
    leaks.length > 0 ||
    !metaOk ||
    changedNumbers.length > 0 ||
    changedNegations.length > 0 ||
    diff.recall < RECALL_THRESHOLD ||
    hasBadPrecision(diff, checkPrecision)
  );
}

function resolveVerdict(opts) {
  if (hasRuleMismatch(opts)) return "mismatch";
  const perfect =
    opts.metaExact &&
    opts.diff.recall === 1 &&
    (!opts.checkPrecision || opts.diff.precision === 1);
  if (!perfect) return "minor-drift";
  return opts.usedMetadataSplit ? "equivalent" : "exact";
}

function evaluateAgainstSlice(opts) {
  const { block, sliceText, mode, fm, fmTokens, leaks } = opts;
  const { proseText, metaText, usedMetadataSplit } = splitSourceMetadata(
    block.text,
    sliceText,
    fm,
  );
  const srcTokens = tokenizeRules(proseText);
  const entryTokens = tokenizeRules(sliceText);
  const checkPrecision = mode === "standalone" || mode === "shared-section";
  const diff = analyzeTokenDiff(srcTokens, entryTokens, {
    ignoreEdgeExtra: !checkPrecision,
  });
  const metaCheck = usedMetadataSplit
    ? checkMovedMetadata(metaText, fmTokens, fm)
    : {
        ok: true,
        exact: true,
        missingNumbers: [],
        missingNegations: [],
        missingSamples: [],
      };
  const changedNumbers = [...diff.changedNumbers, ...metaCheck.missingNumbers];
  const changedNegations = [
    ...diff.changedNegations,
    ...metaCheck.missingNegations,
  ];
  const verdict = resolveVerdict({
    leaks,
    metaOk: metaCheck.ok,
    metaExact: metaCheck.exact,
    changedNumbers,
    changedNegations,
    diff,
    checkPrecision,
    usedMetadataSplit,
  });

  return {
    verdict,
    mode,
    sourceLine: block.line ?? null,
    sourceHash: shortSha256(srcTokens.join(" ")),
    sourceWords: diff.sourceWords,
    entryWords: diff.entryWords,
    recall: diff.recall,
    precision: checkPrecision ? diff.precision : null,
    missingWords: diff.missingWords,
    extraWords: checkPrecision ? diff.extraWords : null,
    changedNumbers,
    changedNegations,
    missingSamples: [...diff.missingSamples, ...metaCheck.missingSamples].slice(
      0,
      3,
    ),
    extraSamples: checkPrecision ? diff.extraSamples : [],
    leaks,
  };
}

const VERDICT_RANK = {
  exact: 5,
  equivalent: 4,
  "minor-drift": 3,
  mismatch: 2,
  unlocated: 1,
  missing: 0,
};

function compareCandidates(a, b) {
  const rankDiff = VERDICT_RANK[b.verdict] - VERDICT_RANK[a.verdict];
  if (rankDiff !== 0) return rankDiff;
  if (b.recall !== a.recall) return b.recall - a.recall;
  return (b.precision ?? 0) - (a.precision ?? 0);
}

// ─── Source page chrome & block expansion ─────────────────────────────────────

function hasMatchingModuleClose(lines, startIndex) {
  for (let j = startIndex + 1; j < lines.length; j++) {
    if (/\[\[\/module\]\]/i.test(lines[j])) return true;
    if (/^\s*\[\[module\b/i.test(lines[j])) return false;
  }
  return false;
}

function isSingleLineModule(line, lines, index) {
  if (/\[\[\/module\]\]/i.test(line)) return true;
  if (/^\s*\[\[module(?:\b[^\]]*\/)?\]\]\s*$/i.test(line)) return true;
  return !hasMatchingModuleClose(lines, index);
}

function stripModuleLines(lines) {
  const out = [];
  let inModule = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i < 3 && /^(?:title|parent):/i.test(line)) continue;
    if (/^\s*\[\[module\b/i.test(line)) {
      inModule = !isSingleLineModule(line, lines, i);
      continue;
    }
    if (inModule) {
      if (/\[\[\/module\]\]/i.test(line)) inModule = false;
      continue;
    }
    out.push({ line, num: i + 1 });
  }
  return out;
}

function stripSideBoxEntries(entries) {
  const out = [];
  let inBox = false;
  for (const { line, num } of entries) {
    if (/^\s*\[\[div\b[^\]]*(?:noselect|float:\s*right)/i.test(line)) {
      inBox = true;
      continue;
    }
    if (!inBox) {
      out.push({ line, num });
      continue;
    }
    const closeIdx = line.search(/\[\[\/div\]\]/i);
    if (closeIdx < 0) continue;
    inBox = false;
    const tail = line.slice(closeIdx + 8);
    if (tail.trim()) out.push({ line: tail, num });
  }
  return out;
}

function stripWikidotChrome(lines) {
  const kept = stripSideBoxEntries(stripModuleLines(lines)).filter(
    ({ line }) =>
      !/^\s*\[\[include\b/i.test(line) && !CHROME_NOISE_RE.test(line),
  );
  const first = kept.find(({ line }) => line.trim());
  return {
    text: kept.map(({ line }) => line).join("\n"),
    line: first?.num ?? 1,
  };
}

function siblingItemKeySet(page, currentItem) {
  const keys = new Set();
  for (const other of page?.items ?? []) {
    if (other === currentItem || other.id === currentItem.id) continue;
    for (const key of titleKeys(other.name ?? other.id)) keys.add(key);
  }
  return keys;
}

function isPreambleStopLine(line, siblingKeys) {
  if (WIKIDOT_HEADING_RE.test(line)) return true;
  if (siblingKeys.size === 0) return false;
  const bold = line.match(WIKIDOT_BOLD_TITLE_RE)?.[1];
  if (!bold) return false;
  return titleKeys(bold).some((key) => siblingKeys.has(key));
}

function buildPageBlock(
  lines,
  nameKeys,
  stopAtHeading,
  siblingKeys = new Set(),
) {
  const { text, line } = stripWikidotChrome(lines);
  if (!stopAtHeading) {
    const words = normalizeText(text);
    return words ? { line, nameKeys, words, title: "", text } : null;
  }
  const cleanLines = text.split("\n");
  const stopIdx = cleanLines.findIndex((ln) =>
    isPreambleStopLine(ln, siblingKeys),
  );
  const preambleText = (
    stopIdx >= 0 ? cleanLines.slice(0, stopIdx) : cleanLines
  ).join("\n");
  const words = normalizeText(preambleText);
  return words
    ? { line, nameKeys, words, title: "", text: preambleText }
    : null;
}

function isPageRootItem(page, item) {
  if (!PAGE_ROOT_KINDS.has(item.kind)) return false;
  const pageKeys = new Set([
    ...titleKeys(page.title ?? ""),
    ...titleKeys(page.slug ?? ""),
  ]);
  return titleKeys(item.name ?? item.id).some((k) => pageKeys.has(k));
}

function withoutMergedWikiHeaders(lines) {
  if (!lines.some((line) => WIKIDOT_MERGED_CELL_RE.test(line))) return lines;
  return lines.filter((line) => !WIKIDOT_HEADER_ROW_RE.test(line));
}

function hasRawSlice(parsedSource, block) {
  return (
    Boolean(parsedSource?.lines) &&
    block.line != null &&
    block.endLine != null &&
    block.anchorKind !== "row" &&
    block.anchorKind !== "bullet"
  );
}

function joinRawSlice(block, keptLines) {
  const lead = block.anchorKind === "bold" ? (block.anchorRest ?? "") : "";
  return [lead, ...withoutMergedWikiHeaders(keptLines)]
    .join("\n")
    .replace(WIKIDOT_POINTER_RE, "");
}

function notePreservingText(parsedSource, block) {
  if (!hasRawSlice(parsedSource, block)) return null;
  const rawBody = parsedSource.lines.slice(block.line, block.endLine);
  if (!rawBody.some((line) => NOTE_SUP_LINE_RE.test(line))) return null;
  const kept = rawBody.filter(
    (line) => NOTE_SUP_LINE_RE.test(line) || !CHROME_NOISE_RE.test(line),
  );
  return joinRawSlice(block, kept);
}

function isSeparatePortedSibling(other, currentItem) {
  if (other === currentItem || other.id === currentItem.id) return false;
  if (!other.repo_path || other.repo_path === currentItem.repo_path) {
    return false;
  }
  return other.status !== "missing" && other.status !== "out-of-scope";
}

function separateSiblingKeySet(page, currentItem) {
  const keys = new Set();
  for (const other of page?.items ?? []) {
    if (!isSeparatePortedSibling(other, currentItem)) continue;
    for (const key of titleKeys(other.name ?? other.id)) keys.add(key);
  }
  return keys;
}

function trimAtSiblingBold(block, siblingKeys) {
  if (siblingKeys.size === 0) return block;
  const lines = block.text.split("\n");
  const end = lines.findIndex((line) => isPreambleStopLine(line, siblingKeys));
  if (end <= 0) return block;
  const text = lines.slice(0, end).join("\n");
  return { ...block, text, words: normalizeText(text) };
}

function ruleDividerText(parsedSource, block, isSharedFile) {
  if (!isSharedFile || !hasRawSlice(parsedSource, block)) return null;
  const rawBody = parsedSource.lines.slice(block.line, block.endLine);
  const hrIdx = rawBody.findIndex((line) => /^\s*-{4,}\s*$/.test(line));
  if (hrIdx <= 0) return null;
  const kept = rawBody
    .slice(0, hrIdx)
    .filter((line) => !CHROME_NOISE_RE.test(line));
  return joinRawSlice(block, kept);
}

function pushTextVariant(out, block, text) {
  if (!text) return;
  const words = normalizeText(text);
  if (words) out.push({ ...block, text, words });
}

function pushSiblingVariants(out, block, siblingKeys) {
  const trimmed = ownText(block);
  if (trimmed !== block && trimmed.words) {
    out.push({ ...trimmed, line: block.line });
  }
  const trimmedBold = trimAtSiblingBold(block, siblingKeys);
  if (
    trimmedBold !== block &&
    trimmedBold.text !== trimmed.text &&
    trimmedBold.words
  ) {
    out.push({ ...trimmedBold, line: block.line });
  }
}

function expandBlock(
  block,
  parsedSource,
  hasSiblingFiles,
  siblingKeys,
  isSharedFile,
) {
  const out = [];
  if (block.words) out.push(block);
  pushTextVariant(out, block, notePreservingText(parsedSource, block));
  pushTextVariant(
    out,
    block,
    ruleDividerText(parsedSource, block, isSharedFile),
  );
  if (hasSiblingFiles) pushSiblingVariants(out, block, siblingKeys);
  return out;
}

function collectPageBlocks(
  parsedSource,
  page,
  item,
  isSingleItemPage,
  isSharedFile,
) {
  if (!parsedSource?.lines) return [];
  const out = [];
  const keys = titleKeys(item.name ?? item.id);
  if (isSingleItemPage && !isSharedFile) {
    const full = buildPageBlock(parsedSource.lines, keys, false);
    if (full) out.push(full);
  }
  if (isPageRootItem(page, item)) {
    const preamble = buildPageBlock(
      parsedSource.lines,
      keys,
      true,
      siblingItemKeySet(page, item),
    );
    if (preamble) out.push(preamble);
  }
  return out;
}

function blockVariants(opts) {
  const { blocks, parsedSource, page, item, hasSiblingFiles, isSharedFile } =
    opts;
  const siblingKeys = hasSiblingFiles
    ? separateSiblingKeySet(page, item)
    : new Set();
  const out = blocks.flatMap((block) =>
    expandBlock(
      block,
      parsedSource,
      hasSiblingFiles,
      siblingKeys,
      isSharedFile,
    ),
  );
  out.push(
    ...collectPageBlocks(
      parsedSource,
      page,
      item,
      opts.isSingleItemPage,
      opts.isSharedFile,
    ),
  );
  return out;
}

// ─── Structured match & candidate evaluation ──────────────────────────────────

function makeStructuredResult(block) {
  const tokens = tokenizeRules(block.text);
  return {
    verdict: "equivalent",
    mode: "structured",
    sourceLine: block.line ?? null,
    sourceHash: shortSha256(tokens.join(" ")),
    sourceWords: tokens.length,
    entryWords: 0,
    recall: 1,
    precision: 1,
    missingWords: 0,
    extraWords: 0,
    changedNumbers: [],
    changedNegations: [],
    missingSamples: [],
    extraSamples: [],
    leaks: [],
  };
}

function evaluateStructuredTradition(block, parsedEntry, item, leaks) {
  const sliceText = stripLeadingTitle(
    parsedEntry.body,
    item,
    parsedEntry.frontmatter,
  );
  const { proseText, usedStructured, ok, missingNumbers, missingSamples } =
    checkStructuredTradition(block.text, parsedEntry.frontmatter, sliceText);
  if (!usedStructured) return null;

  const cleanProse = proseText
    .split(/\r?\n/)
    .filter((line) => !SOURCE_LINE_RE.test(line))
    .join("\n");
  const srcTokens = tokenizeRules(cleanProse);
  const entryTokens = tokenizeRules(sliceText);
  const diff = analyzeTokenDiff(srcTokens, entryTokens);
  const changedNumbers = [...diff.changedNumbers, ...missingNumbers];
  const verdict = resolveVerdict({
    leaks,
    metaOk: ok,
    metaExact: ok,
    changedNumbers,
    changedNegations: diff.changedNegations,
    diff,
    checkPrecision: true,
    usedMetadataSplit: true,
  });

  return {
    verdict,
    mode: "structured",
    sourceLine: block.line ?? null,
    sourceHash: shortSha256(tokenizeRules(block.text).join(" ")),
    sourceWords: diff.sourceWords,
    entryWords: diff.entryWords,
    recall: diff.recall,
    precision: diff.precision,
    missingWords: diff.missingWords,
    extraWords: diff.extraWords,
    changedNumbers,
    changedNegations: diff.changedNegations,
    missingSamples: [...diff.missingSamples, ...missingSamples].slice(0, 3),
    extraSamples: diff.extraSamples,
    leaks,
  };
}

function bestStructuredTradition(blocks, parsedEntry, item, leaks) {
  let best = null;
  for (const block of blocks) {
    const candidate = evaluateStructuredTradition(
      block,
      parsedEntry,
      item,
      leaks,
    );
    if (candidate && (!best || compareCandidates(candidate, best) < 0)) {
      best = candidate;
    }
  }
  return best;
}

function matchesStatOrLegacyTradition(maybeStat, maybeTrad, name, blocks, doc) {
  if (maybeStat && blocks.some((b) => holdsClassStat(name, b.text, doc))) {
    return makeStructuredResult(blocks[0]);
  }
  if (maybeTrad && blocks.some((b) => holdsTradition(b.text, doc))) {
    return makeStructuredResult(blocks[0]);
  }
  return null;
}

function isTraditionCandidate(item) {
  return item.kind === "tradition" || /tradition/i.test(item.section ?? "");
}

function checkStructuredMatch(item, blocks, parsedEntry, relRepo, leaks = []) {
  const name = String(item.name ?? item.id);
  const maybeStat = STRUCTURED_STAT_NAME_RE.test(name);
  const maybeTrad = isTraditionCandidate(item);
  if (!maybeStat && !maybeTrad) return null;
  if (maybeTrad && parsedEntry.frontmatter?.cam) {
    return bestStructuredTradition(blocks, parsedEntry, item, leaks);
  }
  if (leaks.length > 0) return null;
  return matchesStatOrLegacyTradition(
    maybeStat,
    maybeTrad,
    name,
    blocks,
    parsedEntry.getEvidenceDoc(relRepo),
  );
}

function tokenOverlapScore(srcTokens, candidateTokens) {
  if (srcTokens.length === 0 || candidateTokens.length === 0) return 0;
  if (
    srcTokens.length === candidateTokens.length &&
    srcTokens.every((tok, idx) => tok === candidateTokens[idx])
  ) {
    return 2;
  }
  const lenRatio =
    Math.min(srcTokens.length, candidateTokens.length) /
    Math.max(srcTokens.length, candidateTokens.length);
  const candSet = new Set(candidateTokens);
  let hits = 0;
  for (const tok of srcTokens) {
    if (candSet.has(tok)) hits++;
  }
  return (hits / srcTokens.length) * 0.7 + lenRatio * 0.3;
}

function shortlistSections(block, sections, parsedEntry) {
  if (sections.length <= 3) return sections;
  const { proseText } = splitSourceMetadata(
    block.text,
    sections[0],
    parsedEntry.frontmatter,
  );
  const srcTokens = tokenizeRules(proseText);
  const scored = sections.map((sliceText) => ({
    sliceText,
    score: tokenOverlapScore(srcTokens, tokenizeRules(sliceText)),
  }));
  scored.sort((a, b) => b.score - a.score);
  if (scored[0].score === 2) return [scored[0].sliceText];
  return scored.slice(0, 3).map((item) => item.sliceText);
}

function evaluateSharedSections(block, sections, parsedEntry, leaks) {
  const picked = shortlistSections(block, sections, parsedEntry);
  let best = null;
  for (const sliceText of picked) {
    const candidate = evaluateAgainstSlice({
      block,
      sliceText,
      mode: "shared-section",
      fm: parsedEntry.frontmatter,
      fmTokens: parsedEntry.frontmatterTokens,
      leaks,
    });
    if (!best || compareCandidates(candidate, best) < 0) best = candidate;
    if (best.verdict === "exact") break;
  }
  return best;
}

function evaluateBlock(block, parsedEntry, item, page, isSharedFile, leaks) {
  if (!isSharedFile) {
    return evaluateAgainstSlice({
      block,
      sliceText: stripLeadingTitle(
        parsedEntry.body,
        item,
        parsedEntry.frontmatter,
      ),
      mode: "standalone",
      fm: parsedEntry.frontmatter,
      fmTokens: parsedEntry.frontmatterTokens,
      leaks,
    });
  }
  const sections = findMatchingMdSections(parsedEntry, item, block, page);
  if (sections.length > 0) {
    return evaluateSharedSections(block, sections, parsedEntry, leaks);
  }
  const windowTokens = extractBestWindow(
    tokenizeRules(block.text),
    parsedEntry.getBodyTokens(),
    parsedEntry.getGramIndex4(),
  );
  return evaluateAgainstSlice({
    block,
    sliceText: windowTokens.join(" "),
    mode: "shared-window",
    fm: parsedEntry.frontmatter,
    fmTokens: parsedEntry.frontmatterTokens,
    leaks,
  });
}

function makeEmptyResult(verdict, sourceLine = null) {
  return {
    verdict,
    mode: "none",
    sourceLine,
    sourceHash: null,
    sourceWords: 0,
    entryWords: 0,
    recall: 0,
    precision: null,
    missingWords: 0,
    extraWords: null,
    changedNumbers: [],
    changedNegations: [],
    missingSamples: [],
    extraSamples: [],
    leaks: [],
  };
}

/**
 * @typedef {{
 *   page: string,
 *   id: string,
 *   name: string,
 *   system: string,
 *   category: string,
 *   kind: string,
 *   repoPath: string | null,
 *   mode: string,
 *   sourceLine: number | null,
 *   sourceHash: string | null,
 *   entryHash: string | null,
 *   verdict: string,
 *   sourceWords: number,
 *   entryWords: number,
 *   recall: number,
 *   precision?: number,
 *   missingWords?: number,
 *   extraWords?: number,
 *   changedNumbers?: string[],
 *   changedNegations?: string[],
 *   leaks?: string[],
 *   missingSamples?: string[],
 *   extraSamples?: string[],
 *   exactOnPage?: string,
 * }} ValidationRecord
 */

/** @returns {ValidationRecord} */
function compactRecord(base, result) {
  /** @type {ValidationRecord} */
  const record = {
    page: base.page,
    id: base.id,
    name: base.name,
    system: base.system,
    category: base.category,
    kind: base.kind,
    repoPath: base.repoPath,
    mode: result.mode,
    sourceLine: result.sourceLine,
    sourceHash: result.sourceHash,
    entryHash: base.entryHash,
    verdict: result.verdict,
    sourceWords: result.sourceWords,
    entryWords: result.entryWords,
    recall: result.recall,
  };
  if (result.precision !== null) record.precision = result.precision;
  if (result.missingWords > 0) record.missingWords = result.missingWords;
  if (result.extraWords) record.extraWords = result.extraWords;
  if (result.changedNumbers.length > 0) {
    record.changedNumbers = result.changedNumbers;
  }
  if (result.changedNegations.length > 0) {
    record.changedNegations = result.changedNegations;
  }
  if (result.leaks.length > 0) record.leaks = result.leaks;
  if (result.missingSamples.length > 0) {
    record.missingSamples = result.missingSamples;
  }
  if (result.extraSamples.length > 0) record.extraSamples = result.extraSamples;
  return record;
}

function evaluateBestCandidate({
  blocks,
  parsedEntry,
  item,
  page,
  isSharedFile,
}) {
  const leaks = parsedEntry.leaks;
  const candidates = [];
  for (const block of blocks) {
    const evaluated = evaluateBlock(
      block,
      parsedEntry,
      item,
      page,
      isSharedFile,
      leaks,
    );
    candidates.push(evaluated);
    if (evaluated.verdict === "exact") return evaluated;
  }
  const structured = checkStructuredMatch(
    item,
    blocks,
    parsedEntry,
    item.repo_path,
    leaks,
  );
  if (structured) candidates.push(structured);
  candidates.sort(compareCandidates);
  return candidates[0];
}

/**
 * Validate a single inventory item against its Wikidot archive page and repo file.
 */
export function validateInventoryItem(opts) {
  const { page, item, parsedSource, rawMarkdown, isSharedFile } = opts;
  const parsedEntry =
    opts.parsedEntry ??
    (rawMarkdown != null ? parseMarkdownEntry(rawMarkdown) : null);
  const base = {
    page: page.slug,
    id: item.id,
    name: item.name ?? item.id,
    system: page.system,
    category: page.category,
    kind: item.kind ?? "other",
    repoPath: item.repo_path ?? null,
    entryHash: parsedEntry?.entryHash ?? null,
  };

  if (item.status === "missing" || !item.repo_path || !parsedEntry) {
    return compactRecord(base, makeEmptyResult("missing"));
  }

  const rawBlocks = findSourceBlocks(parsedSource, item);
  const blocks = blockVariants({
    blocks: rawBlocks,
    parsedSource,
    page,
    item,
    hasSiblingFiles: Boolean(opts.hasSiblingFiles),
    isSingleItemPage: Boolean(opts.isSingleItemPage),
    isSharedFile,
  });
  if (blocks.length === 0) {
    return compactRecord(
      base,
      makeEmptyResult("unlocated", rawBlocks[0]?.line ?? null),
    );
  }

  const best = evaluateBestCandidate({
    blocks,
    parsedEntry,
    item,
    page,
    isSharedFile,
  });
  return compactRecord(base, best);
}
