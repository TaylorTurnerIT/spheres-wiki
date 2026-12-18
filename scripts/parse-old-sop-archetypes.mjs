#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power PF1e archetype archive pages (`old-*.txt`).
 *
 * Enforces a strict two-phase validate-before-write pipeline:
 *   1. Parse and validate all headings (standard and starred), bold features,
 *      tables, links, book routing, DTRPG/body citations, className carriers,
 *      replaces/alters/mutuallyExclusive/classOverrides/spheres metadata, body
 *      artifacts, reuse invariants, and same-edition ID collisions in memory.
 *   2. Abort with a nonzero exit code and zero written files if any blocking
 *      issue is found; otherwise write clean Markdown files (or report in
 *      `--dry-run` mode, which is the default).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";
import { fmArray, kebab } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";
import {
  buildRepoLinkResolver,
  cleanOldSopBody,
  preprocessOldSopSource,
  stripWikidotColor,
} from "./parse-old-sop.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";

export const DTRPG_BOOK_MAP = {
  129448: "spheres-of-power",
  151284: "spheres-of-power-expanded-options",
  173399: "players-guide-to-skybourne",
  196160: "shapeshifters-handbook",
  245677: "abjurers-handbook",
  253494: "archetypes-of-power",
  260006: "necromancers-handbook",
  265379: "tempestarians-handbook",
  268665: "fey-binders-handbook",
  271735: "worldwalkers-handbook",
  271823: "arcforge-campaign-setting-spheres-of-influence",
  276206: "spheres-apocrypha-apex-shifter",
  281560: "generals-handbook",
};

const INLINE_CITATION_BOOK_MAP = {
  core: "spheres-of-power",
  eo: "spheres-of-power-expanded-options",
  "abj. hb": "abjurers-handbook",
  "abj hb": "abjurers-handbook",
  "fey hb": "fey-binders-handbook",
  cs: "champions-of-the-spheres",
};

const BODY_SOURCE_BOOK_MAP = {
  "spheres of power": "spheres-of-power",
  "spheres of power: expanded options": "spheres-of-power-expanded-options",
  "the player's guide to skybourne": "players-guide-to-skybourne",
  "player's guide to skybourne": "players-guide-to-skybourne",
  "the shapeshifter's handbook": "shapeshifters-handbook",
  "shapeshifter's handbook": "shapeshifters-handbook",
  "the abjurer's handbook": "abjurers-handbook",
  "abjurer's handbook": "abjurers-handbook",
  "archetypes of power": "archetypes-of-power",
  "the necromancer's handbook": "necromancers-handbook",
  "necromancer's handbook": "necromancers-handbook",
  "the tempestarian's handbook": "tempestarians-handbook",
  "tempestarian's handbook": "tempestarians-handbook",
  "the sanguinist's handbook": "sanguinists-handbook",
  "sanguinist's handbook": "sanguinists-handbook",
};

// Mixed/editionless books whose `_book.yaml` omits `edition` MUST receive
// explicit `edition: "original"` on both the archetype AND every feature.
export const MIXED_EDITION_BOOKS = new Set([
  "abjurers-handbook",
  "archetypes-of-power",
  "players-guide-to-skybourne",
  "champions-of-the-spheres",
  "the-bear-sphere",
  "wild-magic",
  "worlds-of-power",
  "spheres-apocrypha-apex-shifter",
  "generals-handbook",
]);

const PROTECTED_BOOKS = new Set(["ultimate-spheres-of-power"]);

// 11 verified editionless PF1e archetypes reused in place (never touched).
export const REUSED_EXISTING_ARCHETYPES = {
  "faithful-shepherd": "abjurers-handbook",
  "impossible-warrior": "abjurers-handbook",
  "arcane-weaponeer": "archetypes-of-power",
  "cosmic-sage": "archetypes-of-power",
  "dual-blooded-sorcerer": "archetypes-of-power",
  "masked-adept": "archetypes-of-power",
  "mystic-scion": "archetypes-of-power",
  nightblazer: "archetypes-of-power",
  psychomancer: "archetypes-of-power",
  "soul-with-many-faces": "archetypes-of-power",
  "withering-witch": "archetypes-of-power",
};

// 15 verified editionless Sphere-class archetypes reused in place (never touched).
export const REUSED_SPHERE_ARCHETYPES = {
  collective: "generals-handbook",
  draugr: "champions-of-the-spheres",
  "empathic-duelist": "champions-of-the-spheres",
  "martial-armorist": "champions-of-the-spheres",
  "martial-hedgewitch": "champions-of-the-spheres",
  "martial-mageknight": "champions-of-the-spheres",
  "martial-shifter": "champions-of-the-spheres",
  "spirit-blade": "champions-of-the-spheres",
  vector: "champions-of-the-spheres",
  "living-weapon": "abjurers-handbook",
  "marshal-controller": "abjurers-handbook",
  mage: "worlds-of-power",
  shaman: "worlds-of-power",
  wunderkind: "worlds-of-power",
  savant: "spheres-of-might",
};

export const ALL_REUSED_ARCHETYPES = {
  ...REUSED_EXISTING_ARCHETYPES,
  ...REUSED_SPHERE_ARCHETYPES,
};

function cfg(id, name, className, defaultBook, spheres = []) {
  return {
    id,
    name,
    className,
    sourceFile: `old-${id}.txt`,
    defaultBook,
    spheres,
  };
}

export const OLD_PF1E_ARCHETYPE_CONFIGS = Object.fromEntries(
  [
    // DTRPG 129448 — Spheres of Power (Core)
    cfg("sphere-bard", "Sphere Bard", "bard", "spheres-of-power"),
    cfg("sphere-cleric", "Sphere Cleric", "cleric", "spheres-of-power"),
    cfg("sphere-druid", "Sphere Druid", "druid", "spheres-of-power"),
    cfg("sphere-paladin", "Sphere Paladin", "paladin", "spheres-of-power"),
    cfg("sphere-ranger", "Sphere Ranger", "ranger", "spheres-of-power"),
    cfg("sphere-sorcerer", "Sphere Sorcerer", "sorcerer", "spheres-of-power"),
    cfg("sphere-wizard", "Sphere Wizard", "wizard", "spheres-of-power"),

    // DTRPG 151284 — Spheres of Power: Expanded Options
    cfg(
      "sphere-arcanist",
      "Sphere Arcanist",
      "arcanist",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-bloodrager",
      "Sphere Bloodrager",
      "bloodrager",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-hunter",
      "Sphere Hunter",
      "hunter",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-inquisitor",
      "Sphere Inquisitor",
      "inquisitor",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-magus",
      "Sphere Magus",
      "magus",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-oracle",
      "Sphere Oracle",
      "oracle",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-shaman",
      "Sphere Shaman",
      "shaman",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-skald",
      "Sphere Skald",
      "skald",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-summoner",
      "Sphere Summoner",
      "summoner",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-warpriest",
      "Sphere Warpriest",
      "warpriest",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "sphere-witch",
      "Sphere Witch",
      "witch",
      "spheres-of-power-expanded-options",
    ),

    // DTRPG 196160 — The Shapeshifter's Handbook
    cfg("beastsoul-monk", "Beastsoul Monk", "monk", "shapeshifters-handbook", [
      "alteration",
    ]),

    // DTRPG 245677 — The Abjurer's Handbook (mixed book -> explicit original)
    cfg(
      "shield-of-the-gods",
      "Shield of the Gods",
      "inquisitor",
      "abjurers-handbook",
      ["protection"],
    ),

    // DTRPG 253494 — Archetypes of Power (mixed book -> explicit original)
    cfg("ascendant-mind", "Ascendant Mind", "psychic", "archetypes-of-power"),
    cfg(
      "conniving-bastard",
      "Conniving Bastard",
      "mesmerist",
      "archetypes-of-power",
    ),
    cfg(
      "devoted-disciple",
      "Devoted Disciple",
      "warpriest",
      "archetypes-of-power",
    ),
    cfg("knave", "Knave", "bard", "archetypes-of-power"),

    // DTRPG 260006 — The Necromancer's Handbook
    cfg(
      "cursed-stranger",
      "Cursed Stranger",
      "gunslinger",
      "necromancers-handbook",
      ["death"],
    ),
    cfg("jikininki", "Jikininki", "ranger", "necromancers-handbook", ["death"]),
    cfg(
      "spectral-infiltrator",
      "Spectral Infiltrator",
      "rogue",
      "necromancers-handbook",
      ["death"],
    ),

    // DTRPG 265379 — The Tempestarian's Handbook
    cfg("storm-herald", "Storm Herald", "skald", "tempestarians-handbook", [
      "weather",
    ]),

    // Verified Skybourne (DTRPG 173399, mixed book -> explicit original)
    cfg(
      "halfling-dragonrider",
      "Halfling Dragonrider",
      "cavalier",
      "players-guide-to-skybourne",
      ["conjuration"],
    ),

    // Verified Blood handbook (`old-blood.txt`): the Blood sphere debuted in
    // 2019 *The Sanguinist's Handbook*; `[CS]` on `old-blood.txt:253` denotes
    // Champions blended-training rules, not the 2017 *Champions of the Spheres* book.
    cfg("hemophage", "Hemophage", "bloodrager", "sanguinists-handbook", [
      "blood",
    ]),
    cfg(
      "hemetic-philosopher",
      "Hemetic Philosopher",
      "alchemist",
      "sanguinists-handbook",
      ["blood"],
    ),

    // Verified sphere-handbook-indexed PF1e archetypes (`old-<sphere>.txt`):
    // `alter-ego` is indexed under Conjuration-Focused Archetypes in `old-conjuration.txt`.
    cfg("alter-ego", "Alter-Ego", "vigilante", "conjurers-handbook", [
      "conjuration",
    ]),
    cfg(
      "archaic-alchemist",
      "Archaic Alchemist",
      "alchemist",
      "geomancers-handbook",
      ["nature"],
    ),
    cfg("blind-swordsman", "Blind Swordsman", "samurai", "diviners-handbook", [
      "divination",
    ]),
    cfg(
      "combat-engineer",
      "Combat Engineer",
      "alchemist",
      "battlemages-handbook",
      ["war"],
    ),
    cfg(
      "divine-heretic",
      "Divine Heretic",
      "warpriest",
      "battlemages-handbook",
      ["war"],
    ),
    cfg(
      "eclectic-researcher",
      "Eclectic Researcher",
      "wizard",
      "enhancers-handbook",
      ["enhancement"],
    ),
    cfg("essentialist", "Essentialist", "alchemist", "vivomancers-handbook", [
      "life",
    ]),
    cfg("folk-healer", "Folk Healer", "ranger", "vivomancers-handbook", [
      "life",
    ]),
    cfg("fracture", "Fracture", "fighter", "chronomancers-handbook", ["time"]),
    cfg("geosurveyor", "Geosurveyor", "ranger", "geomancers-handbook", [
      "nature",
    ]),
    cfg(
      "glass-eye-gunmage",
      "Glass Eye Gunmage",
      "gunslinger",
      "illuminators-handbook",
      ["light"],
    ),
    cfg("impressor", "Impressor", "fighter", "mentalists-handbook", ["mind"]),
    cfg(
      "lucky-bastard",
      "Lucky Bastard",
      "unchained-rogue",
      "auspicians-handbook",
      ["fate"],
    ),
    cfg(
      "ordained-hunter",
      "Ordained Hunter",
      "inquisitor",
      "auspicians-handbook",
      ["fate"],
    ),
    cfg(
      "parzivalian-knight",
      "Parzivalian Knight",
      "paladin",
      "auspicians-handbook",
      ["fate"],
    ),
    cfg("psychic-medium", "Psychic Medium", "medium", "diviners-handbook", [
      "divination",
    ]),
    cfg("psyforensic", "Psyforensic", "investigator", "diviners-handbook", [
      "divination",
    ]),
    cfg(
      "shadow-boxer",
      "Shadow Boxer",
      "unchained-monk",
      "nyctomancers-handbook",
      ["dark"],
    ),
    cfg(
      "snake-oil-salesman",
      "Snake Oil Salesman",
      "rogue",
      "enhancers-handbook",
      ["enhancement"],
    ),
    cfg("spirit-mender", "Spirit Mender", "druid", "vivomancers-handbook", [
      "life",
    ]),
    cfg("spirit-wielder", "Spirit-Wielder", "fighter", "enhancers-handbook", [
      "enhancement",
    ]),
    cfg(
      "talent-thief",
      "Talent Thief",
      "unchained-rogue",
      "nyctomancers-handbook",
      ["dark"],
    ),
    cfg("time-stalker", "Time Stalker", "slayer", "chronomancers-handbook", [
      "time",
    ]),
    cfg("time-thief", "Time Thief", "rogue", "chronomancers-handbook", [
      "time",
    ]),
    cfg(
      "treasure-seeker",
      "Treasure Seeker",
      "unchained-rogue",
      "diviners-handbook",
      ["divination"],
    ),
    cfg("wandslinger", "Wandslinger", "gunslinger", "destroyers-handbook", [
      "destruction",
    ]),
    cfg("war-hero", "War Hero", "fighter", "battlemages-handbook", ["war"]),
    cfg(
      "worldsoul-incarnate",
      "Worldsoul Incarnate",
      "barbarian",
      "vivomancers-handbook",
      ["life"],
    ),
    cfg("yamabushi", "Yamabushi", "unchained-monk", "geomancers-handbook", [
      "nature",
    ]),

    // Verified *The Wraith* (DTRPG 253910, merged in PR #157; inherits edition: "original")
    cfg("ghost-stepper", "Ghost Stepper", "rogue", "the-wraith"),
  ].map((entry) => [entry.id, entry]),
);

// 96 Original Spheres of Power Sphere-class archetypes (Wave 6B-2).
export const OLD_SPHERE_ARCHETYPE_CONFIGS = Object.fromEntries(
  [
    // Split Ultimate Isolation — DTRPG 271823 Arcforge Campaign Setting: Spheres of Influence
    cfg(
      "technopath",
      "Technopath",
      "symbiat",
      "arcforge-campaign-setting-spheres-of-influence",
      ["mind"],
    ),

    // DTRPG 151284 — Spheres of Power: Expanded Options (27)
    cfg(
      "beastmind",
      "Beastmind",
      "shifter",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "devourer",
      "Devourer",
      "thaumaturge",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "divine-lariat",
      "Divine Lariat",
      "mageknight",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "dragonblooded-mortal",
      "Dragonblooded Mortal",
      "hedgewitch",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "dragoon",
      "Dragoon",
      "mageknight",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "dual-channeler",
      "Dual Channeler",
      "soul-weaver",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "earth-warrior",
      "Earth Warrior",
      "elementalist",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "flame-warrior",
      "Flame Warrior",
      "elementalist",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "geomancer",
      "Geomancer",
      "elementalist",
      "spheres-of-power-expanded-options",
      ["nature"],
    ),
    cfg(
      "hypnotist",
      "Hypnotist",
      "eliciter",
      "spheres-of-power-expanded-options",
    ),
    cfg("id", "Id", "eliciter", "spheres-of-power-expanded-options"),
    cfg(
      "lichling",
      "Lichling",
      "soul-weaver",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "pack-master",
      "Pack Master",
      "shifter",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "pactmage",
      "Pactmage",
      "thaumaturge",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "reincarnated-master",
      "Reincarnated Master",
      "incanter",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "seelie-disciple",
      "Seelie Disciple",
      "fey-adept",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "symbiotic-knight",
      "Symbiotic Knight",
      "armorist",
      "spheres-of-power-expanded-options",
    ),
    cfg("synapse", "Synapse", "symbiat", "spheres-of-power-expanded-options"),
    cfg(
      "telekinetic-warrior",
      "Telekinetic Warrior",
      "symbiat",
      "spheres-of-power-expanded-options",
      ["telekinesis"],
    ),
    cfg(
      "triple-goddess",
      "Triple Goddess",
      "hedgewitch",
      "spheres-of-power-expanded-options",
      ["death", "fate", "life"],
    ),
    cfg(
      "unseelie-disciple",
      "Unseelie Disciple",
      "fey-adept",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "utterdark-champion",
      "Utterdark Champion",
      "mageknight",
      "spheres-of-power-expanded-options",
      ["dark"],
    ),
    cfg(
      "warleader",
      "Warleader",
      "armorist",
      "spheres-of-power-expanded-options",
    ),
    cfg("warlock", "Warlock", "incanter", "spheres-of-power-expanded-options"),
    cfg(
      "warrior-of-holy-light",
      "Warrior of Holy Light",
      "mageknight",
      "spheres-of-power-expanded-options",
      ["light"],
    ),
    cfg(
      "water-warrior",
      "Water Warrior",
      "elementalist",
      "spheres-of-power-expanded-options",
    ),
    cfg(
      "wind-warrior",
      "Wind Warrior",
      "elementalist",
      "spheres-of-power-expanded-options",
    ),

    // DTRPG 260006 — The Necromancer's Handbook (5)
    cfg("bonewright", "Bonewright", "armorist", "necromancers-handbook", [
      "death",
    ]),
    cfg(
      "dread-crusader",
      "Dread Crusader",
      "mageknight",
      "necromancers-handbook",
      ["death"],
    ),
    cfg("famine-spirit", "Famine Spirit", "shifter", "necromancers-handbook", [
      "death",
    ]),
    cfg("gravecrawler", "Gravecrawler", "symbiat", "necromancers-handbook", [
      "death",
    ]),
    cfg("soul-adept", "Soul Adept", "elementalist", "necromancers-handbook", [
      "death",
    ]),

    // DTRPG 196160 — The Shapeshifter's Handbook (4)
    cfg(
      "experimentalist",
      "Experimentalist",
      "thaumaturge",
      "shapeshifters-handbook",
      ["alteration"],
    ),
    cfg("protean", "Protean", "shifter", "shapeshifters-handbook", [
      "alteration",
    ]),
    cfg("resizer", "Resizer", "mageknight", "shapeshifters-handbook", [
      "alteration",
    ]),
    cfg("warshifter", "Warshifter", "shifter", "shapeshifters-handbook", [
      "alteration",
    ]),

    // DTRPG 268665 — The Fey Binder's Handbook (1 + 1 unmatched)
    cfg("sidhe-invoker", "Sidhe Invoker", "fey-adept", "fey-binders-handbook", [
      "fallen-fey",
    ]),
    cfg("fey-incarnate", "Fey Incarnate", "shifter", "fey-binders-handbook", [
      "alteration",
      "fallen-fey",
    ]),

    // DTRPG 265379 — The Tempestarian's Handbook (1)
    cfg("vajrahasta", "Vajrahasta", "armorist", "tempestarians-handbook", [
      "weather",
    ]),

    // Sphere handbooks without explicit DTRPG links (51)
    // Destroyer's Handbook (7)
    cfg(
      "admixture-savant",
      "Admixture Savant",
      "elementalist",
      "destroyers-handbook",
      ["destruction"],
    ),
    cfg("blaster", "Blaster", "armorist", "destroyers-handbook", [
      "destruction",
    ]),
    cfg("doomblade", "Doomblade", "mageknight", "destroyers-handbook", [
      "destruction",
    ]),
    cfg(
      "elemental-scion",
      "Elemental Scion",
      "shifter",
      "destroyers-handbook",
      ["alteration", "destruction"],
    ),
    cfg("entropic-sage", "Entropic Sage", "hedgewitch", "destroyers-handbook", [
      "destruction",
    ]),
    cfg(
      "kinetic-scourge",
      "Kinetic Scourge",
      "mageknight",
      "destroyers-handbook",
      ["destruction"],
    ),
    cfg(
      "soulfire-master",
      "Soulfire Master",
      "thaumaturge",
      "destroyers-handbook",
      ["destruction"],
    ),

    // Wild Magic (2, mixed book -> explicit edition: "original")
    cfg("arcanophage", "Arcanophage", "elementalist", "wild-magic"),
    cfg("wild-mage", "Wild Mage", "thaumaturge", "wild-magic"),

    // Mentalist's Handbook (3)
    cfg("beastlord", "Beastlord", "shifter", "mentalists-handbook", ["mind"]),
    cfg("egregore", "Egregore", "symbiat", "mentalists-handbook", ["mind"]),
    cfg("fright-wright", "Fright Wright", "eliciter", "mentalists-handbook", [
      "mind",
    ]),

    // Sanguinist's Handbook (1)
    cfg("bloodscarred", "Bloodscarred", "symbiat", "sanguinists-handbook", [
      "blood",
    ]),

    // Chronomancer's Handbook (1)
    cfg("chronomancer", "Chronomancer", "symbiat", "chronomancers-handbook", [
      "time",
    ]),

    // Battlemage's Handbook (5)
    cfg("dark-presence", "Dark Presence", "eliciter", "battlemages-handbook", [
      "war",
    ]),
    cfg(
      "ghost-sovereign",
      "Ghost Sovereign",
      "soul-weaver",
      "battlemages-handbook",
      ["war"],
    ),
    cfg("iron-mage", "Iron Mage", "hedgewitch", "battlemages-handbook", [
      "war",
    ]),
    cfg("wardmage", "Wardmage", "mageknight", "battlemages-handbook", ["war"]),
    cfg("warmonger", "Warmonger", "symbiat", "battlemages-handbook", ["war"]),

    // Nyctomancer's Handbook (5)
    cfg("darkshaper", "Darkshaper", "armorist", "nyctomancers-handbook", [
      "dark",
    ]),
    cfg("invidian", "Invidian", "symbiat", "nyctomancers-handbook", ["dark"]),
    cfg(
      "nocturnal-predator",
      "Nocturnal Predator",
      "shifter",
      "nyctomancers-handbook",
      ["dark"],
    ),
    cfg("skulk", "Skulk", "fey-adept", "nyctomancers-handbook", ["dark"]),
    cfg("void-gazer", "Void Gazer", "thaumaturge", "nyctomancers-handbook", [
      "dark",
    ]),

    // Creator's Handbook (4)
    cfg("dustbringer", "Dustbringer", "mageknight", "creators-handbook", [
      "creation",
    ]),
    cfg(
      "knight-of-willpower",
      "Knight of Willpower",
      "thaumaturge",
      "creators-handbook",
      ["creation"],
    ),
    cfg("lingchi-warrior", "Lingchi Warrior", "armorist", "creators-handbook", [
      "creation",
    ]),
    cfg("word-witch", "Word Witch", "fey-adept", "creators-handbook", [
      "creation",
    ]),

    // Diviner's Handbook (1)
    cfg(
      "eldritch-cultist",
      "Eldritch Cultist",
      "thaumaturge",
      "diviners-handbook",
      ["divination"],
    ),

    // Telekinetic's Handbook (4)
    cfg(
      "electrokinetic",
      "Electrokinetic",
      "elementalist",
      "telekinetics-handbook",
      ["telekinesis"],
    ),
    cfg(
      "hekatonkheires",
      "Hekatonkheires",
      "symbiat",
      "telekinetics-handbook",
      ["telekinesis"],
    ),
    cfg("soaring-blade", "Soaring Blade", "armorist", "telekinetics-handbook", [
      "telekinesis",
    ]),
    cfg(
      "unseen-horror",
      "Unseen Horror",
      "thaumaturge",
      "telekinetics-handbook",
      ["telekinesis"],
    ),

    // Auspician's Handbook (1)
    cfg("grim-disciple", "Grim Disciple", "mageknight", "auspicians-handbook", [
      "fate",
    ]),

    // Enhancer's Handbook (2)
    cfg(
      "herculean-scion",
      "Herculean Scion",
      "mageknight",
      "enhancers-handbook",
      ["enhancement"],
    ),
    cfg("whitesmith", "Whitesmith", "armorist", "enhancers-handbook", [
      "enhancement",
    ]),

    // Conjurer's Handbook (4)
    cfg(
      "knight-summoner",
      "Knight-Summoner",
      "mageknight",
      "conjurers-handbook",
      ["conjuration"],
    ),
    cfg("pact-master", "Pact Master", "thaumaturge", "conjurers-handbook", [
      "conjuration",
    ]),
    cfg(
      "twinsoul-elementalist",
      "Twinsoul Elementalist",
      "elementalist",
      "conjurers-handbook",
      ["conjuration"],
    ),
    cfg("void-wielder", "Void Wielder", "armorist", "conjurers-handbook", [
      "conjuration",
    ]),

    // Trickster's Handbook (2)
    cfg("operative", "Operative", "symbiat", "tricksters-handbook", [
      "illusion",
    ]),
    cfg("solipsist", "Solipsist", "fey-adept", "tricksters-handbook", [
      "illusion",
    ]),

    // Vivomancer's Handbook (1)
    cfg("pharmakon", "Pharmakon", "soul-weaver", "vivomancers-handbook", [
      "life",
    ]),

    // Illuminator's Handbook (2)
    cfg(
      "radiant-protean",
      "Radiant Protean",
      "shifter",
      "illuminators-handbook",
      ["light"],
    ),
    cfg("sun-warrior", "Sun Warrior", "mageknight", "illuminators-handbook", [
      "light",
    ]),

    // Geomancer's Handbook (2)
    cfg("totemist", "Totemist", "soul-weaver", "geomancers-handbook", [
      "nature",
    ]),
    cfg("warden", "Warden", "armorist", "geomancers-handbook", ["nature"]),

    // Worlds of Power (1, mixed book -> explicit edition: "original")
    cfg("dendrite", "Dendrite", "hedgewitch", "worlds-of-power"),

    // The Wraith (3, inherits edition: "original")
    cfg("mistshade", "Mistshade", "wraith", "the-wraith"),
    cfg("swarmheart", "Swarmheart", "wraith", "the-wraith"),
    cfg("unbodied", "Unbodied", "wraith", "the-wraith"),

    // Unmatched Sphere-class archetypes (5 more; fey-incarnate listed under fey-binders-handbook above)
    cfg(
      "apex-shifter",
      "Apex Shifter",
      "shifter",
      "spheres-apocrypha-apex-shifter",
      ["alteration"],
    ),
    cfg("battlemind", "Battlemind", "symbiat", "generals-handbook"),
    cfg(
      "broadcast-blade",
      "Broadcast Blade",
      "mageknight",
      "worldwalkers-handbook",
      ["warp"],
    ),
    cfg(
      "dimension-shifter",
      "Dimension Shifter",
      "shifter",
      "worldwalkers-handbook",
      ["warp"],
    ),
    cfg("inventioneer", "Inventioneer", "armorist", "champions-of-the-spheres"),
  ].map((entry) => [entry.id, entry]),
);

export const ALL_OLD_ARCHETYPE_CONFIGS = {
  ...OLD_PF1E_ARCHETYPE_CONFIGS,
  ...OLD_SPHERE_ARCHETYPE_CONFIGS,
};

const ABILITY_TYPE_MAP = {
  ex: "extraordinary",
  su: "supernatural",
  sp: "spell-like",
};

const KNOWN_ORIGINAL_SPHERES = new Set([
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
  "mind",
  "nature",
  "protection",
  "telekinesis",
  "time",
  "war",
  "warp",
  "weather",
]);

// Standalone bold lines (no body on same line) that start a real feature.
const SOLO_BOLD_FEATURE_NAMES = new Set(["alchemical discoveries"]);

// Colonless inline bold lines (`**Name** body...`) that start a real feature.
const COLONLESS_BOLD_FEATURE_NAMES = new Set(["arsenal trick", "iatrogen"]);

// Wikidot heading sections that hold sub-options (`**Sub-item:**` stays inside).
const OPTION_LIST_HEADING_NAMES = new Set([
  "pactmage patrons",
  "mystic combat",
  "pact invocations",
  "arsenal tricks",
  "swarmheart haunts",
]);

const NON_FEATURE_BOLD_PREFIXES = [
  "table:",
  "note:",
  "wiki note:",
  "author's note:",
  "example:",
  "examples:",
  "special:",
];

const NON_FEATURE_BOLD_NAMES = new Set([
  "note",
  "wiki note",
  "author's note",
  "example",
  "examples",
  "special",
]);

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

const BODY_ARTIFACT_PATTERNS = [
  { label: "raw Wikidot link [[[...]]]", re: /\[\[\[[^\]]+\]\]\]/ },
  { label: "raw Wikidot superscript ^^", re: /\^\^/ },
  { label: "raw Wikidot color code ##...##", re: /##[0-9a-fA-F]{6}\|/ },
  { label: "raw Wikidot table ||~", re: /\|\|~/ },
  { label: "raw Wikidot table ||", re: /^\|\|/m },
  {
    label: "raw Wikidot block tag",
    re: /\[\[(?:div|collapsible|tabview|toc|table|row|cell|hcell|module)\b/i,
  },
  {
    label: "raw Wikidot italic //text//",
    re: /(?:^|[^:/a-zA-Z0-9])\/\/[^\s/][^/\n]+\/\//,
  },
  { label: "raw Wikidot underline __text__", re: /__[^_\n]{2,80}__/ },
  { label: "wikidot.com link", re: /wikidot\.com/i },
  {
    label: "leaked citation bracket",
    re: /\[(?:Core|CS|EO|Fey\s*HB|Abj\.?\s*HB|Apoc|DRS|LG|SM—|3PP)\]/i,
  },
  { label: "leaked *Source:* line", re: /^\*Source:/im },
  { label: "leaked inline Source note", re: /\(Source:\s*[^)]+\)/i },
  { label: "raw HTML tag", re: /<\/?[a-zA-Z][^>]*>/ },
  { label: "glued bold label", re: /\*\*[^*\n]+:\*\*[A-Za-z]/ },
  {
    label: "glued GFM table",
    re: /^\*\*[^\n]+\*\*\r?\n\|[^\n]+\|\r?\n\|[\s:|-]+\|/m,
  },
];

// ─── Stage 1: Slug, heading, citation, and table helpers ─────────────────────

export function asciiKebab(text) {
  const folded = String(text)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  return kebab(folded);
}

export function parseWikidotHeading(line) {
  const match = line.trim().match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return { level: match[1].length, rawTitle: match[2].trim() };
}

function convertBlockTableRow(rowBody) {
  const cells = [];
  const cellRe = /\[\[(h?cell)\b[^\]]*\]\]([\s\S]*?)\[\[\/\1\]\]/gi;
  let match;
  while ((match = cellRe.exec(rowBody)) !== null) {
    const isHeader = match[1].toLowerCase() === "hcell";
    const value = match[2].replace(/\s+/g, " ").trim();
    cells.push(`${isHeader ? "~ " : ""}${value}`);
  }
  return cells.length > 0 ? `|| ${cells.join(" || ")} ||` : "";
}

export function convertBlockTables(text) {
  return text.replace(
    /\[\[table\b[^\]]*\]\]([\s\S]*?)\[\[\/table\]\]/gi,
    (_m, body) => {
      const rows = [];
      const rowRe = /\[\[row\b[^\]]*\]\]([\s\S]*?)\[\[\/row\]\]/gi;
      let match;
      while ((match = rowRe.exec(body)) !== null) {
        const line = convertBlockTableRow(match[1]);
        if (line) rows.push(line);
      }
      return rows.join("\n");
    },
  );
}

function extractDtrpgProductIds(rawText) {
  const ids = [];
  const re = /drivethrurpg\.com\/(?:en\/)?product\/(\d+)/gi;
  for (const match of rawText.matchAll(re)) {
    if (!ids.includes(match[1])) ids.push(match[1]);
  }
  return ids;
}

function extractSourceCitations(rawText, archetypeId, errors) {
  const dtrpgBooks = [];
  for (const prodId of extractDtrpgProductIds(rawText)) {
    const book = DTRPG_BOOK_MAP[prodId];
    if (!book) {
      errors.push(
        `Unknown DTRPG product ID "${prodId}" in archetype "${archetypeId}"`,
      );
      continue;
    }
    if (!dtrpgBooks.includes(book)) dtrpgBooks.push(book);
  }

  const bodySourceRe = /\^\^\s*\*?\*?Source:\*?\*?\s*([^^]+?)\s*\^\^/gi;
  for (const match of rawText.matchAll(bodySourceRe)) {
    const label = normalizeQuotes(match[1]).trim();
    const book = BODY_SOURCE_BOOK_MAP[label.toLowerCase()];
    if (!book) {
      errors.push(
        `Unknown body Source "${label}" in archetype "${archetypeId}"`,
      );
    } else if (!dtrpgBooks.includes(book)) {
      dtrpgBooks.push(book);
    }
  }

  if (dtrpgBooks.length > 1) {
    errors.push(
      `Conflicting source books [${dtrpgBooks.join(", ")}] in archetype "${archetypeId}"`,
    );
  }
  return dtrpgBooks[0] ?? null;
}

function checkUnknownInlineCitations(text, archetypeId, errors) {
  const citeRe =
    /\[((?:Core|CS|EO|Apoc|DRS|LG|SM—|3PP|Fey\s*HB|Abj\.?\s*HB|SA:[^\]]+|[A-Z][a-zA-Z' ]+\s+HB))\]/g;
  for (const match of text.matchAll(citeRe)) {
    const key = match[1].trim();
    if (!Object.hasOwn(INLINE_CITATION_BOOK_MAP, key.toLowerCase())) {
      errors.push(
        `Unknown inline citation "[${key}]" in archetype "${archetypeId}"`,
      );
    }
  }
}

export function validateWikidotTables(text, label, errors) {
  const lines = text.split("\n");
  let currentBlock = [];
  let blockStart = 0;

  const checkBlock = () => {
    if (currentBlock.length === 0) return;
    const colCounts = currentBlock.map((row) => {
      const trimmed = row.trim();
      if (!trimmed.endsWith("||")) {
        errors.push(
          `Malformed table row (missing closing "||") in ${label} at line ${blockStart}`,
        );
        return -1;
      }
      const parts = trimmed.split("||").slice(1, -1);
      return parts.length;
    });
    const expected = colCounts[0];
    if (expected < 2) {
      errors.push(
        `Malformed table (fewer than 2 columns) in ${label} at line ${blockStart}`,
      );
    }
    for (let i = 1; i < colCounts.length; i += 1) {
      if (colCounts[i] !== -1 && colCounts[i] !== expected) {
        errors.push(
          `Malformed table (row ${i + 1} has ${colCounts[i]} cols, expected ${expected}) in ${label} at line ${blockStart + i}`,
        );
      }
    }
    currentBlock = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("||")) {
      if (currentBlock.length === 0) blockStart = i + 1;
      currentBlock.push(trimmed);
    } else {
      checkBlock();
    }
  }
  checkBlock();
}

function rewriteInternalWikidotLinks(text) {
  return text.replace(
    /\[\*?https?:\/\/spheresofpower\.wikidot\.com\/([^\s\]#?]+)(?:[^\s\]]*)\s+([^\]]+)\]/gi,
    (_m, slug, label) => `[[[${slug.replace(/\/+$/, "")}|${label.trim()}]]]`,
  );
}

function normalizeBrokenBoldAbilityTags(text) {
  return text.replace(
    /^\*\*([^*\n]+?)\s+\(\*\*(Ex|Su|Sp)\):/gim,
    "**$1 ($2):**",
  );
}

function preprocessArchetypeSource(rawText) {
  const base = preprocessOldSopSource(rawText);
  return normalizeBrokenBoldAbilityTags(
    rewriteInternalWikidotLinks(convertBlockTables(base)),
  );
}

// ─── Stage 2: Feature splitting & metadata extraction ────────────────────────

function matchColonBoldStart(trimmedLine) {
  const colonMatch = trimmedLine.match(/^\*\*([^*\n]+?):\*\*(?:\s+(.*))?$/);
  if (!colonMatch) return null;
  const rawName = normalizeQuotes(colonMatch[1]).trim();
  const rest = (colonMatch[2] ?? "").trim();
  const lower = rawName.toLowerCase();
  if (
    NON_FEATURE_BOLD_NAMES.has(lower) ||
    NON_FEATURE_BOLD_PREFIXES.some((p) => lower.startsWith(p))
  ) {
    return null;
  }
  return { rawName, rest, isSolo: rest.length === 0 };
}

function matchSpecialBoldStart(trimmedLine) {
  const abilityMatch = trimmedLine.match(
    /^\*\*([^*\n]+?\((?:Ex|Su|Sp)\))\*\*(?:\s+(.*))?$/i,
  );
  if (abilityMatch) {
    return {
      rawName: normalizeQuotes(abilityMatch[1]).trim(),
      rest: (abilityMatch[2] ?? "").trim(),
      isSolo: false,
    };
  }
  const colonlessMatch = trimmedLine.match(/^\*\*([^*\n]+?)\*\*\s+(.+)$/);
  if (colonlessMatch) {
    const rawName = normalizeQuotes(colonlessMatch[1]).trim();
    if (COLONLESS_BOLD_FEATURE_NAMES.has(rawName.toLowerCase())) {
      return { rawName, rest: colonlessMatch[2].trim(), isSolo: false };
    }
  }
  const soloMatch = trimmedLine.match(/^\*\*([^*\n]+?)\*\*\s*$/);
  if (soloMatch) {
    const rawName = normalizeQuotes(soloMatch[1]).trim();
    if (SOLO_BOLD_FEATURE_NAMES.has(rawName.toLowerCase())) {
      return { rawName, rest: "", isSolo: true };
    }
  }
  return null;
}

function parseBoldFeatureStart(trimmedLine) {
  return matchColonBoldStart(trimmedLine) ?? matchSpecialBoldStart(trimmedLine);
}

function extractFeatureNameAndTags(rawName) {
  const tags = [];
  const cleaned = normalizeQuotes(stripWikidotColor(rawName))
    .replace(/\s*\((Ex|Su|Sp)\)\s*$/i, (_m, ab) => {
      const mapped = ABILITY_TYPE_MAP[ab.toLowerCase()];
      if (mapped && !tags.includes(mapped)) tags.push(mapped);
      return "";
    })
    .replace(/:$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return { name: cleaned, tags };
}

function flushCurrentBlock(state) {
  if (!state.current) return;
  state.featureBlocks.push(state.current);
  state.current = null;
}

function startFeatureBlock(rawName, firstLine, state, isOptionList = false) {
  state.inRecommended = false;
  flushCurrentBlock(state);
  state.current = {
    rawName,
    lines: firstLine ? [firstLine] : [],
    isOptionList,
  };
}

function appendArchetypeBodyLine(rawLine, trimmed, state) {
  if (state.inRecommended) {
    if (trimmed) state.recommendedLines.push(rawLine);
    return;
  }
  const dest = state.current ? state.current.lines : state.introLines;
  dest.push(rawLine);
}

function isOptionListHeading(rawTitle) {
  const { name } = extractFeatureNameAndTags(rawTitle);
  return OPTION_LIST_HEADING_NAMES.has(name.toLowerCase());
}

function tryStartHeadingBlock(trimmed, state) {
  const heading = parseWikidotHeading(trimmed);
  if (!heading) return false;
  const optionList = isOptionListHeading(heading.rawTitle);
  if (heading.level <= 3 || (heading.level === 4 && optionList)) {
    startFeatureBlock(heading.rawTitle, "", state, optionList);
    return true;
  }
  return false;
}

function handleArchetypeLine(rawLine, state) {
  const trimmed = rawLine.trim();
  const boldStart = parseBoldFeatureStart(trimmed);
  if (boldStart && /^recommended casting tradition$/i.test(boldStart.rawName)) {
    flushCurrentBlock(state);
    state.inRecommended = true;
    state.recommendedLines.push(
      `**Recommended Casting Tradition:** ${boldStart.rest}`.trim(),
    );
    return;
  }
  if (boldStart && !state.current?.isOptionList) {
    startFeatureBlock(boldStart.rawName, boldStart.rest, state);
    return;
  }
  if (tryStartHeadingBlock(trimmed, state)) return;
  appendArchetypeBodyLine(rawLine, trimmed, state);
}

function splitArchetypeBlocks(preprocessed) {
  const state = {
    introLines: [],
    recommendedLines: [],
    featureBlocks: [],
    current: null,
    inRecommended: false,
  };
  for (const rawLine of preprocessed.split("\n")) {
    handleArchetypeLine(rawLine, state);
  }
  flushCurrentBlock(state);
  return {
    introLines: state.introLines,
    recommendedLines: state.recommendedLines,
    featureBlocks: state.featureBlocks,
  };
}

const BASE_FEATURE_LEVEL_MAP = {
  "pf1e-greater-bloodrage": 11,
  "pf1e-mighty-bloodrage": 20,
};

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
  // Conditional "If ... chooses to gain ... at 5th..." (e.g. Nature Bond)
  // applies at level 1 when the choice is made, not level 5.
  if (/^if\b/i.test(sentence)) return null;
  if (!/\b(?:gains?|must\s+select|may\s+select)\b/i.test(sentence)) return null;
  const m = sentence.match(
    /\bat\s+(?:level\s+(\d+)\b|(?:(\d+)(?:st|nd|rd|th)|([a-z]+))(?:\s+level\b|,))/i,
  );
  if (!m) return null;
  return parseOrdinalOrDigit(m[1] ?? m[2] ?? m[3]);
}

function isLevel1MechanicalGrant(sentence) {
  if (/^As\s+[^,]+?\s+gains?\s+levels\b/i.test(sentence)) return false;
  return /\b(?:gains?(?!\s+levels\b)|may\s+(?:spend|use|recharge|cast|select|choose|imbue|make))\b/i.test(
    sentence,
  );
}

function detectFlavorFollowupLevel(paras, sentences, firstSent) {
  if (isLevel1MechanicalGrant(firstSent)) return null;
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

function detectBaseTargetLevel(replaces, alters) {
  for (const target of [...replaces, ...alters]) {
    if (Object.hasOwn(BASE_FEATURE_LEVEL_MAP, target)) {
      return BASE_FEATURE_LEVEL_MAP[target];
    }
  }
  return null;
}

export function detectFeatureLevel(bodyText, replaces = [], alters = []) {
  const paras = bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const firstPara = paras[0] ?? "";
  const sentences = firstPara.split(/(?<=[.!?])\s+/);
  const firstSent = sentences[0] ?? "";

  return (
    matchOpeningLevelPhrase(firstSent) ??
    matchGainAtLevel(firstSent) ??
    detectFlavorFollowupLevel(paras, sentences, firstSent) ??
    detectBaseTargetLevel(replaces, alters) ??
    1
  );
}

const COMPOUND_FEATURE_PHRASES = [
  [
    /weapons?\s+and\s+armor\s+proficienc(?:y|ies)/gi,
    "weapon-and-armor-proficiencies",
  ],
  [
    /(?:first,?\s+)?(?:second|2nd)\s+(?:and|or)\s+(?:third|3rd)\s+weapons?\s+selected\s+for\s+finesse\s+training/gi,
    "finesse-training",
  ],
  [/\bany\s+one\s+deed\b/gi, "deeds"],
  [/\btrap\s+sense\/danger\s+sense\b/gi, "trap-sense, danger-sense"],
  [/ability\s+to\s+spontaneously\s+cast[^.,;]*/gi, "spontaneous-casting"],
  [/furry\s+of\s+blows/gi, "flurry-of-blows"],
  [/rogue's\s+edge/gi, "rogues-edge"],
  [/slayer's\s+advance/gi, "slayers-advance"],
  [/brawler's\s+flurry/gi, "brawlers-flurry"],
];

const ORDINAL_TOKEN =
  "(?:\\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth)";

const MULTI_LEVEL_GAINED_RE = new RegExp(
  `\\s+(?:normally\\s+)?(?:gained|granted|chosen|acquired|selected)\\s+at\\s+${ORDINAL_TOKEN}(?:(?:\\s*,\\s*|\\s+(?:and|or)\\s+)${ORDINAL_TOKEN})*\\s*levels?\\b`,
  "gi",
);

const INVALID_PF1E_SLUG_RE =
  /^(?:this|that|it|them|which|who|what|ability|abilities|feature|class|monk|and|or|one|both|either|bonus|weapons|feats|\d+|\d+(?:st|nd|rd|th)(?:-levels?)?|second-level|i|ii|iii|iv|v|vi|vii|viii|ix|x)$/;

function expandNumberedSeries(text) {
  return text
    .replace(MULTI_LEVEL_GAINED_RE, "")
    .replace(
      /\bsummon\s+monster\s+([ivx]+(?:\s*,\s*[ivx]+)*(?:\s*,?\s*and\s+[ivx]+)?)\b/gi,
      (_, list) =>
        list
          .split(/\s*,\s*|\s+and\s+/i)
          .map((n) => n.trim().toLowerCase())
          .filter(Boolean)
          .map((n) => `summon-monster-${n}`)
          .join(", "),
    )
    .replace(
      /\b(armor|weapon)\s+training\s+(\d+(?:\s*,\s*\d+)*(?:\s*,?\s*and\s+\d+)?)\b/gi,
      (_, kind) => `${kind.toLowerCase()}-training-1`,
    );
}

function cleanTargetToken(rawToken) {
  let token = normalizeQuotes(rawToken)
    .replace(/\([^)]*\)/g, " ")
    .replace(/,\s*including\b.*$/i, "")
    .trim()
    .replace(/^(?:and|or|as well as|including)\s+/i, "")
    .trim()
    .replace(/^(?:the|a|an|all|any|her|his|their|its|both|optionally)\s+/i, "")
    .trim()
    .replace(/^(?:the\s+|instances?\s+of\s+|any\s+one\s+)/i, "")
    .replace(/^(?:antipaladin\/paladin's|[a-z-]+(?:\s+[a-z-]+)*'s)\s+/i, "")
    .replace(
      /^(?:monk|cavalier|rogue|unchained\s+rogue|warpriest|divine\s+heretic|paladin|ranger|cleric|druid|wizard|sorcerer|bard|bloodrager|inquisitor|magus|alchemist|fighter|slayer|gunslinger)\s+(?=(?:order|bonus\s+feats?|class\s+abilit|spells?|bloodline|rage|mount|domains?|blessings?|fervor|favored|trap|evasion|uncanny|sneak|judgment|judgement|smite|lay\s+on|channel|wild|ki\s+|resolve|banner|grit|deeds?|alchemy|mutagen|bombs?|discoveries|exploits?|reservoir|arcane|mysteries|curse|hexes?|patron|spirit|bardic|performance|eidolon|track|studied))/i,
      "",
    )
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
    .replace(/\s+normally\b.*$/i, "")
    .replace(/\s+at\s+\d+(?:st|nd|rd|th)\s+level.*$/i, "")
    .replace(/[.;:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (/^weapon-and-armor-proficiencies$/i.test(token)) {
    return "weapon-and-armor-proficiencies";
  }
  if (/^spontaneous-casting$/i.test(token)) return "spontaneous-casting";
  if (/^armor proficienc/i.test(token)) return "armor-proficiencies";
  if (/^judgement$/i.test(token)) return "judgment";

  token = asciiKebab(token);
  if (!token || token.length > 48 || INVALID_PF1E_SLUG_RE.test(token)) {
    return null;
  }
  return token;
}

function parseFeatureTargetList(clauseText) {
  let normalized = expandNumberedSeries(
    normalizeQuotes(clauseText)
      .replace(/\([^)]*\)/g, " ")
      .replace(/^but\s+otherwise\s+counts\s+as\s+/i, "")
      .replace(/,?\s*including\b.*$/i, ""),
  );
  for (const [re, replacement] of COMPOUND_FEATURE_PHRASES) {
    normalized = normalized.replace(re, replacement);
  }
  normalized = normalized
    .replace(/\b[a-z-]+'s\s+or\s+[a-z-]+'s\s+/gi, "")
    .replace(/,\s*as well as\s+/gi, ", ")
    .replace(/\s+as well as\s+/gi, ", ")
    .replace(/,\s*and\s+/gi, ", ")
    .replace(/\s+and\s+/gi, ", ")
    .replace(/\s+or\s+(?=[a-z])/gi, ", ");

  const ids = [];
  for (const part of normalized.split(",")) {
    const slug = cleanTargetToken(part);
    if (!slug) continue;
    const id = `pf1e-${slug}`;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

const SPHERE_NON_FEATURE_SLUGS = new Set([
  "skill-list",
  "class-skills",
  "saving-throws",
  "hit-die",
  "base-attack-bonus",
  "alignment",
  "previous-use",
  "existing-invocation",
  "existing",
]);

const SPHERE_FEATURE_ALIASES = {
  armorist: {
    proficiencies: "armorist-weapon-and-armor-proficiency",
    "weapon-and-armor-proficiencies": "armorist-weapon-and-armor-proficiency",
    "summoned-equipment": "armorist-summon-equipment-su",
    "arsenal-tricks": "armorist-arsenal-trick",
  },
  elementalist: {
    "bonus-combat-feat": "elementalist-combat-feat",
    "bonus-combat-feats": "elementalist-combat-feat",
    "bonus-feat": "elementalist-combat-feat",
    "bonus-feats": "elementalist-combat-feat",
    "weapon-and-armor-proficiencies":
      "elementalist-weapon-and-armor-proficiency",
  },
  eliciter: {
    emotion: "eliciter-emotions",
    "weapon-and-armor-proficiencies": "eliciter-weapon-and-armor-proficiency",
  },
  "fey-adept": {
    "weapon-and-armor-proficiencies": "fey-adept-weapon-and-armor-proficiency",
  },
  hedgewitch: {
    "weapon-and-armor-proficiency": "hedgewitch-weapon-and-armor-training",
    "weapon-and-armor-proficiencies": "hedgewitch-weapon-and-armor-training",
    secrets: "hedgewitch-secret",
  },
  incanter: {
    "bonus-feats": "incanter-bonus-feat",
    "usual-magic-talents": "incanter-magic-talents",
    "magic-talent": "incanter-magic-talents",
    "weapon-and-armor-proficiencies": "incanter-weapon-and-armor-proficiency",
  },
  mageknight: {
    "weapon-and-armor-proficiencies": "mageknight-weapon-and-armor-proficiency",
    "weapon-proficiencies": "mageknight-weapon-and-armor-proficiency",
    "magic-talent": "mageknight-magic-talents",
    talent: "mageknight-magic-talents",
    "bonus-talent": "mageknight-magic-talents",
    "all-magic-talents": "mageknight-magic-talents",
    "bonus-combat-feat": "mageknight-combat-feat",
    "bonus-combat-feats": "mageknight-combat-feat",
    "combat-feats": "mageknight-combat-feat",
  },
  shifter: {
    "bestial-traits": "shifter-bestial-trait",
    "all-bestial-traits": "shifter-bestial-trait",
    "steal-languages": "shifter-steal-language-su",
    "weapon-and-armor-proficiencies": "shifter-weapon-and-armor-proficiency",
  },
  "soul-weaver": {
    "blessing-blight": "soul-weaver-blessingblight",
    "blessings-and-blights": "soul-weaver-blessingblight",
    blessings: "soul-weaver-blessingblight",
    blights: "soul-weaver-blessingblight",
    "weapon-and-armor-proficiencies":
      "soul-weaver-weapon-and-armor-proficiency",
  },
  symbiat: {
    "weapon-and-armor-proficiencies": "symbiat-weapon-and-armor-proficiency",
    "trap-sense": "symbiat-trapsense-ex",
    "magic-talent": "symbiat-magic-talents",
  },
  thaumaturge: {
    "bonus-feat": "thaumaturge-bonus-feats",
    "normal-invocation-options": "thaumaturge-invocations",
    invocation: "thaumaturge-invocations",
    "weapon-and-armor-proficiency": "thaumaturge-weapon-and-armor-training",
    "weapon-and-armor-proficiencies": "thaumaturge-weapon-and-armor-training",
  },
  wraith: {
    "weapon-and-armor-proficiency": "wraith-weapon-and-armor-proficiencies",
    "weapon-and-armor-proficiencies": "wraith-weapon-and-armor-proficiencies",
    "magic-talent": "wraith-magic-talents",
    "wraith-haunt": "wraith-wraith-haunts",
  },
};

const SPHERE_FEATURE_SUBABILITIES = {
  armorist: {
    "summon-armor": "armorist-summon-equipment-su",
    "bind-staff": "armorist-bound-equipment-su",
  },
  eliciter: {
    fascinate: "eliciter-hypnotism-su",
    liberate: "eliciter-hypnotism-su",
    terrorize: "eliciter-hypnotism-su",
    "inspire-greatness": "eliciter-hypnotism-su",
    insanity: "eliciter-hypnotism-su",
    "inspire-heroics": "eliciter-hypnotism-su",
    "inspire-heroism": "eliciter-hypnotism-su",
    reverence: "eliciter-hypnotism-su",
  },
  "fey-adept": {
    shadowmark: "fey-adept-shadowstuff",
    "create-reality": "fey-adept-shadowstuff",
    "improved-create-reality": "fey-adept-shadowstuff",
    "greater-create-reality": "fey-adept-shadowstuff",
  },
  "soul-weaver": {
    "summon-spirit": "soul-weaver-bound-nexus",
    "summon-spirit-i": "soul-weaver-bound-nexus",
    "blessed-soul": "soul-weaver-bound-nexus",
    ii: "soul-weaver-bound-nexus",
    iii: "soul-weaver-bound-nexus",
    iv: "soul-weaver-bound-nexus",
    v: "soul-weaver-bound-nexus",
  },
  symbiat: {
    "telekinetic-manipulation": "symbiat-psionics-su",
    "telekinetic-edge": "symbiat-psionics-su",
    "psionic-fortress": "symbiat-psionics-su",
    "telekinetic-colossus": "symbiat-psionics-su",
    "battlefield-relay": "symbiat-psionics-su",
  },
  thaumaturge: {
    "lingering-blessing": "thaumaturge-invocations",
    "lingering-pain": "thaumaturge-invocations",
    meditation: "thaumaturge-invocations",
    "empowered-defense": "thaumaturge-invocations",
    soulfire: "thaumaturge-invocations",
  },
};

function cleanSphereTargetToken(rawToken) {
  const token = normalizeQuotes(rawToken)
    .replace(/\([^)]*\)/g, " ")
    .replace(/,\s*including\b.*$/i, "")
    .replace(/\s+-\s+.*$/, "")
    .trim()
    .replace(
      /^(?:and|or|as well as|including|normally|standard|normal)\s+/i,
      "",
    )
    .trim()
    .replace(/^(?:the|a|an|all|any|her|his|their|its|usual)\s+/i, "")
    .trim()
    .replace(/^(?:standard|normal)\s+(?!invocation\s+options\b)/i, "")
    .replace(/^(?:[a-z-]+(?:\s+[a-z-]+)?'s)\s+/i, "")
    .replace(
      /^(?:armorist|elementalist|eliciter|fey-adept|fey\s+adept|hedgewitch|incanter|mageknight|shifter|soul-weaver|soul\s+weaver|symbiat|thaumaturge|solipsist)\s+/i,
      "",
    )
    .replace(/^wraith\s+(?!(?:form|haunt)\b)/i, "")
    .replace(/\s+(?:option|aspect)\s+of\s+the\s+hypnotism\b.*$/i, "")
    .replace(
      /\s+(?:class\s+features?|class\s+abilit(?:y|ies)|abilit(?:y|ies))\b.*$/i,
      "",
    )
    .replace(/(?<!\bnormal)\s+invocations?(?!\s+options\b)\b.*$/i, "")
    .replace(
      /\s+(?:normally\s+)?(?:gained|granted|chosen|acquired)(?:\s+.*)?$/i,
      "",
    )
    .replace(/\s+a\s+thaumaturge\s+normally\s+gains\b.*$/i, "")
    .replace(
      /\s+at\s+(?:level\s+\d+|\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth).*$/i,
      "",
    )
    .replace(/[.;:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  const slug = asciiKebab(token);
  if (!slug || slug.length > 48) return null;
  if (
    /^(?:this|that|it|them|which|who|what|ability|feature|class)$/.test(slug)
  ) {
    return null;
  }
  return slug;
}

function findDirectSphereFeature(slug, className, classFeatures) {
  const aliased = SPHERE_FEATURE_ALIASES[className]?.[slug];
  if (aliased && classFeatures.has(aliased)) return aliased;
  for (const suffix of ["", "-ex", "-su", "-sp"]) {
    const candidate = `${className}-${slug}${suffix}`;
    if (classFeatures.has(candidate)) return candidate;
  }
  return null;
}

function resolveSphereTargetSlug(slug, className, classFeatures) {
  if (SPHERE_NON_FEATURE_SLUGS.has(slug)) return { kind: "ignore" };
  const subParent = SPHERE_FEATURE_SUBABILITIES[className]?.[slug];
  if (subParent && classFeatures.has(subParent)) {
    return { kind: "alter", id: subParent };
  }
  const direct = findDirectSphereFeature(slug, className, classFeatures);
  return direct ? { kind: "direct", id: direct } : { kind: "unknown", slug };
}

function normalizeSphereClause(clauseText) {
  let normalized = normalizeQuotes(clauseText)
    .replace(/\([^)]*\)/g, " ")
    .replace(/^(?:replaces|alters|modifies)\s+/i, "")
    .replace(/^and\s+counts\s+as\s+/i, "")
    .replace(/^but\s+otherwise\s+counts\s+as\s+/i, "")
    .replace(/,?\s*but\s+counts\s+as\b.*$/i, "")
    .replace(/,?\s*but\s+any\s+feat\b.*$/i, "")
    .replace(/,?\s*including\b.*$/i, "")
    .replace(/\s+-\s+the\b.*$/i, "")
    .replace(
      /\s+at\s+\d+(?:st|nd|rd|th)(?:,\s*\d+(?:st|nd|rd|th))*(?:,?\s*and\s+\d+(?:st|nd|rd|th))?\s+levels?\b/gi,
      "",
    )
    .replace(
      /\s+(?:normally\s+)?(?:gained|granted)\s+at\s+\d+(?:st|nd|rd|th)(?:,\s*\d+(?:st|nd|rd|th))*(?:,?\s*and\s+\d+(?:st|nd|rd|th))?\s+levels?\b/gi,
      "",
    )
    .replace(/\s+a\s+thaumaturge\s+normally\s+gains\b.*$/i, "");
  for (const [re, replacement] of COMPOUND_FEATURE_PHRASES) {
    normalized = normalized.replace(re, replacement);
  }
  return normalized
    .replace(/blessing\/blight/gi, "blessing-blight")
    .replace(/,\s*as well as\s+/gi, ", ")
    .replace(/\s+as well as\s+/gi, ", ")
    .replace(/,\s*and\s+/gi, ", ")
    .replace(/\s+and\s+/gi, ", ");
}

function recordSphereTarget(part, verb, className, classFeatures, out) {
  const slug = cleanSphereTargetToken(part);
  if (!slug) return;
  const resolved = resolveSphereTargetSlug(slug, className, classFeatures);
  if (resolved.kind === "ignore") return;
  if (resolved.kind === "unknown") {
    out.unknownTargets.push(slug);
    return;
  }
  const dest =
    verb === "replaces" && resolved.kind === "direct"
      ? out.replaces
      : out.alters;
  if (!dest.includes(resolved.id)) dest.push(resolved.id);
}

function applySphereClause(cm, className, classFeatures, out) {
  const verb = cm[1].toLowerCase();
  for (const part of normalizeSphereClause(cm[2]).split(",")) {
    recordSphereTarget(part, verb, className, classFeatures, out);
  }
}

function collectSphereDirectiveMatches(
  bodyText,
  className,
  classFeatures,
  out,
) {
  const sentenceRe =
    /(?:^|[.!?)\n]\s*)(?:This(?:\s+(?:ability|feature|invocation))?|These(?:\s+abilities)?|The\s+(?:ability|[a-z-]+\s+[a-z-]+)|(?:One|A\s+second)\s+specialization\s+point|For\s+[^,.\n]+,\s*this)\s+[^.!?\n]*\b(?:replaces|alters|modifies)\b[^.!?\n]*/gi;
  const clauseRe =
    /\b(replaces|alters|modifies)\s+(.+?)(?=(?:,?\s+and\s+(?:replaces|alters|modifies)\b|\s+but\s+not\b|[.!?]|$))/gi;

  for (const match of bodyText.matchAll(sentenceRe)) {
    for (const cm of match[0].trim().matchAll(clauseRe)) {
      applySphereClause(cm, className, classFeatures, out);
    }
  }
  out.alters = out.alters.filter((id) => !out.replaces.includes(id));
}

/**
 * @param {string} bodyText
 * @param {{ className?: string, classFeatures?: Set<string> | null }} [options]
 */
export function extractReplacesAndAlters(bodyText, options = {}) {
  if (options?.className && options?.classFeatures) {
    const out = { replaces: [], alters: [], unknownTargets: [] };
    collectSphereDirectiveMatches(
      bodyText,
      options.className,
      options.classFeatures,
      out,
    );
    return out;
  }

  const replaces = [];
  const alters = [];
  const flatText = bodyText.replace(/([^\n])\n([^\n])/g, "$1 $2");

  const sentenceRe =
    /(?:^|[.!?)\n]\s*)(?:This(?:\s+ability)?|These(?:\s+abilities)?|The\s+[a-z-]+\s+[a-z-]+|For\s+[^,.\n]+,\s*this)\s+[^.!?\n]*\b(?:replaces|alters|modifies)\b[^.!?\n]*/gi;

  for (const match of flatText.matchAll(sentenceRe)) {
    const sentence = match[0].trim();
    const clauseRe =
      /\b(replaces|alters|modifies)\s+(.+?)(?=(?:,?\s+and\s+(?:replaces|alters|modifies)\b|\s+but\s+not\b|,?\s+but\s+(?:otherwise\s+)?counts\s+as\b|,?\s+and\s+is\s+treated\s+as\b|,?\s+and\s+may\s+be\s+selected\b|[.!?;]|$))/gi;
    for (const cm of sentence.matchAll(clauseRe)) {
      const verb = cm[1].toLowerCase();
      const targetIds = parseFeatureTargetList(cm[2]);
      const dest = verb === "replaces" ? replaces : alters;
      for (const id of targetIds) {
        if (!dest.includes(id)) dest.push(id);
      }
    }
  }

  return { replaces, alters };
}

const NON_EXCLUSIVE_PATTERNS = [
  /\bmay still take other archetypes\b/i,
  /\barchetypes that [^.\n]+ (?:may|can) be combined\b/i,
  /\bother archetypes can still (?:replace|alter|modify)\b/i,
  /\bthis archetype (?:may|can) be combined with\b/i,
  /\bstill compatible with other\b/i,
  /\bdoes not make [^.\n]+ incompatible with\b/i,
  /\b(?:may|can) be (?:altered or )?replaced by (?:other|any) archetypes?\b/i,
  /\bnot for the purposes? of archetype compatibility\b/i,
];

export function detectMutuallyExclusive(bodyText) {
  return !NON_EXCLUSIVE_PATTERNS.some((re) => re.test(bodyText));
}

function detectNonExclusiveTargets(bodyText, replaces, alters, options = {}) {
  const allTargets = [...replaces, ...alters];
  if (allTargets.length < 2) return [];
  const clause = bodyText.match(
    /\barchetypes that (?:alter|modify|replace)(?:\s+or\s+(?:alter|modify|replace))*\s+([^.;\n]+?)\s+(?:may|can) be combined\b/i,
  );
  if (!clause) return [];
  const mentioned =
    options.className && options.classFeatures
      ? extractReplacesAndAlters(`This alters ${clause[1]}.`, options).alters
      : parseFeatureTargetList(clause[1]);
  const matched = allTargets.filter((id) => mentioned.includes(id));
  return matched.length > 0 && matched.length < allTargets.length
    ? matched
    : [];
}

function parseBabOverride(text) {
  if (
    /\b(?:full|fighter|paladin|ranger|barbarian|cavalier|armorist|sentinel)\b/i.test(
      text,
    ) ||
    /\bequal to (?:her|his|their|[a-z]+ )level\b/i.test(text)
  ) {
    return "full";
  }
  if (
    /\b(?:3\/4|¾|three-?quarters|cleric|bard|hedgewitch|commander|magus|alchemist|inquisitor|rogue)\b/i.test(
      text,
    )
  ) {
    return "3/4";
  }
  if (
    /\b(?:half|1\/2|½|wizard|sorcerer|incanter|witch|scholar)\b/i.test(text)
  ) {
    return "half";
  }
  return undefined;
}

function parseHitDieOverride(text) {
  const match = text.match(/\bd(4|6|8|10|12)\b/i);
  return match ? match[1] : text;
}

function stripOverrideDirectives(text) {
  return text
    .replace(
      /\s*(?:This(?:\s+(?:ability|feature))?|These(?:\s+abilities)?)\s+[^.]*\b(?:modifies|alters|replaces)\b[^.]*\.?/gi,
      "",
    )
    .replace(/(?:^|\s+)(?:Replaces|Alters|Modifies)\s+[^.]*\.?/gi, "")
    .trim();
}

function parseSkillsOverride(text) {
  const out = {};
  const rankMatch = text.match(/\b(\d+)\s*\+\s*Int/i);
  if (rankMatch) out.skillRanks = rankMatch[1];
  if (/\bclass skills?\b/i.test(text)) out.classSkills = text;
  return Object.keys(out).length > 0 ? out : undefined;
}

export function extractClassOverrides(featureName, bodyText) {
  const lower = featureName.toLowerCase();
  const firstPara = stripOverrideDirectives(
    (bodyText.split(/\n{2,}/)[0] ?? "").trim(),
  );
  if (!firstPara) return undefined;

  if (lower === "alignment") {
    return { alignment: firstPara.replace(/\.$/, "") };
  }
  if (lower === "class skills") {
    return { classSkills: firstPara };
  }
  if (lower === "skills") {
    return parseSkillsOverride(firstPara);
  }
  if (lower === "trade tradition") {
    return { classSkills: "Replaced by a trade tradition." };
  }
  if (lower === "base attack bonus") {
    const bab = parseBabOverride(firstPara);
    return bab ? { babProgression: bab } : undefined;
  }
  if (lower === "hit die" || lower === "hit dice") {
    return { hitDie: parseHitDieOverride(firstPara) };
  }
  if (
    lower === "skill ranks per level" ||
    lower === "skill ranks at each level" ||
    lower === "skill points"
  ) {
    const m = firstPara.match(/\b(\d+)\s*\+\s*Int/i);
    return m ? { skillRanks: m[1] } : undefined;
  }
  return undefined;
}

function resolveArchetypeSpheres(config, allText) {
  if (config.spheres && config.spheres.length > 0) {
    return [...new Set(config.spheres)].sort();
  }
  // Do not assign sphere locks to generic Sphere <Class> conversions.
  if (config.id.startsWith("sphere-")) return [];
  const found = [];
  const re =
    /\bgains?(?:\s+the)?\s+([A-Z][a-z]+(?:\s+Fey)?)\s+sphere(?:\s+as\s+a\s+bonus\s+sphere)?/g;
  for (const match of allText.matchAll(re)) {
    const slug = asciiKebab(match[1]);
    if (KNOWN_ORIGINAL_SPHERES.has(slug) && !found.includes(slug)) {
      found.push(slug);
    }
  }
  return found.length <= 3 ? found.sort() : [];
}

// ─── Stage 3: Disk scanning, Original-safe link resolver, validation ─────────

function readYamlField(filePath, fieldName) {
  if (!fs.existsSync(filePath)) return "";
  try {
    const data = parseYaml(fs.readFileSync(filePath, "utf8"));
    return typeof data?.[fieldName] === "string" ? data[fieldName] : "";
  } catch {
    return "";
  }
}

function readFrontmatterField(filePath, fieldName) {
  const snippet = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const match = snippet.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return "";
  try {
    const data = parseYaml(match[1]);
    return typeof data?.[fieldName] === "string" ? data[fieldName] : "";
  } catch {
    return "";
  }
}

function listMarkdownFiles(dirPath) {
  return fs.existsSync(dirPath)
    ? getMarkdownFilesRecursively(dirPath, { skipQuarantine: true })
    : [];
}

function listBookDirs(contentDir) {
  if (!contentDir || !fs.existsSync(contentDir)) return [];
  return fs
    .readdirSync(contentDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(contentDir, entry.name));
}

const ORIGINAL_SPHERE_CLASS_BOOKS = ["spheres-of-power", "the-wraith"];

export function scanOriginalClassFeatures(contentDir) {
  const byClass = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return byClass;
  for (const book of ORIGINAL_SPHERE_CLASS_BOOKS) {
    const cfDir = path.join(contentDir, book, "power", "class-features");
    for (const fp of listMarkdownFiles(cfDir)) {
      const className = path.basename(path.dirname(fp));
      const id = path.basename(fp, ".md");
      let set = byClass.get(className);
      if (!set) {
        set = new Set();
        byClass.set(className, set);
      }
      set.add(id);
    }
  }
  return byClass;
}

export function scanValidClassCarriers(contentDir) {
  const carriers = new Set();
  for (const bookDir of listBookDirs(contentDir)) {
    for (const sys of ["pf1e", "power"]) {
      for (const fp of listMarkdownFiles(path.join(bookDir, sys, "classes"))) {
        carriers.add(path.basename(fp, ".md"));
      }
    }
  }
  return carriers;
}

function recordOriginalId(idMap, entryType, filePath) {
  const idKey = `${entryType}:${path.basename(filePath, ".md")}`;
  let bucket = idMap.get(idKey);
  if (!bucket) {
    bucket = new Set();
    idMap.set(idKey, bucket);
  }
  bucket.add(path.resolve(filePath));
}

function scanBookArchetypeFamily(bookDir, bookEdition, idMap) {
  const targets = [
    ["archetype", path.join(bookDir, "power", "archetypes")],
    ["archetype-feature", path.join(bookDir, "power", "archetype-features")],
  ];
  for (const [entryType, dirPath] of targets) {
    for (const filePath of listMarkdownFiles(dirPath)) {
      const effEdition =
        readFrontmatterField(filePath, "edition") || bookEdition;
      if (effEdition === "original") {
        recordOriginalId(idMap, entryType, filePath);
      }
    }
  }
}

export function scanExistingOriginalArchetypeIds(contentDir) {
  const idMap = new Map();
  for (const bookDir of listBookDirs(contentDir)) {
    const edition = readYamlField(path.join(bookDir, "_book.yaml"), "edition");
    scanBookArchetypeFamily(bookDir, edition, idMap);
  }
  return idMap;
}

function scanBookOriginalKinds(bookDir, allowed) {
  const pairs = [
    ["class", path.join(bookDir, "power", "classes")],
    ["sphere", path.join(bookDir, "power", "spheres")],
    ["article", path.join(bookDir, "power", "articles")],
  ];
  for (const [kind, dirPath] of pairs) {
    for (const fp of listMarkdownFiles(dirPath)) {
      if (kind === "sphere" && fp.includes(`${path.sep}talents${path.sep}`)) {
        continue;
      }
      if (readFrontmatterField(fp, "edition") !== "ultimate") {
        allowed[kind].add(path.basename(fp, ".md"));
      }
    }
  }
}

function scanOriginalPowerEntries(contentDir) {
  const allowed = {
    class: new Set(),
    sphere: new Set(),
    article: new Set(),
  };
  for (const bookDir of listBookDirs(contentDir)) {
    const bookEdition = readYamlField(
      path.join(bookDir, "_book.yaml"),
      "edition",
    );
    if (bookEdition !== "ultimate") scanBookOriginalKinds(bookDir, allowed);
  }
  return allowed;
}

function buildOriginalSafeLinkResolver(contentDir) {
  const baseResolver = buildRepoLinkResolver(contentDir);
  const allowed = scanOriginalPowerEntries(contentDir);
  return (rawTarget) => {
    const resolved = baseResolver(rawTarget);
    if (!resolved) return null;
    // entryDatabase scalar frontmatter cache omits className for flat archetypes,
    // so @power:archetype:* refs cannot resolve in remarkEntryLinks.
    if (resolved.startsWith("@power:archetype:")) return null;
    const match = resolved.match(/^@power:(class|sphere|article):(.+)$/);
    if (!match) return resolved;
    const [, kind, id] = match;
    return allowed[kind]?.has(id) ? resolved : null;
  };
}

export function findBodyArtifacts(body) {
  const hits = [];
  for (const { label, re } of BODY_ARTIFACT_PATTERNS) {
    if (re.test(body)) hits.push(label);
  }
  return hits;
}

function requiresExplicitOriginalEdition(bookSlug, contentDir) {
  if (MIXED_EDITION_BOOKS.has(bookSlug)) return true;
  if (!contentDir) return false;
  const bookYaml = path.join(contentDir, bookSlug, "_book.yaml");
  if (!fs.existsSync(bookYaml)) return false;
  return readYamlField(bookYaml, "edition") !== "original";
}

function validateArchetypeBook(bookSlug, archetypeId, contentDir, errors) {
  if (!bookSlug) {
    errors.push(`No resolved bookSlug for archetype "${archetypeId}"`);
    return;
  }
  if (PROTECTED_BOOKS.has(bookSlug)) {
    errors.push(
      `Refusing to route Original archetype "${archetypeId}" to protected book "${bookSlug}"`,
    );
    return;
  }
  if (contentDir) {
    const bookYaml = path.join(contentDir, bookSlug, "_book.yaml");
    if (!fs.existsSync(bookYaml)) {
      errors.push(
        `Missing _book.yaml for target book "${bookSlug}" on archetype "${archetypeId}"`,
      );
    } else if (readYamlField(bookYaml, "edition") === "ultimate") {
      errors.push(
        `Refusing to route Original archetype "${archetypeId}" to ultimate book "${bookSlug}"`,
      );
    }
  }
}

const VALID_ID_RE = /^[a-z0-9-]+$/;

function validateEntryAndCollisions(entryType, entry, targetPath, ctx) {
  if (!VALID_ID_RE.test(entry.id)) {
    ctx.errors.push(
      `Invalid ${entryType} id "${entry.id}" (must be lowercase kebab-case)`,
    );
  }
  if (!entry.name) {
    ctx.errors.push(`Empty name on ${entryType} "${entry.id}"`);
  }
  for (const artifact of findBodyArtifacts(entry.body)) {
    const msg = `Leaked ${artifact} in ${entryType} "${entry.id}"`;
    ctx.bodyArtifacts.push(msg);
    ctx.errors.push(msg);
  }
  if (ctx.contentDir && targetPath) {
    const existing = ctx.existingIds.get(`${entryType}:${entry.id}`);
    if (existing) {
      const resolvedTarget = path.resolve(targetPath);
      for (const diskPath of existing) {
        if (diskPath === resolvedTarget) continue;
        const msg = `Same-edition collision for ${entryType} "${entry.id}": ${diskPath} vs ${resolvedTarget}`;
        ctx.idCollisions.push(msg);
        ctx.errors.push(msg);
      }
    }
  }
}

function formatClassLabel(classSlug) {
  return classSlug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const ARCHIVE_SPHERE_INDEX_FILES = [...KNOWN_ORIGINAL_SPHERES].map(
  (sphere) => `old-${sphere}.txt`,
);

const ARCHIVE_CLASS_INDEX_FILES = [
  "armorist",
  "elementalist",
  "eliciter",
  "fey-adept",
  "hedgewitch",
  "incanter",
  "mageknight",
  "shifter",
  "soul-weaver",
  "symbiat",
  "thaumaturge",
  "wraith",
].map((cls) => `old-${cls}.txt`);

function extractSummaryLinesAfterHeading(lines, startIdx) {
  const parts = [];
  for (let j = startIdx + 1; j < lines.length; j += 1) {
    const trimmed = lines[j].trim();
    if (!trimmed) {
      if (parts.length > 0) break;
      continue;
    }
    if (/^(?:\+|\[\[\/div|----)/i.test(trimmed)) break;
    parts.push(trimmed);
  }
  return parts.join(" ").trim();
}

function scanSingleSphereIndexSummaries(filePath, summaries) {
  const lines = fs
    .readFileSync(filePath, "utf8")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const headRe =
    /^\+\+\*\s+-?(?:##[0-9a-fA-F]+\|)?\[\[\[(?:Old\s+)?([^\]|]+)(?:\|[^\]]+)?\]\]\]/i;
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].trim().match(headRe);
    if (!match) continue;
    const slug = asciiKebab(match[1].trim());
    if (!slug || summaries.has(slug)) continue;
    const desc = extractSummaryLinesAfterHeading(lines, i);
    if (desc) summaries.set(slug, desc);
  }
}

function scanIndexFiles(archiveDir, fileNames, summaries) {
  if (!archiveDir || !fs.existsSync(archiveDir)) return;
  for (const fileName of fileNames) {
    const filePath = path.join(archiveDir, fileName);
    if (fs.existsSync(filePath)) {
      scanSingleSphereIndexSummaries(filePath, summaries);
    }
  }
}

export function scanArchiveSphereSummaries(archiveDir = DEFAULT_ARCHIVE_DIR) {
  const summaries = new Map();
  scanIndexFiles(archiveDir, ARCHIVE_SPHERE_INDEX_FILES, summaries);
  return summaries;
}

export function scanArchiveClassSummaries(archiveDir = DEFAULT_ARCHIVE_DIR) {
  const summaries = new Map();
  scanIndexFiles(archiveDir, ARCHIVE_CLASS_INDEX_FILES, summaries);
  return summaries;
}

export function scanArchiveSummaries(archiveDir = DEFAULT_ARCHIVE_DIR) {
  const summaries = scanArchiveSphereSummaries(archiveDir);
  scanIndexFiles(archiveDir, ARCHIVE_CLASS_INDEX_FILES, summaries);
  return summaries;
}

function isNoteOnlyIntro(introText) {
  if (!introText) return false;
  const paras = introText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p && !/^-{3,}$/.test(p));
  return (
    paras.length > 0 &&
    paras.every((p) => /^\*\*(?:Wiki\s+|Author['’]s\s+)?Note:\*\*/i.test(p))
  );
}

function resolveIntroLead(config, intro, summaryFromIndex, noteOnly) {
  if (intro && noteOnly && summaryFromIndex) {
    return `${summaryFromIndex}\n\n${intro}`;
  }
  return (
    intro ||
    summaryFromIndex ||
    `The ${config.name} is a Spheres of Power archetype for the ${formatClassLabel(config.className)} class.`
  );
}

function buildArchetypeIntroBody(
  config,
  introLines,
  recommendedLines,
  cleanCtx,
  archiveSummary,
) {
  const intro = cleanOldSopBody(introLines.join("\n"), cleanCtx);
  const noteOnly = isNoteOnlyIntro(intro);
  const summaryFromIndex =
    (!intro || noteOnly) && archiveSummary
      ? cleanOldSopBody(stripWikidotColor(archiveSummary), cleanCtx)
      : "";
  const recommended = cleanOldSopBody(recommendedLines.join("\n"), cleanCtx);
  const lead = resolveIntroLead(config, intro, summaryFromIndex, noteOnly);
  return recommended ? `${lead}\n\n${recommended}` : lead;
}

function validateSphereFeatureTargets(
  featureId,
  className,
  extracted,
  classFeatures,
  errors,
) {
  for (const raw of extracted.unknownTargets ?? []) {
    errors.push(
      `Unknown replaces/alters target "${raw}" for ${className} in feature "${featureId}"`,
    );
  }
  for (const id of [...extracted.replaces, ...extracted.alters]) {
    if (!classFeatures.has(id)) {
      errors.push(
        `Invalid canonical feature target "${id}" for ${className} in feature "${featureId}"`,
      );
    }
  }
}

// Archive-verified duplicate feature headings within a single archetype page
// (e.g. `old-famine-spirit.txt` titles both its 1st- and 3rd-level features
// `Fearsome Bite (Ex)`). Disambiguated deterministically with `-2`.
const ALLOWED_DUPLICATE_FEATURE_IDS = new Set(["famine-spirit-fearsome-bite"]);

function buildFeatureEntry(block, archetypeMeta, cleanCtx, seenIds, ctx) {
  const { name, tags } = extractFeatureNameAndTags(block.rawName);
  const featureSlug = asciiKebab(name);
  let featureId = `${archetypeMeta.id}-${featureSlug}`;
  const rawBody = block.lines.join("\n");
  const body = cleanOldSopBody(rawBody, cleanCtx);

  if (seenIds.has(featureId)) {
    if (ALLOWED_DUPLICATE_FEATURE_IDS.has(featureId)) {
      let n = 2;
      while (seenIds.has(`${featureId}-${n}`)) n += 1;
      featureId = `${featureId}-${n}`;
    } else {
      const msg = `Duplicate feature id "${featureId}" in archetype "${archetypeMeta.id}"`;
      ctx.idCollisions.push(msg);
      ctx.errors.push(msg);
      return null;
    }
  }
  seenIds.add(featureId);

  const classFeatures = ctx.classFeatures ?? null;
  const extracted = classFeatures
    ? extractReplacesAndAlters(body, {
        className: archetypeMeta.className,
        classFeatures,
      })
    : extractReplacesAndAlters(body);
  if (classFeatures) {
    validateSphereFeatureTargets(
      featureId,
      archetypeMeta.className,
      extracted,
      classFeatures,
      ctx.errors,
    );
  }
  const { replaces, alters } = extracted;
  const level = detectFeatureLevel(body, replaces, alters);
  const rawMutuallyExclusive = detectMutuallyExclusive(body);
  const nonExclusiveTargets = rawMutuallyExclusive
    ? []
    : detectNonExclusiveTargets(body, replaces, alters, {
        className: archetypeMeta.className,
        classFeatures,
      });
  const mutuallyExclusive =
    nonExclusiveTargets.length > 0 ? true : rawMutuallyExclusive;
  const classOverrides = extractClassOverrides(name, body);

  return {
    id: featureId,
    name,
    archetypeId: archetypeMeta.id,
    bookSlug: archetypeMeta.bookSlug,
    edition: archetypeMeta.edition,
    level,
    tags,
    replaces,
    alters,
    mutuallyExclusive,
    nonExclusiveTargets,
    classOverrides,
    body,
  };
}

// ─── Stage 4: Main parse entrypoint ──────────────────────────────────────────

function validateCarrierClass(config, options, contentDir, errors) {
  const carriers =
    options.validClassCarriers ??
    (contentDir ? scanValidClassCarriers(contentDir) : null);
  if (!config.className) {
    errors.push(`Missing className carrier for archetype "${config.id}"`);
  } else if (carriers && !carriers.has(config.className)) {
    errors.push(
      `Missing className carrier "${config.className}" in contentDir for archetype "${config.id}"`,
    );
  }
}

function resolveAndValidateSourceBook(rawText, config, contentDir, errors) {
  const citedBook = extractSourceCitations(rawText, config.id, errors);
  const bookSlug = citedBook ?? config.defaultBook;
  if (citedBook && config.defaultBook && citedBook !== config.defaultBook) {
    errors.push(
      `Source mismatch for "${config.id}": cited="${citedBook}" vs configured="${config.defaultBook}"`,
    );
  }
  validateArchetypeBook(bookSlug, config.id, contentDir, errors);
  const edition = requiresExplicitOriginalEdition(bookSlug, contentDir)
    ? "original"
    : undefined;
  return { bookSlug, edition };
}

function buildValidatedArchetypeAndFeatures(
  config,
  preprocessed,
  archetypeMeta,
  cleanCtx,
  ctx,
) {
  const { introLines, recommendedLines, featureBlocks } =
    splitArchetypeBlocks(preprocessed);
  if (featureBlocks.length === 0) {
    ctx.errors.push(`No archetype features found in "${config.id}"`);
  }

  const introBody = buildArchetypeIntroBody(
    config,
    introLines,
    recommendedLines,
    cleanCtx,
    ctx.archiveSummary,
  );

  const seenFeatureIds = new Set();
  const features = [];
  for (const block of featureBlocks) {
    const feat = buildFeatureEntry(
      block,
      archetypeMeta,
      cleanCtx,
      seenFeatureIds,
      ctx,
    );
    if (feat) features.push(feat);
  }

  const allBodyText = [introBody, ...features.map((f) => f.body)].join("\n\n");
  const archetype = {
    id: config.id,
    name: config.name,
    className: config.className,
    bookSlug: archetypeMeta.bookSlug,
    edition: archetypeMeta.edition,
    spheres: resolveArchetypeSpheres(config, allBodyText),
    tags: [],
    body: introBody,
  };

  const archTarget = ctx.contentDir
    ? buildArchetypeFilePath(ctx.contentDir, archetype)
    : null;
  validateEntryAndCollisions("archetype", archetype, archTarget, ctx);

  for (const feat of features) {
    const featTarget = ctx.contentDir
      ? buildArchetypeFeatureFilePath(ctx.contentDir, feat)
      : null;
    validateEntryAndCollisions("archetype-feature", feat, featTarget, ctx);
  }

  return { archetype, features };
}

export function parseOldSopArchetype(rawText, config, options = {}) {
  const errors = [];
  const bodyArtifacts = [];
  const idCollisions = [];
  const unmappedLinks = new Set();

  if (Object.hasOwn(ALL_REUSED_ARCHETYPES, config.id)) {
    return {
      reused: true,
      reusedBook: ALL_REUSED_ARCHETYPES[config.id],
      archetype: null,
      features: [],
      bodyArtifacts,
      idCollisions,
      unmappedLinks: [],
      errors,
    };
  }

  const contentDir = options.contentDir ?? null;
  validateCarrierClass(config, options, contentDir, errors);

  const { bookSlug, edition } = resolveAndValidateSourceBook(
    rawText,
    config,
    contentDir,
    errors,
  );
  const preprocessed = preprocessArchetypeSource(rawText);
  checkUnknownInlineCitations(preprocessed, config.id, errors);
  validateWikidotTables(preprocessed, config.id, errors);

  const originalClassFeatures =
    options.originalClassFeatures ??
    (contentDir ? scanOriginalClassFeatures(contentDir) : null);
  const classFeatures = originalClassFeatures?.get(config.className) ?? null;

  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildOriginalSafeLinkResolver(
        options.linkContentDir ?? DEFAULT_CONTENT_DIR,
      ),
    unmappedLinks,
  };
  const ctx = {
    contentDir,
    classFeatures,
    existingIds:
      options.existingIds ?? scanExistingOriginalArchetypeIds(contentDir),
    archiveSummary:
      options.archiveSummary ?? options.archiveSummaries?.get(config.id) ?? "",
    bodyArtifacts,
    idCollisions,
    errors,
  };

  const { archetype, features } = buildValidatedArchetypeAndFeatures(
    config,
    preprocessed,
    { id: config.id, className: config.className, bookSlug, edition },
    cleanCtx,
    ctx,
  );

  return {
    reused: false,
    reusedBook: null,
    archetype,
    features,
    bodyArtifacts,
    idCollisions,
    unmappedLinks: [...unmappedLinks].sort(),
    errors,
  };
}

// ─── Stage 5: Markdown + YAML rendering & file planning ──────────────────────

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

export function renderArchetypeMarkdown(archetype) {
  const fm = [
    "---",
    `id: ${yamlQuote(archetype.id)}`,
    `name: ${yamlQuote(archetype.name)}`,
    `className: ${yamlQuote(archetype.className)}`,
  ];
  if (archetype.edition) fm.push(`edition: ${yamlQuote(archetype.edition)}`);
  if (archetype.spheres?.length > 0) {
    fm.push(`spheres: ${fmArray(archetype.spheres)}`);
  }
  fm.push(`tags: ${fmArray(archetype.tags ?? [])}`);
  fm.push("---");
  return archetype.body
    ? `${fm.join("\n")}\n\n${archetype.body}\n`
    : `${fm.join("\n")}\n`;
}

function pushYamlList(fm, key, items) {
  if (!items || items.length === 0) return;
  fm.push(`${key}:`);
  for (const id of items) fm.push(`  - ${yamlQuote(id)}`);
}

function pushClassOverrides(fm, overrides) {
  const entries = Object.entries(overrides ?? {});
  if (entries.length === 0) return;
  fm.push("classOverrides:");
  for (const [k, v] of entries) fm.push(`  ${k}: ${yamlQuote(v)}`);
}

export function renderArchetypeFeatureMarkdown(feat) {
  const fm = [
    "---",
    `id: ${yamlQuote(feat.id)}`,
    `name: ${yamlQuote(feat.name)}`,
    `archetypeId: ${yamlQuote(feat.archetypeId)}`,
  ];
  if (feat.edition) fm.push(`edition: ${yamlQuote(feat.edition)}`);
  fm.push(`level: ${feat.level}`);
  pushYamlList(fm, "replaces", feat.replaces);
  pushYamlList(fm, "alters", feat.alters);
  if (feat.mutuallyExclusive === false) fm.push("mutuallyExclusive: false");
  pushYamlList(fm, "nonExclusiveTargets", feat.nonExclusiveTargets);
  pushClassOverrides(fm, feat.classOverrides);
  fm.push(`tags: ${fmArray(feat.tags ?? [])}`);
  fm.push("---");
  return feat.body
    ? `${fm.join("\n")}\n\n${feat.body}\n`
    : `${fm.join("\n")}\n`;
}

export function buildArchetypeFilePath(contentDir, archetype) {
  return path.join(
    contentDir,
    archetype.bookSlug,
    "power",
    "archetypes",
    `${archetype.id}.md`,
  );
}

export function buildArchetypeFeatureFilePath(contentDir, feat) {
  return path.join(
    contentDir,
    feat.bookSlug,
    "power",
    "archetype-features",
    feat.archetypeId,
    `${feat.id}.md`,
  );
}

export function buildOutputPlan(parsed, contentDir) {
  if (parsed.reused || !parsed.archetype) return [];
  const plan = [
    {
      entryType: "archetype",
      bookSlug: parsed.archetype.bookSlug,
      archetypeId: parsed.archetype.id,
      filePath: buildArchetypeFilePath(contentDir, parsed.archetype),
      content: renderArchetypeMarkdown(parsed.archetype),
    },
  ];
  for (const feat of parsed.features) {
    plan.push({
      entryType: "archetype-feature",
      bookSlug: feat.bookSlug,
      archetypeId: feat.archetypeId,
      filePath: buildArchetypeFeatureFilePath(contentDir, feat),
      content: renderArchetypeFeatureMarkdown(feat),
    });
  }
  return plan;
}

function isProtectedReusePath(item) {
  const reusedBook = ALL_REUSED_ARCHETYPES[item.archetypeId];
  return Boolean(reusedBook && reusedBook === item.bookSlug);
}

function writeFileIfChanged(filePath, content) {
  if (fs.existsSync(filePath)) {
    const previous = fs.readFileSync(filePath, "utf8");
    if (previous === content) return "unchanged";
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
  return "written";
}

function writeSingleItem(item, mode) {
  if (PROTECTED_BOOKS.has(item.bookSlug) || isProtectedReusePath(item)) {
    throw new Error(
      `Refusing to write to protected path "${item.bookSlug}": ${item.filePath}`,
    );
  }
  return mode === "dry-run"
    ? "written"
    : writeFileIfChanged(item.filePath, item.content);
}

export function writeOutputPlan(plan, mode) {
  const counts = { written: 0, unchanged: 0 };
  for (const item of plan) {
    counts[writeSingleItem(item, mode)] += 1;
  }
  return counts;
}

/**
 * @param {string} contentDir
 * @param {Record<string, string>} [reusedMap]
 */
export function verifyReusedArchetypesExist(
  contentDir,
  reusedMap = REUSED_EXISTING_ARCHETYPES,
) {
  const errors = [];
  for (const [id, bookSlug] of Object.entries(reusedMap)) {
    const filePath = path.join(
      contentDir,
      bookSlug,
      "power",
      "archetypes",
      `${id}.md`,
    );
    if (!fs.existsSync(filePath)) {
      errors.push(`Missing reused editionless archetype: ${filePath}`);
      continue;
    }
    const fmEdition = readFrontmatterField(filePath, "edition");
    const bookEdition = readYamlField(
      path.join(contentDir, bookSlug, "_book.yaml"),
      "edition",
    );
    if (fmEdition || bookEdition) {
      errors.push(
        `Reused archetype "${id}" in "${bookSlug}" must be edition-neutral (got edition="${fmEdition || bookEdition}")`,
      );
    }
  }
  return errors;
}

// ─── Stage 6: CLI runner ─────────────────────────────────────────────────────

const CLI_VALUE_HANDLERS = {
  "--archetypes": (opts, value) => {
    opts.archetypes.push(
      ...value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  },
  "--archive": (opts, value) => {
    opts.archiveDir = value;
  },
  "--out": (opts, value) => {
    opts.contentDir = value;
  },
};

function applyCliArg(arg, nextVal, opts) {
  if (arg === "--write" || arg === "--dry-run") {
    opts.mode = arg.slice(2);
    return 0;
  }
  if (arg === "--wave6b1" || arg === "--wave6b2") {
    opts.wave = arg.slice(2);
    return 0;
  }
  const handler = CLI_VALUE_HANDLERS[arg];
  if (handler && nextVal) {
    handler(opts, nextVal);
    return 1;
  }
  if (!arg.startsWith("-")) opts.archetypes.push(arg);
  return 0;
}

function parseCliArgs(argv) {
  const opts = {
    mode: "dry-run",
    wave: "all",
    archetypes: [],
    archiveDir: DEFAULT_ARCHIVE_DIR,
    contentDir: DEFAULT_CONTENT_DIR,
  };
  for (let i = 0; i < argv.length; i += 1) {
    i += applyCliArg(argv[i], argv[i + 1], opts);
  }
  if (opts.archetypes.length === 0) {
    if (opts.wave === "wave6b1") {
      opts.archetypes = Object.keys(OLD_PF1E_ARCHETYPE_CONFIGS);
    } else if (opts.wave === "wave6b2") {
      opts.archetypes = Object.keys(OLD_SPHERE_ARCHETYPE_CONFIGS);
    } else {
      opts.archetypes = Object.keys(ALL_OLD_ARCHETYPE_CONFIGS);
    }
  }
  return opts;
}

function resolveReusedMapForWave(opts) {
  if (opts.wave === "wave6b1") return REUSED_EXISTING_ARCHETYPES;
  if (opts.wave === "wave6b2") return REUSED_SPHERE_ARCHETYPES;
  return ALL_REUSED_ARCHETYPES;
}

function shouldVerifyReused(opts) {
  if (opts.wave === "wave6b1") {
    return (
      opts.archetypes.length === Object.keys(OLD_PF1E_ARCHETYPE_CONFIGS).length
    );
  }
  if (opts.wave === "wave6b2") {
    return (
      opts.archetypes.length ===
      Object.keys(OLD_SPHERE_ARCHETYPE_CONFIGS).length
    );
  }
  return (
    opts.archetypes.length === Object.keys(ALL_OLD_ARCHETYPE_CONFIGS).length
  );
}

function detectBatchCollisions(runs) {
  const seen = new Map();
  const errors = [];
  for (const run of runs) {
    for (const item of run.plan) {
      const id = path.basename(item.filePath, ".md");
      const key = `${item.entryType}:${id}`;
      const prev = seen.get(key);
      if (prev && prev !== path.resolve(item.filePath)) {
        errors.push(
          `Batch same-edition collision for ${key}: ${prev} vs ${item.filePath}`,
        );
      } else {
        seen.set(key, path.resolve(item.filePath));
      }
    }
  }
  return errors;
}

function logRunSummary(runs, mode) {
  let totalArch = 0;
  let totalFeat = 0;
  let totalReused = 0;
  const byBook = {};
  for (const run of runs) {
    if (run.parsed.reused) {
      totalReused += 1;
      console.log(`[${run.id}] REUSE (${run.parsed.reusedBook}) — untouched`);
      continue;
    }
    totalArch += 1;
    totalFeat += run.parsed.features.length;
    const book = run.parsed.archetype.bookSlug;
    byBook[book] = (byBook[book] ?? 0) + 1;
    if (run.parsed.unmappedLinks.length > 0) {
      console.log(
        `[${run.id}] UNMAPPED LINKS: ${run.parsed.unmappedLinks.join(" | ")}`,
      );
    }
  }
  console.log(
    `Summary (${mode}): archetypes=${totalArch} features=${totalFeat} reused=${totalReused} books=${JSON.stringify(byBook)}`,
  );
}

function runSingleArchetype(id, opts, shared) {
  if (Object.hasOwn(ALL_REUSED_ARCHETYPES, id)) {
    const parsed = parseOldSopArchetype(
      "",
      { id },
      { contentDir: opts.contentDir },
    );
    return { id, parsed, plan: [] };
  }
  const config = ALL_OLD_ARCHETYPE_CONFIGS[id];
  if (!config) {
    console.error(`Unknown Original SoP archetype: "${id}"`);
    process.exit(1);
  }
  const sourcePath = path.join(opts.archiveDir, config.sourceFile);
  if (!fs.existsSync(sourcePath)) {
    console.error(`Missing archive source file: ${sourcePath}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(sourcePath, "utf8");
  const parsed = parseOldSopArchetype(raw, config, {
    contentDir: opts.contentDir,
    existingIds: shared.existingIds,
    validClassCarriers: shared.validClassCarriers,
    originalClassFeatures: shared.originalClassFeatures,
    linkResolver: shared.linkResolver,
    archiveSummaries: shared.archiveSummaries,
  });
  return { id, parsed, plan: buildOutputPlan(parsed, opts.contentDir) };
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const shared = {
    existingIds: scanExistingOriginalArchetypeIds(opts.contentDir),
    validClassCarriers: scanValidClassCarriers(opts.contentDir),
    originalClassFeatures: scanOriginalClassFeatures(opts.contentDir),
    linkResolver: buildOriginalSafeLinkResolver(opts.contentDir),
    archiveSummaries: scanArchiveSummaries(opts.archiveDir),
  };

  const runs = opts.archetypes.map((id) =>
    runSingleArchetype(id, opts, shared),
  );
  const reuseErrors = shouldVerifyReused(opts)
    ? verifyReusedArchetypesExist(
        opts.contentDir,
        resolveReusedMapForWave(opts),
      )
    : [];
  const batchErrors = detectBatchCollisions(runs);
  const allErrors = [
    ...reuseErrors,
    ...batchErrors,
    ...runs.flatMap((r) => r.parsed.errors.map((e) => `[${r.id}] ${e}`)),
  ];

  if (allErrors.length > 0) {
    for (const err of allErrors) console.error(`ERROR: ${err}`);
    console.error(
      `Aborting before writing files: ${allErrors.length} validation error(s).`,
    );
    process.exit(1);
  }

  let written = 0;
  let unchanged = 0;
  for (const run of runs) {
    const res = writeOutputPlan(run.plan, opts.mode);
    written += res.written;
    unchanged += res.unchanged;
  }

  logRunSummary(runs, opts.mode);
  console.log(
    `Files (${opts.mode}): written=${written} unchanged=${unchanged}`,
  );
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) main();
