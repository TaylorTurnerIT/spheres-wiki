#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power sphere-focused feats
 * (`old-sphere-focused-feats.txt`).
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
const DEFAULT_CONTENT_DIR = path.resolve(__dirname, "../src/content");
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";
const DEFAULT_SOURCE_FILE = "old-sphere-focused-feats.txt";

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

// Canonical sphere assignment for the 3 intra-file cross-listed duplicate pairs.
export const DUPLICATE_CANONICAL_SPHERE = {
  "dark-comedy": "dark",
  "extradimensional-shadow": "warp",
  "event-horizon": "telekinesis",
};

// Mixed-edition books whose `_book.yaml` omits `edition` and therefore require
// explicit `edition: "original"` in feat frontmatter.
const MIXED_EDITION_BOOKS = new Set(["abjurers-handbook"]);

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
  {
    label: "leaked citation bracket",
    re: /\[(?:Core|Apoc|Abj\.?\s*HB|Fey\s*HB)\]/i,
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

// ─── Stage 2: Disk collision scanning ────────────────────────────────────────

function readYamlEdition(filePath) {
  if (!fs.existsSync(filePath)) return "";
  const raw = fs.readFileSync(filePath, "utf8");
  return raw.match(/^edition:\s*["']?([^"'\s#]+)["']?/m)?.[1] ?? "";
}

function readFeatFrontmatterMeta(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return { edition: "", isMythic: false };
  const edition = fm[1].match(/^edition:\s*["']?([^"'\s#]+)["']?/m)?.[1] ?? "";
  const isMythic =
    /\btags:\s*\[[^\]]*["']?mythic["']?[^\]]*\]/.test(fm[1]) ||
    /^tags:\s*\r?\n(?:[ \t]+-[ \t]+[^\r\n]+\r?\n)*[ \t]+-[ \t]+["']?mythic["']?\s*$/m.test(
      fm[1],
    );
  return { edition, isMythic };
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
    const bookEdition = readYamlEdition(path.join(bookDir, "_book.yaml"));
    scanBookPowerFeats(bookDir, bookEdition, idMap);
  }
  return idMap;
}

// ─── Stage 3: Section splitting & feat parsing ───────────────────────────────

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

function splitFeatBlocks(sectionLines) {
  const preambleLines = [];
  const blocks = [];
  const unexpectedHeadings = [];
  let current = null;

  for (const line of sectionLines) {
    const heading = parseHeadingLine(line.trim());
    if (heading) {
      if (heading.level === 4) {
        if (current) blocks.push(current);
        current = { rawTitle: heading.rawTitle, lines: [] };
      } else {
        unexpectedHeadings.push(line.trim());
      }
      continue;
    }
    if (current) current.lines.push(line);
    else preambleLines.push(line);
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
    feat.sphere,
    `${feat.id}.md`,
  );
}

function recordHeadingIssues(parsed, sphere, ctx) {
  for (const tag of parsed.unknownTags) {
    const msg = `Unknown heading tag "(${tag})" on "${parsed.name}" (${sphere})`;
    ctx.unknownTags.push(msg);
    ctx.flagged.push(msg);
  }
  if (parsed.unknownBrackets.length > 0) {
    const msg = `Ambiguous citation brackets [${parsed.unknownBrackets.join("][")}] on "${parsed.name}" (${sphere})`;
    ctx.unknownSourceKeys.push(msg);
    ctx.flagged.push(msg);
  }
}

function recordBodyArtifacts(candidate, ctx) {
  for (const artifact of findBodyArtifacts(candidate.body)) {
    const msg = `Leaked ${artifact} in "${candidate.name}" (${candidate.sphere}/${candidate.id})`;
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
  for (const diskPath of diskPaths) {
    if (diskPath === targetPath) continue;
    const msg = `Feat id "${feat.id}" (${feat.sphere}) collides with existing same-edition/shared feat ${diskPath}`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
  }
}

function processFeatBlock(block, sphere, ctx) {
  const parsed = parseFeatHeading(block.rawTitle);
  recordHeadingIssues(parsed, sphere, ctx);
  const bookSlug = resolveFeatBookSlug(parsed, sphere, ctx);
  const body = cleanFeatBody(block.lines.join("\n"), ctx.cleanCtx);

  const candidate = {
    id: parsed.id,
    name: parsed.name,
    sphere,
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

function hasUnexpectedPreamble(preambleLines) {
  return preambleLines.some((line) => {
    const t = line.trim();
    return t !== "" && !/^-{4,}$/.test(t) && !/^\[\[#[^\]]*\]\]$/.test(t);
  });
}

function processSphereSection(section, ctx) {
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
    return;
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

  for (const block of blocks) {
    processFeatBlock(block, sphereId, ctx);
  }
}

export function parseOldSopSphereFocusedFeats(rawText, options = {}) {
  const unmappedLinks = new Set();
  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildRepoLinkResolver(options.linkContentDir ?? DEFAULT_CONTENT_DIR),
    unmappedLinks,
  };
  const preprocessed = preprocessOldSopSource(rawText);
  const sections = splitSphereSections(preprocessed);
  const ctx = {
    contentDir: options.contentDir ?? null,
    existingIds: scanExistingPowerFeatIds(options.contentDir),
    cleanCtx,
    featsById: new Map(),
    unexpectedSections: [],
    unknownSourceKeys: [],
    unknownTags: [],
    duplicateMismatches: [],
    idCollisions: [],
    bodyArtifacts: [],
    flagged: [],
    stats: { deduplicated: 0 },
  };

  if (sections.length === 0) {
    ctx.unexpectedSections.push("(none)");
    ctx.flagged.push("No H2 sphere sections found in input");
  }

  for (const section of sections) {
    processSphereSection(section, ctx);
  }

  const feats = [...ctx.featsById.values()];
  const bySphere = {};
  for (const feat of feats) {
    checkDiskCollision(feat, ctx);
    bySphere[feat.sphere] = bySphere[feat.sphere] ?? [];
    bySphere[feat.sphere].push(feat);
  }

  return {
    feats,
    bySphere,
    deduplicated: ctx.stats.deduplicated,
    unexpectedSections: ctx.unexpectedSections,
    unknownSourceKeys: ctx.unknownSourceKeys,
    unknownTags: ctx.unknownTags,
    duplicateMismatches: ctx.duplicateMismatches,
    idCollisions: ctx.idCollisions,
    bodyArtifacts: ctx.bodyArtifacts,
    unmappedLinks: [...unmappedLinks].sort(),
    flagged: ctx.flagged,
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
    `sphere: ${feat.sphere}`,
  ];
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
    sphere: feat.sphere,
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

function parseCliArgs(argv) {
  const opts = {
    sourceFile: null,
    archiveDir: DEFAULT_ARCHIVE_DIR,
    contentDir: DEFAULT_CONTENT_DIR,
    mode: "dry-run",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (MODE_FLAGS[arg]) opts.mode = MODE_FLAGS[arg];
    else if (arg === "--source") opts.sourceFile = argv[++i];
    else if (arg === "--archive") opts.archiveDir = argv[++i];
    else if (arg === "--out") opts.contentDir = argv[++i];
  }
  return opts;
}

function countByField(items, field) {
  const counts = {};
  for (const item of items) {
    counts[item[field]] = (counts[item[field]] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function logReport(parsed, plan, writeResult) {
  const bySphere = countByField(plan, "sphere");
  const byBook = countByField(plan, "bookSlug");
  console.log(
    `[sphere-focused-feats] feats=${parsed.feats.length} dedup=${parsed.deduplicated} totalFiles=${plan.length} written=${writeResult.written} skipped=${writeResult.skipped}`,
  );
  console.log(`  bySphere=${JSON.stringify(bySphere)}`);
  console.log(`  byBook=${JSON.stringify(byBook)}`);
  if (parsed.unmappedLinks.length > 0) {
    console.log(`  UNMAPPED LINKS: ${parsed.unmappedLinks.join(" | ")}`);
  }
  for (const note of parsed.flagged) console.warn(`  FLAG: ${note}`);
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const sourcePath =
    opts.sourceFile ?? path.join(opts.archiveDir, DEFAULT_SOURCE_FILE);
  const raw = fs.readFileSync(sourcePath, "utf8");
  const parsed = parseOldSopSphereFocusedFeats(raw, {
    contentDir: opts.contentDir,
    linkContentDir: DEFAULT_CONTENT_DIR,
  });
  const plan = buildFeatOutputPlan(parsed, opts.contentDir);

  if (hasBlockingIssues(parsed)) {
    logReport(parsed, plan, { written: 0, skipped: 0 });
    console.error(
      "Aborting before writing files: blocking validation issue(s) encountered.",
    );
    process.exit(1);
  }

  const writeResult = writeFeatPlan(plan, opts.mode);
  logReport(parsed, plan, writeResult);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
