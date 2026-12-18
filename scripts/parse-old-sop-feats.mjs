#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power feat archive pages:
 *   - Sphere-focused feats (`old-sphere-focused-feats.txt`, default)
 *   - Dual Sphere feats (`old-dual-sphere-feats.txt`, `--dual-sphere`)
 *   - Handbook category feats (`old-<category>-feats.txt`, `--category <key>`)
 *   - Combined Wave 5C-2A batch (`--wave5c2a`)
 *   - Wave 5C-2B-1 verified feats (`--wave5c2b1`, `--racial`, `--item-creation`,
 *     `--protokinesis`, `--technomancy-feats`)
 *   - Wave 5C-2B-2 final 10 Original feat pages (`--wave5c2b2`, `--aristeia`,
 *     `--theurge`, `--combat`, `--counterspell`, `--drawback`, `--extra`,
 *     `--general`, `--metamagic`, `--ritual`, `--teamwork`)
 *
 * Enforces a strict two-phase validate-before-write pipeline:
 *   1. Parse and validate all sections, citations, tags, cross-listed
 *      duplicates, body artifacts, and same-edition ID collisions in memory.
 *   2. Abort with a nonzero exit code and zero written files if any blocking
 *      issue is found; otherwise write clean Markdown files.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
const DEFAULT_SOURCE_FILE = "old-sphere-focused-feats.txt";
const DUAL_SPHERE_SOURCE_FILE = "old-dual-sphere-feats.txt";
const RACIAL_SOURCE_FILE = "old-racial-feats.txt";
const ITEM_CREATION_SOURCE_FILE = "old-item-creation-feats.txt";
const PROTOKINESIS_SOURCE_FILE = "old-protokinesis-feats.txt";
const TECHNOMANCY_SOURCE_FILE = "old-technomancy.txt";

// Verified primary Original Handbook for each sphere with unmarked feats.
export const PRIMARY_HANDBOOK_BY_SPHERE = {
  alteration: "shapeshifters-handbook",
  blood: "sanguinists-handbook",
  conjuration: "conjurers-handbook",
  creation: "creators-handbook",
  dark: "nyctomancers-handbook",
  death: "necromancers-handbook",
  destruction: "destroyers-handbook",
  divination: "diviners-handbook",
  enhancement: "enhancers-handbook",
  fate: "auspicians-handbook",
  illusion: "tricksters-handbook",
  life: "vivomancers-handbook",
  light: "illuminators-handbook",
  mind: "mentalists-handbook",
  nature: "geomancers-handbook",
  telekinesis: "telekinetics-handbook",
  time: "chronomancers-handbook",
  war: "battlemages-handbook",
  warp: "worldwalkers-handbook",
  weather: "tempestarians-handbook",
};

export const VALID_SPHERES = new Set([
  ...Object.keys(PRIMARY_HANDBOOK_BY_SPHERE),
  "fallen-fey",
  "protection",
]);

const CITATION_BOOK_MAP = {
  core: "spheres-of-power",
  "fey hb": "fey-binders-handbook",
  "abj. hb": "abjurers-handbook",
};

const APOC_BOOK_BY_SPHERE_ID = {
  light: {
    afterglow: "spheres-apocrypha-light-talents",
    "crimson-flash": "spheres-apocrypha-light-talents",
    lightshow: "spheres-apocrypha-light-talents",
  },
  nature: {
    "group-spirit": "spheres-apocrypha-nature-talents-spirit",
    "heat-absorption": "spheres-apocrypha-nature-talents-fire",
    "phoenix-flight": "spheres-apocrypha-nature-talents-fire",
    "terrain-strider": "spheres-apocrypha-nature-talents-metal-plant-water",
  },
};

export const DUAL_SPHERE_APOC_BOOKS = {
  "spirit-form": "spheres-apocrypha-nature-talents-spirit",
  "natural-enhancement": "spheres-apocrypha-nature-talents-spirit",
  "luminous-flame": "spheres-apocrypha-nature-talents-fire",
  "march-of-the-treants": "spheres-apocrypha-nature-talents-metal-plant-water",
  "primal-blast": "spheres-apocrypha-nature-talents-metal-plant-water",
};

const DUAL_SPHERE_ALLOWED_PAREN_TAGS = new Set([
  "dual sphere",
  "combat",
  "admixture",
]);

const DUAL_SPHERE_OMIT_TAGS = new Set(["dual-sphere"]);

// Verified Handbook category feat definitions for Wave 5C-2A.
export const CATEGORY_FEAT_CONFIGS = {
  admixture: {
    sourceFile: "old-admixture-feats.txt",
    bookSlug: "destroyers-handbook",
    folder: "admixture",
    baseTags: ["admixture"],
    allowedParenTags: new Set(["admixture", "dual sphere"]),
    defaultSphere: "destruction",
    skipIds: new Set(["illusionary-admixture"]),
  },
  anathema: {
    sourceFile: "old-anathema-feats.txt",
    bookSlug: "auspicians-handbook",
    folder: "anathema",
    baseTags: ["anathema"],
    allowedParenTags: new Set(["anathema"]),
  },
  chance: {
    sourceFile: "old-chance-feats.txt",
    bookSlug: "auspicians-handbook",
    folder: "chance",
    baseTags: ["chance"],
    allowedParenTags: new Set(["chance", "channeling"]),
  },
  companion: {
    sourceFile: "old-companion-feats.txt",
    bookSlug: "conjurers-handbook",
    folder: "companion",
    baseTags: ["companion"],
    bracketTagsMode: true,
    allowedBracketTags: new Set(["companion", "combat"]),
    defaultSphere: "conjuration",
    // USoP reworked Web Mastery into an Alteration/Combat feat; Original SoP
    // requires Conjuration sphere + Web Spinner.
    sphereOverrides: { "web-mastery": "conjuration" },
  },
  necrosis: {
    sourceFile: "old-necrosis-feats.txt",
    bookSlug: "necromancers-handbook",
    folder: "necrosis",
    baseTags: ["necrosis"],
    allowedParenTags: new Set(["necrosis"]),
    defaultSphere: "death",
  },
  proxy: {
    sourceFile: "old-proxy-feats.txt",
    bookSlug: "enhancers-handbook",
    folder: "proxy",
    baseTags: ["proxy"],
    allowedParenTags: new Set(["proxy", "drawback", "counterspell"]),
    extraTagsById: { "proxy-counterspell": ["counterspell"] },
  },
  surreal: {
    sourceFile: "old-surreal-feats.txt",
    bookSlug: "tricksters-handbook",
    folder: "surreal",
    baseTags: ["surreal"],
    allowedParenTags: new Set(["surreal", "combat"]),
  },
  squadron: {
    sourceFile: "old-squadron-feats.txt",
    bookSlug: "battlemages-handbook",
    folder: "squadron",
    baseTags: ["squadron"],
    allowedParenTags: new Set(["squadron"]),
    defaultSphere: "war",
    skipCitationKeys: new Set(["high. hb"]),
  },
  "wild-magic": {
    sourceFile: "old-wild-magic-feats.txt",
    bookSlug: "wild-magic",
    folder: "wild-magic",
    baseTags: ["wild-magic"],
    allowedParenTags: new Set(["wild magic"]),
  },
};

// Canonical sphere assignment for the 3 intra-file cross-listed duplicate pairs.
export const DUPLICATE_CANONICAL_SPHERE = {
  "dark-comedy": "dark",
  "extradimensional-shadow": "warp",
  "event-horizon": "telekinesis",
};

// Mixed-edition books whose `_book.yaml` omits `edition` and therefore require
// explicit `edition: "original"` in feat frontmatter.
const MIXED_EDITION_BOOKS = new Set([
  "abjurers-handbook",
  "champions-of-the-spheres-study-and-practice",
  "wild-magic",
  "players-guide-to-skybourne",
  "spheres-apocrypha-protokinesis-feats",
]);

// Verified Wave 5C-2B-1 constants.
const RACIAL_ALLOWED_RACE_BRACKETS = new Set([
  "alraun",
  "cecaelia",
  "cherufe",
  "construct",
  "cuazaj",
  "draconic",
  "fenghuang",
  "fey",
  "plant",
  "tatulani",
]);

const RACIAL_ALLOWED_PAREN_TAGS = new Set(["racial", "combat"]);

const ITEM_CREATION_ALLOWED_PAREN_TAGS = new Set(["item creation"]);
const ITEM_CREATION_HEADING_LEVELS = new Set([3, 4]);
const ITEM_CREATION_FOLDER_OVERRIDES = {
  "wand-charger": "general",
};
const ITEM_CREATION_TAG_OVERRIDES = {
  "versatile-crafter": ["item-creation"],
  "wand-charger": ["general"],
  "prepare-consumable": [],
};

const PROTOKINESIS_ALLOWED_PAREN_TAGS = new Set(["protokinesis", "combat"]);
const PROTOKINESIS_ALLOWED_SKIP_H2 = new Set(["class features"]);
const PROTOKINESIS_REUSED_APOC_IDS = new Set([
  "aggressive-mind-limb",
  "equal-and-opposite",
  "kinetic-juggler",
  "poltergeists-fingers",
  "remote-jostle",
  "telekinetic-fist",
  "telekinetic-trigger",
]);
const PROTOKINESIS_NEW_APOC_SPECS = {
  "improved-force-shield": {
    bookSlug: "spheres-apocrypha-protokinesis-feats",
    sphere: "telekinesis",
  },
};

const TECHNOMANCY_BOOK_SLUG = "arcforge-campaign-setting-spheres-of-influence";
const TECHNOMANCY_ALLOWED_PAREN_TAGS = new Set(["dual sphere"]);
const TECHNOMANCY_OMIT_TAGS = new Set(["dual-sphere"]);
const TECHNOMANCY_FEAT_SPECS = {
  "artificers-healing": {
    id: "artificers-healing",
    folder: "technomancy",
    sphere: "technomancy",
    dualSphere: "life",
    tags: [],
  },
  "harmonic-counter": {
    id: "harmonic-counter-technomancy",
    folder: "counterspell",
    tags: ["counterspell"],
  },
  "heavy-wielding": {
    id: "heavy-wielding",
    folder: "general",
    tags: ["general"],
  },
  "program-puppeteer": {
    id: "program-puppeteer",
    folder: "technomancy",
    sphere: "technomancy",
    dualSphere: "mind",
    tags: [],
  },
};

// Protected books that this converter must never write into.
const PROTECTED_BOOKS = new Set([
  "ultimate-spheres-of-power",
  "mythic-spheres-3",
]);

// Allowed ability-type parenthetical suffix stripped from feat headings.
const ALLOWED_HEADING_PARENS = new Set(["su"]);

const BODY_ARTIFACT_PATTERNS = [
  { label: "raw Wikidot link [[[...]]]", re: /\[\[\[[^\]]+\]\]\]/ },
  { label: "raw Wikidot superscript ^^", re: /\^\^/ },
  { label: "raw Wikidot color code ##...##", re: /##[0-9a-fA-F]{6}\|/ },
  { label: "raw Wikidot table ||~", re: /\|\|~/ },
  { label: "raw Wikidot table ||", re: /^\|\|/m },
  {
    label: "leaked citation bracket",
    re: /\[(?:Core|Apoc|Abj\.?\s*HB|Fey\s*HB|High\.?\s*HB|S&P|3PP)\]/i,
  },
  { label: "leaked *Source:* line", re: /^\*Source:/im },
  { label: "raw HTML tag", re: /<\/?[a-zA-Z][^>]*>/ },
];

// ─── Stage 1: Heading & body helpers ─────────────────────────────────────────

function parseHeadingLine(line) {
  const match = line.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return { level: match[1].length, rawTitle: match[2].trim() };
}

export function parseFeatHeading(rawTitle) {
  const cleaned = normalizeQuotes(stripWikidotColor(rawTitle)).trim();
  const brackets = [...cleaned.matchAll(/\[([^\]]+)\]/g)].map((m) =>
    m[1].trim(),
  );
  const sourceKey = brackets.length === 1 ? brackets[0] : null;
  const unknownBrackets = brackets.length > 1 ? brackets : [];

  let title = cleaned.replace(/\s*\[[^\]]+\]/g, "").trim();
  const unknownTags = [];
  title = title
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      const token = inner.trim();
      if (ALLOWED_HEADING_PARENS.has(token.toLowerCase())) return "";
      unknownTags.push(token);
      return full;
    })
    .replace(/\s+/g, " ")
    .trim();

  return {
    name: title,
    id: kebab(title),
    sourceKey,
    unknownTags,
    unknownBrackets,
  };
}

function collectBracketTags(brackets, allowedBracketTags, tags, unknownTags) {
  for (const group of brackets) {
    for (const rawPiece of group.split(",")) {
      const piece = rawPiece.trim();
      if (!piece) continue;
      if (allowedBracketTags.has(piece.toLowerCase())) {
        tags.add(kebab(piece));
      } else {
        unknownTags.push(piece);
      }
    }
  }
}

function formatReplacesClause(inner) {
  const match = inner.match(/^replaces\s+(\S[\s\S]*)$/i);
  if (!match) return null;
  const target = match[1].trim().replace(/\.+$/, "");
  return `Replaces ${target}`;
}

function parseHeadingBrackets(brackets, options, tags, unknownTags) {
  if (options.bracketTagsMode) {
    collectBracketTags(
      brackets,
      options.allowedBracketTags ?? new Set(),
      tags,
      unknownTags,
    );
    return { sourceKey: null, unknownBrackets: [] };
  }
  if (options.ignoredBracketTokens) {
    const unknownBrackets = brackets.filter(
      (token) => !options.ignoredBracketTokens.has(token.toLowerCase()),
    );
    return { sourceKey: null, unknownBrackets };
  }
  return {
    sourceKey: brackets.length === 1 ? brackets[0] : null,
    unknownBrackets: brackets.length > 1 ? brackets : [],
  };
}

function stripAllowedParenTags(title, options, tags, unknownTags, replacesBox) {
  const allowedParenTags = options.allowedParenTags ?? new Set();
  const omitTags = options.omitTags ?? new Set();
  const extractReplaces = Boolean(options.extractReplaces);
  return title
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      if (extractReplaces && !replacesBox.value) {
        const replaces = formatReplacesClause(inner.trim());
        if (replaces) {
          replacesBox.value = replaces;
          return "";
        }
      }
      const pieces = inner
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const badPieces = pieces.filter((p) => {
        const lower = p.toLowerCase();
        return (
          !ALLOWED_HEADING_PARENS.has(lower) && !allowedParenTags.has(lower)
        );
      });
      if (badPieces.length > 0) {
        unknownTags.push(...badPieces);
        return full;
      }
      for (const piece of pieces) {
        const lower = piece.toLowerCase();
        if (ALLOWED_HEADING_PARENS.has(lower)) continue;
        const tagId = kebab(piece);
        if (!omitTags.has(tagId)) tags.add(tagId);
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function parseTaggedFeatHeading(rawTitle, options = {}) {
  const cleaned = normalizeQuotes(stripWikidotColor(rawTitle)).trim();
  const brackets = [...cleaned.matchAll(/\[([^\]]+)\]/g)].map((m) =>
    m[1].trim(),
  );
  const tags = new Set();
  const unknownTags = [];
  const { sourceKey, unknownBrackets } = parseHeadingBrackets(
    brackets,
    options,
    tags,
    unknownTags,
  );

  const withoutBrackets = cleaned.replace(/\s*\[[^\]]+\]/g, "").trim();
  const replacesBox = { value: null };
  const title = stripAllowedParenTags(
    withoutBrackets,
    options,
    tags,
    unknownTags,
    replacesBox,
  );

  return {
    name: title,
    id: kebab(title),
    sourceKey,
    replaces: replacesBox.value,
    tags: [...tags].sort(),
    unknownTags,
    unknownBrackets,
  };
}

export function cleanFeatBody(rawBody, cleanCtx) {
  // Normalize `^^**Wiki Note:**^^ ...` so it renders identically to
  // `^^**Wiki Note:** ...^^`, and bold bare leading `Benefit:`.
  const preNormalized = rawBody
    .replace(/^\^\^(\*\*Wiki Note:\*\*)\^\^\s*/gm, "$1 ")
    .replace(/^Benefit:\s+/gm, "**Benefit:** ");
  return cleanOldSopBody(preNormalized, cleanCtx);
}

export function findBodyArtifacts(body) {
  const hits = [];
  for (const { label, re } of BODY_ARTIFACT_PATTERNS) {
    if (re.test(body)) hits.push(label);
  }
  return hits;
}

export function normalizeMechanicalBody(body) {
  return body
    .replace(/^\*\*Benefits?:\*\*\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ─── Stage 2: Disk metadata & collision scanning ─────────────────────────────

function readYamlField(filePath, fieldName) {
  if (!fs.existsSync(filePath)) return "";
  const raw = fs.readFileSync(filePath, "utf8");
  const re = new RegExp(`^${fieldName}:\\s*["']?([^"'\\s#]+)["']?`, "m");
  return raw.match(re)?.[1] ?? "";
}

function parseYamlTags(fmText) {
  const inline = fmText.match(/^tags:\s*\[([^\]]*)\]/m);
  if (inline) {
    return inline[1]
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean)
      .sort();
  }
  const block = fmText.match(
    /^tags:\s*\r?\n((?:[ \t]+-[ \t]+[^\r\n]+\r?\n?)*)/m,
  );
  if (!block) return [];
  return block[1]
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^[ \t]+-[ \t]+/, "")
        .trim()
        .replace(/^["']|["']$/g, ""),
    )
    .filter(Boolean)
    .sort();
}

function readFeatFrontmatterMeta(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm)
    return {
      edition: "",
      sphere: undefined,
      dualSphere: undefined,
      tags: [],
      isMythic: false,
    };
  const edition = fm[1].match(/^edition:\s*["']?([^"'\s#]+)["']?/m)?.[1] ?? "";
  const sphere = fm[1].match(/^sphere:\s*["']?([^"'\s#]+)["']?/m)?.[1];
  const dualSphere = fm[1].match(/^dualSphere:\s*["']?([^"'\s#]+)["']?/m)?.[1];
  const tags = parseYamlTags(fm[1]);
  const isMythic = tags.includes("mythic");
  return { edition, sphere, dualSphere, tags, isMythic };
}

function collectPowerFeatFiles(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectPowerFeatFiles(full, out);
    else if (entry.name.endsWith(".md")) out.push(full);
  }
}

function isMythicPath(filePath) {
  return filePath.split(path.sep).includes("mythic");
}

function scanBookPowerFeats(bookDir, bookEdition, idMap) {
  const featsDir = path.join(bookDir, "power", "feats");
  const files = [];
  collectPowerFeatFiles(featsDir, files);
  for (const filePath of files) {
    const { edition: fmEdition, isMythic } = readFeatFrontmatterMeta(filePath);
    const effEdition = fmEdition || bookEdition;
    if (effEdition === "ultimate") continue;
    // Shared mythic feats (e.g. mythic-spheres-3/power/feats/mythic/transformation.md)
    // intentionally share their base feat's id across editions.
    if (effEdition !== "original" && (isMythic || isMythicPath(filePath))) {
      continue;
    }
    const id = path.basename(filePath, ".md");
    const paths = idMap.get(id) ?? new Set();
    paths.add(path.resolve(filePath));
    idMap.set(id, paths);
  }
}

export function scanExistingPowerFeatIds(contentDir) {
  const idMap = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return idMap;
  for (const book of fs.readdirSync(contentDir, { withFileTypes: true })) {
    if (!book.isDirectory()) continue;
    const bookDir = path.join(contentDir, book.name);
    const bookEdition = readYamlField(
      path.join(bookDir, "_book.yaml"),
      "edition",
    );
    scanBookPowerFeats(bookDir, bookEdition, idMap);
  }
  return idMap;
}

export function scanUsopFeatMetadata(contentDir) {
  const metaMap = new Map();
  if (!contentDir) return metaMap;
  const usopFeatsDir = path.join(
    contentDir,
    "ultimate-spheres-of-power",
    "power",
    "feats",
  );
  const files = [];
  collectPowerFeatFiles(usopFeatsDir, files);
  for (const filePath of files) {
    const id = path.basename(filePath, ".md");
    const { sphere, dualSphere, tags } = readFeatFrontmatterMeta(filePath);
    const category = path.basename(path.dirname(filePath));
    metaMap.set(id, { sphere, dualSphere, category, tags });
  }
  return metaMap;
}

export function scanBookPublishedDates(contentDir) {
  const dateMap = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return dateMap;
  for (const book of fs.readdirSync(contentDir, { withFileTypes: true })) {
    if (!book.isDirectory()) continue;
    const date = readYamlField(
      path.join(contentDir, book.name, "_book.yaml"),
      "publishedDate",
    );
    if (date) dateMap.set(book.name, date);
  }
  return dateMap;
}

// ─── Stage 3: Shared parsing context & helpers ───────────────────────────────

function createParseContext(options) {
  const unmappedLinks = new Set();
  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildRepoLinkResolver(options.linkContentDir ?? DEFAULT_CONTENT_DIR),
    unmappedLinks,
  };
  return {
    contentDir: options.contentDir ?? null,
    existingIds:
      options.existingIds ?? scanExistingPowerFeatIds(options.contentDir),
    cleanCtx,
    unmappedLinks,
    featsById: new Map(),
    unexpectedSections: [],
    unknownSourceKeys: [],
    unknownTags: [],
    duplicateMismatches: [],
    idCollisions: [],
    bodyArtifacts: [],
    flagged: [],
    stats: { deduplicated: 0, skippedByCitation: 0 },
  };
}

function finalizeParseResult(ctx, feats, extra = {}) {
  return {
    feats,
    deduplicated: ctx.stats.deduplicated,
    skippedByCitation: ctx.stats.skippedByCitation,
    unexpectedSections: ctx.unexpectedSections,
    unknownSourceKeys: ctx.unknownSourceKeys,
    unknownTags: ctx.unknownTags,
    duplicateMismatches: ctx.duplicateMismatches,
    idCollisions: ctx.idCollisions,
    bodyArtifacts: ctx.bodyArtifacts,
    unmappedLinks: [...ctx.unmappedLinks].sort(),
    flagged: ctx.flagged,
    ...extra,
  };
}

function splitSphereSections(preprocessed) {
  const lines = preprocessed.split("\n");
  const sections = [];
  let current = null;

  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === 2) {
      if (current) sections.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) sections.push(current);
  return sections;
}

function splitFeatBlocks(
  sectionLines,
  allowedLevels = new Set([4]),
  bodyHeadingLevels = new Set(),
) {
  const preambleLines = [];
  const blocks = [];
  const unexpectedHeadings = [];
  let current = null;

  for (const line of sectionLines) {
    const heading = parseHeadingLine(line.trim());
    if (!heading) {
      (current ? current.lines : preambleLines).push(line);
      continue;
    }
    if (allowedLevels.has(heading.level)) {
      if (current) blocks.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
    } else if (current && bodyHeadingLevels.has(heading.level)) {
      current.lines.push(line);
    } else {
      unexpectedHeadings.push(line.trim());
    }
  }
  if (current) blocks.push(current);
  return { preambleLines, blocks, unexpectedHeadings };
}

function resolveFeatBookSlug(parsedHeading, sphere, ctx) {
  const key = parsedHeading.sourceKey;
  if (!key) {
    const handbook = PRIMARY_HANDBOOK_BY_SPHERE[sphere];
    if (handbook) return handbook;
    const msg = `Unmarked feat "${parsedHeading.name}" (${sphere}) has no primary handbook mapping`;
    ctx.unknownSourceKeys.push(msg);
    ctx.flagged.push(msg);
    return "";
  }

  const lowerKey = key.toLowerCase();
  if (lowerKey === "apoc") {
    const apocBook = APOC_BOOK_BY_SPHERE_ID[sphere]?.[parsedHeading.id];
    if (apocBook) return apocBook;
    const msg = `Unmapped [Apoc] feat "${parsedHeading.name}" (${sphere}/${parsedHeading.id})`;
    ctx.unknownSourceKeys.push(msg);
    ctx.flagged.push(msg);
    return "";
  }

  const mapped = CITATION_BOOK_MAP[lowerKey];
  if (mapped) return mapped;

  const msg = `Unknown citation "[${key}]" on "${parsedHeading.name}" (${sphere})`;
  ctx.unknownSourceKeys.push(msg);
  ctx.flagged.push(msg);
  return "";
}

export function buildFeatFilePath(contentDir, feat) {
  return path.join(
    contentDir,
    feat.bookSlug,
    "power",
    "feats",
    feat.folder ?? feat.sphere,
    `${feat.id}.md`,
  );
}

function recordHeadingIssues(parsed, scopeLabel, ctx) {
  for (const tag of parsed.unknownTags) {
    const msg = `Unknown heading tag "(${tag})" on "${parsed.name}" (${scopeLabel})`;
    ctx.unknownTags.push(msg);
    ctx.flagged.push(msg);
  }
  if (parsed.unknownBrackets.length > 0) {
    const msg = `Ambiguous citation brackets [${parsed.unknownBrackets.join("][")}] on "${parsed.name}" (${scopeLabel})`;
    ctx.unknownSourceKeys.push(msg);
    ctx.flagged.push(msg);
  }
}

function recordBodyArtifacts(candidate, ctx) {
  const scope = candidate.sphere ?? candidate.folder ?? "feat";
  for (const artifact of findBodyArtifacts(candidate.body)) {
    const msg = `Leaked ${artifact} in "${candidate.name}" (${scope}/${candidate.id})`;
    ctx.bodyArtifacts.push(msg);
    ctx.flagged.push(msg);
  }
}

function checkDuplicateFeat(existing, incoming, ctx) {
  const canonicalSphere = DUPLICATE_CANONICAL_SPHERE[incoming.id];
  if (!canonicalSphere || existing.sphere === incoming.sphere) {
    const msg = `Unexpected duplicate feat id "${incoming.id}" (${existing.sphere} vs ${incoming.sphere})`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
    return existing;
  }

  const normA = normalizeMechanicalBody(existing.body);
  const normB = normalizeMechanicalBody(incoming.body);
  if (normA !== normB) {
    const msg = `Mismatched duplicate mechanical text for "${incoming.id}" (${existing.sphere} vs ${incoming.sphere})`;
    ctx.duplicateMismatches.push(msg);
    ctx.flagged.push(msg);
    return existing;
  }

  ctx.stats.deduplicated += 1;
  return incoming.sphere === canonicalSphere ? incoming : existing;
}

function checkDiskCollision(feat, ctx) {
  if (!ctx.contentDir || !feat.bookSlug) return;
  const diskPaths = ctx.existingIds.get(feat.id);
  if (!diskPaths) return;
  const targetPath = path.resolve(buildFeatFilePath(ctx.contentDir, feat));
  const scope = feat.sphere ?? feat.folder ?? "feat";
  for (const diskPath of diskPaths) {
    if (diskPath === targetPath) continue;
    const msg = `Feat id "${feat.id}" (${scope}) collides with existing same-edition/shared feat ${diskPath}`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
  }
}

function hasUnexpectedPreamble(preambleLines) {
  return preambleLines.some((line) => {
    const t = line.trim();
    return t !== "" && !/^-{4,}$/.test(t) && !/^\[\[#[^\]]*\]\]$/.test(t);
  });
}

function validateSphereSection(section, ctx) {
  const rawName = normalizeQuotes(stripWikidotColor(section.rawTitle)).trim();
  const sphereId = kebab(rawName);
  const { preambleLines, blocks, unexpectedHeadings } = splitFeatBlocks(
    section.lines,
  );

  if (!VALID_SPHERES.has(sphereId) || blocks.length === 0) {
    ctx.unexpectedSections.push(rawName);
    ctx.flagged.push(
      `Unexpected sphere section "${rawName}" (sphere=${sphereId}, entries=${blocks.length})`,
    );
    return null;
  }
  if (unexpectedHeadings.length > 0) {
    ctx.unexpectedSections.push(rawName);
    ctx.flagged.push(
      `Unexpected heading(s) in "${rawName}": ${unexpectedHeadings.join(", ")}`,
    );
  }
  if (hasUnexpectedPreamble(preambleLines)) {
    ctx.unexpectedSections.push(rawName);
    ctx.flagged.push(`Unexpected preamble prose in "${rawName}"`);
  }
  return { sphereId, blocks };
}

// ─── Stage 3A: Sphere-focused feats parser ───────────────────────────────────

function processFeatBlock(block, sphere, ctx) {
  const parsed = parseFeatHeading(block.rawTitle);
  recordHeadingIssues(parsed, sphere, ctx);
  const bookSlug = resolveFeatBookSlug(parsed, sphere, ctx);
  const body = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);

  const candidate = {
    id: parsed.id,
    name: parsed.name,
    sphere,
    folder: sphere,
    bookSlug,
    tags: [],
    tier: "feat",
    body,
  };
  recordBodyArtifacts(candidate, ctx);

  const existing = ctx.featsById.get(candidate.id);
  if (existing) {
    const winner = checkDuplicateFeat(existing, candidate, ctx);
    ctx.featsById.set(candidate.id, winner);
  } else {
    ctx.featsById.set(candidate.id, candidate);
  }
}

export function parseOldSopSphereFocusedFeats(rawText, options = {}) {
  const ctx = createParseContext(options);
  const preprocessed = preprocessOldSopSource(rawText);
  const sections = splitSphereSections(preprocessed);

  if (sections.length === 0) {
    ctx.unexpectedSections.push("(none)");
    ctx.flagged.push("No H2 sphere sections found in input");
  }

  for (const section of sections) {
    const validated = validateSphereSection(section, ctx);
    if (!validated) continue;
    for (const block of validated.blocks) {
      processFeatBlock(block, validated.sphereId, ctx);
    }
  }

  const feats = [...ctx.featsById.values()];
  const bySphere = {};
  for (const feat of feats) {
    checkDiskCollision(feat, ctx);
    bySphere[feat.sphere] = bySphere[feat.sphere] ?? [];
    bySphere[feat.sphere].push(feat);
  }

  return finalizeParseResult(ctx, feats, { bySphere });
}

// ─── Stage 3B: Dual Sphere feats parser ──────────────────────────────────────

function recordUnknownSource(msg, ctx) {
  ctx.unknownSourceKeys.push(msg);
  ctx.flagged.push(msg);
  return "";
}

function compareHandbookDates(
  primaryBook,
  pairedBook,
  publishedDates,
  featName,
  ctx,
) {
  const datePrimary = publishedDates.get(primaryBook);
  const datePaired = publishedDates.get(pairedBook);
  if (!datePrimary || !datePaired) {
    return recordUnknownSource(
      `Missing publishedDate for handbooks "${primaryBook}" or "${pairedBook}" on "${featName}"`,
      ctx,
    );
  }
  return datePaired > datePrimary ? pairedBook : primaryBook;
}

function pickLaterHandbook(
  primarySphere,
  pairedSphere,
  publishedDates,
  featName,
  ctx,
) {
  const primaryBook = PRIMARY_HANDBOOK_BY_SPHERE[primarySphere];
  const pairedBook = PRIMARY_HANDBOOK_BY_SPHERE[pairedSphere];
  if (primaryBook && pairedBook) {
    return compareHandbookDates(
      primaryBook,
      pairedBook,
      publishedDates,
      featName,
      ctx,
    );
  }
  const singleBook = primaryBook ?? pairedBook;
  if (singleBook) return singleBook;
  return recordUnknownSource(
    `Unmarked dual-sphere feat "${featName}" (${primarySphere}/${pairedSphere}) has no primary handbook`,
    ctx,
  );
}

function resolveDualSphereBook(
  id,
  name,
  primarySphere,
  pairedSphere,
  sourceKey,
  publishedDates,
  ctx,
) {
  if (!sourceKey) {
    return pickLaterHandbook(
      primarySphere,
      pairedSphere,
      publishedDates,
      name,
      ctx,
    );
  }
  const lower = sourceKey.toLowerCase();
  if (lower === "apoc") {
    const apocBook = DUAL_SPHERE_APOC_BOOKS[id];
    if (apocBook) return apocBook;
    const msg = `Unmapped [Apoc] dual-sphere feat "${name}" (${id})`;
    ctx.unknownSourceKeys.push(msg);
    ctx.flagged.push(msg);
    return "";
  }
  const mapped = CITATION_BOOK_MAP[lower];
  if (mapped) return mapped;
  const msg = `Unknown citation "[${sourceKey}]" on dual-sphere feat "${name}" (${id})`;
  ctx.unknownSourceKeys.push(msg);
  ctx.flagged.push(msg);
  return "";
}

function pickDualSphereOrder(occA, occB, usopMeta) {
  const usopSphere = usopMeta.get(occA.id)?.sphere;
  if (usopSphere === occB.sphere) {
    return { primary: occB, paired: occA };
  }
  return { primary: occA, paired: occB };
}

function verifyDualSpherePair(occA, occB, ctx) {
  if (occA.sphere === occB.sphere) {
    const msg = `Duplicate dual-sphere feat "${occA.id}" listed twice under same sphere (${occA.sphere})`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
    return false;
  }
  const bodyMatch =
    normalizeMechanicalBody(occA.body) === normalizeMechanicalBody(occB.body);
  const citeMatch =
    (occA.sourceKey ?? "").toLowerCase() ===
    (occB.sourceKey ?? "").toLowerCase();
  const tagsMatch = occA.tags.join(",") === occB.tags.join(",");
  if (!bodyMatch || !citeMatch || !tagsMatch) {
    const msg = `Mismatched dual-sphere pair for "${occA.id}" (${occA.sphere} vs ${occB.sphere})`;
    ctx.duplicateMismatches.push(msg);
    ctx.flagged.push(msg);
    return false;
  }
  return true;
}

function collectDualSphereOccurrences(sections, ctx) {
  const byId = new Map();
  for (const section of sections) {
    const validated = validateSphereSection(section, ctx);
    if (!validated) continue;
    for (const block of validated.blocks) {
      const parsed = parseTaggedFeatHeading(block.rawTitle, {
        allowedParenTags: DUAL_SPHERE_ALLOWED_PAREN_TAGS,
        omitTags: DUAL_SPHERE_OMIT_TAGS,
      });
      recordHeadingIssues(parsed, validated.sphereId, ctx);
      const body = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);
      const occ = {
        id: parsed.id,
        name: parsed.name,
        sphere: validated.sphereId,
        sourceKey: parsed.sourceKey,
        tags: parsed.tags,
        body,
      };
      recordBodyArtifacts(occ, ctx);
      const list = byId.get(occ.id) ?? [];
      list.push(occ);
      byId.set(occ.id, list);
    }
  }
  return byId;
}

export function parseOldSopDualSphereFeats(rawText, options = {}) {
  const ctx = createParseContext(options);
  const usopMeta =
    options.usopMeta ??
    scanUsopFeatMetadata(options.metaContentDir ?? DEFAULT_CONTENT_DIR);
  const publishedDates =
    options.publishedDates ??
    scanBookPublishedDates(options.metaContentDir ?? DEFAULT_CONTENT_DIR);

  const preprocessed = preprocessOldSopSource(rawText);
  const sections = splitSphereSections(preprocessed);
  if (sections.length === 0) {
    ctx.unexpectedSections.push("(none)");
    ctx.flagged.push("No H2 sphere sections found in dual-sphere input");
  }

  const occurrencesById = collectDualSphereOccurrences(sections, ctx);
  const feats = [];
  const bySphere = {};

  for (const [id, occs] of occurrencesById) {
    if (occs.length !== 2) {
      const spheres = occs.map((o) => o.sphere).join(", ");
      const msg = `Dual-sphere feat "${id}" has ${occs.length} occurrence(s) (${spheres}); expected 2`;
      ctx.idCollisions.push(msg);
      ctx.flagged.push(msg);
      continue;
    }
    if (!verifyDualSpherePair(occs[0], occs[1], ctx)) continue;

    ctx.stats.deduplicated += 1;
    const { primary, paired } = pickDualSphereOrder(occs[0], occs[1], usopMeta);
    const bookSlug = resolveDualSphereBook(
      id,
      primary.name,
      primary.sphere,
      paired.sphere,
      primary.sourceKey,
      publishedDates,
      ctx,
    );
    const feat = {
      id,
      name: primary.name,
      sphere: primary.sphere,
      dualSphere: paired.sphere,
      folder: primary.sphere,
      bookSlug,
      tags: primary.tags,
      tier: "feat",
      body: primary.body,
    };
    checkDiskCollision(feat, ctx);
    feats.push(feat);
    bySphere[feat.sphere] = bySphere[feat.sphere] ?? [];
    bySphere[feat.sphere].push(feat);
  }

  return finalizeParseResult(ctx, feats, { bySphere });
}

// ─── Stage 3C: Handbook Category feats parser ────────────────────────────────

function mergeCategoryTags(config, parsedTags, id) {
  const merged = new Set([
    ...(config.baseTags ?? []),
    ...parsedTags,
    ...(config.extraTagsById?.[id] ?? []),
  ]);
  return [...merged].sort();
}

function resolveCategorySphere(config, id, usopMeta) {
  if (config.sphereOverrides && Object.hasOwn(config.sphereOverrides, id)) {
    return config.sphereOverrides[id];
  }
  if (usopMeta.has(id)) {
    return usopMeta.get(id).sphere;
  }
  return config.defaultSphere;
}

function checkCrossListedParity(
  id,
  body,
  categoryKey,
  crossListedFeatsById,
  ctx,
) {
  const existing = crossListedFeatsById?.get(id);
  if (!existing) return;
  if (
    normalizeMechanicalBody(body) !== normalizeMechanicalBody(existing.body)
  ) {
    const msg = `Cross-listed feat "${id}" in "${categoryKey}" differs mechanically from dual-sphere definition`;
    ctx.duplicateMismatches.push(msg);
    ctx.flagged.push(msg);
  }
}

function checkCategoryCitation(parsed, categoryKey, config, ctx) {
  const lowerCite = parsed.sourceKey?.toLowerCase();
  if (lowerCite && config.skipCitationKeys?.has(lowerCite)) {
    ctx.stats.skippedByCitation += 1;
    return true;
  }
  if (parsed.sourceKey && !config.bracketTagsMode) {
    recordUnknownSource(
      `Unexpected citation "[${parsed.sourceKey}]" on "${parsed.name}" (${categoryKey})`,
      ctx,
    );
  }
  return false;
}

function registerCategoryFeat(feat, categoryKey, ctx) {
  recordBodyArtifacts(feat, ctx);
  if (ctx.featsById.has(feat.id)) {
    const msg = `Duplicate feat id "${feat.id}" inside category "${categoryKey}"`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
    return;
  }
  ctx.featsById.set(feat.id, feat);
}

function processCategoryBlock(
  block,
  categoryKey,
  config,
  usopMeta,
  options,
  ctx,
) {
  const parsed = parseTaggedFeatHeading(block.rawTitle, {
    allowedParenTags: config.allowedParenTags ?? new Set(),
    bracketTagsMode: Boolean(config.bracketTagsMode),
    allowedBracketTags: config.allowedBracketTags ?? new Set(),
  });
  if (checkCategoryCitation(parsed, categoryKey, config, ctx)) return;
  recordHeadingIssues(parsed, categoryKey, ctx);

  const body = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);
  if (config.skipIds?.has(parsed.id)) {
    checkCrossListedParity(
      parsed.id,
      body,
      categoryKey,
      options.crossListedFeatsById,
      ctx,
    );
    ctx.stats.deduplicated += 1;
    return;
  }

  const sphere = resolveCategorySphere(config, parsed.id, usopMeta);
  const feat = {
    id: parsed.id,
    name: parsed.name,
    ...(sphere ? { sphere } : {}),
    folder: config.folder,
    bookSlug: config.bookSlug,
    tags: mergeCategoryTags(config, parsed.tags, parsed.id),
    tier: "feat",
    body,
  };
  registerCategoryFeat(feat, categoryKey, ctx);
}

export function parseOldSopCategoryFeats(rawText, categoryKey, options = {}) {
  const config = CATEGORY_FEAT_CONFIGS[categoryKey];
  if (!config) {
    throw new Error(`Unknown feat category: "${categoryKey}"`);
  }
  const ctx = createParseContext(options);
  const usopMeta =
    options.usopMeta ??
    scanUsopFeatMetadata(options.metaContentDir ?? DEFAULT_CONTENT_DIR);
  const preprocessed = preprocessOldSopSource(rawText);
  const { blocks, unexpectedHeadings } = splitFeatBlocks(
    preprocessed.split("\n"),
  );

  if (blocks.length === 0) {
    ctx.unexpectedSections.push(categoryKey);
    ctx.flagged.push(`No H4 feat headings found in category "${categoryKey}"`);
  }
  if (unexpectedHeadings.length > 0) {
    ctx.unexpectedSections.push(categoryKey);
    ctx.flagged.push(
      `Unexpected heading(s) in "${categoryKey}": ${unexpectedHeadings.join(", ")}`,
    );
  }

  for (const block of blocks) {
    processCategoryBlock(block, categoryKey, config, usopMeta, options, ctx);
  }

  const feats = [...ctx.featsById.values()];
  for (const feat of feats) {
    checkDiskCollision(feat, ctx);
  }
  return finalizeParseResult(ctx, feats, { category: categoryKey });
}

// ─── Stage 3D: Combined Wave 5C-2A batch parser ──────────────────────────────

function mergeDiagnosticResults(results, allFeats, batchIdCollisions) {
  const merged = {
    feats: allFeats,
    deduplicated: 0,
    skippedByCitation: 0,
    unexpectedSections: [],
    unknownSourceKeys: [],
    unknownTags: [],
    duplicateMismatches: [],
    idCollisions: [...batchIdCollisions],
    bodyArtifacts: [],
    unmappedLinks: [],
    flagged: [...batchIdCollisions],
  };
  const links = new Set();
  for (const res of results) {
    merged.deduplicated += res.deduplicated;
    merged.skippedByCitation += res.skippedByCitation ?? 0;
    merged.unexpectedSections.push(...res.unexpectedSections);
    merged.unknownSourceKeys.push(...res.unknownSourceKeys);
    merged.unknownTags.push(...res.unknownTags);
    merged.duplicateMismatches.push(...res.duplicateMismatches);
    merged.idCollisions.push(...res.idCollisions);
    merged.bodyArtifacts.push(...res.bodyArtifacts);
    merged.flagged.push(...res.flagged);
    for (const link of res.unmappedLinks) links.add(link);
  }
  merged.unmappedLinks = [...links].sort();
  return merged;
}

function buildBatchSharedOptions(options) {
  const metaContentDir = options.metaContentDir ?? DEFAULT_CONTENT_DIR;
  return {
    ...options,
    metaContentDir,
    existingIds:
      options.existingIds ?? scanExistingPowerFeatIds(options.contentDir),
    usopMeta: options.usopMeta ?? scanUsopFeatMetadata(metaContentDir),
    publishedDates:
      options.publishedDates ?? scanBookPublishedDates(metaContentDir),
    linkResolver:
      options.linkResolver ??
      buildRepoLinkResolver(options.linkContentDir ?? DEFAULT_CONTENT_DIR),
  };
}

function collectBatchFeats(results) {
  const allFeats = [];
  const seenIds = new Map();
  const batchIdCollisions = [];
  for (const res of results) {
    for (const feat of res.feats) {
      const prev = seenIds.get(feat.id);
      if (prev) {
        batchIdCollisions.push(
          `Cross-file duplicate feat id "${feat.id}" (${prev.folder} vs ${feat.folder})`,
        );
      } else {
        seenIds.set(feat.id, feat);
        allFeats.push(feat);
      }
    }
  }
  return { allFeats, batchIdCollisions };
}

export function parseOldSopWave5c2a(archiveDir, options = {}) {
  const sharedOpts = buildBatchSharedOptions(options);

  const dualRaw = fs.readFileSync(
    path.join(archiveDir, DUAL_SPHERE_SOURCE_FILE),
    "utf8",
  );
  const dualResult = parseOldSopDualSphereFeats(dualRaw, sharedOpts);
  const dualById = new Map(dualResult.feats.map((f) => [f.id, f]));

  const results = [dualResult];
  const byCategory = { "dual-sphere": dualResult.feats };

  for (const [categoryKey, config] of Object.entries(CATEGORY_FEAT_CONFIGS)) {
    const raw = fs.readFileSync(
      path.join(archiveDir, config.sourceFile),
      "utf8",
    );
    const catResult = parseOldSopCategoryFeats(raw, categoryKey, {
      ...sharedOpts,
      crossListedFeatsById: dualById,
    });
    results.push(catResult);
    byCategory[categoryKey] = catResult.feats;
  }

  const { allFeats, batchIdCollisions } = collectBatchFeats(results);
  return {
    ...mergeDiagnosticResults(results, allFeats, batchIdCollisions),
    byCategory,
  };
}

// ─── Stage 3E: Wave 5C-2B-1 parsers (Racial, Item Creation, Protokinesis, Technomancy) ──

function validateFlatBlocks(blocks, unexpectedHeadings, scopeLabel, ctx) {
  if (blocks.length === 0) {
    ctx.unexpectedSections.push(scopeLabel);
    ctx.flagged.push(`No feat headings found in "${scopeLabel}"`);
  }
  if (unexpectedHeadings.length > 0) {
    ctx.unexpectedSections.push(scopeLabel);
    ctx.flagged.push(
      `Unexpected heading(s) in "${scopeLabel}": ${unexpectedHeadings.join(", ")}`,
    );
  }
}

function finalizeFlatFeatSet(ctx, extra) {
  const feats = [...ctx.featsById.values()];
  for (const feat of feats) {
    checkDiskCollision(feat, ctx);
  }
  return finalizeParseResult(ctx, feats, extra);
}

export function parseOldSopRacialFeats(rawText, options = {}) {
  const ctx = createParseContext(options);
  const usopMeta =
    options.usopMeta ??
    scanUsopFeatMetadata(options.metaContentDir ?? DEFAULT_CONTENT_DIR);
  const preprocessed = preprocessOldSopSource(rawText);
  const { blocks, unexpectedHeadings } = splitFeatBlocks(
    preprocessed.split("\n"),
  );
  validateFlatBlocks(blocks, unexpectedHeadings, "racial", ctx);

  for (const block of blocks) {
    const parsed = parseTaggedFeatHeading(block.rawTitle, {
      allowedParenTags: RACIAL_ALLOWED_PAREN_TAGS,
      ignoredBracketTokens: RACIAL_ALLOWED_RACE_BRACKETS,
    });
    recordHeadingIssues(parsed, "racial", ctx);
    const body = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);
    const sphere = usopMeta.get(parsed.id)?.sphere;
    const tags = [...new Set(["racial", ...parsed.tags])].sort();
    const feat = {
      id: parsed.id,
      name: parsed.name,
      ...(sphere ? { sphere } : {}),
      folder: "racial",
      bookSlug: "players-guide-to-skybourne",
      tags,
      tier: "feat",
      body,
    };
    registerCategoryFeat(feat, "racial", ctx);
  }

  return finalizeFlatFeatSet(ctx, { category: "racial" });
}

function prependReplacesNotice(body, replaces) {
  if (!replaces) return body;
  return `*${replaces}.*\n\n${body}`;
}

export function parseOldSopItemCreationFeats(rawText, options = {}) {
  const ctx = createParseContext(options);
  const preprocessed = preprocessOldSopSource(rawText);
  const { blocks, unexpectedHeadings } = splitFeatBlocks(
    preprocessed.split("\n"),
    ITEM_CREATION_HEADING_LEVELS,
  );
  validateFlatBlocks(blocks, unexpectedHeadings, "item-creation", ctx);

  for (const block of blocks) {
    const parsed = parseTaggedFeatHeading(block.rawTitle, {
      allowedParenTags: ITEM_CREATION_ALLOWED_PAREN_TAGS,
      extractReplaces: true,
    });
    if (parsed.sourceKey) {
      recordUnknownSource(
        `Unexpected citation "[${parsed.sourceKey}]" on "${parsed.name}" (item-creation)`,
        ctx,
      );
    }
    recordHeadingIssues(parsed, "item-creation", ctx);
    const cleanedBody = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);
    const body = prependReplacesNotice(cleanedBody, parsed.replaces);
    const folder = ITEM_CREATION_FOLDER_OVERRIDES[parsed.id] ?? "item-creation";
    const tags = Object.hasOwn(ITEM_CREATION_TAG_OVERRIDES, parsed.id)
      ? [...ITEM_CREATION_TAG_OVERRIDES[parsed.id]]
      : parsed.tags;
    const feat = {
      id: parsed.id,
      name: parsed.name,
      folder,
      bookSlug: "spheres-of-power",
      tags,
      tier: "feat",
      body,
    };
    registerCategoryFeat(feat, "item-creation", ctx);
  }

  return finalizeFlatFeatSet(ctx, { category: "item-creation" });
}

function resolveProtokinesisTarget(parsed, usopMeta, ctx) {
  if (!parsed.sourceKey) {
    return {
      skip: false,
      bookSlug: "telekinetics-handbook",
      sphere: usopMeta.get(parsed.id)?.sphere,
    };
  }
  if (parsed.sourceKey.toLowerCase() !== "apoc") {
    recordUnknownSource(
      `Unexpected citation "[${parsed.sourceKey}]" on "${parsed.name}" (protokinesis)`,
      ctx,
    );
    return { skip: false, bookSlug: "", sphere: undefined };
  }
  if (PROTOKINESIS_REUSED_APOC_IDS.has(parsed.id)) {
    ctx.stats.skippedByCitation += 1;
    return { skip: true, bookSlug: "", sphere: undefined };
  }
  const spec = PROTOKINESIS_NEW_APOC_SPECS[parsed.id];
  if (spec) {
    return { skip: false, bookSlug: spec.bookSlug, sphere: spec.sphere };
  }
  recordUnknownSource(
    `Unmapped [Apoc] protokinesis feat "${parsed.name}" (${parsed.id})`,
    ctx,
  );
  return { skip: false, bookSlug: "", sphere: undefined };
}

function extractProtokinesisBlocks(preprocessed, ctx) {
  const sections = splitSphereSections(preprocessed);
  let featBlocks = null;

  for (const section of sections) {
    const rawName = normalizeQuotes(stripWikidotColor(section.rawTitle)).trim();
    const key = rawName.toLowerCase();
    const { blocks, unexpectedHeadings } = splitFeatBlocks(section.lines);
    if (PROTOKINESIS_ALLOWED_SKIP_H2.has(key)) {
      if (blocks.length > 0 || unexpectedHeadings.length > 0) {
        ctx.unexpectedSections.push(rawName);
        ctx.flagged.push(
          `Skipped protokinesis section "${rawName}" unexpectedly contained headings`,
        );
      }
      continue;
    }
    if (key === "feats") {
      if (unexpectedHeadings.length > 0) {
        ctx.unexpectedSections.push(rawName);
        ctx.flagged.push(
          `Unexpected heading(s) in protokinesis "${rawName}": ${unexpectedHeadings.join(", ")}`,
        );
      }
      featBlocks = blocks;
      continue;
    }
    ctx.unexpectedSections.push(rawName);
    ctx.flagged.push(`Unexpected protokinesis H2 section "${rawName}"`);
  }

  if (!featBlocks || featBlocks.length === 0) {
    ctx.unexpectedSections.push("Feats");
    ctx.flagged.push(
      "No H2 Feats section with H4 entries found in protokinesis",
    );
    return [];
  }
  return featBlocks;
}

export function parseOldSopProtokinesisFeats(rawText, options = {}) {
  const ctx = createParseContext(options);
  const usopMeta =
    options.usopMeta ??
    scanUsopFeatMetadata(options.metaContentDir ?? DEFAULT_CONTENT_DIR);
  const preprocessed = preprocessOldSopSource(rawText);
  const blocks = extractProtokinesisBlocks(preprocessed, ctx);

  for (const block of blocks) {
    const parsed = parseTaggedFeatHeading(block.rawTitle, {
      allowedParenTags: PROTOKINESIS_ALLOWED_PAREN_TAGS,
    });
    recordHeadingIssues(parsed, "protokinesis", ctx);
    const target = resolveProtokinesisTarget(parsed, usopMeta, ctx);
    if (target.skip) continue;
    const body = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);
    const tags = [...new Set(["protokinesis", ...parsed.tags])].sort();
    const feat = {
      id: parsed.id,
      name: parsed.name,
      ...(target.sphere ? { sphere: target.sphere } : {}),
      folder: "protokinesis",
      bookSlug: target.bookSlug,
      tags,
      tier: "feat",
      body,
    };
    registerCategoryFeat(feat, "protokinesis", ctx);
  }

  return finalizeFlatFeatSet(ctx, { category: "protokinesis" });
}

function extractH1SectionLines(preprocessed, targetHeadingLower) {
  const lines = preprocessed.split("\n");
  let active = false;
  const collected = [];
  let found = false;

  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === 1) {
      const key = normalizeQuotes(stripWikidotColor(heading.rawTitle))
        .trim()
        .toLowerCase();
      active = key === targetHeadingLower;
      if (active) found = true;
      continue;
    }
    if (active) collected.push(line);
  }
  return found ? collected : null;
}

function cleanTechnomancyBody(rawBody, cleanCtx) {
  const stripped = rawBody
    .replace(/\^\^SoP\^\^/gi, "")
    .replace(/([^\n])\n(\*\*Prerequisites?:\*\*)/g, "$1\n\n$2");
  return cleanFeatBody(stripped, cleanCtx);
}

export function parseOldSopTechnomancyFeats(rawText, options = {}) {
  const ctx = createParseContext(options);
  const preprocessed = preprocessOldSopSource(rawText);
  const sectionLines = extractH1SectionLines(preprocessed, "feats");
  if (!sectionLines) {
    ctx.unexpectedSections.push("Feats");
    ctx.flagged.push("No H1 Feats section found in technomancy archive");
    return finalizeFlatFeatSet(ctx, { category: "technomancy-feats" });
  }

  const { blocks, unexpectedHeadings } = splitFeatBlocks(sectionLines);
  validateFlatBlocks(blocks, unexpectedHeadings, "technomancy-feats", ctx);

  for (const block of blocks) {
    const parsed = parseTaggedFeatHeading(block.rawTitle, {
      allowedParenTags: TECHNOMANCY_ALLOWED_PAREN_TAGS,
      omitTags: TECHNOMANCY_OMIT_TAGS,
    });
    if (parsed.sourceKey) {
      recordUnknownSource(
        `Unexpected citation "[${parsed.sourceKey}]" on "${parsed.name}" (technomancy-feats)`,
        ctx,
      );
    }
    recordHeadingIssues(parsed, "technomancy-feats", ctx);
    const spec = TECHNOMANCY_FEAT_SPECS[parsed.id];
    if (!spec) {
      ctx.unexpectedSections.push(parsed.id);
      ctx.flagged.push(
        `Unmapped technomancy feat "${parsed.name}" (${parsed.id})`,
      );
      continue;
    }
    const body = cleanTechnomancyBody(block.lines.join("\n"), ctx.cleanCtx);
    const feat = {
      id: spec.id,
      name: parsed.name,
      ...(spec.sphere ? { sphere: spec.sphere } : {}),
      ...(spec.dualSphere ? { dualSphere: spec.dualSphere } : {}),
      folder: spec.folder,
      bookSlug: TECHNOMANCY_BOOK_SLUG,
      tags: [...spec.tags],
      tier: "feat",
      body,
    };
    registerCategoryFeat(feat, "technomancy-feats", ctx);
  }

  return finalizeFlatFeatSet(ctx, { category: "technomancy-feats" });
}

export function parseOldSopWave5c2b1(archiveDir, options = {}) {
  const sharedOpts = buildBatchSharedOptions(options);
  const specs = [
    ["racial", RACIAL_SOURCE_FILE, parseOldSopRacialFeats],
    ["item-creation", ITEM_CREATION_SOURCE_FILE, parseOldSopItemCreationFeats],
    ["protokinesis", PROTOKINESIS_SOURCE_FILE, parseOldSopProtokinesisFeats],
    ["technomancy-feats", TECHNOMANCY_SOURCE_FILE, parseOldSopTechnomancyFeats],
  ];

  const results = [];
  const byCategory = {};
  for (const [key, sourceFile, parser] of specs) {
    const raw = fs.readFileSync(path.join(archiveDir, sourceFile), "utf8");
    const res = parser(raw, sharedOpts);
    results.push(res);
    byCategory[key] = res.feats;
  }

  const { allFeats, batchIdCollisions } = collectBatchFeats(results);
  return {
    ...mergeDiagnosticResults(results, allFeats, batchIdCollisions),
    byCategory,
  };
}

// ─── Stage 3F: Wave 5C-2B-2 final 10 Original feat pages ─────────────────────

const WAVE5C2B2_DEFAULT_BOOK = "spheres-of-power-expanded-options";

const WAVE5C2B2_APOC_BOOKS = {
  "terrain-defiler": "spheres-apocrypha-nature-talents-spirit",
  "terrain-focus": "spheres-apocrypha-nature-talents-spirit",
};

const WAVE5C2B2_3PP_BOOKS = {
  "trinity-warrior": "city-of-seven-seraphs",
};

const WAVE5C2B2_CITATION_BOOKS = {
  core: "spheres-of-power",
  "abj. hb": "abjurers-handbook",
  "s&p": "champions-of-the-spheres-study-and-practice",
};

// Unmarked feats whose prerequisites depend on a single converted Original
// sphere handbook's talents or archetype features (beyond direct USoP sphere).
const WAVE5C2B2_UNMARKED_BOOKS = {
  "counterspelling-strike": "abjurers-handbook",
  "web-mastery-combat": "shapeshifters-handbook",
  "cooperative-mind": "shapeshifters-handbook",
  "extra-breadth-of-form": "shapeshifters-handbook",
  "extra-electrokinetic-stunt": "telekinetics-handbook",
  "extra-unseen-augmentation": "telekinetics-handbook",
  "extra-iatrogen": "vivomancers-handbook",
  "extra-swarm-powers": "necromancers-handbook",
  spellthief: "enhancers-handbook",
  "contingency-tampering": "enhancers-handbook",
  "cumulative-nimbus": "tempestarians-handbook",
  "channel-destruction-greater": "destroyers-handbook",
  "psychosomatic-suffering": "tricksters-handbook",
  "master-of-blood": "sanguinists-handbook",
};

// Spelling or naming aliases from Original SoP slugs to USoP feat slugs.
const WAVE5C2B2_USOP_ALIASES = {
  "precognicient-protection": "precogniscent-protection",
  "precognicient-resistance": "precogniscent-resistance",
  "precognicient-smite": "precogniscent-smite",
  "enhanced-contingency": "contingency-enhanced",
};

// Explicit folder/sphere/tags overrides where Original SoP differs from USoP
// or lacks a direct USoP counterpart.
const WAVE5C2B2_METADATA_OVERRIDES = {
  "web-mastery-combat": {
    folder: "combat",
    sphere: "alteration",
    tags: ["combat"],
  },
  "counterspelling-strike": {
    folder: "combat",
    tags: ["combat", "counterspell"],
  },
  "channel-destruction-greater": {
    folder: "channeling",
    sphere: "destruction",
    tags: ["channeling"],
  },
  "psychosomatic-suffering": {
    sphere: "illusion",
  },
  "master-of-blood": {
    sphere: "blood",
  },
};

// Relative paths under src/content/ for the 3 full-body PR #150 duplicates.
const WAVE5C2B2_PR150_PATHS = {
  "shadowstuff-armament":
    "tricksters-handbook/power/feats/surreal/shadowstuff-armament.md",
  "venomous-spit": "conjurers-handbook/power/feats/companion/venomous-spit.md",
  "web-mastery": "conjurers-handbook/power/feats/companion/web-mastery.md",
};

export const WAVE5C2B2_PAGE_CONFIGS = {
  aristeia: {
    sourceFile: "old-aristeia-feats.txt",
    defaultFolder: "aristeia",
    baseTags: ["aristeia"],
    allowedParenTags: new Set(["aristeia", "luck"]),
  },
  theurge: {
    sourceFile: "old-theurge-feats.txt",
    defaultFolder: "theurge",
    baseTags: ["theurge"],
    allowedParenTags: new Set(["theurge"]),
  },
  combat: {
    sourceFile: "old-combat-feats.txt",
    defaultFolder: "combat",
    baseTags: ["combat"],
    allowedParenTags: new Set(["combat", "style", "surreal", "companion"]),
    omitTags: new Set(["style"]),
    reuseIds: new Set(["warrior-disciple"]),
    skipPr150Ids: new Set(["shadowstuff-armament", "venomous-spit"]),
  },
  counterspell: {
    sourceFile: "old-counterspell-feats.txt",
    defaultFolder: "counterspell",
    baseTags: ["counterspell"],
    allowedParenTags: new Set(["combat"]),
    reuseIds: new Set(["harmonic-counter"]),
    skipProxyStubIds: new Set(["proxy-counterspell"]),
    crossFileDupIds: new Set(["counterspelling-strike"]),
  },
  drawback: {
    sourceFile: "old-drawback-feats.txt",
    defaultFolder: "drawback",
    baseTags: ["drawback"],
    allowedParenTags: new Set(["drawback", "metamagic", "proxy", "champion"]),
    reuseIds: new Set([
      "bottled-spells",
      "magic-runes",
      "power-of-friendship",
      "burst-of-concentration",
      "combatant-caster",
      "curse-mastery",
      "fast-focus",
      "habit-forming",
      "instinctual-skittishness",
      "powerful-focus",
      "prepared-diagram",
      "resistant-veins",
      "unified-focus",
      "witchwarped",
      "insidious-magic",
    ]),
    skipProxyStubIds: new Set(["mystic-choreography", "suffer-by-proxy"]),
  },
  extra: {
    sourceFile: "old-extra-feats.txt",
    defaultFolder: "extra",
    baseTags: ["extra"],
    allowedParenTags: new Set(),
    reuseIds: new Set([
      "extra-arsenal-trick",
      "extra-bestial-trait",
      "extra-emotion",
      "extra-invocations",
      "extra-magic-talent",
      "extra-mystic-combat",
      "extra-nexus-powers",
      "extra-psionics",
      "extra-secret",
      "extra-shadowstuff",
      "extra-spell-points",
    ]),
  },
  general: {
    sourceFile: "old-general-feats.txt",
    defaultFolder: "general",
    baseTags: ["general"],
    allowedParenTags: new Set(),
    reuseIds: new Set(["harmonic-resilience"]),
  },
  metamagic: {
    sourceFile: "old-metamagic-feats.txt",
    defaultFolder: "metamagic",
    baseTags: ["metamagic"],
    allowedParenTags: new Set(["metamagic"]),
    bodyHeadingLevels: new Set([5]),
  },
  ritual: {
    sourceFile: "old-ritual-feats.txt",
    defaultFolder: "ritual",
    baseTags: ["ritual"],
    allowedParenTags: new Set(),
    reuseIds: new Set(["ritual-caster", "ritual-master"]),
  },
  teamwork: {
    sourceFile: "old-teamwork-feats.txt",
    defaultFolder: "teamwork",
    baseTags: ["teamwork"],
    allowedParenTags: new Set(["teamwork"]),
  },
};

function stripNonMechanicalDupLines(text) {
  return normalizeQuotes(text)
    .replace(/^\(See Also:[^\n]*\)\s*$/gim, "")
    .replace(/^\*\*Errata:\*\*[^\n]*$/gim, "")
    .replace(/^\^\^?\*\*Wiki Note:\*\*[^\n]*$/gim, "")
    .replace(/^\^\^Wiki Note:[^\n]*$/gim, "")
    .replace(/^\*\*Wiki Note:\*\*[^\n]*$/gim, "");
}

function readDiskBodyAfterFrontmatter(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/);
  return match ? raw.slice(match[0].length) : raw;
}

function verifyPr150DuplicateParity(id, rawBody, pageKey, metaContentDir, ctx) {
  const relPath = WAVE5C2B2_PR150_PATHS[id];
  if (!relPath || !metaContentDir) return;
  const diskPath = path.join(metaContentDir, relPath);
  if (!fs.existsSync(diskPath)) return;
  const incomingNorm = normalizeMechanicalBody(
    stripNonMechanicalDupLines(rawBody),
  );
  const diskNorm = normalizeMechanicalBody(
    stripNonMechanicalDupLines(readDiskBodyAfterFrontmatter(diskPath)),
  );
  if (incomingNorm !== diskNorm) {
    const msg = `PR #150 duplicate "${id}" in "${pageKey}" differs mechanically from ${relPath}`;
    ctx.duplicateMismatches.push(msg);
    ctx.flagged.push(msg);
  }
}

function verifyProxyStubBody(id, rawBody, pageKey, ctx) {
  const trimmed = rawBody.trim();
  if (
    !/^See the \[\[\[proxy-feats\s*\|\s*Proxy\]\]\] section\.$/i.test(trimmed)
  ) {
    const msg = `Expected proxy cross-reference stub for "${id}" in "${pageKey}", got "${trimmed.slice(0, 80)}"`;
    ctx.duplicateMismatches.push(msg);
    ctx.flagged.push(msg);
  }
}

const WAVE5C2B2_SCOPED_CITATION_MAPS = {
  apoc: WAVE5C2B2_APOC_BOOKS,
  "3pp": WAVE5C2B2_3PP_BOOKS,
};

function resolveWave5c2b2CitedBook(emitId, name, sourceKey, pageKey, ctx) {
  const lower = sourceKey.toLowerCase();
  const scopedMap = WAVE5C2B2_SCOPED_CITATION_MAPS[lower];
  if (scopedMap) {
    return (
      scopedMap[emitId] ??
      recordUnknownSource(
        `Unmapped [${sourceKey}] feat "${name}" (${pageKey}/${emitId})`,
        ctx,
      )
    );
  }
  return (
    WAVE5C2B2_CITATION_BOOKS[lower] ??
    recordUnknownSource(
      `Unknown citation "[${sourceKey}]" on "${name}" (${pageKey})`,
      ctx,
    )
  );
}

function resolveWave5c2b2Book(emitId, name, sourceKey, sphere, pageKey, ctx) {
  if (sourceKey) {
    return resolveWave5c2b2CitedBook(emitId, name, sourceKey, pageKey, ctx);
  }
  const byId = WAVE5C2B2_UNMARKED_BOOKS[emitId];
  if (byId) return byId;
  return PRIMARY_HANDBOOK_BY_SPHERE[sphere] ?? WAVE5C2B2_DEFAULT_BOOK;
}

function resolveWave5c2b2Sphere(override, usopEntry) {
  if (override && Object.hasOwn(override, "sphere")) return override.sphere;
  return usopEntry?.sphere;
}

function resolveWave5c2b2Tags(override, usopEntry, config, parsedTags) {
  if (override?.tags) return [...override.tags].sort();
  if (usopEntry?.tags !== undefined) return [...usopEntry.tags].sort();
  return [...new Set([...config.baseTags, ...parsedTags])].sort();
}

function resolveWave5c2b2Metadata(emitId, parsedTags, config, usopMeta) {
  const override = WAVE5C2B2_METADATA_OVERRIDES[emitId];
  const usopKey = WAVE5C2B2_USOP_ALIASES[emitId] ?? emitId;
  const usopEntry = usopMeta.get(usopKey);
  const folder =
    override?.folder ?? usopEntry?.category ?? config.defaultFolder;
  const sphere = resolveWave5c2b2Sphere(override, usopEntry);
  const tags = resolveWave5c2b2Tags(override, usopEntry, config, parsedTags);
  return { folder, sphere, tags };
}

function shouldSkipWave5c2b2Block(
  parsed,
  rawBody,
  pageKey,
  config,
  options,
  ctx,
) {
  if (config.reuseIds?.has(parsed.id)) {
    ctx.stats.skippedByCitation += 1;
    return true;
  }
  const isCompanionWebMastery =
    pageKey === "combat" &&
    parsed.id === "web-mastery" &&
    parsed.tags.includes("companion");
  if (config.skipPr150Ids?.has(parsed.id) || isCompanionWebMastery) {
    verifyPr150DuplicateParity(
      parsed.id,
      rawBody,
      pageKey,
      options.metaContentDir,
      ctx,
    );
    ctx.stats.deduplicated += 1;
    return true;
  }
  if (config.skipProxyStubIds?.has(parsed.id)) {
    verifyProxyStubBody(parsed.id, rawBody, pageKey, ctx);
    ctx.stats.deduplicated += 1;
    return true;
  }
  return false;
}

function processWave5c2b2Block(block, pageKey, config, usopMeta, options, ctx) {
  const parsed = parseTaggedFeatHeading(block.rawTitle, {
    allowedParenTags: config.allowedParenTags ?? new Set(),
    omitTags: config.omitTags ?? new Set(),
  });
  recordHeadingIssues(parsed, pageKey, ctx);

  const rawBody = block.lines.join("\n");
  if (
    shouldSkipWave5c2b2Block(parsed, rawBody, pageKey, config, options, ctx)
  ) {
    return;
  }

  const body = cleanFeatBody(rawBody, ctx.cleanCtx);
  if (
    config.crossFileDupIds?.has(parsed.id) &&
    options.crossListedFeatsById?.has(parsed.id)
  ) {
    checkCrossListedParity(
      parsed.id,
      body,
      pageKey,
      options.crossListedFeatsById,
      ctx,
    );
    ctx.stats.deduplicated += 1;
    return;
  }

  const emitId =
    pageKey === "combat" && parsed.id === "web-mastery"
      ? "web-mastery-combat"
      : parsed.id;
  const { folder, sphere, tags } = resolveWave5c2b2Metadata(
    emitId,
    parsed.tags,
    config,
    usopMeta,
  );
  const bookSlug = resolveWave5c2b2Book(
    emitId,
    parsed.name,
    parsed.sourceKey,
    sphere,
    pageKey,
    ctx,
  );

  const feat = {
    id: emitId,
    name: parsed.name,
    ...(sphere ? { sphere } : {}),
    folder,
    bookSlug,
    tags,
    tier: "feat",
    body,
  };
  registerCategoryFeat(feat, pageKey, ctx);
}

export function parseOldSopWave5c2b2Page(rawText, pageKey, options = {}) {
  const config = WAVE5C2B2_PAGE_CONFIGS[pageKey];
  if (!config) {
    throw new Error(`Unknown Wave 5C-2B-2 feat page: "${pageKey}"`);
  }
  const ctx = createParseContext(options);
  const metaContentDir = options.metaContentDir ?? DEFAULT_CONTENT_DIR;
  const usopMeta = options.usopMeta ?? scanUsopFeatMetadata(metaContentDir);
  const preprocessed = preprocessOldSopSource(rawText);
  const { blocks, unexpectedHeadings } = splitFeatBlocks(
    preprocessed.split("\n"),
    new Set([4]),
    config.bodyHeadingLevels ?? new Set(),
  );
  validateFlatBlocks(blocks, unexpectedHeadings, pageKey, ctx);

  const pageOpts = { ...options, metaContentDir };
  for (const block of blocks) {
    processWave5c2b2Block(block, pageKey, config, usopMeta, pageOpts, ctx);
  }

  return finalizeFlatFeatSet(ctx, { category: pageKey });
}

export function parseOldSopWave5c2b2(archiveDir, options = {}) {
  const sharedOpts = buildBatchSharedOptions(options);
  const results = [];
  const byCategory = {};
  const seenById = new Map();

  for (const [pageKey, config] of Object.entries(WAVE5C2B2_PAGE_CONFIGS)) {
    const raw = fs.readFileSync(
      path.join(archiveDir, config.sourceFile),
      "utf8",
    );
    const res = parseOldSopWave5c2b2Page(raw, pageKey, {
      ...sharedOpts,
      crossListedFeatsById: seenById,
    });
    results.push(res);
    byCategory[pageKey] = res.feats;
    for (const feat of res.feats) {
      if (!seenById.has(feat.id)) seenById.set(feat.id, feat);
    }
  }

  const { allFeats, batchIdCollisions } = collectBatchFeats(results);
  return {
    ...mergeDiagnosticResults(results, allFeats, batchIdCollisions),
    byCategory,
  };
}

// ─── Stage 4: Rendering & two-phase safe writer ──────────────────────────────

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

export function renderFeatMarkdown(feat) {
  const fmLines = [
    "---",
    `id: ${yamlQuote(feat.id)}`,
    `name: ${yamlQuote(feat.name)}`,
  ];
  if (feat.sphere) {
    fmLines.push(`sphere: ${feat.sphere}`);
  }
  if (feat.dualSphere) {
    fmLines.push(`dualSphere: ${feat.dualSphere}`);
  }
  if (MIXED_EDITION_BOOKS.has(feat.bookSlug)) {
    fmLines.push('edition: "original"');
  }
  fmLines.push(`tags: ${fmArray(feat.tags)}`);
  fmLines.push(`tier: ${feat.tier}`);
  fmLines.push("---");
  return `${fmLines.join("\n")}\n\n${feat.body}\n`;
}

export function hasBlockingIssues(parsed) {
  return (
    parsed.unexpectedSections.length > 0 ||
    parsed.unknownSourceKeys.length > 0 ||
    parsed.unknownTags.length > 0 ||
    parsed.duplicateMismatches.length > 0 ||
    parsed.idCollisions.length > 0 ||
    parsed.bodyArtifacts.length > 0
  );
}

export function buildFeatOutputPlan(parsed, contentDir) {
  return parsed.feats.map((feat) => ({
    id: feat.id,
    sphere: feat.sphere ?? "",
    folder: feat.folder ?? feat.sphere ?? "",
    bookSlug: feat.bookSlug,
    filePath: buildFeatFilePath(contentDir, feat),
    content: renderFeatMarkdown(feat),
  }));
}

export function writeFeatPlan(plan, mode) {
  let written = 0;
  let skipped = 0;
  for (const item of plan) {
    if (PROTECTED_BOOKS.has(item.bookSlug)) {
      throw new Error(`Refusing to write to protected book: ${item.filePath}`);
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

// ─── Stage 5: CLI ────────────────────────────────────────────────────────────

const MODE_FLAGS = {
  "--write": "write",
  "--force": "force",
  "--dry-run": "dry-run",
};

const KIND_FLAGS = {
  "--sphere-focused": "sphere-focused",
  "--dual-sphere": "dual-sphere",
  "--wave5c2a": "wave5c2a",
  "--wave5c2b1": "wave5c2b1",
  "--wave5c2b2": "wave5c2b2",
  "--racial": "racial",
  "--item-creation": "item-creation",
  "--protokinesis": "protokinesis",
  "--technomancy-feats": "technomancy-feats",
  "--aristeia": "aristeia",
  "--theurge": "theurge",
  "--combat": "combat",
  "--counterspell": "counterspell",
  "--drawback": "drawback",
  "--extra": "extra",
  "--general": "general",
  "--metamagic": "metamagic",
  "--ritual": "ritual",
  "--teamwork": "teamwork",
};

const VALUE_FLAGS = {
  "--source": "sourceFile",
  "--archive": "archiveDir",
  "--out": "contentDir",
};

function parseCliArgs(argv) {
  const opts = {
    kind: "sphere-focused",
    category: null,
    sourceFile: null,
    archiveDir: DEFAULT_ARCHIVE_DIR,
    contentDir: DEFAULT_CONTENT_DIR,
    mode: "dry-run",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (MODE_FLAGS[arg]) opts.mode = MODE_FLAGS[arg];
    else if (KIND_FLAGS[arg]) opts.kind = KIND_FLAGS[arg];
    else if (VALUE_FLAGS[arg]) opts[VALUE_FLAGS[arg]] = argv[++i];
    else if (arg === "--category") {
      opts.kind = "category";
      opts.category = argv[++i];
    }
  }
  return opts;
}

function countByField(items, field) {
  const counts = {};
  for (const item of items) {
    const key = item[field] || "(none)";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function logReport(label, parsed, plan, writeResult) {
  const byFolder = countByField(plan, "folder");
  const byBook = countByField(plan, "bookSlug");
  const skippedCite = parsed.skippedByCitation ?? 0;
  console.log(
    `[${label}] feats=${parsed.feats.length} dedup=${parsed.deduplicated} skippedCite=${skippedCite} totalFiles=${plan.length} written=${writeResult.written} skipped=${writeResult.skipped}`,
  );
  console.log(`  byFolder=${JSON.stringify(byFolder)}`);
  console.log(`  byBook=${JSON.stringify(byBook)}`);
  if (parsed.unmappedLinks.length > 0) {
    console.log(`  UNMAPPED LINKS: ${parsed.unmappedLinks.join(" | ")}`);
  }
  for (const note of parsed.flagged) console.warn(`  FLAG: ${note}`);
}

const SINGLE_FILE_CLI_RUNNERS = {
  "sphere-focused": {
    label: "sphere-focused-feats",
    defaultFile: DEFAULT_SOURCE_FILE,
    parse: parseOldSopSphereFocusedFeats,
  },
  "dual-sphere": {
    label: "dual-sphere-feats",
    defaultFile: DUAL_SPHERE_SOURCE_FILE,
    parse: parseOldSopDualSphereFeats,
  },
  racial: {
    label: "racial-feats",
    defaultFile: RACIAL_SOURCE_FILE,
    parse: parseOldSopRacialFeats,
  },
  "item-creation": {
    label: "item-creation-feats",
    defaultFile: ITEM_CREATION_SOURCE_FILE,
    parse: parseOldSopItemCreationFeats,
  },
  protokinesis: {
    label: "protokinesis-feats",
    defaultFile: PROTOKINESIS_SOURCE_FILE,
    parse: parseOldSopProtokinesisFeats,
  },
  "technomancy-feats": {
    label: "technomancy-feats",
    defaultFile: TECHNOMANCY_SOURCE_FILE,
    parse: parseOldSopTechnomancyFeats,
  },
};

const BATCH_CLI_RUNNERS = {
  wave5c2a: parseOldSopWave5c2a,
  wave5c2b1: parseOldSopWave5c2b1,
  wave5c2b2: parseOldSopWave5c2b2,
};

function runCategoryCli(opts, baseOpts) {
  const config = CATEGORY_FEAT_CONFIGS[opts.category];
  if (!config) {
    throw new Error(`Unknown --category "${opts.category}"`);
  }
  const sourcePath =
    opts.sourceFile ?? path.join(opts.archiveDir, config.sourceFile);
  return {
    label: `category-${opts.category}`,
    parsed: parseOldSopCategoryFeats(
      fs.readFileSync(sourcePath, "utf8"),
      opts.category,
      baseOpts,
    ),
  };
}

function runWave5c2b2PageCli(opts, baseOpts) {
  const config = WAVE5C2B2_PAGE_CONFIGS[opts.kind];
  const sourcePath =
    opts.sourceFile ?? path.join(opts.archiveDir, config.sourceFile);
  return {
    label: `${opts.kind}-feats`,
    parsed: parseOldSopWave5c2b2Page(
      fs.readFileSync(sourcePath, "utf8"),
      opts.kind,
      baseOpts,
    ),
  };
}

function runParseForCli(opts) {
  const baseOpts = {
    contentDir: opts.contentDir,
    linkContentDir: DEFAULT_CONTENT_DIR,
    metaContentDir: DEFAULT_CONTENT_DIR,
  };
  const batchRunner = BATCH_CLI_RUNNERS[opts.kind];
  if (batchRunner) {
    return {
      label: opts.kind,
      parsed: batchRunner(opts.archiveDir, baseOpts),
    };
  }
  if (opts.kind === "category") return runCategoryCli(opts, baseOpts);
  if (Object.hasOwn(WAVE5C2B2_PAGE_CONFIGS, opts.kind)) {
    return runWave5c2b2PageCli(opts, baseOpts);
  }
  const runner =
    SINGLE_FILE_CLI_RUNNERS[opts.kind] ??
    SINGLE_FILE_CLI_RUNNERS["sphere-focused"];
  const sourcePath =
    opts.sourceFile ?? path.join(opts.archiveDir, runner.defaultFile);
  return {
    label: runner.label,
    parsed: runner.parse(fs.readFileSync(sourcePath, "utf8"), baseOpts),
  };
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const { label, parsed } = runParseForCli(opts);
  const plan = buildFeatOutputPlan(parsed, opts.contentDir);

  if (hasBlockingIssues(parsed)) {
    logReport(label, parsed, plan, { written: 0, skipped: 0 });
    console.error(
      "Aborting before writing files: blocking validation issue(s) encountered.",
    );
    process.exit(1);
  }

  const writeResult = writeFeatPlan(plan, opts.mode);
  logReport(label, parsed, plan, writeResult);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
