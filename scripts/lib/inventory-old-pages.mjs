/**
 * Seed missing `old-*.txt` Original Spheres of Power pages from the Wikidot
 * archive into `docs/wikidot-inventory.json`.
 */
import fs from "node:fs";
import path from "node:path";
import { SPHERES_ROUTABLE_SYSTEMS } from "../../sites/spheres/src/spheres/wikiPlugins.ts";
import { classifyArchivePage } from "../converter/core/classifier.mjs";
import { loadBookLexicon } from "../converter/core/lexicon.mjs";
import { parseArchetypePage } from "../converter/parsers/archetype.mjs";
import { parseArticlePage } from "../converter/parsers/article.mjs";
import { parseClassPage } from "../converter/parsers/class.mjs";
import { parseFeatsPage } from "../converter/parsers/feats.mjs";
import { parseMagicItemsPage } from "../converter/parsers/magicItems.mjs";
import { parseSpherePage } from "../converter/parsers/sphere.mjs";
import { parseTraditionsPage } from "../converter/parsers/traditions.mjs";
import { findSourceBlocks, parseSourcePage } from "./inventory-evidence.mjs";
import { extractTabSlices } from "./inventory-siblings.mjs";
import { slugifyArchiveId } from "./wikidot-archive.mjs";

const ORIGINAL_SOURCE_BOOKS = new Set([
  "Spheres of Power",
  "Spheres of Power Wiki",
]);

const SKIP_STATUSES = new Set(["meta", "out-of-scope"]);
const BOLD_ENABLED_CATEGORIES = new Set([
  "archetype",
  "class",
  "prestige-class",
  "class-options",
  "traditions",
  "items",
  "sphere",
  "races",
  "templates",
  "bestiary",
  "fcb",
]);
const IGNORED_ANCHOR_NAMES = new Set([
  "aura",
  "cl",
  "caster-level",
  "slot",
  "price",
  "weight",
  "cost",
  "requirements",
  "construction-requirements",
  "description",
  "prerequisites",
  "prerequisite",
  "requires",
  "note",
  "wiki-note",
  "authors-note",
  "source",
  "benefit",
  "normal",
  "special",
  "alignment",
  "hit-die",
  "hit-dice",
  "starting-wealth",
  "skill-ranks-per-level",
  "skill-points-per-level",
  "class-skills",
  "special-abilities",
  "defense",
  "offense",
  "statistics",
  "ecology",
  "class-features",
  "talents",
  "basic-talents",
  "advanced-talents",
  "legendary-talents",
  "drawbacks",
  "archetypes",
  "associated-feats",
  "favored-class-bonuses",
]);

function extractArchiveTitle(raw, fallbackSlug) {
  const match = String(raw).match(/^title:\s*(.+)$/im);
  if (match?.[1]?.trim()) return match[1].trim();
  return fallbackSlug
    .split("-")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function stripQualifiersFromTitle(rawTitle) {
  return String(rawTitle)
    .replace(/##[a-z0-9]+\|/gi, "")
    .replace(/##/g, "")
    .replace(/\[\[\[[^\]|]*\|([^\]]*)\]\]\]/g, "$1")
    .replace(/\[\[\[([^\]]*)\]\]\]/g, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/:\s*$/, "")
    .trim();
}

function inferArticleCategory(canonSlug) {
  if (/spell-engines|items|wands|scrolls|weapons|armor/i.test(canonSlug)) {
    return "items";
  }
  return /blessing|domain|discovery|talent/i.test(canonSlug)
    ? "class-options"
    : "rules";
}

function inferCategoryForCanonSlug(canonSlug, index) {
  const probes = [
    [index.archetypesById, () => "archetype"],
    [index.classesById, (r) => (r.isPrestige ? "prestige-class" : "class")],
    [index.spheresById, () => "sphere"],
    [index.articlesById, () => inferArticleCategory(canonSlug)],
  ];
  for (const [map, resolveCat] of probes) {
    const rec = map.get(canonSlug)?.[0];
    if (rec) return { system: rec.system, category: resolveCat(rec) };
  }
  return { system: "power", category: "rules" };
}

function buildOriginalSourceBooks(canonPage) {
  const filtered = (canonPage?.source_books ?? []).filter(
    (b) => b !== "Ultimate Spheres of Power",
  );
  return filtered.length > 0 ? filtered : ["Spheres of Power"];
}

function toClonedItem(item, stripBooks) {
  const copy = {
    name: item.name,
    id: item.id,
    kind: item.kind,
    status: "missing",
    repo_path: null,
  };
  if (item.section) copy.section = item.section;
  if (item.source_book && !stripBooks.has(item.source_book)) {
    copy.source_book = item.source_book;
  }
  return copy;
}

function cloneMatchingItems(
  sourcePage,
  targetSlug,
  parsedSlice,
  helpers,
  canonical = false,
) {
  const stripBooks = canonical
    ? ORIGINAL_SOURCE_BOOKS
    : new Set(["Ultimate Spheres of Power"]);
  return (sourcePage.items ?? [])
    .filter((item) => {
      if (SKIP_STATUSES.has(item.status)) return false;
      if (item.id === targetSlug || helpers.isRootItem(sourcePage, item)) {
        return true;
      }
      return findSourceBlocks(parsedSlice, item).length > 0;
    })
    .map((item) => toClonedItem(item, stripBooks));
}

const ANCHOR_KIND_BY_CATEGORY = {
  items: "item",
  feats: "feat",
  archetype: "archetype-feature",
  sphere: "talent",
};

function inferAnchorKind(page, anchor) {
  if (page.category === "traditions") {
    return anchor.level >= 4 ? "drawback" : "tradition";
  }
  if (page.category === "class" || page.category === "prestige-class") {
    return anchor.level <= 2 ? "class-feature" : "class-trait";
  }
  return ANCHOR_KIND_BY_CATEGORY[page.category] ?? "option";
}

function rootKindForCategory(category) {
  if (category === "sphere") return "sphere";
  if (category === "class") return "class";
  if (category === "prestige-class") return "prestige-class";
  if (category === "archetype") return "archetype";
  return "rule";
}

function shouldInspectAnchor(anchor, category) {
  if (anchor.kind === "heading") return anchor.level >= 1 && anchor.level <= 6;
  return anchor.kind === "bold" && BOLD_ENABLED_CATEGORIES.has(category);
}

function addRootCandidate(page, canonSlug, seenIds, seenNames, index, helpers) {
  if (seenIds.has(canonSlug)) return null;
  const rootCand = {
    id: canonSlug,
    name: page.title.replace(/^Old\s+/i, "").trim() || canonSlug,
    kind: rootKindForCategory(page.category),
    section: "Root",
    status: "missing",
    repo_path: null,
  };
  if (!helpers.resolveCandidate(page, rootCand, index)) return null;
  seenIds.add(rootCand.id);
  seenNames.add(slugifyArchiveId(rootCand.name));
  return rootCand;
}

function buildAnchorCandidate(
  anchor,
  page,
  seenIds,
  seenNames,
  index,
  helpers,
) {
  if (!shouldInspectAnchor(anchor, page.category)) return null;
  const cleanName = stripQualifiersFromTitle(anchor.title);
  const id = slugifyArchiveId(cleanName);
  if (!id || id === "untitled" || IGNORED_ANCHOR_NAMES.has(id)) return null;
  if (seenIds.has(id) || seenNames.has(id)) return null;
  const cand = {
    id,
    name: cleanName,
    kind: inferAnchorKind(page, anchor),
    section: page.title,
    status: "missing",
    repo_path: null,
  };
  if (!helpers.resolveCandidate(page, cand, index)) return null;
  seenIds.add(id);
  seenNames.add(id);
  return cand;
}

function extractAdditionalOldItems(page, canonSlug, parsedOld, index, helpers) {
  const seenIds = new Set(page.items.map((it) => it.id));
  const seenNames = new Set(
    page.items.map((it) => slugifyArchiveId(it.name ?? it.id)),
  );
  const extras = [];
  const root = addRootCandidate(
    page,
    canonSlug,
    seenIds,
    seenNames,
    index,
    helpers,
  );
  if (root) extras.push(root);
  for (const anchor of parsedOld.anchors) {
    const cand = buildAnchorCandidate(
      anchor,
      page,
      seenIds,
      seenNames,
      index,
      helpers,
    );
    if (cand) extras.push(cand);
  }
  return extras;
}

function resolveSeededMeta(canonPage, canonSlug, index) {
  if (!canonPage) {
    return {
      ...inferCategoryForCanonSlug(canonSlug, index),
      parent: null,
      shard: "old_sop_seeded",
      base_class: null,
      source_books: [],
    };
  }
  return {
    system: canonPage.system,
    category: canonPage.category,
    parent: canonPage.parent ?? null,
    shard: canonPage.shard ?? "old_sop_seeded",
    base_class: canonPage.base_class ?? null,
    source_books: buildOriginalSourceBooks(canonPage),
  };
}

function buildExcludedOldPage(slug, file, title, canonPage) {
  return {
    slug,
    file,
    title,
    system: canonPage.system,
    category: canonPage.category,
    parent: canonPage.parent ?? null,
    source_books: [],
    status: canonPage.status,
    in_flight_branch: null,
    repo_paths: [],
    notes: "",
    items: [],
    shard: canonPage.shard ?? "old_sop_seeded",
    in_flight_paths: [],
  };
}

function buildSeededOldPage(file, raw, canonPage, index, helpers) {
  const slug = file.slice(0, -4);
  const canonSlug = slug.slice(4);
  const title = extractArchiveTitle(raw, slug);
  if (canonPage && SKIP_STATUSES.has(canonPage.status)) {
    return buildExcludedOldPage(slug, file, title, canonPage);
  }
  const parsedOld = parseSourcePage(raw);
  const items = canonPage
    ? cloneMatchingItems(canonPage, canonSlug, parsedOld, helpers, false)
    : [];
  const seededPage = {
    slug,
    file,
    title,
    ...resolveSeededMeta(canonPage, canonSlug, index),
    status: "missing",
    in_flight_branch: null,
    repo_paths: [],
    notes: "",
    items,
    in_flight_paths: [],
  };
  seededPage.items.push(
    ...extractAdditionalOldItems(
      seededPage,
      canonSlug,
      parsedOld,
      index,
      helpers,
    ),
  );
  return seededPage;
}

/**
 * Seed any `pages/old-*.txt` files from `archiveDir` that are not yet listed
 * in `inv.pages`. Mutates `inv.pages` in place (deterministic sorted order).
 */
export function seedMissingOldPages(inv, index, archiveDir, helpers) {
  if (!archiveDir || !fs.existsSync(archiveDir)) return 0;
  const bySlug = new Map(inv.pages.map((p) => [p.slug, p]));
  const oldFiles = fs
    .readdirSync(archiveDir)
    .filter((f) => f.startsWith("old-") && f.endsWith(".txt"))
    .sort();

  let added = 0;
  for (const file of oldFiles) {
    const slug = file.slice(0, -4);
    if (bySlug.has(slug)) continue;
    const raw = fs.readFileSync(path.join(archiveDir, file), "utf8");
    const canonPage = bySlug.get(slug.slice(4)) ?? null;
    const seeded = buildSeededOldPage(file, raw, canonPage, index, helpers);
    inv.pages.push(seeded);
    bySlug.set(slug, seeded);
    added++;
  }
  return added;
}

function buildSeededCanonicalPage(file, raw, oldPage, index, helpers) {
  if (SKIP_STATUSES.has(oldPage.status)) return null;
  const ultRaw = extractTabSlices(raw).get("Ultimate");
  if (!ultRaw) return null;
  const slug = file.slice(0, -4);
  const parsedUlt = parseSourcePage(ultRaw);
  const items = cloneMatchingItems(oldPage, slug, parsedUlt, helpers, true);
  const seededPage = {
    slug,
    file,
    title: extractArchiveTitle(raw, slug),
    system: oldPage.system,
    category: oldPage.category,
    parent: oldPage.parent ?? null,
    source_books: [],
    status: "missing",
    in_flight_branch: null,
    repo_paths: [],
    notes: "",
    items,
    shard: oldPage.shard ?? "canonical_seeded",
    in_flight_paths: [],
  };
  seededPage.items.push(
    ...extractAdditionalOldItems(seededPage, slug, parsedUlt, index, helpers),
  );
  return seededPage;
}

/**
 * Seed any canonical `<slug>.txt` archive pages that have a `[[tab Ultimate]]`
 * edition and an existing `old-<slug>` page in `inv.pages`.
 */
export function seedMissingCanonicalPages(inv, index, archiveDir, helpers) {
  if (!archiveDir || !fs.existsSync(archiveDir)) return 0;
  const bySlug = new Map(inv.pages.map((p) => [p.slug, p]));
  const oldPages = inv.pages
    .filter((p) => p.slug.startsWith("old-"))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  let added = 0;
  for (const oldPage of oldPages) {
    const slug = oldPage.slug.slice(4);
    if (bySlug.has(slug)) continue;
    const file = `${slug}.txt`;
    const fullPath = path.join(archiveDir, file);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath, "utf8");
    const seeded = buildSeededCanonicalPage(file, raw, oldPage, index, helpers);
    if (!seeded) continue;
    inv.pages.push(seeded);
    bySlug.set(slug, seeded);
    added++;
  }
  return added;
}

const CONVERTER_PARSERS = {
  archetype: parseArchetypePage,
  article: parseArticlePage,
  class: parseClassPage,
  feats: parseFeatsPage,
  "magic-items": parseMagicItemsPage,
  "prestige-class": parseClassPage,
  sphere: parseSpherePage,
  traditions: parseTraditionsPage,
};

const SKYBOURNE_RACE_SLUGS = new Set([
  "alraun",
  "cecaelia",
  "cherufe",
  "created",
  "cuazaj",
  "fenghuang",
  "leshy",
  "sidhier",
  "sphere-races",
  "standard-races",
  "tatulani",
]);

const CLASS_OPTION_SLUGS = new Set([
  "casting-packages",
  "inquisitor-inquisitions",
  "phantom-options",
  "sorcerer-bloodlines",
]);

const SEGMENT_KIND_MAP = new Map([
  ["class-features", "class-feature"],
  ["class-traits", "class-trait"],
  ["archetypes", "archetype"],
  ["archetype-features", "archetype-feature"],
  ["feats", "feat"],
  ["magic-items", "item"],
  ["boons", "boon"],
  ["drawbacks", "drawback"],
  ["traditions", "tradition"],
]);

const ARTICLE_KIND_BY_CAT = {
  races: "race",
  bestiary: "creature",
  items: "item",
  oaths: "oath",
  templates: "template",
};

const NOOP_LINK_RESOLVER = () => null;

function extractArchiveParent(raw) {
  const match = String(raw).match(/^parent:\s*(.+)$/im);
  return match?.[1]?.trim() || null;
}

function isSkybourneRaceArchive(slug, raw) {
  return (
    SKYBOURNE_RACE_SLUGS.has(slug) || /^parent:\s*sphere-races$/im.test(raw)
  );
}

function isBestiaryArchive(cls, raw) {
  return (
    Boolean(cls.defaultBook?.startsWith("spheres-bestiary-")) ||
    /\bSpheres Bestiary\b/i.test(raw)
  );
}

function isClassOptionArticle(cls, slug, raw) {
  return (
    cls.system === "pf1e" ||
    CLASS_OPTION_SLUGS.has(slug) ||
    /-(?:specializations|sequences|veils)$/.test(slug) ||
    /\(Familiar Archetype\)/i.test(raw)
  );
}

const ARTICLE_SUBCAT_RULES = [
  [(_cls, slug, raw) => isSkybourneRaceArchive(slug, raw), "races"],
  [(cls, _slug, raw) => isBestiaryArchive(cls, raw), "bestiary"],
  [(_cls, slug) => /^(?:how-to-build-|running-)/i.test(slug), "guide"],
  [(_cls, slug) => /-(?:fcbs|fcb-s)$/.test(slug), "fcb"],
  [(_cls, slug) => /sample-character$/.test(slug), "example-build"],
  [(cls, slug, raw) => isClassOptionArticle(cls, slug, raw), "class-options"],
];

function resolveInventoryCategory(cls, slug, raw) {
  if (cls.category === "magic-items") return "items";
  if (cls.category !== "article") return cls.category;
  const hit = ARTICLE_SUBCAT_RULES.find(([pred]) => pred(cls, slug, raw));
  return hit ? hit[1] : "rules";
}

function resolveTalentKind(fm) {
  if (fm?.tier === "advanced") return "advanced-talent";
  if (fm?.tier === "legendary") return "legendary-talent";
  return "talent";
}

function resolveItemKindFromRelPath(relPath, fm, invCat) {
  const parts = relPath.split("/");
  if (parts.includes("classes")) {
    return invCat === "prestige-class" ? "prestige-class" : "class";
  }
  for (const [seg, kind] of SEGMENT_KIND_MAP) {
    if (parts.includes(seg)) return kind;
  }
  if (parts.includes("talents")) return resolveTalentKind(fm);
  if (parts.includes("spheres")) return "sphere";
  return ARTICLE_KIND_BY_CAT[invCat] ?? "rule";
}

function toSeededConverterItem(item, pageTitle, invCat, lexicon) {
  const id = item.frontmatter.id;
  const bookSlug = item.relPath.split("/")[0];
  const sourceBook = lexicon.bookMeta.get(bookSlug)?.title;
  const isFcbArticle = id.endsWith("-fcbs");
  return {
    id,
    name: isFcbArticle ? "Favored Class Bonuses" : item.frontmatter.name,
    kind: isFcbArticle
      ? "rule"
      : resolveItemKindFromRelPath(item.relPath, item.frontmatter, invCat),
    section: pageTitle,
    ...(sourceBook ? { source_book: sourceBook } : {}),
    status: "missing",
    repo_path: null,
  };
}

const VALID_SYSTEM_DIRS = SPHERES_ROUTABLE_SYSTEMS;

function inferUniformArchetypeSystem(cls, parsedItems) {
  if (cls.category !== "archetype") return null;
  const systems = new Set();
  for (const item of parsedItems ?? []) {
    const sys = item?.relPath?.split("/")[1];
    if (sys) systems.add(sys);
  }
  if (systems.size !== 1) return null;
  const only = [...systems][0];
  return VALID_SYSTEM_DIRS.has(only) ? only : null;
}

function extractConverterItems(
  slug,
  raw,
  cls,
  invCat,
  title,
  lexicon,
  contentDir,
) {
  const parserKey = cls.category === "items" ? "magic-items" : cls.category;
  const parser = CONVERTER_PARSERS[parserKey];
  if (!parser) return { items: [], parsedSystem: null };
  const parsed = parser({
    slug,
    rawText: raw,
    classification: cls,
    lexicon,
    contentDir,
    linkResolver: NOOP_LINK_RESOLVER,
  });
  const dedup = new Map();
  for (const item of parsed.items ?? []) {
    const id = item?.frontmatter?.id;
    if (!id || dedup.has(id)) continue;
    dedup.set(id, toSeededConverterItem(item, title, invCat, lexicon));
  }
  return {
    items: [...dedup.values()],
    parsedSystem: inferUniformArchetypeSystem(cls, parsed.items),
  };
}

function extractFallbackAnchorItems(slug, raw, invCat, title) {
  const items = [
    {
      id: slug,
      name: title,
      kind: rootKindForCategory(invCat),
      section: "Root",
      status: "missing",
      repo_path: null,
    },
  ];
  const seen = new Set([slug]);
  const parsed = parseSourcePage(raw);
  for (const anchor of parsed.anchors) {
    if (anchor.kind !== "heading" || anchor.level < 2 || anchor.level > 6) {
      continue;
    }
    const cleanName = stripQualifiersFromTitle(anchor.title);
    const id = slugifyArchiveId(cleanName);
    if (!id || id === "untitled" || IGNORED_ANCHOR_NAMES.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      name: cleanName,
      kind: inferAnchorKind({ category: invCat }, anchor),
      section: title,
      status: "missing",
      repo_path: null,
    });
  }
  return items;
}

function resolveSeededClassification(slug, raw, oldPage, lexicon, contentDir) {
  const cls = classifyArchivePage({
    slug,
    rawText: raw,
    lexicon,
    contentDir,
  });
  if (oldPage && !SKIP_STATUSES.has(oldPage.status)) {
    return {
      ...cls,
      category: oldPage.category,
      system: oldPage.system,
      baseClass: oldPage.base_class ?? null,
    };
  }
  return { ...cls, baseClass: null };
}

function buildExcludedArchivePage(slug, file, title, parent, status) {
  const isMeta = status === "meta";
  return {
    slug,
    file,
    title,
    system: status,
    category: status,
    parent,
    source_books: [],
    status,
    in_flight_branch: null,
    repo_paths: [],
    notes: isMeta
      ? "Auto-classified meta/template/redirect archive page."
      : "Auto-classified non-Spheres sibling/out-of-scope archive page.",
    items: [],
    shard: isMeta ? "18_meta_and_unclassified" : "out_of_scope_prescan",
    in_flight_paths: [],
  };
}

function collectSeededSourceBooks(items, defaultBook, lexicon) {
  const books = new Set(items.map((it) => it.source_book).filter(Boolean));
  if (books.size === 0 && defaultBook) {
    const title = lexicon.bookMeta.get(defaultBook)?.title;
    if (title) books.add(title);
  }
  return [...books];
}

function buildSeededArchivePage(file, raw, oldPage, lexicon, contentDir) {
  const slug = file.slice(0, -4);
  const title = extractArchiveTitle(raw, slug);
  const parent = extractArchiveParent(raw);
  const cls = resolveSeededClassification(
    slug,
    raw,
    oldPage,
    lexicon,
    contentDir,
  );
  if (SKIP_STATUSES.has(cls.category)) {
    return buildExcludedArchivePage(slug, file, title, parent, cls.category);
  }
  const invCat = resolveInventoryCategory(cls, slug, raw);
  const { items: converterItems, parsedSystem } = extractConverterItems(
    slug,
    raw,
    cls,
    invCat,
    title,
    lexicon,
    contentDir,
  );
  const items =
    converterItems.length > 0
      ? converterItems
      : extractFallbackAnchorItems(slug, raw, invCat, title);
  return {
    slug,
    file,
    title,
    system: parsedSystem || cls.system || "power",
    category: invCat,
    parent,
    shard: "auto_seeded_archive",
    base_class: cls.baseClass,
    source_books: collectSeededSourceBooks(items, cls.defaultBook, lexicon),
    status: "missing",
    in_flight_branch: null,
    repo_paths: [],
    notes: "",
    items,
    in_flight_paths: [],
  };
}

/**
 * Seed any remaining `pages/<slug>.txt` files from `archiveDir` that are not
 * yet listed in `inv.pages`. Classifies meta/out-of-scope pages cleanly and
 * extracts items for in-scope Spheres pages.
 */
export function seedMissingArchivePages(inv, _index, archiveDir, helpers = {}) {
  if (!archiveDir || !fs.existsSync(archiveDir)) return 0;
  const contentDir = helpers.contentDir;
  const lexicon = loadBookLexicon(contentDir);
  const bySlug = new Map(inv.pages.map((p) => [p.slug, p]));
  const files = fs
    .readdirSync(archiveDir)
    .filter((f) => f.endsWith(".txt"))
    .sort();

  let added = 0;
  for (const file of files) {
    const slug = file.slice(0, -4);
    if (bySlug.has(slug)) continue;
    const raw = fs.readFileSync(path.join(archiveDir, file), "utf8");
    const oldPage = bySlug.get(`old-${slug}`) ?? null;
    const seeded = buildSeededArchivePage(
      file,
      raw,
      oldPage,
      lexicon,
      contentDir,
    );
    inv.pages.push(seeded);
    bySlug.set(slug, seeded);
    added++;
  }
  return added;
}
