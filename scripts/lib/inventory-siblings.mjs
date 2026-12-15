/**
 * Multi-edition / reprint sibling resolution, inline Wikidot tab slicing,
 * and missing sub-item / page-root discovery for inventory reconciliation.
 */
import {
  findSourceBlocks,
  normalizeText,
  parseSourcePage,
} from "./inventory-evidence.mjs";
import { slugifyArchiveId } from "./wikidot-archive.mjs";

const TAB_OPEN_RE = /^\s*\[\[tab\s+([^\]]+)\]\](.*)$/i;
const TAB_CLOSE_RE = /^\s*\[\[\/tab\]\]\s*$/i;
const INCLUDE_ONLY_RE = /^\s*\[\[include\b[^\]]*\]\]\s*$/i;
const GLEAM_BOOK = "arcforge-campaign-setting-gleam-of-eternity";
const USOP_BOOK = "ultimate-spheres-of-power";
const ORIGINAL_CORE_BOOKS = new Set([
  "spheres-of-power",
  "the-wraith",
  "spheres-of-power-expanded-options",
  "geomancers-handbook",
]);

function isOriginalNatureBook(bookSlug, bookEditions) {
  return (
    ORIGINAL_CORE_BOOKS.has(bookSlug) ||
    bookSlug.startsWith("spheres-apocrypha-nature-") ||
    bookEditions?.get(bookSlug) === "original"
  );
}
const PAGE_ROOT_TYPES = new Set(["article", "sphere", "class", "archetype"]);
const PARENT_SCOPED_CATEGORIES = new Set([
  "class",
  "prestige-class",
  "archetype",
  "class-subpage",
  "class-options",
]);
const PARENT_OWNED_TYPES = new Set([
  "class-feature",
  "class-trait",
  "archetype-feature",
]);

function hasInlineBody(lines) {
  return lines.some((line) => {
    const t = line.trim();
    return t !== "" && !INCLUDE_ONLY_RE.test(t);
  });
}

function flushTabSlice(slices, tab, buf) {
  if (!tab || !hasInlineBody(buf)) return;
  const prev = slices.get(tab);
  slices.set(tab, prev ? `${prev}\n${buf.join("\n")}` : buf.join("\n"));
}

/** Extract inline `[[tab Name]]...[[/tab]]` bodies, ignoring `[[include]]`-only tabs. */
export function extractTabSlices(sourceRaw) {
  const slices = new Map();
  let currentTab = null;
  let buf = [];
  for (const line of String(sourceRaw ?? "").split(/\r?\n/)) {
    const openMatch = line.match(TAB_OPEN_RE);
    if (openMatch) {
      currentTab = openMatch[1].trim();
      const tail = openMatch[2].trim();
      buf = tail ? [tail] : [];
      continue;
    }
    if (!TAB_CLOSE_RE.test(line)) {
      if (currentTab) buf.push(line);
      continue;
    }
    flushTabSlice(slices, currentTab, buf);
    currentTab = null;
    buf = [];
  }
  return slices;
}

const BOOK_TO_TAB_ALIASES = new Map([
  [USOP_BOOK, ["Ultimate"]],
  [GLEAM_BOOK, ["Gleam of Eternity"]],
  ["arcforge-players-compendium", ["Players Compendium"]],
  ["arcforge-campaign-setting-spheres-of-influence", ["Spheres of Influence"]],
  [
    "diamond-polished-spheres-dark-sphere",
    ["Polished Dark", "Diamond-Polished"],
  ],
]);

function isOriginalBook(bookSlug) {
  return (
    !bookSlug.startsWith("diamond-polished-") &&
    bookSlug !== USOP_BOOK &&
    bookSlug !== GLEAM_BOOK
  );
}

function findMatchingBookTab(bookSlug, availableTabs) {
  const noThe = bookSlug.replace(/^the-/, "");
  for (const tab of availableTabs) {
    const slug = slugifyArchiveId(tab);
    if (slug === bookSlug || slug === noThe) return tab;
  }
  return null;
}

function matchTabAlias(bookSlug, availableTabs) {
  const aliases = BOOK_TO_TAB_ALIASES.get(bookSlug) ?? [];
  const direct = aliases.find((a) => availableTabs.has(a));
  if (direct) return direct;
  if (
    bookSlug.startsWith("diamond-polished-") &&
    availableTabs.has("Diamond-Polished")
  ) {
    return "Diamond-Polished";
  }
  return null;
}

/** Match a content `bookSlug` to an inline tab name on the page, if one exists. */
function tabForBookSlug(bookSlug, availableTabs) {
  if (!availableTabs?.size) return null;
  const hit =
    matchTabAlias(bookSlug, availableTabs) ??
    findMatchingBookTab(bookSlug, availableTabs);
  if (hit) return hit;
  return isOriginalBook(bookSlug) && availableTabs.has("Original")
    ? "Original"
    : null;
}

function isOldCompanionBookAllowed(rec, inlineTabs, bookEditions) {
  const { bookSlug } = rec;
  if (tabForBookSlug(bookSlug, inlineTabs)) return true;
  return (
    rec.edition !== "original" && !isOriginalNatureBook(bookSlug, bookEditions)
  );
}

function isCompanionEditionCompatible(
  rec,
  page,
  inlineTabs,
  ctx,
  bookEditions,
) {
  const { bookSlug } = rec;
  if (bookSlug === GLEAM_BOOK) return inlineTabs.has("Gleam of Eternity");
  if (page.slug.startsWith("old-") && ctx.hasCanonicalCompanion) {
    return bookSlug !== USOP_BOOK && bookSlug !== "spheres-of-origin";
  }
  if (
    !page.slug.startsWith("old-") &&
    ctx.hasOldCompanion &&
    !inlineTabs.has("Original")
  ) {
    return isOldCompanionBookAllowed(rec, inlineTabs, bookEditions);
  }
  return true;
}

function isCompatibleSiblingBook(rec, page, inlineTabs, ctx, bookEditions) {
  const { bookSlug } = rec;
  const tab = tabForBookSlug(bookSlug, inlineTabs);
  if (
    page.slug.startsWith("polished-") ||
    bookSlug.startsWith("diamond-polished-")
  ) {
    return (
      (page.slug.startsWith("polished-") &&
        bookSlug.startsWith("diamond-polished-")) ||
      Boolean(tab)
    );
  }
  return isCompanionEditionCompatible(rec, page, inlineTabs, ctx, bookEditions);
}

function gleamCandidatesForItem(page, item, index, helpers) {
  const base = page.slug.replace(/^(?:old|polished)-/, "");
  const owner = `${base}-gleam-of-eternity`;
  const idKeys = [
    ...(helpers.isRootItem(page, item) ? [owner] : []),
    `${owner}-${item.id}`,
    `${item.id}-gleam-of-eternity`,
  ];
  const byId = idKeys.flatMap(
    (cand) => index.byBookId.get(`${GLEAM_BOOK}:${cand}`) ?? [],
  );
  const nameKey = slugifyArchiveId(item.name ?? item.id);
  const byName = [nameKey, `${nameKey}-gleam-of-eternity`].flatMap((cand) =>
    (index.byName.get(cand) ?? []).filter((rec) => rec.bookSlug === GLEAM_BOOK),
  );
  return [...byId, ...byName];
}

function itemExistsInTab(tab, tabSlices, tabCache, page, item, helpers) {
  if (!tab || !tabSlices?.has(tab)) return true;
  if (helpers.isRootItem(page, item)) return true;
  if (!tabCache.has(tab))
    tabCache.set(tab, parseSourcePage(tabSlices.get(tab)));
  return findSourceBlocks(tabCache.get(tab), item).length > 0;
}

function isSameBookArticleUpgrade(rec, primaryRec) {
  return primaryRec.type === "article" && rec.type !== "article";
}

function isDisallowedCrossKindSibling(rec, primaryRec, page) {
  const baseSlug = page.slug.replace(/^(?:old|polished)-/, "");
  if (primaryRec.type === "article") {
    if (rec.type !== "article") return page.category === "rules";
    return rec.id !== primaryRec.id && rec.id !== baseSlug;
  }
  return (
    (primaryRec.type === "sphere" || page.category === "sphere") &&
    rec.type === "article" &&
    rec.id !== baseSlug
  );
}

function isOriginalPrimaryForItem(primaryRec, item, helpers) {
  if (helpers.bookEditions?.get(primaryRec.bookSlug) !== "original") {
    return false;
  }
  return (
    helpers.preferredBook?.(item) === primaryRec.bookSlug ||
    String(item?.source_book ?? "") === "Spheres of Power"
  );
}

function hasCrossCategoryConflict(rec, primaryRec) {
  return Boolean(
    primaryRec.category && rec.category && primaryRec.category !== rec.category,
  );
}

function isDisallowedFeatSibling(rec, primaryRec, item, helpers, inlineTabs) {
  if (primaryRec.type !== "feat" || rec.type !== "feat") return false;
  if (hasCrossCategoryConflict(rec, primaryRec)) return true;
  if (rec.id === item.id || tabForBookSlug(rec.bookSlug, inlineTabs)) {
    return false;
  }
  const ed = helpers.bookEditions
    ? helpers.bookEditions.get(rec.bookSlug)
    : null;
  const pref = helpers.preferredBook ? helpers.preferredBook(item) : undefined;
  return ed === "original" && pref === primaryRec.bookSlug;
}

function isDisallowedUsopSibling(rec, primaryRec, item, helpers, inlineTabs) {
  if (inlineTabs.has("Ultimate") || rec.bookSlug !== USOP_BOOK) return false;
  if (isOriginalPrimaryForItem(primaryRec, item, helpers)) return true;
  return (
    primaryRec.bookSlug === "spheres-of-power-wiki" &&
    Boolean(helpers.ultimateOwnedPaths?.has(rec.relRepo))
  );
}

function isDisallowedFeatOrEditionSibling(
  rec,
  primaryRec,
  item,
  helpers,
  companionFlags,
  inlineTabs,
) {
  if (isDisallowedFeatSibling(rec, primaryRec, item, helpers, inlineTabs)) {
    return true;
  }
  if (
    companionFlags?.hasCanonicalCompanion &&
    helpers.canonicalOwnedPaths?.has(rec.relRepo)
  ) {
    return true;
  }
  return isDisallowedUsopSibling(rec, primaryRec, item, helpers, inlineTabs);
}

function canUseSiblingCandidate({
  rec,
  primaryRec,
  page,
  item,
  helpers,
  inlineTabs,
  tabSlices,
  tabCache,
  companionFlags,
  claimedByOther,
}) {
  if (rec.relRepo === item.repo_path) return false;
  if (rec.system === "pf1e" && page.system !== "pf1e") return false;
  if (claimedByOther.has(rec.relRepo)) return false;
  if (isDisallowedCrossKindSibling(rec, primaryRec, page)) return false;
  if (
    isDisallowedFeatOrEditionSibling(
      rec,
      primaryRec,
      item,
      helpers,
      companionFlags,
      inlineTabs,
    )
  ) {
    return false;
  }
  if (
    rec.bookSlug === primaryRec.bookSlug &&
    !isSameBookArticleUpgrade(rec, primaryRec)
  ) {
    return false;
  }
  const tab = tabForBookSlug(rec.bookSlug, inlineTabs);
  return itemExistsInTab(tab, tabSlices, tabCache, page, item, helpers);
}

function dedupeSiblingsByBook(
  candidates,
  primaryRec,
  page,
  item,
  helpers,
  tabSlices,
  tabCache,
  companionFlags,
  claimedByOther = new Set(),
) {
  const inlineTabs = new Set(tabSlices.keys());
  const byBucket = new Map();
  for (const rec of candidates) {
    const ok = canUseSiblingCandidate({
      rec,
      primaryRec,
      page,
      item,
      helpers,
      inlineTabs,
      tabSlices,
      tabCache,
      companionFlags,
      claimedByOther,
    });
    if (!ok) continue;
    const bucket =
      rec.bookSlug === primaryRec.bookSlug
        ? `${rec.bookSlug}:${rec.type}`
        : rec.bookSlug;
    const prev = byBucket.get(bucket);
    if (
      !prev ||
      helpers.scoreRecord(rec, page, item) >
        helpers.scoreRecord(prev, page, item)
    ) {
      byBucket.set(bucket, rec);
    }
  }
  return [...byBucket.values()]
    .sort((a, b) => a.relRepo.localeCompare(b.relRepo))
    .map((rec) => {
      const tab = tabForBookSlug(rec.bookSlug, inlineTabs);
      return tab ? { repo_path: rec.relRepo, tab } : { repo_path: rec.relRepo };
    });
}

function collectCandidateRecordsForItem(
  page,
  item,
  index,
  inlineTabs,
  helpers,
) {
  const recs = [...helpers.collectItemMatches(page, item, index)];
  if (inlineTabs.has("Gleam of Eternity")) {
    recs.push(...gleamCandidatesForItem(page, item, index, helpers));
  }
  if (helpers.isRootItem(page, item)) {
    for (const relRepo of helpers.findPageMatches(page, index)) {
      const rec = index.byRelRepo.get(relRepo);
      if (rec) recs.push(rec);
    }
  }
  return recs;
}

/** Populate `item.sibling_paths` with valid multi-edition/reprint sibling matches. */
export function populatePageSiblings(
  page,
  index,
  tabSlices,
  companionFlags,
  helpers,
) {
  const inlineTabs = new Set(tabSlices.keys());
  const tabCache = new Map();
  for (const item of page.items ?? []) {
    if (item.status === "out-of-scope" || !item.repo_path) continue;
    const primaryRec = index.byRelRepo.get(item.repo_path);
    if (!primaryRec) continue;
    const claimedByOther = new Set(
      (page.items ?? [])
        .filter(
          (other) =>
            other !== item &&
            (other.id !== item.id || primaryRec.type === "feat") &&
            other.repo_path,
        )
        .map((other) => other.repo_path),
    );
    const rawCandidates = collectCandidateRecordsForItem(
      page,
      item,
      index,
      inlineTabs,
      helpers,
    );
    const compatible = rawCandidates.filter(
      (rec) =>
        isCompatibleSiblingBook(
          rec,
          page,
          inlineTabs,
          companionFlags,
          helpers.bookEditions,
        ) && helpers.isValidRecord(rec, page, item),
    );
    const siblings = dedupeSiblingsByBook(
      compatible,
      primaryRec,
      page,
      item,
      helpers,
      tabSlices,
      tabCache,
      companionFlags,
      claimedByOther,
    );
    if (siblings.length > 0) item.sibling_paths = siblings;
  }
}

function collectCoveredPaths(page) {
  const covered = new Set();
  for (const item of page.items ?? []) {
    if (item.repo_path) covered.add(item.repo_path);
    for (const sib of item.sibling_paths ?? []) {
      if (sib.repo_path) covered.add(sib.repo_path);
    }
  }
  return covered;
}

function ownerPrefixSet(page, inlineTabs) {
  const base = page.slug
    .replace(/^(?:old|polished)-/, "")
    .replace(/-class$/, "");
  const owners = new Set([page.slug, base, `${base}-alternate-class-features`]);
  if (inlineTabs.has("Gleam of Eternity"))
    owners.add(`${base}-gleam-of-eternity`);
  return owners;
}

function isOwnedCandidateRecord(rec, page, owners, helpers) {
  if (PARENT_SCOPED_CATEGORIES.has(page.category)) {
    if (!PARENT_OWNED_TYPES.has(rec.type)) return false;
    const owner = rec.archetypeId ?? rec.className;
    return Boolean(owner && owners.has(owner));
  }
  if (page.category === "sphere") {
    const sphereSlug = helpers.canonicalSphereSlug(page);
    return (
      rec.sphere === sphereSlug &&
      ["talent", "drawback", "boon", "sphere"].includes(rec.type)
    );
  }
  if (page.category === "feats") {
    return rec.type === "feat" && helpers.matchesFeatCategory(rec, page);
  }
  return false;
}

function isCompatiblePageRootType(recType, category) {
  if (recType === "prestige-class" && category === "class") return true;
  return recType === category;
}

function addNonUsopItemKeys(keys, item, baseSlug) {
  if (item.id) {
    keys.add(item.id);
    keys.add(`${baseSlug}-${item.id}`);
  }
  const nameSlug = slugifyArchiveId(item.name ?? "");
  if (nameSlug) {
    keys.add(nameSlug);
    keys.add(`${baseSlug}-${nameSlug}`);
  }
}

function buildExistingNonUsopKeys(page) {
  const baseSlug = String(page.slug ?? "").replace(/^(?:old|polished)-/, "");
  const usopPrefix = `src/content/${USOP_BOOK}/`;
  const keys = new Set();
  for (const item of page.items ?? []) {
    if (item.status === "out-of-scope" || !item.repo_path) continue;
    if (!item.repo_path.startsWith(usopPrefix)) {
      addNonUsopItemKeys(keys, item, baseSlug);
    }
  }
  return keys;
}

function isDuplicateRejectedUsop(rec, inlineTabs, existingKeys) {
  if (inlineTabs.has("Ultimate") || rec.bookSlug !== USOP_BOOK) return false;
  return existingKeys.has(rec.id) || existingKeys.has(rec.nameSlug);
}

function isDiscoverableRecord(
  rec,
  page,
  covered,
  inlineTabs,
  companionFlags,
  helpers,
  existingKeys,
) {
  if (!rec || rec.system === "pf1e" || covered.has(rec.relRepo)) return false;
  if (isDuplicateRejectedUsop(rec, inlineTabs, existingKeys)) return false;
  if (
    !isCompatibleSiblingBook(
      rec,
      page,
      inlineTabs,
      companionFlags,
      helpers.bookEditions,
    )
  ) {
    return false;
  }
  return helpers.isValidRecord(rec, page, null);
}

function collectUnreferencedOwnedRecords(
  page,
  index,
  covered,
  inlineTabs,
  companionFlags,
  helpers,
) {
  const owners = ownerPrefixSet(page, inlineTabs);
  const existingKeys = buildExistingNonUsopKeys(page);
  const ownedHits = [...index.byRelRepo.values()].filter(
    (rec) =>
      isDiscoverableRecord(
        rec,
        page,
        covered,
        inlineTabs,
        companionFlags,
        helpers,
        existingKeys,
      ) && isOwnedCandidateRecord(rec, page, owners, helpers),
  );
  const pageRootHits = (page.repo_paths ?? [])
    .map((relRepo) => index.byRelRepo.get(relRepo))
    .filter(
      (rec) =>
        rec &&
        PAGE_ROOT_TYPES.has(rec.type) &&
        isCompatiblePageRootType(rec.type, page.category) &&
        isDiscoverableRecord(
          rec,
          page,
          covered,
          inlineTabs,
          companionFlags,
          helpers,
          existingKeys,
        ),
    );
  return [...ownedHits, ...pageRootHits];
}

function parsedTabForRecord(rec, parsedSource, tabSlices, tabCache) {
  const tab = tabForBookSlug(rec.bookSlug, new Set(tabSlices.keys()));
  if (!tab) return { tab: null, parsed: parsedSource };
  if (!tabCache.has(tab)) {
    tabCache.set(tab, parseSourcePage(tabSlices.get(tab)));
  }
  return { tab, parsed: tabCache.get(tab) };
}

function hasArchivePreamble(parsed) {
  for (const line of parsed?.lines ?? []) {
    const t = line.trim();
    if (
      !t ||
      /^(?:title|parent):/i.test(t) ||
      /^\[\[/.test(t) ||
      /^-{4,}$/.test(t)
    ) {
      continue;
    }
    return !/^\+{1,6}\*?\s/.test(t);
  }
  return false;
}

function hasPageRootDiscoveryEvidence(rec, page, parsed) {
  if (!PAGE_ROOT_TYPES.has(rec.type)) return false;
  const hasItems = (page.items ?? []).length > 0;
  if (rec.type === "article" && hasItems && !hasArchivePreamble(parsed)) {
    return false;
  }
  const base = page.slug.replace(/^(?:old|polished)-/, "");
  return rec.id === page.slug || rec.id === base || !hasItems;
}

function blockMatchesDiscoveryName(b, rec, page, suffixNorm) {
  if (rec.type === "talent" && page.category === "sphere") {
    if (b.listItem || b.anchorKind === "bullet") return false;
  }
  if (!suffixNorm) return true;
  return b.title.includes(suffixNorm) || b.words.includes(suffixNorm);
}

function hasSourceEvidenceForRecord(rec, page, parsed) {
  if (rec.type === "article" && rec.hasBody === false) return false;
  const names = [rec.name, rec.name.replace(/\s+Trope$/i, "")].filter(Boolean);
  if (rec.nameSlug === "weapon-and-armor-proficiencies") {
    names.push("Proficiencies");
  }
  const matchedBlock = names.some((name) => {
    const colonSuffix = name.match(/^.+?:\s+(.+)$/)?.[1];
    const suffixNorm = colonSuffix ? normalizeText(colonSuffix) : null;
    const blocks = findSourceBlocks(parsed, { id: rec.id, name });
    return blocks.some((b) =>
      blockMatchesDiscoveryName(b, rec, page, suffixNorm),
    );
  });
  return matchedBlock || hasPageRootDiscoveryEvidence(rec, page, parsed);
}

function groupDiscoveryKey(rec, page) {
  const base = page.slug.replace(/^(?:old|polished)-/, "");
  const cleanId = rec.id
    .replace(new RegExp(`^${base}-gleam-of-eternity-`), "")
    .replace(new RegExp(`^${base}-`), "");
  return `${rec.type}:${cleanId || rec.nameSlug}`;
}

function pickPrimaryDiscovery(group, page, helpers) {
  const rankFn = helpers.editionRankRecord
    ? (rec) => helpers.editionRankRecord(rec, page.slug, helpers.bookEditions)
    : (rec) =>
        helpers.editionRank(rec.bookSlug, page.slug, helpers.bookEditions);
  const sorted = [...group].sort(
    (a, b) => rankFn(a) - rankFn(b) || a.relRepo.localeCompare(b.relRepo),
  );
  return sorted;
}

/**
 * Discover live `.md` files owned by `page` (e.g. troubadour quirks, missing
 * class traits, Gleam-only features, page-level articles) that were omitted
 * from initial item extraction.
 */
export function discoverMissingPageItems(
  page,
  index,
  parsedSource,
  tabSlices,
  companionFlags,
  helpers,
) {
  const covered = collectCoveredPaths(page);
  const inlineTabs = new Set(tabSlices.keys());
  const candidates = collectUnreferencedOwnedRecords(
    page,
    index,
    covered,
    inlineTabs,
    companionFlags,
    helpers,
  );
  if (candidates.length === 0) return [];

  const groups = new Map();
  const tabCache = new Map();
  for (const rec of candidates) {
    const { parsed } = parsedTabForRecord(
      rec,
      parsedSource,
      tabSlices,
      tabCache,
    );
    if (!hasSourceEvidenceForRecord(rec, page, parsed)) continue;
    const key = groupDiscoveryKey(rec, page);
    const list = groups.get(key) ?? [];
    list.push(rec);
    groups.set(key, list);
  }

  const discovered = [];
  for (const group of groups.values()) {
    const ordered = pickPrimaryDiscovery(group, page, helpers);
    const primary = ordered[0];
    const primaryTab = tabForBookSlug(primary.bookSlug, inlineTabs);
    const siblings = ordered
      .slice(1)
      .filter((r) => r.bookSlug !== primary.bookSlug)
      .map((r) => {
        const t = tabForBookSlug(r.bookSlug, inlineTabs);
        return t ? { repo_path: r.relRepo, tab: t } : { repo_path: r.relRepo };
      });
    discovered.push({
      id: primary.id,
      name: primary.name,
      kind: primary.type,
      section: "Discovered",
      status: "ported",
      repo_path: primary.relRepo,
      discovered: true,
      ...(primaryTab ? { tab: primaryTab } : {}),
      ...(siblings.length > 0 ? { sibling_paths: siblings } : {}),
    });
  }
  return discovered.sort((a, b) => a.id.localeCompare(b.id));
}
