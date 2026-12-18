/**
 * Apply source-text evidence to inventory items. Evidence is only read from the
 * files of the same page or owner, plus entries that share the item's name.
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { STAGED_SYSTEMS } from "../../sites/spheres/src/spheres/lib/inferFromPath.ts";
import { editionKey, findEditionGaps } from "./inventory-editions.mjs";
import {
  ALTERNATE_VERSION_TABS,
  alternateVersionBlocks,
  CHUNK_WORDS,
  findSourceBlocks,
  itemNameKeys,
  losesRulesText,
  normalizeText,
  PRESENT_COVERAGE,
  paragraphTextCoverage,
  parseSourcePage,
  toEvidenceDocument,
  weighEvidence,
} from "./inventory-evidence.mjs";
import { holdsClassStat, holdsTradition } from "./inventory-structured.mjs";
import { buildWordRunSet, findTextGaps } from "./inventory-text-gaps.mjs";

const TEXT_EVIDENCE = "source-text";
const TRADITION_EVIDENCE = "structured-tradition";
const CLASS_STAT_EVIDENCE = "class-frontmatter";
const PAGE_EVIDENCE = "page-text";

const PARENT_OWNED_TYPES = new Set([
  "class-feature",
  "class-trait",
  "archetype-feature",
]);
const PAGE_LEVEL_TYPES = new Set(["article", "sphere", "class", "archetype"]);
const SKIPPED_STATUSES = new Set(["meta", "out-of-scope"]);

function compactSlug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** Compare names without apostrophes, hyphens, or spaces. */
function compactKey(value) {
  return String(value).replace(/[^a-z0-9]+/g, "");
}

function push(map, key, value) {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** `Attendant (Weapon)` is also the source's `Attendant`. */
function unsuffixedItemName(record) {
  if (record.type !== "magic-item") return null;
  return record.nameSlug.replace(/-(?:armor|weapon|implement|shield)$/, "");
}

/** The names an entry answers to: its own, and its headings. */
function recordKeys(record) {
  const names = [
    record.nameSlug,
    record.id,
    unsuffixedItemName(record),
    ...record.headings,
  ].filter(Boolean);
  return new Set(names.map(compactKey));
}

function indexNames(maps, record) {
  if (PARENT_OWNED_TYPES.has(record.type)) return;
  for (const name of recordKeys(record)) push(maps.named, name, record);
}

function indexContextRecords(records) {
  const maps = { owned: new Map(), sphere: new Map(), named: new Map() };
  for (const record of records) {
    if (STAGED_SYSTEMS.has(record.system)) continue;
    push(maps.owned, record.className, record.relRepo);
    push(maps.owned, record.archetypeId, record.relRepo);
    // `agent-fcbs` holds the favored class bonuses of the `agent` page.
    if (record.id.endsWith("-fcbs")) {
      push(maps.owned, record.id.slice(0, -"-fcbs".length), record.relRepo);
    }
    push(maps.sphere, record.sphere, record.relRepo);
    indexNames(maps, record);
  }
  return maps;
}

/** A class or variant page slug may carry `old-`/`polished-` or a `-class` suffix. */
export function ownerSlugs(slug) {
  const dePrefixed = slug.replace(/^(?:old|polished)-/, "");
  const base = dePrefixed.replace(/-class$/, "");
  return [...new Set([slug, dePrefixed, base])];
}

/** Source paragraphs of one page that are in no content file. */
export function pageTextGaps(page, context) {
  return findTextGaps(context.readSource(page.file), context.wordRuns());
}

/** Every word run of every content file, built on first use. */
function lazyWordRuns(index, readDocument, size) {
  let runs = null;
  return () => {
    runs ??= buildWordRunSet(
      [...index.byRelRepo.keys()].map((relRepo) => readDocument(relRepo).words),
      size,
    );
    return runs;
  };
}

/** The names each book has an entry for. */
function bookNames(records) {
  const byBook = new Map();
  for (const record of records) {
    const names = byBook.get(record.bookSlug) ?? new Set();
    names.add(editionKey(record.id)).add(editionKey(record.nameSlug));
    byBook.set(record.bookSlug, names);
  }
  return byBook;
}

/** Book slugs by normalized title, and titles by slug. */
function bookTitles(slugs, repoRoot) {
  const byTitle = new Map();
  const bySlug = new Map();
  for (const slug of slugs) {
    const siteFile = path.join(
      repoRoot,
      "sites/spheres/src/content",
      slug,
      "_book.yaml",
    );
    const file = fs.existsSync(siteFile)
      ? siteFile
      : path.join(repoRoot, "src/content", slug, "_book.yaml");
    if (!fs.existsSync(file)) continue;
    const { title } = parseYaml(fs.readFileSync(file, "utf8")) ?? {};
    if (!title) continue;
    byTitle.set(normalizeText(title), slug);
    bySlug.set(slug, title);
  }
  return { byTitle, bySlug };
}

/** Superseded Arcforge printings consolidated into Arcforge Players Compendium. */
const SUPERSEDED_EDITION_PAIRS = new Map([
  [
    "arcforge-campaign-setting-spheres-left-behind",
    "arcforge-players-compendium",
  ],
  [
    "arcforge-campaign-setting-spheres-of-influence",
    "arcforge-players-compendium",
  ],
]);

/** Names on one page that only another book edition of the page holds. */
export function pageEditionGaps(page, context) {
  return findEditionGaps(
    context.readSource(page.file),
    context.books.byTitle,
    context.namesByBook,
  )
    .filter((gap) => SUPERSEDED_EDITION_PAIRS.get(gap.book) !== gap.other_book)
    .map((gap) => ({ ...gap, book_title: context.books.bySlug.get(gap.book) }));
}

/** Read archive pages and repo files once, for one reconciliation run. */
export function createEvidenceContext(index, { repoRoot, archiveDir }) {
  const documents = new Map();
  const readDocument = (relRepo) => {
    if (!documents.has(relRepo)) {
      const text = fs.readFileSync(path.join(repoRoot, relRepo), "utf8");
      documents.set(relRepo, toEvidenceDocument(relRepo, text));
    }
    return documents.get(relRepo);
  };
  const readSource = (file) =>
    fs.readFileSync(path.join(archiveDir, file), "utf8");
  const namesByBook = bookNames(index.byRelRepo.values());
  return {
    index,
    repoRoot,
    archiveDir,
    maps: indexContextRecords(index.byRelRepo.values()),
    readDocument,
    readSource,
    wordRuns: lazyWordRuns(index, readDocument),
    chunkRuns: lazyWordRuns(index, readDocument, CHUNK_WORDS),
    namesByBook,
    books: bookTitles(namesByBook.keys(), repoRoot),
  };
}

function pageOwners(page, repoPaths, index) {
  const owners = new Set(ownerSlugs(page.slug));
  for (const relRepo of repoPaths) {
    const record = index.byRelRepo.get(relRepo);
    if (record?.type === "class" || record?.type === "archetype") {
      owners.add(record.id);
    }
  }
  for (const owner of [...owners]) {
    owners.add(`${owner}-alternate-class-features`);
    // A ported alternate version has its own archetype, e.g. `-gleam-of-eternity`.
    for (const tab of ALTERNATE_VERSION_TABS) {
      owners.add(`${owner}-${compactSlug(tab)}`);
    }
  }
  return owners;
}

function canonicalSphereKey(page) {
  return page.slug
    .replace(/^(?:old|polished)-/, "")
    .replace(/(?:-sphere|-legendary-talents|-talents|-packages|-\d+)$/, "");
}

function bookRankForPage(relRepo, page) {
  const book = relRepo.split("/")[2] ?? "";
  if (page.slug.startsWith("old-")) {
    if (book === "spheres-of-power" || book === "the-wraith") return 0;
    if (book === "ultimate-spheres-of-power" || book === "spheres-of-origin") {
      return 2;
    }
    return 1;
  }
  return book === "ultimate-spheres-of-power" ? 0 : 1;
}

function pageDocuments(page, repoPaths, context) {
  const paths = new Set(repoPaths);
  for (const owner of pageOwners(page, repoPaths, context.index)) {
    for (const relRepo of context.maps.owned.get(owner) ?? []) {
      paths.add(relRepo);
    }
  }
  if (page.category === "sphere") {
    for (const relRepo of context.maps.sphere.get(canonicalSphereKey(page)) ??
      []) {
      paths.add(relRepo);
    }
  }
  return [...paths]
    .filter((relRepo) => context.index.byRelRepo.has(relRepo))
    .sort(
      (a, b) =>
        bookRankForPage(a, page) - bookRankForPage(b, page) ||
        a.localeCompare(b),
    )
    .map(context.readDocument);
}

function namedRecords(item, context) {
  const recs = itemNameKeys(item).flatMap(
    (key) => context.maps.named.get(compactKey(key)) ?? [],
  );
  if (item.kind !== "fcb") return recs;
  return recs.filter(
    (rec) => !(rec.type === "article" && rec.id.endsWith("-fcbs")),
  );
}

/** A class statistic is ported as class frontmatter, not as prose. */
function structuredClassStat(item, blocks, docs, context) {
  const name = String(item.name ?? item.id);
  const doc = docs.find(
    (candidate) =>
      context.index.byRelRepo.get(candidate.relRepo)?.type === "class" &&
      blocks.some((block) => holdsClassStat(name, block.text, candidate)),
  );
  if (!doc) return null;
  return {
    verdict: "present",
    relRepo: doc.relRepo,
    evidence: CLASS_STAT_EVIDENCE,
  };
}

/** A casting tradition is ported as structured frontmatter, not as prose. */
function structuredTradition(item, blocks, docs, context) {
  if (!/tradition/i.test(item.section ?? "")) return null;
  const books = new Set(
    docs.map((doc) => context.index.byRelRepo.get(doc.relRepo)?.bookSlug),
  );
  const record = namedRecords(item, context).find(
    (candidate) =>
      candidate.type === "tradition" && books.has(candidate.bookSlug),
  );
  if (!record) return null;
  const doc = context.readDocument(record.relRepo);
  if (!blocks.some((block) => holdsTradition(block.text, doc))) return null;
  return {
    verdict: "present",
    relRepo: record.relRepo,
    evidence: TRADITION_EVIDENCE,
  };
}

function owningFcbIds(page) {
  const owner = page.slug
    .replace(/^(?:old|polished)-/, "")
    .replace(/-class$/, "");
  return new Set([`${owner}-fcbs`, "practitioner-fcbs", "champion-fcbs"]);
}

function isForeignFcbDoc(doc, ownedIds, context) {
  const rec = context.index.byRelRepo.get(doc.relRepo);
  return (
    rec?.type === "article" && rec.id.endsWith("-fcbs") && !ownedIds.has(rec.id)
  );
}

function collectFcbCandidates(docs, ownedIds, context) {
  const seen = new Set(docs.map((d) => d.relRepo));
  const candidates = [...docs];
  for (const fcbId of ownedIds) {
    for (const rec of context.index.articlesById?.get(fcbId) ?? []) {
      if (seen.has(rec.relRepo)) continue;
      seen.add(rec.relRepo);
      candidates.push(context.readDocument(rec.relRepo));
    }
  }
  return candidates;
}

function matchOwningFcbDoc(page, item, docs, context) {
  const m =
    item.kind === "fcb"
      ? String(item.id ?? "").match(/^([a-z-]+)-fcb-([a-z-]+)$/)
      : null;
  if (!m) return null;
  const raceToken = ` ${m[2].replaceAll("-", " ")} `;
  const ownedIds = owningFcbIds(page);
  for (const doc of collectFcbCandidates(docs, ownedIds, context)) {
    const rec = context.index.byRelRepo.get(doc.relRepo);
    if (
      rec?.type === "article" &&
      ownedIds.has(rec.id) &&
      doc.words.includes(raceToken)
    ) {
      return {
        verdict: "present",
        relRepo: doc.relRepo,
        evidence: TEXT_EVIDENCE,
      };
    }
  }
  return null;
}

function orderDocsForItem(docs, item, page, context) {
  const ownedIds = item.kind === "fcb" ? owningFcbIds(page) : null;
  const eligible = ownedIds
    ? docs.filter((d) => !isForeignFcbDoc(d, ownedIds, context))
    : docs;
  const ownIdx = item.repo_path
    ? eligible.findIndex((d) => d.relRepo === item.repo_path)
    : -1;
  return ownIdx > 0
    ? [eligible[ownIdx], ...eligible.filter((_, i) => i !== ownIdx)]
    : eligible;
}

function isSphereHostTalentPair(currentRec, localRec, page, item) {
  if (currentRec?.type !== "sphere" || localRec?.type !== "talent") {
    return false;
  }
  if (
    page.slug.startsWith("old-") &&
    currentRec.bookSlug === "ultimate-spheres-of-power"
  ) {
    return false;
  }
  return Boolean(currentRec.headingSet?.has(item.id));
}

function preserveHostPageIfClaimed(
  local,
  page,
  item,
  context,
  claimedByOther,
  claimedIds = null,
) {
  if (local.verdict !== "present" || !item.repo_path) return local;
  if (local.relRepo === item.repo_path) return local;
  const currentRec = context.index.byRelRepo.get(item.repo_path);
  const localRec = context.index.byRelRepo.get(local.relRepo);
  if (!isSphereHostTalentPair(currentRec, localRec, page, item)) return local;
  const ownedByOtherItem =
    claimedByOther?.has(local.relRepo) ||
    (localRec.id !== item.id && Boolean(claimedIds?.has(localRec.id)));
  return ownedByOtherItem ? { ...local, relRepo: item.repo_path } : local;
}

function weighItem(
  page,
  item,
  parsed,
  docs,
  context,
  claimedByOther = null,
  claimedIds = null,
) {
  const fcbMatch = matchOwningFcbDoc(page, item, docs, context);
  if (fcbMatch) return fcbMatch;
  const blocks = findSourceBlocks(parsed, item);
  const ordered = orderDocsForItem(docs, item, page, context);
  const local = {
    ...weighEvidence(blocks, ordered),
    evidence: TEXT_EVIDENCE,
  };
  if (local.verdict === "present" || local.verdict === "unlocated") {
    return preserveHostPageIfClaimed(
      local,
      page,
      item,
      context,
      claimedByOther,
      claimedIds,
    );
  }
  const isOldPage = page.slug.startsWith("old-");
  const elsewhereDocs = namedRecords(item, context)
    .filter(
      (record) =>
        !isOldPage ||
        (record.bookSlug !== "ultimate-spheres-of-power" &&
          record.bookSlug !== "spheres-of-origin"),
    )
    .sort(
      (a, b) =>
        bookRankForPage(a.relRepo, page) - bookRankForPage(b.relRepo, page),
    )
    .map((record) => context.readDocument(record.relRepo));
  const elsewhere = weighEvidence(blocks, elsewhereDocs);
  if (elsewhere.verdict === "present") {
    return { ...elsewhere, evidence: TEXT_EVIDENCE };
  }
  return (
    structuredClassStat(item, blocks, docs, context) ??
    structuredTradition(item, blocks, docs, context) ??
    local
  );
}

/**
 * True when a name match points at a whole page rather than at the item's own
 * entry. Such a match says nothing about whether the item's text was ported.
 */
function isPageLevelMatch(page, item, context) {
  const record = context.index.byRelRepo.get(item.repo_path);
  if (!record || !PAGE_LEVEL_TYPES.has(record.type)) return false;
  const id = compactKey(item.id);
  if (
    record.type === "archetype" &&
    item.kind === "archetype" &&
    (compactKey(record.id) === id ||
      ownerSlugs(page.slug).some(
        (slug) => compactKey(slug) === compactKey(record.id),
      ))
  ) {
    return false;
  }
  return (
    compactKey(record.id) !== id ||
    !ownerSlugs(page.slug).some((slug) => compactKey(slug) === id)
  );
}

/**
 * A casting tradition with another name is another tradition (`Akashic Tech`
 * is not `Akashic`), so its mechanics must be checked.
 */
function isOtherTradition(item, context) {
  const record = context.index.byRelRepo.get(item.repo_path);
  if (record?.type !== "tradition") return false;
  const name = String(item.name ?? item.id);
  const own = recordKeys(record);
  return !own.has(compactKey(normalizeText(name)));
}

function needsEvidence(page, item, context) {
  if (SKIPPED_STATUSES.has(item.status)) return false;
  return (
    item.status !== "ported" ||
    isPageLevelMatch(page, item, context) ||
    isOtherTradition(item, context)
  );
}

function markPorted(item, result) {
  item.status = "ported";
  item.repo_path = result.relRepo;
  item.evidence = result.evidence;
}

/**
 * The item that stands for the whole page. It is ported when the page has its
 * own entry and none of the page's rules paragraphs is missing.
 */
function wholePageVerdict(page, item, repoPaths, context) {
  const slugs = ownerSlugs(page.slug).map(compactKey);
  if (!slugs.includes(compactKey(item.id))) return null;
  const entry = repoPaths.find((relRepo) => {
    const record = context.index.byRelRepo.get(relRepo);
    return record && slugs.includes(compactKey(record.id));
  });
  const gaps = entry ? pageTextGaps(page, context) : [];
  if (!entry || gaps.some((gap) => gap.kind === "rules")) return null;
  return { verdict: "present", relRepo: entry, evidence: TEXT_EVIDENCE };
}

function applyVerdict(item, result) {
  if (result.verdict === "present") return markPorted(item, result);
  const partial = result.verdict === "partial";
  item.status = partial ? "partial" : "missing";
  item.repo_path = partial ? result.relRepo : null;
  if (partial) item.evidence = result.evidence;
  else delete item.evidence;
  return undefined;
}

/** Rules paragraphs of the page that its own entry files do not hold. */
function paragraphsOutsidePage(page, docs, context) {
  const own = buildWordRunSet(docs.map((doc) => doc.words));
  return findTextGaps(context.readSource(page.file), own).filter(
    (gap) => gap.kind === "rules",
  ).length;
}

/**
 * No source block was found under the item's name, so only the whole page can
 * prove it. A match that the page text does not prove is `unverified`: it is
 * neither ported nor a confirmed gap.
 */
function weighUnlocated(page, item, docs, context) {
  // Judged again when evidence adds a file to the page.
  if (item.status !== "ported" && item.status !== "unverified") return;
  const outside = paragraphsOutsidePage(page, docs, context);
  if (outside === 0) {
    item.status = "ported";
    item.evidence = PAGE_EVIDENCE;
    delete item.unmatched_paragraphs;
    return;
  }
  item.status = "unverified";
  item.unmatched_paragraphs = outside;
}

/** Keep the name match that a verdict replaces, so a later run can restore it. */
function keepNameMatch(item) {
  if (item.status === "ported" && !item.evidence) {
    item.matched_path ??= item.repo_path;
  }
}

/** Re-decide every open or page-level item of one page from its source text. */
export function applySourceEvidence(page, repoPaths, context) {
  const open = (page.items ?? []).filter((item) =>
    needsEvidence(page, item, context),
  );
  if (open.length === 0) return;
  const parsed = parseSourcePage(context.readSource(page.file));
  const docs = pageDocuments(page, repoPaths, context);
  for (const item of open) {
    const others = (page.items ?? []).filter((other) => other !== item);
    const claimedByOther = new Set(
      others.filter((other) => other.repo_path).map((other) => other.repo_path),
    );
    const claimedIds = new Set(others.map((other) => other.id).filter(Boolean));
    const result =
      wholePageVerdict(page, item, repoPaths, context) ??
      weighItem(page, item, parsed, docs, context, claimedByOther, claimedIds);
    keepNameMatch(item);
    if (result.verdict === "unlocated")
      weighUnlocated(page, item, docs, context);
    else applyVerdict(item, result);
  }
}

const REVISED_NAME_RE = /\brevised\b/i;

/**
 * `Feat (Revised)` can match the file of `Feat`. Rules text is often reused, so
 * only that file can prove the revision; any content file can prove other items.
 */
function provingRuns(item, context) {
  const record = context.index.byRelRepo.get(item.repo_path);
  const revision =
    REVISED_NAME_RE.test(item.name ?? item.id) &&
    record &&
    !REVISED_NAME_RE.test(record.nameSlug);
  if (!revision) return context.chunkRuns();
  const { words } = context.readDocument(item.repo_path);
  return buildWordRunSet([words], CHUNK_WORDS);
}

/**
 * A name match proves that an entry exists, not that its text is complete. It
 * is `partial` when rules text of the item is in no content file.
 * Casting traditions are structured data, so their wording is not judged.
 */
export function checkNameMatches(page, context) {
  if (page.category === "traditions") return;
  const matched = (page.items ?? []).filter(
    (item) => item.status === "ported" && !item.evidence && item.repo_path,
  );
  if (matched.length === 0) return;
  const parsed = parseSourcePage(context.readSource(page.file));
  for (const item of matched) {
    const blocks = findSourceBlocks(parsed, item);
    const name = String(item.name ?? item.id);
    const runs = provingRuns(item, context);
    const own = context.readDocument(item.repo_path);
    if (!losesRulesText(blocks, name, runs, own)) continue;
    keepNameMatch(item);
    item.status = "partial";
    item.evidence = TEXT_EVIDENCE;
  }
}

/** Alternate book versions on a page whose text is not in the page's files. */
export function missingAlternateVersions(page, repoPaths, context) {
  const versions = alternateVersionBlocks(context.readSource(page.file));
  if (versions.length === 0) return [];
  const docs = pageDocuments(page, repoPaths, context);
  return versions
    .map(({ tab, lines }) => ({
      tab,
      coverage: paragraphTextCoverage(lines, docs),
    }))
    .filter((version) => version.coverage < PRESENT_COVERAGE);
}
