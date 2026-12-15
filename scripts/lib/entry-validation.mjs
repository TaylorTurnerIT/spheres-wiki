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
  applyClassTableEquivalence,
  filterClassRootBoilerplate,
  hasOnlyPageBackedExtras,
  isCleanReplacesAltersLine,
  preprocessValidationTexts,
  REPLACES_ALTERS_LINE_RE,
  stripDrawbackFeatBoonsLine,
  stripReplacesAltersNoise,
} from "./entry-validation-extras.mjs";
import {
  findSourceBlocks,
  itemNameKeys,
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
  "description",
];

const SOURCE_LINE_RE =
  /^\s*(?:\*{1,2}|__|\/\/|\^\^)?\s*(?:\*{1,2}|__)?Source\s*:/i;
const INLINE_SOURCE_TAIL_RE =
  /(?:\s*\^\^\s*(?:\*\*|__)?Source\s*:[^^\n]*\^\^|\s*\*\*Source:\*\*[^\n]*|\s*__Source:__[^\n]*)\s*$/i;
const PREREQ_LINE_RE =
  /^\s*(?:\*{1,2}|__)?(?:Prerequisites?|Requires)\s*[:*]/im;
const ITEM_STAT_LINE_RE =
  /^\s*(?:\*{1,2}|__)?(?:Price|Aura|CL|Caster Level|Slot|Weight|Cost|Requirements|Construction Requirements)\b/im;
const CLASS_META_FIELDS = [
  ["alignment", /^\s*(?:\*{1,2}|__)?Alignment\s*[:*]/im],
  ["hitDie", /^\s*(?:\*{1,2}|__)?Hit (?:Die|Dice)\s*[:*]/im],
  ["startingWealth", /^\s*(?:\*{1,2}|__)?Starting Wealth\s*[:*]/im],
  [
    "skillRanks",
    /^\s*(?:\*{1,2}|__)?Skills? (?:Ranks|Points) (?:per|at Each) Level\s*[:*]/im,
  ],
  ["classSkills", /^\s*(?:\*{1,2}|__)?Class Skills\s*[:*]/im],
];
const TRADITION_META_LINE_RE =
  /^\s*(?:\*{1,2}|__)?(?:Associated Spheres?|Feat|Bonus Talents?|Bonus Spell Points?|Incompatible)\s*[:*]/im;
const NOTE_SUP_LINE_RE =
  /^\s*\^\^\s*(?:\*{1,2}|__)?(?:(?:Wiki\s+)?Note|Clarification|Author'?s? Note|Errata|\d+:)/i;
const CHROME_NOISE_RE =
  /^\s*(?:\[\[.*\]\]|-{4,}|(?:\*\*|__)?Source:.*|\$\d+(?:\.\d\d)?|\^\^[^^\n]{1,20}\^\^)\s*$/i;
const WIKIDOT_HEADING_RE = /^\s*(?:\+{1,6}\*?\s|##[a-z0-9]+\|.+##\s*$)/i;
const WIKIDOT_BOLD_TITLE_RE =
  /^\s*(?:[-*+]\s+)?(?:\*\*|__)([^*\n_]{2,90}?)(?:\*\*|__)/;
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
const ROOT_SECTIONS = new Set([
  "root",
  "overview",
  "base sphere",
  "sphere overview",
]);
const STRUCTURED_STAT_NAME_RE =
  /^(?:hit (?:die|dice)|skill (?:ranks|points))\b/i;

const MD_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const MD_BOLD_ITALIC_LEAD_RE =
  /^\s*([-*+]\s+)?\*\*\*([^*\n]{2,90}?)\*\*\*(.*)$/;
const MD_BOLD_LEAD_RE = /^\s*([-*+]\s+)?\*\*([^*\n]{2,90}?)\*\*(.*)$/;
const MD_ITALIC_LEAD_RE = /^\s*([-*+]\s+)?\*([^*\s][^*\n]{0,88}?:)\*(.*)$/;
const MD_ITALIC_COLON_RE = /^\s*([-*+]\s+)?\*([^*\s][^*\n]{1,89}?)\*:(.*)$/;
const MD_ROW_RE = /^\s*\|(.+)\|\s*$/;
const MD_ROW_SEP_RE = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/;
const MD_BULLET_RE = /^\s*[-*+]\s+(.+)$/;

const META_LABEL_TOKENS = new Set([
  "prerequisite",
  "prerequisites",
  "requires",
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
  "points",
  "per",
  "at",
  "each",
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

const MD_STAT_BLOCK_CR_RE = /\(CR\s+[\d/]+\)\s*$/i;
const MD_LEAD_PATTERNS = [
  MD_BOLD_ITALIC_LEAD_RE,
  MD_BOLD_LEAD_RE,
  MD_ITALIC_LEAD_RE,
  MD_ITALIC_COLON_RE,
];

function matchFirstLeadPattern(line) {
  for (const re of MD_LEAD_PATTERNS) {
    const m = line.match(re);
    if (m) return m;
  }
  return null;
}

function classifyMdBold(line) {
  const match = matchFirstLeadPattern(line);
  if (!match) return null;
  const listItem = Boolean(match[1]);
  const title = match[2];
  const rest = match[3] ?? "";
  if (MD_STAT_BLOCK_CR_RE.test(title.trim())) {
    return { kind: "bold", level: 6, listItem, title, rest };
  }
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

const CONT_STOP_RE =
  /^\s*(?:[-*+]\s|#{1,6}\s|----|\||This (?:ability )?(?:alters|modifies|replaces)\b|At (?:\*\*)?\d+(?:st|nd|rd|th) level\b|These abilities\b)/i;

function nextNonBlankLine(lines, start, limit) {
  for (let i = start; i < limit; i++) {
    if (lines[i].trim() !== "") return i;
  }
  return -1;
}

function mdAnchorLimit(parsed, pos, maxLevel = parsed.anchors[pos].level) {
  const next = parsed.anchors.find(
    (other, idx) => idx > pos && other.level <= maxLevel,
  );
  return next?.line ?? parsed.lines.length;
}

function isContinuationParagraph(nextLine, allowUnindentedCont) {
  if (/^\s+\S/.test(nextLine)) return true;
  return allowUnindentedCont && !CONT_STOP_RE.test(nextLine);
}

function mdBlockEnd(parsed, pos, allowUnindentedCont = false) {
  const anchor = parsed.anchors[pos];
  if (anchor.kind === "row" || anchor.kind === "bullet") return anchor.line + 1;
  const limit = mdAnchorLimit(parsed, pos);
  if (anchor.kind !== "bold" || !anchor.listItem) return limit;
  for (let i = anchor.line + 1; i < limit; i++) {
    if (parsed.lines[i].trim() !== "") continue;
    const nextIdx = nextNonBlankLine(parsed.lines, i + 1, limit);
    if (nextIdx < 0) return i;
    if (!isContinuationParagraph(parsed.lines[nextIdx], allowUnindentedCont)) {
      return i;
    }
    i = nextIdx;
  }
  return limit;
}

function anchorSuffixText(title) {
  const colonIdx = String(title ?? "").indexOf(":");
  return colonIdx < 0 ? "" : title.slice(colonIdx + 1).trim();
}

function anchorRestMatches(normSuffix, anchorRest) {
  if (!anchorRest) return false;
  const normRest = normalizeText(anchorRest);
  return (
    normSuffix === normRest ||
    normSuffix.startsWith(normRest) ||
    normRest.startsWith(normSuffix)
  );
}

function mdHeadingSuffixForBlock(anchor, sourceBlock) {
  if (anchor.kind !== "heading" || !sourceBlock) return "";
  const suffix = anchorSuffixText(anchor.title);
  const normSuffix = suffix ? normalizeText(suffix) : "";
  if (!normSuffix) return "";
  const hit = sourceBlock.anchorRest
    ? anchorRestMatches(normSuffix, sourceBlock.anchorRest)
    : normalizeText(sourceBlock.text).startsWith(normSuffix);
  return hit ? suffix : "";
}

function sliceMdAnchor(
  parsed,
  pos,
  allowUnindentedCont = false,
  sourceBlock = null,
  headingScope = false,
) {
  const anchor = parsed.anchors[pos];
  if (anchor.kind === "row" || anchor.kind === "bullet") {
    return parsed.lines[anchor.line];
  }
  const end = headingScope
    ? mdAnchorLimit(parsed, pos, 6)
    : mdBlockEnd(parsed, pos, allowUnindentedCont);
  const lead =
    anchor.kind === "bold"
      ? (anchor.rest ?? "")
      : mdHeadingSuffixForBlock(anchor, sourceBlock);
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

function fcbClassMatchKeys(item) {
  if (item.kind !== "fcb") return [];
  const cls = String(item.name ?? "").match(/^.+?\s*\(([^)]+)\)$/)?.[1];
  return cls ? titleKeys(cls) : [];
}

function fcbPageKeySet(item, page) {
  if (item.kind !== "fcb" || !page) return null;
  const keys = new Set([
    ...titleKeys(page.title ?? ""),
    ...titleKeys(page.slug ?? ""),
    ...fcbClassMatchKeys(item),
  ]);
  return keys.size > 0 ? keys : null;
}

function appendAnchorSlices(parsed, pos, anchor, sourceBlock, slices) {
  const baseSlice = sliceMdAnchor(parsed, pos, false, sourceBlock);
  slices.push(baseSlice);
  const canScopeHeading =
    sourceBlock?.anchorKind === "heading" &&
    anchor.kind === "bold" &&
    !anchor.listItem;
  if (canScopeHeading) {
    const headingSlice = sliceMdAnchor(parsed, pos, false, sourceBlock, true);
    if (headingSlice !== baseSlice) slices.push(headingSlice);
  }
  if (anchor.kind === "bold" && anchor.listItem) {
    const contSlice = sliceMdAnchor(parsed, pos, true, sourceBlock);
    if (contSlice !== baseSlice) slices.push(contSlice);
  }
}

function sliceAnchorPositions(parsed, positions, pageKeys, sourceBlock, item) {
  const slices = [];
  const fcbChildMode = fcbClassMatchKeys(item).length > 0;
  for (const pos of positions) {
    const anchor = parsed.anchors[pos];
    const childSlices = pageKeys
      ? findChildAnchorsByKeys(
          parsed,
          anchor.line,
          mdBlockEnd(parsed, pos),
          pageKeys,
        )
      : [];
    if (fcbChildMode && childSlices.length > 0) {
      slices.push(...childSlices);
      continue;
    }
    appendAnchorSlices(parsed, pos, anchor, sourceBlock, slices);
    slices.push(...childSlices);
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
    return sliceAnchorPositions(
      parsed,
      positions,
      fcbPageKeySet(item, page),
      sourceBlock,
      item,
    );
  }
  if (PAGE_ROOT_KINDS.has(item.kind) || isPageRootItem(page, item)) {
    return [];
  }
  const key = normalizeText(item.name ?? item.id);
  return bullets
    .filter((bullet) => bullet.normTitle.startsWith(key))
    .map((bullet) => sliceMdAnchor(parsed, bullet.pos, false, sourceBlock));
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
  const pad = Math.min(3, Math.ceil(srcTokens.length * 0.05));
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
    ...CLASS_META_FIELDS.map(([field, re]) => [
      !re.test(entryBody) && fm[field] != null && fm[field] !== "",
      re,
    ]),
    [
      !REPLACES_ALTERS_LINE_RE.test(entryBody) &&
        (Boolean(fm.replaces?.length) || Boolean(fm.alters?.length)),
      { test: (line) => isCleanReplacesAltersLine(line) },
    ],
    [
      !TRADITION_META_LINE_RE.test(entryBody) && hasTraditionMetaInFm(fm),
      TRADITION_META_LINE_RE,
    ],
  ];
  return rules.filter(([enabled]) => enabled).map(([, re]) => re);
}

function splitSourceMetadata(
  blockText,
  entryBody,
  fm,
  page,
  item,
  rawBody = null,
) {
  const filteredBlock = filterClassRootBoilerplate(
    blockText,
    entryBody,
    fm,
    page,
    item,
  );
  const { proseText: tableCleanText, tableIssues } = applyClassTableEquivalence(
    filteredBlock,
    fm,
    entryBody,
  );
  const movePatterns = activeMetadataPatterns(rawBody ?? entryBody, fm);
  const proseLines = [];
  const metaLines = [];
  for (const line of String(tableCleanText ?? "").split(/\r?\n/)) {
    if (SOURCE_LINE_RE.test(line)) continue;
    const cleanLine = line.replace(INLINE_SOURCE_TAIL_RE, "");
    if (!cleanLine.trim()) continue;
    if (movePatterns.some((re) => re.test(cleanLine))) {
      metaLines.push(cleanLine);
      continue;
    }
    proseLines.push(cleanLine);
  }
  return {
    proseText: proseLines.join("\n"),
    metaText: metaLines.join("\n"),
    usedMetadataSplit: metaLines.length > 0,
    tableIssues,
  };
}

function hasSingleSelectChoice(fm) {
  return (
    Array.isArray(fm?.choices) &&
    fm.choices.some((c) => c?.max === 1 && (c.options?.length ?? 0) >= 2)
  );
}

const CLASS_SKILLS_LINE_RE = /^\s*(?:\*{1,2}|__)?Class Skills\s*[:*]/i;
const SKILL_RANKS_LINE_RE =
  /^\s*(?:\*{1,2}|__)?Skills? (?:Ranks|Points) (?:per|at Each) Level\s*[:*]/i;
const CLASS_SKILLS_LEAD_RE =
  /\bThe\s+(?:[A-Za-z'’ -]{1,40}?\s+)?class skills(?:\s*\([^)]*\))?\s+are\b/gi;
const ABILITY_PARENS_RE =
  /\s*\((?:str|dex|con|int|wis|cha)\)|;?\s*\b(?:str|dex|con|int|wis|cha)\b(?=\))/gi;
const SKILL_RANKS_MOD_RE =
  /(?:\+\s*)?(?:your\s+)?Int(?:elligence)?\s+modifier|\([^)]*background skills[^)]*\)/gi;

function normalizeMetaLine(line) {
  if (CLASS_SKILLS_LINE_RE.test(line)) {
    return line
      .replace(CLASS_SKILLS_LEAD_RE, "")
      .replace(ABILITY_PARENS_RE, "")
      .replace(/\band\b/gi, "");
  }
  if (SKILL_RANKS_LINE_RE.test(line)) {
    return line.replace(SKILL_RANKS_MOD_RE, "");
  }
  if (REPLACES_ALTERS_LINE_RE.test(line)) {
    return stripReplacesAltersNoise(line);
  }
  return line;
}

function normalizeExpectedStartingWealth(metaText, fm) {
  const diceMatch = String(fm?.startingWealth ?? "").match(
    /^(\d+)d(\d+)\s*[x×*]\s*(\d+)\s*gp\s*\(average\s+(\d+)\s*gp\)/i,
  );
  if (!diceMatch) return metaText;
  const expectedAvg =
    Number(diceMatch[1]) *
    ((Number(diceMatch[2]) + 1) / 2) *
    Number(diceMatch[3]);
  if (expectedAvg !== Number(diceMatch[4])) return metaText;
  const srcPat = new RegExp(
    `(${diceMatch[1]}d${diceMatch[2]}\\s*[x×*]\\s*${diceMatch[3]}\\s*gp\\s*\\(average\\s+)\\d+(\\s*gp\\))`,
    "gi",
  );
  return String(metaText ?? "").replace(srcPat, `$1${expectedAvg}$2`);
}

function checkMovedMetadata(metaText, fmTokens, fm = {}) {
  const normalizedMeta = normalizeExpectedStartingWealth(metaText, fm)
    .split(/\r?\n/)
    .map(normalizeMetaLine)
    .join("\n");
  const rawTokens = tokenizeRules(normalizedMeta);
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

const WAND_CL_SP_RE =
  /^(\s*\*\*Aura\*\*[^\n]*?\*\*CL\*\*[^\n]*?);+\s*\*\*SP\*\*\s+([^\n]+)/im;
const WAND_DAMAGE_SP_RE =
  /^(\s*\*\*[^\n]*?)\s*\*\*Spell Points\*\*\s+([^\n]+)/im;
const WAND_DESC_RE = /^(\s*\*\*Description\*\*)/im;

function normalizeWandStatblockSp(raw) {
  const text = String(raw ?? "");
  if (!/\*\*Aura\*\*/i.test(text) || !WAND_DESC_RE.test(text)) return text;
  const clMatch = text.match(WAND_CL_SP_RE);
  if (clMatch) {
    return text
      .replace(WAND_CL_SP_RE, "$1")
      .replace(WAND_DESC_RE, `**Spell Points** ${clMatch[2].trim()}\n$1`);
  }
  const dmgMatch = text.match(WAND_DAMAGE_SP_RE);
  if (dmgMatch) {
    return text
      .replace(WAND_DAMAGE_SP_RE, "$1")
      .replace(WAND_DESC_RE, `**Spell Points** ${dmgMatch[2].trim()}\n$1`);
  }
  return text;
}

function stripInlineSourceTails(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(INLINE_SOURCE_TAIL_RE, ""))
    .join("\n");
}

function buildMetaCheck(usedMetadataSplit, metaText, fmTokens, fm) {
  if (usedMetadataSplit) return checkMovedMetadata(metaText, fmTokens, fm);
  return {
    ok: true,
    exact: true,
    missingNumbers: [],
    missingNegations: [],
    missingSamples: [],
  };
}

function isInvalidTruncationRecall(ctx) {
  const { block, diff } = ctx;
  if (!block) return false;
  return (
    Boolean(block.isNestedSubAnchor) ||
    (Boolean(block.isTruncatedVariant) && diff.recall < 0.99)
  );
}

function hasBlockedPageBackedState(ctx) {
  if (ctx.initialVerdict !== "mismatch") return true;
  if (isInvalidTruncationRecall(ctx)) return true;
  const hasTableIssues = Boolean(ctx.tableIssues && ctx.tableIssues.length > 0);
  return ctx.leaks.length > 0 || !ctx.metaCheck.ok || hasTableIssues;
}

function canUpgradeToPageBacked(ctx) {
  if (hasBlockedPageBackedState(ctx)) return false;
  return hasOnlyPageBackedExtras({
    diff: ctx.diff,
    changedNumbers: ctx.changedNumbers,
    changedNegations: ctx.changedNegations,
    ignoreEdgeExtra: !ctx.checkPrecision,
    parsedSource: ctx.parsedSource,
    recallThreshold: RECALL_THRESHOLD,
  });
}

function applyPageBackedResult(ctx) {
  const {
    initialVerdict,
    diff,
    changedNumbers,
    changedNegations,
    checkPrecision,
  } = ctx;
  if (!canUpgradeToPageBacked(ctx)) {
    return {
      verdict: initialVerdict,
      changedNumbers,
      changedNegations,
      precision: checkPrecision ? diff.precision : null,
      extraWords: checkPrecision ? diff.extraWords : null,
    };
  }
  const cleanVerdict =
    diff.recall === 1 && ctx.metaCheck.exact ? "equivalent" : "minor-drift";
  return {
    verdict: cleanVerdict,
    changedNumbers: [],
    changedNegations: [],
    precision: checkPrecision ? Math.max(diff.precision, 1) : null,
    extraWords: checkPrecision ? 0 : null,
  };
}

function evaluateAgainstSlice(opts) {
  const { block, mode, fm, fmTokens, leaks, page, item, parsedSource } = opts;
  const rawBlockText = normalizeWandStatblockSp(block.text);
  const rawSliceText = stripInlineSourceTails(
    normalizeWandStatblockSp(opts.sliceText),
  );
  const { cleanBlock, cleanSlice } = preprocessValidationTexts(
    rawBlockText,
    rawSliceText,
    block,
    parsedSource,
    item,
  );
  const { proseText, metaText, usedMetadataSplit, tableIssues } =
    splitSourceMetadata(cleanBlock, cleanSlice, fm, page, item, opts.rawBody);
  const srcTokens = tokenizeRules(proseText);
  const entryTokens = tokenizeRules(cleanSlice);
  const checkPrecision = mode === "standalone" || mode === "shared-section";
  const diff = analyzeTokenDiff(srcTokens, entryTokens, {
    ignoreEdgeExtra: !checkPrecision,
  });
  const metaCheck = buildMetaCheck(usedMetadataSplit, metaText, fmTokens, fm);
  const changedNumbers = [
    ...diff.changedNumbers,
    ...metaCheck.missingNumbers,
    ...(tableIssues ?? []),
  ];
  const changedNegations = [
    ...diff.changedNegations,
    ...metaCheck.missingNegations,
  ];
  const initialVerdict = resolveVerdict({
    leaks,
    metaOk: metaCheck.ok,
    metaExact: metaCheck.exact,
    changedNumbers,
    changedNegations,
    diff,
    checkPrecision,
    usedMetadataSplit,
  });
  const settled = applyPageBackedResult({
    block,
    initialVerdict,
    leaks,
    metaCheck,
    tableIssues,
    diff,
    changedNumbers,
    changedNegations,
    checkPrecision,
    parsedSource,
  });

  return {
    verdict: settled.verdict,
    mode,
    sourceLine: block.line ?? null,
    sourceHash: shortSha256(srcTokens.join(" ")),
    sourceWords: diff.sourceWords,
    entryWords: diff.entryWords,
    recall: diff.recall,
    precision: settled.precision,
    missingWords: diff.missingWords,
    extraWords: settled.extraWords,
    changedNumbers: settled.changedNumbers,
    changedNegations: settled.changedNegations,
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

function candidateScore(c) {
  const r = c.recall ?? 0;
  const p = c.precision ?? r;
  return r + p > 0 ? (2 * r * p) / (r + p) : 0;
}

function compareCandidates(a, b) {
  const rankDiff = VERDICT_RANK[b.verdict] - VERDICT_RANK[a.verdict];
  if (rankDiff !== 0) return rankDiff;
  const scoreDiff = candidateScore(b) - candidateScore(a);
  if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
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

function stripWikidotChrome(lines) {
  const kept = stripModuleLines(lines).filter(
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
    const words = normalizeText(text) || tokenizeRules(text).join(" ");
    return words ? { line, nameKeys, words, title: "", text } : null;
  }
  const cleanLines = text.split("\n");
  const stopIdx = cleanLines.findIndex((ln) =>
    isPreambleStopLine(ln, siblingKeys),
  );
  const preambleText = (
    stopIdx >= 0 ? cleanLines.slice(0, stopIdx) : cleanLines
  ).join("\n");
  const words =
    normalizeText(preambleText) || tokenizeRules(preambleText).join(" ");
  return words
    ? { line, nameKeys, words, title: "", text: preambleText }
    : null;
}

function itemMatchesPageKeys(page, item, baseSlug) {
  const pageKeys = new Set([
    ...titleKeys(page.title ?? ""),
    ...titleKeys(page.slug ?? ""),
    ...titleKeys(baseSlug),
  ]);
  const rawName = String(item.name ?? item.id)
    .replace(/\s+(?:Core Rules|Rules|Overview)$/i, "")
    .trim();
  const keys = new Set([...itemNameKeys(item), ...titleKeys(rawName)]);
  return [...keys].some((k) => pageKeys.has(k));
}

function isPageRootItem(page, item) {
  const baseSlug = String(page.slug ?? "").replace(/^(?:old|polished)-/, "");
  if (item.id === page.slug || item.id === baseSlug) return true;
  const sec = String(item.section ?? "")
    .trim()
    .toLowerCase();
  if (ROOT_SECTIONS.has(sec)) return true;
  if (!PAGE_ROOT_KINDS.has(item.kind) && item.kind !== "rule") return false;
  return itemMatchesPageKeys(page, item, baseSlug);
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

const SPHERE_BRIDGE_LINE_RE =
  /^\s*When you gain the [^\n]+ sphere,\s+you gain the following [^\n:]+:\s*$/gim;
const SPHERE_OVERVIEW_TRAIL_RE =
  /^\s*(?:Certain\s+[a-z]+\s+talents\s+grant\s+you\s+additional|Some\s+[a-z]+\s+talents\s+are\s+marked\s+\([^)]+\)\.\s+These\s+talents\s+grant\s+you\s+additional)\b[^\n]+$/gim;

function stripSiblingBridgeLines(text) {
  return String(text ?? "")
    .replace(SPHERE_BRIDGE_LINE_RE, "")
    .replace(SPHERE_OVERVIEW_TRAIL_RE, "")
    .trim();
}

function headingLineTitleKeys(line) {
  const m = line.match(WIKIDOT_HEADING_RE);
  if (!m) return [];
  const raw = line.replace(/^\s*\++\*?\s*/, "").replace(/^##[^|]+\||##$/g, "");
  return titleKeys(raw);
}

function isNextHeadingSibling(lines, idx, siblingKeys) {
  for (let j = idx + 1; j < lines.length; j++) {
    const t = lines[j].trim();
    if (!t) continue;
    if (!WIKIDOT_HEADING_RE.test(lines[j])) return false;
    return headingLineTitleKeys(lines[j]).some((k) => siblingKeys.has(k));
  }
  return false;
}

function trimAtSiblingHeading(block, siblingKeys) {
  if (siblingKeys.size === 0) return block;
  const lines = block.text.split("\n");
  for (let i = 1; i < lines.length; i++) {
    if (!WIKIDOT_HEADING_RE.test(lines[i])) continue;
    const hit =
      headingLineTitleKeys(lines[i]).some((k) => siblingKeys.has(k)) ||
      isNextHeadingSibling(lines, i, siblingKeys);
    if (!hit) continue;
    const text = stripSiblingBridgeLines(lines.slice(0, i).join("\n"));
    return { ...block, text, words: normalizeText(text) };
  }
  return block;
}

function siblingHeadingLevel(line) {
  const plus = line.match(/^\s*(\+{1,6})\*?\s/);
  if (plus) return plus[1].length;
  return line.match(WIKIDOT_BOLD_TITLE_RE)?.[1] ? 8 : 99;
}

function isLevel8BlockBoundary(line, startIsBullet, startIndent) {
  if (WIKIDOT_HEADING_RE.test(line) || /^\s*\|\|/.test(line)) return true;
  if (line.trim() && !/^\s*\*/.test(line)) return true;
  if (!startIsBullet || !WIKIDOT_BOLD_TITLE_RE.test(line)) return false;
  return line.search(/\S/) <= startIndent;
}

function skipChildBlockEnd(lines, startIdx, level) {
  const startIndent = lines[startIdx].search(/\S/);
  const startIsBullet = /^\s*\*/.test(lines[startIdx]);
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (level < 8) {
      if (
        WIKIDOT_HEADING_RE.test(lines[i]) &&
        siblingHeadingLevel(lines[i]) <= level
      ) {
        return i;
      }
      continue;
    }
    if (isLevel8BlockBoundary(lines[i], startIsBullet, startIndent)) return i;
  }
  return lines.length;
}

function lineSiblingKeys(line, idx) {
  if (idx > 0 && WIKIDOT_HEADING_RE.test(line)) {
    return headingLineTitleKeys(line);
  }
  const boldTitle = line.match(WIKIDOT_BOLD_TITLE_RE)?.[1];
  return boldTitle ? titleKeys(boldTitle) : [];
}

function exciseSiblingSubblocks(block, siblingKeys) {
  if (siblingKeys.size === 0) return block;
  const lines = block.text.split("\n");
  const kept = [];
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    if (lineSiblingKeys(lines[i], i).some((k) => siblingKeys.has(k))) {
      i = skipChildBlockEnd(lines, i, siblingHeadingLevel(lines[i])) - 1;
      changed = true;
      continue;
    }
    kept.push(lines[i]);
  }
  if (!changed) return block;
  const text = stripSiblingBridgeLines(kept.join("\n"));
  return { ...block, text, words: normalizeText(text) };
}

function pushFcbLineVariants(out, block, sliced, offset) {
  const strippedLead = sliced[0]
    .replace(WIKIDOT_BOLD_TITLE_RE, "")
    .replace(/^\s*:\s*/, "")
    .trim();
  const strippedText = [strippedLead, ...sliced.slice(1)]
    .filter(Boolean)
    .join("\n");
  for (const text of [strippedText, sliced.join("\n")]) {
    const words = text ? normalizeText(text) : "";
    if (words) {
      out.push({ ...block, line: (block.line ?? 1) + offset, text, words });
    }
  }
}

function extractFcbClassKeys(item) {
  if (item?.kind !== "fcb") return null;
  const cls = String(item.name ?? "").match(/^.+?\s*\(([^)]+)\)$/)?.[1];
  return cls ? new Set(titleKeys(cls)) : null;
}

function pushFcbClassVariant(out, block, item) {
  const clsKeys = extractFcbClassKeys(item);
  if (!clsKeys) return;
  const lines = block.text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(WIKIDOT_BOLD_TITLE_RE);
    const bold = m ? m[1] : null;
    if (!bold || !titleKeys(bold).some((k) => clsKeys.has(k))) continue;
    const end = skipChildBlockEnd(lines, i, 8);
    pushFcbLineVariants(out, block, lines.slice(i, end), i);
  }
}

function pushSiblingVariants(out, block, siblingKeys) {
  const seenTexts = new Set(out.map((b) => b.text));
  const pushUnique = (cand, truncated = true) => {
    if (!cand?.words || seenTexts.has(cand.text)) return;
    seenTexts.add(cand.text);
    out.push({ ...cand, line: block.line, isTruncatedVariant: truncated });
  };
  const trimmed = ownText(block);
  if (trimmed !== block) {
    pushUnique(trimmed);
    const noBridge = stripSiblingBridgeLines(trimmed.text);
    if (noBridge !== trimmed.text) {
      pushUnique({
        ...trimmed,
        text: noBridge,
        words: normalizeText(noBridge),
      });
    }
  }
  const ownNoBridge = stripSiblingBridgeLines(block.text);
  if (ownNoBridge !== block.text) {
    pushUnique(
      { ...block, text: ownNoBridge, words: normalizeText(ownNoBridge) },
      true,
    );
  }
  const trimmedBold = trimAtSiblingBold(block, siblingKeys);
  if (trimmedBold !== block) pushUnique(trimmedBold);
  const trimmedHead = trimAtSiblingHeading(block, siblingKeys);
  if (trimmedHead !== block) pushUnique(trimmedHead);
  const excised = exciseSiblingSubblocks(block, siblingKeys);
  if (excised !== block) pushUnique(excised);
}

function expandBlock(
  block,
  parsedSource,
  hasSiblingFiles,
  siblingKeys,
  isSharedFile,
  item = null,
) {
  const out = [];
  if (block.words) out.push(block);
  pushFcbClassVariant(out, block, item);
  pushTextVariant(out, block, notePreservingText(parsedSource, block));
  pushTextVariant(
    out,
    block,
    ruleDividerText(parsedSource, block, isSharedFile),
  );
  if (hasSiblingFiles) pushSiblingVariants(out, block, siblingKeys);
  return out;
}

function itemPageTitleKeys(page, item) {
  return [
    ...new Set([
      ...titleKeys(item.name || item.id),
      ...titleKeys(page.title || ""),
      ...titleKeys(page.slug || ""),
    ]),
  ];
}

function collectPageBlocks(
  parsedSource,
  page,
  item,
  isSingleItemPage,
  isSharedFile,
  rawBlockCount = 0,
) {
  if (!parsedSource?.lines) return [];
  const out = [];
  const keys = itemPageTitleKeys(page, item);
  if (isSingleItemPage && (!isSharedFile || rawBlockCount === 0)) {
    const full = buildPageBlock(parsedSource.lines, keys, false);
    if (full) out.push(full);
  }
  if (isPageRootItem(page, item)) {
    const siblings = siblingItemKeySet(page, item);
    const preamble = buildPageBlock(parsedSource.lines, keys, true, siblings);
    if (preamble) out.push(preamble);
  }
  return out;
}

function isStrictlyContainedIn(inner, outer) {
  if (
    inner === outer ||
    inner.line == null ||
    inner.endLine == null ||
    outer.line == null ||
    outer.endLine == null
  ) {
    return false;
  }
  return (
    outer.line <= inner.line &&
    inner.endLine <= outer.endLine &&
    (outer.line < inner.line || inner.endLine < outer.endLine)
  );
}

function blockVariants(opts) {
  const { blocks, parsedSource, page, item, hasSiblingFiles, isSharedFile } =
    opts;
  const siblingKeys = hasSiblingFiles
    ? separateSiblingKeySet(page, item)
    : new Set();
  const out = blocks.flatMap((block) => {
    const nested = blocks.some((other) => isStrictlyContainedIn(block, other));
    const tagged = nested ? { ...block, isNestedSubAnchor: true } : block;
    return expandBlock(
      tagged,
      parsedSource,
      hasSiblingFiles,
      siblingKeys,
      isSharedFile,
      item,
    );
  });
  out.push(
    ...collectPageBlocks(
      parsedSource,
      page,
      item,
      opts.isSingleItemPage,
      opts.isSharedFile,
      blocks.length,
    ),
  );
  return out;
}

// ─── Structured match & candidate evaluation ──────────────────────────────────

function makeStructuredResult(block, mode = "structured") {
  const tokens = tokenizeRules(block.text);
  return {
    verdict: "equivalent",
    mode,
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
  const rawSlice = stripLeadingTitle(
    parsedEntry.body,
    item,
    parsedEntry.frontmatter,
  );
  const { proseText, usedStructured, ok, missingNumbers, missingSamples } =
    checkStructuredTradition(block.text, parsedEntry.frontmatter, rawSlice);
  if (!usedStructured) return null;

  const rawClean = proseText
    .split(/\r?\n/)
    .filter((line) => !SOURCE_LINE_RE.test(line))
    .join("\n");
  const { cleanBlock: finalProse, cleanSlice: sliceText } =
    preprocessValidationTexts(
      rawClean,
      stripDrawbackFeatBoonsLine(rawSlice, parsedEntry.frontmatter),
      block,
      null,
      item,
    );
  const srcTokens = tokenizeRules(finalProse);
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

function evaluateSharedSections(
  block,
  sections,
  parsedEntry,
  leaks,
  page,
  item,
  parsedSource,
) {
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
      page,
      item,
      parsedSource,
    });
    if (!best || compareCandidates(candidate, best) < 0) best = candidate;
    if (best.verdict === "exact") break;
  }
  return best;
}

const WILD_MAGIC_INTRO_RE =
  /^\s*Roll\s+\*\*1d100\*\*\s+on\s+the\s+table\s+below\s+when\s+a\s+wild\s+magic\s+event\s+is\s+triggered\s+by\s+[^\n]+\.\s*(?:See\s+\[Wild Magic\]\([^)]+\)\s+for\s+complete\s+wild\s+magic\s+rules\.)?\s*(?:\r?\n+#{1,6}\s+Wild Magic Table\s*)?$/im;
const SOURCE_HAS_1D100_RE =
  /\bRoll\s+\*?\*?1d100\*?\*?\s+on\s+the\s+table\s+below\b/i;

function stripWildMagicBoilerplate(sliceText, block, item) {
  const isWmt =
    block.title === "wild magic table" ||
    String(item.id ?? "").endsWith("wild-magic-table");
  if (!isWmt || SOURCE_HAS_1D100_RE.test(block.text)) return sliceText;
  return sliceText.replace(WILD_MAGIC_INTRO_RE, "").trim();
}

function evaluateSharedRootWithDescription(
  block,
  parsedEntry,
  item,
  page,
  leaks,
  parsedSource,
) {
  const desc = parsedEntry.frontmatter?.description;
  if (!desc || !isPageRootItem(page, item)) return null;
  const bodyIntro = parsedEntry.body.split(/^#{1,6}\s/m)[0].trim();
  const markerFreeIntro = bodyIntro.replace(/\[[^\]]+\]/g, "").trim();
  const candidates = [];
  for (const soloSlice of [
    desc,
    markerFreeIntro ? `${desc}\n${markerFreeIntro}` : "",
    markerFreeIntro ? `${markerFreeIntro}\n${desc}` : "",
  ].filter(Boolean)) {
    candidates.push(
      evaluateAgainstSlice({
        block,
        sliceText: soloSlice,
        mode: "standalone",
        fm: parsedEntry.frontmatter,
        fmTokens: parsedEntry.frontmatterTokens,
        leaks,
        page,
        item,
        parsedSource,
      }),
    );
  }
  const blockTokens = tokenizeRules(block.text);
  for (const joined of [
    [desc, parsedEntry.body],
    [bodyIntro, desc],
  ]) {
    const text = joined.filter(Boolean).join("\n");
    if (!text) continue;
    const win = extractBestWindow(blockTokens, tokenizeRules(text));
    candidates.push(
      evaluateAgainstSlice({
        block,
        sliceText: win.join(" "),
        mode: "shared-window",
        fm: parsedEntry.frontmatter,
        fmTokens: parsedEntry.frontmatterTokens,
        leaks,
        page,
        item,
        parsedSource,
      }),
    );
  }
  candidates.sort(compareCandidates);
  return candidates[0];
}

function isPureTraitContainerCarrier(block, parsedEntry, item, page) {
  if (
    !parsedEntry.frontmatter?.isTraitContainer ||
    parsedEntry.leaks.length > 0
  ) {
    return false;
  }
  const trimmedBody = parsedEntry.body.trim();
  if (trimmedBody !== "" && !isPlainIntroText(trimmedBody)) return false;
  if (separateSiblingKeySet(page, item).size === 0) return false;
  const firstLine = String(block.text ?? "")
    .split(/\r?\n/)
    .find((l) => l.trim() !== "");
  return Boolean(firstLine && WIKIDOT_HEADING_RE.test(firstLine));
}

function evaluateSoloBlock(
  block,
  stripped,
  parsedEntry,
  item,
  page,
  leaks,
  parsedSource,
) {
  const direct = evaluateAgainstSlice({
    block,
    sliceText: stripped,
    mode: "standalone",
    fm: parsedEntry.frontmatter,
    fmTokens: parsedEntry.frontmatterTokens,
    leaks,
    page,
    item,
    parsedSource,
  });
  const descCandidate = evaluateSharedRootWithDescription(
    block,
    parsedEntry,
    item,
    page,
    leaks,
    parsedSource,
  );
  if (descCandidate && compareCandidates(descCandidate, direct) < 0) {
    return descCandidate;
  }
  return direct;
}

function isOwnSuffixedEntry(parsedEntry, item) {
  const fmId = String(parsedEntry.frontmatter?.id ?? "");
  const fmName = normalizeText(String(parsedEntry.frontmatter?.name ?? ""));
  const itemName = normalizeText(String(item.name ?? item.id));
  return (
    fmId === item.id ||
    fmId.endsWith(`-${item.id}`) ||
    (Boolean(fmName) && fmName === itemName)
  );
}

function evaluateSharedSectionsOrFull({
  block,
  sections,
  stripped,
  parsedEntry,
  item,
  page,
  leaks,
  parsedSource,
}) {
  const candidates = [
    evaluateSharedSections(
      block,
      sections,
      parsedEntry,
      leaks,
      page,
      item,
      parsedSource,
    ),
  ];
  if (candidates[0].verdict === "exact" || isPageRootItem(page, item)) {
    return candidates[0];
  }
  const mdPreamble = stripped.split(/^#{1,6}\s/m)[0].trim();
  if (mdPreamble && mdPreamble !== stripped.trim()) {
    candidates.push(
      evaluateAgainstSlice({
        block,
        sliceText: mdPreamble,
        mode: "shared-section",
        fm: parsedEntry.frontmatter,
        fmTokens: parsedEntry.frontmatterTokens,
        leaks,
        page,
        item,
        parsedSource,
      }),
    );
  }
  if (isOwnSuffixedEntry(parsedEntry, item)) {
    candidates.push(
      evaluateAgainstSlice({
        block,
        sliceText: stripped,
        mode: "standalone",
        fm: parsedEntry.frontmatter,
        fmTokens: parsedEntry.frontmatterTokens,
        leaks,
        page,
        item,
        parsedSource,
      }),
    );
  }
  candidates.sort(compareCandidates);
  return candidates[0];
}

function evaluateBlock(
  block,
  parsedEntry,
  item,
  page,
  isSharedFile,
  leaks,
  parsedSource,
) {
  if (isPureTraitContainerCarrier(block, parsedEntry, item, page)) {
    return makeStructuredResult(block, "trait-container");
  }
  const stripped = stripWildMagicBoilerplate(
    stripLeadingTitle(parsedEntry.body, item, parsedEntry.frontmatter),
    block,
    item,
  );
  if (!isSharedFile) {
    return evaluateSoloBlock(
      block,
      stripped,
      parsedEntry,
      item,
      page,
      leaks,
      parsedSource,
    );
  }
  const sections = findMatchingMdSections(parsedEntry, item, block, page);
  if (sections.length > 0) {
    return evaluateSharedSectionsOrFull({
      block,
      sections,
      stripped,
      parsedEntry,
      item,
      page,
      leaks,
      parsedSource,
    });
  }
  const descCandidate = evaluateSharedRootWithDescription(
    block,
    parsedEntry,
    item,
    page,
    leaks,
    parsedSource,
  );
  const { cleanBlock, cleanSlice } = preprocessValidationTexts(
    block.text,
    parsedEntry.body,
    block,
    parsedSource,
    item,
  );
  const windowTokens = extractBestWindow(
    tokenizeRules(cleanBlock),
    tokenizeRules(cleanSlice),
    null,
  );
  const winCandidate = evaluateAgainstSlice({
    block,
    sliceText: windowTokens.join(" "),
    rawBody: parsedEntry.body,
    mode: "shared-window",
    fm: parsedEntry.frontmatter,
    fmTokens: parsedEntry.frontmatterTokens,
    leaks,
    page,
    item,
    parsedSource,
  });
  if (descCandidate && compareCandidates(descCandidate, winCandidate) < 0) {
    return descCandidate;
  }
  return winCandidate;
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
 *   tab?: string,
 *   approved?: { category: string, reason: string },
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
  parsedSource,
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
      parsedSource,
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

const MECHANICS_IN_SUMMARY_RE =
  /\b\d+d\d+\b|\b(?:at \d+(?:st|nd|rd|th) level|dc \d+|spell points?|saving throw)\b/i;
const REC_TRADITION_SPLIT_RE = /\*\*Recommended Casting Tradition:\*\*/i;

function splitSummaryAndRecTradition(body) {
  const idx = body.search(REC_TRADITION_SPLIT_RE);
  if (idx < 0) return { intro: body, recTradition: null };
  return {
    intro: body.slice(0, idx).trim(),
    recTradition: body.slice(idx).trim(),
  };
}

const NEEDS_CLASS_CATEGORIES = new Set([
  "archetype",
  "prestige-class",
  "class-subpage",
  "class-options",
]);
const STRUCTURED_BLOCK_SYNTAX_RE = /^#{1,6}\s|^\s*[-*+]\s|^\s*\|/m;

function hasValidSummaryMeta(parsedEntry, page) {
  if (parsedEntry.leaks.length > 0) return false;
  const fm = parsedEntry.frontmatter;
  if (!fm?.name) return false;
  return !NEEDS_CLASS_CATEGORIES.has(page.category) || Boolean(fm.className);
}

function isPlainIntroText(intro) {
  if (!intro) return false;
  if (STRUCTURED_BLOCK_SYNTAX_RE.test(intro)) return false;
  if (/\*\*[^*\n]+:\*\*/.test(intro)) return false;
  if (MECHANICS_IN_SUMMARY_RE.test(intro)) return false;
  const sentences = intro.split(/(?<=[.!?])\s+(?=[A-Z*[])/);
  return sentences.length <= 3 && tokenizeRules(intro).length <= 75;
}

function isPureEditorialSummary(parsedEntry, item, page, allowRecTrad = false) {
  if (!hasValidSummaryMeta(parsedEntry, page)) return null;
  const rawBody = stripLeadingTitle(
    parsedEntry.body,
    item,
    parsedEntry.frontmatter,
  ).trim();
  const { intro, recTradition } = allowRecTrad
    ? splitSummaryAndRecTradition(rawBody)
    : { intro: rawBody, recTradition: null };
  return isPlainIntroText(intro) ? { intro, recTradition } : null;
}

function firstEntryAnchorTitle(body) {
  const first = String(body ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*>\s?/, "").trim())
    .find(Boolean);
  if (!first) return null;
  const heading = first.match(MD_HEADING_RE)?.[2];
  if (heading) return heading.trim();
  const bold = first.match(/^\*{2}([^*:\n]+):?\*{2}:?/);
  return bold ? bold[1].replace(/\s*\([^)]*\)\s*$/, "").trim() : null;
}

function tryLeadingAnchorRoot({
  parsedSource,
  parsedEntry,
  item,
  page,
  isSharedFile,
  hasSiblingFiles,
}) {
  const firstTitle = firstEntryAnchorTitle(parsedEntry.body);
  if (!firstTitle) return null;
  const titleBlocks = findSourceBlocks(parsedSource, {
    id: item.id,
    name: firstTitle,
  });
  if (titleBlocks.length === 0) return null;
  const variants = blockVariants({
    blocks: titleBlocks,
    parsedSource,
    page,
    item,
    hasSiblingFiles,
    isSingleItemPage: false,
    isSharedFile,
  });
  if (variants.length === 0) return null;
  return evaluateBestCandidate({
    blocks: variants,
    parsedEntry,
    item,
    page,
    isSharedFile,
    parsedSource,
  });
}

function buildPostDividerBlock(lines, startLine, endLine, title) {
  const slice = lines.slice(startLine, endLine);
  const hrIdx = slice.findIndex((line) => /^\s*-{4,}\s*$/.test(line));
  if (hrIdx < 0) return null;
  const afterHr = slice.slice(hrIdx + 1).join("\n");
  const words = normalizeText(afterHr);
  return words
    ? { line: startLine + hrIdx + 2, text: afterHr, words, title }
    : null;
}

function extractPostDividerBlock(parsedSource, anchorIdx) {
  if (!parsedSource?.anchors || !parsedSource?.lines) return null;
  const { anchors, lines } = parsedSource;
  const anchor = anchors[anchorIdx];
  if (!anchor) return null;
  const nextLine = anchors[anchorIdx + 1]?.line;
  return buildPostDividerBlock(
    lines,
    anchor.line,
    nextLine ?? lines.length,
    anchor.title || "",
  );
}

function tryPostDividerRoot({
  parsedSource,
  parsedEntry,
  item,
  page,
  isSharedFile,
}) {
  const blocks = [0, 1]
    .map((idx) => extractPostDividerBlock(parsedSource, idx))
    .filter(Boolean);
  if (blocks.length === 0) return null;
  return evaluateBestCandidate({
    blocks,
    parsedEntry,
    item,
    page,
    isSharedFile,
    parsedSource,
  });
}

function evaluatePrereqRoot(parsedSource, parsedEntry, page) {
  const prereqBlocks = findSourceBlocks(parsedSource, {
    id: "prerequisites",
    name: "Prerequisites",
  });
  if (prereqBlocks.length === 0) return null;
  const sections = findMatchingMdSections(
    parsedEntry,
    { id: "prerequisites", name: "Prerequisites" },
    prereqBlocks[0],
    page,
  );
  if (sections.length === 0) return null;
  return evaluateSharedSections(
    prereqBlocks[0],
    sections,
    parsedEntry,
    parsedEntry.leaks,
    page,
    { id: "prerequisites", name: "Prerequisites" },
    parsedSource,
  );
}

function evaluateRecTraditionRoot(parsedSource, parsedEntry, recTradition) {
  const blocks = findSourceBlocks(parsedSource, {
    id: "recommended-casting-tradition",
    name: "Recommended Casting Tradition",
  });
  if (blocks.length === 0) return null;
  return evaluateAgainstSlice({
    block: blocks[0],
    sliceText: recTradition,
    mode: "page-root",
    fm: parsedEntry.frontmatter,
    fmTokens: parsedEntry.frontmatterTokens,
    leaks: parsedEntry.leaks,
  });
}

function tryMarkerOnlyDescriptionRoot(parsedEntry) {
  if (parsedEntry.leaks.length > 0) return null;
  const desc = parsedEntry.frontmatter?.description;
  if (!desc || !isPlainIntroText(desc)) return null;
  const intro = parsedEntry.body.split(/^#{1,6}\s/m)[0];
  if (intro.replace(/\[[^\]]+\]/g, "").trim() !== "") return null;
  return makeStructuredResult({ line: 1, text: desc }, "page-root");
}

function tryEditorialSummaryRoot(parsedSource, parsedEntry, item, page) {
  const summary = isPureEditorialSummary(parsedEntry, item, page, true);
  if (!summary) return null;
  if (!summary.recTradition) {
    return makeStructuredResult({ line: 1, text: summary.intro }, "page-root");
  }
  return evaluateRecTraditionRoot(
    parsedSource,
    parsedEntry,
    summary.recTradition,
  );
}

function tryEmptyPreambleRoot(opts) {
  const { rawBlocks, parsedSource, parsedEntry, item, page } = opts;
  if (rawBlocks.length > 0 || !isPageRootItem(page, item)) return null;
  return (
    evaluatePrereqRoot(parsedSource, parsedEntry, page) ??
    tryEditorialSummaryRoot(parsedSource, parsedEntry, item, page) ??
    tryMarkerOnlyDescriptionRoot(parsedEntry) ??
    tryLeadingAnchorRoot(opts) ??
    tryPostDividerRoot(opts)
  );
}

const ARCHIVE_NOTE_LINE_RE =
  /^\s*(?:\*{2}|__)?(?:(?:Wiki\s+)?Note|Author'?s?\s*Note|Clarification)\s*:\s*(?:\*{2}|__)?/i;

function extractNoteOnlyPreambleLines(preambleText) {
  const noteLines = [];
  const otherLines = [];
  for (const line of preambleText.split(/\r?\n/)) {
    if (!line.trim() || /^\s*-{4,}\s*$/.test(line)) continue;
    if (ARCHIVE_NOTE_LINE_RE.test(line)) noteLines.push(line);
    else otherLines.push(line);
  }
  if (
    noteLines.length === 0 ||
    tokenizeRules(otherLines.join("\n")).length > 0
  ) {
    return null;
  }
  return noteLines;
}

function bodyMatchesNoteOnlyPreamble(parsedEntry, item, noteLines) {
  const rawBody = stripLeadingTitle(
    parsedEntry.body,
    item,
    parsedEntry.frontmatter,
  ).trim();
  const keptBodyLines = rawBody
    .split(/\r?\n/)
    .filter((line) => !ARCHIVE_NOTE_LINE_RE.test(line))
    .join("\n")
    .trim();
  if (keptBodyLines && !isPlainIntroText(keptBodyLines)) return false;
  const noteToks = tokenizeRules(noteLines.join("\n"));
  const bodyToks = new Set(tokenizeRules(rawBody));
  return noteToks.every((tok) => bodyToks.has(tok));
}

function tryNoteOnlyPreambleArchetype(parsedSource, parsedEntry, item, page) {
  if (!parsedSource?.lines || !hasValidSummaryMeta(parsedEntry, page)) {
    return null;
  }
  const keys = itemPageTitleKeys(page, item);
  const siblings = siblingItemKeySet(page, item);
  const preamble = buildPageBlock(parsedSource.lines, keys, true, siblings);
  const noteLines = preamble
    ? extractNoteOnlyPreambleLines(preamble.text)
    : null;
  if (
    !noteLines ||
    !bodyMatchesNoteOnlyPreamble(parsedEntry, item, noteLines)
  ) {
    return null;
  }
  return makeStructuredResult(
    { line: preamble.line, text: preamble.text },
    "page-root",
  );
}

function hasHomonymousFeatureOnPage(page, item) {
  const ownKeys = new Set(titleKeys(item.name ?? item.id));
  return (page.items ?? []).some(
    (other) =>
      other !== item &&
      other.repo_path !== item.repo_path &&
      other.kind === "archetype-feature" &&
      titleKeys(other.name ?? other.id).some((k) => ownKeys.has(k)),
  );
}

function tryHomonymousFeatureArchetype(parsedSource, parsedEntry, item, page) {
  if (!hasHomonymousFeatureOnPage(page, item)) return null;
  const summary = tryEditorialSummaryRoot(
    parsedSource,
    parsedEntry,
    item,
    page,
  );
  if (summary) return summary;
  const keys = itemPageTitleKeys(page, item);
  const hits = findSourceBlocks(parsedSource, { id: item.id, name: item.name });
  const headingHit = hits.find((h) => h.anchorKind === "heading");
  if (!headingHit) return null;
  const trimmed = trimAtSiblingHeading(
    headingHit,
    separateSiblingKeySet(page, item),
  );
  if (trimmed === headingHit || !trimmed.words) return null;
  return evaluateAgainstSlice({
    block: { ...trimmed, nameKeys: keys },
    sliceText: stripLeadingTitle(
      parsedEntry.body,
      item,
      parsedEntry.frontmatter,
    ),
    mode: "standalone",
    fm: parsedEntry.frontmatter,
    fmTokens: parsedEntry.frontmatterTokens,
    leaks: parsedEntry.leaks,
    page,
    item,
    parsedSource,
  });
}

function tryArchetypeRootFallback(opts) {
  const { parsedSource, parsedEntry, item, page, best } = opts;
  if (
    best.verdict !== "mismatch" ||
    page.category !== "archetype" ||
    !isPageRootItem(page, item)
  ) {
    return null;
  }
  return (
    tryNoteOnlyPreambleArchetype(parsedSource, parsedEntry, item, page) ??
    tryHomonymousFeatureArchetype(parsedSource, parsedEntry, item, page)
  );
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
    const rootFallback = tryEmptyPreambleRoot({
      rawBlocks,
      parsedSource,
      parsedEntry,
      item,
      page,
      isSharedFile,
      hasSiblingFiles: Boolean(opts.hasSiblingFiles),
    });
    if (rootFallback) return compactRecord(base, rootFallback);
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
    parsedSource,
  });
  const archetypeFallback = tryArchetypeRootFallback({
    parsedSource,
    parsedEntry,
    item,
    page,
    best,
  });
  return compactRecord(
    base,
    archetypeFallback && compareCandidates(archetypeFallback, best) < 0
      ? archetypeFallback
      : best,
  );
}
