/**
 * Zero-config auto-classifier for Wikidot archive pages.
 *
 * Inspects archive headers, `[[include ...]]` templates, Wikidot color codes,
 * DTRPG product links, and structural RPG markers to determine category,
 * system, edition, default book, and optional parent class.
 */
import { extractDtrpgIds, loadBookLexicon } from "./lexicon.mjs";
import { parseArchiveHeader } from "./markup.mjs";

const META_SLUGS = new Set([
  "about",
  "akashic-template",
  "at-explanation",
  "character-creation-event",
  "citations-guide",
  "cm-template",
  "contact",
  "cots",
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
  "sog-template",
  "som-template",
  "sop-template",
  "spheres-of-guile",
  "spheres-of-might",
  "spheres-of-power",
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
  "additional-non-mythic-feats",
  "aegis-customizations",
  "akashic-feats",
  "akashic-mysteries",
  "alternate-justicar",
  "betrayer-creature",
  "cantor-hymns",
  "creature-templates",
  "critical-fumble-deck-table",
  "critical-hit-deck-table",
  "cthulhu-mythos",
  "dahren",
  "dark-schools",
  "elemental-scion-kineticist",
  "fairy-godmother",
  "freemind",
  "gonzo",
  "gonzo-feats",
  "henshin-hero",
  "heroes-of-the-jade-oath",
  "investitures",
  "magical-girl",
  "mythic-rules",
  "nexus",
  "other-options",
  "pact-magic",
  "radiant",
  "random-motivation-generator",
  "sporekeeper",
  "strange-magic",
  "unchained-empyrean-friar",
]);

const SIBLING_TEMPLATES = new Set([
  "akashic-template",
  "cm-template",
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

function hasSpheresMarkers(rawText, includes, lexicon) {
  if (
    includes.some(
      (t) => SPHERE_TEMPLATE_INCLUDES.has(t) || t.startsWith("old-"),
    )
  ) {
    return true;
  }
  if (extractDtrpgIds(rawText).some((id) => lexicon.dtrpgIdToBook.has(id))) {
    return true;
  }
  return (
    /##(?:4b0092|993300|00c000)\|/i.test(rawText) ||
    /\b(?:Blended Training|Combat Training|Skill Expertise|Spell Pool|Spherecaster|Martial Tradition|Trade Tradition|Unified Tradition|Casting Tradition|Spheres of Power|Spheres of Might|Spheres of Guile|Champions of the Spheres)\b/i.test(
      rawText,
    )
  );
}

function isMetaPage(slug, parent, rawText) {
  if (META_SLUGS.has(slug) || /^newsletter-\d+$/.test(slug)) return true;
  if (slug.startsWith("nav:") || slug.startsWith("legal:")) return true;
  if (parent === "templates" || parent === "newsletters") return true;
  return (
    /\[\[module\s+(?:ListPages|PageTree|Redirect)\b/i.test(rawText) &&
    !/\b(?:Hit Die|Talents|Prerequisites|Benefit)\b/i.test(rawText)
  );
}

function isOutOfScopePage(slug, parent, rawText, includes, lexicon) {
  if (OUT_OF_SCOPE_SLUGS.has(slug)) return true;
  const oosParent =
    parent &&
    (OUT_OF_SCOPE_PARENTS.has(parent) ||
      /^mythic-creatures-[a-z]$/.test(parent));
  if (oosParent) return true;
  if (hasSpheresMarkers(rawText, includes, lexicon)) return false;
  if (includes.some((t) => SIBLING_TEMPLATES.has(t))) return true;
  return /\b(?:Veilweaving|Essence Pool|Pactmaker|Bind Spirit|Akashic|Mythic Tier|Mythic Path)\b/i.test(
    rawText,
  );
}

function countColorOccurrences(rawText) {
  return {
    guile: (rawText.match(/#4B0092\|/gi) ?? []).length,
    might: (rawText.match(/#993300\|/gi) ?? []).length,
    champions: (rawText.match(/#00c000\|/gi) ?? []).length,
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
    re: /\b(?:Blended Training|Unified Traditions?)\b/i,
    system: "champions",
    signal: "mechanic:blended-training",
  },
  {
    re: /\b(?:Skill Expertise|Skill Talents?|Trade Traditions?|Operative Ability Modifier)\b/i,
    system: "guile",
    signal: "mechanic:skill-expertise",
  },
  {
    re: /\b(?:Combat Training|Martial Traditions?|Combat Talents?)\b/i,
    system: "might",
    signal: "mechanic:combat-training",
  },
  {
    re: /\b(?:Spell Pool|Casting Traditions?|Magic Talents?|Spherecaster)\b/i,
    system: "power",
    signal: "mechanic:casting",
  },
];

function detectSystemFromParentOrSlug(slug, parent, rawText, includes) {
  if (includes.some((t) => t.startsWith("old-"))) {
    return { system: "power", signals: ["include:old-*"] };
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

function detectSystemFromFallbacks(slug, parent, rawText, includes) {
  if (CLASS_SYSTEM_DEFAULTS.has(parent)) {
    return {
      system: CLASS_SYSTEM_DEFAULTS.get(parent),
      signals: [`parent-class:${parent}`],
    };
  }
  const mech = MECHANIC_SYSTEM_RULES.find((r) => r.re.test(rawText));
  if (mech) return { system: mech.system, signals: [mech.signal] };
  return detectSystemFromParentOrSlug(slug, parent, rawText, includes);
}

function detectSystem(slug, parent, rawText, includes) {
  if (PF1E_CLASS_OPTION_SLUGS.has(slug)) {
    return { system: "pf1e", signals: ["pf1e-class-option-slug"] };
  }
  const colors = countColorOccurrences(rawText);
  const fromIncludes = detectSystemFromIncludes(includes, colors, rawText);
  if (fromIncludes) {
    return { system: fromIncludes.system, signals: [fromIncludes.signal] };
  }
  const byColor = pickDominantColorSystem(colors);
  if (byColor) return { system: byColor.system, signals: [byColor.signal] };
  return detectSystemFromFallbacks(slug, parent, rawText, includes);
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

function resolveDtrpgBook(rawText, system, edition, lexicon) {
  const resolvedBooks = extractDtrpgIds(rawText)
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

function resolveNonDtrpgBook(slug, parent, rawText, system, edition, lexicon) {
  if (parent && lexicon.bookMeta.has(parent)) return parent;
  if (slug.startsWith("drs-") || /\bDiamond-Polished\b/i.test(rawText)) {
    return "diamond-polished-spheres-dark-sphere";
  }
  if (/\*\*Wiki Note:\*\*|sample character for/i.test(rawText)) {
    return "spheres-of-power-wiki";
  }
  if (system === "power" && POWER_EDITION_BOOKS[edition]) {
    return POWER_EDITION_BOOKS[edition];
  }
  return SPHERE_CORE_BOOKS[system] ?? null;
}

function resolveDefaultBook({
  slug,
  parent,
  rawText,
  system,
  edition,
  lexicon,
}) {
  return (
    resolveDtrpgBook(rawText, system, edition, lexicon) ??
    resolveNonDtrpgBook(slug, parent, rawText, system, edition, lexicon)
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

function isSpherePage(slug, title, rawText, includes, isClassParent) {
  if (
    isClassParent ||
    /^Sphere\s+/i.test(title) ||
    /\bArchetype\b/i.test(title)
  ) {
    return false;
  }
  const hasSections =
    /\+\*?\s*(?:##[^|]+\|)?(?:Base Abilities|Basic Talents|Advanced Talents|Legendary Talents|Exceptional Talents|Sphere Packages|Sphere-Specific Drawbacks)\b/i.test(
      rawText,
    ) ||
    (/\b(?:Base Abilities|Basic Talents|Advanced Talents|Legendary Talents|When (?:you|a (?:caster|character|practitioner|operative)) (?:first )?gains? the [A-Z][a-z]+ sphere|when you gain the [A-Z][a-z]+ sphere|gains? access to the following)\b/i.test(
      rawText,
    ) &&
      /\+\s*(?:##[^|]+\|)?[A-Za-z ]+ Talents/i.test(rawText));
  return (
    hasSections ||
    /\bsphere$/i.test(title) ||
    includes.includes(`${slug}-2`) ||
    /^tinker(?:-(?:packages|talents))?$/.test(slug)
  );
}

function isArchetypePage(slug, rawText, isClassParent) {
  const isRacial =
    slug.includes("racial") ||
    /^\+{1,6}\*?\s+.*Racial Traits\b/im.test(rawText);
  if (isRacial) return false;
  const hasReplaces =
    /\bThis(?: ability)?\s+(?:replaces|alters|modifies)\b|\breplaces the\b|\breplaces one of the character/i.test(
      rawText,
    );
  return (
    isClassParent ||
    hasReplaces ||
    slug === "gourmand" ||
    slug === "luminary" ||
    (/^spheres?-[a-z-]+$/.test(slug) && /\bClass Features\b/i.test(rawText))
  );
}

function isPrestigeClassPage(slug, title, rawText, hasHitDie, hasClassTable) {
  if (PRESTIGE_ARCHETYPE_SLUGS.has(slug) || /\(Prestige Class\)/i.test(title)) {
    return true;
  }
  const hasRequirements =
    /\*\*Requirements\b|\+\s*Requirements\b|\+{2}\s*(?:##[^|]+\|)?Prerequisites\b/i.test(
      rawText,
    );
  const has20Levels = /\|\|\s*20(?:th)?\s*\|\|/.test(rawText);
  return hasRequirements && (hasHitDie || hasClassTable) && !has20Levels;
}

function isMagicItemCatalog(slug, rawText) {
  if (ITEM_CATALOG_SLUGS.has(slug)) return true;
  return (
    /\*\*Aura\b/i.test(rawText) &&
    /\*\*CL\b/i.test(rawText) &&
    /\*\*Slot\b/i.test(rawText) &&
    /\*\*Price\b/i.test(rawText)
  );
}

function detectClassOrItemCategory(slug, title, rawText, isClassParent) {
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
  if (isMagicItemCatalog(slug, rawText)) {
    return {
      category: "magic-items",
      signals: ["item-catalog"],
      confidence: 0.94,
    };
  }
  return null;
}

function isGuardedArticlePage(slug, title, rawText) {
  return (
    ARTICLE_SLUG_GUARD_RE.test(slug) ||
    ARTICLE_TITLE_GUARD_RE.test(title) ||
    /\bsample character\b/i.test(rawText)
  );
}

function detectCategory(slug, title, parent, rawText, includes) {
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
  if (isGuardedArticlePage(slug, title, rawText)) {
    return {
      category: "article",
      signals: ["article-guard"],
      confidence: 0.94,
    };
  }
  const isClassParent = KNOWN_CLASS_PARENTS.has(parent);
  const classOrItem = detectClassOrItemCategory(
    slug,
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
      signals: [isClassParent ? `parent:${parent}` : "replaces-or-alters"],
      confidence: 0.92,
    };
  }
  return { category: "article", signals: ["article-default"], confidence: 0.9 };
}

function detectParentClass(category, parent, rawText) {
  if (category !== "archetype") return undefined;
  if (KNOWN_CLASS_PARENTS.has(parent)) return parent;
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
  title,
  normParent,
  rawText,
  includes,
  lexicon,
}) {
  const { system, signals: sysSignals } = detectSystem(
    cleanSlug,
    normParent,
    rawText,
    includes,
  );
  const preEdition = detectEdition(cleanSlug, title, rawText, null, lexicon);
  const defaultBook = resolveDefaultBook({
    slug: cleanSlug,
    parent: normParent,
    rawText,
    system,
    edition: preEdition,
    lexicon,
  });
  const edition =
    preEdition ??
    detectEdition(cleanSlug, title, rawText, defaultBook, lexicon);
  const {
    category,
    signals: catSignals,
    confidence,
  } = detectCategory(cleanSlug, title, normParent, rawText, includes);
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
  const activeLexicon = lexicon ?? loadBookLexicon(contentDir);
  const { title, parent } = parseArchiveHeader(text);
  const normParent = parent.toLowerCase();
  const includes = extractIncludes(text);

  if (isMetaPage(cleanSlug, normParent, text)) {
    return {
      category: "meta",
      system: null,
      edition: null,
      defaultBook: null,
      confidence: 0.98,
      signals: ["meta-page"],
    };
  }
  if (isOutOfScopePage(cleanSlug, normParent, text, includes, activeLexicon)) {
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
    title,
    normParent,
    rawText: text,
    includes,
    lexicon: activeLexicon,
  });
}
