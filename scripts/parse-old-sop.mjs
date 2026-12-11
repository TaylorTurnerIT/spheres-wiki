#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power Wikidot archive pages (`old-*.txt`).
 *
 * Converts raw Wikidot sphere pages into clean Markdown content files with
 * minimal YAML frontmatter (no `system:` field — inferred from path),
 * base-ability `[Marker]` placement, deduplicated multi-tag talents, and
 * clean overview rules prose.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fmArray, kebab } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(__dirname, "../src/content");
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";

// Ability-type bracket tokens that are tags rather than source keys.
const BRACKET_ABILITY_TAGS = new Set([
  "curse",
  "instill",
  "mass",
  "utility",
  "range",
  "strike",
  "body",
  "transformation",
]);

// Parenthetical markers mapped to canonical tag ids.
const PAREN_TAG_MAP = {
  transformation: "transformation",
  quicken: "quicken",
  still: "still",
  form: "form",
  type: "type",
  alter: "alter",
  blot: "blot",
  darkness: "darkness",
  meld: "meld",
  shadow: "shadow",
  "ghost strike": "ghost-strike",
  curse: "curse",
};

// Mixed-edition books whose `_book.yaml` omits `edition` because they also
// carry live shared/Ultimate entries; Original entries placed here must carry
// explicit `edition: "original"` in frontmatter.
const MIXED_EDITION_BOOKS = new Set(["spheres-apocrypha-apex-shifter"]);

export const OLD_SPHERE_CONFIGS = {
  alteration: {
    sourceFile: "old-alteration.txt",
    sphere: "alteration",
    name: "Alteration",
    icon: "alteration",
    coreBook: "spheres-of-power",
    handbookBook: "shapeshifters-handbook",
    apocBookByTalentId: {
      "elemental-transformation-dedicated": "spheres-apocrypha-apex-shifter",
    },
    baseHeadingNames: ["Shapeshift"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Alteration Talents": [],
      Transformations: ["transformation"],
    },
    overviewSections: [
      "MSD for Non-Sphere Abilities",
      "Creature Types and Form Talents",
      "Form Talents and Casting Ability",
      "Gamemastering",
      "Adaptation",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Transformations",
            tiers: ["basic"],
            tags: ["transformation"],
          },
          {
            label: "Alteration Talents",
            tiers: ["basic"],
            excludeTags: ["transformation"],
          },
          { label: "Advanced Alteration Talents", tiers: ["advanced"] },
        ],
      },
      {
        label: "Feats",
        categories: [
          {
            label: "Alteration Feats",
            tiers: ["feat"],
            excludeTags: ["combat", "dual-sphere"],
          },
          { label: "Combat Feats", tiers: ["feat"], tags: ["combat"] },
          {
            label: "Dual Sphere Feats",
            tiers: ["feat"],
            tags: ["dual-sphere"],
          },
        ],
      },
    ],
  },
  blood: {
    sourceFile: "old-blood.txt",
    sphere: "blood",
    name: "Blood",
    icon: "blood",
    defaultDescription: "You can manipulate blood and its properties.",
    coreBook: "sanguinists-handbook",
    handbookBook: "sanguinists-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Blood Control"],
    baseSubAbilityHeadings: ["Bleed", "Coagulate"],
    baseProseSubHeadings: [],
    talentSections: {
      "Blood Sphere Talents": [],
      "Quicken Talents": ["quicken"],
      "Still Talents": ["still"],
    },
    overviewSections: ["Optional Rules"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Quicken/Still Talents",
            tiers: ["basic"],
            tags: ["quicken", "still"],
          },
          {
            label: "Blood Talents",
            tiers: ["basic"],
            excludeTags: ["quicken", "still"],
          },
          { label: "Advanced Blood Talents", tiers: ["advanced"] },
        ],
      },
      {
        label: "Feats",
        categories: [
          {
            label: "Blood Feats",
            tiers: ["feat"],
            excludeTags: ["dual-sphere"],
          },
          {
            label: "Dual Sphere Feats",
            tiers: ["feat"],
            tags: ["dual-sphere"],
          },
        ],
      },
    ],
  },
  conjuration: {
    sourceFile: "old-conjuration.txt",
    sphere: "conjuration",
    name: "Conjuration",
    icon: "conjuration",
    coreBook: "spheres-of-power",
    handbookBook: "conjurers-handbook",
    apocBookByTalentId: {},
    idOverrides: {
      "additional-limbs": "additional-limbs-conjuration",
    },
    baseHeadingNames: ["Summon"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Conjuration Talents": [],
      "Form Talents": ["form"],
      "Type Talents": ["type"],
    },
    overviewSections: [
      "Companion Archetypes",
      "Extended Companion Table",
      "Adaptation",
      "Gamemastering",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Form Talents", tiers: ["basic"], tags: ["form"] },
          { label: "Type Talents", tiers: ["basic"], tags: ["type"] },
          {
            label: "Conjuration Talents",
            tiers: ["basic"],
            excludeTags: ["form", "type"],
          },
          { label: "Advanced Conjuration Talents", tiers: ["advanced"] },
        ],
      },
      {
        label: "Feats",
        categories: [
          {
            label: "Conjuration Feats",
            tiers: ["feat"],
            excludeTags: ["combat", "dual-sphere"],
          },
          { label: "Combat Feats", tiers: ["feat"], tags: ["combat"] },
          {
            label: "Dual Sphere Feats",
            tiers: ["feat"],
            tags: ["dual-sphere"],
          },
        ],
      },
    ],
  },
  creation: {
    sourceFile: "old-creation.txt",
    sphere: "creation",
    name: "Creation",
    icon: "creation",
    coreBook: "spheres-of-power",
    handbookBook: "creators-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Alter", "Create"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Creation Talents": [],
      "Alter Talents": ["alter"],
    },
    overviewSections: ["Rules Clarifications"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Alter Talents", tiers: ["basic"], tags: ["alter"] },
          {
            label: "Creation Talents",
            tiers: ["basic"],
            excludeTags: ["alter"],
          },
          { label: "Advanced Creation Talents", tiers: ["advanced"] },
        ],
      },
      {
        label: "Feats",
        categories: [
          {
            label: "Creation Feats",
            tiers: ["feat"],
            excludeTags: ["combat", "dual-sphere"],
          },
          { label: "Combat Feats", tiers: ["feat"], tags: ["combat"] },
          {
            label: "Dual Sphere Feats",
            tiers: ["feat"],
            tags: ["dual-sphere"],
          },
        ],
      },
    ],
  },
  dark: {
    sourceFile: "old-dark.txt",
    sphere: "dark",
    name: "Dark",
    icon: "dark",
    coreBook: "spheres-of-power",
    handbookBook: "nyctomancers-handbook",
    apocBook: "spheres-apocrypha-dark-talents",
    apocBookByTalentId: {},
    baseHeadingNames: ["Darkness"],
    baseSubAbilityHeadings: ["Meld"],
    baseProseSubHeadings: ["Blot", "Shadow"],
    talentSections: {
      "Dark Talents": [],
      "Blot Talents": ["blot"],
      "Darkness Talents": ["darkness"],
      "Meld Talents": ["meld"],
      "Shadow Talents": ["shadow"],
    },
    overviewSections: [],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Blot/Darkness/Shadow Talents",
            tiers: ["basic"],
            tags: ["blot", "darkness", "shadow"],
          },
          { label: "Meld Talents", tiers: ["basic"], tags: ["meld"] },
          {
            label: "Dark Talents",
            tiers: ["basic"],
            excludeTags: ["blot", "darkness", "shadow", "meld"],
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
            excludeTags: ["dual-sphere"],
          },
          {
            label: "Dual Sphere Feats",
            tiers: ["feat"],
            tags: ["dual-sphere"],
          },
        ],
      },
    ],
  },
  death: {
    sourceFile: "old-death.txt",
    sphere: "death",
    name: "Death",
    icon: "death",
    coreBook: "spheres-of-power",
    handbookBook: "necromancers-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Ghost Strike", "Reanimate"],
    baseSubAbilityHeadings: ["Exhausting Strike"],
    baseProseSubHeadings: [],
    talentSections: {
      "Death Talents": [],
      "Ghost Strikes": ["ghost-strike"],
    },
    overviewSections: ["Skeleton and Zombies", "Gamemastering"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Ghost Strike Talents",
            tiers: ["basic"],
            tags: ["ghost-strike"],
          },
          {
            label: "Death Talents",
            tiers: ["basic"],
            excludeTags: ["ghost-strike"],
          },
          { label: "Advanced Death Talents", tiers: ["advanced"] },
        ],
      },
      {
        label: "Feats",
        categories: [
          {
            label: "Death Feats",
            tiers: ["feat"],
            excludeTags: ["combat", "dual-sphere"],
          },
          { label: "Combat Feats", tiers: ["feat"], tags: ["combat"] },
          {
            label: "Dual Sphere Feats",
            tiers: ["feat"],
            tags: ["dual-sphere"],
          },
        ],
      },
    ],
  },
};

// ─── Stage 1: Preprocess raw Wikidot source ──────────────────────────────────

/**
 * Remove `title:...`, `[[module CSS]]`, `[[html]]...[[/html]]`, store float
 * boxes (`[[div class="noselect"...]]...[[/div]]`, including mid-sentence
 * boxes), and colored-links wrappers while preserving glued text cleanly.
 */
export function preprocessOldSopSource(raw) {
  let text = raw.replace(/\r\n/g, "\n").replace(/[\u00A0\u202F\u2060]/g, " ");
  text = text.replace(/^title:[^\n]*\n?/, "");
  text = text.replace(/\[\[module\s+CSS\]\][\s\S]*?\[\[\/module\]\]\n?/gi, "");
  text = text.replace(/\[\[html\]\][\s\S]*?\[\[\/html\]\]\n?/gi, "");

  // Strip store float boxes inline so glued text (`[[/div]]You have...` or
  // `You may [[div...]][[/div]]always dismiss...`) rejoins seamlessly.
  text = text.replace(
    /\[\[div\s+class="noselect"[^\]]*\]\][\s\S]*?\[\[\/div\]\]/gi,
    "",
  );

  // Strip transparent wrapper divs (e.g., `[[div class="colored-links"]]`).
  text = text.replace(/^\s*\[\[div\b[^\]]*\]\]\s*$/gim, "");
  text = text.replace(/^\s*\[\[\/div\]\]\s*$/gim, "");
  text = text.replace(/\[\[\/div\]\]/gi, "");

  return text;
}

// ─── Stage 2: Heading parsing ────────────────────────────────────────────────

export function stripWikidotColor(text) {
  return text.replace(/##[0-9a-zA-Z#]+\|([^#]+)##/g, "$1");
}

function parseHeadingLine(line) {
  const match = line.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return {
    level: match[1].length,
    rawTitle: match[2].trim(),
  };
}

function parseParenTags(rawParens) {
  const tags = [];
  for (const group of rawParens) {
    for (const piece of group.split(/[,/]/)) {
      const key = piece.trim().toLowerCase();
      const mapped = PAREN_TAG_MAP[key];
      if (mapped && !tags.includes(mapped)) tags.push(mapped);
    }
  }
  return tags;
}

export function parseOldSopHeading(rawTitle) {
  let title = normalizeQuotes(stripWikidotColor(rawTitle)).trim();
  const tags = [];
  let sourceKey = null;

  for (const m of title.matchAll(/\[([^\]]+)\]/g)) {
    const token = m[1].trim();
    const lower = token.toLowerCase();
    if (BRACKET_ABILITY_TAGS.has(lower)) {
      if (!tags.includes(lower)) tags.push(lower);
    } else {
      sourceKey = token;
    }
  }
  title = title.replace(/\s*\[[^\]]+\]/g, "").trim();

  const rawParens = [...title.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  for (const tag of parseParenTags(rawParens)) {
    if (!tags.includes(tag)) tags.push(tag);
  }
  // Remove only recognized tag parentheticals so real title parens stay intact.
  title = title
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      const parts = inner.split(/[,/]/).map((p) => p.trim().toLowerCase());
      return parts.every((p) => Object.hasOwn(PAREN_TAG_MAP, p)) ? "" : full;
    })
    .replace(/\s+/g, " ")
    .trim();

  return {
    name: title,
    id: kebab(title),
    sourceKey,
    tags: tags.sort(),
  };
}

// ─── Stage 3: Markdown body cleaning ─────────────────────────────────────────

function convertInlineItalics(line) {
  let out = line.replace(/\/\/\*\*([^*]+?)\*\*\/\//g, "***$1***");
  out = out.replace(/\*\*\/\/([^/]+?)\/\/\*\*/g, "***$1***");
  out = out.replace(/(^|[^:/a-zA-Z0-9])\/\/([^\s/][^/\n]*?)\/\//g, "$1*$2*");
  return out;
}

function convertInlineSuperscripts(line) {
  return line.replace(/\^\^([^^\n]+)\^\^/g, (_m, inner, offset, full) => {
    const cleaned = inner.trim();
    const prevChar = offset > 0 ? full[offset - 1] : "";
    const prefix = prevChar && !/\s/.test(prevChar) ? " " : "";
    return `${prefix}(${cleaned})`;
  });
}

function convertInlineLinks(line) {
  let out = line.replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2");
  out = out.replace(/\[\[\[([^\]]+)\]\]\]/g, "$1");
  out = out.replace(
    /\[\*?https?:\/\/spheresofpower\.wikidot\.com[^\s\]]*\s+([^\]]+)\]/gi,
    "$1",
  );
  out = out.replace(/\[\*?(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, "[$2]($1)");
  return out;
}

function stripRawHtml(line) {
  return line
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?(?:sup|sub|span|div|font|b|i|u|strong|em)\b[^>]*>/gi, "");
}

function cleanInlineMarkup(line) {
  let out = normalizeQuotes(stripWikidotColor(line));
  out = convertInlineLinks(out);
  out = convertInlineSuperscripts(out);
  out = convertInlineItalics(out);
  out = stripRawHtml(out);
  out = out.replace(/(\*\*[^*\n]+:\*\*)([A-Za-z])/g, "$1 $2");
  out = out.replace(/[ \t]+_[ \t]*$/, "");
  return out.trimEnd();
}

function convertTableBlock(tableLines) {
  const out = [];
  let hasSeparator = false;
  for (const rawLine of tableLines) {
    const isHeader = rawLine.includes("||~");
    const rawCells = rawLine.trim().split("||").slice(1);
    if (rawCells.length > 0 && rawCells[rawCells.length - 1].trim() === "") {
      rawCells.pop();
    }
    const cells = rawCells.map((cell) =>
      cleanInlineMarkup(cell.replace(/^~?\s*/, "").trim()),
    );
    out.push(`| ${cells.join(" | ")} |`);
    if (!hasSeparator && (isHeader || out.length === 1)) {
      out.push(`| ${cells.map(() => "---").join(" | ")} |`);
      hasSeparator = true;
    }
  }
  return out;
}

function isSourceOnlyLine(trimmed) {
  return (
    /^\^\^\s*\*?\*?Source:\*?\*?/i.test(trimmed) ||
    /^\*Source:[^*]+\*$/i.test(trimmed)
  );
}

function convertFullLineSuperscript(trimmed) {
  const inner = trimmed.slice(2, -2).trim();
  const numMatch = inner.match(/^(\d+):\s*(.+)$/);
  if (numMatch) {
    return `*(${numMatch[1]}) ${cleanInlineMarkup(numMatch[2])}*`;
  }
  return cleanInlineMarkup(inner);
}

function headingDepthForBody(wikidotLevel, hasIntermediateHeadings) {
  if (hasIntermediateHeadings) {
    if (wikidotLevel <= 3) return 3;
    return Math.min(6, wikidotLevel);
  }
  return Math.min(6, Math.max(3, wikidotLevel - 1));
}

function pushWithLeadingBlank(out, line) {
  if (out.length > 0 && out[out.length - 1].trim() !== "") {
    out.push("");
  }
  out.push(line);
}

function flushTable(tableBuffer, out) {
  if (tableBuffer.length === 0) return;
  if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
  out.push(...convertTableBlock(tableBuffer));
  out.push("");
  tableBuffer.length = 0;
}

function isStructuralSkipLine(trimmed) {
  return (
    /^\[\[(?:=|\/=|image\b|include\b|toc\b|\/toc|tabview|\/tabview|tab\s|\/tab)/i.test(
      trimmed,
    ) ||
    /^-{4,}$/.test(trimmed) ||
    /^~{4,}$/.test(trimmed) ||
    /^\*\s*$/.test(trimmed) ||
    isSourceOnlyLine(trimmed)
  );
}

function handleHeadingLine(heading, out, hasIntermediateHeadings) {
  const cleanTitle = cleanInlineMarkup(heading.rawTitle).replace(
    /\s*\[Core\]/gi,
    "",
  );
  const hashes = "#".repeat(
    headingDepthForBody(heading.level, hasIntermediateHeadings),
  );
  pushWithLeadingBlank(out, `${hashes} ${cleanTitle}`);
  out.push("");
}

function appendGroupedBlockLine(out, line, isSameGroup) {
  const prev = out[out.length - 1] ?? "";
  if (out.length > 0 && prev.trim() !== "" && !isSameGroup(prev)) {
    out.push("");
  }
  out.push(line);
}

function handleTextLine(rawLine, out) {
  const cleaned = cleanInlineMarkup(rawLine);
  out.push(cleaned);
  if (/^\*[^*\n]+\*$/.test(cleaned.trim())) {
    out.push("");
  }
}

function processNonTableLine(rawLine, trimmed, out, hasIntermediateHeadings) {
  if (trimmed === "") {
    if (out.length > 0 && out[out.length - 1] !== "") out.push("");
    return;
  }
  if (isStructuralSkipLine(trimmed)) return;
  if (/^\^\^.+\^\^$/.test(trimmed)) {
    pushWithLeadingBlank(out, convertFullLineSuperscript(trimmed));
    return;
  }
  const heading = parseHeadingLine(trimmed);
  if (heading) {
    handleHeadingLine(heading, out, hasIntermediateHeadings);
    return;
  }
  if (/^\s*\*\s+\S/.test(rawLine)) {
    const cleaned = cleanInlineMarkup(rawLine.replace(/^(\s*)\*\s+/, "$1- "));
    appendGroupedBlockLine(out, cleaned, (prev) => /^\s*-\s+/.test(prev));
    return;
  }
  if (trimmed.startsWith(">")) {
    appendGroupedBlockLine(out, cleanInlineMarkup(rawLine), (prev) =>
      prev.trim().startsWith(">"),
    );
    return;
  }
  handleTextLine(rawLine, out);
}

function processBodyLine(rawLine, out, tableBuffer, hasIntermediateHeadings) {
  const trimmed = rawLine.trim();
  if (trimmed.startsWith("||")) {
    tableBuffer.push(trimmed);
    return;
  }
  flushTable(tableBuffer, out);
  processNonTableLine(rawLine, trimmed, out, hasIntermediateHeadings);
}

export function cleanOldSopBody(rawBody) {
  const lines = rawBody.split("\n");
  const hasIntermediateHeadings = lines.some((l) =>
    /^\+{2,3}\*?\s+\S/.test(l.trim()),
  );
  const out = [];
  const tableBuffer = [];

  for (const rawLine of lines) {
    processBodyLine(rawLine, out, tableBuffer, hasIntermediateHeadings);
  }
  flushTable(tableBuffer, out);

  while (out.length > 0 && out[0].trim() === "") out.shift();
  while (out.length > 0 && out[out.length - 1].trim() === "") out.pop();
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

// ─── Stage 4: Section splitting & entry extraction ───────────────────────────

function splitTopLevelSections(preprocessed) {
  const lines = preprocessed.split("\n");
  const introLines = [];
  const sections = [];
  let current = null;

  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading && heading.level === 1) {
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

function splitH4SubBlocks(lines) {
  const preambleLines = [];
  const blocks = [];
  let current = null;

  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading && heading.level === 4) {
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

function resolveBookSlug(parsedHeading, config, flagged) {
  const key = parsedHeading.sourceKey;
  if (!key) return config.handbookBook;
  if (key.toLowerCase() === "core") return config.coreBook;
  if (key.toLowerCase() === "apoc") {
    const byId = config.apocBookByTalentId?.[parsedHeading.id];
    if (byId) return byId;
    if (config.apocBook) return config.apocBook;
  }
  flagged.push(
    `Unmapped source key [${key}] on "${parsedHeading.name}" (${config.sphere}) — defaulted to ${config.handbookBook}`,
  );
  return config.handbookBook;
}

function parseBaseSection(section, config, flagged) {
  const baseHeading = parseOldSopHeading(section.rawTitle);
  const baseSubNames = new Set(
    (config.baseSubAbilityHeadings ?? []).map((n) => n.toLowerCase()),
  );
  const baseProseNames = new Set(
    (config.baseProseSubHeadings ?? []).map((n) => n.toLowerCase()),
  );

  if (baseSubNames.size === 0 && baseProseNames.size === 0) {
    return {
      baseTalents: [
        {
          id: baseHeading.id,
          name: baseHeading.name,
          tier: "base",
          sphere: config.sphere,
          bookSlug: resolveBookSlug(baseHeading, config, flagged),
          tags: baseHeading.tags,
          body: cleanOldSopBody(section.lines.join("\n")),
        },
      ],
      overviewBlocks: [{ kind: "marker", name: baseHeading.name }],
    };
  }

  const { preambleLines, blocks } = splitH4SubBlocks(section.lines);
  const mainBodyLines = [...preambleLines];
  const baseTalents = [];
  const overviewBlocks = [{ kind: "marker", name: baseHeading.name }];

  for (const block of blocks) {
    const parsed = parseOldSopHeading(block.rawTitle);
    const lower = parsed.name.toLowerCase();
    if (baseSubNames.has(lower)) {
      baseTalents.push({
        id: parsed.id,
        name: parsed.name,
        tier: "base",
        sphere: config.sphere,
        bookSlug: resolveBookSlug(parsed, config, flagged),
        tags: parsed.tags,
        body: cleanOldSopBody(block.lines.join("\n")),
      });
      overviewBlocks.push({ kind: "marker", name: parsed.name });
    } else if (baseProseNames.has(lower)) {
      overviewBlocks.push({
        kind: "markdown",
        text: `### ${parsed.name}\n\n${cleanOldSopBody(block.lines.join("\n"))}`,
      });
    } else {
      mainBodyLines.push(`++++* ${block.rawTitle}`, ...block.lines);
    }
  }

  baseTalents.unshift({
    id: baseHeading.id,
    name: baseHeading.name,
    tier: "base",
    sphere: config.sphere,
    bookSlug: resolveBookSlug(baseHeading, config, flagged),
    tags: baseHeading.tags,
    body: cleanOldSopBody(mainBodyLines.join("\n")),
  });

  return { baseTalents, overviewBlocks };
}

function mergeTalentDuplicate(existing, incoming, flagged, sphere) {
  const mergedTags = [...new Set([...existing.tags, ...incoming.tags])].sort();
  existing.tags = mergedTags;
  const normA = existing.body.replace(/\s+/g, " ").trim();
  const normB = incoming.body.replace(/\s+/g, " ").trim();
  if (normA !== normB) {
    flagged.push(
      `Duplicate talent "${incoming.name}" in ${sphere} had slight body diff (kept first occurrence)`,
    );
  }
}

function parseTalentSection(
  section,
  sectionTags,
  config,
  talentsById,
  stats,
  flagged,
) {
  const { preambleLines, blocks } = splitH4SubBlocks(section.lines);
  for (const block of blocks) {
    const parsed = parseOldSopHeading(block.rawTitle);
    const id = config.idOverrides?.[parsed.id] ?? parsed.id;
    const body = cleanOldSopBody(block.lines.join("\n"));
    const tags = [...new Set([...parsed.tags, ...sectionTags])].sort();
    const bookSlug = resolveBookSlug({ ...parsed, id }, config, flagged);
    const candidate = {
      id,
      name: parsed.name,
      tier: "basic",
      sphere: config.sphere,
      bookSlug,
      tags,
      body,
    };
    const existing = talentsById.get(candidate.id);
    if (existing) {
      stats.deduplicated += 1;
      mergeTalentDuplicate(existing, candidate, flagged, config.sphere);
    } else {
      talentsById.set(candidate.id, candidate);
    }
  }
  return cleanOldSopBody(preambleLines.join("\n"));
}

function renderOverviewSection(section) {
  const title = cleanInlineMarkup(section.rawTitle);
  const body = cleanOldSopBody(section.lines.join("\n"));
  return `## ${title}\n\n${body}`;
}

function appendBaseSection(section, ctx) {
  const parsed = parseBaseSection(section, ctx.config, ctx.flagged);
  ctx.baseTalents.push(...parsed.baseTalents);
  for (const blk of parsed.overviewBlocks) {
    ctx.overviewParts.push(blk.kind === "marker" ? `[${blk.name}]` : blk.text);
  }
}

function appendTalentSection(section, title, sectionTags, ctx) {
  const preamble = parseTalentSection(
    section,
    sectionTags,
    ctx.config,
    ctx.talentsById,
    ctx.stats,
    ctx.flagged,
  );
  if (preamble) {
    ctx.overviewParts.push(`### ${title}\n\n${preamble}`);
  }
}

function processSphereSection(section, ctx) {
  const parsedTitle = parseOldSopHeading(section.rawTitle);
  const lowerName = parsedTitle.name.toLowerCase();

  if (ctx.baseNames.has(lowerName)) {
    appendBaseSection(section, ctx);
    return;
  }
  const sectionTags = ctx.config.talentSections[parsedTitle.name];
  if (sectionTags !== undefined) {
    appendTalentSection(section, parsedTitle.name, sectionTags, ctx);
    return;
  }
  if (ctx.overviewNames.has(lowerName)) {
    ctx.overviewParts.push(renderOverviewSection(section));
    return;
  }
  ctx.skippedSections.push(parsedTitle.name || section.rawTitle);
}

/**
 * @typedef {object} ParsedOldSopTalent
 * @property {string} id
 * @property {string} name
 * @property {"base" | "basic"} tier
 * @property {string} sphere
 * @property {string} bookSlug
 * @property {string[]} tags
 * @property {string} body
 */

export function parseOldSopSphere(rawText, config) {
  const preprocessed = preprocessOldSopSource(rawText);
  const { introLines, sections } = splitTopLevelSections(preprocessed);
  const introText = cleanOldSopBody(introLines.join("\n"));
  const description = introText || config.defaultDescription || "";

  const ctx = {
    config,
    baseNames: new Set(config.baseHeadingNames.map((n) => n.toLowerCase())),
    overviewNames: new Set(
      (config.overviewSections ?? []).map((n) => n.toLowerCase()),
    ),
    baseTalents: /** @type {ParsedOldSopTalent[]} */ ([]),
    talentsById: /** @type {Map<string, ParsedOldSopTalent>} */ (new Map()),
    overviewParts: /** @type {string[]} */ ([]),
    skippedSections: /** @type {string[]} */ ([]),
    flagged: /** @type {string[]} */ ([]),
    stats: { deduplicated: 0 },
  };

  for (const section of sections) {
    processSphereSection(section, ctx);
  }

  return {
    sphereEntry: {
      id: config.sphere,
      name: config.name,
      icon: config.icon,
      description,
      bookSlug: config.coreBook,
      sectionDefinitions: config.sectionDefinitions,
      body: ctx.overviewParts.join("\n\n"),
    },
    baseTalents: ctx.baseTalents,
    basicTalents: [...ctx.talentsById.values()],
    skippedSections: ctx.skippedSections,
    flagged: ctx.flagged,
    deduplicated: ctx.stats.deduplicated,
  };
}

// ─── Stage 5: Markdown + YAML rendering ──────────────────────────────────────

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

function renderCategoryYaml(cat) {
  const lines = [`      - label: ${yamlQuote(cat.label)}`];
  if (cat.tiers) lines.push(`        tiers: ${fmArray(cat.tiers)}`);
  if (cat.tags) lines.push(`        tags: ${fmArray(cat.tags)}`);
  if (cat.excludeTags) {
    lines.push(`        excludeTags: ${fmArray(cat.excludeTags)}`);
  }
  return lines.join("\n");
}

function renderSectionDefinitionsYaml(sectionDefinitions) {
  const lines = ["sectionDefinitions:"];
  for (const sec of sectionDefinitions) {
    lines.push(`  - label: ${yamlQuote(sec.label)}`);
    lines.push("    categories:");
    for (const cat of sec.categories) {
      lines.push(renderCategoryYaml(cat));
    }
  }
  return lines.join("\n");
}

export function renderSphereMarkdown(sphereEntry) {
  const fm = [
    "---",
    `id: ${yamlQuote(sphereEntry.id)}`,
    `name: ${yamlQuote(sphereEntry.name)}`,
    `icon: ${sphereEntry.icon}`,
    `description: ${yamlQuote(sphereEntry.description)}`,
    "tags: []",
    renderSectionDefinitionsYaml(sphereEntry.sectionDefinitions),
    "---",
  ].join("\n");
  return `${fm}\n\n${sphereEntry.body}\n`;
}

export function renderTalentMarkdown(talent) {
  const fmLines = [
    "---",
    `id: ${yamlQuote(talent.id)}`,
    `name: ${yamlQuote(talent.name)}`,
    `tier: ${talent.tier}`,
  ];
  if (MIXED_EDITION_BOOKS.has(talent.bookSlug)) {
    fmLines.push('edition: "original"');
  }
  fmLines.push(`tags: ${fmArray(talent.tags)}`);
  fmLines.push("---");
  return `${fmLines.join("\n")}\n\n${talent.body}\n`;
}

// ─── Stage 6: Safe file writer ───────────────────────────────────────────────

function buildOutputPlan(parsed, contentDir) {
  const plan = [];
  const sphere = parsed.sphereEntry;
  plan.push({
    bookSlug: sphere.bookSlug,
    filePath: path.join(
      contentDir,
      sphere.bookSlug,
      "power",
      "spheres",
      sphere.id,
      `${sphere.id}.md`,
    ),
    content: renderSphereMarkdown(sphere),
  });

  for (const talent of [...parsed.baseTalents, ...parsed.basicTalents]) {
    plan.push({
      bookSlug: talent.bookSlug,
      filePath: path.join(
        contentDir,
        talent.bookSlug,
        "power",
        "spheres",
        talent.sphere,
        "talents",
        `${talent.id}.md`,
      ),
      content: renderTalentMarkdown(talent),
    });
  }
  return plan;
}

function writePlan(plan, mode) {
  let written = 0;
  let skipped = 0;
  for (const item of plan) {
    if (item.bookSlug === "ultimate-spheres-of-power") {
      throw new Error(
        `Refusing to write to live Ultimate book: ${item.filePath}`,
      );
    }
    if (mode === "dry-run") {
      written += 1;
      continue;
    }
    if (fs.existsSync(item.filePath) && mode !== "force") {
      skipped += 1;
      continue;
    }
    fs.mkdirSync(path.dirname(item.filePath), { recursive: true });
    fs.writeFileSync(item.filePath, item.content, "utf8");
    written += 1;
  }
  return { written, skipped };
}

const MODE_FLAGS = {
  "--write": "write",
  "--force": "force",
  "--dry-run": "dry-run",
};

function applyCliArg(arg, nextVal, opts) {
  if (MODE_FLAGS[arg]) {
    opts.mode = MODE_FLAGS[arg];
    return 0;
  }
  if (arg === "--archive") {
    opts.archiveDir = nextVal;
    return 1;
  }
  if (arg === "--out") {
    opts.contentDir = nextVal;
    return 1;
  }
  if (arg === "--sphere") {
    opts.spheres.push(nextVal);
    return 1;
  }
  if (!arg.startsWith("-")) opts.spheres.push(arg);
  return 0;
}

function parseCliArgs(argv) {
  const opts = {
    spheres: [],
    archiveDir: DEFAULT_ARCHIVE_DIR,
    contentDir: DEFAULT_CONTENT_DIR,
    mode: "dry-run",
  };
  for (let i = 0; i < argv.length; i += 1) {
    i += applyCliArg(argv[i], argv[i + 1], opts);
  }
  if (opts.spheres.length === 0 || opts.spheres.includes("all")) {
    opts.spheres = Object.keys(OLD_SPHERE_CONFIGS);
  }
  return opts;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  for (const sphereId of opts.spheres) {
    const config = OLD_SPHERE_CONFIGS[sphereId];
    if (!config) {
      console.error(`Unknown Original SoP sphere: "${sphereId}"`);
      process.exit(1);
    }
    const sourcePath = path.join(opts.archiveDir, config.sourceFile);
    const raw = fs.readFileSync(sourcePath, "utf8");
    const parsed = parseOldSopSphere(raw, config);
    const plan = buildOutputPlan(parsed, opts.contentDir);
    const { written, skipped } = writePlan(plan, opts.mode);
    const byBook = {};
    for (const item of plan) {
      byBook[item.bookSlug] = (byBook[item.bookSlug] ?? 0) + 1;
    }
    console.log(
      `[${sphereId}] base=${parsed.baseTalents.length} basic=${parsed.basicTalents.length} dedup=${parsed.deduplicated} totalFiles=${plan.length} written=${written} skipped=${skipped} books=${JSON.stringify(byBook)}`,
    );
    if (parsed.flagged.length > 0) {
      for (const note of parsed.flagged) console.warn(`  FLAG: ${note}`);
    }
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
