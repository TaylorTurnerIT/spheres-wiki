/**
 * Seed missing `old-*.txt` Original Spheres of Power pages from the Wikidot
 * archive into `docs/wikidot-inventory.json`.
 */
import fs from "node:fs";
import path from "node:path";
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
