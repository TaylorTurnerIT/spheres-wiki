#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power core class archive pages (`old-*.txt`).
 *
 * Enforces a strict two-phase validate-before-write pipeline:
 *   1. Parse and validate all top-level sections, stat blocks, progression tables,
 *      class features, class traits, citations, source routing, body artifacts,
 *      and same-edition ID collisions in memory.
 *   2. Abort with a nonzero exit code and zero written files if any blocking
 *      issue is found; otherwise write clean Markdown files (or report in
 *      `--dry-run` mode, which is the default).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateClassTable } from "./lib/class-table-validation.mjs";
import { fmArray, kebab } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";
import {
  buildRepoLinkResolver,
  cleanOldSopBody,
  preprocessOldSopSource,
  stripWikidotColor,
} from "./parse-old-sop.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";

export const OLD_CLASS_CONFIGS = {
  armorist: {
    id: "armorist",
    name: "Armorist",
    sourceFile: "old-armorist.txt",
    primaryBook: "spheres-of-power",
    casterTier: "low",
    subtitle: "Equipment specialist",
    description:
      "Focuses on summoning magical weapons and armor to suit the task at hand.",
  },
  elementalist: {
    id: "elementalist",
    name: "Elementalist",
    sourceFile: "old-elementalist.txt",
    primaryBook: "spheres-of-power",
    casterTier: "mid",
    subtitle: "Destruction specialist",
    description:
      "Focuses on manipulating one or more elements, specializing in the Destruction sphere.",
  },
  eliciter: {
    id: "eliciter",
    name: "Eliciter",
    sourceFile: "old-eliciter.txt",
    primaryBook: "spheres-of-power",
    casterTier: "mid",
    subtitle: "Mind & charm specialist",
    description:
      "Focuses on the use of the Mind sphere to dominate enemies and bend them to your will.",
  },
  "fey-adept": {
    id: "fey-adept",
    name: "Fey Adept",
    sourceFile: "old-fey-adept.txt",
    primaryBook: "spheres-of-power",
    casterTier: "high",
    subtitle: "Illusion & shadow specialist",
    description:
      "Specializes in the Illusion Sphere, with the ability to imitate other powers through Shadowstuff.",
  },
  hedgewitch: {
    id: "hedgewitch",
    name: "Hedgewitch",
    sourceFile: "old-hedgewitch.txt",
    primaryBook: "spheres-of-power",
    casterTier: "mid",
    subtitle: "Traditions specialist",
    description:
      "Built around Traditions — thematic combinations of powers that can be mixed to create a uniquely talented individual.",
  },
  incanter: {
    id: "incanter",
    name: "Incanter",
    sourceFile: "old-incanter.txt",
    primaryBook: "spheres-of-power",
    casterTier: "high",
    subtitle: "Pure spherecaster",
    description:
      "Not so much a class as a toolkit — trades class abilities for more Magic Talents and casting-focused feats than anyone else.",
    boldTraitFeatureId: "incanter-incanter-specializations",
    sphereSpecFeature: {
      id: "incanter-list-of-sphere-specializations",
      name: "List of Sphere Specializations",
      level: 1,
    },
  },
  mageknight: {
    id: "mageknight",
    name: "Mageknight",
    sourceFile: "old-mageknight.txt",
    primaryBook: "spheres-of-power",
    casterTier: "low",
    subtitle: "Gish combat specialist",
    description:
      "Essentially a Magic Swordsman, with natural resilience against magical effects and martial techniques powered by Spell Points.",
  },
  shifter: {
    id: "shifter",
    name: "Shifter",
    sourceFile: "old-shifter.txt",
    primaryBook: "spheres-of-power",
    casterTier: "mid",
    subtitle: "Alteration specialist",
    description:
      "Focuses on the Alteration Sphere, with unmatched ability to take and exploit different forms.",
  },
  "soul-weaver": {
    id: "soul-weaver",
    name: "Soul Weaver",
    sourceFile: "old-soul-weaver.txt",
    primaryBook: "spheres-of-power",
    casterTier: "high",
    subtitle: "Life & death specialist",
    description:
      "An expert in the use of Life and Death, with a particular emphasis on summoning and bolstering the spirits of the dead.",
  },
  symbiat: {
    id: "symbiat",
    name: "Symbiat",
    sourceFile: "old-symbiat.txt",
    primaryBook: "spheres-of-power",
    casterTier: "mid",
    subtitle: "Telekinesis & enhancement specialist",
    description:
      "Possessed by a spirit granting control of the Mind and Telekinesis spheres, excelling as a battlefield leader.",
  },
  thaumaturge: {
    id: "thaumaturge",
    name: "Thaumaturge",
    sourceFile: "old-thaumaturge.txt",
    primaryBook: "spheres-of-power",
    casterTier: "high",
    subtitle: "Risk & reward caster",
    description:
      "A dedicated specialist — knows fewer Magic Talents but can enhance and break the limits of what they focus on.",
  },
  wraith: {
    id: "wraith",
    name: "Wraith",
    sourceFile: "old-wraith.txt",
    primaryBook: "the-wraith",
    casterTier: "mid",
    subtitle: "Incorporeal darkness specialist",
    description:
      "Excels in a variety of areas thanks to its choice of a Haunt Path and a suite of supernatural Wraith Haunts.",
    inlineH4FeatureIds: ["wraith-wraith-form-su", "wraith-possession-su"],
    extraTraitSections: {
      "haunt paths": {
        featureId: "wraith-list-of-haunt-paths",
        featureName: "List of Haunt Paths",
        level: 1,
        headingLevel: 3,
        intro: "The following haunt paths are available to wraiths.",
      },
    },
    allowedSkippedSections: ["appendix"],
  },
  bokor: {
    id: "bokor",
    name: "Bokor",
    sourceFile: "old-bokor.txt",
    primaryBook: "spheres-of-power",
    casterTier: "none",
    isPrestige: true,
    maxLevel: 10,
    tags: ["prestige"],
    subtitle: "Vancian & spherecasting hybrid prestige class",
  },
  "waking-sleeper": {
    id: "waking-sleeper",
    name: "Waking Sleeper",
    sourceFile: "old-waking-sleeper.txt",
    primaryBook: "mentalists-handbook",
    casterTier: "none",
    isPrestige: true,
    maxLevel: 5,
    tags: ["prestige"],
    subtitle: "Conditioned recall combat prestige class",
  },
  "master-of-vagueries": {
    id: "master-of-vagueries",
    name: "Master of Vagueries",
    sourceFile: "old-master-of-vagueries.txt",
    primaryBook: "city-of-seven-seraphs",
    casterTier: "none",
    isPrestige: true,
    maxLevel: 10,
    tags: ["prestige"],
    subtitle: "Shadow & illusion prestige class",
  },
  "trinity-angel": {
    id: "trinity-angel",
    name: "Trinity Angel",
    sourceFile: "old-trinity-angel.txt",
    primaryBook: "city-of-seven-seraphs",
    casterTier: "none",
    isPrestige: true,
    maxLevel: 10,
    tags: ["prestige"],
    subtitle: "Crystalline trinity warrior prestige class",
  },
  "spheres-archwizard": {
    id: "spheres-archwizard",
    name: "Spheres Archwizard",
    sourceFile: "old-spheres-archwizard.txt",
    primaryBook: "spheres-of-power-wiki",
    casterTier: "none",
    isPrestige: true,
    maxLevel: 10,
    tags: ["prestige"],
    subtitle: "High-level arcane spherecaster prestige class",
  },
};

export const REUSED_EXISTING_CLASSES = {
  "forest-lord": {
    sourceFile: "old-forest-lord.txt",
    bookSlug: "woodfaring-adventures",
    reason:
      "Verified identical to edition-neutral woodfaring-adventures/power/classes/forest-lord.md",
  },
  tempestarii: {
    sourceFile: "old-tempestarii.txt",
    bookSlug: "woodfaring-adventures",
    reason:
      "Verified identical to edition-neutral woodfaring-adventures/power/classes/tempestarii.md",
  },
};

const ALLOWED_SKIPPED_SECTIONS = new Set([
  "feats",
  "favored class bonuses",
  "archetypes",
]);

const CITATION_BOOK_MAP = {
  core: "spheres-of-power",
  "fey hb": "fey-binders-handbook",
  cs: "champions-of-the-spheres",
  apoc: "spheres-apocrypha-apex-shifter",
};

const BODY_SOURCE_BOOK_MAP = {
  "the abjurer's handbook": "abjurers-handbook",
  "abjurer's handbook": "abjurers-handbook",
  "the worldwalker's handbook": "worldwalkers-handbook",
  "worldwalker's handbook": "worldwalkers-handbook",
  "the fey binder's handbook": "fey-binders-handbook",
  "fey binder's handbook": "fey-binders-handbook",
};

// Mixed-edition books whose `_book.yaml` omits `edition` require explicit
// `edition: "original"` in frontmatter on Original entries.
const MIXED_EDITION_BOOKS = new Set([
  "abjurers-handbook",
  "champions-of-the-spheres",
  "spheres-of-power-wiki",
  "the-bear-sphere",
  "wild-magic",
]);

function originalEditionForBook(bookSlug) {
  return MIXED_EDITION_BOOKS.has(bookSlug) ? "original" : undefined;
}

const PROTECTED_BOOKS = new Set([
  "ultimate-spheres-of-power",
  "expanded-options-2",
  "generals-handbook",
  "spheres-apocrypha-apex-shifter",
  "spheres-of-origin",
  "woodfaring-adventures",
  "arcforge-players-compendium",
]);

// Verified book attributions for archive traits lacking an inline citation or
// body `^^Source: ...^^` line.
const TRAIT_BOOK_OVERRIDES = {
  armorist: {
    "armorist-chaotic-armament": "wild-magic",
  },
  hedgewitch: {
    "hedgewitch-amateur-dreamwalker": "worldwalkers-handbook",
  },
  incanter: {
    "incanter-sphere-specialization-blood": "sanguinists-handbook",
    "incanter-sphere-specialization-bear": "the-bear-sphere",
  },
};

// Existing editionless class-trait files that must be reused in place without
// modification.
const REUSED_EXISTING_TRAITS = {
  armorist: {
    "armorist-champion": "champions-of-the-spheres",
    "armorist-combat-talent": "champions-of-the-spheres",
    "armorist-customized-bond": "expanded-options-2",
    "armorist-share-armory": "generals-handbook",
  },
  hedgewitch: {
    "hedgewitch-champion": "champions-of-the-spheres",
    "hedgewitch-combat-talent": "champions-of-the-spheres",
  },
  shifter: {
    "shifter-champion": "champions-of-the-spheres",
    "shifter-combat-talent": "champions-of-the-spheres",
    "shifter-accommodating-form": "spheres-apocrypha-apex-shifter",
    "shifter-defensive-shift": "spheres-apocrypha-apex-shifter",
    "shifter-feinting-shift": "spheres-apocrypha-apex-shifter",
    "shifter-resistant-shift": "spheres-apocrypha-apex-shifter",
    "shifter-shifting-style": "spheres-apocrypha-apex-shifter",
  },
};

// Explicitly approved new `[CS]` traits emitted into `champions-of-the-spheres`
// with explicit `edition: "original"` frontmatter.
const EMITTED_CS_TRAIT_IDS = {
  hedgewitch: new Set(["hedgewitch-tinker", "hedgewitch-amateur-tinker"]),
  mageknight: new Set(["mageknight-champion", "mageknight-combat-talent"]),
};

const ALL_EMITTED_CS_BASENAMES = new Set(
  Object.values(EMITTED_CS_TRAIT_IDS).flatMap((set) =>
    [...set].map((id) => `${id}.md`),
  ),
);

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

const BODY_ARTIFACT_PATTERNS = [
  { label: "raw Wikidot link [[[...]]]", re: /\[\[\[[^\]]+\]\]\]/ },
  { label: "raw Wikidot superscript ^^", re: /\^\^/ },
  { label: "raw Wikidot color code ##...##", re: /##[0-9a-fA-F]{6}\|/ },
  { label: "raw Wikidot table ||~", re: /\|\|~/ },
  { label: "raw Wikidot table ||", re: /^\|\|/m },
  {
    label: "raw Wikidot block tag",
    re: /\[\[(?:div|collapsible|tabview|toc|table|row|cell|hcell)\b/i,
  },
  {
    label: "raw Wikidot italic //text//",
    re: /(?:^|[^:/a-zA-Z0-9])\/\/[^\s/][^/\n]+\/\//,
  },
  { label: "raw Wikidot underline __text__", re: /__[^_\n]{2,80}__/ },
  { label: "wikidot.com link", re: /wikidot\.com/i },
  {
    label: "leaked citation bracket",
    re: /\[(?:Core|CS|Fey\s*HB|Abj\.?\s*HB|Apoc)\]/i,
  },
  { label: "leaked *Source:* line", re: /^\*Source:/im },
  { label: "leaked inline Source note", re: /\(Source:\s*[^)]+\)/i },
  { label: "raw HTML tag", re: /<\/?[a-zA-Z][^>]*>/ },
  { label: "glued bold label", re: /\*\*[^*\n]+:\*\*[A-Za-z]/ },
  {
    label: "glued GFM table",
    re: /^\*\*[^\n]+\*\*\r?\n\|[^\n]+\|\r?\n\|[\s:|-]+\|/m,
  },
];

// ─── Stage 1: Wikidot preprocessing & heading helpers ────────────────────────

function parseHeadingLine(line) {
  const match = line.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return { level: match[1].length, rawTitle: match[2].trim() };
}

function convertBlockTableRow(rowBody) {
  const cells = [];
  const cellRe = /\[\[(h?cell)\b[^\]]*\]\]([\s\S]*?)\[\[\/\1\]\]/gi;
  let match;
  while ((match = cellRe.exec(rowBody)) !== null) {
    const isHeader = match[1].toLowerCase() === "hcell";
    const value = match[2].replace(/\s+/g, " ").trim();
    cells.push(`${isHeader ? "~ " : ""}${value}`);
  }
  return cells.length > 0 ? `|| ${cells.join(" || ")} ||` : "";
}

export function convertWikidotBlockTables(text) {
  return text.replace(
    /\[\[table\b[^\]]*\]\]([\s\S]*?)\[\[\/table\]\]/gi,
    (_m, body) => {
      const rows = [];
      const rowRe = /\[\[row\b[^\]]*\]\]([\s\S]*?)\[\[\/row\]\]/gi;
      let match;
      while ((match = rowRe.exec(body)) !== null) {
        const line = convertBlockTableRow(match[1]);
        if (line) rows.push(line);
      }
      return rows.join("\n");
    },
  );
}

function rewriteInternalWikidotLinks(text) {
  return text.replace(
    /\[\*?https?:\/\/spheresofpower\.wikidot\.com\/([^\s\]#?]+)(?:[^\s\]]*)\s+([^\]]+)\]/gi,
    (_m, slug, label) => `[[[${slug.replace(/\/+$/, "")}|${label.trim()}]]]`,
  );
}

function normalizeWikidotColspanRows(text) {
  return text.replace(/^\|\|\|\|=\s*/gm, "|| || ");
}

function preprocessClassSource(rawText) {
  const base = preprocessOldSopSource(rawText);
  return normalizeWikidotColspanRows(
    rewriteInternalWikidotLinks(convertWikidotBlockTables(base)),
  );
}

function splitTopLevelSections(preprocessed) {
  const introLines = [];
  const sections = [];
  let current = null;

  for (const line of preprocessed.split("\n")) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === 1) {
      if (current) sections.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else introLines.push(line);
  }
  if (current) sections.push(current);
  return { introLines, sections };
}

// ─── Stage 2: Class stat block & progression table parsing ───────────────────

function cleanClassSkill(rawSkill) {
  const withoutTrailingAbility = rawSkill
    .replace(/\s*\((?:Str|Dex|Con|Int|Wis|Cha)\)\s*$/i, "")
    .replace(/;\s*(?:Str|Dex|Con|Int|Wis|Cha)\)/i, ")")
    .replace(/\(([^)]+)\)/g, (_m, inner) => `(${inner.trim().toLowerCase()})`)
    .replace(/^and\s+/i, "")
    .trim();
  return withoutTrailingAbility;
}

export function parseClassSkillsLine(rawSkillsText) {
  const stripped = normalizeQuotes(rawSkillsText)
    .replace(/^[^.]*?class skills(?:\s*\([^)]+\))?\s+(?:are|include)\s+/i, "")
    .replace(/\.\s*$/, "")
    .trim();
  const out = [];
  for (const chunk of stripped.split(/,\s*/)) {
    for (const part of chunk.split(/\s+and\s+/i)) {
      const cleaned = cleanClassSkill(part);
      if (cleaned && !out.includes(cleaned)) out.push(cleaned);
    }
  }
  return out;
}

const STAT_LINE_RE =
  /^\*\*(?:Alignment|Hit\s+Die|Hit\s+Dice|Starting\s+Wealth|Class\s+Skills|Skill\s+Ranks\s+(?:Per|at\s+Each)\s+Level|Skills?\s+Points\s+at\s+Each\s+Level):\*\*/i;

function normalizeInlineRequirements(text) {
  return text
    .replace(/^\*\*Requirements:\*\*\s*(.+)$/im, "++++ Requirements\n\n$1")
    .replace(/^\*\*Requirements:?\*\*\s*$/im, "++++ Requirements");
}

function stripStatBlockLines(normalized) {
  return normalized
    .split("\n")
    .filter((line) => !STAT_LINE_RE.test(line.trim()))
    .join("\n");
}

function validateStatBlockFields(stats, isPrestige, errors) {
  const checks = [
    [
      !isPrestige && !stats.alignment,
      "Missing **Alignment:** field in class intro",
    ],
    [!stats.hitDie, "Missing or invalid **Hit Die:** field in class intro"],
    [
      !isPrestige && !stats.startingWealth,
      "Missing **Starting Wealth:** field in class intro",
    ],
    [
      !stats.skillRanks,
      "Missing or invalid **Skill Ranks Per Level:** field in class intro",
    ],
    [
      stats.classSkills.length === 0,
      "Missing or empty **Class Skills:** list in class intro",
    ],
  ];
  for (const [failed, msg] of checks) {
    if (failed) errors.push(msg);
  }
}

function parseStatBlock(introText, cleanCtx, errors, isPrestige = false) {
  const normalized = normalizeQuotes(introText);
  const alignment =
    normalized.match(/^\*\*Alignment:\*\*\s*(.+)$/im)?.[1]?.trim() ?? "";
  const hitDieRaw = normalized.match(
    /^\*\*Hit\s+(?:Die|Dice):\*\*\s*d(\d+)/im,
  )?.[1];
  const startingWealth =
    normalized.match(/^\*\*Starting Wealth:\*\*\s*(.+)$/im)?.[1]?.trim() ?? "";
  const classSkillsRaw = normalized
    .match(/^\*\*Class Skills:\*\*\s*(.+)$/im)?.[1]
    ?.trim();
  const skillRanksRaw = normalized.match(
    /^\*\*(?:Skill\s+Ranks\s+(?:Per|at\s+Each)\s+Level|Skills?\s+Points\s+at\s+Each\s+Level):\*\*\s*(\d+)/im,
  )?.[1];

  const proseRaw = normalizeInlineRequirements(stripStatBlockLines(normalized));
  const stats = {
    alignment,
    hitDie: hitDieRaw ? Number.parseInt(hitDieRaw, 10) : null,
    startingWealth,
    skillRanks: skillRanksRaw ? Number.parseInt(skillRanksRaw, 10) : null,
    classSkills: classSkillsRaw ? parseClassSkillsLine(classSkillsRaw) : [],
    body: cleanOldSopBody(proseRaw, cleanCtx),
  };
  validateStatBlockFields(stats, isPrestige, errors);
  return stats;
}

function splitWikidotRowCells(line) {
  const parts = line.trim().split("||").slice(1);
  if (parts.length > 0 && parts[parts.length - 1].trim() === "") {
    parts.pop();
  }
  return parts.map((cell) =>
    normalizeQuotes(stripWikidotColor(cell.replace(/^~\s*/, "").trim())),
  );
}

function classifyBabProgression(babByLevel, maxLevel, errors) {
  const l1 = babByLevel[1];
  const lMax = babByLevel[maxLevel];
  if (l1 === 1 && lMax === maxLevel) return "full";
  if (l1 === 0 && lMax === Math.floor(maxLevel * 0.75)) return "3/4";
  if (l1 === 0 && lMax === Math.floor(maxLevel * 0.5)) return "half";
  errors.push(`Unrecognized BAB progression (L1=${l1}, L${maxLevel}=${lMax})`);
  return null;
}

function matchSaveProgression(l1, lMax, maxLevel, isPrestige) {
  const goodL1 = isPrestige ? 1 : 2;
  const goodLMax = isPrestige
    ? Math.floor((maxLevel + 1) / 2)
    : 2 + Math.floor(maxLevel / 2);
  if (l1 === goodL1 && lMax === goodLMax) return "good";

  const poorLMax = isPrestige
    ? Math.floor((maxLevel + 1) / 3)
    : Math.floor(maxLevel / 3);
  if (l1 === 0 && lMax === poorLMax) return "poor";
  return null;
}

function classifySaveProgression(
  name,
  saveByLevel,
  maxLevel,
  isPrestige,
  errors,
) {
  const l1 = saveByLevel[1];
  const lMax = saveByLevel[maxLevel];
  const result = matchSaveProgression(l1, lMax, maxLevel, isPrestige);
  if (result) return result;
  errors.push(
    `Unrecognized ${name} save progression (L1=${l1}, L${maxLevel}=${lMax})`,
  );
  return null;
}

function findProgressionTableLines(classFeatureLines) {
  const start = classFeatureLines.findIndex((line) =>
    /^\|\|~?\s*Level\s*\|\|/i.test(line.trim()),
  );
  if (start === -1) return [];
  const tableLines = [];
  for (let i = start; i < classFeatureLines.length; i += 1) {
    const trimmed = classFeatureLines[i].trim();
    if (!trimmed.startsWith("||")) break;
    tableLines.push(trimmed);
  }
  return tableLines;
}

function locateTableColumns(headers, errors, hasCasting = true) {
  const findIdx = (re) => headers.findIndex((h) => re.test(h));
  const cols = {
    level: findIdx(/^Level$/i),
    bab: findIdx(/^(?:Base Attack Bonus|BAB)$/i),
    fort: findIdx(/^Fort(?:itude)?(?:\s+Save)?$/i),
    ref: findIdx(/^Ref(?:lex)?(?:\s+Save)?$/i),
    will: findIdx(/^Will(?:\s+Save)?$/i),
    special: findIdx(/^Special$/i),
  };
  const required = ["level", "bab", "fort", "ref", "will", "special"];
  for (const key of required) {
    if (cols[key] === -1) {
      errors.push(`Progression table missing required column "${key}"`);
    }
  }
  const castingIdxs = hasCasting
    ? [
        findIdx(/^(?:Base\s+)?Caster Level$/i),
        findIdx(/^(?:Magic\s+)?Talents$/i),
        findIdx(/^Spell Pool$/i),
      ]
    : [];
  const standard = new Set(
    [...Object.values(cols), ...castingIdxs].filter((idx) => idx >= 0),
  );
  const extraIdxs = headers
    .map((_, idx) => idx)
    .filter((idx) => !standard.has(idx));
  return {
    cols,
    extraIdxs,
    extraHeaders: extraIdxs.map((idx) => headers[idx]),
  };
}

function parseLeadingSignedInt(raw) {
  const match = String(raw ?? "").match(/[+-]?\d+/);
  return match ? Number.parseInt(match[0], 10) : Number.NaN;
}

function cleanSpecialCell(raw) {
  return normalizeQuotes(
    stripWikidotColor(raw)
      .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
      .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
      .replace(/\[\[footnote\]\][\s\S]*?\[\[\/footnote\]\]/gi, "")
      .replace(/\^\^[^^]+\^\^/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function parseSingleProgressionRow(
  line,
  cols,
  extraIdxs,
  maxLevel,
  state,
  errors,
) {
  const cells = splitWikidotRowCells(line);
  const level = parseLeadingSignedInt(cells[cols.level]);
  if (Number.isNaN(level) || level < 1 || level > maxLevel) {
    errors.push(
      `Invalid level cell in progression table: "${cells[cols.level]}"`,
    );
    return;
  }
  if (Object.hasOwn(state.bab, level)) {
    errors.push(`Duplicate level ${level} row in progression table`);
    return;
  }
  state.bab[level] = parseLeadingSignedInt(cells[cols.bab]);
  state.fort[level] = parseLeadingSignedInt(cells[cols.fort]);
  state.ref[level] = parseLeadingSignedInt(cells[cols.ref]);
  state.will[level] = parseLeadingSignedInt(cells[cols.will]);
  const special = cleanSpecialCell(cells[cols.special] ?? "");
  if (special) state.specialSource[level] = special;
  if (extraIdxs.length > 0) {
    state.extraRowData[level] = extraIdxs.map((idx) =>
      cleanSpecialCell(cells[idx] ?? ""),
    );
  }
}

function parseProgressionRows(dataLines, cols, extraIdxs, maxLevel, errors) {
  const state = {
    bab: {},
    fort: {},
    ref: {},
    will: {},
    specialSource: {},
    extraRowData: {},
  };
  for (const line of dataLines) {
    parseSingleProgressionRow(line, cols, extraIdxs, maxLevel, state, errors);
  }
  for (let lvl = 1; lvl <= maxLevel; lvl += 1) {
    if (!Object.hasOwn(state.bab, lvl)) {
      errors.push(`Progression table missing level ${lvl} row`);
    }
  }
  return state;
}

export function parseProgressionTable(classFeatureLines, errors, options = {}) {
  const maxLevel = options.maxLevel ?? 20;
  const isPrestige = Boolean(options.isPrestige);
  const hasCasting = options.hasCasting ?? !isPrestige;
  const tableLines = findProgressionTableLines(classFeatureLines);
  if (tableLines.length < 2) {
    errors.push("Missing class progression table in Class Features section");
    return null;
  }
  const headers = splitWikidotRowCells(tableLines[0]);
  const prevErrorCount = errors.length;
  const { cols, extraIdxs, extraHeaders } = locateTableColumns(
    headers,
    errors,
    hasCasting,
  );
  if (errors.length > prevErrorCount) return null;

  const parsed = parseProgressionRows(
    tableLines.slice(1),
    cols,
    extraIdxs,
    maxLevel,
    errors,
  );
  const babProgression = classifyBabProgression(parsed.bab, maxLevel, errors);
  const fortSaveProgression = classifySaveProgression(
    "Fort",
    parsed.fort,
    maxLevel,
    isPrestige,
    errors,
  );
  const refSaveProgression = classifySaveProgression(
    "Ref",
    parsed.ref,
    maxLevel,
    isPrestige,
    errors,
  );
  const willSaveProgression = classifySaveProgression(
    "Will",
    parsed.will,
    maxLevel,
    isPrestige,
    errors,
  );

  const classTable = {
    extraHeaders,
    specialSource: parsed.specialSource,
    extraRowData: parsed.extraRowData,
  };
  for (const err of validateClassTable(
    JSON.stringify(classTable),
    "classTable",
  )) {
    errors.push(err);
  }

  return {
    babProgression,
    fortSaveProgression,
    refSaveProgression,
    willSaveProgression,
    classTable,
  };
}

// ─── Stage 3: Feature & trait extraction ─────────────────────────────────────

function splitFeatureBlocks(classFeatureLines) {
  const preambleLines = [];
  const featureBlocks = [];
  let current = null;

  for (const line of classFeatureLines) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === 2) {
      if (current) featureBlocks.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else preambleLines.push(line);
  }
  if (current) featureBlocks.push(current);
  return { preambleLines, featureBlocks };
}

function cleanFeatureHeadingName(rawTitle) {
  return normalizeQuotes(
    stripWikidotColor(rawTitle)
      .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
      .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
      .replace(/^[-–—]\s*/, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function detectFeatureLevelFromBody(preambleText) {
  const firstPara = preambleText.split(/\n{2,}/)[0] ?? "";
  const numMatch = firstPara.match(
    /(?:^|\.\s+)(?:At|Starting at|Beginning at|Once per day at)\s+(\d+)(?:st|nd|rd|th)\s+level\b/im,
  );
  if (numMatch) return Number.parseInt(numMatch[1], 10);

  const lvlMatch = firstPara.match(
    /(?:^|\.\s+)(?:At|Starting at|Beginning at)\s+level\s+(\d+)\b/im,
  );
  if (lvlMatch) return Number.parseInt(lvlMatch[1], 10);

  const wordMatch = firstPara.match(
    /(?:^|\.\s+)(?:At|Starting at|Beginning at)\s+([a-z]+)\s+level\b/im,
  );
  if (wordMatch) {
    const mapped = ORDINAL_WORDS[wordMatch[1].toLowerCase()];
    if (mapped) return mapped;
  }
  return null;
}

function detectFeatureLevelFromTable(
  featureName,
  specialSource,
  maxLevel = 20,
) {
  const bare = featureName
    .replace(/\s*\((?:Ex|Su|Sp)\)\s*$/i, "")
    .trim()
    .toLowerCase();
  const singular = bare.endsWith("s") ? bare.slice(0, -1) : bare;
  const escapedBare = bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedSingular = singular.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b(?:${escapedBare}|${escapedSingular})\\b`, "i");
  for (let lvl = 1; lvl <= maxLevel; lvl += 1) {
    if (re.test(specialSource[lvl] ?? "")) return lvl;
  }
  return null;
}

function resolveFeatureLevel(
  featureName,
  preambleText,
  specialSource,
  maxLevel = 20,
) {
  const fromTable = detectFeatureLevelFromTable(
    featureName,
    specialSource,
    maxLevel,
  );
  if (fromTable !== null) return fromTable;
  const fromBody = detectFeatureLevelFromBody(preambleText);
  return fromBody ?? 1;
}

function extractBodySourceNotes(rawLines, errors, entryLabel) {
  const found = [];
  const cleanedLines = [];
  const sourceRe = /\^\^\s*\*?\*?Source:\*?\*?\s*([^^]+?)\s*\^\^/gi;

  for (const line of rawLines) {
    let hadSource = false;
    const stripped = line.replace(sourceRe, (_m, src) => {
      hadSource = true;
      found.push(normalizeQuotes(src).trim());
      return "";
    });
    if (hadSource && stripped.trim() === "") continue;
    cleanedLines.push(stripped.trimEnd());
  }

  const unique = [...new Set(found.map((s) => s.toLowerCase()))];
  if (unique.length > 1) {
    errors.push(
      `Conflicting body Source notes on "${entryLabel}": ${found.join(", ")}`,
    );
  }
  return {
    bodySource: found[0] ?? null,
    lines: cleanedLines,
  };
}

export function parseTraitHeading(rawTitle) {
  const unwrapped = normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
    .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1")
    .trim();

  const brackets = [...unwrapped.matchAll(/\[([^\]]+)\]/g)].map((m) =>
    m[1].trim(),
  );
  const sourceKey = brackets.length === 1 ? brackets[0] : null;
  const unknownBrackets = brackets.length > 1 ? brackets : [];

  let head = unwrapped.replace(/\s*\[[^\]]+\]/g, "").trim();

  const tags = [];
  let requires = null;
  head = head
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      const token = inner.trim();
      const lower = token.toLowerCase();
      if (Object.hasOwn(ABILITY_TYPE_MAP, lower)) {
        const mapped = ABILITY_TYPE_MAP[lower];
        if (!tags.includes(mapped)) tags.push(mapped);
        return "";
      }
      const reqMatch = token.match(/^requires\s+(.+)$/i);
      if (reqMatch) {
        requires = reqMatch[1].trim();
        return "";
      }
      return full;
    })
    .replace(/^[-–—]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    name: head,
    slug: kebab(head),
    sourceKey,
    unknownBrackets,
    requires,
    tags: tags.sort(),
  };
}

function recordCitationError(msg, ctx) {
  ctx.unknownCitations.push(msg);
  ctx.errors.push(msg);
  return "";
}

function lookupCitationBook(sourceKey, traitName, ctx) {
  if (!sourceKey) return null;
  const mapped = CITATION_BOOK_MAP[sourceKey.toLowerCase()];
  if (mapped) return mapped;
  return recordCitationError(
    `Unknown citation "[${sourceKey}]" on "${traitName}" (${ctx.classId})`,
    ctx,
  );
}

function lookupBodySourceBook(bodySource, traitName, ctx) {
  if (!bodySource) return null;
  const mapped = BODY_SOURCE_BOOK_MAP[bodySource.toLowerCase()];
  if (mapped) return mapped;
  return recordCitationError(
    `Unknown body Source "${bodySource}" on "${traitName}" (${ctx.classId})`,
    ctx,
  );
}

function defaultTraitBook(classId, traitId, primaryBook) {
  const overrides = TRAIT_BOOK_OVERRIDES[classId];
  return overrides?.[traitId] ?? primaryBook;
}

function resolveTraitBook(
  parsedHeading,
  bodySource,
  primaryBook,
  traitId,
  ctx,
) {
  if (parsedHeading.unknownBrackets.length > 0) {
    return recordCitationError(
      `Ambiguous citation brackets [${parsedHeading.unknownBrackets.join("][")}] on "${parsedHeading.name}" (${ctx.classId})`,
      ctx,
    );
  }
  const fromCitation = lookupCitationBook(
    parsedHeading.sourceKey,
    parsedHeading.name,
    ctx,
  );
  const fromBody = lookupBodySourceBook(bodySource, parsedHeading.name, ctx);
  if (fromCitation === "" || fromBody === "") return "";
  if (fromCitation && fromBody && fromCitation !== fromBody) {
    return recordCitationError(
      `Conflicting sources on "${parsedHeading.name}" (${ctx.classId}): citation=${fromCitation} vs body=${fromBody}`,
      ctx,
    );
  }
  return (
    fromBody ??
    fromCitation ??
    defaultTraitBook(ctx.classId, traitId, primaryBook)
  );
}

function splitTraitSubBlocks(featureLines, headingLevel = 4) {
  const preambleLines = [];
  const blocks = [];
  let current = null;

  for (const line of featureLines) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === headingLevel) {
      if (current) blocks.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else preambleLines.push(line);
  }
  if (current) blocks.push(current);
  return { preambleLines, blocks };
}

function splitBoldSpecializationBlocks(preambleLines) {
  const introLines = [];
  const boldBlocks = [];
  let current = null;
  const boldHeadingRe =
    /^\*\*([^*]+?\(\d+\s+specialization\s+points?\)(?:\s*\[[^\]]+\])?)\*\*\s*$/i;

  for (const line of preambleLines) {
    const match = line.trim().match(boldHeadingRe);
    if (match) {
      if (current) boldBlocks.push(current);
      current = { rawTitle: match[1].trim(), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else introLines.push(line);
  }
  if (current) boldBlocks.push(current);
  return { introLines, boldBlocks };
}

function splitSphereSubSpecializations(block) {
  const mainLines = [];
  const subBlocks = [];
  let current = null;

  for (const line of block.lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === 5 && /sub-specialization:/i.test(heading.rawTitle)) {
      if (current) subBlocks.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else mainLines.push(line);
  }
  if (current) subBlocks.push(current);
  return { mainLines, subBlocks };
}

function tryReuseExistingTrait(traitId, ctx) {
  const reusedBook = REUSED_EXISTING_TRAITS[ctx.classId]?.[traitId];
  if (!reusedBook) return false;
  if (ctx.contentDir) {
    const targetPath = path.join(
      ctx.contentDir,
      reusedBook,
      "power",
      "class-traits",
      ctx.classId,
      `${traitId}.md`,
    );
    if (!fs.existsSync(targetPath)) {
      ctx.errors.push(
        `Expected existing reused trait missing at ${targetPath}`,
      );
      return true;
    }
  }
  ctx.reusedTraits.push({ id: traitId, bookSlug: reusedBook });
  if (reusedBook === "champions-of-the-spheres") {
    ctx.reusedCsTraits.push(traitId);
  }
  return true;
}

function isAllowedEmittedCsTrait(traitId, parsedHeading, ctx) {
  if (EMITTED_CS_TRAIT_IDS[ctx.classId]?.has(traitId)) return true;
  const msg = `Unexpected [CS] trait "${parsedHeading.name}" (${traitId}) in ${ctx.classId}`;
  ctx.unknownCitations.push(msg);
  ctx.errors.push(msg);
  return false;
}

function buildTraitCandidate(rawTitle, rawLines, featureId, options, ctx) {
  const parsed = parseTraitHeading(rawTitle);
  const displayName = options.isSphereSpecialization
    ? `${parsed.name} Sphere Specialization`
    : parsed.name;
  const traitId = options.isSphereSpecialization
    ? `${ctx.classId}-sphere-specialization-${parsed.slug}`
    : `${ctx.classId}-${parsed.slug}`;

  const { bodySource, lines } = extractBodySourceNotes(
    rawLines,
    ctx.errors,
    `${ctx.classId}/${traitId}`,
  );
  const bookSlug = resolveTraitBook(
    parsed,
    bodySource,
    ctx.primaryBook,
    traitId,
    ctx,
  );
  if (!bookSlug) return;
  if (tryReuseExistingTrait(traitId, ctx)) return;
  if (
    bookSlug === "champions-of-the-spheres" &&
    !isAllowedEmittedCsTrait(traitId, parsed, ctx)
  ) {
    return;
  }

  const body = cleanOldSopBody(lines.join("\n"), ctx.cleanCtx);
  const candidate = {
    id: traitId,
    name: displayName,
    className: ctx.classId,
    featureId,
    bookSlug,
    edition: originalEditionForBook(bookSlug),
    requires: parsed.requires,
    tags: parsed.tags,
    body,
  };

  if (ctx.traitsById.has(traitId)) {
    const msg = `Duplicate trait id "${traitId}" in ${ctx.classId}`;
    ctx.idCollisions.push(msg);
    ctx.errors.push(msg);
    return;
  }
  ctx.traitsById.set(traitId, candidate);
}

function stripTrailingTransitionLine(lines) {
  const out = [...lines];
  while (out.length > 0 && out[out.length - 1].trim() === "") out.pop();
  if (
    out.length > 0 &&
    /^The \*\*[^*]+\*\* (?:ability list includes|list of abilities is) the following:\s*$/i.test(
      out[out.length - 1].trim(),
    )
  ) {
    out.pop();
  }
  return out;
}

function processStandardFeatureBlock(block, specialSource, ctx) {
  const name = cleanFeatureHeadingName(block.rawTitle);
  const featureId = `${ctx.classId}-${kebab(name)}`;
  const keepInlineH4 = Boolean(
    ctx.config.inlineH4FeatureIds?.includes(featureId),
  );
  const { preambleLines, blocks } = keepInlineH4
    ? { preambleLines: block.lines, blocks: [] }
    : splitTraitSubBlocks(block.lines);

  const isIncanterSpec =
    ctx.config.boldTraitFeatureId === featureId &&
    Boolean(ctx.config.sphereSpecFeature);

  if (isIncanterSpec) {
    processIncanterSpecializationFeature(
      featureId,
      name,
      preambleLines,
      blocks,
      specialSource,
      ctx,
    );
    return;
  }

  const { bodySource, lines: cleanPreambleLines } = extractBodySourceNotes(
    preambleLines,
    ctx.errors,
    `${ctx.classId}/${featureId}`,
  );
  if (bodySource) {
    const msg = `Unexpected body Source "${bodySource}" on class feature "${featureId}"`;
    ctx.unknownCitations.push(msg);
    ctx.errors.push(msg);
  }
  const body = cleanOldSopBody(cleanPreambleLines.join("\n"), ctx.cleanCtx);
  const level = resolveFeatureLevel(
    name,
    body,
    specialSource,
    ctx.config.maxLevel ?? 20,
  );

  const isTraitContainer = blocks.length > 0;
  ctx.features.push({
    id: featureId,
    name,
    className: ctx.classId,
    level,
    isTraitContainer,
    bookSlug: ctx.primaryBook,
    edition: originalEditionForBook(ctx.primaryBook),
    tags: [],
    body,
  });

  for (const traitBlock of blocks) {
    buildTraitCandidate(
      traitBlock.rawTitle,
      stripTrailingTransitionLine(traitBlock.lines),
      featureId,
      {},
      ctx,
    );
  }
}

function processExtraTraitSection(section, spec, ctx) {
  const { blocks } = splitTraitSubBlocks(section.lines, spec.headingLevel ?? 4);
  ctx.features.push({
    id: spec.featureId,
    name: spec.featureName,
    className: ctx.classId,
    level: spec.level ?? 1,
    isTraitContainer: true,
    bookSlug: ctx.primaryBook,
    edition: originalEditionForBook(ctx.primaryBook),
    tags: [],
    body: spec.intro ?? "",
  });
  for (const traitBlock of blocks) {
    buildTraitCandidate(
      traitBlock.rawTitle,
      traitBlock.lines,
      spec.featureId,
      {},
      ctx,
    );
  }
}

function processIncanterSpecializationFeature(
  featureId,
  name,
  preambleLines,
  h4Blocks,
  specialSource,
  ctx,
) {
  const { introLines, boldBlocks } =
    splitBoldSpecializationBlocks(preambleLines);
  const { bodySource, lines: cleanIntroLines } = extractBodySourceNotes(
    introLines,
    ctx.errors,
    `${ctx.classId}/${featureId}`,
  );
  if (bodySource) {
    const msg = `Unexpected body Source "${bodySource}" on class feature "${featureId}"`;
    ctx.unknownCitations.push(msg);
    ctx.errors.push(msg);
  }
  const introBody = cleanOldSopBody(cleanIntroLines.join("\n"), ctx.cleanCtx);
  const level = resolveFeatureLevel(name, introBody, specialSource);

  ctx.features.push({
    id: featureId,
    name,
    className: ctx.classId,
    level,
    isTraitContainer: true,
    bookSlug: ctx.primaryBook,
    edition: originalEditionForBook(ctx.primaryBook),
    tags: [],
    body: introBody,
  });

  for (const boldBlock of boldBlocks) {
    buildTraitCandidate(
      boldBlock.rawTitle,
      boldBlock.lines,
      featureId,
      {},
      ctx,
    );
  }

  const sphereFeature = ctx.config.sphereSpecFeature;
  ctx.features.push({
    id: sphereFeature.id,
    name: sphereFeature.name,
    className: ctx.classId,
    level: sphereFeature.level,
    isTraitContainer: true,
    bookSlug: ctx.primaryBook,
    edition: originalEditionForBook(ctx.primaryBook),
    tags: [],
    body: "",
  });

  for (const h4Block of h4Blocks) {
    const { mainLines, subBlocks } = splitSphereSubSpecializations(h4Block);
    buildTraitCandidate(
      h4Block.rawTitle,
      mainLines,
      sphereFeature.id,
      { isSphereSpecialization: true },
      ctx,
    );
    for (const subBlock of subBlocks) {
      buildTraitCandidate(
        subBlock.rawTitle,
        subBlock.lines,
        sphereFeature.id,
        {},
        ctx,
      );
    }
  }
}

// ─── Stage 4: Validation & disk collision scanning ───────────────────────────

function readYamlField(filePath, fieldName) {
  if (!fs.existsSync(filePath)) return "";
  const raw = fs.readFileSync(filePath, "utf8");
  const re = new RegExp(`^${fieldName}:\\s*["']?([^"'\\s#]+)["']?`, "m");
  return raw.match(re)?.[1] ?? "";
}

function readFrontmatterEdition(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return "";
  return fm[1].match(/^edition:\s*["']?([^"'\s#]+)["']?/m)?.[1] ?? "";
}

function collectMarkdownFiles(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdownFiles(full, out);
    else if (entry.name.endsWith(".md")) out.push(full);
  }
}

function scanBookClassFamily(bookDir, bookEdition, idMap) {
  const dirs = [
    ["class", path.join(bookDir, "power", "classes")],
    ["class-feature", path.join(bookDir, "power", "class-features")],
    ["class-trait", path.join(bookDir, "power", "class-traits")],
  ];
  for (const [entryType, dirPath] of dirs) {
    const files = [];
    collectMarkdownFiles(dirPath, files);
    for (const filePath of files) {
      const effEdition = readFrontmatterEdition(filePath) || bookEdition;
      if (effEdition !== "original") continue;
      const key = `${entryType}:${path.basename(filePath, ".md")}`;
      const paths = idMap.get(key) ?? new Set();
      paths.add(path.resolve(filePath));
      idMap.set(key, paths);
    }
  }
}

export function scanExistingOriginalClassIds(contentDir) {
  const idMap = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return idMap;
  const bookDirs = fs
    .readdirSync(contentDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(contentDir, entry.name));
  for (const bookDir of bookDirs) {
    const edition = readYamlField(path.join(bookDir, "_book.yaml"), "edition");
    scanBookClassFamily(bookDir, edition, idMap);
  }
  return idMap;
}

export function findBodyArtifacts(body) {
  const hits = [];
  for (const { label, re } of BODY_ARTIFACT_PATTERNS) {
    if (re.test(body)) hits.push(label);
  }
  return hits;
}

const VALID_ID_RE = /^[a-z0-9-]+$/;

function validateEntryIdentityAndBody(entryType, entry, targetPath, ctx) {
  if (!VALID_ID_RE.test(entry.id)) {
    ctx.errors.push(
      `Invalid ${entryType} id "${entry.id}" (must be kebab-case)`,
    );
  }
  if (!entry.name) {
    ctx.errors.push(`Empty name on ${entryType} "${entry.id}"`);
  }
  for (const artifact of findBodyArtifacts(entry.body)) {
    const msg = `Leaked ${artifact} in ${entryType} "${entry.id}"`;
    ctx.bodyArtifacts.push(msg);
    ctx.errors.push(msg);
  }
  if (ctx.contentDir && targetPath) {
    const existing = ctx.existingIds.get(`${entryType}:${entry.id}`);
    if (existing) {
      const resolvedTarget = path.resolve(targetPath);
      for (const diskPath of existing) {
        if (diskPath === resolvedTarget) continue;
        const msg = `Same-edition collision for ${entryType} "${entry.id}": ${diskPath} vs ${resolvedTarget}`;
        ctx.idCollisions.push(msg);
        ctx.errors.push(msg);
      }
    }
  }
}

function validateClassEntries(classEntry, features, traits, ctx) {
  const featureIds = new Set();
  const classTarget = ctx.contentDir
    ? buildClassFilePath(ctx.contentDir, classEntry)
    : null;
  validateEntryIdentityAndBody("class", classEntry, classTarget, ctx);

  for (const feat of features) {
    if (featureIds.has(feat.id)) {
      const msg = `Duplicate feature id "${feat.id}" in ${ctx.classId}`;
      ctx.idCollisions.push(msg);
      ctx.errors.push(msg);
    }
    featureIds.add(feat.id);
    const featTarget = ctx.contentDir
      ? buildFeatureFilePath(ctx.contentDir, feat)
      : null;
    validateEntryIdentityAndBody("class-feature", feat, featTarget, ctx);
  }

  for (const trait of traits) {
    if (!featureIds.has(trait.featureId)) {
      const msg = `Unmapped featureId "${trait.featureId}" on trait "${trait.id}"`;
      ctx.unmappedFeatureIds.push(msg);
      ctx.errors.push(msg);
    }
    const traitTarget = ctx.contentDir
      ? buildTraitFilePath(ctx.contentDir, trait)
      : null;
    validateEntryIdentityAndBody("class-trait", trait, traitTarget, ctx);
  }
}

// ─── Stage 5: Main parse entrypoint ──────────────────────────────────────────

function buildOriginalSafeLinkResolver(contentDir) {
  const baseResolver = buildRepoLinkResolver(contentDir);
  return (rawTarget) => {
    const resolved = baseResolver(rawTarget);
    // Avoid emitting @power:archetype: refs to Ultimate-only archetypes before
    // Original archetypes exist (strict edition isolation in remarkEntryLinks).
    if (resolved?.startsWith("@power:archetype:")) return null;
    return resolved;
  };
}

function createClassParseContext(config, options, cleanCtx) {
  return {
    classId: config.id,
    primaryBook: config.primaryBook,
    config,
    contentDir: options.contentDir ?? null,
    existingIds:
      options.existingIds ?? scanExistingOriginalClassIds(options.contentDir),
    cleanCtx,
    features: [],
    traitsById: new Map(),
    skippedSections: [],
    unexpectedSections: [],
    unknownCitations: [],
    unmappedFeatureIds: [],
    bodyArtifacts: [],
    idCollisions: [],
    reusedTraits: [],
    reusedCsTraits: [],
    errors: [],
  };
}

function isAllowedSkippedClassSection(lower, config) {
  return (
    ALLOWED_SKIPPED_SECTIONS.has(lower) ||
    Boolean(config.allowedSkippedSections?.includes(lower))
  );
}

function classifyTopLevelSection(section, config, state, ctx) {
  const secName = cleanFeatureHeadingName(section.rawTitle);
  const lower = secName.toLowerCase();
  if (lower === "class features") {
    state.classFeaturesSection = section;
    return;
  }
  if (lower === "requirements" && config.isPrestige) {
    state.requirementsSection = section;
    return;
  }
  const extraSpec = config.extraTraitSections?.[lower];
  if (extraSpec) {
    state.extraTraitSections.push({ section, spec: extraSpec });
    return;
  }
  if (isAllowedSkippedClassSection(lower, config)) {
    ctx.skippedSections.push(secName);
    return;
  }
  ctx.unexpectedSections.push(secName);
  ctx.errors.push(`Unexpected top-level section "${secName}" in ${config.id}`);
}

function selectClassSections(sections, config, ctx) {
  const state = {
    classFeaturesSection: null,
    requirementsSection: null,
    extraTraitSections: [],
  };
  for (const section of sections) {
    classifyTopLevelSection(section, config, state, ctx);
  }
  if (!state.classFeaturesSection) {
    ctx.errors.push(`Missing "Class Features" section in ${config.id}`);
  }
  return state;
}

const EMPTY_TABLE_INFO = {
  babProgression: null,
  fortSaveProgression: null,
  refSaveProgression: null,
  willSaveProgression: null,
  classTable: null,
};

function mergeRequirementsBody(introBody, requirementsSection, cleanCtx) {
  if (!requirementsSection) return introBody;
  const reqBody = cleanOldSopBody(
    requirementsSection.lines.join("\n"),
    cleanCtx,
  );
  if (!reqBody) return introBody;
  const reqBlock = `### Requirements\n\n${reqBody}`;
  return introBody ? `${introBody}\n\n${reqBlock}` : reqBlock;
}

function assembleClassEntry(config, statBlock, tableInfo, body) {
  const table = tableInfo ?? EMPTY_TABLE_INFO;
  return {
    id: config.id,
    name: config.name,
    subtitle: config.subtitle,
    description: config.description,
    bookSlug: config.primaryBook,
    edition: originalEditionForBook(config.primaryBook),
    casterTier: config.casterTier,
    isPrestige: config.isPrestige,
    maxLevel: config.maxLevel,
    hitDie: statBlock.hitDie,
    alignment: statBlock.alignment,
    startingWealth: statBlock.startingWealth,
    skillRanks: statBlock.skillRanks,
    classSkills: statBlock.classSkills,
    babProgression: table.babProgression,
    fortSaveProgression: table.fortSaveProgression,
    refSaveProgression: table.refSaveProgression,
    willSaveProgression: table.willSaveProgression,
    classTable: table.classTable,
    tags: config.tags ?? [],
    body,
  };
}

export function parseOldSopClass(rawText, config, options = {}) {
  const unmappedLinks = new Set();
  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildOriginalSafeLinkResolver(
        options.linkContentDir ?? DEFAULT_CONTENT_DIR,
      ),
    unmappedLinks,
  };
  const ctx = createClassParseContext(config, options, cleanCtx);
  const { introLines, sections } = splitTopLevelSections(
    preprocessClassSource(rawText),
  );
  const statBlock = parseStatBlock(
    introLines.join("\n"),
    cleanCtx,
    ctx.errors,
    Boolean(config.isPrestige),
  );
  const { classFeaturesSection, requirementsSection, extraTraitSections } =
    selectClassSections(sections, config, ctx);
  const tableInfo = classFeaturesSection
    ? parseProgressionTable(classFeaturesSection.lines, ctx.errors, {
        maxLevel: config.maxLevel ?? 20,
        isPrestige: Boolean(config.isPrestige),
        hasCasting: config.casterTier !== "none",
      })
    : null;

  if (classFeaturesSection && tableInfo) {
    const { featureBlocks } = splitFeatureBlocks(classFeaturesSection.lines);
    if (featureBlocks.length === 0) {
      ctx.errors.push(`No class features found in ${config.id}`);
    }
    for (const block of featureBlocks) {
      processStandardFeatureBlock(
        block,
        tableInfo.classTable.specialSource,
        ctx,
      );
    }
  }
  for (const { section, spec } of extraTraitSections) {
    processExtraTraitSection(section, spec, ctx);
  }

  const classBody = mergeRequirementsBody(
    statBlock.body,
    requirementsSection,
    cleanCtx,
  );
  const classEntry = assembleClassEntry(
    config,
    statBlock,
    tableInfo,
    classBody,
  );
  const traits = [...ctx.traitsById.values()];
  validateClassEntries(classEntry, ctx.features, traits, ctx);

  return {
    classEntry,
    features: ctx.features,
    traits,
    skippedSections: ctx.skippedSections,
    unexpectedSections: ctx.unexpectedSections,
    unknownCitations: ctx.unknownCitations,
    unmappedFeatureIds: ctx.unmappedFeatureIds,
    bodyArtifacts: ctx.bodyArtifacts,
    idCollisions: ctx.idCollisions,
    reusedTraits: ctx.reusedTraits,
    reusedCsTraits: ctx.reusedCsTraits,
    unmappedLinks: [...unmappedLinks].sort(),
    errors: ctx.errors,
  };
}

export function parseOldTechnomancyIncanterOption(rawText, options = {}) {
  const unmappedLinks = new Set();
  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildOriginalSafeLinkResolver(
        options.linkContentDir ?? DEFAULT_CONTENT_DIR,
      ),
    unmappedLinks,
  };
  const preprocessed = preprocessClassSource(rawText);
  const lines = preprocessed.split("\n");
  const start = lines.findIndex((line) =>
    /^\+{2}\*?\s+Incanter Sphere Specialization\s*$/i.test(line.trim()),
  );
  if (start === -1) {
    return {
      trait: null,
      errors: ["Missing Incanter Sphere Specialization section"],
    };
  }
  const sectionLines = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const heading = parseHeadingLine(lines[i].trim());
    if (heading && heading.level <= 2) break;
    sectionLines.push(lines[i]);
  }
  const { blocks } = splitTraitSubBlocks(sectionLines, 4);
  const techBlock = blocks.find(
    (b) => parseTraitHeading(b.rawTitle).slug === "technomancy",
  );
  if (!techBlock) {
    return {
      trait: null,
      errors: ["Missing Technomancy specialization block"],
    };
  }
  const body = cleanOldSopBody(techBlock.lines.join("\n"), cleanCtx);
  const errors = findBodyArtifacts(body).map(
    (art) => `Leaked ${art} in incanter-sphere-specialization-technomancy`,
  );
  return {
    trait: {
      id: "incanter-sphere-specialization-technomancy",
      name: "Technomancy Sphere Specialization",
      className: "incanter",
      featureId: "incanter-list-of-sphere-specializations",
      bookSlug: "arcforge-campaign-setting-spheres-of-influence",
      edition: undefined,
      requires: null,
      tags: [],
      body,
    },
    errors,
  };
}

// ─── Stage 6: Markdown + YAML rendering & file planning ──────────────────────

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

export function renderClassMarkdown(cls) {
  const fm = [
    "---",
    `id: ${yamlQuote(cls.id)}`,
    `name: ${yamlQuote(cls.name)}`,
  ];
  if (cls.edition) fm.push(`edition: ${yamlQuote(cls.edition)}`);
  if (cls.subtitle) fm.push(`subtitle: ${yamlQuote(cls.subtitle)}`);
  if (cls.description) fm.push(`description: ${yamlQuote(cls.description)}`);
  fm.push(`tags: ${fmArray(cls.tags ?? [])}`);
  if (cls.isPrestige) fm.push("isPrestige: true");
  if (cls.maxLevel) fm.push(`maxLevel: ${cls.maxLevel}`);
  fm.push(`hitDie: ${cls.hitDie}`);
  if (cls.alignment) fm.push(`alignment: ${yamlQuote(cls.alignment)}`);
  if (cls.startingWealth) {
    fm.push(`startingWealth: ${yamlQuote(cls.startingWealth)}`);
  }
  fm.push(`skillRanks: ${cls.skillRanks}`);
  if (cls.casterTier) fm.push(`casterTier: ${yamlQuote(cls.casterTier)}`);
  fm.push("classSkills:");
  for (const skill of cls.classSkills) {
    fm.push(`  - ${skill.includes(",") ? yamlQuote(skill) : skill}`);
  }
  fm.push(`babProgression: ${yamlQuote(cls.babProgression)}`);
  fm.push(`fortSaveProgression: ${cls.fortSaveProgression}`);
  fm.push(`refSaveProgression: ${cls.refSaveProgression}`);
  fm.push(`willSaveProgression: ${cls.willSaveProgression}`);
  if (cls.classTable) {
    fm.push(`classTable: ${yamlQuote(JSON.stringify(cls.classTable))}`);
  }
  fm.push("---");
  return cls.body ? `${fm.join("\n")}\n\n${cls.body}\n` : `${fm.join("\n")}\n`;
}

export function renderClassFeatureMarkdown(feat) {
  const fm = [
    "---",
    `id: ${yamlQuote(feat.id)}`,
    `name: ${yamlQuote(feat.name)}`,
  ];
  if (feat.edition) fm.push(`edition: ${yamlQuote(feat.edition)}`);
  fm.push(`level: ${feat.level}`);
  fm.push(`tags: ${fmArray(feat.tags ?? [])}`);
  if (feat.isTraitContainer) fm.push("isTraitContainer: true");
  fm.push("---");
  return feat.body
    ? `${fm.join("\n")}\n\n${feat.body}\n`
    : `${fm.join("\n")}\n`;
}

export function renderClassTraitMarkdown(trait) {
  const fm = [
    "---",
    `id: ${yamlQuote(trait.id)}`,
    `name: ${yamlQuote(trait.name)}`,
  ];
  if (trait.edition) fm.push(`edition: ${yamlQuote(trait.edition)}`);
  fm.push(`tags: ${fmArray(trait.tags ?? [])}`);
  fm.push(`featureId: ${yamlQuote(trait.featureId)}`);
  if (trait.requires) fm.push(`requires: ${yamlQuote(trait.requires)}`);
  fm.push("---");
  return trait.body
    ? `${fm.join("\n")}\n\n${trait.body}\n`
    : `${fm.join("\n")}\n`;
}

export function buildClassFilePath(contentDir, cls) {
  return path.join(
    contentDir,
    cls.bookSlug,
    "power",
    "classes",
    `${cls.id}.md`,
  );
}

export function buildFeatureFilePath(contentDir, feat) {
  return path.join(
    contentDir,
    feat.bookSlug,
    "power",
    "class-features",
    feat.className,
    `${feat.id}.md`,
  );
}

export function buildTraitFilePath(contentDir, trait) {
  return path.join(
    contentDir,
    trait.bookSlug,
    "power",
    "class-traits",
    trait.className,
    `${trait.id}.md`,
  );
}

export function buildOutputPlan(parsed, contentDir) {
  const plan = [
    {
      entryType: "class",
      bookSlug: parsed.classEntry.bookSlug,
      filePath: buildClassFilePath(contentDir, parsed.classEntry),
      content: renderClassMarkdown(parsed.classEntry),
    },
  ];
  for (const feat of parsed.features) {
    plan.push({
      entryType: "class-feature",
      bookSlug: feat.bookSlug,
      filePath: buildFeatureFilePath(contentDir, feat),
      content: renderClassFeatureMarkdown(feat),
    });
  }
  for (const trait of parsed.traits) {
    plan.push({
      entryType: "class-trait",
      bookSlug: trait.bookSlug,
      filePath: buildTraitFilePath(contentDir, trait),
      content: renderClassTraitMarkdown(trait),
    });
  }
  return plan;
}

function isBlockedProtectedWrite(item) {
  if (PROTECTED_BOOKS.has(item.bookSlug)) return true;
  if (item.bookSlug !== "champions-of-the-spheres") return false;
  return !ALL_EMITTED_CS_BASENAMES.has(path.basename(item.filePath));
}

function writeSingleItem(item, mode) {
  if (isBlockedProtectedWrite(item)) {
    throw new Error(
      `Refusing to write to protected book "${item.bookSlug}": ${item.filePath}`,
    );
  }
  if (mode === "dry-run") return "written";
  const alreadyMatches =
    fs.existsSync(item.filePath) &&
    fs.readFileSync(item.filePath, "utf8") === item.content;
  if (alreadyMatches) return "unchanged";
  fs.mkdirSync(path.dirname(item.filePath), { recursive: true });
  fs.writeFileSync(item.filePath, item.content, "utf8");
  return "written";
}

export function writeOutputPlan(plan, mode) {
  const counts = { written: 0, unchanged: 0 };
  for (const item of plan) {
    counts[writeSingleItem(item, mode)] += 1;
  }
  return counts;
}

// ─── Stage 7: CLI runner ─────────────────────────────────────────────────────

const CLI_VALUE_HANDLERS = {
  "--classes": (opts, value) => {
    opts.classes.push(
      ...value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  },
  "--archive": (opts, value) => {
    opts.archiveDir = value;
  },
  "--out": (opts, value) => {
    opts.contentDir = value;
  },
};

function applyCliArg(arg, nextVal, opts) {
  if (arg === "--write" || arg === "--dry-run") {
    opts.mode = arg.slice(2);
    return 0;
  }
  if (arg === "--technomancy") {
    opts.includeTechnomancy = true;
    return 0;
  }
  const handler = CLI_VALUE_HANDLERS[arg];
  if (handler && nextVal) {
    handler(opts, nextVal);
    return 1;
  }
  if (!arg.startsWith("-")) opts.classes.push(arg);
  return 0;
}

function parseCliArgs(argv) {
  const opts = {
    mode: "dry-run",
    classes: [],
    includeTechnomancy: false,
    archiveDir: DEFAULT_ARCHIVE_DIR,
    contentDir: DEFAULT_CONTENT_DIR,
  };
  for (let i = 0; i < argv.length; i += 1) {
    i += applyCliArg(argv[i], argv[i + 1], opts);
  }
  if (opts.classes.length === 0 && !opts.includeTechnomancy) {
    opts.classes = Object.keys(OLD_CLASS_CONFIGS);
  }
  return opts;
}

function countByBook(plan) {
  const counts = {};
  for (const item of plan) {
    counts[item.bookSlug] = (counts[item.bookSlug] ?? 0) + 1;
  }
  return counts;
}

function logClassReport(classId, parsed, plan, writeResult) {
  console.log(
    `[${classId}] features=${parsed.features.length} traits=${parsed.traits.length} reused=${parsed.reusedTraits.length} files=${plan.length} written=${writeResult.written} unchanged=${writeResult.unchanged} books=${JSON.stringify(countByBook(plan))}`,
  );
  if (parsed.reusedTraits.length > 0) {
    const labels = parsed.reusedTraits.map((r) => `${r.id} (${r.bookSlug})`);
    console.log(`  REUSED: ${labels.join(", ")}`);
  }
  if (parsed.unmappedLinks.length > 0) {
    console.log(`  UNMAPPED LINKS: ${parsed.unmappedLinks.join(" | ")}`);
  }
  for (const err of parsed.errors) console.error(`  ERROR: ${err}`);
}

function runTechnomancyOption(opts) {
  const raw = fs.readFileSync(
    path.join(opts.archiveDir, "old-technomancy.txt"),
    "utf8",
  );
  const { trait, errors } = parseOldTechnomancyIncanterOption(raw, {
    linkContentDir: opts.contentDir,
  });
  if (errors.length > 0 || !trait) {
    for (const err of errors) console.error(`  ERROR: ${err}`);
    return { ok: false, plan: [] };
  }
  return {
    ok: true,
    plan: [
      {
        entryType: "class-trait",
        bookSlug: trait.bookSlug,
        filePath: buildTraitFilePath(opts.contentDir, trait),
        content: renderClassTraitMarkdown(trait),
      },
    ],
  };
}

function parseSingleClassRun(classId, opts, existingIds) {
  const config = OLD_CLASS_CONFIGS[classId];
  if (!config) {
    console.error(`Unknown Original SoP class: "${classId}"`);
    process.exit(1);
  }
  const sourcePath = path.join(opts.archiveDir, config.sourceFile);
  const raw = fs.readFileSync(sourcePath, "utf8");
  const parsed = parseOldSopClass(raw, config, {
    contentDir: opts.contentDir,
    existingIds,
  });
  return { classId, parsed, plan: buildOutputPlan(parsed, opts.contentDir) };
}

function abortOnValidationErrors(runs) {
  for (const run of runs) {
    logClassReport(run.classId, run.parsed, run.plan, {
      written: 0,
      unchanged: 0,
    });
  }
  console.error("Aborting before writing files: validation errors found.");
  process.exit(1);
}

function writeAllRuns(runs, techRun, mode) {
  for (const run of runs) {
    const result = writeOutputPlan(run.plan, mode);
    logClassReport(run.classId, run.parsed, run.plan, result);
  }
  if (!techRun) return;
  const result = writeOutputPlan(techRun.plan, mode);
  console.log(
    `[technomancy-incanter] files=${techRun.plan.length} written=${result.written} unchanged=${result.unchanged}`,
  );
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const existingIds = scanExistingOriginalClassIds(opts.contentDir);
  const runs = opts.classes.map((classId) =>
    parseSingleClassRun(classId, opts, existingIds),
  );
  const techRun = opts.includeTechnomancy ? runTechnomancyOption(opts) : null;
  const hasErrors =
    runs.some((run) => run.parsed.errors.length > 0) ||
    (techRun !== null && !techRun.ok);
  if (hasErrors) abortOnValidationErrors(runs);
  writeAllRuns(runs, techRun, opts.mode);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
