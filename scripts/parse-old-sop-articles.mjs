#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power standalone articles (`old-*.txt`).
 *
 * Enforces a strict two-phase validate-before-write pipeline:
 *   1. Parse and validate all target books, reuse invariants, headings
 *      (standard and starred), pipe/block tables, internal links, privacy/
 *      artifact rules, and same-edition ID collisions in memory.
 *   2. Abort with a nonzero exit code and zero written files if any blocking
 *      issue is found; otherwise report (`--dry-run`, default) or write clean
 *      Markdown files (`--write`).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { fmArray } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";
import {
  buildRepoLinkResolver,
  cleanOldSopBody,
  preprocessOldSopSource,
  stripWikidotColor,
} from "./parse-old-sop.mjs";
import {
  convertBlockTables,
  validateWikidotTables,
} from "./parse-old-sop-archetypes.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(__dirname, "../src/content");
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";

// Mixed/editionless books whose `_book.yaml` omits `edition` MUST emit
// explicit `edition: "original"` in article frontmatter.
export const MIXED_EDITION_BOOKS = new Set([
  "abjurers-handbook",
  "archetypes-of-power",
  "champions-of-the-spheres",
  "players-guide-to-skybourne",
  "wild-magic",
]);

const PROTECTED_BOOKS = new Set(["ultimate-spheres-of-power", "__built-in__"]);

// Verified untouched edition-neutral articles reused in place (never written).
export const REUSED_EXISTING_ARTICLES = {
  "summoning-orbs": {
    id: "summoning-orbs",
    sourceFile: "old-summoning-orbs.txt",
    bookSlug: "__built-in__",
    batch: "batch1",
  },
};

function cfg(id, name, bookSlug, extra = {}) {
  return {
    id,
    name,
    sourceFile: `old-${id}.txt`,
    bookSlug,
    batch: "batch1",
    tags: [],
    ...extra,
  };
}

export const OLD_ARTICLE_CONFIGS = Object.fromEntries(
  [
    // 24 articles -> spheres-of-power (edition: "original" inherited from _book.yaml)
    cfg("about-advanced-magic", "About Advanced Magic", "spheres-of-power"),
    cfg("alchemical-items", "Alchemical Items", "spheres-of-power"),
    cfg("alchemist-discoveries", "Alchemist Discoveries", "spheres-of-power"),
    cfg(
      "alternate-racial-traits",
      "Alternate Racial Traits",
      "spheres-of-power",
    ),
    cfg("armor", "Armor", "spheres-of-power"),
    cfg("barbarian-rage-powers", "Barbarian Rage Powers", "spheres-of-power"),
    cfg(
      "beast-of-omen",
      "Beast of Omen (Familiar Archetype)",
      "spheres-of-power",
    ),
    cfg("cleric-domains", "Cleric Domains", "spheres-of-power"),
    cfg("equipment", "Equipment", "spheres-of-power"),
    cfg("implements", "Implements", "spheres-of-power"),
    cfg("investigator-talents", "Investigator Talents", "spheres-of-power"),
    cfg("ki-powers", "Ki Powers", "spheres-of-power"),
    cfg("magus-arcana", "Magus Arcana", "spheres-of-power"),
    cfg("rogue-talents", "Rogue Talents", "spheres-of-power"),
    cfg("scrolls", "Scrolls", "spheres-of-power"),
    cfg(
      "shadow-familiar",
      "Shadow Familiar (Familiar Archetype)",
      "spheres-of-power",
    ),
    cfg("slayer-talents", "Slayer Talents", "spheres-of-power"),
    cfg("special-materials", "Special Materials", "spheres-of-power"),
    cfg("spellcrafting", "Spellcrafting", "spheres-of-power"),
    cfg("sphere-templates", "Sphere Templates", "spheres-of-power"),
    cfg("traits", "Traits", "spheres-of-power"),
    cfg("vigilante-talents", "Vigilante Talents", "spheres-of-power"),
    cfg("weapons", "Weapons", "spheres-of-power"),
    cfg("witch-hexes", "Witch Hexes", "spheres-of-power"),
    // 1 article -> spheres-of-power-wiki (edition: "original" inherited from _book.yaml)
    cfg("spell-engines", "Spell Engines", "spheres-of-power-wiki"),
    // 1 article -> fey-binders-handbook (edition: "original" inherited from _book.yaml)
    cfg("warpriest-blessings", "Warpriest Blessings", "fey-binders-handbook"),
    // 1 article -> wild-magic (mixed/editionless book -> explicit edition: "original")
    cfg("wild-magic", "Wild Magic", "wild-magic", {
      tags: ["wild-magic"],
      stripLeadingTitleHeading: true,
      stripGeneratorNotes: true,
    }),
  ].map((entry) => [entry.id, entry]),
);

const ARTICLE_EXTRA_ROUTES = {
  "chance-feats": "/tags/chance/",
  "chance feats": "/tags/chance/",
  staves: "@power:article:implements",
  "wild magic feats": "/tags/wild-magic/",
};

// ─── Stage 1: Link resolution & source preprocessing ─────────────────────────

export function buildArticleLinkResolver(contentDir = DEFAULT_CONTENT_DIR) {
  const baseResolver = buildRepoLinkResolver(contentDir);
  return (rawTarget) => {
    const normalized = rawTarget
      .trim()
      .replace(/^old[- ]+/i, "")
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (Object.hasOwn(ARTICLE_EXTRA_ROUTES, normalized)) {
      return ARTICLE_EXTRA_ROUTES[normalized];
    }
    const resolved = baseResolver(rawTarget);
    // entryDatabase scalar frontmatter cache omits className for flat archetypes,
    // so @*:archetype:* refs cannot resolve in remarkEntryLinks.
    if (resolved && /^@[^:]+:archetype:/.test(resolved)) return null;
    return resolved;
  };
}

function stripGeneratorHeadingsAndHtml(text) {
  // Drop headings whose entire body before the next heading is an [[html]] widget
  // (e.g. `+++ Universal Wild Magic Generator` in `old-wild-magic.txt`).
  return text.replace(
    /(?:^|\n)\+{1,6}\*?\s+[^\n]*Generator[^\n]*\n+\s*\[\[html\]\][\s\S]*?\[\[\/html\]\]\s*(?=\n|$)/gi,
    "\n",
  );
}

function stripWildMagicGeneratorNotes(text) {
  return text
    .replace(
      /^\s*For your convenience, this wiki has created random generators[^\n]*\n?/gim,
      "",
    )
    .replace(
      /^\s*\^\^\*\*Where are the rest of the tables and generators\?\*\*[\s\S]*?\^\^\s*\n?/gim,
      "",
    )
    .replace(
      /^\s*\^\^\*\*Some generator results are a bit different[\s\S]*?\^\^\s*\n?/gim,
      "",
    );
}

function stripWikidotDivAndPromoBlocks(text) {
  let out = text;
  // Strip float/layout `[[div_ ...]]` and `[[/div_]]` wrappers (including random.org wrapper).
  out = out.replace(/^\s*\[\[div_\b[^\]]*\]\]\s*$/gim, "");
  out = out.replace(/^\s*\[\[\/div_\]\]\s*$/gim, "");
  out = out.replace(/\[\[div_\b[^\]]*\]\]/gi, "");
  out = out.replace(/\[\[\/div_\]\]/gi, "");

  // Strip DriveThruRPG promo links/lines and Wikidot module/toc/include/image blocks.
  out = out.replace(
    /^\s*\[\[module\b[^\]]*\]\][\s\S]*?\[\[\/module\]\]\s*\n?/gim,
    "",
  );
  out = out.replace(/^\s*\[\[module\b[^\]]*\]\]\s*$/gim, "");
  out = out.replace(
    /^\s*\[\[(?:\/?toc|include\b|image\b)[^\]]*\]\]\s*$/gim,
    "",
  );
  out = out.replace(/\[\[image\b[^\]]*\]\]/gi, "");
  out = out.replace(/^\s*[^\n]*drivethrurpg\.com[^\n]*\n?/gim, "");

  // Strip inline and standalone `^^Source: ...^^` and trailing `*Source: ...*` lines.
  out = out.replace(/[ \t]*\^\^\s*\*?\*?Source:\*?\*?[^^\n]*\^\^/gi, "");
  out = out.replace(/^\s*\*Source:[^*\n]+\*\s*$/gim, "");
  return out;
}

export function preprocessArticleSource(rawText, config = {}) {
  let text = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[\u00A0\u202F\u2060]/g, " ");
  text = stripGeneratorHeadingsAndHtml(text);
  if (config.stripGeneratorNotes) {
    text = stripWildMagicGeneratorNotes(text);
  }
  text = stripWikidotDivAndPromoBlocks(text);
  text = preprocessOldSopSource(text);
  text = convertBlockTables(text).replace(/\|\|\s+~/g, "||~");
  // Strip any remaining inline Wikidot `[[div...]]` or `[[/div...]]` tokens.
  text = text.replace(/\[\[\/?div_?(?:\b[^\]]*)?\]\]/gi, "");
  return text;
}

// ─── Stage 2: Heading & body rendering ───────────────────────────────────────

function resolveHeadingWikilink(rawTarget, rawLabel, config, cleanCtx) {
  const target = rawTarget.trim();
  const displayLabel = (rawLabel ?? target.replace(/^old\s+/i, "")).trim();
  const href = cleanCtx?.linkResolver ? cleanCtx.linkResolver(target) : null;
  if (!href) {
    cleanCtx?.unmappedLinks?.add(target);
    return displayLabel;
  }
  const selfArticleRef = `@power:article:${config.id}`;
  if (href === selfArticleRef || href.startsWith(`${selfArticleRef}#`)) {
    return displayLabel;
  }
  return `[${displayLabel}](${href})`;
}

export function cleanArticleHeading(rawTitle, config, cleanCtx) {
  let title = normalizeQuotes(stripWikidotColor(rawTitle)).trim();
  // Strip stray leading `-` before a wikilink (e.g. `+++ -[[[Arcanophage]]]`).
  title = title.replace(/^-(?=\[\[\[)/, "");
  // Strip editorial/core/wiki source brackets; preserve handbook sub-citations
  // like `[Abj. HB]`, `[High. HB]`, `[Fey HB]` and ability tags like `[curse]`.
  title = title.replace(/\s*\[(?:Core|Apoc|Wiki)\]/gi, "");
  title = title.replace(
    /\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g,
    (_m, target, label) =>
      resolveHeadingWikilink(target, label, config, cleanCtx),
  );
  title = title.replace(/\[\[\[([^\]]+)\]\]\]/g, (_m, target) =>
    resolveHeadingWikilink(target, null, config, cleanCtx),
  );
  title = title.replace(
    /\[\*?https?:\/\/spheresofpower\.wikidot\.com[^\s\]]*\s+([^\]]+)\]/gi,
    "$1",
  );
  return title.replace(/\s+/g, " ").trim();
}

function parseArticleHeadingLine(trimmed) {
  const match = trimmed.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return {
    level: match[1].length,
    rawTitle: match[2].trim(),
  };
}

function flushBodyChunk(chunkLines, blocks, cleanCtx) {
  if (chunkLines.length === 0) return;
  const cleaned = cleanOldSopBody(chunkLines.join("\n"), cleanCtx);
  chunkLines.length = 0;
  if (cleaned) blocks.push(cleaned);
}

function isRedundantLeadingTitle(heading, cleanTitle, blocks, config) {
  if (!config.stripLeadingTitleHeading || blocks.length > 0) return false;
  return (
    heading.level === 1 &&
    cleanTitle.toLowerCase() === config.name.trim().toLowerCase()
  );
}

function convertArticleBody(preprocessed, config, cleanCtx) {
  const blocks = [];
  const chunkLines = [];

  for (const rawLine of preprocessed.split("\n")) {
    const trimmed = rawLine.trim();
    const heading = parseArticleHeadingLine(trimmed);
    if (heading) {
      flushBodyChunk(chunkLines, blocks, cleanCtx);
      const cleanTitle = cleanArticleHeading(
        heading.rawTitle,
        config,
        cleanCtx,
      );
      if (isRedundantLeadingTitle(heading, cleanTitle, blocks, config)) {
        continue;
      }
      const depth = Math.min(6, heading.level + 1);
      blocks.push(`${"#".repeat(depth)} ${cleanTitle}`);
      continue;
    }
    if (/^-{4,}$/.test(trimmed)) {
      flushBodyChunk(chunkLines, blocks, cleanCtx);
      if (blocks.length > 0 && blocks[blocks.length - 1] !== "---") {
        blocks.push("---");
      }
      continue;
    }
    chunkLines.push(rawLine);
  }
  flushBodyChunk(chunkLines, blocks, cleanCtx);

  return blocks
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ─── Stage 3: Validation (book/edition, artifacts, reuse, collisions) ────────

const FORBIDDEN_OUTPUT_PATTERNS = [
  { label: "<iframe", re: /<iframe\b/i },
  { label: "random.org", re: /random\.org/i },
  { label: "drivethrurpg.com", re: /drivethrurpg\.com/i },
  { label: "[[module", re: /\[\[\/?module\b/i },
  { label: "[[html", re: /\[\[\/?html\b/i },
  { label: "[[div", re: /\[\[\/?div_?(?:\b|\]|\s)/i },
  { label: "[[toc", re: /\[\[\/?toc\b/i },
  { label: "[[include", re: /\[\[include\b/i },
  { label: "[[image", re: /\[\[image\b/i },
  { label: "[[table", re: /\[\[\/?table\b/i },
  { label: "[[row", re: /\[\[\/?row\b/i },
  { label: "[[cell", re: /\[\[\/?h?cell\b/i },
  { label: "raw color span ##...|...##", re: /##[0-9a-zA-Z#]+\|[^#\n]+##/ },
  { label: "raw wikilink [[[...]]]", re: /\[\[\[[^\]]+\]\]\]/ },
  { label: "raw superscript ^^", re: /\^\^/ },
  { label: "raw Wikidot table ||", re: /^\s*\|\|/m },
  { label: "<script", re: /<script\b/i },
  { label: "<style", re: /<style\b/i },
  { label: "trailing *Source:*", re: /^\s*\*Source:[^*\n]+\*\s*$/im },
];

export function findBodyArtifacts(body) {
  const found = [];
  for (const check of FORBIDDEN_OUTPUT_PATTERNS) {
    if (check.re.test(body)) {
      found.push(`Forbidden artifact (${check.label}) found in rendered body`);
    }
  }
  return found;
}

function readBookEdition(contentDir, bookSlug) {
  if (!contentDir) return null;
  const yamlPath = path.join(contentDir, bookSlug, "_book.yaml");
  if (!fs.existsSync(yamlPath)) return null;
  const parsed = parseYaml(fs.readFileSync(yamlPath, "utf8")) ?? {};
  return parsed.edition ?? "";
}

function readFrontmatterObject(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { frontmatter: {}, body: raw };
  return {
    frontmatter: parseYaml(match[1]) ?? {},
    body: raw.slice(match[0].length).trim(),
  };
}

function resolveArticleEdition(config, contentDir, errors) {
  if (PROTECTED_BOOKS.has(config.bookSlug)) {
    errors.push(
      `Refusing to emit article "${config.id}" into protected book "${config.bookSlug}"`,
    );
    return null;
  }
  const bookEdition = readBookEdition(contentDir, config.bookSlug);
  if (bookEdition === "ultimate") {
    errors.push(
      `Refusing to emit Original article "${config.id}" into Ultimate book "${config.bookSlug}"`,
    );
    return null;
  }
  if (MIXED_EDITION_BOOKS.has(config.bookSlug) || bookEdition === "") {
    return "original";
  }
  return null;
}

function recordOriginalArticleFile(filePath, bookEdition, map) {
  const { frontmatter } = readFrontmatterObject(filePath);
  if ((frontmatter.edition ?? bookEdition) !== "original") return;
  const id = frontmatter.id ?? path.basename(filePath, ".md");
  const set = map.get(id) ?? new Set();
  set.add(path.resolve(filePath));
  map.set(id, set);
}

function scanBookOriginalArticles(contentDir, bookName, map) {
  const articlesDir = path.join(contentDir, bookName, "power", "articles");
  if (!fs.existsSync(articlesDir)) return;
  const bookEdition = readBookEdition(contentDir, bookName) ?? "";
  for (const file of fs.readdirSync(articlesDir, { withFileTypes: true })) {
    if (file.isFile() && file.name.endsWith(".md")) {
      recordOriginalArticleFile(
        path.join(articlesDir, file.name),
        bookEdition,
        map,
      );
    }
  }
}

function scanExistingOriginalArticleIds(contentDir) {
  const map = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return map;
  for (const book of fs.readdirSync(contentDir, { withFileTypes: true })) {
    if (book.isDirectory())
      scanBookOriginalArticles(contentDir, book.name, map);
  }
  return map;
}

export function normalizeTextForReuseMatch(text) {
  return normalizeQuotes(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function verifyReusedArticle(reuseCfg, archiveDir, contentDir) {
  const errors = [];
  const targetPath = buildArticleFilePath(contentDir, {
    id: reuseCfg.id,
    bookSlug: reuseCfg.bookSlug,
  });
  if (!fs.existsSync(targetPath)) {
    errors.push(`Missing reused edition-neutral article: ${targetPath}`);
    return { errors, targetPath };
  }
  const { frontmatter, body: existingBody } = readFrontmatterObject(targetPath);
  if (frontmatter.edition) {
    errors.push(
      `Reused article "${reuseCfg.id}" must be edition-neutral, found edition: "${frontmatter.edition}"`,
    );
  }
  const sourcePath = path.join(archiveDir, reuseCfg.sourceFile);
  if (!fs.existsSync(sourcePath)) {
    errors.push(`Missing archive source for reused article: ${sourcePath}`);
    return { errors, targetPath };
  }
  const raw = fs.readFileSync(sourcePath, "utf8");
  const preprocessed = preprocessArticleSource(raw, reuseCfg);
  const convertedBody = convertArticleBody(preprocessed, reuseCfg, {});
  const archiveNorm = normalizeTextForReuseMatch(convertedBody);
  const existingNorm = normalizeTextForReuseMatch(existingBody);
  if (archiveNorm !== existingNorm) {
    errors.push(
      `Reused article "${reuseCfg.id}" body does not match normalized archive text (${reuseCfg.sourceFile})`,
    );
  }
  return { errors, targetPath };
}

// ─── Stage 4: Main parse + render + safe writer ──────────────────────────────

export function buildArticleFilePath(contentDir, article) {
  return path.join(
    contentDir,
    article.bookSlug,
    "power",
    "articles",
    `${article.id}.md`,
  );
}

export function renderArticleMarkdown(article) {
  const fm = [
    "---",
    `id: ${JSON.stringify(article.id)}`,
    `name: ${JSON.stringify(article.name)}`,
  ];
  if (article.edition) {
    fm.push(`edition: ${JSON.stringify(article.edition)}`);
  }
  fm.push(`tags: ${fmArray(article.tags ?? [])}`);
  fm.push("---");
  return `${fm.join("\n")}\n\n${article.body}\n`;
}

export function parseOldSopArticle(rawText, config, options = {}) {
  const errors = [];
  const unmappedLinks = new Set();
  const contentDir = options.contentDir ?? null;
  const edition = resolveArticleEdition(config, contentDir, errors);

  const preprocessed = preprocessArticleSource(rawText, config);
  validateWikidotTables(preprocessed, config.id, errors);

  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildArticleLinkResolver(options.linkContentDir ?? DEFAULT_CONTENT_DIR),
    unmappedLinks,
  };
  const body = convertArticleBody(preprocessed, config, cleanCtx);
  if (!body) {
    errors.push(`Converted body is empty for article "${config.id}"`);
  }

  const bodyArtifacts = findBodyArtifacts(body);
  errors.push(...bodyArtifacts);

  const article = {
    id: config.id,
    name: config.name,
    bookSlug: config.bookSlug,
    edition,
    tags: config.tags ?? [],
    body,
  };

  if (contentDir) {
    const existingIds =
      options.existingIds ?? scanExistingOriginalArticleIds(contentDir);
    const targetPath = path.resolve(buildArticleFilePath(contentDir, article));
    const diskPaths = existingIds.get(article.id);
    if (diskPaths) {
      for (const diskPath of diskPaths) {
        if (diskPath !== targetPath) {
          errors.push(
            `Original article ID collision for "${article.id}": ${diskPath} vs ${targetPath}`,
          );
        }
      }
    }
  }

  return {
    article,
    bodyArtifacts,
    unmappedLinks: [...unmappedLinks].sort(),
    errors,
  };
}

function persistArticleItem(item, mode) {
  if (
    PROTECTED_BOOKS.has(item.bookSlug) ||
    Object.hasOwn(REUSED_EXISTING_ARTICLES, item.id)
  ) {
    throw new Error(
      `Refusing to write protected or reused article "${item.id}": ${item.filePath}`,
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

export function writeArticlePlan(plan, mode) {
  const counts = { written: 0, unchanged: 0 };
  for (const item of plan) {
    counts[persistArticleItem(item, mode)] += 1;
  }
  return counts;
}

// ─── Stage 5: CLI ────────────────────────────────────────────────────────────

export function parseCliArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      write: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      batch1: { type: "boolean", default: false },
      article: { type: "string", multiple: true },
      archive: { type: "string" },
      out: { type: "string" },
    },
  });
  const mode = values.write && !values["dry-run"] ? "write" : "dry-run";
  const batch = values.batch1 ? "batch1" : "batch1";
  const requested = [
    ...(values.article ?? []).flatMap((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
    ...positionals,
  ];
  const articles =
    requested.length > 0
      ? requested
      : Object.values(OLD_ARTICLE_CONFIGS)
          .filter((c) => c.batch === batch)
          .map((c) => c.id);
  const includeReuse =
    requested.length === 0 ||
    articles.some((id) => Object.hasOwn(REUSED_EXISTING_ARTICLES, id));

  return {
    mode,
    batch,
    articles,
    includeReuse,
    archiveDir: values.archive ?? DEFAULT_ARCHIVE_DIR,
    contentDir: values.out ?? DEFAULT_CONTENT_DIR,
  };
}

function collectSelectedTargets(opts) {
  const reusedIds = [];
  const emittedIds = [];
  for (const id of opts.articles) {
    if (Object.hasOwn(REUSED_EXISTING_ARTICLES, id)) {
      reusedIds.push(id);
    } else if (Object.hasOwn(OLD_ARTICLE_CONFIGS, id)) {
      emittedIds.push(id);
    } else {
      console.error(`Unknown Original SoP article: "${id}"`);
      process.exit(1);
    }
  }
  if (opts.includeReuse && reusedIds.length === 0) {
    for (const cfgEntry of Object.values(REUSED_EXISTING_ARTICLES)) {
      if (cfgEntry.batch === opts.batch) reusedIds.push(cfgEntry.id);
    }
  }
  return { reusedIds, emittedIds };
}

function runBatch(opts) {
  const { reusedIds, emittedIds } = collectSelectedTargets(opts);
  const allErrors = [];
  const reuseReports = [];
  for (const id of reusedIds) {
    const res = verifyReusedArticle(
      REUSED_EXISTING_ARTICLES[id],
      opts.archiveDir,
      opts.contentDir,
    );
    reuseReports.push({ id, ...res });
    allErrors.push(...res.errors.map((e) => `[${id}] ${e}`));
  }

  const shared = {
    existingIds: scanExistingOriginalArticleIds(opts.contentDir),
    linkResolver: buildArticleLinkResolver(opts.contentDir),
  };

  const runs = [];
  for (const id of emittedIds) {
    const config = OLD_ARTICLE_CONFIGS[id];
    const sourcePath = path.join(opts.archiveDir, config.sourceFile);
    if (!fs.existsSync(sourcePath)) {
      allErrors.push(`[${id}] Missing archive source file: ${sourcePath}`);
      continue;
    }
    const raw = fs.readFileSync(sourcePath, "utf8");
    const parsed = parseOldSopArticle(raw, config, {
      contentDir: opts.contentDir,
      existingIds: shared.existingIds,
      linkResolver: shared.linkResolver,
    });
    const filePath = buildArticleFilePath(opts.contentDir, parsed.article);
    const content = renderArticleMarkdown(parsed.article);
    runs.push({
      id,
      parsed,
      planItem: { id, bookSlug: config.bookSlug, filePath, content },
    });
    allErrors.push(...parsed.errors.map((e) => `[${id}] ${e}`));
  }

  return { reuseReports, runs, allErrors };
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const { reuseReports, runs, allErrors } = runBatch(opts);

  if (allErrors.length > 0) {
    for (const err of allErrors) console.error(`ERROR: ${err}`);
    console.error(
      `Aborting before writing files: ${allErrors.length} validation error(s).`,
    );
    process.exit(1);
  }

  const plan = runs.map((r) => r.planItem);
  const { written, unchanged } = writeArticlePlan(plan, opts.mode);
  const byBook = {};
  for (const run of runs) {
    const book = run.parsed.article.bookSlug;
    byBook[book] = (byBook[book] ?? 0) + 1;
    if (run.parsed.unmappedLinks.length > 0) {
      console.log(
        `[${run.id}] UNMAPPED LINKS: ${run.parsed.unmappedLinks.join(" | ")}`,
      );
    }
  }
  for (const r of reuseReports) {
    console.log(`[${r.id}] REUSE verified untouched (${r.targetPath})`);
  }
  console.log(
    `Summary (${opts.mode}): emitted=${runs.length} reused=${reuseReports.length} written=${written} unchanged=${unchanged} books=${JSON.stringify(byBook)}`,
  );
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) main();
