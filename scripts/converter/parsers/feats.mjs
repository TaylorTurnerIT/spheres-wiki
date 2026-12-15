/**
 * Unified zero-config Wikidot -> Markdown parser for feat catalog pages across
 * Power, Might, Guile, Champions, and Original (`old-*`).
 */
import fs from "node:fs";
import path from "node:path";
import {
  collectSubtreeLines,
  extractLeadingSourceLine,
  parseHeadingMetadata,
  resolveEditionField,
  resolveEntryBook,
  runSegmentedPageParser,
} from "../core/entryParserUtils.mjs";
import { listSubdirectories } from "../core/lexicon.mjs";
import {
  convertWikidotToMarkdown,
  normalizeQuotes,
  slugifyId,
  splitHeadingTree,
  stripWikidotColor,
} from "../core/markup.mjs";

const FEAT_TYPE_PARENS = new Set([
  "admixture",
  "anathema",
  "ante",
  "aristeia",
  "champion",
  "chance",
  "channeling",
  "combat",
  "companion",
  "counterspell",
  "damnation",
  "deck",
  "dominion",
  "drawback",
  "dual sphere",
  "extra",
  "general",
  "gizmo",
  "item creation",
  "metamagic",
  "monster",
  "mythic",
  "necrosis",
  "oath",
  "operative",
  "playpiece",
  "practitioner",
  "protokinesis",
  "proxy",
  "psionic",
  "racial",
  "ravel",
  "reliance",
  "ritual",
  "rune",
  "saga",
  "squadron",
  "style",
  "surreal",
  "teamwork",
  "technomancy",
  "theurge",
  "wild magic",
]);

const KNOWN_SPHERES = new Set([
  "alteration",
  "blood",
  "conjuration",
  "creation",
  "dark",
  "death",
  "destruction",
  "divination",
  "enhancement",
  "fallen-fey",
  "fate",
  "illusion",
  "life",
  "light",
  "mana",
  "mind",
  "nature",
  "protection",
  "technomancy",
  "telekinesis",
  "time",
  "war",
  "warp",
  "weather",
  "bear",
  "universal",
  "alchemy",
  "athletics",
  "barroom",
  "beastmastery",
  "berserker",
  "boxing",
  "brute",
  "dual-wielding",
  "duelist",
  "equipment",
  "fencing",
  "gladiator",
  "lancer",
  "open-hand",
  "scoundrel",
  "scout",
  "shield",
  "sniper",
  "trap",
  "warleader",
  "wrestling",
  "tinker",
  "artifice",
  "bluster",
  "communication",
  "faction",
  "herbalism",
  "infiltration",
  "investigation",
  "navigation",
  "occultism",
  "performance",
  "spellhacking",
  "study",
  "subterfuge",
  "survivalism",
  "vocation",
  "pilot",
  "tech",
  "veilweaving",
  "radiant",
]);

const RACIAL_BRACKETS = new Set([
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

const FEAT_FIELD_RE = /\*{0,2}(?:Benefits?|Prerequisites?)(?::\*{2}|\*\*:|:)/i;
const STUB_POINTER_RE = /^See\s+(?:the\s+)?(?:\[\[\[|\[)/i;
const PREREQ_LINE_RE =
  /^\s*(?:\*\*|__)?Prerequisites?(?:\(s\))?(?::(?:\*\*|__)?|(?:\*\*|__)\s*:)\s*(.+)$/im;
const SPHERE_MENTION_RE =
  /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+|\s*-\s*[A-Z][a-z]+)?)\s+[Ss]phere\b/g;
const NON_CATEGORY_SECTIONS = new Set([
  "new-feats",
  "feats",
  "legendary-games-gizmo-feats",
]);

const NON_TAG_FEAT_PARENS = new Set(["style"]);
const existingFeatCategoryCache = new Map();

function scanCatFeatFiles(catDir, book, sys, cat, map) {
  for (const f of fs.readdirSync(catDir, { withFileTypes: true })) {
    if (f.isFile() && f.name.endsWith(".md")) {
      map.set(`${book}:${sys}:${f.name.slice(0, -3)}`, cat);
    }
  }
}

function scanBookFeatCategories(resolved, book, map) {
  const bookDir = path.join(resolved, book);
  for (const sys of listSubdirectories(bookDir)) {
    const featsDir = path.join(bookDir, sys, "feats");
    for (const cat of listSubdirectories(featsDir)) {
      scanCatFeatFiles(path.join(featsDir, cat), book, sys, cat, map);
    }
  }
}

function scanExistingFeatCategories(contentDir) {
  if (!contentDir) return new Map();
  const resolved = path.resolve(contentDir);
  if (existingFeatCategoryCache.has(resolved)) {
    return existingFeatCategoryCache.get(resolved);
  }
  const map = new Map();
  for (const book of listSubdirectories(resolved)) {
    scanBookFeatCategories(resolved, book, map);
  }
  existingFeatCategoryCache.set(resolved, map);
  return map;
}

function inferBaseFeatCategory(slug) {
  const clean = String(slug ?? "")
    .toLowerCase()
    .replace(/^old-/, "")
    .replace(/-feats$/, "");
  if (!clean || clean === "drs" || clean === "feats") return "general";
  if (clean === "card-and-deck") return "deck";
  return clean;
}

function inferSectionContext(rawTitle, baseCategory) {
  const clean = normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/\[[^\]]+\]/g, "")
    .replace(/\([^)]*\)/g, "")
    .trim();
  const id = slugifyId(clean);
  if (KNOWN_SPHERES.has(id)) {
    return { sectionSphere: id, sectionCategory: id };
  }
  const catMatch = clean.match(/^(.+?)\s+Feats$/i);
  if (catMatch) {
    const catId = slugifyId(catMatch[1]);
    if (catId && !NON_CATEGORY_SECTIONS.has(slugifyId(clean))) {
      return { sectionSphere: null, sectionCategory: catId };
    }
  }
  return { sectionSphere: null, sectionCategory: baseCategory };
}

function isFeatBlockNode(node) {
  if (node.level < 3) return false;
  const directText = node.lines.join("\n").trim();
  if (!directText || STUB_POINTER_RE.test(directText)) return false;
  return FEAT_FIELD_RE.test(directText);
}

function extractPrerequisites(rawLines) {
  const text = normalizeQuotes(rawLines.join("\n"));
  const match = text.match(PREREQ_LINE_RE);
  return match
    ? match[1].replace(/\[\[\[([^\]|]+\|)?([^\]]+)\]\]\]/g, "$2").trim()
    : null;
}

function extractFeatSpheres(prerequisites, sectionSphere, isDualPage) {
  const spheres = [];
  if (sectionSphere && !isDualPage) spheres.push(sectionSphere);
  if (prerequisites) {
    for (const match of prerequisites.matchAll(SPHERE_MENTION_RE)) {
      const candidate = slugifyId(match[1]);
      if (KNOWN_SPHERES.has(candidate) && !spheres.includes(candidate)) {
        spheres.push(candidate);
      }
    }
  }
  if (sectionSphere && !spheres.includes(sectionSphere)) {
    spheres.unshift(sectionSphere);
  }
  return spheres;
}

function resolveSphereFields(spheres, tags, category) {
  const isDual = tags.includes("dual-sphere") || category === "dual-sphere";
  const sphere = spheres[0] ?? undefined;
  const dualSphere = isDual ? (spheres[1] ?? "any") : undefined;
  return { sphere, dualSphere };
}

function normalizeFeatRawLines(rawLines, replaces) {
  const normalized = rawLines
    .join("\n")
    .replace(/^\^\^(\*\*Wiki Note:\*\*)\^\^\s*/gm, "$1 ")
    .replace(/^Benefit:\s+/gm, "**Benefit:** ")
    .replace(/^Benefits:\s+/gm, "**Benefits:** ")
    .replace(/^Prerequisites?:\s+/gm, "**Prerequisites:** ")
    .replace(/^Normal:\s+/gm, "**Normal:** ")
    .replace(/^Special:\s+/gm, "**Special:** ")
    .trim();
  return replaces ? `*${replaces}.*\n\n${normalized}` : normalized;
}

function isMythicFeatContext(headingMeta, context) {
  return (
    headingMeta.tagTokens.includes("mythic") ||
    context.baseCategory === "mythic" ||
    context.sectionCategory === "mythic"
  );
}

function resolveFeatIdentity(headingMeta, bookSlug, systemDir, context) {
  const isMythic = isMythicFeatContext(headingMeta, context);
  const existing = context.existingFeatCategories?.get(
    `${bookSlug}:${systemDir}:${headingMeta.id}`,
  );
  if (isMythic && existing && existing !== "mythic") {
    const featId = headingMeta.id.endsWith("-mythic")
      ? headingMeta.id
      : `${headingMeta.id}-mythic`;
    return { category: "mythic", featId };
  }
  if (existing && (isMythic ? existing === "mythic" : existing !== "mythic")) {
    return { category: existing, featId: headingMeta.id };
  }
  return {
    category: resolveFallbackFeatCategory(headingMeta, context),
    featId: headingMeta.id,
  };
}

function resolveFallbackFeatCategory(headingMeta, context) {
  if (context.baseCategory === "dual-sphere") return "dual-sphere";
  if (
    context.sectionCategory &&
    context.sectionCategory !== context.baseCategory
  ) {
    return context.sectionCategory;
  }
  const tagTokens = headingMeta.tagTokens.filter(
    (t) => !NON_TAG_FEAT_PARENS.has(t),
  );
  if (tagTokens.includes("mythic")) return "mythic";
  if (tagTokens.includes("racial")) return "racial";
  if (context.baseCategory === "skybourne") {
    const typedCat = tagTokens.find(
      (t) =>
        FEAT_TYPE_PARENS.has(t) || FEAT_TYPE_PARENS.has(t.replace(/-/g, " ")),
    );
    if (typedCat) return slugifyId(typedCat);
  }
  return context.sectionCategory || context.baseCategory;
}

function buildFeatTags(headingMeta, category, isRacialPage) {
  const tags = new Set(
    headingMeta.tagTokens.filter((t) => !NON_TAG_FEAT_PARENS.has(t)),
  );
  if (isRacialPage) tags.add("racial");
  if (!KNOWN_SPHERES.has(category) && category !== "extra") {
    tags.add(category);
  }
  if (category === "dual-sphere") tags.delete("dual-sphere");
  return [...tags].sort();
}

function buildFeatItem(node, headingMeta, bookSlug, context) {
  const { baseCategory, sectionSphere, systemDir, edition } = context;
  const allLines = collectSubtreeLines(node, false);
  const { category, featId } = resolveFeatIdentity(
    headingMeta,
    bookSlug,
    systemDir,
    context,
  );
  const prerequisites = extractPrerequisites(allLines);
  const spheres = extractFeatSpheres(
    prerequisites,
    sectionSphere,
    baseCategory === "dual-sphere",
  );
  const tags = buildFeatTags(headingMeta, category, baseCategory === "racial");
  const { sphere, dualSphere } = resolveSphereFields(spheres, tags, category);
  const sourceBlock = normalizeFeatRawLines(allLines, headingMeta.replaces);
  const body = convertWikidotToMarkdown(sourceBlock, {
    linkResolver: context.linkResolver,
  });
  const editionField = resolveEditionField(
    edition,
    systemDir,
    bookSlug,
    context.lexicon,
  );

  return {
    relPath: `${bookSlug}/${systemDir}/feats/${category}/${featId}.md`,
    frontmatter: {
      id: featId,
      name: headingMeta.name,
      ...(editionField ? { edition: editionField } : {}),
      ...(sphere ? { sphere } : {}),
      ...(dualSphere ? { dualSphere } : {}),
      tags,
    },
    body,
    sourceBlock,
    meta: { prerequisites, spheres },
  };
}

/**
 * Parse a single Wikidot feat heading + lines into a planned entry or
 * quarantine record.
 * @param {{ node: { level: number, rawTitle: string, lines: string[], children: any[] }, slug: string, baseCategory: string, sectionSphere: string | null, sectionCategory: string | null, systemDir: string, edition: string | null, defaultBook: string, lexicon: any, linkResolver: ((target: string) => string | null) | null }} input
 * @returns {{ item: { relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, sphere?: string, dualSphere?: string, tags: string[], [key: string]: unknown }, body: string, sourceBlock: string, meta: { prerequisites: string | null, spheres: string[] } } | null, quarantine: { slug: string, name: string, reason: string } | null }}
 */
export function parseFeatBlock(input) {
  const { node, slug, baseCategory, defaultBook, lexicon } = input;
  const headingMeta = parseHeadingMetadata(node.rawTitle, {
    allowedParens: FEAT_TYPE_PARENS,
    ignoredBrackets: baseCategory === "racial" ? RACIAL_BRACKETS : null,
  });
  const sourceLine = extractLeadingSourceLine(collectSubtreeLines(node, false));
  const routed = resolveEntryBook({
    citationBrackets: headingMeta.citationBrackets,
    sourceLine,
    defaultBook,
    lexicon,
    slug,
    entryName: headingMeta.name,
  });
  if (routed.quarantine) return { item: null, quarantine: routed.quarantine };
  return {
    item: buildFeatItem(node, headingMeta, routed.bookSlug, input),
    quarantine: null,
  };
}

function recordDedupedFeat(item, context, seenKeys, outItems) {
  const parts = item.relPath.split("/");
  const key = `${parts[0]}:${context.systemDir}:${context.edition ?? ""}:${item.frontmatter.id}`;
  const existing = seenKeys.get(key);
  if (!existing) {
    seenKeys.set(key, item);
    outItems.push(item);
    return;
  }
  existing.frontmatter.tags = [
    ...new Set([
      ...(existing.frontmatter.tags ?? []),
      ...(item.frontmatter.tags ?? []),
    ]),
  ].sort();
  if (
    item.frontmatter.sphere &&
    existing.frontmatter.sphere &&
    item.frontmatter.sphere !== existing.frontmatter.sphere &&
    !existing.frontmatter.dualSphere
  ) {
    existing.frontmatter.dualSphere = item.frontmatter.sphere;
  }
}

function collectSegmentFeats(
  node,
  context,
  seenKeys,
  outItems,
  outQuarantined,
) {
  for (const child of node.children ?? []) {
    if (isFeatBlockNode(child)) {
      const parsed = parseFeatBlock({ node: child, ...context });
      if (parsed.quarantine) outQuarantined.push(parsed.quarantine);
      else if (parsed.item) {
        recordDedupedFeat(parsed.item, context, seenKeys, outItems);
      }
      continue;
    }
    const nextContext =
      child.level <= 3
        ? {
            ...context,
            ...inferSectionContext(child.rawTitle, context.baseCategory),
          }
        : context;
    collectSegmentFeats(child, nextContext, seenKeys, outItems, outQuarantined);
  }
}

/**
 * Parse a Wikidot feat catalog archive page into validated feat entries.
 * @param {{ slug?: string, rawText?: string, classification?: { system?: string | null, edition?: string | null, defaultBook?: string | null } | null, lexicon?: ReturnType<typeof import("../core/lexicon.mjs").loadBookLexicon>, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} [input]
 * @returns {{ items: Array<{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, sphere?: string, dualSphere?: string, tags: string[], [key: string]: unknown }, body: string, sourceBlock: string, meta?: { prerequisites: string | null, spheres: string[] } }>, quarantined: Array<{ slug: string, name: string, reason: string }> }}
 */
export function parseFeatsPage(input = {}) {
  return runSegmentedPageParser(input, (seg, baseContext) => {
    const baseCategory = inferBaseFeatCategory(baseContext.slug);
    const existingFeatCategories = scanExistingFeatCategories(
      baseContext.contentDir,
    );
    const items = [];
    const quarantined = [];
    collectSegmentFeats(
      splitHeadingTree(seg.rawText),
      {
        ...baseContext,
        baseCategory,
        sectionSphere: null,
        sectionCategory: baseCategory,
        existingFeatCategories,
      },
      new Map(),
      items,
      quarantined,
    );
    return { items, quarantined };
  });
}
