/**
 * Zero-config auto-classifier for Wikidot archive pages.
 *
 * Inspects archive headers, `[[include ...]]` templates, Wikidot color codes,
 * DTRPG product links, and structural RPG markers to determine category,
 * system, edition, default book, and optional parent class.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractDtrpgIds,
  listSubdirectories,
  loadBookLexicon,
} from "./lexicon.mjs";
import { listSphereIdsInDir, parseArchiveHeader } from "./markup.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../../../sites/spheres/src/content",
);
const LIVE_SYSTEMS = ["power", "might", "guile", "champions"];
const sphereIndexCache = new Map();

const META_SLUGS = new Set([
  "about",
  "about-the-ogl-news-and-the-wiki-s-future",
  "akashic-template",
  "at-explanation",
  "character-creation-event",
  "citations-guide",
  "cm-template",
  "contact",
  "coss",
  "cots",
  "dds-discord",
  "diamond-recreational-studios",
  "errata-log",
  "feats",
  "gonzo-template",
  "help",
  "how-to-edit-pages",
  "legal:start",
  "modules-reference",
  "nav:side",
  "new-store-announcement",
  "newsletters",
  "pitching-a-product",
  "recent-changes",
  "sog-template",
  "som-template",
  "sop-template",
  "spheres-of-guile",
  "spheres-of-might",
  "spheres-of-power",
  "spheres-of-power-old",
  "start",
  "strange-magic-template",
  "support-the-publishers",
  "templates",
  "test-page",
  "tinker-template",
  "ultimate-engineering",
  "what-is-a-wiki-site",
]);

const OUT_OF_SCOPE_PARENTS = new Set([
  "akashic-mysteries",
  "architect",
  "atomic-adept",
  "battle-butler",
  "cartomancer",
  "chessmaster-gonzo",
  "creature-templates",
  "cthulhu-mythos",
  "dealer",
  "dynamic-warrior",
  "ethermagus",
  "ethermancer",
  "etherslinger",
  "gonzo",
  "great-old-ones-outer-gods-and-elder-influences",
  "henchling",
  "henshin-hero",
  "herbalist",
  "heroes-of-the-jade-oath",
  "legendary-worlds",
  "magical-girl",
  "multiple-master",
  "mythic-rules",
  "mythos-bestiary",
  "naturalist",
  "onmyoji",
  "other-options",
  "pact-magic",
  "pactmaker",
  "phantom-thief",
  "runesmith",
  "scion-of-discordia",
  "sparkle-princess",
  "strange-magic",
  "the-primordial-dancer",
  "truenamer",
  "ungermaw",
  "utility-wild-talents",
  "veil-list-and-descriptions",
  "warpmaster",
  "warrior-poet",
  "wildcard",
]);

const OUT_OF_SCOPE_SLUGS = new Set([
  "a-brief-guide-to-ethermagic",
  "additional-non-mythic-feats",
  "aegis-customizations",
  "agent-of-resolution",
  "akashic-feats",
  "akashic-mysteries",
  "alien-bestiary",
  "alien-campaign-traits",
  "alien-equipment",
  "alien-templates",
  "alternate-justicar",
  "apocalypse-shaper",
  "arcforge",
  "arcforge-aegis-customizations",
  "arcforge-alchemist-discoveries",
  "arcforge-cryptic-insights",
  "arcforge-equipment",
  "arcforge-feats",
  "arcforge-mech-enhancements",
  "arcforge-occultist-options",
  "arcforge-racial-options",
  "arcforge-sorcerer-bloodlines",
  "arcforge-tactician-strategies",
  "arcforge-variant-rules",
  "arcforge-zealot-options",
  "ascendant",
  "betrayer-creature",
  "bumbler",
  "cantor-hymns",
  "cavalier-orders",
  "children-of-dreams",
  "city-of-7-seraphs",
  "coral-knight",
  "cosmic-prophet",
  "creature-templates",
  "critical-fumble-deck-table",
  "critical-hit-deck-table",
  "cthulhu-mythos",
  "cynosure",
  "dahren",
  "dark-schools",
  "elemental-scion-kineticist",
  "elite-commando",
  "enryolku",
  "esoteric-machinist",
  "etherknight",
  "fairy-godmother",
  "freemind",
  "gearmaster",
  "gonzo",
  "gonzo-feats",
  "great-mind",
  "gun-chemist",
  "henshin-hero",
  "heroes-of-the-jade-oath",
  "investitures",
  "legendary-worlds",
  "magical-girl",
  "mech-enhancement",
  "mirrorkin",
  "monadic-sage",
  "mythic-rules",
  "mythic-shifter-options",
  "nexus",
  "other-options",
  "other-veils",
  "pact-magic",
  "radiant",
  "random-motivation-generator",
  "reputation-and-fame",
  "running-cataclysmic-games",
  "seraph-solipsist",
  "sporekeeper",
  "strange-magic",
  "tranquil-barbarian",
  "ultimate-battle",
  "ultimate-war",
  "unchained-empyrean-friar",
]);

const CROSS_SETTING_BOOKS = new Set([
  "city-of-seven-seraphs",
  "mythic-rules-archive",
  "players-guide-to-skybourne",
  "spheres-of-akasha",
]);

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

const SIBLING_TEMPLATES = new Set([
  "akashic-template",
  "cm-template",
  "coss",
  "gonzo-template",
  "strange-magic-template",
]);

const ITEM_CATALOG_SLUGS = new Set([
  "adventuring-gear",
  "alchemical-items",
  "apparatuses",
  "armor",
  "card-sleeves",
  "charms",
  "compounds",
  "equipment",
  "implements",
  "magical-items",
  "marvelous-items",
  "marvelous-items-2",
  "mastering-gizmos",
  "operative-gear",
  "practitioner-magic-items",
  "practitioner-weapons",
  "scrolls",
  "special-materials",
  "stimulants",
  "summoning-orbs",
  "wands",
  "weapons",
  "wiki-weapons",
]);

const PRESTIGE_ARCHETYPE_SLUGS = new Set([
  "sphere-demoniac",
  "sphere-diabolist",
  "sphere-exalted",
  "sphere-feysworn",
  "sphere-proctor",
  "sphere-sentinel",
  "sphere-souldrinker",
]);

const PF1E_CLASS_OPTION_SLUGS = new Set([
  "barbarian-rage-powers",
  "cleric-domains",
  "ki-powers",
  "magus-arcana",
  "rogue-talents",
  "slayer-talents",
  "swashbuckler-deeds",
  "tinker-cleric-domains",
  "vigilante-talents",
  "witch-hexes",
]);

const CLASS_SYSTEM_DEFAULTS = new Map([
  ["advisor", "guile"],
  ["agent", "guile"],
  ["armiger", "might"],
  ["armorist", "power"],
  ["blacksmith", "might"],
  ["bravo", "guile"],
  ["commander", "might"],
  ["conduit", "guile"],
  ["conscript", "might"],
  ["courser", "guile"],
  ["crimson-dancer", "champions"],
  ["dissident", "champions"],
  ["dragoon", "champions"],
  ["dragoon-class", "champions"],
  ["elementalist", "power"],
  ["eliciter", "power"],
  ["envoy", "guile"],
  ["fey-adept", "power"],
  ["genius", "guile"],
  ["hedgewitch", "power"],
  ["incanter", "power"],
  ["kingking", "guile"],
  ["mageknight", "power"],
  ["mastermind", "guile"],
  ["mountebank", "champions"],
  ["necros", "champions"],
  ["prodigy", "champions"],
  ["professional", "guile"],
  ["raveler", "power"],
  ["raveler-class", "power"],
  ["reaper", "champions"],
  ["sage", "champions"],
  ["savant", "guile"],
  ["scholar", "might"],
  ["sentinel", "might"],
  ["shifter", "power"],
  ["soul-weaver", "power"],
  ["striker", "might"],
  ["symbiat", "power"],
  ["technician", "might"],
  ["thaumaturge", "power"],
  ["theorist", "guile"],
  ["troubadour", "champions"],
  ["warden", "might"],
  ["wraith", "power"],
]);

const KNOWN_CLASS_PARENTS = new Set([
  ...CLASS_SYSTEM_DEFAULTS.keys(),
  "alchemist",
  "antipaladin",
  "arcanist",
  "barbarian",
  "bard",
  "bloodrager",
  "brawler",
  "cavalier",
  "cleric",
  "druid",
  "fighter",
  "gunslinger",
  "hunter",
  "inquisitor",
  "investigator",
  "kineticist",
  "magus",
  "medium",
  "mesmerist",
  "monk",
  "ninja",
  "occultist",
  "oracle",
  "paladin",
  "psychic",
  "ranger",
  "renowned-warrior",
  "rogue",
  "samurai",
  "shaman",
  "skald",
  "slayer",
  "sorcerer",
  "spiritualist",
  "summoner",
  "swashbuckler",
  "unchained-barbarian",
  "unchained-monk",
  "unchained-rogue",
  "unchained-summoner",
  "vigilante",
  "warpriest",
  "witch",
  "wizard",
]);

const SPHERE_TEMPLATE_INCLUDES = new Set([
  "sop-template",
  "som-template",
  "sog-template",
  "cots",
  "tinker-template",
  "casting-traditions-2",
]);

const ARTICLE_TITLE_GUARD_RE =
  /^(?:using|about|how to|sphere templates|sphere bestiary|practitioner bestiary|tinker bestiary|martial packages|deific talents|aethership talents|passion talents|trial talents|advanced talents)/i;

const ARTICLE_SLUG_GUARD_RE =
  /^(?:using|about|how-to)-|-(?:rules|bestiary|templates|packages|discoveries|domains|powers|arcana|hexes|traits|options|fcbs|fcb-s|build|class-features|alternate-class-features)$|^(?:advanced-talents|aethership-talents|divine-talents|passion-talents|trial-talents|rogue-talents|slayer-talents|vigilante-talents|investigator-talents|beast-of-omen|shadow-familiar|oaths|strain|martial-companion|soulknife-blade-skills|the-eminent|airship-rules|incantations|inventioneering|mythic-spheres(?:-\d+)?|dominion|recharge-sphere-magic|rituals)$/;

const SPHERE_CORE_BOOKS = {
  power: "ultimate-spheres-of-power",
  might: "spheres-of-might",
  guile: "spheres-of-guile",
  champions: "champions-of-the-spheres",
};

function extractIncludes(rawText) {
  const list = [];
  for (const match of String(rawText).matchAll(
    /\[\[include\s+([^\]]+)\]\]/gi,
  )) {
    const target = match[1].trim().split(/\s+/)[0].toLowerCase();
    if (target && !list.includes(target)) list.push(target);
  }
  return list;
}

function hasSphereOverviewFile(spheresDir, sphereId) {
  return (
    fs.existsSync(path.join(spheresDir, `${sphereId}.md`)) ||
    fs.existsSync(path.join(spheresDir, sphereId, `${sphereId}.md`))
  );
}

function loadSphereSystemIndex(contentDir = DEFAULT_CONTENT_DIR) {
  const resolved = path.resolve(contentDir);
  if (sphereIndexCache.has(resolved)) return sphereIndexCache.get(resolved);
  const systemsBySphere = new Map();
  const booksBySystemSphere = new Map();
  for (const book of listSubdirectories(resolved)) {
    for (const sys of LIVE_SYSTEMS) {
      const spheresDir = path.join(resolved, book, sys, "spheres");
      for (const sphereId of listSphereIdsInDir(spheresDir)) {
        const set = systemsBySphere.get(sphereId) ?? new Set();
        set.add(sys);
        systemsBySphere.set(sphereId, set);
        if (hasSphereOverviewFile(spheresDir, sphereId)) {
          const key = `${sys}:${sphereId}`;
          const books = booksBySystemSphere.get(key) ?? new Set();
          books.add(book);
          booksBySystemSphere.set(key, books);
        }
      }
    }
  }
  const index = { systemsBySphere, booksBySystemSphere };
  sphereIndexCache.set(resolved, index);
  return index;
}

function normalizeSphereLookupSlug(baseSlug) {
  return String(baseSlug ?? "")
    .replace(/-(?:legendary-|advanced-|basic-)?talents$/, "")
    .replace(/-(?:sphere|packages|\d+)$/, "");
}

function hasSpheresTemplateInclude(includes) {
  return includes.some(
    (t) => SPHERE_TEMPLATE_INCLUDES.has(t) || t.startsWith("old-"),
  );
}

function isCrossSettingBook(bookSlug) {
  return (
    Boolean(bookSlug) &&
    (CROSS_SETTING_BOOKS.has(bookSlug) || bookSlug.startsWith("arcforge-"))
  );
}

function isSkybourneTabPage(rawText) {
  return /\[\[tab\s+Player['’]s Guide to Skybourne\]\]/i.test(rawText);
}

function isSkybourneRacePage(slug, parent, rawText) {
  if (SKYBOURNE_RACE_SLUGS.has(slug) || parent === "sphere-races") {
    return true;
  }
  return (
    isSkybourneTabPage(rawText) &&
    !slug.endsWith("-feats") &&
    !OUT_OF_SCOPE_SLUGS.has(slug)
  );
}

function stripNegatingWikiNotes(rawText) {
  return String(rawText).replace(
    /\*\*Wiki Note:\*\*[^\n]*(?:\bnot\s+(?:for\s+)?(?:the\s+)?(?:\[\[\[)?[^\n]*?\bSpheres of Power\b|if you['’]re looking for Spheres of Power\b)[^\n]*/gi,
    "",
  );
}

function hasCoreSpheresMarkers(rawText, includes) {
  if (hasSpheresTemplateInclude(includes)) return true;
  const cleaned = stripNegatingWikiNotes(rawText);
  return (
    /##(?:4b0092|993300|00c000)\|/i.test(cleaned) ||
    /\b(?:Blended Training|Combat Training|Skill Expertise|Spell Pool|Spherecaster|Martial Tradition|Trade Tradition|Unified Tradition|Casting Tradition|Spheres of Power|Spheres of Might|Spheres of Guile|Champions of the Spheres)\b/i.test(
      cleaned,
    )
  );
}

function hasSpheresMarkers(slug, parent, rawText, includes, lexicon) {
  if (slug.startsWith("old-")) return true;
  if (hasCoreSpheresMarkers(rawText, includes)) return true;
  if (isSkybourneRacePage(slug, parent, rawText)) return true;
  return extractDtrpgIds(rawText).some((id) => {
    const book = lexicon.dtrpgIdToBook.get(id);
    return book && !isCrossSettingBook(book);
  });
}

function hasMetaSlugOrPrefix(slug, baseSlug) {
  return (
    slug.startsWith("_") ||
    baseSlug.startsWith("_") ||
    META_SLUGS.has(slug) ||
    META_SLUGS.has(baseSlug) ||
    /^newsletter-\d+$/.test(slug) ||
    slug.startsWith("nav:") ||
    slug.startsWith("legal:")
  );
}

function isMetaPage(slug, baseSlug, parent, rawText) {
  if (hasMetaSlugOrPrefix(slug, baseSlug)) return true;
  if (parent === "templates" || parent === "newsletters") return true;
  return (
    /\[\[module\s+(?:ListPages|PageTree|Redirect|Pages)\b/i.test(rawText) &&
    !/\b(?:Hit Die|Talents|Prerequisites|Benefit)\b/i.test(rawText)
  );
}

function isOutOfScopeCossPage(title, rawText, includes) {
  if (!includes.includes("coss")) return false;
  if (hasCoreSpheresMarkers(rawText, includes)) return false;
  return (
    !/\bSphere\b/i.test(title) && !/^\+\*?\s+[^\n]*\bSphere\b/im.test(rawText)
  );
}

function isOutOfScopeArcforgePage(parent, title, rawText, includes) {
  if (hasSpheresTemplateInclude(includes)) return false;
  if (parent === "arcforge") return true;
  if (
    /\((?:Operative|Soldier|Technomancer|Mechanic|Solarian|Mystic)\s+Archetype\)/i.test(
      title,
    )
  ) {
    return true;
  }
  return (
    /\(Envoy\s+Archetype\)/i.test(title) &&
    /\b(?:small arms|longarms|heavy weapons|sniper weapons)\b/i.test(rawText)
  );
}

function hasOutOfScopeParent(parent) {
  return Boolean(
    parent &&
      (OUT_OF_SCOPE_PARENTS.has(parent) ||
        /^mythic-creatures-[a-z]$/.test(parent)),
  );
}

const OOS_MECHANIC_RE =
  /\b(?:Veilweaving|Essence Pool|Pactmaker|Bind Spirit|Akashic|Akasha Reshaped|Mythic Tier|Mythic Path|Ether Points?)\b/i;

function isOutOfScopePage(slug, parent, title, rawText, includes, lexicon) {
  if (
    OUT_OF_SCOPE_SLUGS.has(slug) ||
    /^talented-monster-creation(?:-|$)/.test(slug) ||
    hasOutOfScopeParent(parent)
  ) {
    return true;
  }
  if (
    isOutOfScopeArcforgePage(parent, title, rawText, includes) ||
    isOutOfScopeCossPage(title, rawText, includes)
  ) {
    return true;
  }
  if (hasSpheresMarkers(slug, parent, rawText, includes, lexicon)) return false;
  return (
    includes.some((t) => SIBLING_TEMPLATES.has(t)) ||
    OOS_MECHANIC_RE.test(rawText)
  );
}

function countColorOccurrences(rawText) {
  return {
    guile: (rawText.match(/#4B0092\|(?!\s*\[\[\[)/gi) ?? []).length,
    might: (rawText.match(/#993300\|(?!\s*\[\[\[)/gi) ?? []).length,
    champions: (rawText.match(/#00c000\|(?!\s*\[\[\[)/gi) ?? []).length,
  };
}

function pickDominantColorSystem(colors) {
  const pairs = [
    ["champions", colors.champions, "color:#00c000"],
    ["guile", colors.guile, "color:#4B0092"],
    ["might", colors.might, "color:#993300"],
  ];
  pairs.sort((a, b) => b[1] - a[1]);
  if (pairs[0][1] > pairs[1][1]) {
    return { system: pairs[0][0], signal: pairs[0][2] };
  }
  return null;
}

function resolveMultiTemplateSystem(colors, rawText) {
  const byColor = pickDominantColorSystem(colors);
  if (byColor && byColor.system !== "champions") return byColor;
  if (/\bBlended Training\b/i.test(rawText) || colors.champions > 0) {
    return { system: "champions", signal: "include:cots-dominant" };
  }
  return { system: "power", signal: "include:sop-fallback" };
}

function resolveSingleIncludeSystem(hasCots, tplSystem, preferChamp) {
  if (!hasCots) return { system: tplSystem, signal: `include:${tplSystem}` };
  return preferChamp
    ? { system: "champions", signal: `include:cots+${tplSystem}` }
    : { system: tplSystem, signal: `include:${tplSystem}` };
}

function buildIncludeMask(includes) {
  const hasSog = includes.includes("sog-template") ? "g" : "";
  const hasSom =
    includes.includes("som-template") || includes.includes("tinker-template")
      ? "m"
      : "";
  const hasSop = includes.includes("sop-template") ? "p" : "";
  return `${hasSog}${hasSom}${hasSop}`;
}

function detectSystemFromIncludes(includes, colors, rawText) {
  const hasCots = includes.includes("cots");
  const mask = buildIncludeMask(includes);
  const blended = /\bBlended Training\b/i.test(rawText);

  const singleHandlers = {
    g: () =>
      !hasCots ? { system: "guile", signal: "include:sog-template" } : null,
    m: () =>
      resolveSingleIncludeSystem(
        hasCots,
        "might",
        blended || colors.champions > colors.might,
      ),
    p: () =>
      resolveSingleIncludeSystem(
        hasCots,
        "power",
        blended || colors.champions > 0,
      ),
    "": () =>
      hasCots ? { system: "champions", signal: "include:cots" } : null,
  };

  const single = singleHandlers[mask]?.();
  if (single) return single;
  return hasCots || mask.includes("mp")
    ? resolveMultiTemplateSystem(colors, rawText)
    : null;
}

const MECHANIC_SYSTEM_RULES = [
  {
    system: "champions",
    signal: "mechanic:blended-training",
    strongRe: /\b(?:Blended Training|Unified Traditions?)\b/gi,
    weakRe: null,
  },
  {
    system: "guile",
    signal: "mechanic:skill-expertise",
    strongRe:
      /\b(?:Skill Expertise|Trade Traditions?|Operative Ability Modifier|Skill Leverage)\b/gi,
    weakRe: /\bSkill Talents?\b/gi,
  },
  {
    system: "might",
    signal: "mechanic:combat-training",
    strongRe: /\b(?:Combat Training|Martial Traditions?|Martial Focus)\b/gi,
    weakRe: /\bCombat Talents?\b/gi,
  },
  {
    system: "power",
    signal: "mechanic:casting",
    strongRe: /\b(?:Spell Pool|Casting Traditions?|Spherecaster)\b/gi,
    weakRe: /\b(?:Magic Talents?|Spell Points?|Caster Level)\b/gi,
  },
];

function scoreMechanicSystem(rawText) {
  let best = null;
  for (const rule of MECHANIC_SYSTEM_RULES) {
    const strongHits = (rawText.match(rule.strongRe) ?? []).length;
    const weakHits = rule.weakRe
      ? (rawText.match(rule.weakRe) ?? []).length
      : 0;
    const score = strongHits * 3 + weakHits;
    if (score > 0 && (!best || score > best.score)) {
      best = { system: rule.system, signal: rule.signal, score };
    }
  }
  return best;
}

function detectSphereSystemFromIndex(baseSlug, category, sphereIndex) {
  if (category !== "sphere" || !sphereIndex) return null;
  const systems =
    sphereIndex.systemsBySphere.get(baseSlug) ??
    sphereIndex.systemsBySphere.get(normalizeSphereLookupSlug(baseSlug));
  if (systems?.size !== 1) return null;
  return [...systems][0];
}

function detectSystemFromParentOrSlug(slug, parent, rawText, includes) {
  if (includes.some((t) => t.startsWith("old-"))) {
    return { system: "power", signals: ["include:old-*"] };
  }
  if (isSkybourneRacePage(slug, parent, rawText)) {
    return { system: "power", signals: ["skybourne-races"] };
  }
  if (parent === "spheres-of-might" || parent === "ultimate-engineering") {
    return { system: "might", signals: [`parent:${parent}`] };
  }
  if (parent === "spheres-of-power" || slug.startsWith("old-")) {
    return { system: "power", signals: ["parent:spheres-of-power"] };
  }
  const isBuild = /^[a-z-]+-sample-character$|^the-[a-z-]+$/.test(slug);
  if (isBuild && /\b(?:HP|AC|Base Atk)\b/.test(rawText)) {
    return { system: "power", signals: ["sample-build-default"] };
  }
  return { system: null, signals: [] };
}

function detectSystemFromFallbacks(
  slug,
  baseSlug,
  parent,
  category,
  rawText,
  includes,
  sphereIndex,
) {
  const classDefault =
    CLASS_SYSTEM_DEFAULTS.get(slug) ?? CLASS_SYSTEM_DEFAULTS.get(parent);
  if (classDefault) {
    return { system: classDefault, signals: [`class-default:${slug}`] };
  }
  const indexedSphereSys = detectSphereSystemFromIndex(
    baseSlug,
    category,
    sphereIndex,
  );
  if (indexedSphereSys) {
    return {
      system: indexedSphereSys,
      signals: [`sphere-index:${baseSlug}`],
    };
  }
  const mech = scoreMechanicSystem(rawText);
  if (mech) return { system: mech.system, signals: [mech.signal] };
  return detectSystemFromParentOrSlug(slug, parent, rawText, includes);
}

function detectSystem(
  slug,
  baseSlug,
  parent,
  category,
  rawText,
  includes,
  sphereIndex,
) {
  if (
    PF1E_CLASS_OPTION_SLUGS.has(slug) ||
    PF1E_CLASS_OPTION_SLUGS.has(baseSlug)
  ) {
    return { system: "pf1e", signals: ["pf1e-class-option-slug"] };
  }
  const colors = countColorOccurrences(rawText);
  const fromIncludes = detectSystemFromIncludes(includes, colors, rawText);
  if (fromIncludes) {
    return { system: fromIncludes.system, signals: [fromIncludes.signal] };
  }
  const byColor = pickDominantColorSystem(colors);
  if (byColor) return { system: byColor.system, signals: [byColor.signal] };
  return detectSystemFromFallbacks(
    slug,
    baseSlug,
    parent,
    category,
    rawText,
    includes,
    sphereIndex,
  );
}

function detectEditionFromText(slug, title, rawText) {
  if (slug.startsWith("old-") || /\bOriginal\b/i.test(title)) return "original";
  const polishedTitle = /\b(?:Polished|Diamond-Polished)\b/i.test(title);
  const polishedTab =
    /\[\[tab\s+(?:Polished(?:\s+Dark)?|Diamond-Polished)\]\]/i.test(rawText);
  if (slug.startsWith("polished-") || polishedTitle || polishedTab) {
    return "polished";
  }
  return /\[\[tab\s+Ultimate\]\]/i.test(rawText) ? "ultimate" : null;
}

function detectEdition(slug, title, rawText, defaultBook, lexicon) {
  const fromText = detectEditionFromText(slug, title, rawText);
  if (fromText) return fromText;
  return defaultBook
    ? (lexicon.bookMeta.get(defaultBook)?.edition ?? null)
    : null;
}

function stripEntrySourceLines(rawText) {
  const lines = String(rawText ?? "").split(/\r?\n/);
  let seenEntryHeading = false;
  return lines
    .filter((line) => {
      if (/^\+{3,}\*?\s+\S/.test(line)) {
        seenEntryHeading = true;
        return true;
      }
      if (seenEntryHeading && /^\s*\^\^\s*\*{0,2}Source:/i.test(line)) {
        return false;
      }
      return true;
    })
    .join("\n");
}

function resolveDtrpgBook(rawText, system, edition, lexicon) {
  const resolvedBooks = extractDtrpgIds(stripEntrySourceLines(rawText))
    .map((id) => lexicon.dtrpgIdToBook.get(id))
    .filter(Boolean);
  if (resolvedBooks.length === 0) return null;
  const preferred =
    edition === "original" ? "spheres-of-power" : SPHERE_CORE_BOOKS[system];
  return preferred && resolvedBooks.includes(preferred)
    ? preferred
    : resolvedBooks[0];
}

const POWER_EDITION_BOOKS = {
  original: "spheres-of-power",
  polished: "diamond-polished-spheres-dark-sphere",
};

const NON_DTRPG_BOOK_RULES = [
  [
    (slug, _p, rawText) =>
      isSkybourneTabPage(rawText) || isSkybourneRacePage(slug, _p, rawText),
    "players-guide-to-skybourne",
  ],
  [
    (slug, _p, rawText) =>
      slug.startsWith("drs-") || /\bDiamond-Polished\b/i.test(rawText),
    "diamond-polished-spheres-dark-sphere",
  ],
  [
    (_s, _p, rawText) =>
      /\*\*Wiki Note:\*\*|sample character for/i.test(rawText),
    "spheres-of-power-wiki",
  ],
];

function resolveUniqueSphereBook(baseSlug, category, system, sphereIndex) {
  if (category !== "sphere" || !system || !sphereIndex) return null;
  const sphereKey = normalizeSphereLookupSlug(baseSlug);
  const books =
    sphereIndex.booksBySystemSphere.get(`${system}:${baseSlug}`) ??
    sphereIndex.booksBySystemSphere.get(`${system}:${sphereKey}`);
  if (books?.size !== 1) return null;
  return [...books][0];
}

function resolveNonDtrpgBook(
  slug,
  baseSlug,
  parent,
  category,
  rawText,
  system,
  edition,
  lexicon,
  sphereIndex,
) {
  if (parent && lexicon.bookMeta.has(parent)) return parent;
  for (const [matches, book] of NON_DTRPG_BOOK_RULES) {
    if (matches(slug, parent, rawText)) return book;
  }
  const powerBook = system === "power" ? POWER_EDITION_BOOKS[edition] : null;
  if (powerBook) return powerBook;
  const uniqueSphereBook = resolveUniqueSphereBook(
    baseSlug,
    category,
    system,
    sphereIndex,
  );
  if (uniqueSphereBook) return uniqueSphereBook;
  return SPHERE_CORE_BOOKS[system] ?? null;
}

function resolveDefaultBook({
  slug,
  baseSlug,
  parent,
  category,
  rawText,
  system,
  edition,
  lexicon,
  sphereIndex,
}) {
  return (
    resolveDtrpgBook(rawText, system, edition, lexicon) ??
    resolveNonDtrpgBook(
      slug,
      baseSlug,
      parent,
      category,
      rawText,
      system,
      edition,
      lexicon,
      sphereIndex,
    )
  );
}

function isFeatPage(slug, title, includes) {
  if (/(?:uses-for-feats|associated-feats)/.test(slug)) return false;
  return (
    slug.endsWith("-feats") ||
    slug === "champion-feats" ||
    slug === "sphere-feats" ||
    slug === "reliance" ||
    includes.some((t) => /^old-.*-feats$/.test(t)) ||
    /\bFeats$/i.test(title)
  );
}

function hasSphereSections(rawText) {
  const hasTalentBlocks =
    /^\+\*?\s*(?:##[^|]+\|)?[A-Za-z -]+ Talents\b/im.test(rawText) &&
    /^\+{4}\*?\s+\S/m.test(rawText);
  if (hasTalentBlocks) return true;
  if (
    /\+\*?\s*(?:##[^|]+\|)?(?:Base Abilities|Basic Talents|Advanced Talents|Legendary Talents|Exceptional Talents|Sphere Packages|Sphere-Specific Drawbacks)\b/i.test(
      rawText,
    )
  ) {
    return true;
  }
  const hasGainClause =
    /\b(?:Base Abilities|Basic Talents|Advanced Talents|Legendary Talents|When (?:you|a (?:caster|character|practitioner|operative)) (?:first )?gains? (?:the [A-Za-z -]+|this) sphere|gains? access to the following)\b/i.test(
      rawText,
    );
  return (
    hasGainClause && /\+\*?\s*(?:##[^|]+\|)?[A-Za-z -]+ Talents/i.test(rawText)
  );
}

function isSpherePage(slug, title, rawText, includes, isClassParent) {
  if (
    isClassParent ||
    /^Sphere\s+/i.test(title) ||
    /\bArchetype\b/i.test(title)
  ) {
    return false;
  }
  return (
    hasSphereSections(rawText) ||
    /\bsphere$/i.test(title) ||
    includes.includes(`${slug}-2`) ||
    /^tinker(?:-(?:packages|talents))?$/.test(slug)
  );
}

function hasArchetypeSignals(slug, rawText) {
  return (
    /\bThis(?: ability)?\s+(?:replaces|alters|modifies)\b|\breplaces the\b|\breplaces one of the character/i.test(
      rawText,
    ) ||
    /\*\*Wiki Note:\*\*\s*This archetype\b/i.test(rawText) ||
    /^\*\*Weapon and Armor Proficienc(?:y|ies):\*\*/im.test(rawText) ||
    slug === "gourmand" ||
    slug === "luminary" ||
    (/^spheres?-[a-z-]+$/.test(slug) && /\bClass Features\b/i.test(rawText))
  );
}

function isArchetypePage(slug, rawText, isClassParent) {
  const isRacial =
    slug.includes("racial") ||
    /^\+{1,6}\*?\s+.*(?:Racial|Species)\s+Traits\b/im.test(rawText);
  if (isRacial) return false;
  return isClassParent || hasArchetypeSignals(slug, rawText);
}

function isPrestigeClassPage(slug, title, rawText, hasHitDie, hasClassTable) {
  if (PRESTIGE_ARCHETYPE_SLUGS.has(slug) || /\(Prestige Class\)/i.test(title)) {
    return true;
  }
  const hasRequirements =
    /\*\*Requirements\b|\+\*?\s*Requirements\b|\+{2}\s*(?:##[^|]+\|)?Prerequisites\b/i.test(
      rawText,
    );
  const has20Levels = /\|\|\s*20(?:th)?\s*\|\|/.test(rawText);
  return hasRequirements && (hasHitDie || hasClassTable) && !has20Levels;
}

function isBestiaryPage(title, rawText) {
  if (
    /\bSpheres Bestiary\b/i.test(title) ||
    /\[\[tab\s+[^\]]*\bSpheres Bestiary\b/i.test(rawText)
  ) {
    return true;
  }
  const crHeadings = rawText.match(/^\+{1,6}\*?\s+[^\n]*\bCR\s+\d+\b/gim);
  return (crHeadings?.length ?? 0) >= 2;
}

function isMagicItemCatalog(slug, baseSlug, title, rawText) {
  if (ITEM_CATALOG_SLUGS.has(slug) || ITEM_CATALOG_SLUGS.has(baseSlug)) {
    return true;
  }
  if (isBestiaryPage(title, rawText)) return false;
  return (
    /\*\*Aura\b/i.test(rawText) &&
    /\*\*CL\b/i.test(rawText) &&
    /\*\*Slot\b/i.test(rawText) &&
    /\*\*Price\b/i.test(rawText)
  );
}

function detectClassOrItemCategory(
  slug,
  baseSlug,
  title,
  rawText,
  isClassParent,
) {
  const hasHitDie =
    /\*\*Hit Die\b/i.test(rawText) || /\*\*Hit Dice:\*\*\s*d\d+/i.test(rawText);
  const hasClassTable =
    /\|\|[~ ]*(?:Class\s+)?Level\s*\|\|[~ ]*Base Attack Bonus/i.test(rawText);

  if (isPrestigeClassPage(slug, title, rawText, hasHitDie, hasClassTable)) {
    return {
      category: "prestige-class",
      signals: ["prestige-markers"],
      confidence: 0.93,
    };
  }
  if (
    !isClassParent &&
    hasHitDie &&
    (hasClassTable || /\*\*Class Skills\b/i.test(rawText))
  ) {
    return {
      category: "class",
      signals: ["hit-die", "class-skills"],
      confidence: 0.95,
    };
  }
  if (isMagicItemCatalog(slug, baseSlug, title, rawText)) {
    return {
      category: "magic-items",
      signals: ["item-catalog"],
      confidence: 0.94,
    };
  }
  return null;
}

function isGuardedArticlePage(slug, baseSlug, title, baseTitle, rawText) {
  if (/^tinker-(?:packages|talents)$/.test(baseSlug)) return false;
  if (
    PF1E_CLASS_OPTION_SLUGS.has(slug) ||
    PF1E_CLASS_OPTION_SLUGS.has(baseSlug) ||
    /\(Familiar Archetype\)/i.test(title)
  ) {
    return true;
  }
  return (
    ARTICLE_SLUG_GUARD_RE.test(slug) ||
    ARTICLE_SLUG_GUARD_RE.test(baseSlug) ||
    ARTICLE_TITLE_GUARD_RE.test(title) ||
    ARTICLE_TITLE_GUARD_RE.test(baseTitle) ||
    /\bsample character\b/i.test(rawText)
  );
}

function normalizeClassParent(parent) {
  return parent ? parent.replace(/-class$/, "") : "";
}

function detectBodyDrivenCategory(
  slug,
  baseSlug,
  title,
  parent,
  rawText,
  includes,
) {
  const normClassParent = normalizeClassParent(parent);
  const isClassParent =
    KNOWN_CLASS_PARENTS.has(parent) || KNOWN_CLASS_PARENTS.has(normClassParent);
  const classOrItem = detectClassOrItemCategory(
    slug,
    baseSlug,
    title,
    rawText,
    isClassParent,
  );
  if (classOrItem) return classOrItem;
  if (isSpherePage(slug, title, rawText, includes, isClassParent)) {
    return {
      category: "sphere",
      signals: ["sphere-sections"],
      confidence: 0.92,
    };
  }
  if (isArchetypePage(slug, rawText, isClassParent)) {
    return {
      category: "archetype",
      signals: [
        isClassParent ? `parent:${normClassParent}` : "replaces-or-alters",
      ],
      confidence: 0.92,
    };
  }
  return { category: "article", signals: ["article-default"], confidence: 0.9 };
}

function detectCategory(
  slug,
  baseSlug,
  title,
  baseTitle,
  parent,
  rawText,
  includes,
) {
  if (
    /(?:^|-)traditions(?:-\d+)?$/i.test(slug) ||
    /\bTraditions$/i.test(title)
  ) {
    return {
      category: "traditions",
      signals: ["slug:traditions"],
      confidence: 0.96,
    };
  }
  if (isFeatPage(slug, title, includes)) {
    return { category: "feats", signals: ["slug:feats"], confidence: 0.95 };
  }
  if (isGuardedArticlePage(slug, baseSlug, title, baseTitle, rawText)) {
    return {
      category: "article",
      signals: ["article-guard"],
      confidence: 0.94,
    };
  }
  return detectBodyDrivenCategory(
    slug,
    baseSlug,
    title,
    parent,
    rawText,
    includes,
  );
}

function detectParentClass(category, parent, rawText) {
  if (category !== "archetype") return undefined;
  const normClassParent = normalizeClassParent(parent);
  if (KNOWN_CLASS_PARENTS.has(parent)) return normClassParent;
  if (KNOWN_CLASS_PARENTS.has(normClassParent)) return normClassParent;
  const match = rawText.match(
    /\bis an archetype for the (\[?\[?\[?[A-Za-z ]+)/i,
  );
  if (!match) return undefined;
  return match[1]
    .replace(/[[\]|]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function buildInScopeClassification({
  cleanSlug,
  baseSlug,
  title,
  baseTitle,
  normParent,
  rawText,
  includes,
  lexicon,
  sphereIndex,
}) {
  const {
    category,
    signals: catSignals,
    confidence,
  } = detectCategory(
    cleanSlug,
    baseSlug,
    title,
    baseTitle,
    normParent,
    rawText,
    includes,
  );
  const { system, signals: sysSignals } = detectSystem(
    cleanSlug,
    baseSlug,
    normParent,
    category,
    rawText,
    includes,
    sphereIndex,
  );
  const preEdition = detectEdition(cleanSlug, title, rawText, null, lexicon);
  const defaultBook = resolveDefaultBook({
    slug: cleanSlug,
    baseSlug,
    parent: normParent,
    category,
    rawText,
    system,
    edition: preEdition,
    lexicon,
    sphereIndex,
  });
  const edition =
    preEdition ??
    detectEdition(cleanSlug, title, rawText, defaultBook, lexicon);
  const parentClass = detectParentClass(category, normParent, rawText);
  const result = {
    category,
    system,
    edition,
    defaultBook,
    confidence,
    signals: [...catSignals, ...sysSignals],
  };
  if (parentClass) result.parentClass = parentClass;
  return result;
}

/**
 * Auto-classify a Wikidot archive page into category, system, edition, and book.
 * @param {{ slug?: string, rawText?: string, lexicon?: ReturnType<typeof loadBookLexicon>, contentDir?: string }} [input]
 * @returns {{ category: string, system: string | null, edition: string | null, defaultBook: string | null, parentClass?: string, confidence: number, signals: string[] }}
 */
export function classifyArchivePage({
  slug,
  rawText,
  lexicon,
  contentDir,
} = {}) {
  const text = String(rawText ?? "");
  const cleanSlug = String(slug ?? "")
    .replace(/\.txt$/i, "")
    .toLowerCase();
  const baseSlug = cleanSlug.replace(/^old-/, "");
  const activeLexicon = lexicon ?? loadBookLexicon(contentDir);
  const sphereIndex = loadSphereSystemIndex(contentDir);
  const { title, parent } = parseArchiveHeader(text);
  const baseTitle = title.replace(/^old\s+/i, "");
  const normParent = parent.toLowerCase();
  const includes = extractIncludes(text);

  if (isMetaPage(cleanSlug, baseSlug, normParent, text)) {
    return {
      category: "meta",
      system: null,
      edition: null,
      defaultBook: null,
      confidence: 0.98,
      signals: ["meta-page"],
    };
  }
  if (
    isOutOfScopePage(
      cleanSlug,
      normParent,
      title,
      text,
      includes,
      activeLexicon,
    )
  ) {
    return {
      category: "out-of-scope",
      system: null,
      edition: null,
      defaultBook: null,
      confidence: 0.96,
      signals: ["sibling-or-oos"],
    };
  }
  return buildInScopeClassification({
    cleanSlug,
    baseSlug,
    title,
    baseTitle,
    normParent,
    rawText: text,
    includes,
    lexicon: activeLexicon,
    sphereIndex,
  });
}
