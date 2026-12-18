#!/usr/bin/env node
/**
 * Two-phase deterministic converter: Wikidot `polished-dark` and `drs-feats`
 * archive pages -> Markdown entries in `diamond-polished-spheres-dark-sphere`.
 *
 * Usage:
 *   bun scripts/parse-polished-dark.mjs [--dry-run | --write]
 *     [--archive-dir <dir>] [--content-dir <dir>]
 *
 * Defaults to `--dry-run`.
 * Phase 1 builds every entry in memory and validates it (ids, tags, links,
 * leftover Wikidot markup, and word-for-word prose conservation).
 * Phase 2 writes files only when Phase 1 found no error. Exit code 1 and zero
 * writes otherwise.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import {
  convertArchiveBody,
  formatArchiveEntry,
  slugifyArchiveId,
} from "./lib/wikidot-archive.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const ARCHIVE_DIR_CANDIDATES = [
  path.resolve(__dirname, "../../spheresofpower-wikidot-archive/pages"),
  "/tmp/spheresofpower-wikidot-archive/pages",
];

export const BOOK = "diamond-polished-spheres-dark-sphere";
const POWER_DIR = `${BOOK}/power`;
const HARD_BREAK = "\u0001";
const SYSTEMS_WITH_ARCHETYPES = ["power", "might", "guile", "champions"];

/** Expected ids per entry kind. Phase 1 fails on any missing or extra id. */
export const EXPECTED_IDS = {
  base: ["cloak", "gloom"],
  basicTalent: [
    "clinging-darkness",
    "darkness-mastery",
    "mass-darkness",
    "rapid-darkness",
    "refined-darkness",
    "shadow-stash",
    "shaped-darkness",
    "cloaking-darkness",
    "debilitating-darkness",
    "deeper-darkness",
    "distorting-darkness",
    "emotive-darkness",
    "hindering-darkness",
    "killers-darkness",
    "living-darkness",
    "manifest-darkness",
    "stalkers-darkness",
    "travelers-darkness",
    "tricksters-darkness",
  ],
  advancedTalent: [
    "absolute-darkness",
    "deadly-darkness",
    "eternal-darkness",
    "living-darkness-mastery",
    "master-of-shadows",
    "one-with-darkness",
    "stygian-darkness",
  ],
  drawback: [
    "black-spot",
    "contact-dark",
    "darkness-speciality",
    "light-fearing",
    "personal-darkness",
    "selective-melding",
    "singular-shade",
    "shadowed-brew",
    "shadowy-storage",
  ],
  feat: [
    "aura-of-mystery",
    "blackened-terrain",
    "dark-portal",
    "shadow-boxer",
    "shadow-feast",
    "shadow-lurk-expert",
    "dark-monuments",
    "ecliptic-transformation",
    "guarding-dark",
    "minions-of-the-deathlord",
    "night-sky",
    "nightmare-caller",
    "paranoia-agent",
    "seeing-shadows",
    "shadow-defender",
    "umbral-transposition",
    "twilight-adept",
  ],
  archetype: [
    "darkthrone",
    "ebonmage",
    "night-terror",
    "sablesavant",
    "shadowsinger",
  ],
};

const SECTION_MODES = new Map([
  ["Dark Talents", { mode: "talent", tier: "basic" }],
  ["Cloak and Gloom Talents", { mode: "talent", tier: "basic" }],
  ["Advanced Dark Talents", { mode: "talent", tier: "advanced" }],
  ["Sphere-Specific Drawbacks", { mode: "drawback" }],
  ["Dark (Polished) Sphere Feats", { mode: "feat", featKind: "dark" }],
  ["Dual Sphere Feats", { mode: "feat", featKind: "dual" }],
  ["Teamwork Feats", { mode: "feat", featKind: "teamwork" }],
  ["Archetypes Utilizing the Polished Dark Sphere", { mode: "archetype" }],
]);
const ENTRY_LEVEL = { talent: 3, drawback: 4, feat: 4, archetype: 2 };
const BASE_ABILITY_TITLES = new Set(["Cloak", "Gloom"]);
const BODY_SECTION_TITLES = new Set([
  "Conflicting Effects: Darkness and Light",
  "Dark Sphere-Specific Tags",
]);
const DUAL_RULES_HEADING = "Dual Sphere Feats";
const ARCHETYPE_HEADING = "Archetypes Utilizing the Polished Dark Sphere";

const SPHERE_SECTION_DEFINITIONS = [
  {
    label: "Talents",
    categories: [
      {
        label: "Dark Talents",
        tiers: ["basic"],
        excludeTags: ["blot", "darkness", "meld", "shadow"],
      },
      {
        label: "Cloak and Gloom Talents",
        tiers: ["basic"],
        tags: ["blot", "darkness", "meld", "shadow"],
      },
      { label: "Advanced Dark Talents", tiers: ["advanced"] },
    ],
  },
  {
    label: "Feats",
    categories: [
      {
        label: "Dark Feats",
        tiers: ["feat"],
        excludeTags: ["dual-sphere", "teamwork"],
      },
      {
        label: "Dual Sphere Feats",
        tiers: ["feat"],
        tags: ["dual-sphere"],
      },
      { label: "Teamwork Feats", tiers: ["feat"], tags: ["teamwork"] },
    ],
  },
];

// ─── Line helpers ─────────────────────────────────────────────────────────────

const HEADING_RE = /^(\+{1,6})\*?\s+(.*?)\s*$/;
const STRUCTURAL_TAIL_RE = /^\[\[\/?(?:tab|tabview|include)\b/i;
const ITALIC_LINK_RE = /\/\/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]\/\//g;

const isBlank = (line) => line === undefined || line.trim() === "";
const isBullet = (line) => /^\s*[*-]\s/.test(line);
const isHeadingLine = (line) => /^\+{1,6}\*?\s/.test(line.trim());
const isTableLine = (line) => line.trim().startsWith("||");
const isRule = (line) => /^(?:-{3,}|~{4,}|={3,})$/.test(line.trim());

function cleanTitle(raw) {
  return normalizeQuotes(raw)
    .replace(/##[0-9a-fA-F]{6}\|(.*)##/, "$1")
    .replace(/\[\[\[([^\]|]+)\]\]\]/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function trimUnitLines(lines) {
  const kept = lines.filter((line) => !STRUCTURAL_TAIL_RE.test(line.trim()));
  while (kept.length > 0 && (isBlank(kept.at(-1)) || isRule(kept.at(-1)))) {
    kept.pop();
  }
  while (kept.length > 0 && isBlank(kept[0])) kept.shift();
  return kept;
}

// ─── Block parsing ────────────────────────────────────────────────────────────

/** Split raw Wikidot text into heading-delimited blocks. */
export function splitBlocks(text) {
  const blocks = [{ level: 0, rawTitle: "", title: "", lines: [] }];
  for (const line of String(text).replace(/\r\n?/g, "\n").split("\n")) {
    const match = HEADING_RE.exec(line);
    if (!match) {
      blocks.at(-1).lines.push(line);
      continue;
    }
    const rawTitle = match[2].replace(/\*\*/g, "").trim();
    blocks.push({
      level: match[1].length,
      rawTitle,
      title: cleanTitle(rawTitle),
      lines: [],
    });
  }
  return blocks;
}

function unitEnd(blocks, index) {
  const { level } = blocks[index];
  let end = index + 1;
  while (end < blocks.length && blocks[end].level > level) end++;
  return end;
}

/** The block's own lines plus all nested blocks (headings kept as Wikidot). */
function unitLines(blocks, index, end) {
  const lines = [...blocks[index].lines];
  for (let i = index + 1; i < end; i++) {
    lines.push(`${"+".repeat(blocks[i].level)} ${blocks[i].rawTitle}`);
    lines.push(...blocks[i].lines);
  }
  return trimUnitLines(lines);
}

function makeUnit(blocks, index) {
  const end = unitEnd(blocks, index);
  return {
    level: blocks[index].level,
    title: blocks[index].title,
    rawTitle: blocks[index].rawTitle,
    lines: unitLines(blocks, index, end),
    end,
  };
}

function newExtraction() {
  return {
    preface: [],
    bases: [],
    bodySections: [],
    dualIntro: [],
    talents: [],
    drawbacks: [],
    feats: [],
    archetypes: [],
  };
}

function applySectionMode(blocks, index, state, out) {
  const config = SECTION_MODES.get(blocks[index].title);
  state.mode = config.mode;
  state.tier = config.tier;
  state.featKind = config.featKind;
  if (config.featKind === "dual") {
    out.dualIntro = trimUnitLines(blocks[index].lines);
  }
  return index + 1;
}

function classifyEntry(unit, state, out) {
  const entry = { ...unit, tier: state.tier, featKind: state.featKind };
  const target = { talent: out.talents, drawback: out.drawbacks };
  (target[state.mode] ?? out[`${state.mode}s`]).push(entry);
}

function extractBlock(blocks, index, state, out) {
  const block = blocks[index];
  if (block.level === 0) {
    out.preface.push(...block.lines);
    return index + 1;
  }
  if (SECTION_MODES.has(block.title) && block.level <= 2) {
    return applySectionMode(blocks, index, state, out);
  }
  const unit = makeUnit(blocks, index);
  if (block.level === 2 && BASE_ABILITY_TITLES.has(block.title)) {
    out.bases.push(unit);
  } else if (block.level === 2 && BODY_SECTION_TITLES.has(block.title)) {
    out.bodySections.push(unit);
  } else if (block.level === ENTRY_LEVEL[state.mode]) {
    classifyEntry(unit, state, out);
  } else {
    throw new Error(
      `Unclassified heading level ${block.level}: "${block.title}" (mode ${state.mode})`,
    );
  }
  return unit.end;
}

/** Walk all blocks and sort them into entry kinds. */
export function extractUnits(blocks) {
  const out = newExtraction();
  const state = { mode: "preface" };
  let index = 0;
  while (index < blocks.length) {
    index = extractBlock(blocks, index, state, out);
  }
  return out;
}

// ─── Body conversion ──────────────────────────────────────────────────────────

function isBreakable(line) {
  return (
    !isBlank(line) &&
    !isHeadingLine(line) &&
    !isTableLine(line) &&
    !isRule(line)
  );
}

function continuesParagraph(line) {
  return (
    !isBlank(line) &&
    !isHeadingLine(line) &&
    !isBullet(line) &&
    !isTableLine(line) &&
    !isRule(line)
  );
}

/** Wikidot renders every newline as a break; keep those as Markdown hard breaks. */
function markHardBreaks(lines) {
  return lines.map((line, i) =>
    isBreakable(line) && continuesParagraph(lines[i + 1])
      ? `${line.trimEnd()}${HARD_BREAK}`
      : line,
  );
}

const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const FOOTNOTE_LINE_RE = /^\^\^\*\*(\d+):\*\*\s*(.*)\^\^$/;
const SUPERSCRIPT_RE = /\^\^(\d+)\^\^/g;

/** Render digits as Unicode superscripts so no raw HTML reaches the Markdown. */
function toSuperscript(digits) {
  return [...digits].map((digit) => SUPERSCRIPT_DIGITS[Number(digit)]).join("");
}

/** Turn Wikidot `^^1^^` marks and `^^**1:** note^^` lines into Unicode notation. */
function convertSuperscripts(line) {
  const footnote = FOOTNOTE_LINE_RE.exec(line.trim());
  if (footnote) return `${toSuperscript(footnote[1])} ${footnote[2].trim()}`;
  return line.replace(SUPERSCRIPT_RE, (_, digits) => toSuperscript(digits));
}

function prepareLine(line) {
  const heading = isHeadingLine(line) ? line.replace(/\*\*/g, "") : line;
  return convertSuperscripts(heading)
    .replace(ITALIC_LINK_RE, "[*$2*]($1)")
    .replace(
      "**If Using //Spheres of Guile**//",
      "**If Using *Spheres of Guile***",
    )
    .replace(/\[\[\[[^|\]]+\|\s*([^\]]+)\]\]\]/g, "$1");
}

function shiftHeadings(markdown, shift) {
  if (shift === 0) return markdown;
  return markdown
    .split("\n")
    .map((line) => line.replace(/^(#{2,5}) /, `$1${"#".repeat(shift)} `))
    .join("\n");
}

/** Convert Wikidot lines to Markdown (`headingShift` deepens nested headings). */
export function convertLines(lines, { headingShift = 0 } = {}) {
  const prepared = markHardBreaks(lines.map(prepareLine));
  const markdown = convertArchiveBody(prepared.join("\n"));
  return shiftHeadings(markdown.split(HARD_BREAK).join("  "), headingShift);
}

// ─── Word conservation ────────────────────────────────────────────────────────

/** Lowercase alphanumeric tokens, ignoring link targets and markup. */
export function tokenize(text) {
  const plain = String(text)
    .replace(/\[(https?:\/\/[^\s\]]+)\s+/g, "[")
    .replace(/\]\((?:https?:\/\/|@)[^)]*\)/g, "]")
    .replace(/\[\[\[[^\]|]*\|/g, "")
    .replace(/##[0-9a-fA-F]{6}\|/g, "")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => ` ${SUPERSCRIPT_DIGITS.indexOf(c)} `);
  return (plain.match(/[a-z0-9]+/gi) ?? []).map((t) => t.toLowerCase());
}

function countTokens(tokens) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

/** Tokens present in `expected` but not `actual`, and vice versa. */
export function diffTokens(expected, actual) {
  const want = countTokens(expected);
  const have = countTokens(actual);
  const missing = [];
  const extra = [];
  for (const [token, n] of want) {
    if ((have.get(token) ?? 0) < n) missing.push(token);
  }
  for (const [token, n] of have) {
    if ((want.get(token) ?? 0) < n) extra.push(token);
  }
  return { missing, extra };
}

// ─── Entry builders ───────────────────────────────────────────────────────────

const toTagId = (raw) => raw.trim().toLowerCase().replace(/\s+/g, "-");

/** Split `Name (a, b) [c d]` into a name plus tag ids. */
export function parseHeading(title) {
  const match = /^(.*?)\s*(?:\(([^)]*)\))?\s*(?:\[([^\]]*)\])?$/.exec(title);
  const name = match[1].trim();
  const tags = [
    ...(match[2] ? match[2].split(",") : []),
    ...(match[3] ? match[3].split(",") : []),
  ]
    .map(toTagId)
    .filter(Boolean);
  return { name, tags };
}

function makeEntry({ kind, relPath, id, name, extra, body, unit }) {
  return {
    kind,
    id,
    name,
    relPath,
    extra,
    body,
    sourceLines: unit
      ? [`${"+".repeat(unit.level)} ${unit.rawTitle}`, ...unit.lines]
      : [],
    content: formatArchiveEntry({ id, name, extraFrontmatter: extra, body }),
  };
}

function bodyOf(unit) {
  return convertLines(unit.lines, { headingShift: 1 });
}

function buildBase(unit) {
  const { name } = parseHeading(unit.title);
  const id = slugifyArchiveId(name);
  return makeEntry({
    kind: "base",
    id,
    name,
    relPath: `${POWER_DIR}/spheres/dark/talents/${id}.md`,
    extra: { tier: "base", tags: [] },
    body: bodyOf(unit),
    unit,
  });
}

function buildTalent(unit) {
  const { name, tags } = parseHeading(unit.title);
  const id = slugifyArchiveId(name);
  const kind = unit.tier === "advanced" ? "advancedTalent" : "basicTalent";
  return makeEntry({
    kind,
    id,
    name,
    relPath: `${POWER_DIR}/spheres/dark/talents/${id}.md`,
    extra: { tier: unit.tier, tags },
    body: bodyOf(unit),
    unit,
  });
}

/** Names of drawbacks mentioned on the `**Incompatible:**` line. */
function incompatibleIds(unit, drawbackNames) {
  const line = unit.lines.find((l) => /^\*\*Incompatible:\*\*/.test(l.trim()));
  if (!line) return [];
  const text = normalizeQuotes(line).toLowerCase();
  return drawbackNames
    .filter(({ id }) => id !== slugifyArchiveId(parseHeading(unit.title).name))
    .filter(({ name }) => text.includes(name.toLowerCase()))
    .map(({ id }) => id);
}

function buildDrawback(unit, drawbackNames) {
  const { name, tags } = parseHeading(unit.title);
  const id = slugifyArchiveId(name);
  const extra = {};
  const incompatible = incompatibleIds(unit, drawbackNames);
  if (incompatible.length > 0) extra.incompatible = incompatible;
  if (id === "shadowy-storage") extra.grants = [{ id: "shadow-stash" }];
  if (id === "darkness-speciality") extra.repeat = { max: 2 };
  if (tags.length > 0) extra.tags = tags;
  return makeEntry({
    kind: "drawback",
    id,
    name,
    relPath: `${POWER_DIR}/casting-traditions/drawbacks/spheres/dark/${id}.md`,
    extra,
    body: convertLines(unit.lines, { headingShift: 1 }),
    unit,
  });
}

/** The one non-Dark sphere named in a dual sphere feat's prerequisites. */
export function dualSphereOf(unit) {
  const prereq = unit.lines.find((l) => /^\*\*Prerequisites?:\*\*/.test(l));
  const spheres = [...(prereq ?? "").matchAll(/\b([A-Z][a-z]+) sphere\b/g)]
    .map((m) => m[1].toLowerCase())
    .filter((sphere) => sphere !== "dark");
  return spheres.length === 1 ? spheres[0] : undefined;
}

function buildFeat(unit) {
  const { name, tags } = parseHeading(unit.title);
  const id = slugifyArchiveId(name);
  const dualSphere = tags.includes("dual-sphere") ? dualSphereOf(unit) : null;
  const extra = { sphere: "dark" };
  if (dualSphere) extra.dualSphere = dualSphere;
  extra.tags = tags;
  extra.tier = "feat";
  const folder = unit.featKind === "teamwork" ? "teamwork" : "dark";
  return makeEntry({
    kind: "feat",
    id,
    name,
    relPath: `${POWER_DIR}/feats/${folder}/${id}.md`,
    extra,
    body: bodyOf(unit),
    unit,
  });
}

/** Build the `defiant-magic` feat from the DRS feats page. */
export function buildDefiantMagic(blocks) {
  const block = blocks.findIndex((b) => b.title === "Defiant Magic");
  if (block < 0) throw new Error("drs-feats: Defiant Magic heading not found");
  const unit = makeUnit(blocks, block);
  const id = slugifyArchiveId(unit.title);
  return makeEntry({
    kind: "defiantMagic",
    id,
    name: unit.title,
    relPath: `${POWER_DIR}/feats/general/${id}.md`,
    extra: { tier: "feat", tags: [] },
    body: convertLines(unit.lines, { headingShift: 1 }),
    unit,
  });
}

// ─── Sphere entry ─────────────────────────────────────────────────────────────

const PREFACE_BOILERPLATE_OPEN = /^\[\[(?:module|div)\b/i;
const PREFACE_BOILERPLATE_CLOSE = /^\[\[\/(?:module|div)\]\]/i;
const PREFACE_DROP_RE =
  /^(?:title:|\[\[(?:\/?toc|\/?tabview|\/?tab\b)|\[\[\/?=\]\])/i;

/** Intro prose of the sphere page, with Wikidot modules and promo removed. */
export function prefaceProse(lines) {
  const kept = [];
  let depth = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (PREFACE_BOILERPLATE_OPEN.test(trimmed)) depth++;
    else if (PREFACE_BOILERPLATE_CLOSE.test(trimmed))
      depth = Math.max(0, depth - 1);
    else if (depth === 0 && !PREFACE_DROP_RE.test(trimmed) && !isBlank(line)) {
      kept.push(line);
    }
  }
  return kept;
}

function archetypeLink(id, contentDir, errors) {
  const systems = SYSTEMS_WITH_ARCHETYPES.filter((system) =>
    fs.existsSync(
      path.join(contentDir, BOOK, system, "archetypes", `${id}.md`),
    ),
  );
  if (systems.length !== 1) {
    errors.push(
      `Archetype "${id}" must exist in exactly one system of ${BOOK} (found ${systems.length}).`,
    );
    return `@power:archetype:${id}`;
  }
  return `@${systems[0]}:archetype:${id}`;
}

function archetypeLines(units, contentDir, errors) {
  const lines = [`++ ${ARCHETYPE_HEADING}`, ""];
  for (const unit of units) {
    const id = slugifyArchiveId(unit.title);
    const link = archetypeLink(id, contentDir, errors);
    const text = unit.lines.map((l) => l.trim()).join(" ");
    lines.push(`* **[${unit.title}](${link}):** ${text}`, "");
  }
  return lines;
}

const SPHERE_DESCRIPTION =
  "You learn to create, manipulate, and shape darkness.";

function sphereSourceLines(extraction, contentDir, errors) {
  const lines = prefaceProse(extraction.preface)
    .filter((line) => line.trim() !== `//${SPHERE_DESCRIPTION}//`)
    .flatMap((line) => [line, ""]);
  for (const unit of extraction.bases) lines.push(`[${unit.title}]`, "");
  for (const unit of extraction.bodySections) {
    lines.push(`++ ${unit.rawTitle}`, ...unit.lines, "");
  }
  if (extraction.dualIntro.length > 0) {
    lines.push(`++ ${DUAL_RULES_HEADING}`, "", ...extraction.dualIntro, "");
  }
  lines.push(...archetypeLines(extraction.archetypes, contentDir, errors));
  return lines;
}

function buildSphere(extraction, contentDir, errors) {
  const sourceLines = sphereSourceLines(extraction, contentDir, errors);
  const extra = {
    icon: "dark",
    description: SPHERE_DESCRIPTION,
    tags: [],
    sectionDefinitions: SPHERE_SECTION_DEFINITIONS,
  };
  const body = convertLines(sourceLines);
  return {
    ...makeEntry({
      kind: "sphere",
      id: "dark",
      name: "Dark",
      relPath: `${POWER_DIR}/spheres/dark/dark.md`,
      extra,
      body,
    }),
    sourceLines,
  };
}

// ─── Phase 1: validation ──────────────────────────────────────────────────────

const LEFTOVER_MARKUP_RULES = [
  [/\[\[|\]\]/, "Wikidot [[ ]] tag"],
  [/(?:^|[^:/a-zA-Z0-9])\/\/[^\s/][^/\n]+\/\//m, "Wikidot //italic//"],
  [/\^\^[^\s^][^\n^]*\^\^/, "Wikidot ^^superscript^^"],
  [/##[0-9a-fA-F]{6}\|/, "Wikidot color prefix"],
  [/^\+{1,6}\*? \S/m, "Wikidot + heading"],
  [/__[^_\n]{2,80}__/, "Wikidot __underline__"],
  [/\|\|~/, "Wikidot table delimiter"],
  [/^-{4,}[ \t]*$/m, "Wikidot 4+ dash rule"],
  [/^[^\r\n]*\S[^\r\n]*\r?\n[ \t]*(?:---|===)[ \t]*$/m, "setext heading"],
  [/[ \t]_[ \t]*$/m, "Wikidot trailing line break"],
  [/\*\*[^*\n]+:\*\*[A-Za-z]/, "glued bold label"],
  [/<INCLUDED-PAGE\b/i, "INCLUDED-PAGE tag"],
  [/^(?:system|edition):/m, "forbidden frontmatter key"],
];

function markupErrors(entry) {
  const text = `${entry.body}\n${entry.content.split("---")[1] ?? ""}`;
  const errors = LEFTOVER_MARKUP_RULES.filter(([re]) => re.test(text)).map(
    ([, label]) => `${entry.relPath}: leftover ${label}`,
  );
  if (entry.content.includes(HARD_BREAK)) {
    errors.push(`${entry.relPath}: unreplaced hard-break marker`);
  }
  return errors;
}

function idErrors(entry) {
  const errors = [];
  if (!/^[a-z0-9-]+$/.test(entry.id)) {
    errors.push(
      `${entry.relPath}: id "${entry.id}" is not lowercase kebab-case`,
    );
  }
  if (path.basename(entry.relPath, ".md") !== entry.id) {
    errors.push(`${entry.relPath}: id "${entry.id}" does not match filename`);
  }
  return errors;
}

function conservationErrors(entry, expectedTokens) {
  const tags = Array.isArray(entry.extra.tags) ? entry.extra.tags : [];
  const actual = tokenize(`${entry.name} ${tags.join(" ")}\n${entry.body}`);
  const { missing, extra } = diffTokens(expectedTokens, actual);
  const errors = [];
  if (missing.length > 0) {
    errors.push(
      `${entry.relPath}: words missing from output: ${missing.join(", ")}`,
    );
  }
  if (extra.length > 0) {
    errors.push(
      `${entry.relPath}: unexpected words in output: ${extra.join(", ")}`,
    );
  }
  return errors;
}

function frontmatterErrors(entry) {
  try {
    const match = /^---\n([\s\S]*?)\n---\n/.exec(entry.content);
    const parsed = parseYaml(match?.[1] ?? "");
    return parsed?.id === entry.id
      ? []
      : [`${entry.relPath}: frontmatter id mismatch`];
  } catch (error) {
    return [`${entry.relPath}: invalid YAML (${error.message})`];
  }
}

function sphereExpectedTokens(entry) {
  return tokenize(entry.sourceLines.join("\n"));
}

function entryErrors(entry) {
  const expected =
    entry.kind === "sphere"
      ? sphereExpectedTokens(entry)
      : tokenize(entry.sourceLines.join("\n"));
  const errors = [
    ...idErrors(entry),
    ...markupErrors(entry),
    ...frontmatterErrors(entry),
  ];
  if (entry.kind === "sphere") {
    return errors.concat(conservationErrors({ ...entry, name: "" }, expected));
  }
  return errors.concat(conservationErrors(entry, expected));
}

function idSetErrors(entries) {
  const errors = [];
  for (const [kind, expected] of Object.entries(EXPECTED_IDS)) {
    const actual = entries.filter((e) => e.kind === kind).map((e) => e.id);
    const { missing, extra } = diffTokens(expected, actual);
    if (missing.length > 0)
      errors.push(`Missing ${kind} ids: ${missing.join(", ")}`);
    if (extra.length > 0)
      errors.push(`Unexpected ${kind} ids: ${extra.join(", ")}`);
  }
  return errors;
}

function duplicateErrors(entries) {
  const seen = new Map();
  const errors = [];
  for (const entry of entries) {
    if (seen.has(entry.relPath))
      errors.push(`Duplicate output path ${entry.relPath}`);
    seen.set(entry.relPath, entry);
  }
  return errors;
}

/** Tag ids defined anywhere under `src/content/**\/tags/`. */
export function loadKnownTagIds(contentDir) {
  const ids = new Set();
  const visit = (dir, depth) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!item.isDirectory()) continue;
      const child = path.join(dir, item.name);
      if (item.name === "tags") {
        for (const file of fs.readdirSync(child)) {
          if (file.endsWith(".md")) ids.add(file.slice(0, -3));
        }
      } else if (depth < 2) {
        visit(child, depth + 1);
      }
    }
  };
  visit(contentDir, 0);
  return ids;
}

function tagErrors(entries, knownTags) {
  const errors = [];
  for (const entry of entries) {
    const tags = Array.isArray(entry.extra.tags) ? entry.extra.tags : [];
    for (const tag of tags) {
      if (!knownTags.has(tag) && !["advanced", "sphere"].includes(tag)) {
        errors.push(`${entry.relPath}: tag "${tag}" is not defined anywhere`);
      }
    }
  }
  return errors;
}

function referenceErrors(entries) {
  const talentIds = new Set(
    entries.filter((e) => /alent|base/.test(e.kind)).map((e) => e.id),
  );
  const drawbackIds = new Set(
    entries.filter((e) => e.kind === "drawback").map((e) => e.id),
  );
  const errors = [];
  for (const entry of entries.filter((e) => e.kind === "drawback")) {
    for (const id of entry.extra.incompatible ?? []) {
      if (!drawbackIds.has(id))
        errors.push(`${entry.relPath}: unknown incompatible "${id}"`);
    }
    for (const grant of entry.extra.grants ?? []) {
      if (!talentIds.has(grant.id))
        errors.push(`${entry.relPath}: unknown grant "${grant.id}"`);
    }
  }
  return errors;
}

function prefaceErrors(preface) {
  const prose = prefaceProse(preface);
  return prose.length === 3
    ? []
    : [`Preface must keep exactly 3 prose lines, found ${prose.length}`];
}

// ─── Plan ─────────────────────────────────────────────────────────────────────

function readArchivePage(archiveDir, name) {
  return fs.readFileSync(path.join(archiveDir, name), "utf8");
}

function drawbackNameList(units) {
  return units.map((unit) => {
    const { name } = parseHeading(unit.title);
    return { id: slugifyArchiveId(name), name };
  });
}

/** Phase 1: build every file in memory and collect all validation errors. */
export function buildPlan({ archiveDir, contentDir }) {
  const errors = [];
  const polished = splitBlocks(
    readArchivePage(archiveDir, "polished-dark.txt"),
  );
  const extraction = extractUnits(polished);
  const drawbackNames = drawbackNameList(extraction.drawbacks);
  const entries = [
    buildSphere(extraction, contentDir, errors),
    ...extraction.bases.map(buildBase),
    ...extraction.talents.map(buildTalent),
    ...extraction.drawbacks.map((unit) => buildDrawback(unit, drawbackNames)),
    ...extraction.feats.map(buildFeat),
    buildDefiantMagic(
      splitBlocks(readArchivePage(archiveDir, "drs-feats.txt")),
    ),
  ];
  errors.push(
    ...prefaceErrors(extraction.preface),
    ...idSetErrors([
      ...entries.filter(
        (e) => e.kind !== "sphere" && e.kind !== "defiantMagic",
      ),
      ...extraction.archetypes.map((unit) => ({
        kind: "archetype",
        id: slugifyArchiveId(unit.title),
      })),
    ]),
    ...duplicateErrors(entries),
    ...tagErrors(entries, loadKnownTagIds(contentDir)),
    ...referenceErrors(entries),
    ...entries.flatMap(entryErrors),
  );
  return { entries, errors };
}

/** Phase 2: write all planned files. Callers must check `plan.errors` first. */
export function writePlan(plan, contentDir) {
  for (const entry of plan.entries) {
    const target = path.join(contentDir, entry.relPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.content, "utf8");
  }
  return plan.entries.length;
}

function summarize(entries) {
  const counts = new Map();
  for (const entry of entries)
    counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${kind}=${n}`).join(", ");
}

function resolveArchiveDir(explicit) {
  const candidates = explicit
    ? [path.resolve(explicit)]
    : ARCHIVE_DIR_CANDIDATES;
  return candidates.find((dir) =>
    fs.existsSync(path.join(dir, "polished-dark.txt")),
  );
}

function exitWith(lines) {
  for (const line of lines) console.error(line);
  process.exit(1);
}

function readCliOptions() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      "archive-dir": { type: "string" },
      "content-dir": { type: "string" },
    },
  });
  const archiveDir = resolveArchiveDir(values["archive-dir"]);
  if (!archiveDir) {
    exitWith(["Wikidot archive pages not found. Pass --archive-dir <dir>."]);
  }
  return {
    archiveDir,
    contentDir: path.resolve(values["content-dir"] ?? DEFAULT_CONTENT_DIR),
    write: Boolean(values.write && !values["dry-run"]),
  };
}

function printReport(plan, write) {
  const verb = write ? "WROTE" : "WOULD WRITE";
  for (const entry of plan.entries) console.log(`${verb}  ${entry.relPath}`);
  console.log(
    `[${write ? "WRITE" : "DRY-RUN"}] ${plan.entries.length} files (${summarize(plan.entries)}), 0 errors`,
  );
}

function runCli() {
  const { archiveDir, contentDir, write } = readCliOptions();
  const plan = buildPlan({ archiveDir, contentDir });
  if (plan.errors.length > 0) {
    exitWith([
      `Validation failed with ${plan.errors.length} error(s):`,
      ...plan.errors.map((error) => `  - ${error}`),
    ]);
  }
  if (write) writePlan(plan, contentDir);
  printReport(plan, write);
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) runCli();
