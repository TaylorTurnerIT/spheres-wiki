#!/usr/bin/env node
/**
 * Two-phase validate-before-write converter for extracting magic item entries
 * from rules articles into `src/content/{book}/{system}/magic-items/{category}/{id}.md`.
 *
 * Usage:
 *   node scripts/migrate-magic-items.mjs [--wave2a | --wave2b | --all] [--dry-run | --write] [--article <path>]
 *
 * Defaults to `--wave2a --dry-run`.
 * Phase 1 parses and validates every planned item and trimmed article in memory.
 * Phase 2 aborts with exit code 1 and zero writes if any error is found.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { extractEntrySummary } from "../src/lib/entrySummary.ts";
import { loadBookMeta } from "./lib/book-meta.mjs";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";
import { fmArray } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(__dirname, "../src/content");

export const VALID_CATEGORIES = new Set([
  "apparatus",
  "charm",
  "compound",
  "implement",
  "implement-special-ability",
  "marvelous-item",
  "armor",
  "armor-special-ability",
  "weapon",
  "weapon-special-ability",
  "wand",
  "scroll",
  "spell-engine",
  "summoning-orb",
  "stimulant",
  "card-sleeve",
]);

const SPECIAL_ABILITY_CATEGORIES = new Set([
  "armor-special-ability",
  "weapon-special-ability",
  "implement-special-ability",
  "card-sleeve",
]);

/**
 * Citation key routing for `[Key]` suffixes on item headings.
 * Mixed-edition books require explicit `edition: "ultimate"`; USoP inherits
 * `edition: "ultimate"` from its `_book.yaml`.
 */
export const CITATION_BOOK_MAP = {
  BaP: { bookSlug: "blood-and-portents", edition: "ultimate" },
  "Conq. HB": { bookSlug: "conquerors-handbook", edition: "ultimate" },
  "High. HB": { bookSlug: "highlanders-handbook", edition: "ultimate" },
  "Youxia HB": { bookSlug: "youxia-handbook", edition: "ultimate" },
  WM: { bookSlug: "wild-magic", edition: "ultimate" },
  "Mana HB": { bookSlug: "initiates-handbook", edition: "ultimate" },
  CoP: { bookSlug: "ultimate-spheres-of-power", edition: undefined },
  TS: { bookSlug: "ultimate-spheres-of-power", edition: undefined },
  MCS: { bookSlug: "ultimate-spheres-of-power", edition: undefined },
};

/**
 * Deterministic intra-edition disambiguation for duplicate slugs across
 * Wave 2A categories. Keyed by `${baseId}|${category}`.
 */
export const DISAMBIGUATION_MAP = {
  "attendant|armor-special-ability": {
    id: "attendant-armor",
    name: "Attendant (Armor)",
  },
  "attendant|implement-special-ability": {
    id: "attendant-implement",
    name: "Attendant (Implement)",
  },
  "attendant|weapon-special-ability": {
    id: "attendant-weapon",
    name: "Attendant (Weapon)",
  },
  "informing|armor-special-ability": {
    id: "informing-armor",
    name: "Informing (Armor)",
  },
  "informing|implement-special-ability": {
    id: "informing-implement",
    name: "Informing (Implement)",
  },
  "informing|weapon-special-ability": {
    id: "informing-weapon",
    name: "Informing (Weapon)",
  },
  "spell-storing|armor-special-ability": {
    id: "spell-storing-armor",
    name: "Spell Storing (Armor)",
  },
  "spell-storing|weapon-special-ability": {
    id: "spell-storing-weapon",
    name: "Spell Storing (Weapon)",
  },
  "seed-of-life|marvelous-item": {
    id: "seed-of-life-mythic",
    name: "Seed of Life (Mythic)",
  },
};

export const WAVE2A_ARTICLES = [
  {
    relPath: "ultimate-spheres-of-power/power/articles/apparatuses.md",
    sourceArticle: "apparatuses",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "apparatus",
    itemDepth: 4,
    keepWholeSections: [/^Enhancements for Spellbooks and Technique Scripts/i],
    keepSubheadings: [/^FAQ:/i],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/armor.md",
    sourceArticle: "armor",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "armor",
    itemDepth: 4,
    sectionCategories: [
      {
        pattern: /Special Abilities/i,
        category: "armor-special-ability",
        tags: ["special-ability"],
      },
    ],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/charms.md",
    sourceArticle: "charms",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "charm",
    itemDepth: 4,
    keepSubheadings: [
      /^Charms That Boost Multiple Ability Scores$/i,
      /^Item Variants$/i,
    ],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/compounds.md",
    sourceArticle: "compounds",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "compound",
    itemDepth: 4,
    keepSubheadings: [/^Want Another Type Of Mount\?$/i],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/implements.md",
    sourceArticle: "implements",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "implement",
    itemDepth: 4,
    sectionCategories: [
      {
        pattern: /Special Abilities/i,
        category: "implement-special-ability",
        tags: ["special-ability"],
      },
    ],
    keepSubheadings: [/^FAQ:/i],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/marvelous-items.md",
    sourceArticle: "marvelous-items",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "marvelous-item",
    itemDepth: 4,
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/marvelous-items-2.md",
    sourceArticle: "marvelous-items-2",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "marvelous-item",
    itemDepth: 4,
    keepSubheadings: [
      /^Implanted Elemental Augmentations$/i,
      /^Perfect Elemental Augmentations$/i,
      /^Flask Shards In Your World$/i,
      /^Making New Flask Shard Items$/i,
      /^Buying More Expensive Flask Shard Items$/i,
    ],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/scrolls.md",
    sourceArticle: "scrolls",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "scroll",
    itemDepth: 5,
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/wands.md",
    sourceArticle: "wands",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "wand",
    itemDepth: 5,
    sectionTags: [{ pattern: /^Wiki Items$/i, tags: ["wiki-item"] }],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/weapons.md",
    sourceArticle: "weapons",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "weapon",
    itemDepth: 4,
    keepItems: ["Energy Sword"],
  },
  {
    relPath: "ultimate-spheres-of-power/power/articles/weapons-part-2.md",
    sourceArticle: "weapons-part-2",
    defaultBook: "ultimate-spheres-of-power",
    system: "power",
    defaultCategory: "weapon",
    itemDepth: 4,
    keepItems: [
      "Arrow, Vial",
      "Bolt, Vial",
      "Injector Shot",
      "Shatter Shot",
      "Splatter Shot",
    ],
    sectionCategories: [
      {
        pattern: /Special Abilities/i,
        category: "weapon-special-ability",
        tags: ["special-ability"],
      },
    ],
    keepSubheadings: [
      /^Technological/i,
      /^Expanded Energized Weapon Properties$/i,
    ],
  },
  {
    relPath: "__built-in__/power/articles/summoning-orbs.md",
    sourceArticle: "summoning-orbs",
    defaultBook: "__built-in__",
    system: "power",
    defaultCategory: "summoning-orb",
    itemDepth: 3,
    defaultTags: ["scaling"],
  },
  {
    relPath: "arcforge-players-compendium/power/articles/stimulants.md",
    sourceArticle: "stimulants",
    defaultBook: "arcforge-players-compendium",
    system: "power",
    defaultCategory: "stimulant",
    itemDepth: 4,
  },
  {
    relPath: "card-casting-3-volatile-variance/power/articles/card-sleeves.md",
    sourceArticle: "card-sleeves",
    defaultBook: "card-casting-3-volatile-variance",
    system: "power",
    defaultCategory: "card-sleeve",
    itemDepth: 4,
    defaultTags: ["special-ability"],
    dropSectionsWhenExtracted: [/^Card Sleeve Special Abilities$/i],
  },
  {
    relPath: "spheres-of-might/might/articles/practitioner-magic-items.md",
    sourceArticle: "practitioner-magic-items",
    defaultBook: "spheres-of-might",
    system: "might",
    defaultCategory: "marvelous-item",
    itemDepth: 4,
    sectionCategories: [
      {
        pattern: /Weapon Special Abilities/i,
        category: "weapon-special-ability",
        tags: ["special-ability"],
      },
    ],
    itemCategoryOverrides: {
      "spirit-snare-net": "weapon",
      "enhancement-infuser": "marvelous-item",
    },
  },
];

// Wave 2B (Original Spheres of Power & remaining articles) is intentionally a stub
// until Wave 2B begins.
export const WAVE2B_ARTICLES = [];

// ─── Slug, Name & Citation Normalization ─────────────────────────────────────

const CITATION_RE = /\s*\[([^\]]+)\]\s*$/;
const ARTIFACT_MINOR_RE = /\s*\(Minor Artifact\)/i;
const ARTIFACT_MAJOR_RE = /\s*\(Major Artifact\)/i;
const PAREN_PRICE_RE = /\s*\([\d,]+\s*gp\)/gi;
const SLUG_STRIP_PARENS_RE =
  /\s*\((?:armor only|shield only|minor artifact|major artifact|deck item|[\d,]+\s*gp)\)/gi;

export function extractCitationKey(rawTitle) {
  const match = rawTitle.match(CITATION_RE);
  if (!match)
    return { citationKey: null, titleWithoutCitation: rawTitle.trim() };
  return {
    citationKey: match[1].trim(),
    titleWithoutCitation: rawTitle.slice(0, match.index).trim(),
  };
}

export function slugifyItemName(rawTitle) {
  const { titleWithoutCitation } = extractCitationKey(rawTitle);
  const stripped = titleWithoutCitation
    .replace(SLUG_STRIP_PARENS_RE, "")
    .trim();
  return stripped
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\//g, "-")
    .replace(/[‘’'"`]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeItemName(rawTitle) {
  const { titleWithoutCitation } = extractCitationKey(rawTitle);
  return normalizeQuotes(titleWithoutCitation)
    .replace(ARTIFACT_MINOR_RE, "")
    .replace(ARTIFACT_MAJOR_RE, "")
    .replace(PAREN_PRICE_RE, "")
    .replace(/\(armor only\)/gi, "(Armor only)")
    .replace(/\(shield only\)/gi, "(Shield only)")
    .replace(/\(deck item\)/gi, "(Deck Item)")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveCitationTarget(citationKey, defaultBook) {
  if (!citationKey) return { bookSlug: defaultBook, edition: undefined };
  const mapped = CITATION_BOOK_MAP[citationKey];
  if (!mapped) return { error: `Unknown citation key [${citationKey}]` };
  return mapped;
}

export function resolveItemIdentity(rawTitle, category, defaultBook) {
  const { citationKey } = extractCitationKey(rawTitle);
  const target = resolveCitationTarget(citationKey, defaultBook);
  if (target.error) return { error: target.error };

  const baseId = slugifyItemName(rawTitle);
  const baseName = normalizeItemName(rawTitle);
  const disambig = DISAMBIGUATION_MAP[`${baseId}|${category}`];

  return {
    id: disambig?.id ?? baseId,
    baseId,
    name: disambig?.name ?? baseName,
    bookSlug: target.bookSlug,
    edition: target.edition,
    citationKey,
  };
}

// ─── Statblock & Price Extraction ────────────────────────────────────────────

const STAT_LABEL_RE =
  /(?:^|(?<=[\s;,—–]))(\*{2,4})?(Aura|CL\/ML|CL or ML|Caster Level|CL|Slot|Price|Cost|Weight|Scaling|Total Bonus|Addiction|DC|Duration|Damage|Range|Spell Points|SP|Feats|Spells\/Powers)(?::?\*{2,4}:?|:?)(?=\s)/gi;

const CRAFT_CLAUSE_RE = /\s*;\s*(?:Craft|Smith|Forge|Distill|Scribe)\s+[A-Z]/;

const STAT_FIELD_KEYS = {
  aura: "aura",
  "cl/ml": "casterLevel",
  "cl or ml": "casterLevel",
  "caster level": "casterLevel",
  cl: "casterLevel",
  slot: "slot",
  price: "price",
  cost: "cost",
  weight: "weight",
  scaling: "scaling",
};

const HEADER_STAT_LINE_RE =
  /^\s*(?:\*{2,4})?(?:Aura|Slot|Price|Weight|CL\/ML|CL or ML|Caster Level|CL|Total Bonus|Damage|Range|Spell Points|SP)(?::?\*{2,4}:?|:?)\s/i;

function cleanFieldValue(raw) {
  return raw
    .replace(CRAFT_CLAUSE_RE, "")
    .replace(/^[:;\s]+/, "")
    .replace(/[;,.\s—–]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isStatLabelMatch(line, match) {
  const hasBold = Boolean(match[1]);
  const label = match[2].toLowerCase();
  // Unbolded labels must sit at line start or right after a field separator.
  if (hasBold) return true;
  if (match.index === 0) return true;
  const prefix = line.slice(0, match.index);
  if (/[;—–]\s*$/.test(prefix)) return true;
  return label === "cl/ml" || label === "cl or ml";
}

function collectStatLabelMatches(line) {
  const matches = [];
  for (const m of line.matchAll(STAT_LABEL_RE)) {
    if (!isStatLabelMatch(line, m)) continue;
    matches.push({
      label: m[2].toLowerCase(),
      start: m.index,
      valueStart: m.index + m[0].length,
    });
  }
  return matches;
}

const SEMI_STOP_KEYS = new Set(["casterLevel", "aura", "scaling"]);

function extractFieldValue(line, cur, nextStart, key) {
  let rawSlice = line.slice(cur.valueStart, nextStart);
  if (SEMI_STOP_KEYS.has(key)) {
    const semi = rawSlice.indexOf(";");
    if (semi !== -1) rawSlice = rawSlice.slice(0, semi);
  }
  return cleanFieldValue(rawSlice);
}

function tokenizeStatLine(line) {
  const matches = collectStatLabelMatches(line);
  const fields = {};
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const key = STAT_FIELD_KEYS[cur.label];
    if (!key) continue;
    const nextStart =
      i + 1 < matches.length ? matches[i + 1].start : line.length;
    const val = extractFieldValue(line, cur, nextStart, key);
    if (val && !(key in fields)) fields[key] = val;
  }
  return fields;
}

function isConstructionHeader(trimmed) {
  return /^\*\*Construction Requirements\*\*/i.test(trimmed);
}

function isSpecialAbilityBottomStatLine(trimmed) {
  return /^\*\*Aura\*\*/i.test(trimmed) || /^Aura\s/i.test(trimmed);
}

function mergeStatFields(target, source, allowCostAsPrice) {
  for (const key of [
    "aura",
    "casterLevel",
    "slot",
    "price",
    "weight",
    "scaling",
  ]) {
    if (source[key] && !target[key]) target[key] = source[key];
  }
  if (allowCostAsPrice && source.cost && !target.price) {
    target.price = source.cost;
  }
}

function isTopStatLine(trimmed, inConstruction) {
  if (inConstruction) return false;
  if (!HEADER_STAT_LINE_RE.test(trimmed)) return false;
  if (/^(?:Cost|Weight)\s+(?:of|is|varies)\b/i.test(trimmed)) return false;
  return true;
}

const HEADER_ANCHOR_KEYS = ["slot", "weight", "aura", "casterLevel"];

function applyStatLine(trimmed, state, result, isSpecialAbility) {
  if (isTopStatLine(trimmed, state.inConstruction)) {
    const parsed = tokenizeStatLine(trimmed);
    const hasHeaderAnchor = HEADER_ANCHOR_KEYS.some((k) => Boolean(parsed[k]));
    const allowCost = isSpecialAbility || (hasHeaderAnchor && !parsed.price);
    mergeStatFields(result, parsed, allowCost);
    return;
  }
  if (!isSpecialAbility) return;
  if (state.inConstruction || isSpecialAbilityBottomStatLine(trimmed)) {
    mergeStatFields(result, tokenizeStatLine(trimmed), true);
  }
}

export function extractStatblock(body, { isSpecialAbility = false } = {}) {
  const result = {};
  const state = { inConstruction: false };

  for (const rawLine of body.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (isConstructionHeader(trimmed)) {
      state.inConstruction = true;
      continue;
    }
    if (/^\*\*(?:Destruction|History)\*\*/i.test(trimmed)) break;
    applyStatLine(trimmed, state, result, isSpecialAbility);
  }

  const priceValue = parsePriceValue(result.price);
  if (priceValue !== undefined) result.priceValue = priceValue;
  return result;
}

const NON_NUMERIC_PRICE_RE =
  /^(?:-|—|–|none|varies|special|see\s+(?:text|below)|n\/a)\b/i;
const BONUS_ONLY_RE = /^\+\d+\s*(?:bonus\b|\()/i;
const FORMULA_PRICE_RE =
  /\b(?:squared|per\s+(?!pair\b)\w+|x\s*(?:cl|caster|level)|×)\b/i;
const ALL_GP_AMOUNTS_RE =
  /\+?([\d,]+(?:\.\d+)?)(?:\s*\([^)]*\))?\s*(gp|sp|cp)\b/gi;
const BARE_GP_LEADING_RE = /^\+?([\d,]+(?:\.\d+)?)(?:\s*\([^)]*\)|\s*$|\s*,)/;

function toGp(rawNum, unit) {
  const value = Number(rawNum.replace(/,/g, ""));
  if (!Number.isFinite(value) || value < 0) return undefined;
  const lower = unit.toLowerCase();
  if (lower === "sp") return value / 10;
  if (lower === "cp") return value / 100;
  return value;
}

export function parsePriceValue(priceStr) {
  if (!priceStr || typeof priceStr !== "string") return undefined;
  const trimmed = priceStr.trim();
  if (!trimmed || NON_NUMERIC_PRICE_RE.test(trimmed)) return undefined;
  if (FORMULA_PRICE_RE.test(trimmed)) return undefined;
  if (BONUS_ONLY_RE.test(trimmed) && !/\b(?:gp|sp|cp)\b/i.test(trimmed)) {
    return undefined;
  }

  const amounts = [];
  for (const match of trimmed.matchAll(ALL_GP_AMOUNTS_RE)) {
    const gp = toGp(match[1], match[2]);
    if (gp !== undefined) amounts.push(gp);
  }
  if (amounts.length > 0) return Math.min(...amounts);

  const bareMatch = trimmed.match(BARE_GP_LEADING_RE);
  if (bareMatch) return toGp(bareMatch[1], "gp");
  return undefined;
}

// ─── Summary & Tag Inference ─────────────────────────────────────────────────

const SUMMARY_SKIP_LINE_RE =
  /^\s*(?:\*{2,4})?(?:Aura|Slot|Price|Weight|CL\/ML|CL or ML|Caster Level|CL|Total Bonus|Damage|Range|Spell Points|SP|Description|Construction Requirements|Destruction|History|Cost|Feats|Spells\/Powers)(?::?\*{2,4}:?|:?)(?:\s|$)/i;

const FLAVOR_QUOTE_RE = /^\s*[“"][^”"]+[”"](?:\s*[-—–]|\s*$)/;

function filterProseLinesForSummary(body, skipFlavorQuote) {
  const lines = body.split(/\r?\n/);
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      /^\*\*(?:Construction Requirements|Destruction|History)\*\*/i.test(
        trimmed,
      )
    ) {
      break;
    }
    if (SUMMARY_SKIP_LINE_RE.test(trimmed)) continue;
    if (skipFlavorQuote && FLAVOR_QUOTE_RE.test(trimmed)) continue;
    kept.push(line);
  }
  return kept.join("\n");
}

export function extractMagicItemSummary(body) {
  const primary = extractEntrySummary(filterProseLinesForSummary(body, true));
  if (primary) return primary;
  return (
    extractEntrySummary(filterProseLinesForSummary(body, false)) ?? undefined
  );
}

export function inferItemTags({
  rawTitle,
  body,
  sectionTitle,
  category,
  statblock,
  config,
  sectionTags = [],
}) {
  const tags = new Set([...(config.defaultTags ?? []), ...sectionTags]);
  if (SPECIAL_ABILITY_CATEGORIES.has(category)) tags.add("special-ability");

  if (/\bMythic\b/i.test(sectionTitle) || /\bMythic Crafter\b/i.test(body)) {
    tags.add("mythic");
  }
  if (ARTIFACT_MINOR_RE.test(rawTitle)) {
    tags.add("artifact");
    tags.add("minor-artifact");
  } else if (ARTIFACT_MAJOR_RE.test(rawTitle)) {
    tags.add("artifact");
    tags.add("major-artifact");
  } else if (/\bArtifact\b/i.test(sectionTitle)) {
    tags.add("artifact");
  }
  if (statblock.scaling) tags.add("scaling");
  tags.delete("magic-item");

  return [...tags].sort();
}

// ─── Article Splitting & Heading Classification ──────────────────────────────

function matchesAny(text, patterns) {
  return (patterns ?? []).some((re) => re.test(text));
}

function splitFrontmatter(markdown) {
  const match = markdown.match(/^(---\r?\n[\s\S]*?\r?\n---)(\r?\n|$)/);
  if (!match) return { frontmatterRaw: "", body: markdown };
  return {
    frontmatterRaw: match[1],
    body: markdown.slice(match[0].length),
  };
}

function resolveSectionMeta(sectionTitle, config) {
  let category = config.defaultCategory;
  const tags = [];
  for (const rule of config.sectionCategories ?? []) {
    if (rule.pattern.test(sectionTitle)) {
      category = rule.category;
      tags.push(...(rule.tags ?? []));
    }
  }
  for (const rule of config.sectionTags ?? []) {
    if (rule.pattern.test(sectionTitle)) tags.push(...(rule.tags ?? []));
  }
  return { category, tags };
}

export function classifyHeading(depth, title, state, config) {
  if (depth < config.itemDepth) return "section";
  if (state.keepWholeSection) return "keep";
  if (depth === config.itemDepth) {
    const keepSet = new Set(
      (config.keepItems ?? []).map((t) => t.toLowerCase()),
    );
    return keepSet.has(title.toLowerCase()) ? "keep" : "extract";
  }
  // Subheading (depth > itemDepth)
  if (state.activeItem && !matchesAny(title, config.keepSubheadings)) {
    return "nested-in-item";
  }
  return "keep";
}

function trimItemBody(lines) {
  const out = [...lines];
  while (out.length > 0 && (out[0].trim() === "" || out[0].trim() === "---")) {
    out.shift();
  }
  while (
    out.length > 0 &&
    (out[out.length - 1].trim() === "" || out[out.length - 1].trim() === "---")
  ) {
    out.pop();
  }
  return out.join("\n");
}

function hasSubstantiveLines(lines) {
  return lines.some((line) => {
    const trimmed = line.trim();
    return trimmed !== "" && trimmed !== "---";
  });
}

function isBlankOrDivider(line) {
  const trimmed = line.trim();
  return trimmed === "" || trimmed === "---";
}

function trimBoundaryDividers(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && isBlankOrDivider(lines[start])) start += 1;
  while (end > start && isBlankOrDivider(lines[end - 1])) end -= 1;
  return lines.slice(start, end);
}

function collapseBlankLines(lines) {
  const out = [];
  for (const line of lines) {
    const prev = out.length > 0 ? out[out.length - 1].trim() : null;
    if (line.trim() === "" && prev === "") continue;
    out.push(line);
  }
  return out;
}

function isOrphanDivider(lines, idx, emitted) {
  const nextNonBlank = lines.slice(idx + 1).find((l) => l.trim() !== "");
  const prevNonBlank = [...emitted].reverse().find((l) => l.trim() !== "");
  return !nextNonBlank || !prevNonBlank || prevNonBlank.trim() === "---";
}

function dropOrphanDividers(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "---" && isOrphanDivider(lines, i, out)) continue;
    out.push(lines[i]);
  }
  return out;
}

function cleanArticleLines(lines) {
  const trimmed = trimBoundaryDividers(lines);
  const withoutOrphans = dropOrphanDividers(trimmed);
  return collapseBlankLines(trimBoundaryDividers(withoutOrphans));
}

function flushSectionChunk(sectionChunk, keptLines, config) {
  if (!sectionChunk) return;
  const shouldDrop =
    sectionChunk.extractedCount > 0 &&
    matchesAny(sectionChunk.title, config.dropSectionsWhenExtracted);
  if (shouldDrop) return;
  if (sectionChunk.headingLine && !hasSubstantiveLines(sectionChunk.lines)) {
    return;
  }
  if (sectionChunk.headingLine) keptLines.push(sectionChunk.headingLine);
  keptLines.push(...sectionChunk.lines);
}

function resolveItemCategory(rawTitle, sectionMeta, config) {
  const baseId = slugifyItemName(rawTitle);
  const override = config.itemCategoryOverrides?.[baseId];
  return override ?? sectionMeta.category;
}

function finalizeExtractedItem(rawItem, config) {
  const body = trimItemBody(rawItem.lines);
  const category = resolveItemCategory(
    rawItem.rawTitle,
    rawItem.sectionMeta,
    config,
  );
  const identity = resolveItemIdentity(
    rawItem.rawTitle,
    category,
    config.defaultBook,
  );
  if (identity.error) {
    return {
      error: `${config.relPath}:L${rawItem.lineNumber} (${rawItem.rawTitle}): ${identity.error}`,
    };
  }
  const isSpecialAbility = SPECIAL_ABILITY_CATEGORIES.has(category);
  const statblock = extractStatblock(body, { isSpecialAbility });
  const summary = extractMagicItemSummary(body);
  const tags = inferItemTags({
    rawTitle: rawItem.rawTitle,
    body,
    sectionTitle: rawItem.sectionTitle,
    category,
    statblock,
    config,
    sectionTags: rawItem.sectionMeta.tags,
  });

  return {
    ...identity,
    category,
    system: config.system,
    sourceArticle: config.sourceArticle,
    sourcePath: config.relPath,
    lineNumber: rawItem.lineNumber,
    statblock,
    summary,
    tags,
    body,
  };
}

function applyHeadingLine(line, match, lineNumber, ctx, config) {
  const depth = match[1].length;
  const title = match[2].trim();
  const kind = classifyHeading(depth, title, ctx.state, config);

  if (kind === "section") {
    ctx.state.activeItem = null;
    flushSectionChunk(ctx.currentChunk, ctx.keptLines, config);
    ctx.state.sectionTitle = title;
    ctx.state.sectionMeta = resolveSectionMeta(title, config);
    ctx.state.keepWholeSection = matchesAny(title, config.keepWholeSections);
    ctx.currentChunk = {
      title,
      headingLine: line,
      lines: [],
      extractedCount: 0,
    };
    return;
  }
  if (kind === "extract") {
    ctx.currentChunk.extractedCount += 1;
    ctx.state.activeItem = {
      rawTitle: title,
      lineNumber,
      sectionTitle: ctx.state.sectionTitle,
      sectionMeta: ctx.state.sectionMeta,
      lines: [],
    };
    ctx.rawItems.push(ctx.state.activeItem);
    return;
  }
  if (kind === "nested-in-item") {
    ctx.state.activeItem.lines.push(line);
    return;
  }
  ctx.state.activeItem = null;
  ctx.currentChunk.lines.push(line);
}

function finalizeRawItems(rawItems, config) {
  /** @type {any[]} */
  const items = [];
  /** @type {string[]} */
  const errors = [];
  for (const rawItem of rawItems) {
    const finalized = finalizeExtractedItem(rawItem, config);
    if ("error" in finalized && finalized.error) errors.push(finalized.error);
    else items.push(finalized);
  }
  return { items, errors };
}

export function parseArticleMarkdown(markdown, config) {
  const { frontmatterRaw, body } = splitFrontmatter(markdown);
  const lines = body.split(/\r?\n/);
  const ctx = {
    state: {
      sectionTitle: "",
      sectionMeta: resolveSectionMeta("", config),
      keepWholeSection: false,
      activeItem: null,
    },
    currentChunk: {
      title: "",
      headingLine: null,
      lines: [],
      extractedCount: 0,
    },
    keptLines: [],
    rawItems: [],
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) applyHeadingLine(line, match, i + 1, ctx, config);
    else if (ctx.state.activeItem) ctx.state.activeItem.lines.push(line);
    else ctx.currentChunk.lines.push(line);
  }

  flushSectionChunk(ctx.currentChunk, ctx.keptLines, config);
  const cleanedBodyLines = cleanArticleLines(ctx.keptLines);
  const trimmedArticle =
    cleanedBodyLines.length > 0
      ? `${frontmatterRaw}\n\n${cleanedBodyLines.join("\n")}\n`
      : `${frontmatterRaw}\n`;

  return { ...finalizeRawItems(ctx.rawItems, config), trimmedArticle };
}

// ─── Markdown Serialization ──────────────────────────────────────────────────

function yamlString(value) {
  return JSON.stringify(value);
}

export function renderMagicItemMarkdown(item) {
  const fm = [
    "---",
    `id: ${yamlString(item.id)}`,
    `name: ${yamlString(item.name)}`,
    `category: ${yamlString(item.category)}`,
  ];
  if (item.edition) fm.push(`edition: ${yamlString(item.edition)}`);
  if (item.statblock.slot) fm.push(`slot: ${yamlString(item.statblock.slot)}`);
  if (item.statblock.price)
    fm.push(`price: ${yamlString(item.statblock.price)}`);
  if (item.statblock.priceValue !== undefined) {
    fm.push(`priceValue: ${item.statblock.priceValue}`);
  }
  if (item.statblock.casterLevel) {
    fm.push(`casterLevel: ${yamlString(item.statblock.casterLevel)}`);
  }
  if (item.statblock.aura) fm.push(`aura: ${yamlString(item.statblock.aura)}`);
  if (item.statblock.weight) {
    fm.push(`weight: ${yamlString(item.statblock.weight)}`);
  }
  if (item.statblock.scaling) {
    fm.push(`scaling: ${yamlString(item.statblock.scaling)}`);
  }
  if (item.summary) fm.push(`summary: ${yamlString(item.summary)}`);
  fm.push(`sourceArticle: ${yamlString(item.sourceArticle)}`);
  fm.push(`tags: ${fmArray(item.tags)}`);
  fm.push("---");

  return `${fm.join("\n")}\n\n${item.body}\n`;
}

// ─── Validation (Phase 1) ────────────────────────────────────────────────────

const KEBAB_RE = /^[a-z0-9-]+$/;
const SOURCE_BODY_RE = /^\s*\*Source\s*:/im;
const FORBIDDEN_WIKIDOT_RE =
  /\|\|~|\[\[\[[^\]]+\]\]\]|<INCLUDED-PAGE\b|\[\[(?:collapsible|note|div|tabview|toc)\b|##[0-9a-fA-F]{6}\|/i;

function collectDefinedTags(contentDir) {
  const tags = new Set([
    "extraordinary",
    "supernatural",
    "spell-like",
    "advanced",
    "sphere",
  ]);
  for (const file of getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  })) {
    if (!file.includes(`${path.sep}tags${path.sep}`)) continue;
    tags.add(path.basename(file, ".md"));
  }
  return tags;
}

function effectiveEdition(item, bookMeta) {
  if (item.system !== "power") return undefined;
  return item.edition ?? bookMeta.get(item.bookSlug)?.edition;
}

function validateSingleItem(item, { bookMeta, definedTags }) {
  const errors = [];
  const label = `${item.sourcePath}:L${item.lineNumber} (${item.id})`;

  if (!KEBAB_RE.test(item.id)) {
    errors.push(`${label}: invalid kebab-case id "${item.id}"`);
  }
  if (!VALID_CATEGORIES.has(item.category)) {
    errors.push(`${label}: unknown category "${item.category}"`);
  }
  if (!bookMeta.has(item.bookSlug)) {
    errors.push(`${label}: target book "${item.bookSlug}" does not exist`);
  }
  for (const tag of item.tags) {
    if (!definedTags.has(tag)) {
      errors.push(`${label}: undefined tag "${tag}"`);
    }
  }
  if (SOURCE_BODY_RE.test(item.body)) {
    errors.push(`${label}: body contains forbidden *Source:* line`);
  }
  if (FORBIDDEN_WIKIDOT_RE.test(item.body)) {
    errors.push(`${label}: body contains raw Wikidot markup leakage`);
  }
  if (!item.body.trim()) {
    errors.push(`${label}: empty item body`);
  }
  return errors;
}

function planSingleItem(item, ctx) {
  ctx.errors.push(...validateSingleItem(item, ctx));
  const edition = effectiveEdition(item, ctx.bookMeta) ?? "shared";
  const scopeKey = `${item.system}:${edition}:${item.id}`;
  if (ctx.seenScopedIds.has(scopeKey)) {
    ctx.errors.push(
      `Intra-edition ID collision for ${scopeKey}: ${ctx.seenScopedIds.get(scopeKey)} vs ${item.sourcePath}:L${item.lineNumber}`,
    );
  } else {
    ctx.seenScopedIds.set(scopeKey, `${item.sourcePath}:L${item.lineNumber}`);
  }

  const outRelPath = path.join(
    item.bookSlug,
    item.system,
    "magic-items",
    item.category,
    `${item.id}.md`,
  );
  const outAbsPath = path.join(ctx.contentDir, outRelPath);
  const rendered = renderMagicItemMarkdown(item);
  const existingContent = fs.existsSync(outAbsPath)
    ? fs.readFileSync(outAbsPath, "utf8")
    : null;

  ctx.plannedItems.push({
    item,
    outRelPath,
    outAbsPath,
    rendered,
    changed: existingContent !== rendered,
  });
}

export function buildMigrationPlan(
  articleConfigs,
  contentDir = DEFAULT_CONTENT_DIR,
) {
  const ctx = {
    contentDir,
    bookMeta: loadBookMeta(contentDir),
    definedTags: collectDefinedTags(contentDir),
    /** @type {string[]} */
    errors: [],
    /** @type {any[]} */
    plannedItems: [],
    /** @type {any[]} */
    plannedArticles: [],
    seenScopedIds: new Map(),
  };

  for (const config of articleConfigs) {
    const absPath = path.join(contentDir, config.relPath);
    if (!fs.existsSync(absPath)) {
      ctx.errors.push(`Missing source article: ${config.relPath}`);
      continue;
    }
    const existing = fs.readFileSync(absPath, "utf8");
    const parsed = parseArticleMarkdown(existing, config);
    ctx.errors.push(...parsed.errors);
    ctx.plannedArticles.push({
      relPath: config.relPath,
      absPath,
      existing,
      trimmed: parsed.trimmedArticle,
      changed: existing !== parsed.trimmedArticle,
      extractedCount: parsed.items.length,
    });
    for (const item of parsed.items) planSingleItem(item, ctx);
  }

  return {
    plannedItems: ctx.plannedItems,
    plannedArticles: ctx.plannedArticles,
    errors: ctx.errors,
  };
}

// ─── Execution (Phase 2) & CLI ───────────────────────────────────────────────

export function executeMigrationPlan(plan, { write = false } = {}) {
  if (plan.errors.length > 0) {
    return {
      ok: false,
      itemsChanged: 0,
      articlesChanged: 0,
      errors: plan.errors,
    };
  }

  let itemsChanged = 0;
  let articlesChanged = 0;

  for (const entry of plan.plannedItems) {
    if (!entry.changed) continue;
    itemsChanged += 1;
    if (write) {
      fs.mkdirSync(path.dirname(entry.outAbsPath), { recursive: true });
      fs.writeFileSync(entry.outAbsPath, entry.rendered, "utf8");
    }
  }

  for (const article of plan.plannedArticles) {
    if (!article.changed) continue;
    articlesChanged += 1;
    if (write) {
      fs.writeFileSync(article.absPath, article.trimmed, "utf8");
    }
  }

  return { ok: true, itemsChanged, articlesChanged, errors: [] };
}

function selectArticleConfigs(values) {
  if (values.article) {
    const normalized = values.article.replace(/^src\/content\//, "");
    const all = [...WAVE2A_ARTICLES, ...WAVE2B_ARTICLES];
    const found = all.find(
      (cfg) => cfg.relPath === normalized || cfg.relPath.endsWith(normalized),
    );
    if (!found) {
      throw new Error(`Unknown article config for --article ${values.article}`);
    }
    return [found];
  }
  if (values.wave2b && !values.wave2a && !values.all) return WAVE2B_ARTICLES;
  if (values.all) return [...WAVE2A_ARTICLES, ...WAVE2B_ARTICLES];
  return WAVE2A_ARTICLES;
}

function printSummary(plan, result, write) {
  const mode = write ? "WRITE" : "DRY-RUN";
  console.log(
    `[${mode}] Articles checked: ${plan.plannedArticles.length}, extracted items: ${plan.plannedItems.length}, item changes: ${result.itemsChanged}, article changes: ${result.articlesChanged}, errors: ${result.errors.length}`,
  );
  for (const article of plan.plannedArticles) {
    if (article.extractedCount > 0 || article.changed) {
      console.log(
        `  ${article.relPath}: ${article.extractedCount} items, article ${article.changed ? "updated" : "unchanged"}`,
      );
    }
  }
}

function runCli() {
  const { values } = parseArgs({
    options: {
      wave2a: { type: "boolean", default: false },
      wave2b: { type: "boolean", default: false },
      all: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      article: { type: "string" },
    },
  });

  const write = Boolean(values.write && !values["dry-run"]);
  const configs = selectArticleConfigs(values);
  if (configs.length === 0) {
    console.log(
      "No articles configured for selected wave (0 changes, 0 errors).",
    );
    return;
  }

  const plan = buildMigrationPlan(configs, DEFAULT_CONTENT_DIR);
  const result = executeMigrationPlan(plan, { write });
  if (!result.ok) {
    console.error(`Validation failed with ${result.errors.length} error(s):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  printSummary(plan, result, write);
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runCli();
}
