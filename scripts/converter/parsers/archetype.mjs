/**
 * Archetype & Alternate Class Feature (ACF) Wikidot -> Markdown parser.
 *
 * Zero-config across Power, Might, Guile, Champions, PF1e carrier, Original
 * (`old-*`), and `[[tab Gleam of Eternity]]` pages. Dynamically scans
 * `src/content/` for classes, class-features, and spheres so `className`,
 * `replaces`, and `alters` resolve to canonical IDs.
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import {
  prepareParserInput,
  resolveEditionField,
  resolveExistingBookOnWeakFallback,
} from "../core/edition.mjs";
import {
  extractDtrpgIds,
  isKnownCitationToken,
  listSubdirectories,
  resolveBookFromSource,
} from "../core/lexicon.mjs";
import {
  convertWikidotToMarkdown,
  extractEditionTabs,
  listSphereIdsInDir,
  normalizeQuotes,
  preprocessWikidotBlocks,
  slugifyId,
  stripWikidotColor,
} from "../core/markup.mjs";

const ABILITY_TYPE_MAP = {
  ex: "extraordinary",
  su: "supernatural",
  sp: "spell-like",
};

const EDITION_SWAP_BOOKS = {
  original: {
    replace: "ultimate-spheres-of-power",
    fallback: "spheres-of-power",
  },
  ultimate: {
    replace: "spheres-of-power",
    fallback: "ultimate-spheres-of-power",
  },
};

const OPTION_LIST_HEADING_NAMES = new Set([
  "pactmage patrons",
  "mystic combat",
  "pact invocations",
  "arsenal tricks",
  "swarmheart haunts",
  "technical combinations",
  "avowed pledges",
  "alchemical discoveries",
  "bound spirits",
  "divine works",
  "deeds",
  "rapture powers",
  "withering hexes",
  "nullshaping techniques",
  "agent's deeds",
  "words of creation",
  "avatar tension techniques",
  "umbral tension techniques",
  "psychopomp's arts",
  "guild powers",
  "modified decrees",
]);

const OPTION_LIST_SUFFIX_RE =
  /\b(?:pledges|deeds|discoveries|combinations|tricks|works|secrets|hexes|invocations|powers|techniques|patrons|haunts|arts|rites|mysteries|lessons|stances|maneuvers)$/i;

const SOLO_BOLD_FEATURE_NAMES = new Set([
  "alchemical discoveries",
  "arsenal trick",
  "bone equipment (su)",
  "ebon invocation",
  "iatrogen",
  "sightless invocation",
]);

const COLONLESS_BOLD_FEATURE_NAMES = new Set(["arsenal trick", "iatrogen"]);

const NON_FEATURE_BOLD_PREFIXES = [
  "table:",
  "table ",
  "note:",
  "note -",
  "wiki note:",
  "author's note:",
  "authors note:",
  "example:",
  "examples:",
  "special:",
  "normal:",
  "prerequisite:",
  "prerequisites:",
  "benefit:",
  "benefits:",
  "trigger:",
  "effect:",
  "requirements:",
  "requires:",
  "source:",
  "personal battery use",
  "converting to a variant",
];

const NON_FEATURE_BOLD_NAMES = new Set([
  "note",
  "wiki note",
  "author's note",
  "authors note",
  "example",
  "examples",
  "special",
  "normal",
  "prerequisite",
  "prerequisites",
  "benefit",
  "benefits",
  "trigger",
  "effect",
  "requirements",
  "requires",
  "source",
  "they go where?",
  "isn't this evil?",
  "battered (condition)",
  "grand tradition secrets",
  "wild mage invocations",
  "suggested rogue talents",
  "maneuvers and stances",
  "purchasing samples",
  "entrees",
  "flavors",
]);

const SKIPPED_SECTION_RE =
  /^(?:(?:.*\b)?feats?(?:\s*\[[^\]]+\])?$|favored class options?|\[?\*?https?:\/\/)/i;

const ORDINAL_WORDS = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
};

const BASE_FEATURE_LEVEL_MAP = {
  "pf1e-greater-bloodrage": 11,
  "pf1e-mighty-bloodrage": 20,
};

const COMPOUND_FEATURE_PHRASES = [
  [
    /weapons?\s+and\s+armor\s+proficienc(?:y|ies)/gi,
    "weapon-and-armor-proficiencies",
  ],
  [
    /second\s+and\s+third\s+weapons?\s+selected\s+for\s+finesse\s+training/gi,
    "finesse-training",
  ],
  [/ability\s+to\s+spontaneously\s+cast[^.,;]*/gi, "spontaneous-casting"],
  [/flurry\s+of\s+blows/gi, "flurry-of-blows"],
  [/rogue's\s+edge/gi, "rogues-edge"],
];

const LEVEL_ORDINAL_SRC =
  "(?:\\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth)";

const MULTI_LEVEL_GAINED_RE = new RegExp(
  `\\s+(?:normally\\s+)?(?:gained|granted|chosen|acquired|selected)\\s+at\\s+${LEVEL_ORDINAL_SRC}(?:(?:\\s*,\\s*(?:(?:and|or)\\s+)?|\\s+(?:and|or)\\s+)${LEVEL_ORDINAL_SRC})*\\s*levels?\\b`,
  "gi",
);

const TRAINING_SERIES_RE =
  /\b((?:gun|armor|weapon|swashbuckler\s+weapon)\s+training)\s+(\+?\d+(?:\s*(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)\+?\d+)+)\b/gi;

const SUMMON_SERIES_RE =
  /\bsummon\s+monster\s+([ivx]+(?:\s*(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)[ivx]+)+)\b/gi;

const MALFORMED_STEM_RE =
  /^(?:\d+(?:st|nd|rd|th)?(?:-levels?)?|second(?:-level)?|i|ii|iii|iv|v|vi|vii|viii|ix|x|and|or|one|both|either|bonus|abilities|weapons|feats)$/;

const BAB_PROGRESSION_RULES = [
  ["half", /\b(?:half|1\/2|½|wizard|sorcerer|incanter|witch|scholar)\b/i],
  [
    "3/4",
    /\b(?:3\/4|¾|three-?quarters|cleric|bard|hedgewitch|commander|magus|alchemist|inquisitor|rogue)\b/i,
  ],
  [
    "full",
    /\b(?:full|fighter|paladin|ranger|barbarian|cavalier|armorist|sentinel|conscript)\b|\bequal to (?:her|his|their|[a-z]+ )level\b/i,
  ],
];

const NON_FEATURE_TARGET_SLUGS = new Set([
  "skill-list",
  "class-skills",
  "saving-throws",
  "hit-die",
  "hit-dice",
  "base-attack-bonus",
  "alignment",
  "previous-use",
  "existing-invocation",
  "existing",
  "this",
  "that",
  "it",
  "them",
  "which",
  "who",
  "what",
  "ability",
  "feature",
  "class",
]);

const PF1E_CLASS_SIGNATURES = new Map([
  ["painful-stare", "mesmerist"],
  ["hypnotic-stare", "mesmerist"],
  ["touch-treatment", "mesmerist"],
  ["mental-potency", "mesmerist"],
  ["bold-stare", "mesmerist"],
  ["seamless-guise", "vigilante"],
  ["vigilante-talent", "vigilante"],
  ["vigilante-talents", "vigilante"],
  ["dual-identity", "vigilante"],
  ["fervor", "warpriest"],
  ["blessings", "warpriest"],
  ["sacred-weapon", "warpriest"],
  ["countersong", "bard"],
  ["bardic-performance", "bard"],
  ["inspire-heroics", "bard"],
  ["well-versed", "bard"],
  ["distraction", "bard"],
  ["soothing-song", "bard"],
  ["versatile-performance", "bard"],
  ["lore-master", "bard"],
  ["jack-of-all-trades", "bard"],
  ["bombs", "alchemist"],
  ["mutagen", "alchemist"],
  ["throw-anything", "alchemist"],
  ["discoveries", "alchemist"],
  ["judgment", "inquisitor"],
  ["judgments", "inquisitor"],
  ["second-judgment", "inquisitor"],
  ["third-judgment", "inquisitor"],
  ["true-judgment", "inquisitor"],
  ["monster-lore", "inquisitor"],
  ["discern-lies", "inquisitor"],
  ["stern-gaze", "inquisitor"],
  ["eidolon", "summoner"],
  ["summon-monster", "summoner"],
  ["nature-bond", "druid"],
  ["wild-shape", "druid"],
  ["woodland-stride", "druid"],
  ["trackless-step", "druid"],
  ["gunsmith", "gunslinger"],
  ["pistol-whip", "gunslinger"],
  ["grit", "gunslinger"],
  ["smite-evil", "paladin"],
  ["lay-on-hands", "paladin"],
  ["divine-bond", "paladin"],
  ["mercies", "paladin"],
  ["aura-of-courage", "paladin"],
  ["touch-of-corruption", "antipaladin"],
  ["fiendish-boon", "antipaladin"],
  ["cruelties", "antipaladin"],
  ["sneak-attack", "rogue"],
  ["trapfinding", "rogue"],
  ["rogue-talents", "rogue"],
  ["rogue-talent", "rogue"],
  ["rogue-talents", "rogue"],
  ["rogues-edge", "unchained-rogue"],
  ["finesse-training", "unchained-rogue"],
  ["studied-target", "slayer"],
  ["slayer-talents", "slayer"],
  ["slayers-advance", "slayer"],
  ["panache", "swashbuckler"],
  ["arcane-pool", "magus"],
  ["spellstrike", "magus"],
  ["spell-combat", "magus"],
  ["bloodline", "sorcerer"],
  ["arcane-bond", "wizard"],
  ["arcane-school", "wizard"],
  ["domain", "cleric"],
  ["domains", "cleric"],
  ["domain-bonus-spells", "cleric"],
  ["channel-energy", "cleric"],
  ["spontaneous-casting", "cleric"],
  ["alchemy", "alchemist"],
  ["hex", "witch"],
  ["hexes", "witch"],
  ["patron", "witch"],
  ["familiar", "witch"],
  ["bloodrage", "bloodrager"],
  ["rage-powers", "barbarian"],
  ["greater-rage", "barbarian"],
  ["mighty-rage", "barbarian"],
  ["raging-song", "skald"],
  ["inspired-rage", "skald"],
  ["spell-kenning", "skald"],
  ["phrenic-amplifications", "psychic"],
  ["phrenic-pool", "psychic"],
  ["discipline-spells", "psychic"],
  ["telepathic-bond", "psychic"],
  ["arcanist-exploits", "arcanist"],
  ["arcane-reservoir", "arcanist"],
  ["inspiration", "investigator"],
  ["studied-combat", "investigator"],
  ["revelations", "oracle"],
  ["mystery", "oracle"],
  ["implements", "occultist"],
  ["spirit-animal", "shaman"],
  ["wandering-spirit", "shaman"],
  ["phantom", "spiritualist"],
  ["calm-spirits", "spiritualist"],
  ["kinetic-blast", "kineticist"],
  ["elemental-overflow", "kineticist"],
  ["seance", "medium"],
  ["spirit", "medium"],
  ["animal-focus", "hunter"],
  ["favored-enemy", "ranger"],
  ["favored-terrain", "ranger"],
  ["hunters-bond", "ranger"],
  ["flurry-of-blows", "monk"],
  ["furry-of-blows", "monk"],
  ["monk-bonus-feats", "monk"],
  ["resolve", "samurai"],
  ["brawlers-flurry", "brawler"],
  ["brawlers-strike", "brawler"],
  ["martial-flexibility", "brawler"],
  ["knockout-blow", "brawler"],
  ["armor-training", "fighter"],
  ["armor-training-1", "fighter"],
  ["armor-mastery", "fighter"],
  ["weapon-training", "fighter"],
  ["bravery", "fighter"],
  ["accelerate", "voyager"],
  ["stored-power", "voyager"],
  ["voyager-knowledge", "voyager"],
  ["astral-voyager", "voyager"],
  ["manifestation-of-speed", "voyager"],
  ["fate-in-flux", "voyager"],
  ["spirit-of-many", "vitalist"],
  ["request-aid", "vitalist"],
  ["transfer-wounds", "vitalist"],
  ["collective", "vitalist"],
  ["elude-attacks", "wilder"],
  ["wild-surge", "wilder"],
  ["surging-euphoria", "wilder"],
  ["astral-suit", "aegis"],
  ["mind-blade", "soulknife"],
]);

const contentIndexCache = new Map();

/**
 * @typedef {{ id: string, name: string, system: string, book: string }} ClassMeta
 * @typedef {{ ids: Set<string>, lookup: Map<string, string> }} ClassFeatureIndex
 * @typedef {{
 *   classes: Map<string, ClassMeta>,
 *   classNameAliases: Map<string, string>,
 *   classFeaturesByClass: Map<string, ClassFeatureIndex>,
 *   featureStemToClasses: Map<string, Set<string>>,
 *   knownSpheres: Set<string>,
 * }} ArchetypeContentIndex
 * @typedef {{
 *   relPath: string,
 *   frontmatter: {
 *     id: string,
 *     name: string,
 *     className?: string,
 *     archetypeId?: string,
 *     edition?: string,
 *     level?: number,
 *     replaces?: string[],
 *     alters?: string[],
 *     mutuallyExclusive?: boolean,
 *     classOverrides?: Record<string, string>,
 *     isAlternateClassFeature?: boolean,
 *     spheres?: string[],
 *     tags: string[],
 *   },
 *   body: string,
 *   sourceBlock?: string,
 * }} PlannedArchetypeItem
 */

// ─── Dynamic Content Directory Scanning ──────────────────────────────────────

function readFrontmatterQuick(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 8192);
  const fmMatch = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return {};
  try {
    const parsed = parseYaml(fmMatch[1]);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function listFilesRecursive(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) results.push(...listFilesRecursive(fullPath));
    else if (entry.isFile() && entry.name.endsWith(".md")) {
      results.push(fullPath);
    }
  }
  return results;
}

function addFeatureAliasVariants(
  lookup,
  stem,
  featureId,
  stemToClasses,
  className,
) {
  if (!stem) return;
  const variants = [stem];
  const swaps = [
    [/-proficiencies$/, "-proficiency"],
    [/-proficiency$/, "-proficiencies"],
    [/s$/, ""],
    [/([^s])$/, "$1s"],
  ];
  for (const [re, rep] of swaps) {
    const alt = stem.replace(re, rep);
    if (alt && !variants.includes(alt)) variants.push(alt);
  }
  for (const variant of variants) {
    if (!lookup.has(variant)) lookup.set(variant, featureId);
    if (stemToClasses) {
      const clsSet = stemToClasses.get(variant) ?? new Set();
      clsSet.add(className);
      stemToClasses.set(variant, clsSet);
    }
  }
}

function registerClassFeature(index, className, featureId, featureName) {
  let entry = index.classFeaturesByClass.get(className);
  if (!entry) {
    entry = { ids: new Set(), lookup: new Map() };
    index.classFeaturesByClass.set(className, entry);
  }
  entry.ids.add(featureId);
  entry.lookup.set(featureId, featureId);

  const prefix = `${className}-`;
  const noPrefix = featureId.startsWith(prefix)
    ? featureId.slice(prefix.length)
    : featureId;
  const noTag = noPrefix.replace(/-(?:ex|su|sp|ps)$/, "");
  const nameSlug = featureName ? slugifyId(featureName) : "";

  for (const stem of [noPrefix, noTag, nameSlug]) {
    addFeatureAliasVariants(
      entry.lookup,
      stem,
      featureId,
      index.featureStemToClasses,
      className,
    );
  }
}

function registerClassEntry(index, book, sys, filePath) {
  const fm = readFrontmatterQuick(filePath);
  if (fm.modifies) return;
  const id = path.basename(filePath, ".md");
  const name = typeof fm.name === "string" ? fm.name.trim() : id;
  const prev = index.classes.get(id);
  if (!prev || (prev.system === "pf1e" && sys !== "pf1e")) {
    index.classes.set(id, { id, name, system: sys, book });
  }
  index.classNameAliases.set(id, id);
  index.classNameAliases.set(slugifyId(name), id);
  index.classNameAliases.set(name.toLowerCase(), id);
}

function scanBookSystemDir(index, book, sys, sysDir) {
  for (const fp of listFilesRecursive(path.join(sysDir, "classes"))) {
    registerClassEntry(index, book, sys, fp);
  }
  for (const fp of listFilesRecursive(path.join(sysDir, "class-features"))) {
    const fm = readFrontmatterQuick(fp);
    if (fm.modifies) continue;
    const rel = path.relative(path.join(sysDir, "class-features"), fp);
    const parts = rel.split(path.sep);
    const className =
      typeof fm.className === "string"
        ? fm.className.trim()
        : parts.length >= 2
          ? parts[0]
          : "";
    if (!className) continue;
    const featureId = path.basename(fp, ".md");
    const featureName = typeof fm.name === "string" ? fm.name.trim() : "";
    registerClassFeature(index, className, featureId, featureName);
  }
  for (const id of listSphereIdsInDir(path.join(sysDir, "spheres"))) {
    index.knownSpheres.add(id);
  }
}

function scanArchetypeContentIndex(contentDir) {
  if (!contentDir) {
    return {
      classes: new Map(),
      classNameAliases: new Map(),
      classFeaturesByClass: new Map(),
      featureStemToClasses: new Map(),
      knownSpheres: new Set(),
    };
  }
  const resolvedDir = path.resolve(contentDir);
  if (contentIndexCache.has(resolvedDir)) {
    return contentIndexCache.get(resolvedDir);
  }

  /** @type {ArchetypeContentIndex} */
  const index = {
    classes: new Map(),
    classNameAliases: new Map(),
    classFeaturesByClass: new Map(),
    featureStemToClasses: new Map(),
    knownSpheres: new Set(),
  };

  for (const book of listSubdirectories(resolvedDir)) {
    const bookDir = path.join(resolvedDir, book);
    for (const sys of listSubdirectories(bookDir)) {
      scanBookSystemDir(index, book, sys, path.join(bookDir, sys));
    }
  }

  contentIndexCache.set(resolvedDir, index);
  return index;
}

function registerBatchClassEntry(index, cls) {
  const prev = index.classes.get(cls.id);
  if (!prev || (prev.system === "pf1e" && cls.system !== "pf1e")) {
    index.classes.set(cls.id, {
      id: cls.id,
      name: cls.name,
      system: cls.system,
      book: cls.book,
    });
  }
  index.classNameAliases.set(cls.id, cls.id);
  index.classNameAliases.set(slugifyId(cls.name), cls.id);
  index.classNameAliases.set(cls.name.toLowerCase(), cls.id);
}

function mergeExtraClassesIntoIndex(baseIndex, extraClasses) {
  const classes = extraClasses?.classes ?? [];
  const features = extraClasses?.features ?? [];
  if (classes.length === 0 && features.length === 0) return baseIndex;

  /** @type {ArchetypeContentIndex} */
  const merged = {
    classes: new Map(baseIndex.classes),
    classNameAliases: new Map(baseIndex.classNameAliases),
    classFeaturesByClass: new Map(
      [...baseIndex.classFeaturesByClass.entries()].map(([k, v]) => [
        k,
        { ids: new Set(v.ids), lookup: new Map(v.lookup) },
      ]),
    ),
    featureStemToClasses: new Map(
      [...baseIndex.featureStemToClasses.entries()].map(([k, v]) => [
        k,
        new Set(v),
      ]),
    ),
    knownSpheres: new Set(baseIndex.knownSpheres),
  };

  for (const cls of classes) registerBatchClassEntry(merged, cls);
  for (const feat of features) {
    registerClassFeature(merged, feat.className, feat.id, feat.name);
  }
  return merged;
}

// ─── Title, Tab, Book & Edition Resolution ───────────────────────────────────

function cleanArchetypeTitle(rawTitle, cleanSlug) {
  const fallback = cleanSlug.replace(/^old-/, "").replace(/-/g, " ");
  const stripped = normalizeQuotes(stripWikidotColor(rawTitle || fallback))
    .trim()
    .replace(/^Old\s+/i, "")
    .replace(/\s*\(Champion\)\s*$/i, "")
    .replace(/\s*\[[^\]]+\]\s*$/g, "")
    .replace(/\s*\([^)]*(?:Archetype|Prestige Class)[^)]*\)\s*$/i, "")
    .replace(/\s*\(Champion\)\s*$/i, "")
    .trim();
  return stripped || cleanSlug;
}

function extractSingleWrapperTab(bodyText) {
  const normalized = String(bodyText ?? "").replace(/\r\n?/g, "\n");
  const tabviewMatch = normalized.match(
    /\[\[tabview\]\]([\s\S]*?)\[\[\/tabview\]\]/i,
  );
  if (!tabviewMatch) return null;
  const tabs = [
    ...tabviewMatch[1].matchAll(
      /\[\[tab\s+([^\]]+)\]\]([\s\S]*?)\[\[\/tab\]\]/gi,
    ),
  ];
  if (tabs.length !== 1) return null;
  const startIdx = tabviewMatch.index;
  const endIdx = startIdx + tabviewMatch[0].length;
  const sharedPreface = normalized.slice(0, startIdx).trim();
  const sharedSuffix = normalized.slice(endIdx).trim();
  return {
    tabTitle: normalizeQuotes(tabs[0][1]).trim(),
    rawText: [sharedPreface, tabs[0][2].trim(), sharedSuffix]
      .filter(Boolean)
      .join("\n\n"),
  };
}

function resolveBookByEditionSwap(edition, defaultBook, lexicon) {
  if (edition === "gleam-of-eternity") {
    return "arcforge-campaign-setting-gleam-of-eternity";
  }
  const swap = edition ? EDITION_SWAP_BOOKS[edition] : null;
  if (swap) {
    return !defaultBook || defaultBook === swap.replace
      ? swap.fallback
      : defaultBook;
  }
  if (edition === "polished") {
    return lexicon.bookMeta.get(defaultBook)?.edition === "polished"
      ? defaultBook
      : "diamond-polished-spheres-dark-sphere";
  }
  return null;
}

function extractDtrpgBook(text, lexicon) {
  return (
    extractDtrpgIds(text ?? "")
      .map((id) => lexicon.dtrpgIdToBook.get(id))
      .find(Boolean) ?? null
  );
}

function resolveEditionSwapTabBook(edition, defaultBook, lexicon) {
  const byEdition = resolveBookByEditionSwap(edition, defaultBook, lexicon);
  if (!byEdition) return null;
  const isExplicit =
    edition === "gleam-of-eternity" ||
    edition === "polished" ||
    (defaultBook !== null &&
      byEdition === defaultBook &&
      !isWeakBook(defaultBook));
  return { bookSlug: byEdition, hasExplicitBook: isExplicit };
}

function resolveTabBookFromTitleOrSegment(tab, rawSegment, lexicon) {
  if (tab.title) {
    const byTitle = resolveBookFromSource({
      lexicon,
      bracketKeys: [tab.title],
    }).slug;
    if (byTitle) return byTitle;
  }
  return extractDtrpgBook(rawSegment, lexicon);
}

function resolveTabBookSlugWithSource(
  tab,
  rawSegment,
  classification,
  lexicon,
) {
  const byTabDtrpg = extractDtrpgBook(tab.rawText, lexicon);
  if (byTabDtrpg) return { bookSlug: byTabDtrpg, hasExplicitBook: true };

  const defaultBook = classification?.defaultBook ?? null;
  const byEdition = resolveEditionSwapTabBook(
    tab.edition,
    defaultBook,
    lexicon,
  );
  if (byEdition) return byEdition;

  const fallbackExplicit = resolveTabBookFromTitleOrSegment(
    tab,
    rawSegment,
    lexicon,
  );
  if (fallbackExplicit) {
    return { bookSlug: fallbackExplicit, hasExplicitBook: true };
  }

  return {
    bookSlug: defaultBook ?? "ultimate-spheres-of-power",
    hasExplicitBook: Boolean(defaultBook) && !isWeakBook(defaultBook),
  };
}

function isWeakBook(bookSlug) {
  return (
    bookSlug === "spheres-of-power" ||
    bookSlug === "ultimate-spheres-of-power" ||
    bookSlug === "spheres-of-power-wiki"
  );
}

function buildTabSegmentEntry(
  tab,
  rawSegment,
  { baseId, name, classification, lexicon },
) {
  const isGleam = tab.edition === "gleam-of-eternity";
  const resolved = resolveTabBookSlugWithSource(
    tab,
    rawSegment,
    classification,
    lexicon,
  );
  const id = isGleam ? `${baseId}-gleam-of-eternity` : baseId;
  const entryName = isGleam ? `${name} (Gleam of Eternity)` : name;
  const tabEdition = isGleam
    ? null
    : (tab.edition ?? classification?.edition ?? null);

  return {
    id,
    name: entryName,
    bookSlug: resolved.bookSlug,
    hasExplicitBook: resolved.hasExplicitBook,
    edition: tabEdition,
    isErrataTab: /^errata\b/i.test(tab.title ?? ""),
    rawSegment,
  };
}

function deduplicateTabSegments(segments) {
  const chosen = new Map();
  for (const seg of segments) {
    const key = `${seg.bookSlug}:${seg.id}`;
    const prev = chosen.get(key);
    if (!prev || (seg.isErrataTab && !prev.isErrataTab)) {
      chosen.set(key, seg);
    }
  }
  return [...chosen.values()];
}

function extractArchetypeSegments(
  bodyText,
  { baseId, name, classification, lexicon },
) {
  const tabInfo = extractEditionTabs(bodyText);
  if (tabInfo.hasEditionTabs) {
    const segments = [];
    const skippedTabs = [];
    for (const tab of tabInfo.tabs) {
      if (tab.isIncludeOnly) {
        skippedTabs.push({
          title: tab.title,
          includeTarget: tab.includeTarget,
        });
        continue;
      }
      const rawSegment = [
        tabInfo.sharedPreface,
        tab.rawText,
        tabInfo.sharedSuffix,
      ]
        .filter(Boolean)
        .join("\n\n");
      segments.push(
        buildTabSegmentEntry(tab, rawSegment, {
          baseId,
          name,
          classification,
          lexicon,
        }),
      );
    }
    return {
      segments: deduplicateTabSegments(segments),
      skippedTabs,
    };
  }

  const singleTab = extractSingleWrapperTab(bodyText);
  const rawSegment = singleTab ? singleTab.rawText : bodyText;
  const tabObj = {
    title: singleTab?.tabTitle ?? "",
    edition: classification?.edition ?? null,
    rawText: rawSegment,
  };
  return {
    segments: [
      buildTabSegmentEntry(tabObj, rawSegment, {
        baseId,
        name,
        classification,
        lexicon,
      }),
    ],
    skippedTabs: [],
  };
}

// ─── Class Name & System Inference ───────────────────────────────────────────

function matchKnownClassToken(rawToken, contentIndex) {
  if (!rawToken) return null;
  const cleaned = normalizeQuotes(stripWikidotColor(rawToken))
    .trim()
    .replace(/^normal\/unchained\s+/i, "")
    .replace(/^(?:u\.|unchained)\s+/i, "unchained-")
    .replace(/-class$/i, "")
    .trim();
  const slug = slugifyId(cleaned);
  return (
    contentIndex.classNameAliases.get(slug) ??
    contentIndex.classNameAliases.get(cleaned.toLowerCase()) ??
    null
  );
}

function extractExplicitTitleClassCandidates(rawTitle) {
  const parenMatch = normalizeQuotes(rawTitle).match(
    /\(([^)]+?)\s*(?:Archetype|Prestige Class)\)/i,
  );
  if (!parenMatch) return null;
  const inner = parenMatch[1].trim();
  if (/^(?:familiar|champion)$/i.test(inner)) return null;
  return inner
    .split(/[/&,]| and /i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function matchClassFromTitleOrParent(
  rawTitle,
  parent,
  classification,
  contentIndex,
) {
  const fromCls = matchKnownClassToken(
    classification?.parentClass,
    contentIndex,
  );
  if (fromCls) return { className: fromCls, hasUnmatchedExplicitTitle: false };

  const fromParent = matchKnownClassToken(parent, contentIndex);
  if (fromParent)
    return { className: fromParent, hasUnmatchedExplicitTitle: false };

  const candidates = extractExplicitTitleClassCandidates(rawTitle);
  if (!candidates) {
    return { className: null, hasUnmatchedExplicitTitle: false };
  }
  for (const part of candidates) {
    const hit = matchKnownClassToken(part, contentIndex);
    if (hit) return { className: hit, hasUnmatchedExplicitTitle: false };
  }
  return { className: null, hasUnmatchedExplicitTitle: true };
}

function matchClassFromExplicitProse(cleanSlug, bodyText, contentIndex) {
  const slugMatch = cleanSlug.match(
    /^(?:old-)?(sphere|spheres|champion|guile|martial)-([a-z-]+)$/,
  );
  if (slugMatch) {
    const hit = matchKnownClassToken(slugMatch[2], contentIndex);
    if (hit) return { className: hit, hasUnmatchedExplicitSlug: false };
    if (slugMatch[1] === "sphere") {
      return { className: null, hasUnmatchedExplicitSlug: true };
    }
  }

  const reqPatterns = [
    /\bis an archetype (?:for|of) the \[?\[?\[?([A-Za-z -]+?)(?:\]\]\]|\s+class|\s*,|\s+and\s+)/i,
    /\bThis archetype requires\b[^.\n]*?\[\[\[(?:sphere|champion)?\s*([^\]|]+?)(?:\|[^\]]+)?\]\]\]/i,
    /\bThis archetype requires\b[^.\n]*?\b(?:sphere|champion)\s+([a-z-]+)\b/i,
  ];
  for (const re of reqPatterns) {
    const m = bodyText.match(re);
    if (!m) continue;
    const hit = matchKnownClassToken(m[1], contentIndex);
    if (hit) return { className: hit, hasUnmatchedExplicitSlug: false };
  }
  return { className: null, hasUnmatchedExplicitSlug: false };
}

function addClassScore(scores, classId, weight) {
  if (!classId) return;
  scores.set(classId, (scores.get(classId) ?? 0) + weight);
}

const EXTRA_SPHERE_CLASS_ALIASES = new Map([
  ["create-reality", "fey-adept"],
  ["mimesis", "fey-adept"],
  ["mimeses", "fey-adept"],
  ["clear-communicator", "commander"],
  ["greater-actor", "troubadour"],
  ["master-actor", "troubadour"],
  ["persona-quirk", "troubadour"],
]);

function scoreSingleTargetStem(stem, contentIndex, scores) {
  if (!stem || NON_FEATURE_TARGET_SLUGS.has(stem)) return;
  const sphereSet = contentIndex.featureStemToClasses.get(stem);
  if (sphereSet) {
    const w = 3 / sphereSet.size;
    for (const clsId of sphereSet) addClassScore(scores, clsId, w);
  }
  const extraCls = EXTRA_SPHERE_CLASS_ALIASES.get(stem);
  if (extraCls && contentIndex.classes.has(extraCls)) {
    addClassScore(scores, extraCls, 3);
  }
  const pf1eClass = PF1E_CLASS_SIGNATURES.get(stem);
  if (pf1eClass && contentIndex.classes.has(pf1eClass)) {
    addClassScore(scores, pf1eClass, 3);
  }
}

function scoreReplacesTargets(bodyText, contentIndex, scores) {
  for (const clause of extractRawOverrideClauses(bodyText)) {
    for (const part of splitTargetClause(clause.rawClause)) {
      scoreSingleTargetStem(cleanTargetStem(part), contentIndex, scores);
    }
  }
}

const HEURISTIC_CLASS_SIGNALS = [
  [/\bcharacter(?:'s|’s)\s+traditions\b/i, "hedgewitch", 3],
  [/\bmimesis\b/i, "fey-adept", 2.5],
];

const DETERMINER_PREFIX_RE =
  /^(?:your|her|his|their|the|a|an|of|per|this|that|each|any)\s+/i;

const BODY_MENTION_PATTERNS = [
  [/\b(?:his|her|their|your)\s+([a-z-]+(?:\s+[a-z-]+)?)\s+levels?\b/gi, 2.5],
  [
    /\b([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(?:levels?|class features?|archetypes?|bonus feats?)\b/gi,
    1.5,
  ],
  [/\bthe\s+([a-z-]+(?:\s+[a-z-]+)?)(?:'s|’s)\b/gi, 2],
  [
    /\b([a-z-]+)(?:'s|’s)\s+(?:usual|normal|class|ability|abilities|features?|advance)\b/gi,
    2,
  ],
];

function scoreHeuristicClassSignals(bodyText, scores) {
  for (const [re, clsId, weight] of HEURISTIC_CLASS_SIGNALS) {
    if (re.test(bodyText)) addClassScore(scores, clsId, weight);
  }
  if (/\bhex\b/i.test(bodyText) && /\bspells class feature\b/i.test(bodyText)) {
    addClassScore(scores, "witch", 2);
  }
  if (/\b(?:lens|deeds)\b/i.test(bodyText) && /\bgrit\b/i.test(bodyText)) {
    addClassScore(scores, "gunslinger", 2.5);
  }
}

function scoreBodyClassMentions(bodyText, contentIndex, scores) {
  for (const [re, weight] of BODY_MENTION_PATTERNS) {
    for (const m of bodyText.matchAll(re)) {
      const cleaned = m[1].replace(DETERMINER_PREFIX_RE, "").trim();
      const hit =
        matchKnownClassToken(cleaned, contentIndex) ??
        matchKnownClassToken(cleaned.split(/\s+/).at(-1), contentIndex);
      addClassScore(scores, hit, weight);
    }
  }
  scoreHeuristicClassSignals(bodyText, scores);
}

function isNonArchetypePage(cleanSlug, rawTitle, bodyText, contentIndex) {
  if (
    /^\+{1,6}\*?\s*(?:##[^|]+\|)?[^\n]*\b(?:(?:Alternate\s+)?Species\s+Traits|Racial\s+Traits)\b/im.test(
      bodyText,
    )
  ) {
    return true;
  }
  if (/^\+{1,6}\*?\s*(?:##[^|]+\|)?Mythic\s+Traditions\b/im.test(bodyText)) {
    return true;
  }
  if (
    /^\+\*?\s*(?:##[^|]+\|)?(?:Base Abilities|Basic Talents|Advanced Talents|Legendary Talents|Reanimate|Ghost Strikes)\b/im.test(
      bodyText,
    ) ||
    /^\+\+\+\+\*\s+/m.test(bodyText)
  ) {
    return true;
  }
  const baseSlug = cleanSlug.replace(/^old-/, "");
  if (
    cleanSlug.startsWith("old-") &&
    contentIndex.knownSpheres.has(baseSlug) &&
    !/\b(?:Archetype|Prestige Class)\b/i.test(rawTitle) &&
    /\bWhen you gain the\b[^.\n]*\bsphere\b/i.test(bodyText)
  ) {
    return true;
  }
  return /\(Familiar Archetype\)/i.test(rawTitle);
}

function resolveArchetypeClassName({
  cleanSlug,
  rawTitle,
  parent,
  bodyText,
  classification,
  contentIndex,
}) {
  if (isNonArchetypePage(cleanSlug, rawTitle, bodyText, contentIndex)) {
    return null;
  }

  const titleOrParent = matchClassFromTitleOrParent(
    rawTitle,
    parent,
    classification,
    contentIndex,
  );
  if (titleOrParent.className) return titleOrParent.className;
  if (titleOrParent.hasUnmatchedExplicitTitle) return null;

  const fromProse = matchClassFromExplicitProse(
    cleanSlug,
    bodyText,
    contentIndex,
  );
  if (fromProse.className) return fromProse.className;
  if (fromProse.hasUnmatchedExplicitSlug) return null;

  const scores = new Map();
  scoreReplacesTargets(bodyText, contentIndex, scores);
  scoreBodyClassMentions(bodyText, contentIndex, scores);

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0 || ranked[0][1] < 1.5) return null;
  return ranked[0][0];
}

function detectPf1eTraits(rawSegment) {
  const hasBlended =
    /\b(?:Blended Training|Unified Traditions?)\b/i.test(rawSegment) ||
    /##00c000\|Blended Training/i.test(rawSegment);
  const hasCasting =
    /\*\*Casting(?:\s*\([^)]+\))?:?\*\*/i.test(rawSegment) ||
    /^\+{1,3}\s*Casting\b/im.test(rawSegment);
  const hasCombat = /\b(?:Combat Training|Martial Tradition)\b/i.test(
    rawSegment,
  );
  const hasSkill = /\b(?:Skill Expertise|Trade Tradition)\b/i.test(rawSegment);
  return { hasBlended, hasCasting, hasCombat, hasSkill };
}

function detectPf1eSystemFromSegment(rawSegment, fallbackSystem) {
  const { hasBlended, hasCasting, hasCombat, hasSkill } =
    detectPf1eTraits(rawSegment);
  if (hasBlended) return "champions";
  if (hasCasting) {
    return hasCombat || hasSkill ? "champions" : "power";
  }
  if (hasSkill) return "guile";
  if (hasCombat) return "might";
  if (!fallbackSystem || fallbackSystem === "pf1e") return "power";
  return fallbackSystem;
}

function resolveArchetypeSystemDir(classification, classMeta, rawSegment) {
  if (classMeta && classMeta.system !== "pf1e") {
    return classMeta.system;
  }
  return detectPf1eSystemFromSegment(rawSegment, classification?.system);
}

// ─── Feature Splitting & Guardrails ──────────────────────────────────────────

function preprocessArchetypeSegment(rawSegment) {
  return preprocessWikidotBlocks(rawSegment).replace(
    /^\*\*([^*\n]+?)\s+\(\*\*(Ex|Su|Sp|Ps)\):/gim,
    "**$1 ($2):**",
  );
}

function parseWikidotHeading(trimmedLine) {
  const m = trimmedLine.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!m) return null;
  return {
    level: m[1].length,
    rawTitle: m[2].trim(),
    cleanTitle: normalizeQuotes(stripWikidotColor(m[2].trim())).trim(),
  };
}

function extractFeatureNameAndTags(rawName) {
  const tags = [];
  const cleaned = normalizeQuotes(stripWikidotColor(rawName))
    .replace(/\s*\[([^\]]+)\]\s*/g, (full, inner) =>
      inner.split(/[,;]/).every((p) => isKnownCitationToken(p.trim()))
        ? " "
        : full,
    )
    .replace(/\s*\((Ex|Su|Sp|Ps)\)\s*$/i, (_m, ab) => {
      const mapped = ABILITY_TYPE_MAP[ab.toLowerCase()];
      if (mapped && !tags.includes(mapped)) tags.push(mapped);
      return "";
    })
    .replace(/:$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return { name: cleaned, tags };
}

function isOptionListHeadingTitle(cleanTitle) {
  const { name } = extractFeatureNameAndTags(cleanTitle);
  const noBracket = name.replace(/\s*\[[^\]]+\]\s*$/, "").trim();
  const lower = noBracket.toLowerCase();
  return (
    OPTION_LIST_HEADING_NAMES.has(lower) || OPTION_LIST_SUFFIX_RE.test(lower)
  );
}

function isNonFeatureBoldName(rawName) {
  const lower = rawName.toLowerCase();
  if (lower.endsWith("?") || lower.startsWith("[") || lower.startsWith("+")) {
    return true;
  }
  if (NON_FEATURE_BOLD_NAMES.has(lower)) return true;
  return NON_FEATURE_BOLD_PREFIXES.some((p) => lower.startsWith(p));
}

function matchAbilityBoldLine(trimmedLine) {
  const m = trimmedLine.match(
    /^\*\*([^*\n]+?\((?:Ex|Su|Sp|Ps)\))\s*:?\*\*\s*:?(?:\s+(.*))?$/i,
  );
  if (!m) return null;
  const rawName = normalizeQuotes(stripWikidotColor(m[1])).trim();
  return isNonFeatureBoldName(rawName)
    ? null
    : { rawName, rest: (m[2] ?? "").trim() };
}

function matchColonBoldLine(trimmedLine) {
  const m = trimmedLine.match(/^\*\*([^*\n]+?)(?::\*\*|\*\*:)(?:\s+(.*))?$/);
  if (!m) return null;
  const rawName = normalizeQuotes(stripWikidotColor(m[1])).trim();
  if (rawName.length > 64 || isNonFeatureBoldName(rawName)) return null;
  return { rawName, rest: (m[2] ?? "").trim() };
}

function matchSoloBoldLine(trimmedLine) {
  const m = trimmedLine.match(/^\*\*([^*\n]+?)\*\*(?:\s+(.*))?$/);
  if (!m) return null;
  const rawName = normalizeQuotes(stripWikidotColor(m[1])).trim();
  const rest = (m[2] ?? "").trim();
  const lower = rawName.toLowerCase();
  const isKnownSolo = rest.length === 0 && SOLO_BOLD_FEATURE_NAMES.has(lower);
  const isKnownInline =
    rest.length > 0 && COLONLESS_BOLD_FEATURE_NAMES.has(lower);
  return isKnownSolo || isKnownInline ? { rawName, rest } : null;
}

function matchBoldFeatureLine(trimmedLine) {
  return (
    matchAbilityBoldLine(trimmedLine) ??
    matchColonBoldLine(trimmedLine) ??
    matchSoloBoldLine(trimmedLine)
  );
}

function shouldSkipHeading(heading, pageTitle) {
  const norm = heading.cleanTitle.toLowerCase();
  if (heading.level === 1 && SKIPPED_SECTION_RE.test(norm)) {
    return "skip-section";
  }
  const normTitle = pageTitle.toLowerCase();
  if (
    heading.level <= 3 &&
    (norm === "class features" ||
      norm === normTitle ||
      norm.startsWith(`${normTitle} (`))
  ) {
    return "wrapper";
  }
  return null;
}

function flushFeatureBlock(state) {
  if (!state.current) return;
  if (state.current.lines.some((l) => l.trim() !== "")) {
    state.featureBlocks.push(state.current);
  }
  state.current = null;
}

function startNewFeatureBlock(state, opts) {
  state.inRecommended = false;
  flushFeatureBlock(state);
  state.current = {
    rawName: opts.rawName,
    headingLevel: opts.headingLevel ?? null,
    lockBoldChildren: Boolean(opts.lockBoldChildren),
    hasSubHeading: false,
    lines: opts.firstLine ? [opts.firstLine] : [],
  };
}

function isSubHeadingLine(heading, state) {
  const curLevel = state.current?.headingLevel ?? 0;
  if (curLevel > 0 && heading.level > curLevel) return true;
  return !state.isAcfPage && heading.level >= 4 && !state.allowH4TopLevel;
}

function appendSubHeadingLine(heading, state) {
  if (!isSubHeadingLine(heading, state)) return false;
  const cur = state.current;
  if (cur?.headingLevel) cur.hasSubHeading = true;
  (cur ? cur.lines : state.introLines).push(
    `${"+".repeat(heading.level)} ${heading.rawTitle}`,
  );
  return true;
}

function handleHeadingLine(heading, state, pageTitle) {
  const action = shouldSkipHeading(heading, pageTitle);
  if (action === "skip-section") {
    flushFeatureBlock(state);
    state.inSkippedSection = true;
    return true;
  }
  if (action === "wrapper") {
    state.inSkippedSection = false;
    return true;
  }
  if (state.inSkippedSection) return true;
  if (
    state.isAcfPage &&
    /alternate class features?/i.test(heading.cleanTitle)
  ) {
    return true;
  }
  if (appendSubHeadingLine(heading, state)) return true;

  startNewFeatureBlock(state, {
    rawName: heading.cleanTitle,
    headingLevel: heading.level,
    lockBoldChildren: isOptionListHeadingTitle(heading.cleanTitle),
  });
  return true;
}

function isDuplicateBoldFeatureName(current, rawName) {
  if (!current) return false;
  const curName = extractFeatureNameAndTags(current.rawName).name.toLowerCase();
  const nextName = extractFeatureNameAndTags(rawName).name.toLowerCase();
  return Boolean(curName && curName === nextName);
}

function handleBoldStartLine(boldStart, state) {
  if (state.inSkippedSection) return false;
  if (/^recommended casting tradition$/i.test(boldStart.rawName)) {
    flushFeatureBlock(state);
    state.inRecommended = true;
    state.recommendedLines.push(
      `**Recommended Casting Tradition:** ${boldStart.rest}`.trim(),
    );
    return true;
  }
  if (state.current?.lockBoldChildren || state.current?.hasSubHeading) {
    return false;
  }
  if (isDuplicateBoldFeatureName(state.current, boldStart.rawName)) {
    return false;
  }
  startNewFeatureBlock(state, {
    rawName: boldStart.rawName,
    firstLine: boldStart.rest,
    lockBoldChildren: isOptionListHeadingTitle(boldStart.rawName),
  });
  return true;
}

function processArchetypeLine(rawLine, state, pageTitle) {
  const trimmed = rawLine.trim();
  const heading = parseWikidotHeading(trimmed);
  if (heading && handleHeadingLine(heading, state, pageTitle)) return;

  const boldStart = matchBoldFeatureLine(trimmed);
  if (boldStart && handleBoldStartLine(boldStart, state)) return;

  if (state.inSkippedSection) return;
  if (state.inRecommended) {
    if (trimmed) state.recommendedLines.push(rawLine);
    return;
  }
  const dest = state.current ? state.current.lines : state.introLines;
  dest.push(rawLine);
}

function splitArchetypeFeatures(preprocessed, { isAcfPage, pageTitle }) {
  const lines = preprocessed.split("\n");
  const hasH2OrH3 = lines.some((l) => /^\+{2,3}\*?\s+\S/.test(l.trim()));
  const state = {
    introLines: [],
    recommendedLines: [],
    featureBlocks: [],
    current: null,
    inRecommended: false,
    inSkippedSection: false,
    isAcfPage,
    allowH4TopLevel: isAcfPage || !hasH2OrH3,
  };

  for (const rawLine of lines) processArchetypeLine(rawLine, state, pageTitle);
  flushFeatureBlock(state);
  return {
    introLines: state.introLines,
    recommendedLines: state.recommendedLines,
    featureBlocks: state.featureBlocks,
  };
}

// ─── Feature Metadata: Level, Replaces/Alters, Overrides, Spheres ────────────

function parseOrdinalOrDigit(raw) {
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return ORDINAL_WORDS[raw.toLowerCase()] ?? null;
}

function matchOpeningLevelPhrase(sentence) {
  const patterns = [
    /^(?:At|Starting at|Beginning at|Upon reaching|From)\s+(\d+)(?:st|nd|rd|th)\s+level(?:\s+on)?\b/i,
    /^(?:At|Starting at|Beginning at|Upon reaching|From)\s+level\s+(\d+)\b/i,
    /^(?:At|Starting at|Beginning at|Upon reaching|From)\s+([a-z]+)\s+level(?:\s+on)?\b/i,
    /^(?:At|Starting at|Beginning at|Upon reaching|From)\s+(1\d|20|[1-9])(?:st|nd|rd|th)(?:,|\s+(?:the|a|an|you|her|his|their)\b)/i,
    /^(\d+)(?:st|nd|rd|th)\s+level\s*,/i,
    /^When\s+[^,]+?\s+reaches\s+(\d+)(?:st|nd|rd|th)\s+level\b/i,
    /^Whenever\s+[^,]+?\s+of\s+(\d+)(?:st|nd|rd|th)\s+level\b/i,
    /\bwho\s+reach\s+(\d+)(?:st|nd|rd|th)\s+level\b/i,
    /\bof\s+at\s+least\s+(\d+)(?:st|nd|rd|th)\s+level\b/i,
  ];
  for (const re of patterns) {
    const m = sentence.match(re);
    if (!m) continue;
    const parsed = parseOrdinalOrDigit(m[1]);
    if (parsed !== null) return parsed;
  }
  return null;
}

function matchGainAtLevel(sentence) {
  if (/^if\b/i.test(sentence)) return null;
  if (!/\b(?:gains?|must\s+select|may\s+select)\b/i.test(sentence)) return null;
  const m = sentence.match(
    /\bat\s+(?:level\s+(\d+)\b|(?:(\d+)(?:st|nd|rd|th)|([a-z]+))(?:\s+level\b|,))/i,
  );
  return m ? parseOrdinalOrDigit(m[1] ?? m[2] ?? m[3]) : null;
}

function detectFlavorFollowupLevel(paras, sentences, firstSent) {
  const isGrant =
    !/^As\s+[^,]+?\s+gains?\s+levels\b/i.test(firstSent) &&
    /\b(?:gains?(?!\s+levels\b)|may\s+(?:spend|use|recharge|cast|select|choose|imbue|make))\b/i.test(
      firstSent,
    );
  if (isGrant) return null;
  if (sentences[1]) {
    const fromSecond = matchOpeningLevelPhrase(sentences[1]);
    if (fromSecond !== null) return fromSecond;
  }
  if (paras.length > 1 && sentences.length === 1) {
    const secondParaFirst = (paras[1].split(/(?<=[.!?])\s+/)[0] ?? "").trim();
    return matchOpeningLevelPhrase(secondParaFirst);
  }
  return null;
}

function detectFeatureLevel(bodyText, replaces = [], alters = []) {
  const paras = bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const firstPara = paras[0] ?? "";
  const sentences = firstPara.split(/(?<=[.!?])\s+/);
  const firstSent = sentences[0] ?? "";

  const baseFallback = [...replaces, ...alters]
    .map((id) => BASE_FEATURE_LEVEL_MAP[id])
    .find((lvl) => lvl !== undefined);

  return (
    matchOpeningLevelPhrase(firstSent) ??
    matchGainAtLevel(firstSent) ??
    detectFlavorFollowupLevel(paras, sentences, firstSent) ??
    baseFallback ??
    1
  );
}

function extractRawOverrideClauses(bodyText) {
  const clauses = [];
  const sentenceRe =
    /(?:^|[.!?\n]\s*)(?:This(?:\s+(?:ability|feature|invocation|archetype))?|These(?:\s+abilities)?|The\s+(?:ability|[a-z-]+\s+[a-z-]+)|(?:One|A\s+second)\s+specialization\s+point|For\s+[^,.\n]+,\s*this)\s+[^.!?\n]*\b(?:replaces|alters|modifies)\b[^.!?\n]*/gi;
  const clauseRe =
    /\b(replaces|alters|modifies)(?:\s+and\s+counts\s+as)?\s+(.+?)(?=(?:,?\s+and\s+(?:replaces|alters|modifies)\b|\s+but\s+not\b|\s+but\s+counts\b|[.!?;]|$))/gi;

  for (const match of bodyText.matchAll(sentenceRe)) {
    for (const cm of match[0].trim().matchAll(clauseRe)) {
      clauses.push({
        verb: cm[1].toLowerCase(),
        rawClause: cm[2],
      });
    }
  }
  return clauses;
}

function expandTargetSeries(text) {
  return text
    .replace(/,?\s*but\s+otherwise\b.*$/i, "")
    .replace(/,?\s*in\s+addition\s+to\s+/gi, ", ")
    .replace(MULTI_LEVEL_GAINED_RE, "")
    .replace(TRAINING_SERIES_RE, (_, prefix, rawNums) =>
      rawNums
        .split(/\s*(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)\s*/i)
        .map(
          (n) =>
            `${prefix.replace(/\s+/g, " ")} ${n.replace(/^\+/, "").trim()}`,
        )
        .join(", "),
    )
    .replace(SUMMON_SERIES_RE, (_, rawRomans) =>
      rawRomans
        .split(/\s*(?:,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)\s*/i)
        .map((n) => `summon-monster-${n.trim().toLowerCase()}`)
        .join(", "),
    );
}

function splitTargetClause(clauseText) {
  let normalized = expandTargetSeries(normalizeQuotes(clauseText))
    .replace(/\([^)]*\)/g, " ")
    .replace(/,?\s*including\b.*$/i, "")
    .replace(/,?\s*but\s+counts\s+as\b.*$/i, "")
    .replace(/\b(?:the\s+)?(?:[a-z-]+'s(?:\s+or\s+[a-z-]+'s)*)\s+/gi, "");
  for (const [re, replacement] of COMPOUND_FEATURE_PHRASES) {
    normalized = normalized.replace(re, replacement);
  }
  return normalized
    .replace(/blessing\/blight/gi, "blessing-blight")
    .replace(/,\s*as well as\s+/gi, ", ")
    .replace(/\s+as well as\s+/gi, ", ")
    .replace(/,\s*and\s+/gi, ", ")
    .replace(/\s+and\s+/gi, ", ")
    .replace(/\s+or\s+(?=[a-z])/gi, ", ")
    .split(",");
}

function cleanTargetStem(rawToken) {
  let token = normalizeQuotes(rawToken)
    .replace(/\([^)]*\)/g, " ")
    .replace(/,\s*including\b.*$/i, "")
    .trim()
    .replace(
      /^(?:and|or|as well as|including|normally|standard|normal)\s+/i,
      "",
    )
    .trim()
    .replace(/^(?:the|a|an|all|any|her|his|their|its|usual)\s+/i, "")
    .trim()
    .replace(/^(?:[a-z-]+(?:\s+[a-z-]+)?'s)\s+/i, "")
    .replace(/\s+function\s+of\s+/i, " ")
    .replace(
      /\s+(?:class\s+features?|class\s+abilit(?:y|ies)|abilit(?:y|ies)|deeds?)\b.*$/i,
      "",
    )
    .replace(
      /(?<!\b(?:bonus|bloodline|combat|style|teamwork))\s+(?:bonus\s+feats?|feats?)\b.*$/i,
      "",
    )
    .replace(
      /\s+(?:normally\s+)?(?:gained|granted|chosen|acquired)\s+at\b.*$/i,
      "",
    )
    .replace(/\s+at\s+\d+(?:st|nd|rd|th)\s+level.*$/i, "")
    .replace(/[.;:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (/^judgement$/i.test(token)) token = "judgment";
  const slug = slugifyId(token);
  if (!slug || slug === "untitled" || slug.length > 48) return null;
  if (NON_FEATURE_TARGET_SLUGS.has(slug) || MALFORMED_STEM_RE.test(slug)) {
    return null;
  }
  return slug;
}

function resolveSphereTarget(stem, className, featureIndex) {
  if (!stem) return null;
  const direct = featureIndex.lookup.get(stem);
  if (direct) return { kind: "direct", id: direct };

  const withoutClassPrefix = stem.startsWith(`${className}-`)
    ? stem.slice(className.length + 1)
    : stem;
  const noClassHit = featureIndex.lookup.get(withoutClassPrefix);
  if (noClassHit) return { kind: "direct", id: noClassHit };

  // Fallback for "magical trap function of trapmaster" or "channel punishment invocation"
  for (const [alias, id] of featureIndex.lookup) {
    if (alias.length >= 5 && stem.endsWith(`-${alias}`)) {
      return { kind: "alter", id };
    }
  }
  return null;
}

function applyTargetStem(stem, verb, className, featureIndex, out) {
  if (!stem) return;
  if (!featureIndex) {
    const id = `pf1e-${stem}`;
    const dest = verb === "replaces" ? out.replaces : out.alters;
    if (!dest.includes(id)) dest.push(id);
    return;
  }
  const resolved = resolveSphereTarget(stem, className, featureIndex);
  if (!resolved) return;
  const dest =
    verb === "replaces" && resolved.kind === "direct"
      ? out.replaces
      : out.alters;
  if (!dest.includes(resolved.id)) dest.push(resolved.id);
}

function extractReplacesAndAlters(bodyText, className, contentIndex) {
  const featureIndex = contentIndex.classFeaturesByClass.get(className) ?? null;
  const out = { replaces: [], alters: [] };

  for (const { verb, rawClause } of extractRawOverrideClauses(bodyText)) {
    for (const part of splitTargetClause(rawClause)) {
      applyTargetStem(
        cleanTargetStem(part),
        verb,
        className,
        featureIndex,
        out,
      );
    }
  }

  return {
    replaces: out.replaces,
    alters: out.alters.filter((id) => !out.replaces.includes(id)),
  };
}

function detectMutuallyExclusive(bodyText) {
  if (
    /\b(?:may still take other archetypes|archetypes that (?:alter|modify) [^.]+ may be combined|other archetypes can still (?:replace|alter|modify)|does not make [^.]* incompatible with archetypes)\b/i.test(
      bodyText,
    )
  ) {
    return false;
  }
  return true;
}

function parseBabProgressionToken(text) {
  for (const [token, re] of BAB_PROGRESSION_RULES) {
    if (re.test(text)) return token;
  }
  return undefined;
}

function parseHitDieValue(text) {
  const match = text.match(/\bd(4|6|8|10|12)\b/i);
  return match ? match[1] : text;
}

const hitDieExtractor = (firstPara) => ({
  hitDie: parseHitDieValue(firstPara),
});

const CLASS_OVERRIDE_EXTRACTORS = {
  alignment: (firstPara) => ({ alignment: firstPara.replace(/\.$/, "") }),
  "class skills": (firstPara) => ({ classSkills: firstPara }),
  "base attack bonus": (firstPara) => {
    const token = parseBabProgressionToken(firstPara);
    return token ? { babProgression: token } : undefined;
  },
  "hit die": hitDieExtractor,
  "hit dice": hitDieExtractor,
};

function extractClassOverrides(featureName, bodyText) {
  const extractor = CLASS_OVERRIDE_EXTRACTORS[featureName.toLowerCase()];
  if (!extractor) return undefined;
  const stripped = bodyText
    .replace(
      /\s*(?:This(?:\s+(?:ability|feature))?|These(?:\s+abilities)?)\s+[^.]*\b(?:modifies|alters|replaces)\b[^.]*\.?/gi,
      "",
    )
    .trim();
  const firstPara = (stripped.split(/\n{2,}/)[0] ?? "").trim();
  return firstPara ? extractor(firstPara) : undefined;
}

function extractArchetypeSpheres(allText, contentIndex) {
  if (contentIndex.knownSpheres.size === 0) return [];
  const found = [];
  const re =
    /\b(?:gains?|receives?)(?:\s+the)?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+sphere(?:\s+as\s+a\s+bonus\s+(?:sphere|talent|magic\s+talent|combat\s+talent|skill\s+talent))?/g;
  for (const match of allText.matchAll(re)) {
    const slug = slugifyId(match[1]);
    if (contentIndex.knownSpheres.has(slug) && !found.includes(slug)) {
      found.push(slug);
    }
  }
  return found.length <= 3 ? found.sort() : [];
}

// ─── Item Building ───────────────────────────────────────────────────────────

function formatClassLabel(classId, classMeta) {
  if (classMeta?.name) return classMeta.name;
  return classId
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function buildArchetypeIntro({
  introLines,
  recommendedLines,
  archetypeName,
  classId,
  classMeta,
  linkResolver,
}) {
  const rawIntro = introLines.join("\n").trim();
  const rawRec = recommendedLines.join("\n").trim();
  const convertedIntro = rawIntro
    ? convertWikidotToMarkdown(rawIntro, { linkResolver })
    : "";
  const convertedRec = rawRec
    ? convertWikidotToMarkdown(rawRec, { linkResolver })
    : "";

  if (convertedIntro || convertedRec) {
    const body = [convertedIntro, convertedRec].filter(Boolean).join("\n\n");
    const sourceBlock = [rawIntro, rawRec].filter(Boolean).join("\n\n");
    return { body, sourceBlock };
  }

  const label = formatClassLabel(classId, classMeta);
  const resolvedLink = linkResolver ? linkResolver(label) : null;
  const classText = resolvedLink ? `[${label}](${resolvedLink})` : label;
  return {
    body: `The ${archetypeName} is an archetype for the ${classText} class.`,
    sourceBlock: undefined,
  };
}

function buildFeatureItem({
  block,
  archetypeId,
  className,
  bookSlug,
  systemDir,
  editionField,
  isAcfPage,
  seenFeatureIds,
  contentIndex,
  linkResolver,
}) {
  const { name, tags } = extractFeatureNameAndTags(block.rawName);
  const featSlug = slugifyId(name);
  const baseFeatId = isAcfPage
    ? `${className}-${featSlug}`
    : `${archetypeId}-${featSlug}`;
  let featId = baseFeatId;
  let suffix = 2;
  while (seenFeatureIds.has(featId)) {
    featId = `${baseFeatId}-${suffix}`;
    suffix++;
  }
  seenFeatureIds.add(featId);

  const rawBody = block.lines.join("\n").trim();
  const body = convertWikidotToMarkdown(rawBody, { linkResolver });
  const { replaces, alters } = extractReplacesAndAlters(
    body,
    className,
    contentIndex,
  );
  const level = detectFeatureLevel(body, replaces, alters);
  const mutuallyExclusive = detectMutuallyExclusive(body);
  const classOverrides = extractClassOverrides(name, body);

  /** @type {PlannedArchetypeItem} */
  const item = {
    relPath: `${bookSlug}/${systemDir}/archetype-features/${archetypeId}/${featId}.md`,
    frontmatter: {
      id: featId,
      name,
      archetypeId,
      ...(editionField ? { edition: editionField } : {}),
      level,
      ...(replaces.length > 0 ? { replaces } : {}),
      ...(alters.length > 0 ? { alters } : {}),
      ...(mutuallyExclusive === false ? { mutuallyExclusive: false } : {}),
      ...(classOverrides ? { classOverrides } : {}),
      ...(isAcfPage ? { isAlternateClassFeature: true } : {}),
      tags,
    },
    body,
    sourceBlock: rawBody,
  };
  return item;
}

function resolveSegmentBookSlug(
  segment,
  classification,
  classMeta,
  systemDir,
  ctx,
) {
  let bookSlug = segment.bookSlug;
  if (
    !segment.hasExplicitBook &&
    !classification?.defaultBook &&
    classMeta?.book &&
    classMeta.system !== "pf1e"
  ) {
    bookSlug = classMeta.book;
  }
  return resolveExistingBookOnWeakFallback({
    contentDir: ctx.contentDir,
    type: "archetype",
    systemDir,
    id: segment.id,
    edition: segment.edition,
    bookSlug,
    hasExplicitBook: segment.hasExplicitBook,
    lexicon: ctx.lexicon,
  });
}

function detectIsAcfPage(cleanSlug, rawTitle, preprocessed) {
  return (
    cleanSlug.includes("alternate-class-features") ||
    /alternate class features?/i.test(rawTitle) ||
    /^\+{1,2}\s*[^\n]*\bAlternate Class Features?\b/im.test(preprocessed)
  );
}

function resolveSegmentMeta(segment, preprocessed, className, ctx) {
  const classMeta = ctx.contentIndex.classes.get(className) ?? null;
  const systemDir = resolveArchetypeSystemDir(
    ctx.classification,
    classMeta,
    segment.rawSegment,
  );
  const bookSlug = resolveSegmentBookSlug(
    segment,
    ctx.classification,
    classMeta,
    systemDir,
    ctx,
  );
  const editionField = resolveEditionField(
    segment.edition,
    systemDir,
    bookSlug,
    ctx.lexicon,
  );
  const isAcfPage = detectIsAcfPage(ctx.cleanSlug, ctx.rawTitle, preprocessed);
  const effectiveArchetypeId = isAcfPage
    ? `${className}-alternate-class-features`
    : segment.id;

  return {
    classMeta,
    bookSlug,
    systemDir,
    editionField,
    isAcfPage,
    effectiveArchetypeId,
  };
}

function buildArchetypeWrapperItem({
  segment,
  meta,
  className,
  introLines,
  recommendedLines,
  featureItems,
  ctx,
}) {
  const { body: introBody, sourceBlock: introSource } = buildArchetypeIntro({
    introLines,
    recommendedLines,
    archetypeName: segment.name,
    classId: className,
    classMeta: meta.classMeta,
    linkResolver: ctx.linkResolver,
  });
  const allText = [introBody, ...featureItems.map((f) => f.body)].join("\n\n");
  const spheres = extractArchetypeSpheres(allText, ctx.contentIndex);

  /** @type {PlannedArchetypeItem} */
  return {
    relPath: `${meta.bookSlug}/${meta.systemDir}/archetypes/${segment.id}.md`,
    frontmatter: {
      id: segment.id,
      name: segment.name,
      className,
      ...(meta.editionField ? { edition: meta.editionField } : {}),
      ...(spheres.length > 0 ? { spheres } : {}),
      tags: [],
    },
    body: introBody,
    ...(introSource ? { sourceBlock: introSource } : {}),
  };
}

function convertSegmentToItems(segment, ctx) {
  const preprocessed = preprocessArchetypeSegment(segment.rawSegment);
  const className = resolveArchetypeClassName({
    cleanSlug: ctx.cleanSlug,
    rawTitle: ctx.rawTitle,
    parent: ctx.parent,
    bodyText: preprocessed,
    classification: ctx.classification,
    contentIndex: ctx.contentIndex,
  });
  if (!className) {
    ctx.quarantined.push({
      slug: ctx.cleanSlug,
      bookSlug: segment.bookSlug,
      reason: "Unable to resolve parent className (or non-archetype page)",
    });
    return [];
  }

  const meta = resolveSegmentMeta(segment, preprocessed, className, ctx);
  const { introLines, recommendedLines, featureBlocks } =
    splitArchetypeFeatures(preprocessed, {
      isAcfPage: meta.isAcfPage,
      pageTitle: segment.name,
    });
  if (featureBlocks.length === 0) {
    ctx.quarantined.push({
      slug: ctx.cleanSlug,
      bookSlug: segment.bookSlug,
      reason: "No archetype features found after splitting",
    });
    return [];
  }

  const seenFeatureIds = new Set();
  const featureItems = featureBlocks.map((block) =>
    buildFeatureItem({
      block,
      archetypeId: meta.effectiveArchetypeId,
      className,
      bookSlug: meta.bookSlug,
      systemDir: meta.systemDir,
      editionField: meta.editionField,
      isAcfPage: meta.isAcfPage,
      seenFeatureIds,
      contentIndex: ctx.contentIndex,
      linkResolver: ctx.linkResolver,
    }),
  );
  if (meta.isAcfPage) return featureItems;

  return [
    buildArchetypeWrapperItem({
      segment,
      meta,
      className,
      introLines,
      recommendedLines,
      featureItems,
      ctx,
    }),
    ...featureItems,
  ];
}

/**
 * Parse an archetype or ACF archive page into planned Markdown entries.
 *
 * @param {{
 *   slug?: string,
 *   rawText?: string,
 *   classification?: { category?: string, system?: string | null, edition?: string | null, defaultBook?: string | null, parentClass?: string },
 *   lexicon?: import("../core/lexicon.mjs").BookLexicon,
 *   contentDir?: string,
 *   linkResolver?: ((rawTarget: string) => string | null) | null,
 *   extraClasses?: { classes?: ClassMeta[], features?: Array<{ className: string, id: string, name: string }> } | null,
 * }} [input]
 * @returns {{
 *   items: PlannedArchetypeItem[],
 *   skippedTabs: Array<{ title: string, includeTarget: string | null }>,
 *   quarantined: Array<{ slug: string, bookSlug?: string | null, reason: string }>,
 * }}
 */
export function parseArchetypePage(input = {}) {
  const { cleanSlug, activeLexicon, activeResolver, header } =
    prepareParserInput(input);
  const contentIndex = mergeExtraClassesIntoIndex(
    scanArchetypeContentIndex(input.contentDir),
    input.extraClasses,
  );

  const baseId = slugifyId(cleanSlug.replace(/^old-/, ""));
  const name = cleanArchetypeTitle(header.title, cleanSlug);

  const { segments, skippedTabs } = extractArchetypeSegments(header.bodyText, {
    baseId,
    name,
    classification: input.classification,
    lexicon: activeLexicon,
  });

  const quarantined = [];
  const items = [];
  const ctx = {
    cleanSlug,
    rawTitle: header.title,
    parent: header.parent.toLowerCase(),
    classification: input.classification,
    lexicon: activeLexicon,
    contentDir: input.contentDir,
    contentIndex,
    linkResolver: activeResolver,
    quarantined,
  };

  for (const segment of segments) {
    items.push(...convertSegmentToItems(segment, ctx));
  }

  return { items, skippedTabs, quarantined };
}
