#!/usr/bin/env node
/**
 * Deterministic reconciler for `docs/wikidot-inventory.json` and `docs/wikidot-inventory.md`.
 * Scans `src/content/`, reconciles every in-scope archive page and item against actual
 * Markdown files with system and parent-owner context checks, validates inherited paths
 * against disk, recomputes summary rollups and actionable queues, and regenerates
 * `docs/wikidot-inventory.md` with parked roadmap documentation (#169/#170).
 *
 * Usage:
 *   bun scripts/reconcile-wikidot-inventory.mjs [--dry-run | --write]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import {
  inferFromPath,
  STAGED_SYSTEMS,
} from "../sites/spheres/src/spheres/lib/inferFromPath.ts";
import { SPHERES_ROUTABLE_SYSTEMS } from "../sites/spheres/src/spheres/wikiPlugins.ts";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";
import {
  applySourceEvidence,
  checkNameMatches,
  createEvidenceContext,
  missingAlternateVersions,
  ownerSlugs,
  pageEditionGaps,
  pageTextGaps,
} from "./lib/inventory-context.mjs";
import { markOtherEditions } from "./lib/inventory-editions.mjs";
import { parseSourcePage } from "./lib/inventory-evidence.mjs";
import {
  seedMissingArchivePages,
  seedMissingCanonicalPages,
  seedMissingOldPages,
} from "./lib/inventory-old-pages.mjs";
import { renderGapSections } from "./lib/inventory-report.mjs";
import {
  discoverMissingPageItems,
  extractTabSlices,
  populatePageSiblings,
} from "./lib/inventory-siblings.mjs";
import { resolveValidatedPartials } from "./lib/inventory-validate-partials.mjs";
import { slugifyArchiveId } from "./lib/wikidot-archive.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CONTENT_DIR = path.join(REPO_ROOT, "sites/spheres/src/content");
const INVENTORY_JSON_PATH = path.join(REPO_ROOT, "docs/wikidot-inventory.json");
const INVENTORY_MD_PATH = path.join(REPO_ROOT, "docs/wikidot-inventory.md");

const DEFAULT_ARCHIVE_DIR = path.resolve(
  REPO_ROOT,
  "../spheresofpower-wikidot-archive/pages",
);
const OUT_OF_SCOPE_PRESCAN_SHARD = "out_of_scope_prescan";
const LIVE_SYSTEMS = new Set([...SPHERES_ROUTABLE_SYSTEMS, "pf1e"]);
const EXACT_OWNED_TYPES = new Set(["archetype", "class", "sphere"]);

const CITATION_TITLES = {
  "TS:WAT": "Treasures of the Spheres: Weapons and Tools",
  "SB:A": "Spheres Bestiary: Aberrations",
  "SB:F&F": "Spheres Bestiary: Fey and Feyfolk",
  "SB:FotC": "Spheres Bestiary: Fiends of the Cosmos",
  "SB:MBaCE": "Spheres Bestiary: Magical Beasts and Climactic Encounters",
  "SB:UatIF": "Spheres Bestiary: Undead and the Immortal Forlorn",
};

const ARTICLE_SLUG_ALIASES = new Map([
  ["how-to-build-a-spherecaster", ["how-to-build-spherecaster"]],
  ["how-to-build-a-practitioner", ["how-to-build-practitioner"]],
  ["how-to-build-a-champion", ["how-to-build-champion"]],
  ["practitioner-fcb-s", ["practitioner-fcbs"]],
  ["champion-fcbs", ["champion-fcbs"]],
  ["magical-items", ["magical-items", "magic-items"]],
  ["implements", ["implements"]],
  ["spell-engines", ["spell-engines"]],
  ["weapons", ["weapons", "weapons-part-1", "weapons-part-2"]],
  [
    "sphere-templates",
    ["sphere-templates", "sphere-templates-part-2", "templates-part-1"],
  ],
  ["sphere-bestiary", ["sphere-bestiary", "sphere-bestiary-part-2"]],
  [
    "practitioner-bestiary",
    ["practitioner-bestiary", "practitioner-bestiary-part-2"],
  ],
  ["airship-rules", ["airship-rules", "airship-rules-part-2"]],
  ["origins", ["origins", "origins-part-1", "origins-part-2"]],
  [
    "mythic-spheres",
    ["mythic-spheres", "mythic-spheres-part-1", "mythic-spheres-part-2"],
  ],
  [
    "mythic-spheres-2",
    ["mythic-spheres-2", "mythic-spheres-2-part-2", "mythic-spheres-2-part-3"],
  ],
  ["wild-magic", ["wild-magic"]],
  ["using-tinker", ["using-tinker-sphere"]],
  ["tinker-packages", ["tinker-packages"]],
  ["mastering-gizmos", ["mastering-gizmos"]],
  ["ai-and-mechanoids", ["ai-and-mechanoids"]],
]);

const PILOT_BOOK_ROOT =
  "src/content/arcforge-campaign-setting-spheres-left-behind";

const PILOT_EXPLICIT_ITEM_PATHS = new Map([
  ["pilot", `${PILOT_BOOK_ROOT}/might/spheres/pilot/pilot.md`],
  [
    "the-disrupted-condition",
    `${PILOT_BOOK_ROOT}/might/spheres/pilot/talents/adept-pilot.md`,
  ],
  [
    "vehicle-rules-to-use",
    `${PILOT_BOOK_ROOT}/might/spheres/pilot/talents/adept-pilot.md`,
  ],
  [
    "cruise-control",
    `${PILOT_BOOK_ROOT}/might/spheres/pilot/talents/cruise-control-pilot.md`,
  ],
  [
    "moving-target",
    `${PILOT_BOOK_ROOT}/might/spheres/pilot/talents/moving-target-pilot.md`,
  ],
  [
    "pilot-s-savvy",
    `${PILOT_BOOK_ROOT}/might/spheres/pilot/talents/pilots-savvy.md`,
  ],
  [
    "personal-starship-scale",
    `${PILOT_BOOK_ROOT}/might/spheres/pilot/talents/personal-starship.md`,
  ],
  [
    "conscript-specialization-pilot",
    `${PILOT_BOOK_ROOT}/might/class-traits/conscript/conscript-sphere-specialization-pilot.md`,
  ],
  [
    "companion-vessel-ex",
    `${PILOT_BOOK_ROOT}/might/class-traits/conscript/conscript-sphere-specialization-pilot.md`,
  ],
  [
    "enhanced-piloting-ex",
    `${PILOT_BOOK_ROOT}/might/class-traits/conscript/conscript-sphere-specialization-pilot.md`,
  ],
  [
    "master-pilot",
    `${PILOT_BOOK_ROOT}/might/class-traits/conscript/conscript-sphere-specialization-pilot.md`,
  ],
  [
    "prodigy-integrated-techniques-pilot",
    `${PILOT_BOOK_ROOT}/champions/class-traits/prodigy/prodigy-integrated-techniques-pilot.md`,
  ],
  [
    "daring-maneuver-link",
    `${PILOT_BOOK_ROOT}/champions/class-traits/prodigy/prodigy-integrated-techniques-pilot.md`,
  ],
  [
    "into-the-fray-opener",
    `${PILOT_BOOK_ROOT}/champions/class-traits/prodigy/prodigy-integrated-techniques-pilot.md`,
  ],
  ["cyborg-pilot", `${PILOT_BOOK_ROOT}/might/spheres/pilot/pilot.md`],
  ["sealed-in-the-machine", `${PILOT_BOOK_ROOT}/might/spheres/pilot/pilot.md`],
  ["untrained-pilot", `${PILOT_BOOK_ROOT}/might/spheres/pilot/pilot.md`],
  [
    "supernatural-pilot-bond",
    `${PILOT_BOOK_ROOT}/might/feats/practitioner/supernatural-pilot-bond.md`,
  ],
]);

const GUIDE_MULTI_PATHS = new Map([
  [
    "using-spheres-of-power",
    [
      "src/content/ultimate-spheres-of-power/power/articles/using-spheres-of-power.md",
      "src/content/spheres-of-power/power/articles/using-spheres-of-power.md",
    ],
  ],
  [
    "how-to-build-a-spherecaster",
    [
      "src/content/ultimate-spheres-of-power/power/articles/how-to-build-spherecaster.md",
      "src/content/spheres-of-power/power/articles/how-to-build-spherecaster.md",
    ],
  ],
]);

const ENTRY_TYPES_BY_KIND = {
  sphere: ["sphere"],
  variant: ["sphere"],
  "sphere-package": ["talent", "sphere"],
  talent: ["talent", "drawback", "class-trait"],
  "advanced-talent": ["talent"],
  "legendary-talent": ["talent"],
  feat: ["feat"],
  class: ["class"],
  "prestige-class": ["class"],
  "class-feature": ["class-feature", "class-trait"],
  "class-trait": ["class-trait", "class-feature"],
  archetype: ["archetype"],
  "archetype-feature": ["archetype-feature"],
  drawback: ["drawback"],
  boon: ["boon"],
  tradition: ["tradition"],
  item: ["magic-item", "article"],
  "magic-item": ["magic-item"],
  // Article-only kinds must never false-match standalone talents or feats.
  template: ["article"],
  creature: ["article"],
  race: ["article"],
  fcb: ["article"],
  oath: ["article"],
  technique: ["article"],
  trait: ["article"],
  virtue: ["article"],
  rule: ["article", "sphere"],
  option: [
    "archetype",
    "class",
    "class-trait",
    "archetype-feature",
    "class-feature",
    "feat",
    "talent",
    "article",
  ],
  other: [
    "feat",
    "talent",
    "drawback",
    "tradition",
    "archetype",
    "archetype-feature",
    "class-trait",
    "magic-item",
    "article",
  ],
};

const ARTICLE_ONLY_KINDS = new Set([
  "template",
  "creature",
  "race",
  "fcb",
  "oath",
  "technique",
  "trait",
  "virtue",
]);

const DEFAULT_ENTRY_TYPES = [
  "talent",
  "feat",
  "article",
  "class-trait",
  "archetype-feature",
  "magic-item",
];

const ARTICLE_FIRST_CATEGORIES = new Set([
  "rules",
  "guide",
  "fcb",
  "bestiary",
  "templates",
  "class-options",
]);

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

const FIXED_PAGE_NOTES = new Map([
  [
    "pilot",
    "Ported in Phase 3 into arcforge-campaign-setting-spheres-left-behind/ with top Author's Note deprecation callout, 4 base abilities/packages, 27 basic talents (cruise-control-pilot & moving-target-pilot collision-safe IDs), 5 legendary talents, Conscript & Prodigy class traits, 3 drawbacks, and updated Supernatural Pilot Bond feat.",
  ],
  [
    "polished-dark",
    "Ported in Phase 2B into diamond-polished-spheres-dark-sphere/power/ (Polished Dark sphere at /power/dark/, 2 base abilities, 19 basic talents, 7 advanced talents, 9 sphere drawbacks, 17 feats, and Polished archetypes).",
  ],
  [
    "drs-feats",
    "Ported in Phase 2B: Defiant Magic at src/content/diamond-polished-spheres-dark-sphere/power/feats/general/defiant-magic.md.",
  ],
  [
    "using-spheres-of-power",
    "Ported in both Ultimate (ultimate-spheres-of-power) and Original (spheres-of-power) editions, paired via editionCounterparts.ts (Phase 1).",
  ],
  [
    "how-to-build-a-spherecaster",
    "Ported in both Ultimate (ultimate-spheres-of-power) and Original (spheres-of-power) editions, paired via editionCounterparts.ts (Phase 1).",
  ],
]);

/**
 * Book titles that the original extraction expanded wrongly from a citation key.
 * Each right-hand title is the one on the archive's `legal:start` page.
 */
const SOURCE_TITLE_FIXES = new Map(
  [
    ["The Secret Vault: Weapons and Treasures", "TS:WAT"],
    ["Treasures of the Spheres: Weapons And Tools", "TS:WAT"],
    ["Spheres Bestiary: Alienist", "SB:A"],
    ["Spheres Bestiary: Fey & Fiends", "SB:F&F"],
    ["Spheres Bestiary: Faces of the Congregation", "SB:FotC"],
    ["Spheres Bestiary: Masters, Beasts, and Cursed Empires", "SB:MBaCE"],
    ["Spheres Bestiary: Undeath and the Immortal Flesh", "SB:UatIF"],
    ["Spheres Bestiary: Under a Tin-Foil Sky / Bloodied", "SB:UatIF"],
  ].map(([wrong, key]) => [wrong, CITATION_TITLES[key]]),
);

function fixSourceTitle(title) {
  return SOURCE_TITLE_FIXES.get(title) ?? title;
}

function fixSourceTitles(page) {
  if (page.source_books) {
    page.source_books = [...new Set(page.source_books.map(fixSourceTitle))];
  }
  for (const item of page.items ?? []) {
    item.source_book = fixSourceTitle(item.source_book);
  }
}

// ─── Content Index Builder ────────────────────────────────────────────────────

function addToMultiMap(map, key, value) {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function stripBracketsAndParens(text) {
  return text.replace(/\s*\[[^\]]*\]/g, "").replace(/(?:\s*\([^)]*\))+$/, "");
}

function addHeadingVariants(headings, rawText) {
  const raw = rawText.trim();
  const fullSlug = slugifyArchiveId(raw.replace(/[*_`[\]()]/g, ""));
  if (fullSlug) headings.add(fullSlug);
  const stripped = stripBracketsAndParens(raw).replace(/[*_`[\]()]/g, "");
  const strippedSlug = slugifyArchiveId(stripped);
  if (strippedSlug) headings.add(strippedSlug);
}

function extractBodyHeadings(body) {
  const headings = new Set();
  for (const match of body.matchAll(/^#{2,6}\s+(.+)$/gm)) {
    addHeadingVariants(headings, match[1]);
  }
  for (const match of body.matchAll(
    /^(?:[-*+]\s+)?\*\*([^*\n]{2,80}?)(?:(?::\*\*|\*\*:)|\*\*\s*\([^)\n]+\)\s*:)/gm,
  )) {
    addHeadingVariants(headings, match[1]);
  }
  return [...headings];
}

function parseYamlSafe(rawYaml) {
  try {
    return parseYaml(rawYaml) ?? {};
  } catch {
    return null;
  }
}

function resolveRecordSystem(inferredSystem, fmSystem, bookSlug) {
  if (inferredSystem) return inferredSystem;
  if (fmSystem) return fmSystem;
  return bookSlug.startsWith("__") ? "built-in" : "neutral";
}

function extractRecordOwnership(fm, inferred) {
  return {
    className: fm.className ?? inferred.className ?? null,
    archetypeId: fm.archetypeId ?? inferred.archetypeId ?? null,
    category: fm.category ?? inferred.category ?? null,
    sphere: fm.sphere ?? inferred.sphere ?? null,
  };
}

function shouldExtractHeadings(type, ownership) {
  return (
    type === "article" ||
    type === "sphere" ||
    (type === "talent" && Boolean(ownership.sphere))
  );
}

function buildContentRecord(relFromContent, fm, body, filePath) {
  const parts = relFromContent.split("/");
  const bookSlug = parts[0];
  const inferred = inferFromPath(parts.slice(1).join("/"));
  const type = fm.type ?? inferred.type ?? "unknown";
  const id = fm.id ?? inferred.id ?? path.basename(filePath, ".md");
  const ownership = extractRecordOwnership(fm, inferred);
  const headings = shouldExtractHeadings(type, ownership)
    ? extractBodyHeadings(body)
    : [];
  return {
    relRepo: `src/content/${relFromContent}`,
    bookSlug,
    type,
    id,
    name: fm.name ? String(fm.name) : id,
    nameSlug: fm.name ? slugifyArchiveId(fm.name) : id,
    isPrestige: Boolean(fm.isPrestige),
    system: resolveRecordSystem(inferred.system, fm.system, bookSlug),
    edition: fm.edition ? String(fm.edition) : null,
    ...ownership,
    hasBody: body.trim().length > 0,
    headings,
    headingSet: new Set(headings),
  };
}

function parseContentFile(filePath, contentDir) {
  const raw = fs.readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  const fm = parseYamlSafe(match[1]);
  if (!fm) return null;
  const relFromContent = path
    .relative(contentDir, filePath)
    .replaceAll(path.sep, "/");
  return buildContentRecord(relFromContent, fm, match[2], filePath);
}

function createEmptyIndex(totalFiles) {
  return {
    totalFiles,
    liveBySystem: {},
    stagedBySystem: {},
    byRelRepo: new Map(),
    byTypeId: new Map(),
    byTypeName: new Map(),
    byName: new Map(),
    byBookId: new Map(),
    articlesById: new Map(),
    spheresById: new Map(),
    classesById: new Map(),
    archetypesById: new Map(),
    articleHeadings: new Map(),
    sphereHeadings: new Map(),
    sphereOwnedHeadings: new Map(),
    bookSlugs: new Set(),
    bookEditions: new Map(),
    existingPaths: new Set(),
  };
}

function loadBookEditions(contentDir) {
  const editions = new Map();
  if (!fs.existsSync(contentDir)) return editions;
  for (const dirent of fs.readdirSync(contentDir, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const bookFile = path.join(contentDir, dirent.name, "_book.yaml");
    if (!fs.existsSync(bookFile)) continue;
    const m = fs
      .readFileSync(bookFile, "utf8")
      .match(/^edition:\s*"?([a-z-]+)"?/im);
    if (m?.[1]) editions.set(dirent.name, m[1].toLowerCase());
  }
  return editions;
}

function registerSphereOwnedHeadings(index, sphereKey, rec) {
  for (const h of rec.headings) {
    addToMultiMap(index.sphereOwnedHeadings, `${sphereKey}:${h}`, rec);
  }
}

function registerTypedRecord(index, rec) {
  if (rec.type === "article") {
    addToMultiMap(index.articlesById, rec.id, rec);
    for (const h of rec.headings) addToMultiMap(index.articleHeadings, h, rec);
    return;
  }
  if (rec.type === "sphere") {
    addToMultiMap(index.spheresById, rec.id, rec);
    for (const h of rec.headings) addToMultiMap(index.sphereHeadings, h, rec);
    registerSphereOwnedHeadings(index, rec.id, rec);
    return;
  }
  if (rec.type === "talent" && rec.sphere) {
    registerSphereOwnedHeadings(index, rec.sphere, rec);
    return;
  }
  if (rec.type === "class") addToMultiMap(index.classesById, rec.id, rec);
  if (rec.type === "archetype")
    addToMultiMap(index.archetypesById, rec.id, rec);
}

function indexRecord(index, rec) {
  index.existingPaths.add(rec.relRepo);
  index.bookSlugs.add(rec.bookSlug);
  index.byRelRepo.set(rec.relRepo, rec);
  if (STAGED_SYSTEMS.has(rec.system)) {
    index.stagedBySystem[rec.system] =
      (index.stagedBySystem[rec.system] ?? 0) + 1;
    return;
  }
  index.liveBySystem[rec.system] = (index.liveBySystem[rec.system] ?? 0) + 1;
  addToMultiMap(index.byTypeId, `${rec.type}:${rec.id}`, rec);
  addToMultiMap(index.byTypeName, `${rec.type}:${rec.nameSlug}`, rec);
  addToMultiMap(index.byName, rec.nameSlug, rec);
  addToMultiMap(index.byBookId, `${rec.bookSlug}:${rec.id}`, rec);
  registerTypedRecord(index, rec);
}

/** Index every live and staged content entry under `src/content/`. */
export function buildContentIndex(contentDir = CONTENT_DIR) {
  const files = getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  });
  const index = createEmptyIndex(files.length);
  index.bookEditions = loadBookEditions(contentDir);
  for (const filePath of files) {
    const rec = parseContentFile(filePath, contentDir);
    if (rec) indexRecord(index, rec);
  }
  return index;
}

// ─── Context-Aware Matching Helpers ───────────────────────────────────────────

function canonicalSphereSlug(page) {
  if (page.category !== "sphere") return null;
  return page.slug
    .replace(/^(?:old|polished)-/, "")
    .replace(/(?:-sphere|-legendary-talents|-talents|-packages|-\d+)$/, "");
}

function expectedFeatCategory(page) {
  return page.category === "feats" ? page.slug.replace(/-feats$/, "") : null;
}

function matchesFeatCategory(rec, page) {
  if (page.category !== "feats" || rec.type !== "feat" || !rec.category) {
    return false;
  }
  return (
    rec.category === page.slug || rec.category === expectedFeatCategory(page)
  );
}

function matchesArchetypeVariant(archetypeId, owners) {
  if (!archetypeId) return false;
  return owners.some(
    (o) =>
      archetypeId === `${o}-alternate-class-features` ||
      archetypeId === `${o}-gleam-of-eternity`,
  );
}

function matchesDirectOwnerByCategory(rec, page, owners) {
  if (
    page.category !== "archetype" &&
    (rec.type === "class-feature" || rec.type === "class-trait") &&
    owners.includes(rec.className)
  ) {
    return true;
  }
  const isClassPage =
    page.category === "class" || page.category === "prestige-class";
  return !isClassPage && owners.includes(rec.archetypeId);
}

function hasExplicitOwnership(rec, page) {
  const owners = ownerSlugs(page.slug);
  if (matchesDirectOwnerByCategory(rec, page, owners)) return true;
  if (matchesArchetypeVariant(rec.archetypeId, owners)) return true;
  if (EXACT_OWNED_TYPES.has(rec.type) && owners.includes(rec.id)) return true;
  if (matchesFeatCategory(rec, page)) return true;
  return (
    PARENT_SCOPED_CATEGORIES.has(page.category) &&
    PARENT_OWNED_TYPES.has(rec.type) &&
    owners.some((o) => rec.id.startsWith(`${o}-`))
  );
}

function itemSectionSphere(item) {
  const sec = String(item?.section ?? "").trim();
  const sphereMatch = sec.match(/\b([A-Za-z][A-Za-z -]{2,30})\s+Sphere\b/i);
  if (sphereMatch) return slugifyArchiveId(sphereMatch[1]);
  const advMatch = sec.match(
    /^Advanced\s+([A-Za-z][A-Za-z -]{2,30})\s+Talents?\b/i,
  );
  return advMatch ? slugifyArchiveId(advMatch[1]) : null;
}

function isSourceBookAuthorizedFeat(rec, item) {
  if (rec.type !== "feat" || !item?.source_book) return false;
  const raw = String(item.source_book)
    .trim()
    .replace(/^\[https?:\/\/\S+\s+([^\]]+)\]$/, "$1");
  return slugifyArchiveId(raw) === rec.bookSlug;
}

function isCrossSystemChampionFeat(rec, item) {
  if (rec.type !== "feat" || rec.system !== "champions") return false;
  return (
    /\bfeats?\b/i.test(item.section ?? "") ||
    /\(champion\)/i.test(item.name ?? "")
  );
}

function isCrossSystemSphereItem(rec, item) {
  if (!item || !LIVE_SYSTEMS.has(rec.system)) return false;
  if (isCrossSystemChampionFeat(rec, item)) return true;
  if (isSourceBookAuthorizedFeat(rec, item)) return true;
  return (
    rec.type === "talent" &&
    Boolean(rec.sphere) &&
    itemSectionSphere(item) === rec.sphere
  );
}

function matchesSystemContext(rec, page, item = null) {
  if (!page.system || page.system === "multi" || page.system === "pf1e") {
    return LIVE_SYSTEMS.has(rec.system);
  }
  if (rec.system === page.system) return true;
  if (isCrossSystemSphereItem(rec, item)) return true;
  return LIVE_SYSTEMS.has(rec.system) && hasExplicitOwnership(rec, page);
}

function matchesSphereOwnership(rec, page, item = null) {
  if (!rec.sphere || rec.type === "feat") return true;
  const secSphere = itemSectionSphere(item);
  const sphereSlug = canonicalSphereSlug(page);
  if (!sphereSlug) return !secSphere || rec.sphere === secSphere;
  if (secSphere && secSphere === rec.sphere) return true;
  return rec.sphere === sphereSlug;
}

function ownerHaystack(page, item) {
  return [page.slug, item?.id, item?.name, item?.section]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function matchesNonClassParentOwned(rec, page, item) {
  const owner = rec.archetypeId ?? rec.className;
  if (!owner) return true;
  const haystack = ownerHaystack(page, item);
  const baseOwner = owner.replace(/-alternate-class-features$/, "");
  return (
    haystack.includes(baseOwner) ||
    haystack.includes(baseOwner.replaceAll("-", " "))
  );
}

function isBlockedNestedClassFeature(rec, page, item) {
  if (page.category !== "class" || rec.type !== "class-feature") return false;
  if (!String(item?.section ?? "").includes(" / ")) return false;
  return (page.items ?? []).some(
    (other) =>
      other !== item &&
      !String(other.section ?? "").includes(" / ") &&
      other.repo_path === rec.relRepo,
  );
}

function isClassOwnedArchetypeFeature(rec, page, owners, pageSlugs) {
  if (!rec.archetypeId) return owners.some((o) => rec.id.startsWith(`${o}-`));
  if (
    owners.some(
      (o) =>
        rec.archetypeId === `${o}-alternate-class-features` ||
        rec.archetypeId === `${o}-gleam-of-eternity`,
    )
  ) {
    return true;
  }
  if (!owners.includes(rec.archetypeId)) return false;
  return rec.system === page.system && !pageSlugs?.has(rec.archetypeId);
}

function matchesOwnerOrVariant(owner, owners) {
  return (
    owners.includes(owner) ||
    owners.some(
      (o) =>
        owner === `${o}-alternate-class-features` ||
        owner === `${o}-gleam-of-eternity`,
    )
  );
}

function matchesArchetypeOwnedRecord(rec, owners) {
  if (rec.type === "class-feature" || rec.type === "class-trait") {
    return Boolean(
      rec.archetypeId && matchesOwnerOrVariant(rec.archetypeId, owners),
    );
  }
  const owner = rec.archetypeId ?? rec.className;
  return owner
    ? matchesOwnerOrVariant(owner, owners)
    : owners.some((o) => rec.id.startsWith(`${o}-`));
}

function matchesClassOwnedRecord(rec, page, owners, pageSlugs) {
  if (rec.type === "archetype-feature") {
    return isClassOwnedArchetypeFeature(rec, page, owners, pageSlugs);
  }
  return rec.className
    ? owners.includes(rec.className)
    : owners.some((o) => rec.id.startsWith(`${o}-`));
}

function matchesParentOwnedRecord(rec, page, item, pageSlugs = null) {
  if (!PARENT_SCOPED_CATEGORIES.has(page.category)) {
    if (page.category === "class-options" || !item) return true;
    return matchesNonClassParentOwned(rec, page, item);
  }
  const owners = ownerSlugs(page.slug);
  if (page.category === "archetype") {
    return matchesArchetypeOwnedRecord(rec, owners);
  }
  if (page.category === "class" || page.category === "prestige-class") {
    return matchesClassOwnedRecord(rec, page, owners, pageSlugs);
  }
  const owner = rec.archetypeId ?? rec.className;
  if (owner) return matchesOwnerOrVariant(owner, owners);
  return owners.some((o) => rec.id.startsWith(`${o}-`));
}

function matchesParentContext(rec, page, item = null, pageSlugs = null) {
  if (!matchesSphereOwnership(rec, page, item)) return false;
  if (isBlockedNestedClassFeature(rec, page, item)) return false;
  if (!PARENT_OWNED_TYPES.has(rec.type)) return true;
  return matchesParentOwnedRecord(rec, page, item, pageSlugs);
}

function isMythicFeatPathAllowed(rec, page, item) {
  if (rec.type !== "feat" || !rec.relRepo.includes("/feats/mythic/")) {
    return true;
  }
  const ctx = `${page?.slug ?? ""} ${item?.name ?? ""} ${item?.section ?? ""}`;
  return /\bmythic\b/i.test(ctx);
}

function filterContextRecords(records, page, preferredBook, item = null) {
  if (!records?.length) return [];
  const scoped = records.filter(
    (rec) =>
      matchesSystemContext(rec, page, item) &&
      matchesParentContext(rec, page, item) &&
      isMythicFeatPathAllowed(rec, page, item),
  );
  if (!preferredBook) return scoped;
  const bookHits = scoped.filter((rec) => rec.bookSlug === preferredBook);
  return bookHits.length > 0 ? bookHits : scoped;
}

const EDITION_RANK_OLD = {
  "spheres-of-power": 0,
  "the-wraith": 0,
  "ultimate-spheres-of-power": 2,
  "spheres-of-origin": 2,
};
const EDITION_RANK_DEFAULT = {
  "ultimate-spheres-of-power": 0,
  "spheres-of-power": 2,
  "the-wraith": 2,
};
const EDITION_RANK_POLISHED = {
  "ultimate-spheres-of-power": 1,
  "spheres-of-power": 3,
  "the-wraith": 3,
};

function resolveEditionRankValue(ed, isOld, isPolished) {
  if (isPolished) return ed === "ultimate" ? 1 : ed === "original" ? 3 : 2;
  if (isOld) return ed === "original" ? 0 : ed === "ultimate" ? 2 : 1;
  return ed === "ultimate" ? 0 : ed === "original" ? 2 : 1;
}

function rankStandardOrOldSlug(bookSlug, pageSlug, bookEditions, recEdition) {
  if (bookSlug.startsWith("diamond-polished-")) return 3;
  const isOld = pageSlug.startsWith("old-");
  if (recEdition === "original") return isOld ? 0 : 2;
  const mapped = isOld
    ? EDITION_RANK_OLD[bookSlug]
    : EDITION_RANK_DEFAULT[bookSlug];
  if (mapped != null) return mapped;
  return resolveEditionRankValue(bookEditions?.get(bookSlug), isOld, false);
}

function editionRankForSlug(
  bookSlug,
  pageSlug,
  bookEditions = null,
  recEdition = null,
) {
  if (pageSlug.startsWith("polished-")) {
    if (bookSlug.startsWith("diamond-polished-")) return 0;
    const ed = recEdition ?? bookEditions?.get(bookSlug);
    return (
      EDITION_RANK_POLISHED[bookSlug] ??
      resolveEditionRankValue(ed, false, true)
    );
  }
  return rankStandardOrOldSlug(bookSlug, pageSlug, bookEditions, recEdition);
}

function editionRankForRecord(rec, pageSlug, bookEditions = null) {
  return editionRankForSlug(
    rec.bookSlug,
    pageSlug,
    bookEditions,
    rec.edition ?? null,
  );
}

function sortPoolByEdition(pool, pageSlug, bookEditions = null) {
  if (pool.length <= 1) return pool;
  return [...pool].sort(
    (a, b) =>
      editionRankForRecord(a, pageSlug, bookEditions) -
      editionRankForRecord(b, pageSlug, bookEditions),
  );
}

function itemTokenOverlapScore(rec, item) {
  if (!item) return 0;
  let score = 0;
  if (
    rec.id === item.id ||
    rec.nameSlug === slugifyArchiveId(item.name ?? item.id)
  ) {
    score += 5;
  }
  if (!PARENT_OWNED_TYPES.has(rec.type)) return score;
  const targetTokens = new Set(
    `${item.id ?? ""} ${slugifyArchiveId(item.section ?? "")}`
      .split("-")
      .filter((t) => t.length >= 3 && t !== "improved"),
  );
  const recTokens = rec.id.split("-").filter((t) => t.length >= 3);
  return score + recTokens.filter((t) => targetTokens.has(t)).length;
}

function pickBestContextRecord(
  records,
  page,
  preferredBook,
  item = null,
  bookEditions = null,
) {
  const filtered = filterContextRecords(records, page, preferredBook, item);
  if (filtered.length === 0) return null;
  const sameSystem = filtered.filter((rec) => rec.system === page.system);
  const pool = sortPoolByEdition(
    sameSystem.length > 0 ? sameSystem : filtered,
    page.slug,
    bookEditions,
  );
  if (page.category === "feats") {
    const expectedCat = expectedFeatCategory(page);
    const catHit = pool.find(
      (rec) => rec.category === page.slug || rec.category === expectedCat,
    );
    if (catHit) return catHit;
  }
  if (pool.length > 1 && item) {
    const scored = pool.map((rec) => ({
      rec,
      score: itemTokenOverlapScore(rec, item),
    }));
    const top = Math.max(...scored.map((s) => s.score));
    if (top > 0) return scored.find((s) => s.score === top).rec;
  }
  return pool[0];
}

function findItemMatchInPolishedDark(item, index) {
  const book = "diamond-polished-spheres-dark-sphere";
  const darkSpherePath = `src/content/${book}/power/spheres/dark/dark.md`;
  const isSphereOwned =
    item.id === "polished-dark" ||
    item.kind === "rule" ||
    item.id === "darkvision";
  if (isSphereOwned) return darkSpherePath;
  const direct = index.byBookId.get(`${book}:${item.id}`);
  if (direct?.length) return direct[0].relRepo;
  const byName = (
    index.byName.get(slugifyArchiveId(item.name ?? item.id)) ?? []
  ).find((rec) => rec.bookSlug === book);
  return byName ? byName.relRepo : darkSpherePath;
}

function findItemMatchInPilot(item, index) {
  const explicit = PILOT_EXPLICIT_ITEM_PATHS.get(item.id);
  if (explicit && index.existingPaths.has(explicit)) return explicit;
  const book = "arcforge-campaign-setting-spheres-left-behind";
  return index.byBookId.get(`${book}:${item.id}`)?.[0]?.relRepo ?? null;
}

function stripAbilityTypeSuffix(slug) {
  return slug.replace(/-(?:ex|su|sp)$/, "");
}

function resolveBookSlugByTitle(rawBook, page, index) {
  const cleanTitle = rawBook.replace(/^\[https?:\/\/\S+\s+([^\]]+)\]$/, "$1");
  const slug = slugifyArchiveId(cleanTitle);
  const blockedOnOld =
    page?.slug?.startsWith("old-") &&
    (slug === "spheres-of-origin" || slug === "ultimate-spheres-of-power");
  if (blockedOnOld) return undefined;
  if (index.bookSlugs.has(slug)) return slug;
  const noThe = slug.replace(/^the-/, "");
  return index.bookSlugs.has(noThe) ? noThe : undefined;
}

function preferredBookForItem(item, index, page = null) {
  const sec = String(item?.section ?? "").trim();
  const rawBook = String(item?.source_book ?? "").trim();
  const useSoi =
    sec.startsWith("Spheres of Influence /") &&
    rawBook !== "Arcforge Campaign Setting: Spheres Left Behind" &&
    index.bookSlugs.has("arcforge-campaign-setting-spheres-of-influence");
  if (useSoi) return "arcforge-campaign-setting-spheres-of-influence";
  if (!rawBook) return undefined;
  return resolveBookSlugByTitle(rawBook, page, index);
}

function buildItemIdCandidates(page, item) {
  const id = item.id;
  const baseId = stripAbilityTypeSuffix(id);
  const noImproved = id.replace(/-improved-/g, "-");
  const baseNoImproved = baseId.replace(/-improved-/g, "-");
  const baseSlug = page.slug.replace(/^(?:old|polished)-/, "");
  const list = [];
  if (PARENT_SCOPED_CATEGORIES.has(page.category)) {
    list.push(
      `${page.slug}-${id}`,
      `${page.slug}-${baseId}`,
      `${baseSlug}-${id}`,
      `${baseSlug}-${baseId}`,
      id,
      baseId,
      noImproved,
      baseNoImproved,
    );
  } else {
    list.push(
      `${id}-${page.slug}`,
      `${baseId}-${page.slug}`,
      `${id}-${baseSlug}`,
      `${baseId}-${baseSlug}`,
      id,
      baseId,
    );
  }
  if (page.category === "feats" && id.endsWith(`-${baseSlug}`)) {
    list.push(id.slice(0, -(baseSlug.length + 1)));
  }
  return [...new Set(list)];
}

function buildItemNameCandidates(page, item) {
  const rawName = String(item.name ?? item.id);
  const nameSlug = slugifyArchiveId(rawName);
  const strippedSlug = slugifyArchiveId(stripBracketsAndParens(rawName));
  const noBracketSlug = slugifyArchiveId(rawName.replace(/\s*\[[^\]]*\]/g, ""));
  const noOldSlug = slugifyArchiveId(rawName.replace(/^old\s+/i, ""));
  const list = [
    nameSlug,
    stripAbilityTypeSuffix(nameSlug),
    strippedSlug,
    noBracketSlug,
    noOldSlug,
  ];
  if (page.category === "feats" && nameSlug.endsWith(`-${page.slug}`)) {
    list.push(nameSlug.slice(0, -(page.slug.length + 1)));
  }
  return [...new Set(list.filter(Boolean))];
}

function matchesSuffixedAlias(rec, cand, page, item, nameSet) {
  if (!item || PARENT_SCOPED_CATEGORIES.has(page.category)) return true;
  const scopedA = `${item.id}-${page.slug}`;
  const scopedB = `${stripAbilityTypeSuffix(item.id)}-${page.slug}`;
  if (cand !== scopedA && cand !== scopedB) return true;
  return nameSet.has(rec.nameSlug);
}

function collectIdRecords(
  type,
  idCandidates,
  nameCandidates,
  page,
  index,
  item,
) {
  const nameSet = new Set(nameCandidates);
  const pool = [];
  for (const cand of idCandidates) {
    const recs = index.byTypeId.get(`${type}:${cand}`);
    if (!recs?.length) continue;
    for (const rec of recs) {
      if (matchesSuffixedAlias(rec, cand, page, item, nameSet)) pool.push(rec);
    }
  }
  return pool;
}

function collectAllItemMatches(page, item, index) {
  const idCandidates = buildItemIdCandidates(page, item);
  const nameCandidates = buildItemNameCandidates(page, item);
  const types = resolveSearchTypes(page, item);
  const matches = [];
  for (const type of types) {
    matches.push(
      ...collectIdRecords(
        type,
        idCandidates,
        nameCandidates,
        page,
        index,
        item,
      ),
    );
    for (const cand of nameCandidates) {
      matches.push(...(index.byTypeName.get(`${type}:${cand}`) ?? []));
    }
  }
  return matches;
}

function recordFitScore(rec, page, item) {
  let score = itemTokenOverlapScore(rec, item);
  if (page.category === "feats") {
    const expectedCat = expectedFeatCategory(page);
    if (rec.category === page.slug || rec.category === expectedCat) score += 10;
  }
  return score;
}

function isRootPageItem(page, item) {
  const baseSlug = page.slug.replace(/^(?:old|polished)-/, "");
  if (item.id === page.slug || item.id === baseSlug) return true;
  if (item.kind === page.category && (page.items ?? [])[0] === item)
    return true;
  if (!EXACT_OWNED_TYPES.has(item.kind) && item.kind !== "prestige-class") {
    return false;
  }
  return slugifyArchiveId(item.name ?? item.id) === baseSlug;
}

function findByTypes(
  types,
  idCandidates,
  nameCandidates,
  page,
  index,
  item = null,
) {
  const preferredBook = preferredBookForItem(item, index, page);
  for (const type of types) {
    const idPool = collectIdRecords(
      type,
      idCandidates,
      nameCandidates,
      page,
      index,
      item,
    );
    const idHit = pickBestContextRecord(
      idPool,
      page,
      preferredBook,
      item,
      index.bookEditions,
    );
    if (idHit) return idHit.relRepo;
    const namePool = nameCandidates.flatMap(
      (cand) => index.byTypeName.get(`${type}:${cand}`) ?? [],
    );
    const nameHit = pickBestContextRecord(
      namePool,
      page,
      preferredBook,
      item,
      index.bookEditions,
    );
    if (nameHit) return nameHit.relRepo;
  }
  return null;
}

function findWildMagicMatch(page, id, nameSlug, index) {
  if (!id.includes("wild-magic") && !nameSlug.includes("wild-magic"))
    return null;
  const hit =
    pickBestContextRecord(
      index.articlesById.get(`wild-magic-${page.slug}`),
      page,
      undefined,
      null,
      index.bookEditions,
    ) ??
    pickBestContextRecord(
      index.articlesById.get(id),
      page,
      undefined,
      null,
      index.bookEditions,
    );
  return hit?.relRepo ?? null;
}

function narrowPathsByPreferredBook(paths, item, index, page = null) {
  const preferred = preferredBookForItem(item, index, page);
  if (!preferred || paths.length <= 1) return paths;
  const hits = paths.filter(
    (p) => index.byRelRepo.get(p)?.bookSlug === preferred,
  );
  return hits.length > 0 ? hits : paths;
}

function findHeadingInPagePaths(
  candidates,
  page,
  pagePaths,
  index,
  item = null,
) {
  const pathSet = new Set(pagePaths);
  const preferred = preferredBookForItem(item, index, page);
  for (const cand of candidates) {
    const inArticles = (index.articleHeadings.get(cand) ?? []).filter((rec) =>
      pathSet.has(rec.relRepo),
    );
    const artHit = pickBestContextRecord(
      inArticles,
      page,
      preferred,
      item,
      index.bookEditions,
    );
    if (artHit) return artHit.relRepo;

    const inSpheres = (index.sphereHeadings.get(cand) ?? []).filter((rec) =>
      pathSet.has(rec.relRepo),
    );
    const sphHit = pickBestContextRecord(
      inSpheres,
      page,
      preferred,
      item,
      index.bookEditions,
    );
    if (sphHit) return sphHit.relRepo;
  }
  return null;
}

function pickSphereOwnedRecord(recs, page, preferredBook, bookEditions = null) {
  const bookRecs = preferredBook
    ? recs.filter((rec) => rec.bookSlug === preferredBook)
    : [];
  const pool = bookRecs.length > 0 ? bookRecs : recs;
  const sphereRecs = pool.filter((rec) => rec.type === "sphere");
  return (
    pickBestContextRecord(
      sphereRecs,
      page,
      preferredBook,
      null,
      bookEditions,
    ) ?? pickBestContextRecord(pool, page, preferredBook, null, bookEditions)
  );
}

function addWeightedSlug(weights, rawText, weight) {
  const slug = slugifyArchiveId(stripBracketsAndParens(rawText));
  if (!slug) return;
  const prev = weights.get(slug) ?? 0;
  if (weight > prev) weights.set(slug, weight);
}

function buildSectionHeadingWeights(section) {
  const weights = new Map();
  addWeightedSlug(weights, section, 3);
  for (const seg of section.split("/")) {
    const trimmed = seg.trim();
    if (!trimmed) continue;
    addWeightedSlug(weights, trimmed, 2);
    const subParts = trimmed.split(/\s*(?:&|\band\b)\s*/i);
    if (subParts.length > 1) {
      for (const sub of subParts) addWeightedSlug(weights, sub.trim(), 1);
    }
  }
  return weights;
}

function scorePathSectionMatch(relRepo, weights, index) {
  const headingSet = index.byRelRepo.get(relRepo)?.headingSet;
  if (!headingSet?.size) return 0;
  let score = 0;
  for (const [slug, weight] of weights) {
    if (headingSet.has(slug)) score += weight;
  }
  return score;
}

function narrowPagePathsBySection(pagePaths, item, index) {
  if (pagePaths.length <= 1 || !item.section) return pagePaths;
  const weights = buildSectionHeadingWeights(String(item.section));
  if (weights.size === 0) return pagePaths;
  const scores = pagePaths.map((p) => scorePathSectionMatch(p, weights, index));
  const maxScore = Math.max(...scores);
  if (maxScore <= 0) return pagePaths;
  return pagePaths.filter((_, i) => scores[i] === maxScore);
}

function findSphereOwnedHeadingMatch(candidates, page, item, index) {
  const sphereSlug = canonicalSphereSlug(page);
  if (!sphereSlug) return null;
  const preferredBook = item.source_book
    ? slugifyArchiveId(item.source_book)
    : undefined;
  for (const cand of candidates) {
    const recs = index.sphereOwnedHeadings.get(`${sphereSlug}:${cand}`);
    if (!recs?.length) continue;
    const hit = pickSphereOwnedRecord(recs, page, preferredBook);
    if (hit) return hit.relRepo;
  }
  return null;
}

function getExactPageArticle(relRepo, pageSlug, index) {
  const primary = index.byRelRepo.get(relRepo);
  return primary?.type === "article" && primary.id === pageSlug
    ? primary
    : null;
}

function isSingleActiveItemPage(page) {
  const items = page.items ?? [];
  let active = 0;
  for (const it of items) {
    if (it.status !== "out-of-scope") active += 1;
  }
  return active === 1;
}

function extractMeaningfulItemTokens(item) {
  const strippedName = slugifyArchiveId(
    stripBracketsAndParens(String(item.name ?? item.id)),
  );
  const tokens = new Set();
  for (const slug of [item.id, strippedName]) {
    if (!slug) continue;
    for (const part of slug.split("-")) {
      if (part.length >= 3) tokens.add(part);
    }
  }
  return tokens;
}

function hasItemTokenHeadingMatch(item, primary) {
  const headingSet = primary.headingSet;
  if (!headingSet?.size) return false;
  for (const token of extractMeaningfulItemTokens(item)) {
    if (headingSet.has(token)) return true;
  }
  return false;
}

function findDedicatedClassOptionMatch(page, item, searchPaths, index) {
  if (!isArticleBackedClassOptions(page, index) || searchPaths.length === 0) {
    return null;
  }
  const firstPath = searchPaths[0];
  const primary = getExactPageArticle(firstPath, page.slug, index);
  if (!primary) return null;
  const nameSlug = slugifyArchiveId(item.name ?? item.id);
  if (item.id === page.slug || nameSlug === page.slug) return firstPath;
  if (!isSingleActiveItemPage(page)) return null;
  return hasItemTokenHeadingMatch(item, primary) ? firstPath : null;
}

function findOverviewArticleMatch(pagePaths, page, item, index) {
  if (
    (page.category !== "guide" && page.category !== "rules") ||
    !String(item.id ?? "").endsWith("-overview")
  ) {
    return null;
  }
  return (
    pagePaths.find((p) => {
      const rec = index.byRelRepo.get(p);
      return rec?.type === "article" && rec.id === page.slug;
    }) ?? null
  );
}

function resolveInPagePaths(
  candidates,
  page,
  pagePaths,
  searchPaths,
  index,
  item,
) {
  const isArticleOwned =
    page.category === "rules" ||
    page.category === "guide" ||
    page.category === "fcb";
  if (isArticleOwned) return searchPaths[0];
  const classOptHit = findDedicatedClassOptionMatch(
    page,
    item,
    searchPaths,
    index,
  );
  if (classOptHit) return classOptHit;
  if (searchPaths.length < pagePaths.length) {
    return findHeadingInPagePaths(candidates, page, pagePaths, index, item);
  }
  return null;
}

function findEmbeddedPageMatch(page, item, index) {
  const pagePaths = findPageLevelMatches(page, index);
  const candidates = [
    ...new Set([item.id, ...buildItemNameCandidates(page, item)]),
  ];
  const sphereHit = findSphereOwnedHeadingMatch(candidates, page, item, index);
  if (sphereHit) return sphereHit;
  if (pagePaths.length === 0) return null;

  const bookPaths = narrowPathsByPreferredBook(pagePaths, item, index, page);
  const searchPaths = narrowPagePathsBySection(bookPaths, item, index);
  return (
    findOverviewArticleMatch(pagePaths, page, item, index) ??
    findHeadingInPagePaths(candidates, page, searchPaths, index, item) ??
    resolveInPagePaths(candidates, page, pagePaths, searchPaths, index, item)
  );
}

function isArticleBackedClassOptions(page, index) {
  if (page.category !== "class-options") return false;
  let hasArticle = false;
  for (const relRepo of findPageLevelMatches(page, index)) {
    const rec = index.byRelRepo.get(relRepo);
    if (rec?.type === "class" || rec?.type === "archetype") return false;
    if (rec?.type === "article") hasArticle = true;
  }
  return hasArticle;
}

function findFallbackItemMatch(page, item, nameSlug, index) {
  const wildMagic = findWildMagicMatch(page, item.id, nameSlug, index);
  if (wildMagic) return wildMagic;
  const embedded = findEmbeddedPageMatch(page, item, index);
  if (embedded) return embedded;
  if (item.kind === "rule") {
    const pagePaths = narrowPathsByPreferredBook(
      findPageLevelMatches(page, index),
      item,
      index,
      page,
    );
    return pagePaths[0] ?? null;
  }
  return null;
}

function resolveSearchTypes(page, item) {
  const base = ENTRY_TYPES_BY_KIND[item.kind] ?? DEFAULT_ENTRY_TYPES;
  if (
    PARENT_SCOPED_CATEGORIES.has(page.category) &&
    item.kind === "option" &&
    !/\b(?:feat|talent)\b/i.test(item.section ?? "")
  ) {
    return base.filter((t) => t !== "feat" && t !== "talent");
  }
  return base;
}

function findFcbMatch(page, index) {
  const baseSlug = page.slug
    .replace(/^(?:old|polished)-/, "")
    .replace(/-class$/, "");
  const exact = index.articlesById.get(`${baseSlug}-fcbs`) ?? [];
  if (exact.length > 0) return exact[0].relRepo;
  if (page.system === "might") {
    const prac = index.articlesById.get("practitioner-fcbs") ?? [];
    if (prac.length > 0) return prac[0].relRepo;
  }
  if (page.system === "champions") {
    const champ = index.articlesById.get("champion-fcbs") ?? [];
    if (champ.length > 0) return champ[0].relRepo;
  }
  return null;
}

function findSphereOverviewForTalentType(page, item, index) {
  if (
    page.category !== "sphere" ||
    page.slug.startsWith("old-") ||
    !/\btalent types?$/i.test(item.section ?? "")
  ) {
    return null;
  }
  const sphereSlug = canonicalSphereSlug(page);
  const candidates = (index.spheresById.get(sphereSlug) ?? []).filter((rec) =>
    matchesSystemContext(rec, page),
  );
  const sorted = sortPoolByEdition(candidates, page.slug, index.bookEditions);
  return sorted[0]?.relRepo ?? null;
}

function findItemMatchGeneric(page, item, index) {
  if (item.kind === "fcb") {
    const fcbHit = findFcbMatch(page, index);
    if (fcbHit) return fcbHit;
  }
  const talentTypeHost = findSphereOverviewForTalentType(page, item, index);
  if (talentTypeHost) return talentTypeHost;
  if (isArticleBackedClassOptions(page, index)) {
    return findEmbeddedPageMatch(page, item, index);
  }
  if (ARTICLE_FIRST_CATEGORIES.has(page.category)) {
    const embedded = findEmbeddedPageMatch(page, item, index);
    if (embedded) return embedded;
  }
  const idCandidates = buildItemIdCandidates(page, item);
  const nameCandidates = buildItemNameCandidates(page, item);
  const types = resolveSearchTypes(page, item);
  const typedHit = findByTypes(
    types,
    idCandidates,
    nameCandidates,
    page,
    index,
    item,
  );
  if (typedHit) return typedHit;
  const nameSlug = slugifyArchiveId(item.name ?? item.id);
  return findFallbackItemMatch(page, item, nameSlug, index);
}

function mapsForPageCategory(page, index) {
  if (page.category === "archetype") {
    return [index.articlesById, index.archetypesById];
  }
  if (page.category === "class" || page.category === "prestige-class") {
    return [index.articlesById, index.classesById];
  }
  if (page.category === "sphere") {
    return [index.articlesById, index.spheresById];
  }
  return [
    index.articlesById,
    index.spheresById,
    index.classesById,
    index.archetypesById,
  ];
}

function collectSlugPaths(slug, page, index, paths) {
  const isOld = page.slug.startsWith("old-");
  for (const map of mapsForPageCategory(page, index)) {
    for (const rec of map.get(slug) ?? []) {
      if (isOld && rec.bookSlug === "ultimate-spheres-of-power") continue;
      if (matchesSystemContext(rec, page)) paths.add(rec.relRepo);
    }
  }
}

function comparePageMatchPaths(a, b, pageSlug, bookEditionsOrIndex = null) {
  const index = bookEditionsOrIndex?.byRelRepo ? bookEditionsOrIndex : null;
  const bookEditions = index ? index.bookEditions : bookEditionsOrIndex;
  const rankFor = (relRepo) => {
    const rec = index?.byRelRepo.get(relRepo);
    return rec
      ? editionRankForRecord(rec, pageSlug, bookEditions)
      : editionRankForSlug(relRepo.split("/")[2] ?? "", pageSlug, bookEditions);
  };
  const stemA = path.basename(a, ".md");
  const stemB = path.basename(b, ".md");
  const exactA = stemA === pageSlug ? 0 : 1;
  const exactB = stemB === pageSlug ? 0 : 1;
  const rankA = rankFor(a);
  const rankB = rankFor(b);
  return (
    exactA - exactB ||
    stemA.localeCompare(stemB) ||
    rankA - rankB ||
    a.localeCompare(b)
  );
}

function findPageLevelMatches(page, index) {
  const guidePaths = GUIDE_MULTI_PATHS.get(page.slug);
  if (guidePaths) return guidePaths.filter((p) => index.existingPaths.has(p));

  if (page.category === "example-build") {
    const target = `src/content/spheres-of-power-wiki/${page.system}/articles/${page.slug}.md`;
    return index.existingPaths.has(target) ? [target] : [];
  }

  const paths = new Set();
  const baseSlug = page.slug.replace(/^(?:old|polished)-/, "");
  const candidates = [
    ...ownerSlugs(page.slug),
    ...(ARTICLE_SLUG_ALIASES.get(page.slug) ?? []),
    ...(ARTICLE_SLUG_ALIASES.get(baseSlug) ?? []),
  ];
  for (const cand of candidates) collectSlugPaths(cand, page, index, paths);
  return [...paths].sort((a, b) =>
    comparePageMatchPaths(a, b, page.slug, index),
  );
}

const STRICT_TYPED_KINDS = new Set([
  "archetype",
  "archetype-feature",
  "class",
  "class-feature",
  "class-trait",
  "prestige-class",
]);

function isValidFcbRecord(rec, page, item) {
  if (item?.kind !== "fcb" || rec.type !== "article") return true;
  if (!rec.id.endsWith("-fcbs")) return true;
  const baseSlug = page.slug
    .replace(/^(?:old|polished)-/, "")
    .replace(/-class$/, "");
  if (rec.id === `${baseSlug}-fcbs`) return true;
  if (page.system === "might" && rec.id === "practitioner-fcbs") return true;
  return page.system === "champions" && rec.id === "champion-fcbs";
}

function isNonClassOptionTalent(rec, page, item) {
  if (!PARENT_SCOPED_CATEGORIES.has(page.category) || item.kind !== "option") {
    return false;
  }
  const hasFeatOrTalent = /\b(?:feat|talent)\b/i.test(item.section || "");
  return !hasFeatOrTalent && (rec.type === "talent" || rec.type === "feat");
}

function violatesItemKindRestriction(rec, page, item) {
  if (!item) return false;
  if (ARTICLE_ONLY_KINDS.has(item.kind) && rec.type !== "article") return true;
  if (
    STRICT_TYPED_KINDS.has(item.kind) &&
    !ENTRY_TYPES_BY_KIND[item.kind].includes(rec.type)
  ) {
    return true;
  }
  return isNonClassOptionTalent(rec, page, item);
}

function isValidInheritedRecord(rec, page, item, pageSlugs = null) {
  if (!rec) return false;
  if (!isMythicFeatPathAllowed(rec, page, item)) return false;
  if (!isValidFcbRecord(rec, page, item)) return false;
  if (!matchesSystemContext(rec, page, item)) return false;
  if (!matchesParentContext(rec, page, item, pageSlugs)) return false;
  return !violatesItemKindRestriction(rec, page, item);
}

function rerouteInheritedMultipartPath(rec, page, item, index) {
  if (rec.type !== "article") return item.repo_path;
  const pagePaths = findPageLevelMatches(page, index);
  const distinctStems = new Set(pagePaths.map((p) => path.basename(p, ".md")));
  if (distinctStems.size <= 1 || !pagePaths.includes(rec.relRepo)) {
    return item.repo_path;
  }
  return findEmbeddedPageMatch(page, item, index) ?? item.repo_path;
}

const CORE_EDITION_BOOKS = new Set([
  "spheres-of-power",
  "ultimate-spheres-of-power",
]);

function isUltimateTabSibling(page, item) {
  if (page.slug.startsWith("old-") || page.slug.startsWith("polished-")) {
    return false;
  }
  const hasUsop = (page?.source_books ?? []).includes(
    "Ultimate Spheres of Power",
  );
  if (!hasUsop) return false;
  const sb = item?.source_book;
  return !sb || sb === "Ultimate Spheres of Power";
}

function isKnownEditionBook(bookSlug, bookEditions) {
  return (
    CORE_EDITION_BOOKS.has(bookSlug) ||
    Boolean(bookEditions?.has(bookSlug)) ||
    bookSlug.startsWith("diamond-polished-")
  );
}

function isEditionSiblingBook(bookSlug, page, item, bookEditions = null) {
  if (isKnownEditionBook(bookSlug, bookEditions)) return true;
  if (isUltimateTabSibling(page, item)) return true;
  if (page.slug.startsWith("old-") && bookSlug === "spheres-of-origin") {
    return true;
  }
  return (
    bookSlug === "the-wraith" &&
    (page?.source_books ?? []).includes("Ultimate Spheres of Power")
  );
}

function sharesRecordScope(rec, candRec) {
  if (candRec.type !== rec.type) return false;
  return !rec.sphere || !candRec.sphere || rec.sphere === candRec.sphere;
}

function hasBetterBookOrOverlapMatch(rec, candRec, item, index, page = null) {
  if (!sharesRecordScope(rec, candRec)) return false;
  const preferred = preferredBookForItem(item, index, page);
  if (
    preferred &&
    rec.bookSlug !== preferred &&
    candRec.bookSlug === preferred
  ) {
    return true;
  }
  if (candRec.relRepo === rec.relRepo || candRec.bookSlug !== rec.bookSlug) {
    return false;
  }
  return (
    itemTokenOverlapScore(candRec, item) > itemTokenOverlapScore(rec, item)
  );
}

function isHigherEditionRankMatch(
  rec,
  candRec,
  page,
  item,
  bookEditions = null,
) {
  if (candRec.type !== rec.type) return false;
  if (candRec.bookSlug === rec.bookSlug) {
    return (
      editionRankForRecord(candRec, page.slug, bookEditions) <
      editionRankForRecord(rec, page.slug, bookEditions)
    );
  }
  const currentRank = editionRankForRecord(rec, page.slug, bookEditions);
  if (
    currentRank === 0 ||
    !isEditionSiblingBook(rec.bookSlug, page, item, bookEditions)
  ) {
    return false;
  }
  return editionRankForRecord(candRec, page.slug, bookEditions) < currentRank;
}

function canPreferPageScoped(rec, candRec, page, item, bookEditions = null) {
  const pageScopedId = `${item.id}-${page.slug}`;
  if (candRec.id !== pageScopedId || rec.id === pageScopedId) return false;
  return (
    editionRankForRecord(candRec, page.slug, bookEditions) <=
    editionRankForRecord(rec, page.slug, bookEditions)
  );
}

function isDirectNameOrIdMatch(rec, item) {
  if (!item) return false;
  const itemNameSlug = slugifyArchiveId(item.name ?? item.id);
  const bareNameSlug = slugifyArchiveId(
    stripBracketsAndParens(String(item.name ?? item.id)),
  );
  return (
    rec.id === item.id ||
    rec.nameSlug === itemNameSlug ||
    rec.nameSlug === bareNameSlug
  );
}

function isOriginalAdvancedTalentOverride(rec, candRec, page, item) {
  if (page.slug !== "advanced-talents") return false;
  if (rec.bookSlug !== "ultimate-spheres-of-power") return false;
  if (candRec.bookSlug === "ultimate-spheres-of-power") return false;
  const sb = String(item?.source_book ?? "");
  if (sb !== "Spheres of Power" && !sb.startsWith("Spheres Apocrypha")) {
    return false;
  }
  return !isDirectNameOrIdMatch(rec, item) || item.id === "costly-creation";
}

function isPreferredArticleUpgrade(rec, candRec, page) {
  if (candRec.type !== "article") return false;
  if (candRec.id === page.slug && rec.id !== page.slug) return true;
  return ARTICLE_FIRST_CATEGORIES.has(page.category) && rec.type !== "article";
}

function isDisallowedEditionDowngrade(
  rec,
  candRec,
  page,
  item,
  index,
  pageSlugs,
) {
  if (
    page.slug.startsWith("old-") &&
    pageSlugs?.has(page.slug.slice(4)) &&
    editionRankForRecord(candRec, page.slug, index.bookEditions) >
      editionRankForRecord(rec, page.slug, index.bookEditions)
  ) {
    return true;
  }
  return (
    page.slug === "advanced-talents" &&
    rec.bookSlug !== "ultimate-spheres-of-power" &&
    candRec.bookSlug === "ultimate-spheres-of-power" &&
    String(item?.source_book ?? "") === "Spheres of Power"
  );
}

function isTalentTypeOverviewUpgrade(rec, candRec, page, item) {
  return (
    candRec.type === "sphere" &&
    rec.type !== "sphere" &&
    page.category === "sphere" &&
    !page.slug.startsWith("old-") &&
    /\btalent types?$/i.test(item.section ?? "")
  );
}

function hasDirectOrStructuralUpgrade(rec, candRec, page, item, index) {
  if (isTalentTypeOverviewUpgrade(rec, candRec, page, item)) return true;
  if (canPreferPageScoped(rec, candRec, page, item, index.bookEditions)) {
    return true;
  }
  if (isPreferredArticleUpgrade(rec, candRec, page)) return true;
  return (
    !isDirectNameOrIdMatch(rec, item) && isDirectNameOrIdMatch(candRec, item)
  );
}

function shouldUpgradeToCandidate(
  rec,
  candRec,
  page,
  item,
  index,
  pageSlugs = null,
) {
  if (
    isDisallowedEditionDowngrade(rec, candRec, page, item, index, pageSlugs)
  ) {
    return false;
  }
  if (hasDirectOrStructuralUpgrade(rec, candRec, page, item, index)) {
    return true;
  }
  if (isOriginalAdvancedTalentOverride(rec, candRec, page, item)) return true;
  if (hasBetterBookOrOverlapMatch(rec, candRec, item, index, page)) return true;
  if (preferredBookForItem(item, index, page) === rec.bookSlug) return false;
  return isHigherEditionRankMatch(rec, candRec, page, item, index.bookEditions);
}

function rerouteWrongEditionPath(rec, page, item, index, pageSlugs = null) {
  const candidate = findItemMatchGeneric(page, item, index);
  const candRec = candidate ? index.byRelRepo.get(candidate) : null;
  if (!candRec || candRec.relRepo === rec.relRepo) return null;
  return shouldUpgradeToCandidate(rec, candRec, page, item, index, pageSlugs)
    ? candidate
    : null;
}

function resolveItemPath(page, item, index, pageSlugs = null) {
  if (page.slug === "polished-dark")
    return findItemMatchInPolishedDark(item, index);
  if (page.slug === "pilot") return findItemMatchInPilot(item, index);
  if (page.category === "example-build") {
    const target = `src/content/spheres-of-power-wiki/${page.system}/articles/${page.slug}.md`;
    return index.existingPaths.has(target) ? target : null;
  }
  if (item.status === "ported" && item.repo_path) {
    const rec = index.byRelRepo.get(item.repo_path);
    if (isValidInheritedRecord(rec, page, item, pageSlugs)) {
      const upgraded = rerouteWrongEditionPath(
        rec,
        page,
        item,
        index,
        pageSlugs,
      );
      if (upgraded) return upgraded;
      return rerouteInheritedMultipartPath(rec, page, item, index);
    }
  }
  return findItemMatchGeneric(page, item, index);
}

function reconcileSingleItem(page, item, index, pageSlugs = null) {
  if (item.status === "out-of-scope") return;
  if (item.evidence) return;
  const hit = resolveItemPath(page, item, index, pageSlugs);
  if (hit) {
    item.status = "ported";
    item.repo_path = hit;
    return;
  }
  // Never keep a stale or invalid inherited repo_path or ported status.
  const hasInvalidInheritedPath = Boolean(
    item.repo_path &&
      !isValidInheritedRecord(
        index.byRelRepo.get(item.repo_path),
        page,
        item,
        pageSlugs,
      ),
  );
  if (hasInvalidInheritedPath || item.status === "ported") {
    item.repo_path = null;
    item.status = "missing";
  }
}

/**
 * Forget earlier evidence verdicts so that each run re-reads the source. An
 * item that evidence took from a name match returns to that match.
 */
function resetEvidence(page) {
  page.items = (page.items ?? []).filter((item) => !item.discovered);
  for (const item of page.items) {
    delete item.unmatched_paragraphs;
    delete item.sibling_paths;
    delete item.tab;
    if (item.matched_path) {
      item.status = "ported";
      item.repo_path = item.matched_path;
      delete item.excluded_status;
    } else if (item.evidence) {
      item.status = "missing";
      item.repo_path = null;
    }
    delete item.matched_path;
    delete item.evidence;
  }
}

function addItemPaths(page, paths) {
  for (const item of page.items ?? []) {
    if (item.repo_path) paths.add(item.repo_path);
    for (const sib of item.sibling_paths ?? []) {
      if (sib.repo_path) paths.add(sib.repo_path);
    }
  }
}

/**
 * Repeat until evidence adds no new file, so a second run changes nothing. The
 * set only grows: a match that moves to another file keeps the former one.
 */
function settleEvidence(page, pagePaths, context) {
  const paths = new Set(pagePaths);
  addItemPaths(page, paths);
  let size = -1;
  while (paths.size > size) {
    size = paths.size;
    applySourceEvidence(page, [...paths], context);
    addItemPaths(page, paths);
  }
}

function closeEmptyContainerItems(page) {
  for (const item of page.items ?? []) {
    if (!EMPTY_CONTAINER_ITEMS.has(`${page.slug}:${item.id}`)) continue;
    item.status = "out-of-scope";
    item.repo_path = null;
    delete item.matched_path;
    delete item.evidence;
    delete item.excluded_status;
  }
}

function buildSiblingHelpers(
  pageSlugs = null,
  index = null,
  page = null,
  ownership = null,
) {
  return {
    collectItemMatches: collectAllItemMatches,
    findPageMatches: findPageLevelMatches,
    isRootItem: isRootPageItem,
    isValidRecord: (rec, p, item) =>
      isValidInheritedRecord(rec, p, item, pageSlugs),
    scoreRecord: recordFitScore,
    canonicalSphereSlug,
    matchesFeatCategory,
    editionRank: editionRankForSlug,
    editionRankRecord: editionRankForRecord,
    bookEditions: index?.bookEditions ?? null,
    preferredBook: (it) =>
      index && page ? preferredBookForItem(it, index, page) : undefined,
    canonicalOwnedPaths:
      page?.slug?.startsWith("old-") && ownership
        ? (ownership.primaryOwnedByPage.get(page.slug.slice(4)) ?? null)
        : null,
    ultimateOwnedPaths: ownership?.ultimateOwnedPaths ?? null,
  };
}

function getCompanionFlags(page, pageSlugs, sourceRaw = "") {
  const base = page.slug.replace(/^old-/, "");
  const includesOldTab =
    /\[\[tab\s+Original\]\][\s\S]*?\[\[include\s+old-[^\]]+\]\]/i.test(
      sourceRaw,
    );
  return {
    hasOldCompanion:
      !page.slug.startsWith("old-") &&
      (pageSlugs.has(`old-${base}`) || includesOldTab),
    hasCanonicalCompanion: page.slug.startsWith("old-") && pageSlugs.has(base),
  };
}

function readPageSourceForReconcile(page, context) {
  if (!context || !page.file)
    return { parsedSource: null, tabSlices: new Map() };
  try {
    const raw = context.readSource(page.file);
    return {
      parsedSource: parseSourcePage(raw),
      tabSlices: extractTabSlices(raw),
    };
  } catch {
    return { parsedSource: null, tabSlices: new Map() };
  }
}

function resetPageItemsForRun(page, context) {
  if (context) {
    resetEvidence(page);
    return;
  }
  for (const item of page.items ?? []) delete item.sibling_paths;
}

function applySiblingsAndDiscovery(
  page,
  index,
  context,
  pageSlugs,
  collectedPaths,
  ownership = null,
) {
  let sourceRaw = "";
  if (context && page.file) {
    try {
      sourceRaw = context.readSource(page.file);
    } catch {
      sourceRaw = "";
    }
  }
  const { parsedSource, tabSlices } = readPageSourceForReconcile(page, context);
  const companionFlags = getCompanionFlags(page, pageSlugs, sourceRaw);
  const helpers = buildSiblingHelpers(pageSlugs, index, page, ownership);
  populatePageSiblings(page, index, tabSlices, companionFlags, helpers);
  if (!parsedSource) return;
  const discovered = discoverMissingPageItems(
    { ...page, repo_paths: [...collectedPaths] },
    index,
    parsedSource,
    tabSlices,
    companionFlags,
    helpers,
  );
  if (discovered.length === 0) return;
  page.items ??= [];
  page.items.push(...discovered);
}

function collectInitialPagePaths(page, index, pageSlugs) {
  const collectedPaths = new Set(
    (page.repo_paths ?? []).filter((p) =>
      isValidInheritedRecord(index.byRelRepo.get(p), page, null, pageSlugs),
    ),
  );
  for (const p of findPageLevelMatches(page, index)) collectedPaths.add(p);
  return collectedPaths;
}

function reconcilePagePrimaryItems(page, index, context, pageSlugs) {
  fixSourceTitles(page);
  if (page.status === "meta" || page.status === "out-of-scope") {
    closeExcludedItems(page);
    return null;
  }
  const prevStatus = page.status;
  resetPageItemsForRun(page, context);
  closeEmptyContainerItems(page);
  const collectedPaths = collectInitialPagePaths(page, index, pageSlugs);
  for (const item of page.items ?? []) {
    reconcileSingleItem(page, item, index, pageSlugs);
  }
  if (context) {
    settleEvidence(page, collectedPaths, context);
    checkNameMatches(page, context);
    markOtherEditions(page.items, pageEditionGaps(page, context));
  }
  return { prevStatus, collectedPaths };
}

function buildOwnershipSets(pages) {
  const primaryOwnedByPage = new Map();
  const ultimateOwnedPaths = new Set();
  for (const page of pages) {
    if (page.status === "meta" || page.status === "out-of-scope") continue;
    const owned = new Set();
    for (const item of page.items ?? []) {
      if (!item.repo_path) continue;
      owned.add(item.repo_path);
      if (
        !page.slug.startsWith("old-") &&
        item.repo_path.startsWith("src/content/ultimate-spheres-of-power/")
      ) {
        ultimateOwnedPaths.add(item.repo_path);
      }
    }
    primaryOwnedByPage.set(page.slug, owned);
  }
  return { primaryOwnedByPage, ultimateOwnedPaths };
}

function finalizePageSiblingsAndStatus(
  page,
  state,
  index,
  context,
  pageSlugs,
  ownership,
) {
  applySiblingsAndDiscovery(
    page,
    index,
    context,
    pageSlugs,
    state.collectedPaths,
    ownership,
  );
  addItemPaths(page, state.collectedPaths);
  const repoPaths = [...state.collectedPaths].sort((a, b) =>
    comparePageMatchPaths(a, b, page.slug, index),
  );
  page.repo_paths = repoPaths;
  closeExcludedItems(
    page,
    (item) => POINTER_ITEMS.has(`${page.slug}:${item.id}`),
    true,
  );
  page.status = derivePageStatus(page, repoPaths);
  updatePortedPageNotes(page, state.prevStatus, page.status);
}

/** An `unverified` item is not a confirmed gap, so it does not hold a page. */
const UNCOUNTED_STATUSES = new Set(["out-of-scope", "unverified"]);

function derivePageStatus(page, repoPaths) {
  const items = (page.items ?? []).filter(
    (i) => !UNCOUNTED_STATUSES.has(i.status),
  );
  if (items.length === 0) return repoPaths.length > 0 ? "ported" : "missing";
  const ported = items.filter((i) => i.status === "ported").length;
  if (ported === items.length) return "ported";
  const hasPartial = items.some((i) => i.status === "partial");
  return ported > 0 || hasPartial || repoPaths.length > 0
    ? "partial"
    : "missing";
}

/** The counts of the current run; older prose goes stale. */
function buildReconciledNote(page) {
  const items = (page.items ?? []).filter((i) => i.status !== "out-of-scope");
  const count = (status) => items.filter((i) => i.status === status).length;
  const open = ["partial", "unverified"]
    .filter((status) => count(status) > 0)
    .map((status) => `, ${count(status)} ${status}`);
  return `Reconciled against src/content/: ${count("ported")}/${items.length} extracted item(s) ported (${count("missing")} missing${open.join("")}).`;
}

function formatPortedNote(page) {
  const count = (page.items ?? []).filter((i) => i.status === "ported").length;
  return `Reconciled against src/content/: all ${count || 1} extracted item(s) ported.`;
}

function updatePortedPageNotes(page, prevStatus, nextStatus) {
  const fixedNote = FIXED_PAGE_NOTES.get(page.slug);
  if (fixedNote) {
    page.notes = fixedNote;
    return;
  }
  if (page.category === "example-build" && nextStatus === "ported") {
    page.notes = `Ported in Phase 3 as live community example-build article at src/content/spheres-of-power-wiki/${page.system}/articles/${page.slug}.md (grouped under Example Builds on /pages/).`;
    return;
  }
  if ((page.items ?? []).some((i) => i.status !== "out-of-scope")) {
    page.notes = buildReconciledNote(page);
  } else if (prevStatus !== "ported" && nextStatus === "ported") {
    page.notes = formatPortedNote(page);
  }
}

// ─── Rollups & Queues ─────────────────────────────────────────────────────────

function incrementCounter(obj, key) {
  obj[key] = (obj[key] ?? 0) + 1;
}

function incrementNested(obj, k1, k2) {
  obj[k1] ??= {};
  obj[k1][k2] = (obj[k1][k2] ?? 0) + 1;
}

function sortObjectKeys(obj) {
  const out = {};
  for (const key of Object.keys(obj).sort()) {
    const val = obj[key];
    const isPlainObj =
      val !== null && typeof val === "object" && !Array.isArray(val);
    out[key] = isPlainObj ? sortObjectKeys(val) : val;
  }
  return out;
}

function tallyPage(acc, p) {
  incrementCounter(acc.pagesByStatus, p.status);
  if (p.shard && p.shard !== OUT_OF_SCOPE_PRESCAN_SHARD) {
    incrementCounter(acc.auditedPagesByStatus, p.status);
  }
  incrementCounter(acc.pagesBySystem, p.system);
  incrementNested(acc.pagesBySystemStatus, p.system, p.status);
  incrementNested(acc.pagesBySystemCategory, p.system, p.category);
  incrementNested(acc.pagesByCategoryStatus, p.category, p.status);

  for (const item of p.items ?? []) {
    acc.itemsTotal++;
    incrementCounter(acc.itemsByStatus, item.status);
    incrementNested(acc.itemsBySystemStatus, p.system, item.status);
    incrementNested(acc.itemsByKindStatus, item.kind ?? "other", item.status);
  }
}

function computeSummary(pages, index, prevSummary) {
  const acc = {
    pagesByStatus: {},
    auditedPagesByStatus: {},
    pagesBySystem: {},
    pagesBySystemStatus: {},
    pagesBySystemCategory: {},
    pagesByCategoryStatus: {},
    itemsByStatus: {},
    itemsBySystemStatus: {},
    itemsByKindStatus: {},
    itemsTotal: 0,
  };
  for (const page of pages) tallyPage(acc, page);

  return {
    pages_by_status: sortObjectKeys(acc.pagesByStatus),
    audited_pages_by_status: sortObjectKeys(acc.auditedPagesByStatus),
    pages_by_system: sortObjectKeys(acc.pagesBySystem),
    pages_by_system_status: sortObjectKeys(acc.pagesBySystemStatus),
    pages_by_system_category: sortObjectKeys(acc.pagesBySystemCategory),
    pages_by_category_status: sortObjectKeys(acc.pagesByCategoryStatus),
    items_total: acc.itemsTotal,
    items_by_status: sortObjectKeys(acc.itemsByStatus),
    items_by_system_status: sortObjectKeys(acc.itemsBySystemStatus),
    items_by_kind_status: sortObjectKeys(acc.itemsByKindStatus),
    repo_content_by_system: sortObjectKeys(index.liveBySystem),
    staged_sibling_content_by_system: sortObjectKeys(index.stagedBySystem),
    out_of_scope_sibling_systems: prevSummary.out_of_scope_sibling_systems,
    out_of_scope_discovered_in_audited_shards:
      prevSummary.out_of_scope_discovered_in_audited_shards,
  };
}

function countByStatus(items, status) {
  return items.filter((item) => item.status === status).length;
}

function toQueueRow(page) {
  const items = page.items ?? [];
  return {
    slug: page.slug,
    title: page.title,
    system: page.system,
    category: page.category,
    base_class: page.base_class ?? null,
    status: page.status,
    source_books: page.source_books ?? [],
    items_total: items.length,
    items_ported: countByStatus(items, "ported"),
    items_partial: countByStatus(items, "partial"),
    items_missing: countByStatus(items, "missing"),
    notes: page.notes ?? "",
  };
}

function pickQueueForUncategorizedPage(page) {
  const byCategory = {
    sphere: "p0_core_sphere_parity_gaps",
    feats: "p1_feats_partial_and_missing",
    traditions: "p1_traditions_drawbacks_oaths_traits_virtues",
    oaths: "p1_traditions_drawbacks_oaths_traits_virtues",
    "prestige-class": "p2_prestige_classes",
    "example-build": "p4_example_builds",
    rules: "p2_core_rules_and_subsystems",
    guide: "p2_core_rules_and_subsystems",
    templates: "p2_core_rules_and_subsystems",
    archetype:
      page.system === "pf1e"
        ? "p2_pf1e_and_other_archetypes"
        : "p2_spheres_class_archetypes",
    class:
      page.system === "power"
        ? "p0_power_core_classes_and_feature_collisions"
        : "p1_might_guile_champions_classes_and_traits",
    "class-subpage": "p1_might_guile_champions_classes_and_traits",
  };
  return (
    byCategory[page.category] ?? "p3_items_races_fcb_class_options_bestiary"
  );
}

function isOpenQueuePage(page) {
  return page?.status === "missing" || page?.status === "partial";
}

function retainExistingQueueRows(rows, pageBySlug, assigned) {
  const kept = [];
  for (const row of rows) {
    const page = pageBySlug.get(row.slug);
    if (!isOpenQueuePage(page)) continue;
    kept.push(toQueueRow(page));
    assigned.add(page.slug);
  }
  return kept;
}

function appendUnassignedQueuePages(nextQueues, pages, assigned) {
  for (const page of pages) {
    if (!isOpenQueuePage(page) || assigned.has(page.slug)) continue;
    const queueName = pickQueueForUncategorizedPage(page);
    nextQueues[queueName] ??= [];
    nextQueues[queueName].push(toQueueRow(page));
    assigned.add(page.slug);
  }
}

function refreshActionableQueues(prevQueues, pages) {
  const pageBySlug = new Map(pages.map((p) => [p.slug, p]));
  const nextQueues = {};
  const assigned = new Set();

  for (const [queueName, rows] of Object.entries(prevQueues)) {
    nextQueues[queueName] = retainExistingQueueRows(rows, pageBySlug, assigned);
  }
  appendUnassignedQueuePages(nextQueues, pages, assigned);

  return nextQueues;
}

// ─── Markdown Report Renderer ─────────────────────────────────────────────────

function formatNum(n) {
  return Number(n ?? 0).toLocaleString("en-US");
}

function formatStatusRow(label, counts) {
  const ported = counts.ported ?? 0;
  const partial = counts.partial ?? 0;
  const missing = counts.missing ?? 0;
  const meta = counts.meta ?? 0;
  const oos = counts["out-of-scope"] ?? 0;
  const total = ported + partial + missing + meta + oos;
  return `| ${label} | ${formatNum(ported)} | ${formatNum(partial)} | ${formatNum(missing)} | ${formatNum(meta)} | ${formatNum(oos)} | **${formatNum(total)}** |`;
}

function renderSystemStatusRows(bySystemStatus) {
  const labels = [
    ["power", "Spheres of Power (`power`)"],
    ["might", "Spheres of Might (`might`)"],
    ["guile", "Spheres of Guile (`guile`)"],
    ["champions", "Champions of the Spheres (`champions`)"],
    ["pf1e", "PF1e Carrier / Non-Sphere (`pf1e`)"],
    ["multi", "Multi-System Spheres (`multi`)"],
    ["meta", "Wiki Meta & Templates (`meta`)"],
    ["out-of-scope", "Non-Spheres Sibling Systems (`out-of-scope`)"],
  ];
  return labels
    .map(([key, label]) => formatStatusRow(label, bySystemStatus[key] ?? {}))
    .join("\n");
}

function renderCategoryStatusRows(byCatStatus) {
  const order = [
    "sphere",
    "class",
    "class-subpage",
    "archetype",
    "prestige-class",
    "feats",
    "traditions",
    "oaths",
    "rules",
    "guide",
    "templates",
    "items",
    "class-options",
    "races",
    "fcb",
    "bestiary",
    "example-build",
    "other",
    "meta",
    "out-of-scope",
  ];
  return order
    .filter((cat) => byCatStatus[cat])
    .map((cat) => formatStatusRow(`\`${cat}\``, byCatStatus[cat]))
    .join("\n");
}

function formatQueueSlugPreview(rows) {
  if (rows.length === 0) return "Cleared";
  const head = rows
    .slice(0, 6)
    .map((r) => `\`${r.slug}\``)
    .join(", ");
  return rows.length > 6 ? `${head}, +${rows.length - 6} more` : head;
}

function renderQueueTable(queues) {
  const meta = [
    ["p0_core_sphere_parity_gaps", "P0: Core Sphere Parity Fixes"],
    [
      "p0_power_core_classes_and_feature_collisions",
      "P0: Power Class-Feature Collisions & Gaps",
    ],
    [
      "p1_might_guile_champions_classes_and_traits",
      "P1: Might, Guile & Champions Classes & Traits",
    ],
    ["p1_feats_partial_and_missing", "P1: Partial & Missing Feat Categories"],
    [
      "p1_traditions_drawbacks_oaths_traits_virtues",
      "P1: Traditions, Oaths, Traits & Virtues",
    ],
    ["p2_core_rules_and_subsystems", "P2: Core Rules & Subsystems"],
    ["p2_spheres_class_archetypes", "P2: Spheres Class Archetypes"],
    ["p2_pf1e_and_other_archetypes", "P2: PF1e Carrier Archetypes"],
    ["p2_prestige_classes", "P2: Prestige Classes"],
    [
      "p3_items_races_fcb_class_options_bestiary",
      "P3: Items, Races, FCBs, Class Options & Bestiary",
    ],
    ["p3_3pp_and_variant_spheres", "P3: 3PP & Variant Spheres"],
    ["p4_example_builds", "P4: Sample Character Builds"],
  ];
  return meta
    .map(([key, label]) => {
      const rows = queues[key] ?? [];
      const openItems = rows.reduce(
        (sum, r) => sum + r.items_missing + r.items_partial,
        0,
      );
      return `| **${label}** | ${formatNum(rows.length)} | ${formatNum(openItems)} | ${formatQueueSlugPreview(rows)} |`;
    })
    .join("\n");
}

function renderStagedSiblingsTable(summary) {
  const stagedCounts = summary.staged_sibling_content_by_system ?? {};
  const siblingMeta = summary.out_of_scope_sibling_systems ?? {};
  const mapArchiveToStaged = [
    ["mythic-rules", "mythic"],
    ["strange-magic", "strange-magic"],
    ["cthulhu-mythos", "cthulhu-mythos"],
    ["creature-templates", "creature-templates"],
    ["pact-magic", "pact-magic"],
    ["gonzo", "gonzo"],
    ["other-options", "other-options"],
    ["akashic-mysteries", "akashic"],
    ["heroes-of-the-jade-oath", "jade-oath"],
  ];
  return mapArchiveToStaged
    .map(([archiveKey, stagedKey]) => {
      const info = siblingMeta[archiveKey] ?? { label: archiveKey, pages: 0 };
      const files = stagedCounts[stagedKey] ?? 0;
      return `| ${info.label} (\`${stagedKey}\`) | ${formatNum(info.pages)} | ${formatNum(files)} | Staged in \`src/content/\`; excluded from live Spheres routes & search (SPEC V92/V94) |`;
    })
    .join("\n");
}

function sumValues(record) {
  return Object.values(record ?? {}).reduce((a, b) => a + b, 0);
}

/** Render a concise, accurate `docs/wikidot-inventory.md` from reconciled JSON. */
export function renderInventoryMarkdown(inv) {
  const s = inv.summary;
  const p = s.pages_by_status;
  const a = s.audited_pages_by_status ?? {};
  const i = s.items_by_status;
  const liveTotal = sumValues(s.repo_content_by_system);
  const stagedTotal = sumValues(s.staged_sibling_content_by_system);
  const auditedTotal = sumValues(a);
  const buildLines = inv.pages
    .filter((pg) => pg.category === "example-build")
    .sort((x, y) => x.slug.localeCompare(y.slug))
    .map(
      (b) =>
        `- \`${b.slug}\` (\`${b.system}\`) — \`${b.repo_paths?.[0] ?? ""}\``,
    )
    .join("\n");
  const liveSystemLines = Object.entries(s.repo_content_by_system)
    .map(
      ([sys, count]) =>
        `| \`${sys}\` | ${formatNum(count)} | Live Spheres / carrier content |`,
    )
    .join("\n");

  return [
    "# Wikidot Archive Master Inventory",
    "",
    `This document compares all **${formatNum(inv.meta.archive_pages_total)}** top-level \`.txt\` pages in the Spheres of Power Wikidot archive against \`src/content/\` at the last reconciliation (**${formatNum(inv.meta.repo_content_files_total)}** Markdown files total: **${formatNum(liveTotal)}** live Spheres & PF1e entries + **${formatNum(stagedTotal)}** staged non-Spheres sibling entries).`,
    "",
    `The full machine-readable inventory with all ${formatNum(inv.meta.archive_pages_total)} pages and ${formatNum(s.items_total)} extracted items lives in [\`docs/wikidot-inventory.json\`](./wikidot-inventory.json).`,
    "",
    "## Executive Summary",
    "",
    "| Metric | Ported | Partial | Missing | Unverified | Meta / Out-of-Scope | Total |",
    "|---|---:|---:|---:|---:|---:|---:|",
    `| **All archive pages** | ${formatNum(p.ported)} | ${formatNum(p.partial)} | ${formatNum(p.missing)} | - | ${formatNum((p.meta ?? 0) + (p["out-of-scope"] ?? 0))} | **${formatNum(inv.meta.archive_pages_total)}** |`,
    `| **Audited shard pages (${formatNum(auditedTotal)})** | ${formatNum(a.ported)} | ${formatNum(a.partial)} | ${formatNum(a.missing)} | - | ${formatNum((a.meta ?? 0) + (a["out-of-scope"] ?? 0))} | **${formatNum(auditedTotal)}** |`,
    `| **Extracted Spheres items** | ${formatNum(i.ported)} | ${formatNum(i.partial)} | ${formatNum(i.missing)} | ${formatNum(i.unverified ?? 0)} | ${formatNum(i["out-of-scope"])} | **${formatNum(s.items_total)}** |`,
    "",
    "### How an Item Gets Its Status",
    "",
    "- An item is `ported` when it has its own entry, or when the words of its source block are in the files of the same page, owner, or sphere. A name match alone does not mark an item `ported` when the match is a whole page or a casting tradition with another name.",
    "- `partial` or `missing` means that a text check or a book edition check did not find all of the item. Confirm the gap against the archive before you port it.",
    "- `unverified` means that no source block or page text proves the match. It is not a confirmed gap. See **Unverified Items**.",
    "- Items that have an `evidence` field are checked again on each run that has the archive.",
    "- These checks are automatic text matches, not a verbatim comparison. A small loss, such as a short sentence, a table row, a prerequisite line, or a changed phrase, can pass. A reworded passage can show as `partial`. The exact rules are in `scripts/lib/inventory-evidence.mjs`.",
    "",
    "## Rollup by System and Status",
    "",
    "| System | Ported | Partial | Missing | Meta | Out-of-Scope | Total Pages |",
    "|---|---:|---:|---:|---:|---:|---:|",
    renderSystemStatusRows(s.pages_by_system_status),
    "",
    "## Rollup by Content Category",
    "",
    "| Category | Ported | Partial | Missing | Meta | Out-of-Scope | Total |",
    "|---|---:|---:|---:|---:|---:|---:|",
    renderCategoryStatusRows(s.pages_by_category_status),
    "",
    "## Live vs. Staged Content Inventory (`src/content/`)",
    "",
    "| System Bucket | Markdown Files | Live Search / Routes |",
    "|---|---:|---|",
    liveSystemLines,
    `| **Live subtotal** | **${formatNum(liveTotal)}** | Indexed & routed |`,
    `| **Staged sibling systems (9 archives)** | **${formatNum(stagedTotal)}** | Staged only — parked under \`#170\` (SPEC V92/V94) |`,
    `| **Total \`src/content/\` Markdown files** | **${formatNum(inv.meta.repo_content_files_total)}** | Verified by \`scripts/validate.mjs\` |`,
    "",
    "## Sample Character Builds (22 of 22 Ported)",
    "",
    "All 22 Wikidot example builds are live in `src/content/spheres-of-power-wiki/{system}/articles/` and grouped under **Example Builds** on `/pages/`:",
    "",
    buildLines,
    "",
    ...renderGapSections(inv),
    "## Remaining Actionable Queues",
    "",
    "| Priority Queue | Open Pages | Open Items | Representative Open Slugs |",
    "|---|---:|---:|---|",
    renderQueueTable(inv.actionable_queues),
    "",
    "## Parked Roadmap Items",
    "",
    "These two roadmap tracks are intentionally parked and tracked in `SPEC.md`:",
    "",
    "1. **`#169` — Interactive Build Browser & User Build Uploads (`SPEC.md` T136):** Parked. All 22 Wikidot example builds now ship as static community articles in `spheres-of-power-wiki` under the `Example Builds` topic filter on `/pages/` while respecting `pub:spheres-of-power-wiki-community` publisher visibility in `/preferences/`.",
    "2. **`#170` — Partner Mini-Wikis for Staged Sibling Archives (`SPEC.md` T137, V92/V94):** Parked. All 9 non-Spheres sibling archives are staged under `STAGED_SYSTEMS` in `src/content/` so no archive material is lost, while primary Spheres routes and Pagefind search remain strictly Spheres-only per SPEC V92/V94.",
    "",
    "### Staged Non-Spheres Sibling Archives (`#170`)",
    "",
    "| Sibling Archive (`STAGED_SYSTEMS`) | Archive Pages | Staged `.md` Files | Status |",
    "|---|---:|---:|---|",
    renderStagedSiblingsTable(s),
    "",
  ].join("\n");
}

function buildUpdatedMeta(prevMeta, totalFiles, pages, summary) {
  return {
    ...prevMeta,
    generated_at: "2026-12-12T00:00:00Z",
    repo_branch: "parity/inventory-audit",
    repo_base_commit: "4c23775df",
    repo_base_ref: "origin/main",
    archive_pages_total: pages.length,
    audited_pages_total: sumValues(summary.audited_pages_by_status),
    ...(prevMeta.out_of_scope_sibling_prescan_total != null
      ? {
          out_of_scope_sibling_prescan_total: pages.filter(
            (p) => p.shard === OUT_OF_SCOPE_PRESCAN_SHARD,
          ).length,
        }
      : {}),
    repo_content_files_total: totalFiles,
    merged_prs_included: [
      ...new Set([
        ...(prevMeta.merged_prs_included ?? []),
        "PR #171 (8dd2f4d1d): Phase 1 — editionCounterparts.ts, EditionSwitcher on Power routes, Original guides, community wiki book",
        "PR #172 (de0d37fb8): Phase 2A — Polished as default Spheres of Power edition engine",
        "PR #173 (a130ff134): Phase 2B — Polished Dark Sphere & DRS Defiant Magic",
        "Phase 3: Deprecated Pilot Sphere, all 22 live Example Build articles, /pages/ Example Builds grouping, and live src/content/ inventory refresh",
      ]),
    ],
    audit_method: `Deterministic reconciliation of all ${formatNum(pages.length)} archived Wikidot pages and ${formatNum(summary.items_total)} extracted items against src/content/ via scripts/reconcile-wikidot-inventory.mjs: entry matches, then source-text evidence from the archive for open and page-level items, then multi-edition siblings, sub-item discovery, and a dropped-paragraph check.`,
  };
}

function openEvidenceContext(index, contentDir, archiveDir, required) {
  if (!archiveDir || !fs.existsSync(archiveDir)) {
    if (!required) return null;
    throw new Error(
      `Archive not found at ${archiveDir}: nothing is written. Pass --archive <pages dir>.`,
    );
  }
  const repoRoot = path.resolve(contentDir, "../..");
  return createEvidenceContext(index, { repoRoot, archiveDir });
}

function collectAlternateVersions(pages, context) {
  const rows = [];
  for (const page of pages) {
    if (page.status === "meta" || page.status === "out-of-scope") continue;
    const versions = missingAlternateVersions(page, page.repo_paths, context);
    for (const version of versions) {
      rows.push({
        slug: page.slug,
        version: version.tab,
        coverage: Number(version.coverage.toFixed(2)),
      });
    }
  }
  return rows;
}

const GAP_KINDS = [
  "rules",
  "favored-class",
  "archetype-summary",
  "role-flavor",
  "tradition",
  "level-header",
];

/** Source paragraphs that no content file holds, grouped by page. */
function collectTextGaps(pages, context) {
  const rows = [];
  const byKind = Object.fromEntries(GAP_KINDS.map((kind) => [kind, 0]));
  for (const page of pages) {
    if (page.status === "meta" || page.status === "out-of-scope") continue;
    const paragraphs = pageTextGaps(page, context).map((paragraph) =>
      // Traditions are stored as structured data, so their wording can differ.
      page.category === "traditions"
        ? { ...paragraph, kind: "tradition" }
        : paragraph,
    );
    if (paragraphs.length === 0) continue;
    for (const paragraph of paragraphs) byKind[paragraph.kind]++;
    rows.push({ slug: page.slug, category: page.category, paragraphs });
  }
  return { by_kind: byKind, pages: rows };
}

/** Names that a page's book tab defines but that book has no entry for. */
function collectEditionGaps(pages, context) {
  return pages
    .filter((page) => page.status !== "meta" && page.status !== "out-of-scope")
    .flatMap((page) =>
      pageEditionGaps(page, context).map(({ key, ...gap }) => ({
        slug: page.slug,
        ...gap,
      })),
    );
}

/**
 * A hub page repeats entries of other pages, and an out-of-scope page is not
 * Spheres content. Their items are listed, but they are not open work.
 */
function closeExcludedItems(
  page,
  excluded = () => true,
  includePorted = false,
) {
  for (const item of page.items ?? []) {
    if (
      !includePorted &&
      item.status !== "missing" &&
      item.status !== "partial"
    ) {
      continue;
    }
    if (!excluded(item)) continue;
    item.excluded_status = item.status;
    item.status = "out-of-scope";
    if (includePorted) {
      item.repo_path = null;
      delete item.matched_path;
      delete item.evidence;
    }
  }
}

/** These items only send the reader to another page, so they hold no rules. */
const POINTER_ITEMS = new Set([
  "alchemy:note-crafting-alchemical-items",
  "metamagic-feats:metamagic-apparatuses",
  "old-fate:ordained-hunter",
  "spellzones:develop-spellzone",
  "wild-magic:wild-surge",
  "wild-magic:wild-magic-drawback",
  "old-wild-magic:wild-magic-drawback",
]);

/**
 * Empty structural headings, JS-only generators, PF1e carrier stubs, and
 * stat-block/sub-label rows whose children or target pages have their own rows.
 * Closed before matching so evidence never attaches them to one child file.
 */
const EMPTY_CONTAINER_ITEMS = new Set([
  "old-technomancy:program-talents",
  "eliciter:list-of-emotions",
  "hedgewitch:list-of-paths",
  "wraith:list-of-haunt-paths",
  "martial-beast:martial-beast-combat-training",
  "masterwork-chronicler:blended-training-addendum",
  "mastermind:5th-level",
  "mastermind:8th-level",
  "mastermind:11th-level",
  "mastermind:14th-level",
  "mastermind:17th-level",
  "agent:agent-agent-conspiracies",
  "agent:agent-agent-ploys",
  "conscript:conscript-sphere-barroom",
  "conscript:conscript-sphere-gladiator",
  "old-alteration:transformations",
  "old-alteration:limbs",
  "old-alteration:speech",
  "old-alteration:speed",
  "old-alteration:rock-catching",
  "old-mind:lesser-charm",
  "old-mind:greater-charm",
  "old-mind:lesser-cloud",
  "old-mind:greater-cloud",
  "old-mind:powerful-cloud",
  "old-apparatuses:metamagic-apparatuses",
  "old-apparatuses:wiki-apparatuses",
  "old-armor:new-armor",
  "old-charms:radiant-tattoos",
  "old-charms:wiki-items",
  "old-compounds:wiki-items",
  "old-implements:new-implement-special-abilities",
  "old-marvelous-items:wiki-items",
  "old-scrolls:wiki-items",
  "old-spell-engines:wiki-items",
  "old-summoning-orbs:summoning-orbs-scaling-magic-item",
  "old-weapons:wiki-weapons",
  "old-wild-magic:universal-wild-magic-generator",
  "old-wild-magic:cantrip-wild-magic-generator",
  "old-wild-magic:major-event-generator",
  "wild-magic:wild-magic-core-rules",
  "old-wild-magic:wild-magic-core-rules",
  "old-wild-magic:wild-magic",
  "old-armor:armor",
  "old-weapons:ammunition",
  "old-weapons:weapons",
  "old-nature:antagonized-condition",
]);

/**
 * Reconcile the inventory JSON object in-memory against `src/content/`.
 * `requireArchive` makes a missing archive an error instead of skipping evidence.
 *
 * @param {any} prevInventory
 * @param {string} [contentDir]
 * @param {{ archiveDir?: string, requireArchive?: boolean }} [options]
 */
export function reconcileInventoryData(
  prevInventory,
  contentDir = CONTENT_DIR,
  { archiveDir, requireArchive = false } = {},
) {
  const index = buildContentIndex(contentDir);
  const context = openEvidenceContext(
    index,
    contentDir,
    archiveDir,
    requireArchive,
  );
  const inv = structuredClone(prevInventory);
  if (context) {
    const seedHelpers = {
      isRootItem: isRootPageItem,
      resolveCandidate: resolveItemPath,
      contentDir,
    };
    seedMissingOldPages(inv, index, context.archiveDir, seedHelpers);
    seedMissingCanonicalPages(inv, index, context.archiveDir, seedHelpers);
    seedMissingArchivePages(inv, index, context.archiveDir, seedHelpers);
  }
  const pageSlugs = new Set(inv.pages.map((p) => p.slug));
  const primaryStates = new Map();
  for (const page of inv.pages) {
    const state = reconcilePagePrimaryItems(page, index, context, pageSlugs);
    if (state) primaryStates.set(page, state);
  }
  const ownership = buildOwnershipSets(inv.pages);
  for (const [page, state] of primaryStates) {
    finalizePageSiblingsAndStatus(
      page,
      state,
      index,
      context,
      pageSlugs,
      ownership,
    );
  }

  if (context) {
    for (const page of resolveValidatedPartials(inv.pages, context)) {
      const prevStatus = page.status;
      page.status = derivePageStatus(page, page.repo_paths ?? []);
      updatePortedPageNotes(page, prevStatus, page.status);
    }
    inv.alternate_versions = collectAlternateVersions(inv.pages, context);
    inv.text_gaps = collectTextGaps(inv.pages, context);
    inv.edition_gaps = collectEditionGaps(inv.pages, context);
  }
  inv.summary = computeSummary(inv.pages, index, inv.summary);
  inv.actionable_queues = refreshActionableQueues(
    inv.actionable_queues,
    inv.pages,
  );
  inv.meta = buildUpdatedMeta(
    inv.meta,
    index.totalFiles,
    inv.pages,
    inv.summary,
  );

  return inv;
}

function formatReconcileSummary(next) {
  const p = next.summary.pages_by_status;
  const i = next.summary.items_by_status;
  const pagePart = `ported=${p.ported ?? 0}, partial=${p.partial ?? 0}, missing=${p.missing ?? 0}, meta=${p.meta ?? 0}, out-of-scope=${p["out-of-scope"] ?? 0}`;
  const itemPart = `ported=${i.ported ?? 0}, partial=${i.partial ?? 0}, missing=${i.missing ?? 0}`;
  return `Reconciled inventory: pages (${pagePart}); audited=${sumValues(next.summary.audited_pages_by_status)}; items (${itemPart}); content files=${next.meta.repo_content_files_total}.`;
}

function main() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      archive: { type: "string", default: DEFAULT_ARCHIVE_DIR },
    },
  });
  const write = values.write && !values["dry-run"];
  const prev = JSON.parse(fs.readFileSync(INVENTORY_JSON_PATH, "utf8"));
  const next = reconcileInventoryData(prev, CONTENT_DIR, {
    archiveDir: values.archive,
    requireArchive: write,
  });
  const markdown = renderInventoryMarkdown(next);

  console.log(formatReconcileSummary(next));

  if (write) {
    fs.writeFileSync(
      INVENTORY_JSON_PATH,
      `${JSON.stringify(next, null, 2)}\n`,
      "utf8",
    );
    fs.writeFileSync(INVENTORY_MD_PATH, markdown, "utf8");
    console.log(
      "Wrote docs/wikidot-inventory.json and docs/wikidot-inventory.md.",
    );
  } else {
    console.log(
      "Dry-run mode: no files written. Pass --write to update docs/wikidot-inventory.*.",
    );
  }
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main();
}
