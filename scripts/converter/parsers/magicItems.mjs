/**
 * Unified zero-config Wikidot -> Markdown parser for magic item catalog pages.
 *
 * Converts raw `.txt` archive pages directly into validated
 * `{book}/{system}/magic-items/{category}/{id}.md` entries and preserves any
 * remaining general rules prose in `{book}/{system}/articles/{slug}.md`.
 */
import {
  buildArticleFromRaw,
  collectSubtreeLines,
  extractLeadingSourceLine,
  parseHeadingMetadata,
  resolveEditionField,
  resolveEntryBook,
  runSegmentedPageParser,
} from "../core/entryParserUtils.mjs";
import {
  convertWikidotToMarkdown,
  normalizeQuotes,
  slugifyId,
  splitHeadingTree,
  stripWikidotColor,
} from "../core/markup.mjs";

/** Canonical category slugs matching `src/lib/magicItemCategories.ts`. */
export const VALID_MAGIC_ITEM_CATEGORIES = new Set([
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

const SLUG_CATEGORY_MAP = new Map([
  ["apparatus", "apparatus"],
  ["apparatuses", "apparatus"],
  ["rods", "apparatus"],
  ["armor", "armor"],
  ["armor-and-shields", "armor"],
  ["charms", "charm"],
  ["rings", "charm"],
  ["compounds", "compound"],
  ["implements", "implement"],
  ["staves", "implement"],
  ["marvelous-items", "marvelous-item"],
  ["marvelous-item", "marvelous-item"],
  ["manuals", "marvelous-item"],
  ["practitioner-magic-items", "marvelous-item"],
  ["scrolls", "scroll"],
  ["spell-engines", "spell-engine"],
  ["stimulants", "stimulant"],
  ["summoning-orbs", "summoning-orb"],
  ["wands", "wand"],
  ["weapons", "weapon"],
  ["card-sleeves", "card-sleeve"],
]);

const PROSE_ONLY_ITEM_SLUGS = new Set([
  "adventuring-gear",
  "alchemical-items",
  "equipment",
  "magical-items",
  "mastering-gizmos",
  "old-rituals",
  "operative-gear",
  "practitioner-weapons",
  "special-materials",
  "wiki-weapons",
]);

const STAT_LABEL_RE =
  /(?:^|(?<=[\s;,—–]))(\*{2,4})?(Aura|CL\/ML|CL or ML|Caster Level|CL|Slot|Price|Cost|Weight|Scaling|Spell Points|SP)(?::?\*{2,4}:?|:?)(?=\s)/gi;

const STAT_FIELD_KEYS = new Map([
  ["aura", "aura"],
  ["cl/ml", "casterLevel"],
  ["cl or ml", "casterLevel"],
  ["caster level", "casterLevel"],
  ["cl", "casterLevel"],
  ["slot", "slot"],
  ["price", "price"],
  ["cost", "cost"],
  ["weight", "weight"],
  ["scaling", "scaling"],
  ["spell points", "spellPoints"],
  ["sp", "spellPoints"],
]);

const MAGIC_ITEM_MARKER_RE =
  /\*{2,4}(?:Aura|CL\/ML|CL or ML|Caster Level|CL|Slot|Scaling|Construction(?:\s+Requirements)?)(?::?\*{2,4}:?|:?)(?:\s|$)/i;
const PACK_PRICE_RE = /\*{2,4}Price(?::?\*{2,4}:?|:?)\s/i;
const HEADER_STAT_LINE_RE =
  /^\s*(?:\*{2,4})?(?:Aura|Slot|Price|Weight|Scaling|CL\/ML|CL or ML|Caster Level|CL|Total Bonus|Damage|Range|Spell Points|SP)(?::?\*{2,4}:?|:?)\s/i;
const SECONDARY_STAT_LINE_RE =
  /^\*{2,4}(?:Aura|Cost|Price|Weak|Faint|Moderate|Strong|Overwhelming)\b/i;
const CRAFT_CLAUSE_RE = /\s*;\s*(?:Craft|Smith|Forge|Distill|Scribe)\s+[A-Z]/;
const NON_NUMERIC_PRICE_RE =
  /^(?:-|—|–|none|varies|special|see\s+(?:text|below)|n\/a)\b/i;
const FORMULA_PRICE_RE =
  /\b(?:squared|per\s+(?!pair\b)\w+|x\s*(?:cl|caster|level)|×)\b/i;
const BONUS_ONLY_RE = /^\+\d+\s*(?:bonus\b|\()/i;
const ALL_GP_AMOUNTS_RE =
  /\+?([\d,]+(?:\.\d+)?)(?:\s*\([^)]*\))?\s*(gp|sp|cp)\b/gi;
const BARE_GP_LEADING_RE = /^\+?([\d,]+(?:\.\d+)?)(?:\s*\([^)]*\)|\s*$|\s*,)/;
const ARTIFACT_MINOR_RE = /\s*\(Minor Artifact\)/i;
const ARTIFACT_MAJOR_RE = /\s*\(Major Artifact\)/i;
const HEADING_PRICE_RE = /\(([\d,]+\s*gp)\)/i;
const PAREN_PRICE_RE = /\s*\([\d,]+\s*gp\)/gi;
const NAME_KEEP_PARENS = new Set(["armor only", "shield only", "deck item"]);

const SECTION_CATEGORY_RULES = [
  [
    /Weapon\s+Special\s+Abilities|Weapon\s+Properties/i,
    "weapon-special-ability",
  ],
  [/Armor.*(?:Special\s+Abilities|Properties)/i, "armor-special-ability"],
  [
    /Implement.*(?:Special\s+Abilities|Properties)/i,
    "implement-special-ability",
  ],
  [/^Specific\s+Magic\s+Items$/i, "marvelous-item"],
];

function cleanStatValue(raw) {
  return String(raw ?? "")
    .replace(CRAFT_CLAUSE_RE, "")
    .replace(/\*{2,4}/g, "")
    .replace(/^[:;\s]+/, "")
    .replace(/[;,.\s—–]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toGp(rawNum, unit) {
  const value = Number(rawNum.replace(/,/g, ""));
  if (!Number.isFinite(value) || value < 0) return undefined;
  const lower = unit.toLowerCase();
  if (lower === "sp") return value / 10;
  if (lower === "cp") return value / 100;
  return value;
}

/**
 * Parse a GP/SP/CP price string into a numeric GP value when fixed.
 * @param {string | undefined} priceStr
 * @returns {number | undefined}
 */
export function parseMagicItemPriceValue(priceStr) {
  if (!priceStr || typeof priceStr !== "string") return undefined;
  const trimmed = priceStr.trim();
  if (
    !trimmed ||
    NON_NUMERIC_PRICE_RE.test(trimmed) ||
    FORMULA_PRICE_RE.test(trimmed) ||
    (BONUS_ONLY_RE.test(trimmed) && !/\b(?:gp|sp|cp)\b/i.test(trimmed))
  ) {
    return undefined;
  }
  const amounts = [...trimmed.matchAll(ALL_GP_AMOUNTS_RE)]
    .map((m) => toGp(m[1], m[2]))
    .filter((v) => v !== undefined);
  if (amounts.length > 0) return Math.min(...amounts);
  const bareMatch = trimmed.match(BARE_GP_LEADING_RE);
  return bareMatch ? toGp(bareMatch[1], "gp") : undefined;
}

function isStatMatchValid(line, match) {
  if (match[1] || match.index === 0) return true;
  const prefix = line.slice(0, match.index);
  if (/[;—–]\s*$/.test(prefix)) return true;
  const label = match[2].toLowerCase();
  if (label === "cl" && (/,\s*$/.test(prefix) || /^CL:/i.test(match[0]))) {
    return true;
  }
  return label === "cl/ml" || label === "cl or ml";
}

function collectStatMatches(line) {
  const matches = [];
  for (const m of line.matchAll(STAT_LABEL_RE)) {
    if (!isStatMatchValid(line, m)) continue;
    matches.push({
      label: m[2].toLowerCase(),
      start: m.index,
      valueStart: m.index + m[0].length,
    });
  }
  return matches;
}

function extractStatSlice(line, cur, nextStart, key) {
  let slice = line.slice(cur.valueStart, nextStart);
  if (key === "casterLevel" || key === "aura" || key === "scaling") {
    const semi = slice.indexOf(";");
    if (semi !== -1) slice = slice.slice(0, semi);
  }
  return cleanStatValue(slice);
}

function tokenizeStatLine(line) {
  const matches = collectStatMatches(line);
  const fields = {};
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const key = STAT_FIELD_KEYS.get(cur.label);
    if (!key || key in fields) continue;
    const nextStart =
      i + 1 < matches.length ? matches[i + 1].start : line.length;
    const val = extractStatSlice(line, cur, nextStart, key);
    if (val) fields[key] = val;
  }
  return fields;
}

function mergeStatFields(target, source, allowCostAsPrice) {
  for (const key of [
    "aura",
    "casterLevel",
    "slot",
    "price",
    "weight",
    "scaling",
    "spellPoints",
  ]) {
    if (source[key] && !target[key]) target[key] = source[key];
  }
  if (allowCostAsPrice && source.cost && !target.price) {
    target.price = source.cost;
  }
}

function applyHeaderStatLine(trimmed, result, isSpecialAbility) {
  const parsed = tokenizeStatLine(trimmed);
  const hasAnchor = Boolean(
    parsed.slot || parsed.weight || parsed.aura || parsed.casterLevel,
  );
  mergeStatFields(
    result,
    parsed,
    isSpecialAbility || (hasAnchor && !parsed.price),
  );
}

function applyStatblockLine(trimmed, state, result, isSpecialAbility) {
  if (!state.inConstruction && HEADER_STAT_LINE_RE.test(trimmed)) {
    applyHeaderStatLine(trimmed, result, isSpecialAbility);
    return;
  }
  const allowSecondary = state.inConstruction || isSpecialAbility;
  if (allowSecondary && SECONDARY_STAT_LINE_RE.test(trimmed)) {
    mergeStatFields(result, tokenizeStatLine(trimmed), isSpecialAbility);
  }
}

function extractMagicItemStatblock(
  body,
  { isSpecialAbility = false, rawTitle = "", sectionTitle = "" } = {},
) {
  const result = {};
  const state = { inConstruction: false };

  for (const rawLine of String(body ?? "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^\*\*Construction(?:\s+Requirements)?\*\*/i.test(trimmed)) {
      state.inConstruction = true;
      continue;
    }
    if (/^\*\*(?:Destruction|History)\*\*/i.test(trimmed)) break;
    applyStatblockLine(trimmed, state, result, isSpecialAbility);
  }

  applyStatblockFallbacks(result, rawTitle, sectionTitle);
  return result;
}

function applyStatblockFallbacks(result, rawTitle, sectionTitle) {
  if (!result.price) {
    const headingPrice = rawTitle.match(HEADING_PRICE_RE)?.[1]?.trim();
    if (headingPrice) result.price = headingPrice;
  }
  if (!result.slot && sectionTitle) {
    if (/^Slotless$/i.test(sectionTitle)) result.slot = "none";
    else {
      const slotMatch = sectionTitle.match(/^([A-Za-z]+)\s+Slot$/i);
      if (slotMatch) result.slot = slotMatch[1].toLowerCase();
    }
  }
  const priceValue = parseMagicItemPriceValue(result.price);
  if (priceValue !== undefined) result.priceValue = priceValue;
}

function inferDefaultCategory(cleanSlug) {
  const stripped = cleanSlug.replace(/^old-/, "").replace(/-\d+$/, "");
  return SLUG_CATEGORY_MAP.get(stripped) ?? "marvelous-item";
}

function resolveSectionCategory(sectionTitle, currentCategory, baseCategory) {
  const clean = normalizeQuotes(stripWikidotColor(sectionTitle))
    .replace(/\[[^\]]+\]/g, "")
    .trim();
  for (const [re, cat] of SECTION_CATEGORY_RULES) {
    if (re.test(clean)) return cat;
  }
  if (/Special\s+Abilities|Properties/i.test(clean)) {
    const candidate = `${baseCategory}-special-ability`;
    if (VALID_MAGIC_ITEM_CATEGORIES.has(candidate)) return candidate;
  }
  return currentCategory;
}

function isMagicItemNode(node, cleanSlug, sectionTitle) {
  if (PROSE_ONLY_ITEM_SLUGS.has(cleanSlug)) return false;
  if (cleanSlug.endsWith("summoning-orbs")) {
    return (
      node.level === 2 &&
      /Summoning\s+Orb/i.test(node.title) &&
      MAGIC_ITEM_MARKER_RE.test(node.lines.join("\n"))
    );
  }
  if (node.level < 3) return false;
  const direct = node.lines.join("\n");
  if (MAGIC_ITEM_MARKER_RE.test(direct)) return true;
  return /^Packs$/i.test(sectionTitle) && PACK_PRICE_RE.test(direct);
}

function normalizeItemTitleAndId(rawTitle) {
  const meta = parseHeadingMetadata(rawTitle, { keepParenTags: false });
  const name = meta.name
    .replace(ARTIFACT_MINOR_RE, "")
    .replace(ARTIFACT_MAJOR_RE, "")
    .replace(PAREN_PRICE_RE, "")
    .replace(/\(armor only\)/gi, "(Armor only)")
    .replace(/\(shield only\)/gi, "(Shield only)")
    .replace(/\(deck item\)/gi, "(Deck Item)")
    .replace(/\s+/g, " ")
    .trim();

  const slugInput = name.replace(/\s*\(([^)]+)\)/g, (full, inner) =>
    NAME_KEEP_PARENS.has(inner.trim().toLowerCase()) ? "" : full,
  );
  return {
    name,
    id: slugifyId(slugInput.replace(/\//g, "-")),
    citationBrackets: meta.citationBrackets,
  };
}

function applyArtifactTags(rawTitle, sectionTitle, tags) {
  const isMinor =
    ARTIFACT_MINOR_RE.test(rawTitle) ||
    /\bMinor Artifacts?\b/i.test(sectionTitle);
  const isMajor =
    ARTIFACT_MAJOR_RE.test(rawTitle) ||
    /\bMajor Artifacts?\b/i.test(sectionTitle);
  if (isMinor) {
    tags.add("artifact");
    tags.add("minor-artifact");
  } else if (isMajor) {
    tags.add("artifact");
    tags.add("major-artifact");
  }
}

function inferMagicItemTags(rawTitle, body, sectionTitle, category, statblock) {
  const tags = new Set();
  if (SPECIAL_ABILITY_CATEGORIES.has(category)) tags.add("special-ability");
  if (/^Wiki\b/i.test(sectionTitle) || /\[Wiki\]/i.test(rawTitle)) {
    tags.add("wiki-item");
  }
  if (/\bMythic\b/i.test(sectionTitle) || /\bMythic Crafter\b/i.test(body)) {
    tags.add("mythic");
  }
  applyArtifactTags(rawTitle, sectionTitle, tags);
  if (statblock.scaling) tags.add("scaling");
  return [...tags].sort();
}

function extractSimpleItemSummary(body) {
  for (const rawLine of body.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^\*\*(?:Construction|Destruction|History)\b/i.test(trimmed)) break;
    if (
      /^(?:#{1,6}\s|[-|>]|\*\*(?:Aura|Slot|Price|Weight|CL|CL\/ML|Caster Level|Scaling|Range|Damage|Spell Points|SP|Description)\b)/i.test(
        trimmed,
      )
    ) {
      continue;
    }
    const plain = trimmed
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`]/g, "")
      .trim();
    if (plain.length < 15) continue;
    const firstSentence = plain.match(/^[^.!?]+[.!?]/)?.[0] ?? plain;
    return firstSentence.length > 160
      ? `${firstSentence.slice(0, 157).trimEnd()}...`
      : firstSentence;
  }
  return undefined;
}

const STATBLOCK_FRONTMATTER_KEYS = [
  "slot",
  "price",
  "priceValue",
  "casterLevel",
  "aura",
  "weight",
  "scaling",
];

function pickStatblockProps(statblock) {
  const out = {};
  for (const key of STATBLOCK_FRONTMATTER_KEYS) {
    if (statblock[key] !== undefined) out[key] = statblock[key];
  }
  return out;
}

function buildItemFrontmatter(identity, body, node, context) {
  const statblock = extractMagicItemStatblock(body, {
    isSpecialAbility: SPECIAL_ABILITY_CATEGORIES.has(context.category),
    rawTitle: node.rawTitle,
    sectionTitle: context.sectionTitle,
  });
  const tags = inferMagicItemTags(
    node.rawTitle,
    body,
    context.sectionTitle,
    context.category,
    statblock,
  );
  const summary = extractSimpleItemSummary(body);
  const editionField = resolveEditionField(
    context.edition,
    context.systemDir,
    identity.bookSlug,
    context.lexicon,
  );

  return {
    frontmatter: {
      id: identity.id,
      name: identity.name,
      category: context.category,
      ...(editionField ? { edition: editionField } : {}),
      ...pickStatblockProps(statblock),
      ...(summary ? { summary } : {}),
      sourceArticle: context.sourceArticle,
      tags,
    },
    spellPoints: statblock.spellPoints,
  };
}

function buildMagicItemEntry(node, context) {
  const { name, id, citationBrackets } = normalizeItemTitleAndId(node.rawTitle);
  const rawLines = collectSubtreeLines(node, false);
  const routed = resolveEntryBook({
    citationBrackets,
    sourceLine: extractLeadingSourceLine(rawLines),
    defaultBook: context.defaultBook,
    lexicon: context.lexicon,
    slug: context.slug,
    entryName: name,
  });
  if (routed.quarantine) return { item: null, quarantine: routed.quarantine };

  const sourceBlock = rawLines.join("\n").trim();
  const body = convertWikidotToMarkdown(sourceBlock, {
    linkResolver: context.linkResolver,
  });
  const { frontmatter, spellPoints } = buildItemFrontmatter(
    { id, name, bookSlug: routed.bookSlug },
    body,
    node,
    context,
  );

  return {
    item: {
      relPath: `${routed.bookSlug}/${context.systemDir}/magic-items/${context.category}/${id}.md`,
      frontmatter,
      body,
      sourceBlock,
      meta: spellPoints ? { spellPoints } : {},
    },
    quarantine: null,
  };
}

function childSectionContext(child, context) {
  if (child.level > 3) return context;
  const sectionTitle = normalizeQuotes(stripWikidotColor(child.rawTitle))
    .replace(/\[[^\]]+\]/g, "")
    .trim();
  const category = resolveSectionCategory(
    sectionTitle,
    context.category,
    context.baseCategory,
  );
  return { ...context, sectionTitle, category };
}

function hasSubstantiveOwnLines(lines) {
  return lines.some((line) => {
    const t = line.trim();
    return (
      t !== "" &&
      !/^(?:-{4,}|~{4,}|={4,})$/.test(t) &&
      !/^\[\[include\b/i.test(t)
    );
  });
}

function recordExtractedItem(child, context, state) {
  const parsed = buildMagicItemEntry(child, context);
  if (parsed.quarantine) state.quarantined.push(parsed.quarantine);
  else if (parsed.item) state.items.push(parsed.item);
}

function walkMagicItemNode(node, context, state) {
  const keptSelfLines =
    node.level > 0
      ? [`${"+".repeat(node.level)} ${node.rawTitle}`, ...node.lines]
      : [...node.lines];

  const childLines = [];
  for (const child of node.children ?? []) {
    if (isMagicItemNode(child, context.slug, context.sectionTitle)) {
      recordExtractedItem(child, context, state);
      continue;
    }
    childLines.push(
      ...walkMagicItemNode(child, childSectionContext(child, context), state),
    );
  }

  if (
    node.level > 0 &&
    !hasSubstantiveOwnLines(node.lines) &&
    childLines.length === 0
  ) {
    return [];
  }
  return [...keptSelfLines, ...childLines];
}

function renameItemForDisambiguation(item, suffix) {
  if (String(item.frontmatter.id).endsWith(`-${suffix}`)) return;
  const newId = `${item.frontmatter.id}-${suffix}`;
  const dir = item.relPath.slice(0, item.relPath.lastIndexOf("/"));
  item.frontmatter.id = newId;
  item.relPath = `${dir}/${newId}.md`;
}

function disambiguateSegmentItems(items, systemDir, edition) {
  const seen = new Map();
  for (const item of items) {
    const book = item.relPath.split("/")[0];
    const key = `${book}:${systemDir}:${edition ?? ""}:${item.frontmatter.id}`;
    const prev = seen.get(key);
    if (!prev) {
      seen.set(key, item);
      continue;
    }
    const suffix = String(item.frontmatter.category).replace(
      /-special-ability$/,
      "",
    );
    const prevSuffix = String(prev.frontmatter.category).replace(
      /-special-ability$/,
      "",
    );
    if (prevSuffix !== suffix) {
      renameItemForDisambiguation(prev, prevSuffix);
      renameItemForDisambiguation(item, suffix);
    }
  }
}

/**
 * Parse a Wikidot magic item catalog archive page into validated magic item
 * entries and remaining general rules articles.
 * @param {{ slug?: string, rawText?: string, classification?: { system?: string | null, edition?: string | null, defaultBook?: string | null } | null, lexicon?: ReturnType<typeof import("../core/lexicon.mjs").loadBookLexicon>, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} [input]
 * @returns {{ items: Array<{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, category?: string, tags?: string[], [key: string]: unknown }, body: string, sourceBlock: string, meta?: Record<string, unknown> }>, quarantined: Array<{ slug: string, name: string, reason: string }> }}
 */
export function parseMagicItemsPage(input = {}) {
  return runSegmentedPageParser(input, (seg, baseContext) => {
    const baseCategory = inferDefaultCategory(baseContext.slug);
    const segState = { items: [], quarantined: [] };
    const context = {
      ...baseContext,
      sourceArticle: baseContext.articleId,
      baseCategory,
      category: baseCategory,
      sectionTitle: "",
    };
    const keptLines = walkMagicItemNode(
      splitHeadingTree(seg.rawText),
      context,
      segState,
    );
    disambiguateSegmentItems(
      segState.items,
      baseContext.systemDir,
      baseContext.edition,
    );
    const article = buildArticleFromRaw(keptLines.join("\n"), context);
    if (article) segState.items.push(article);
    return segState;
  });
}
