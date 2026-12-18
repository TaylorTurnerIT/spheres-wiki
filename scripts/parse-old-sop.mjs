#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power Wikidot archive pages (`old-*.txt`).
 *
 * Converts raw Wikidot sphere pages into clean Markdown content files with
 * minimal YAML frontmatter (no `system:` field — inferred from path),
 * base-ability `[Marker]` placement, deduplicated multi-tag talents, and
 * clean overview rules prose.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fmArray, kebab } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";

// Ability-type bracket tokens that are tags rather than source keys.
const BRACKET_ABILITY_TAGS = new Set([
  "companion",
  "curse",
  "instill",
  "mass",
  "utility",
  "range",
  "strike",
  "body",
  "transformation",
]);

// Parenthetical markers mapped to canonical tag ids (string or string[]).
const PAREN_TAG_MAP = {
  transformation: "transformation",
  quicken: "quicken",
  still: "still",
  form: "form",
  type: "type",
  alter: "alter",
  create: "create",
  blot: "blot",
  darkness: "darkness",
  meld: "meld",
  shadow: "shadow",
  "ghost strike": "ghost-strike",
  curse: "curse",
  "blast shape": "blast-shape",
  "blast type": "blast-type",
  divine: "divine",
  sense: "sense",
  enhance: "enhance",
  "fey-blessing": "fey-blessing",
  "fey blessing": "fey-blessing",
  consecration: "consecration",
  motif: "motif",
  word: "word",
  figment: "figment",
  glamer: "glamer",
  suppression: "suppression",
  sensory: "sensory",
  "sensory: sight": ["sensory", "sight"],
  "sensory: sound": ["sensory", "sound"],
  "sensory: touch": ["sensory", "touch"],
  "sensory: magic": ["magic", "sensory"],
  "sensory: taste & smell": ["sensory", "taste-smell"],
  vitality: "vitality",
  lens: "lens",
  light: "light",
  nimbus: "nimbus",
  charm: "charm",
  cloud: "cloud",
  cognition: "cognition",
  // Orphan Wikidot tag on Insanity (mind) [Core]; no `mind` tag exists on the wiki.
  mind: [],
  spirit: "spirit",
  geomancing: "geomancing",
  air: "air",
  earth: "earth",
  fire: "fire",
  metal: "metal",
  plant: "plant",
  plantlife: "plant",
  water: "water",
  aegis: "aegis",
  ward: "ward",
  succor: "succor",
  time: "time",
  mandate: "mandate",
  momentum: "momentum",
  rally: "rally",
  totem: "totem",
  space: "space",
  mantle: "mantle",
  shroud: "shroud",
  all: "all",
  aridity: "aridity",
  cold: "cold",
  heat: "heat",
  precipitation: "precipitation",
  storm: "storm",
  wind: "wind",
  program: "program",
};

function buildFeatSection(sphereName, extraCategories = []) {
  const excludeTags = [
    ...extraCategories.flatMap((c) => c.tags ?? []),
    "dual-sphere",
  ];
  return {
    label: "Feats",
    categories: [
      {
        label: `${sphereName} Feats`,
        tiers: ["feat"],
        excludeTags,
      },
      ...extraCategories,
      {
        label: "Dual Sphere Feats",
        tiers: ["feat"],
        tags: ["dual-sphere"],
      },
    ],
  };
}

const COMBAT_FEAT_CATEGORY = {
  label: "Combat Feats",
  tiers: ["feat"],
  tags: ["combat"],
};

// Mixed-edition books whose `_book.yaml` omits `edition` because they also
// carry live shared/Ultimate entries; Original entries placed here must carry
// explicit `edition: "original"` in frontmatter.
const MIXED_EDITION_BOOKS = new Set([
  "abjurers-handbook",
  "spheres-apocrypha-apex-shifter",
  "spheres-apocrypha-cognition-talents",
]);

function mapTalentBooks(groups) {
  const out = {};
  for (const [bookSlug, ids] of Object.entries(groups)) {
    for (const id of ids) out[id] = bookSlug;
  }
  return out;
}

export const OLD_SPHERE_CONFIGS = {
  alteration: {
    sourceFile: "old-alteration.txt",
    sphere: "alteration",
    name: "Alteration",
    icon: "alteration",
    coreBook: "spheres-of-power",
    handbookBook: "shapeshifters-handbook",
    apocBookByTalentId: {
      "elemental-transformation-dedicated": "spheres-apocrypha-apex-shifter",
    },
    baseHeadingNames: ["Shapeshift"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Alteration Talents": [],
      Transformations: ["transformation"],
    },
    overviewSections: [
      "MSD for Non-Sphere Abilities",
      "Creature Types and Form Talents",
      "Form Talents and Casting Ability",
      "Gamemastering",
      "Adaptation",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Transformations",
            tiers: ["basic"],
            tags: ["transformation"],
          },
          {
            label: "Alteration Talents",
            tiers: ["basic"],
            excludeTags: ["transformation"],
          },
          { label: "Advanced Alteration Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Alteration", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  blood: {
    sourceFile: "old-blood.txt",
    sphere: "blood",
    name: "Blood",
    icon: "blood",
    defaultDescription: "You can manipulate blood and its properties.",
    coreBook: "sanguinists-handbook",
    handbookBook: "sanguinists-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Blood Control"],
    baseSubAbilityHeadings: ["Bleed", "Coagulate"],
    baseProseSubHeadings: [],
    talentSections: {
      "Blood Sphere Talents": [],
      "Quicken Talents": ["quicken"],
      "Still Talents": ["still"],
    },
    overviewSections: ["Optional Rules"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Quicken/Still Talents",
            tiers: ["basic"],
            tags: ["quicken", "still"],
          },
          {
            label: "Blood Talents",
            tiers: ["basic"],
            excludeTags: ["quicken", "still"],
          },
          { label: "Advanced Blood Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Blood"),
    ],
  },
  conjuration: {
    sourceFile: "old-conjuration.txt",
    sphere: "conjuration",
    name: "Conjuration",
    icon: "conjuration",
    coreBook: "spheres-of-power",
    handbookBook: "conjurers-handbook",
    apocBookByTalentId: {},
    idOverrides: {
      "additional-limbs": "additional-limbs-conjuration",
      "greater-healing": "greater-healing-conjuration",
    },
    baseHeadingNames: ["Summon"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Conjuration Talents": [],
      "Form Talents": ["form"],
      "Type Talents": ["type"],
    },
    overviewSections: [
      "Companion Archetypes",
      "Extended Companion Table",
      "Adaptation",
      "Gamemastering",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Form Talents", tiers: ["basic"], tags: ["form"] },
          { label: "Type Talents", tiers: ["basic"], tags: ["type"] },
          {
            label: "Conjuration Talents",
            tiers: ["basic"],
            excludeTags: ["form", "type"],
          },
          { label: "Advanced Conjuration Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Conjuration", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  creation: {
    sourceFile: "old-creation.txt",
    sphere: "creation",
    name: "Creation",
    icon: "creation",
    coreBook: "spheres-of-power",
    handbookBook: "creators-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Alter", "Create"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Creation Talents": [],
      "Alter Talents": ["alter"],
    },
    overviewSections: ["Rules Clarifications"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Alter Talents", tiers: ["basic"], tags: ["alter"] },
          {
            label: "Creation Talents",
            tiers: ["basic"],
            excludeTags: ["alter"],
          },
          { label: "Advanced Creation Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Creation", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  dark: {
    sourceFile: "old-dark.txt",
    sphere: "dark",
    name: "Dark",
    icon: "dark",
    coreBook: "spheres-of-power",
    handbookBook: "nyctomancers-handbook",
    apocBook: "spheres-apocrypha-dark-talents",
    apocBookByTalentId: {},
    baseHeadingNames: ["Darkness"],
    baseSubAbilityHeadings: ["Meld"],
    baseProseSubHeadings: ["Blot", "Shadow"],
    talentSections: {
      "Dark Talents": [],
      "Blot Talents": ["blot"],
      "Darkness Talents": ["darkness"],
      "Meld Talents": ["meld"],
      "Shadow Talents": ["shadow"],
    },
    overviewSections: [],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Blot/Darkness/Shadow Talents",
            tiers: ["basic"],
            tags: ["blot", "darkness", "shadow"],
          },
          { label: "Meld Talents", tiers: ["basic"], tags: ["meld"] },
          {
            label: "Dark Talents",
            tiers: ["basic"],
            excludeTags: ["blot", "darkness", "shadow", "meld"],
          },
          { label: "Advanced Dark Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Dark"),
    ],
  },
  death: {
    sourceFile: "old-death.txt",
    sphere: "death",
    name: "Death",
    icon: "death",
    coreBook: "spheres-of-power",
    handbookBook: "necromancers-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Ghost Strike", "Reanimate"],
    baseSubAbilityHeadings: ["Exhausting Strike"],
    baseProseSubHeadings: [],
    talentSections: {
      "Death Talents": [],
      "Ghost Strikes": ["ghost-strike"],
    },
    overviewSections: ["Skeleton and Zombies", "Gamemastering"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Ghost Strike Talents",
            tiers: ["basic"],
            tags: ["ghost-strike"],
          },
          {
            label: "Death Talents",
            tiers: ["basic"],
            excludeTags: ["ghost-strike"],
          },
          { label: "Advanced Death Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Death", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  destruction: {
    sourceFile: "old-destruction.txt",
    sphere: "destruction",
    name: "Destruction",
    icon: "destruction",
    coreBook: "spheres-of-power",
    handbookBook: "destroyers-handbook",
    apocBook: "spheres-apocrypha-destruction-talents",
    apocBookByTalentId: {},
    baseHeadingNames: ["Destructive Blast"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Destruction Talents": [],
      "Blast Shape Talents": ["blast-shape"],
      "Blast Type Talents": ["blast-type"],
    },
    overviewSections: ["Blast Type Groups", "Descriptors", "Adaptation"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Blast Shape Talents",
            tiers: ["basic"],
            tags: ["blast-shape"],
          },
          {
            label: "Blast Type Talents",
            tiers: ["basic"],
            tags: ["blast-type"],
          },
          {
            label: "Destruction Talents",
            tiers: ["basic"],
            excludeTags: ["blast-shape", "blast-type"],
          },
          { label: "Advanced Destruction Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Destruction", [
        COMBAT_FEAT_CATEGORY,
        { label: "Admixture Feats", tiers: ["feat"], tags: ["admixture"] },
      ]),
    ],
  },
  divination: {
    sourceFile: "old-divination.txt",
    sphere: "divination",
    name: "Divination",
    icon: "divination",
    coreBook: "spheres-of-power",
    handbookBook: "diviners-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Divine", "Sense"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Divination Talents": [],
      "Divine Talents": ["divine"],
      "Sense Talents": ["sense"],
    },
    overviewSections: [],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Divine Talents", tiers: ["basic"], tags: ["divine"] },
          { label: "Sense Talents", tiers: ["basic"], tags: ["sense"] },
          {
            label: "Divination Talents",
            tiers: ["basic"],
            excludeTags: ["divine", "sense"],
          },
          { label: "Advanced Divination Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Divination", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  enhancement: {
    sourceFile: "old-enhancement.txt",
    sphere: "enhancement",
    name: "Enhancement",
    icon: "enhancement",
    coreBook: "spheres-of-power",
    handbookBook: "enhancers-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Enhance"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Enhancement Talents": [],
      "Enhance Talents": ["enhance"],
    },
    overviewSections: [],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Enhance Talents", tiers: ["basic"], tags: ["enhance"] },
          {
            label: "Enhancement Talents",
            tiers: ["basic"],
            excludeTags: ["enhance"],
          },
          { label: "Advanced Enhancement Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Enhancement", [
        COMBAT_FEAT_CATEGORY,
        { label: "Proxy Feats", tiers: ["feat"], tags: ["proxy"] },
      ]),
    ],
  },
  "fallen-fey": {
    sourceFile: "old-fallen-fey.txt",
    sphere: "fallen-fey",
    name: "Fallen Fey",
    icon: "fallen-fey",
    introMode: "overview",
    coreBook: "fey-binders-handbook",
    handbookBook: "fey-binders-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Fey-Link"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Fallen Fey Talents": [],
      "Fey-blessing Talents": ["fey-blessing"],
    },
    advancedTalentSections: {
      "Fallen Fey Advanced Talents": [],
    },
    skipPreambleSections: ["Fallen Fey Advanced Talents"],
    overviewSections: ["Traveling through Faerie", "Setting Application"],
    allowedSkippedSections: ["Fallen Fey Feats"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Fey Blessing Talents",
            tiers: ["basic"],
            tags: ["fey-blessing"],
          },
          {
            label: "Fallen Fey Talents",
            tiers: ["basic"],
            excludeTags: ["fey-blessing"],
          },
          { label: "Advanced Fallen Fey Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Fallen Fey"),
    ],
  },
  fate: {
    sourceFile: "old-fate.txt",
    sphere: "fate",
    name: "Fate",
    icon: "fate",
    coreBook: "spheres-of-power",
    handbookBook: "auspicians-handbook",
    apocBookByTalentId: {},
    idOverrides: {
      curse: "curse-fate",
    },
    sectionIdOverrides: {
      "Motif Talents": {
        judgment: "judgment-motif",
      },
    },
    baseHeadingNames: ["Word", "Consecration"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    baseOverviewH2Headings: ["Motifs"],
    talentSections: {
      "Fate Talents": [],
      "Consecration Talents": ["consecration"],
      "Motif Talents": ["motif"],
      "Word Talents": ["word"],
    },
    overviewSections: ["GM Advice"],
    allowedSkippedSections: [
      "Fate Feats",
      "Advanced Fate Talents",
      "Fate Drawbacks",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Consecration Talents",
            tiers: ["basic"],
            tags: ["consecration"],
          },
          { label: "Motif Talents", tiers: ["basic"], tags: ["motif"] },
          { label: "Word Talents", tiers: ["basic"], tags: ["word"] },
          {
            label: "Fate Talents",
            tiers: ["basic"],
            excludeTags: ["consecration", "motif", "word"],
          },
          { label: "Advanced Fate Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Fate"),
    ],
  },
  illusion: {
    sourceFile: "old-illusion.txt",
    sphere: "illusion",
    name: "Illusion",
    icon: "illusion",
    introMode: "first-sentence",
    coreBook: "spheres-of-power",
    handbookBook: "tricksters-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Trick", "Illusion"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Illusion Talents": [],
      "Figment Talents": ["figment"],
      "Glamer Talents": ["glamer"],
      "Sensory Talents": ["sensory"],
      "Shadow Talents": ["shadow"],
      "Suppression Talents": ["suppression"],
    },
    overviewSections: [
      "Illusion Talent Types",
      "Illusionist's Guide",
      "Clarifications",
    ],
    allowedSkippedSections: ["Archetypes"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Sensory Talents", tiers: ["basic"], tags: ["sensory"] },
          { label: "Shadow Talents", tiers: ["basic"], tags: ["shadow"] },
          {
            label: "Suppression Talents",
            tiers: ["basic"],
            tags: ["suppression"],
          },
          { label: "Figment Talents", tiers: ["basic"], tags: ["figment"] },
          { label: "Glamer Talents", tiers: ["basic"], tags: ["glamer"] },
          {
            label: "Illusion Talents",
            tiers: ["basic"],
            excludeTags: [
              "sensory",
              "shadow",
              "suppression",
              "figment",
              "glamer",
            ],
          },
          { label: "Advanced Illusion Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Illusion", [
        COMBAT_FEAT_CATEGORY,
        { label: "Surreal Feats", tiers: ["feat"], tags: ["surreal"] },
      ]),
    ],
  },
  life: {
    sourceFile: "old-life.txt",
    sphere: "life",
    name: "Life",
    icon: "life",
    introMode: "overview",
    defaultDescription: "You wield the powers of life.",
    coreBook: "spheres-of-power",
    handbookBook: "vivomancers-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Invigorate", "Cure", "Restore"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Life Talents": [],
      "Vitality Talents": ["vitality"],
    },
    overviewSections: ["Player's Guide"],
    allowedSkippedSections: [
      "Life Feats",
      "Advanced Life Talents",
      "Life Drawbacks",
    ],
    preserveSkippedSectionNotes: ["Advanced Life Talents"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Vitality Talents", tiers: ["basic"], tags: ["vitality"] },
          {
            label: "Life Talents",
            tiers: ["basic"],
            excludeTags: ["vitality"],
          },
          { label: "Advanced Life Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Life"),
    ],
  },
  light: {
    sourceFile: "old-light.txt",
    sphere: "light",
    name: "Light",
    icon: "light",
    coreBook: "spheres-of-power",
    handbookBook: "illuminators-handbook",
    apocBook: "spheres-apocrypha-light-talents",
    apocBookByTalentId: {},
    idOverrides: {
      daylight: "daylight-light",
    },
    baseHeadingNames: ["Glow"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Light Sphere Talents": [],
      "Lens Talents": ["lens"],
      "Light Talents": ["light"],
      "Nimbus Talents": ["nimbus"],
    },
    overviewSections: [],
    allowedSkippedSections: [
      "Light Feats",
      "Advanced Light Talents",
      "Light Drawbacks",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Lens Talents", tiers: ["basic"], tags: ["lens"] },
          { label: "Light Talents", tiers: ["basic"], tags: ["light"] },
          { label: "Nimbus Talents", tiers: ["basic"], tags: ["nimbus"] },
          {
            label: "Light Sphere Talents",
            tiers: ["basic"],
            excludeTags: ["lens", "light", "nimbus"],
          },
          { label: "Advanced Light Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Light", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  mind: {
    sourceFile: "old-mind.txt",
    sphere: "mind",
    name: "Mind",
    icon: "mind",
    introMode: "first-sentence",
    coreBook: "spheres-of-power",
    handbookBook: "mentalists-handbook",
    apocBook: "spheres-apocrypha-cognition-talents",
    apocBookByTalentId: {},
    idOverrides: {
      "arcane-calculation": "arcane-calculation-sop",
      epiphany: "epiphany-sop",
      "flawless-precision": "flawless-precision-sop",
      "intuit-knowledge": "intuit-knowledge-sop",
      "parallel-cognition": "parallel-cognition-sop",
      polyglot: "polyglot-sop",
      "rapid-processing": "rapid-processing-sop",
    },
    baseHeadingNames: ["Charm"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Mind Talents": [],
      "Charm Talents": ["charm"],
      "Cloud Talents": ["cloud"],
      "Cognition Talents": ["cognition"],
    },
    advancedTalentSections: {
      "Old Advanced Mind Talents": [],
    },
    skipPreambleSections: ["Old Advanced Mind Talents"],
    overviewSections: ["Cloud", "Cognition", "About Dreamscapes"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Charm Talents", tiers: ["basic"], tags: ["charm"] },
          { label: "Cloud Talents", tiers: ["basic"], tags: ["cloud"] },
          { label: "Cognition Talents", tiers: ["basic"], tags: ["cognition"] },
          {
            label: "Mind Talents",
            tiers: ["basic"],
            excludeTags: ["charm", "cloud", "cognition"],
          },
          { label: "Advanced Mind Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Mind", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  nature: {
    sourceFile: "old-nature.txt",
    sphere: "nature",
    name: "Nature",
    icon: "nature",
    coreBook: "spheres-of-power",
    handbookBook: "geomancers-handbook",
    apocBookByTalentId: mapTalentBooks({
      "spheres-apocrypha-nature-package-air": [
        "absorbing-inhalation",
        "air-ball",
        "air-geyser",
        "air-leap",
        "air-support",
        "airlord",
        "buffeting-winds",
        "create-air",
        "feather-fall",
        "steal-breath",
        "whispering-wind",
        "wind-blades",
      ],
      "spheres-apocrypha-nature-talents-earth": [
        "earthlord",
        "foundation",
        "granulation",
        "sandstone",
        "unearth",
      ],
      "spheres-apocrypha-nature-talents-fire": [
        "dragonlung",
        "firelord",
        "phoenix-resurgence",
        "reflash",
        "ride-the-flames",
        "smokewalk",
        "trail-blaze",
        "wildfire",
        "wreath-of-flames",
      ],
      "spheres-apocrypha-nature-talents-metal-plant-water": [
        "deep-nature",
        "metallord",
        "mass-pummel",
        "plantlord",
        "waterlord",
      ],
      "spheres-apocrypha-nature-talents-spirit": [
        "spiritlord",
        "speak-with-vermin",
        "vermin-friend",
      ],
    }),
    baseHeadingNames: ["Geomancing"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    baseOverviewH2Headings: ["Spirit"],
    talentSections: {
      "Nature Talents": [],
      "Air Talents": ["air"],
      "Earth Talents": ["earth"],
      "Fire Talents": ["fire"],
      "Metal Talents": ["metal"],
      "Plantlife Talents": ["plant"],
      "Spirit Talents": ["spirit"],
      "Water Talents": ["water"],
    },
    overviewSections: [],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Geomancing Talents",
            tiers: ["basic"],
            tags: ["geomancing"],
          },
          { label: "Spirit Talents", tiers: ["basic"], tags: ["spirit"] },
          {
            label: "Nature Talents",
            tiers: ["basic"],
            excludeTags: ["geomancing", "spirit"],
          },
          { label: "Advanced Nature Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Nature"),
    ],
  },
  protection: {
    sourceFile: "old-protection.txt",
    sphere: "protection",
    name: "Protection",
    icon: "protection",
    coreBook: "spheres-of-power",
    handbookBook: "abjurers-handbook",
    sourceKeyBooks: {
      "abj. hb": "abjurers-handbook",
    },
    apocBookByTalentId: {},
    idOverrides: {
      resistance: "resistance-protection",
      subtlety: "subtlety-protection",
    },
    baseHeadingNames: ["Ward", "Aegis"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Protection Talents": [],
      "Aegis Talents": ["aegis"],
      "Succor Talents": ["succor"],
      "Ward Talents": ["ward"],
    },
    overviewSections: ["Succor", "Player's Guide"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Aegis Talents", tiers: ["basic"], tags: ["aegis"] },
          { label: "Ward Talents", tiers: ["basic"], tags: ["ward"] },
          { label: "Succor Talents", tiers: ["basic"], tags: ["succor"] },
          {
            label: "Protection Talents",
            tiers: ["basic"],
            excludeTags: ["aegis", "ward", "succor"],
          },
          { label: "Advanced Protection Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Protection", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  telekinesis: {
    sourceFile: "old-telekinesis.txt",
    sphere: "telekinesis",
    name: "Telekinesis",
    icon: "telekinesis",
    coreBook: "spheres-of-power",
    handbookBook: "telekinetics-handbook",
    sourceKeyByTalentId: {
      "3pp": {
        mindtalons: "city-of-seven-seraphs",
      },
    },
    apocBookByTalentId: {},
    baseHeadingNames: ["Telekinesis"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Telekinesis Talents": [],
    },
    overviewSections: ["Gamemastering"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Telekinesis Talents", tiers: ["basic"] },
          { label: "Advanced Telekinesis Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Telekinesis", [
        COMBAT_FEAT_CATEGORY,
        {
          label: "Protokinesis Feats",
          tiers: ["feat"],
          tags: ["protokinesis"],
        },
      ]),
    ],
  },
  time: {
    sourceFile: "old-time.txt",
    sphere: "time",
    name: "Time",
    icon: "time",
    coreBook: "spheres-of-power",
    handbookBook: "chronomancers-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Alter Time"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Time Sphere Talents": [],
      "Time Talents": ["time"],
    },
    overviewSections: [],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Time Talents", tiers: ["basic"], tags: ["time"] },
          {
            label: "Time Sphere Talents",
            tiers: ["basic"],
            excludeTags: ["time"],
          },
          { label: "Advanced Time Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Time", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  war: {
    sourceFile: "old-war.txt",
    sphere: "war",
    name: "War",
    icon: "war",
    introMode: "first-sentence",
    coreBook: "spheres-of-power",
    handbookBook: "battlemages-handbook",
    apocBookByTalentId: {},
    idOverrides: {
      revitalize: "revitalize-war",
    },
    baseHeadingNames: ["Totem", "Rally"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "War Talents": [],
      "Mandate Talents": ["mandate"],
      "Momentum Talents": ["momentum"],
      "Rally Talents": ["rally"],
      "Totem Talents": ["totem"],
    },
    overviewSections: ["Mandate", "Momentum", "Player's Guide"],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Mandate Talents", tiers: ["basic"], tags: ["mandate"] },
          { label: "Momentum Talents", tiers: ["basic"], tags: ["momentum"] },
          { label: "Rally Talents", tiers: ["basic"], tags: ["rally"] },
          { label: "Totem Talents", tiers: ["basic"], tags: ["totem"] },
          {
            label: "War Talents",
            tiers: ["basic"],
            excludeTags: ["mandate", "momentum", "rally", "totem"],
          },
          { label: "Advanced War Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("War", [
        COMBAT_FEAT_CATEGORY,
        { label: "Squadron Feats", tiers: ["feat"], tags: ["squadron"] },
      ]),
    ],
  },
  warp: {
    sourceFile: "old-warp.txt",
    sphere: "warp",
    name: "Warp",
    icon: "warp",
    coreBook: "spheres-of-power",
    handbookBook: "worldwalkers-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Teleport"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    talentSections: {
      "Warp Talents": [],
      "Space Talents": ["space"],
    },
    overviewSections: ["Bend Space"],
    allowedSkippedSections: [
      "Warp Feats",
      "Advanced Warp Talents",
      "Warp Drawbacks",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Space Talents", tiers: ["basic"], tags: ["space"] },
          {
            label: "Warp Talents",
            tiers: ["basic"],
            excludeTags: ["space"],
          },
          { label: "Advanced Warp Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Warp", [COMBAT_FEAT_CATEGORY]),
    ],
  },
  weather: {
    sourceFile: "old-weather.txt",
    sphere: "weather",
    name: "Weather",
    icon: "weather",
    introMode: "first-sentence",
    coreBook: "spheres-of-power",
    handbookBook: "tempestarians-handbook",
    apocBookByTalentId: {},
    baseHeadingNames: ["Control Weather"],
    baseSubAbilityHeadings: [],
    baseProseSubHeadings: [],
    baseOverviewH2Headings: ["Ash", "Vog", "Additional Talent Types"],
    talentSections: {
      "Weather Talents": [],
      "Mantle Talents": ["mantle"],
      "Shroud Talents": ["shroud"],
    },
    overviewSections: ["GM Advice"],
    allowedSkippedSections: [
      "Weather Feats",
      "Advanced Weather Talents",
      "Weather Drawbacks",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          { label: "Mantle Talents", tiers: ["basic"], tags: ["mantle"] },
          { label: "Shroud Talents", tiers: ["basic"], tags: ["shroud"] },
          {
            label: "Weather Talents",
            tiers: ["basic"],
            excludeTags: ["mantle", "shroud"],
          },
          { label: "Advanced Weather Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Weather"),
    ],
  },
  technomancy: {
    sourceFile: "old-technomancy.txt",
    sphere: "technomancy",
    name: "Technomancy",
    icon: "technomancy",
    stripIntroWikiNote: true,
    allowLeadingH2Sections: true,
    allowH3Talents: true,
    proseBaseHeader: true,
    coreBook: "arcforge-campaign-setting-spheres-of-influence",
    handbookBook: "arcforge-campaign-setting-spheres-of-influence",
    apocBookByTalentId: {},
    baseHeadingNames: ["Sprite"],
    baseSubAbilityHeadings: ["Drain", "Interfere", "Power", "Transfer"],
    baseProseSubHeadings: [],
    talentSections: {
      "Technomancy Talents": [],
      "Program Talents": ["program"],
    },
    advancedTalentSections: {
      "Technomancy Advanced Talents": [],
    },
    overviewSections: ["Alternate Divination"],
    allowedSkippedSections: [
      "Incanter Sphere Specialization",
      "Prodigy Imbue Sequence",
      "New Casting Boons",
      "New Casting Drawbacks",
      "New Martial Talents",
      "Feats",
      "Casting Traditions",
    ],
    sectionDefinitions: [
      {
        label: "Talents",
        categories: [
          {
            label: "Technomancy Talents",
            tiers: ["basic"],
            excludeTags: ["program"],
          },
          { label: "Program Talents", tiers: ["basic"], tags: ["program"] },
          { label: "Advanced Technomancy Talents", tiers: ["advanced"] },
        ],
      },
      buildFeatSection("Technomancy"),
    ],
  },
};

// ─── Stage 1: Preprocess raw Wikidot source ──────────────────────────────────

/**
 * Remove `title:...`, `[[module CSS]]`, `[[html]]...[[/html]]`, store float
 * boxes (`[[div class="noselect"...]]...[[/div]]`, including mid-sentence
 * boxes), and colored-links wrappers while preserving glued text cleanly.
 */
export function preprocessOldSopSource(raw) {
  let text = raw.replace(/\r\n/g, "\n").replace(/[\u00A0\u202F\u2060]/g, " ");
  text = text.replace(/^title:[^\n]*\n?/, "");
  text = text.replace(/\[\[module\s+CSS\]\][\s\S]*?\[\[\/module\]\]\n?/gi, "");
  text = text.replace(/\[\[html\]\][\s\S]*?\[\[\/html\]\]\n?/gi, "");

  // Strip store float boxes inline so glued text (`[[/div]]You have...` or
  // `You may [[div...]][[/div]]always dismiss...`) rejoins seamlessly.
  text = text.replace(
    /(^|\n)[ \t]*\[\[div\s+class="noselect"[^\]]*\]\][\s\S]*?\[\[\/div\]\][ \t]*/gi,
    "$1",
  );
  text = text.replace(
    /\[\[div\s+class="noselect"[^\]]*\]\][\s\S]*?\[\[\/div\]\]/gi,
    "",
  );

  // Strip transparent wrapper divs (e.g., `[[div class="colored-links"]]`).
  text = text.replace(/^\s*\[\[div\b[^\]]*\]\]\s*$/gim, "");
  text = text.replace(/^\s*\[\[\/div\]\]\s*$/gim, "");
  text = text.replace(/\[\[\/div\]\]/gi, "");

  return text;
}

// ─── Stage 2: Heading parsing ────────────────────────────────────────────────

export function stripWikidotColor(text) {
  return text.replace(/##[0-9a-zA-Z#]+\|([^#]+)##/g, "$1");
}

function parseHeadingLine(line) {
  const match = line.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return {
    level: match[1].length,
    rawTitle: match[2].trim(),
  };
}

function appendMappedTags(tags, rawPiece) {
  const mapped = PAREN_TAG_MAP[rawPiece.trim().toLowerCase()];
  if (!mapped) return;
  const list = Array.isArray(mapped) ? mapped : [mapped];
  for (const tag of list) {
    if (!tags.includes(tag)) tags.push(tag);
  }
}

function parseParenTags(rawParens) {
  const tags = [];
  for (const group of rawParens) {
    for (const piece of group.split(/[,/]/)) {
      appendMappedTags(tags, piece);
    }
  }
  return tags;
}

function unwrapHeadingExternalLinks(text) {
  return text.replace(/\[\*?https?:\/\/[^\s\]]+\s+([^\]]+)\]/gi, "$1");
}

function isRequiresParen(inner) {
  return /^requires\s+\S/i.test(inner.trim());
}

function extractBracketTokens(title, tags) {
  let sourceKey = null;
  for (const m of title.matchAll(/\[([^\]]+)\]/g)) {
    const token = m[1].trim();
    const lower = token.toLowerCase();
    if (BRACKET_ABILITY_TAGS.has(lower)) {
      if (!tags.includes(lower)) tags.push(lower);
    } else {
      sourceKey = token;
    }
  }
  return sourceKey;
}

function stripRecognizedParens(title, headingRequires) {
  return title
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      if (isRequiresParen(inner)) {
        headingRequires.push(inner.trim());
        return "";
      }
      const parts = inner.split(/[,/]/).map((p) => p.trim().toLowerCase());
      return parts.every((p) => Object.hasOwn(PAREN_TAG_MAP, p)) ? "" : full;
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function parseOldSopHeading(rawTitle) {
  let title = unwrapHeadingExternalLinks(
    normalizeQuotes(stripWikidotColor(rawTitle)),
  ).trim();
  const tags = [];
  const sourceKey = extractBracketTokens(title, tags);
  title = title.replace(/\s*\[[^\]]+\]/g, "").trim();

  const rawParens = [...title.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  for (const tag of parseParenTags(rawParens)) {
    if (!tags.includes(tag)) tags.push(tag);
  }
  const headingRequires = [];
  // Remove only recognized tag or `(requires ...)` parens so real title parens stay intact.
  title = stripRecognizedParens(title, headingRequires);

  const result = {
    name: title,
    id: kebab(title),
    sourceKey,
    tags: tags.sort(),
  };
  if (headingRequires.length > 0) result.headingRequires = headingRequires;
  return result;
}

// Intentionally skipped Wikidot boilerplate sections (cross-page directories
// and Wild Magic tables live on dedicated pages, never inside sphere bodies).
const ALLOWED_SKIPPED_SECTION_PATTERNS = [
  /^old\s+.+\s+feats$/i,
  /^old\s+advanced\s+.+\s+talents$/i,
  /^old\s+.+\s+drawbacks$/i,
  /^archetypes\s+specializing\s+in\b/i,
  /^[\w-]+-focused\s+archetypes$/i,
  /^wild\s+magic$/i,
];

const STATIC_WIKIDOT_ROUTES = {
  "spheres of power": "/power/",
  "spheres of might": "/might/",
  "spheres of guile": "/guile/",
  "champions of the spheres": "/champions/",
  "champion feats": "/feats/",
  "sphere feats": "/feats/",
  "combat feats": "/feats/",
  "anathema feats": "/tags/anathema/",
  "advanced talents": "@power:article:about-advanced-magic#advanced-talents",
  feats: "/feats/",
  "casting traditions": "/power/casting-traditions/",
};

const LIVE_SYSTEMS = ["power", "might", "guile", "champions"];
const linkResolverCache = new Map();

function registerEntryRef(map, ref, entryId) {
  const slugKey = entryId.toLowerCase();
  const spaceKey = slugKey.replace(/-/g, " ");
  if (!map.has(slugKey)) map.set(slugKey, ref);
  if (!map.has(spaceKey)) map.set(spaceKey, ref);
}

function hasModifiesFrontmatter(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return Boolean(fm && /^modifies\s*:/m.test(fm[1]));
}

function scanSystemSpheres(bookDir, system, map) {
  const spheresDir = path.join(bookDir, system, "spheres");
  if (!fs.existsSync(spheresDir)) return;
  for (const entry of fs.readdirSync(spheresDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md")) {
      const id = entry.name.slice(0, -3);
      registerEntryRef(map, `@${system}:sphere:${id}`, id);
    } else if (entry.isDirectory()) {
      const nested = path.join(spheresDir, entry.name, `${entry.name}.md`);
      if (fs.existsSync(nested)) {
        registerEntryRef(map, `@${system}:sphere:${entry.name}`, entry.name);
      }
    }
  }
}

function scanFlatDirEntries(dirPath, refPrefix, map) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const filePath = path.join(dirPath, entry.name);
    if (hasModifiesFrontmatter(filePath)) continue;
    const id = entry.name.slice(0, -3);
    registerEntryRef(map, `${refPrefix}${id}`, id);
  }
}

function scanRepoEntriesByType(contentDir, dirName, entryType, map) {
  const books = fs
    .readdirSync(contentDir, { withFileTypes: true })
    .filter((b) => b.isDirectory())
    .map((b) => b.name)
    .sort();
  for (const sys of LIVE_SYSTEMS) {
    for (const bookName of books) {
      const bookDir = path.join(contentDir, bookName);
      if (entryType === "sphere") {
        scanSystemSpheres(bookDir, sys, map);
      } else {
        scanFlatDirEntries(
          path.join(bookDir, sys, dirName),
          `@${sys}:${entryType}:`,
          map,
        );
      }
    }
  }
  if (entryType === "article") {
    for (const bookName of books) {
      scanFlatDirEntries(
        path.join(contentDir, bookName, dirName),
        "@article:",
        map,
      );
    }
  }
}

function scanRepoLinks(contentDir) {
  const map = new Map();
  if (!fs.existsSync(contentDir)) return map;
  scanRepoEntriesByType(contentDir, "spheres", "sphere", map);
  scanRepoEntriesByType(contentDir, "classes", "class", map);
  scanRepoEntriesByType(contentDir, "archetypes", "archetype", map);
  scanRepoEntriesByType(contentDir, "articles", "article", map);
  return map;
}

export function buildRepoLinkResolver(contentDir = DEFAULT_CONTENT_DIR) {
  const resolvedDir = path.resolve(contentDir);
  if (linkResolverCache.has(resolvedDir)) {
    return linkResolverCache.get(resolvedDir);
  }
  const repoLinks = scanRepoLinks(resolvedDir);
  const resolver = (rawTarget) => {
    const normalized = rawTarget
      .trim()
      .replace(/^old[- ]+/i, "")
      .replace(/\s+sphere$/i, "")
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (Object.hasOwn(STATIC_WIKIDOT_ROUTES, normalized)) {
      return STATIC_WIKIDOT_ROUTES[normalized];
    }
    return (
      repoLinks.get(normalized) ?? repoLinks.get(kebab(normalized)) ?? null
    );
  };
  linkResolverCache.set(resolvedDir, resolver);
  return resolver;
}

function isAllowedSkippedSection(name, config) {
  const lower = name.trim().toLowerCase();
  const custom = new Set(
    (config.allowedSkippedSections ?? []).map((s) => s.toLowerCase()),
  );
  if (custom.has(lower)) return true;
  return ALLOWED_SKIPPED_SECTION_PATTERNS.some((re) => re.test(lower));
}

// ─── Stage 3: Markdown body cleaning ─────────────────────────────────────────

function convertInlineItalics(line) {
  let out = line.replace(/\/\/\*\*([^*]+?)\*\*\/\//g, "***$1***");
  out = out.replace(/\*\*\/\/([^/]+?)\/\/\*\*/g, "***$1***");
  out = out.replace(/(^|[^:/a-zA-Z0-9])\/\/([^\s/][^/\n]*?)\/\//g, "$1*$2*");
  return out;
}

function convertInlineSuperscripts(line) {
  return line.replace(/\^\^([^^\n]+)\^\^/g, (_m, inner, offset, full) => {
    const cleaned = inner.trim();
    const prevChar = offset > 0 ? full[offset - 1] : "";
    const prefix = prevChar && !/\s/.test(prevChar) ? " " : "";
    return `${prefix}(${cleaned})`;
  });
}

function resolveWikidotToken(rawTarget, rawLabel, cleanCtx) {
  const label = (rawLabel ?? rawTarget).trim();
  const target = rawTarget.trim();
  const href = cleanCtx?.linkResolver ? cleanCtx.linkResolver(target) : null;
  if (href) return `[${label}](${href})`;
  cleanCtx?.unmappedLinks?.add(target);
  return label;
}

function convertInlineLinks(line, cleanCtx) {
  let out = line.replace(
    /\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g,
    (_m, target, label) => resolveWikidotToken(target, label, cleanCtx),
  );
  out = out.replace(/\[\[\[([^\]]+)\]\]\]/g, (_m, target) =>
    resolveWikidotToken(target, target, cleanCtx),
  );
  out = out.replace(
    /\[\*?https?:\/\/spheresofpower\.wikidot\.com[^\s\]]*\s+([^\]]+)\]/gi,
    "$1",
  );
  out = out.replace(/\[\*?(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, "[$2]($1)");
  return out;
}

function stripRawHtml(line) {
  return line
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?(?:sup|sub|span|div|font|b|i|u|strong|em)\b[^>]*>/gi, "");
}

function cleanInlineMarkup(line, cleanCtx) {
  let out = normalizeQuotes(stripWikidotColor(line));
  out = convertInlineLinks(out, cleanCtx);
  out = convertInlineSuperscripts(out);
  out = convertInlineItalics(out);
  out = out.replace(
    /(^|[^a-zA-Z0-9_])__([^_\n]+?)__(?![a-zA-Z0-9_])/g,
    "$1**$2**",
  );
  out = stripRawHtml(out);
  out = out.replace(/^(\*\*|\*)([^*\n]+?)\s*\[(?:Core|Apoc)\]\1$/i, "$1$2$1");
  out = out.replace(/(\*\*[^*\n]+:\*\*)([A-Za-z])/g, "$1 $2");
  out = out.replace(/[ \t]+_[ \t]*$/, "");
  return out.trimEnd();
}

function splitRawTableCells(rawLine) {
  const rawCells = rawLine.trim().split("||").slice(1);
  if (rawCells.length > 0 && rawCells[rawCells.length - 1].trim() === "") {
    rawCells.pop();
  }
  return rawCells;
}

function isRowHeaderOnlyTable(parsedRows) {
  if (parsedRows.length < 2) return false;
  return parsedRows.every(
    (cells) =>
      cells.length >= 2 &&
      cells[0].trimStart().startsWith("~") &&
      cells.slice(1).every((cell) => !cell.trimStart().startsWith("~")),
  );
}

function cleanTableCell(cell, cleanCtx) {
  return cleanInlineMarkup(
    cell
      .replace(/^~?[\s\u00a0]*/, "")
      .replace(/[\s\u00a0]+/g, " ")
      .trim(),
    cleanCtx,
  );
}

function convertTableBlock(tableLines, cleanCtx) {
  const parsedRows = tableLines.map(splitRawTableCells);
  const out = [];
  if (isRowHeaderOnlyTable(parsedRows)) {
    const colCount = parsedRows[0].length;
    out.push(`| ${Array(colCount).fill("").join(" | ")} |`);
    out.push(`| ${Array(colCount).fill("---").join(" | ")} |`);
    for (const rawCells of parsedRows) {
      const cells = rawCells.map((cell, idx) => {
        const cleaned = cleanTableCell(cell, cleanCtx);
        return idx === 0 && cleaned ? `**${cleaned}**` : cleaned;
      });
      out.push(`| ${cells.join(" | ")} |`);
    }
    return out;
  }

  let hasSeparator = false;
  for (let i = 0; i < tableLines.length; i += 1) {
    const isHeader = tableLines[i].includes("||~");
    const cells = parsedRows[i].map((cell) => cleanTableCell(cell, cleanCtx));
    out.push(`| ${cells.join(" | ")} |`);
    if (!hasSeparator && (isHeader || out.length === 1)) {
      out.push(`| ${cells.map(() => "---").join(" | ")} |`);
      hasSeparator = true;
    }
  }
  return out;
}

function isSourceOnlyLine(trimmed) {
  return (
    /^\^\^\s*\*?\*?Source:\*?\*?/i.test(trimmed) ||
    /^\*Source:[^*]+\*$/i.test(trimmed)
  );
}

function convertFullLineSuperscript(trimmed, cleanCtx) {
  const inner = trimmed.slice(2, -2).trim();
  const numMatch = inner.match(/^(\d+):\s*(.+)$/);
  if (numMatch) {
    return `*(${numMatch[1]}) ${cleanInlineMarkup(numMatch[2], cleanCtx)}*`;
  }
  return cleanInlineMarkup(inner, cleanCtx);
}

function headingDepthForBody(wikidotLevel, headingFlags) {
  if (headingFlags.hasLevel2 && headingFlags.hasLevel3) {
    return Math.min(6, wikidotLevel + 1);
  }
  if (headingFlags.hasLevel2 || headingFlags.hasLevel3) {
    if (wikidotLevel <= 3) return 3;
    return Math.min(6, wikidotLevel);
  }
  return Math.min(6, Math.max(3, wikidotLevel - 1));
}

function pushWithLeadingBlank(out, line) {
  if (out.length > 0 && out[out.length - 1].trim() !== "") {
    out.push("");
  }
  out.push(line);
}

function flushTable(tableBuffer, out, cleanCtx) {
  if (tableBuffer.length === 0) return;
  while (out.length > 0 && out[out.length - 1].trim() === ">") {
    out.pop();
  }
  if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
  out.push(...convertTableBlock(tableBuffer, cleanCtx));
  out.push("");
  tableBuffer.length = 0;
}

function isStructuralSkipLine(trimmed) {
  return (
    /^\[\[(?:=|\/=|#[^\]]*\]\]$|image\b|include\b|toc\b|\/toc|tabview|\/tabview|tab\s|\/tab)/i.test(
      trimmed,
    ) ||
    /^-{4,}$/.test(trimmed) ||
    /^~{4,}$/.test(trimmed) ||
    /^\*\s*$/.test(trimmed) ||
    isSourceOnlyLine(trimmed)
  );
}

function handleHeadingLine(heading, out, headingFlags, cleanCtx) {
  const cleanTitle = cleanInlineMarkup(heading.rawTitle, cleanCtx).replace(
    /\s*\[(?:Core|Apoc)\]/gi,
    "",
  );
  const hashes = "#".repeat(headingDepthForBody(heading.level, headingFlags));
  pushWithLeadingBlank(out, `${hashes} ${cleanTitle}`);
  out.push("");
}

function appendGroupedBlockLine(out, line, isSameGroup) {
  const prev = out[out.length - 1] ?? "";
  if (out.length > 0 && prev.trim() !== "" && !isSameGroup(prev)) {
    out.push("");
  }
  out.push(line);
}

function handleBlockquoteLine(rawLine, out, cleanCtx) {
  const match = rawLine.match(/^(\s*>+)\s*(.*)$/);
  if (!match) return;
  const prefix = match[1].trimStart();
  const inner = match[2].trim();
  const prev = out[out.length - 1] ?? "";
  if (inner === "") {
    if (prev.trim().startsWith(">") && prev.trim() !== ">") {
      out.push(prefix);
    }
    return;
  }
  const heading = parseHeadingLine(inner);
  const rendered = heading
    ? `${prefix} ${"#".repeat(Math.min(6, Math.max(3, heading.level)))} ${cleanInlineMarkup(heading.rawTitle, cleanCtx).replace(/\s*\[(?:Core|Apoc)\]/gi, "")}`
    : `${prefix} ${cleanInlineMarkup(inner, cleanCtx)}`;
  appendGroupedBlockLine(out, rendered, (line) => line.trim().startsWith(">"));
}

function handleTextLine(rawLine, out, cleanCtx) {
  const prev = out[out.length - 1] ?? "";
  if (/^\s*(?:-|\d+\.)\s+/.test(prev)) {
    out.push("");
  }
  const cleaned = cleanInlineMarkup(rawLine, cleanCtx);
  out.push(cleaned);
  if (/^(?:\*\*[^*\n]+\*\*|\*[^*\n]+\*)$/.test(cleaned.trim())) {
    out.push("");
  }
}

function handleOrderedListLine(rawLine, state) {
  state.orderedIndex += 1;
  const indent = rawLine.match(/^(\s*)/)?.[1] ?? "";
  const content = cleanInlineMarkup(
    rawLine.replace(/^\s*#\s+/, ""),
    state.cleanCtx,
  );
  appendGroupedBlockLine(
    state.out,
    `${indent}${state.orderedIndex}. ${content}`,
    (prev) => /^\s*\d+\.\s+/.test(prev),
  );
}

function handleBulletListLine(rawLine, out, cleanCtx) {
  const cleaned = cleanInlineMarkup(
    rawLine.replace(/^(\s*)\*\s+/, "$1- "),
    cleanCtx,
  );
  appendGroupedBlockLine(out, cleaned, (prev) => /^\s*-\s+/.test(prev));
}

function isHorizontalRuleLine(trimmed) {
  return /^-{4,}$/.test(trimmed) || /^~{4,}$/.test(trimmed);
}

function handleStructuralSkip(trimmed, out) {
  if (
    isHorizontalRuleLine(trimmed) &&
    out.length > 0 &&
    out[out.length - 1] !== ""
  ) {
    out.push("");
  }
}

function processContentLine(rawLine, trimmed, state) {
  const { out, headingFlags, cleanCtx } = state;
  if (/^\^\^.+\^\^$/.test(trimmed)) {
    pushWithLeadingBlank(out, convertFullLineSuperscript(trimmed, cleanCtx));
    return;
  }
  const leadingFootnote = trimmed.match(/^\^\^(\d+)\^\^\s+(.+)$/);
  if (leadingFootnote) {
    pushWithLeadingBlank(
      out,
      `*(${leadingFootnote[1]}) ${cleanInlineMarkup(leadingFootnote[2], cleanCtx)}*`,
    );
    out.push("");
    return;
  }
  const heading = parseHeadingLine(trimmed);
  if (heading) {
    handleHeadingLine(heading, out, headingFlags, cleanCtx);
    return;
  }
  if (/^\s*\*\s+\S/.test(rawLine)) {
    handleBulletListLine(rawLine, out, cleanCtx);
    return;
  }
  if (trimmed.startsWith(">")) {
    handleBlockquoteLine(rawLine, out, cleanCtx);
    return;
  }
  handleTextLine(rawLine, out, cleanCtx);
}

function processNonTableLine(rawLine, trimmed, state) {
  if (trimmed === "") {
    state.orderedIndex = 0;
    if (state.out.length > 0 && state.out[state.out.length - 1] !== "") {
      state.out.push("");
    }
    return;
  }
  if (isStructuralSkipLine(trimmed)) {
    state.orderedIndex = 0;
    handleStructuralSkip(trimmed, state.out);
    return;
  }
  if (/^\s*#\s+\S/.test(rawLine)) {
    handleOrderedListLine(rawLine, state);
    return;
  }
  state.orderedIndex = 0;
  processContentLine(rawLine, trimmed, state);
}

function extractTableRow(trimmed) {
  if (trimmed.startsWith("||")) return trimmed;
  const quoted = trimmed.match(/^>+\s*(\|\|.*)$/);
  return quoted ? quoted[1] : null;
}

function processBodyLine(rawLine, state) {
  const trimmed = rawLine.trim();
  const tableRow = extractTableRow(trimmed);
  if (tableRow) {
    state.orderedIndex = 0;
    state.tableBuffer.push(tableRow);
    return;
  }
  flushTable(state.tableBuffer, state.out, state.cleanCtx);
  processNonTableLine(rawLine, trimmed, state);
}

export function cleanOldSopBody(rawBody, cleanCtx) {
  const lines = rawBody.split("\n");
  const headingFlags = {
    hasLevel2: lines.some((l) => /^\+{2}\*?\s+\S/.test(l.trim())),
    hasLevel3: lines.some((l) => /^\+{3}\*?\s+\S/.test(l.trim())),
  };
  const state = {
    out: [],
    tableBuffer: [],
    headingFlags,
    cleanCtx,
    orderedIndex: 0,
  };

  for (const rawLine of lines) {
    processBodyLine(rawLine, state);
  }
  flushTable(state.tableBuffer, state.out, cleanCtx);

  while (state.out.length > 0 && state.out[0].trim() === "") state.out.shift();
  while (
    state.out.length > 0 &&
    (state.out[state.out.length - 1].trim() === "" ||
      state.out[state.out.length - 1].trim() === ">")
  ) {
    state.out.pop();
  }
  return state.out.join("\n").replace(/\n{3,}/g, "\n\n");
}

// ─── Stage 4: Section splitting & entry extraction ───────────────────────────

function isTopLevelSectionHeading(heading, seenH1, allowLeadingH2) {
  if (!heading) return false;
  return (
    heading.level === 1 || (allowLeadingH2 && !seenH1 && heading.level === 2)
  );
}

function splitTopLevelSections(preprocessed, config = {}) {
  const lines = preprocessed.split("\n");
  const introLines = [];
  const sections = [];
  const allowLeadingH2 = Boolean(config.allowLeadingH2Sections);
  let seenH1 = false;
  let current = null;

  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading?.level === 1) seenH1 = true;
    if (isTopLevelSectionHeading(heading, seenH1, allowLeadingH2)) {
      if (current) sections.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else introLines.push(line);
  }
  if (current) sections.push(current);

  return { introLines, sections };
}

function splitH4SubBlocks(lines, minLevel = 4) {
  const preambleLines = [];
  const blocks = [];
  let current = null;

  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading && heading.level >= minLevel && heading.level <= 4) {
      if (current) blocks.push(current);
      current = { rawTitle: heading.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else preambleLines.push(line);
  }
  if (current) blocks.push(current);

  return { preambleLines, blocks };
}

function lookupApocBook(talentId, config) {
  return config.apocBookByTalentId?.[talentId] ?? config.apocBook ?? null;
}

function lookupCustomSourceBook(lowerKey, talentId, config) {
  const byTalent = config.sourceKeyByTalentId?.[lowerKey]?.[talentId];
  return byTalent ?? config.sourceKeyBooks?.[lowerKey] ?? null;
}

function lookupExplicitSourceBook(lowerKey, talentId, config) {
  if (lowerKey === "core") return config.coreBook;
  if (lowerKey === "apoc") return lookupApocBook(talentId, config);
  return lookupCustomSourceBook(lowerKey, talentId, config);
}

function resolveBookSlug(parsedHeading, config, ctx) {
  const key = parsedHeading.sourceKey;
  if (!key) return config.handbookBook;
  const resolved = lookupExplicitSourceBook(
    key.toLowerCase(),
    parsedHeading.id,
    config,
  );
  if (resolved) return resolved;
  const msg = `Unmapped source key [${key}] on "${parsedHeading.name}" (${config.sphere}) — defaulted to ${config.handbookBook}`;
  ctx.unknownSourceKeys.push(msg);
  ctx.flagged.push(msg);
  return config.handbookBook;
}

function formatHeadingRequires(headingRequires) {
  return headingRequires
    .map((clause) => {
      const trimmed = clause.trim().replace(/\.+$/, "");
      return `*${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.*`;
    })
    .join(" ");
}

function extractLeadingBodyRequires(body) {
  const match = body.match(/^\(requires\s+([^)]+)\)\s+([\s\S]+)$/i);
  if (!match) return { body, requires: [] };
  return {
    body: match[2].trimStart(),
    requires: [`requires ${match[1].trim()}`],
  };
}

function prependHeadingRequires(body, headingRequires) {
  const extracted = extractLeadingBodyRequires(body);
  const allRequires = [...(headingRequires ?? []), ...extracted.requires];
  if (allRequires.length === 0) return extracted.body;
  const prefix = formatHeadingRequires(allRequires);
  return extracted.body ? `${prefix}\n\n${extracted.body}` : prefix;
}

function splitBaseOverviewH2(lines, overviewH2Names) {
  if (overviewH2Names.size === 0) {
    return { keptLines: lines, overviewSections: [] };
  }
  const keptLines = [];
  const overviewSections = [];
  let activeOverview = null;
  for (const line of lines) {
    const heading = parseHeadingLine(line.trim());
    if (heading && heading.level === 2) {
      const parsed = parseOldSopHeading(heading.rawTitle);
      if (overviewH2Names.has(parsed.name.toLowerCase())) {
        activeOverview = { rawTitle: heading.rawTitle, lines: [] };
        overviewSections.push(activeOverview);
        continue;
      }
      activeOverview = null;
    }
    if (activeOverview) activeOverview.lines.push(line);
    else keptLines.push(line);
  }
  return { keptLines, overviewSections };
}

function attachBaseHeader(
  baseHeading,
  mainBodyLines,
  baseTalents,
  overviewBlocks,
  ctx,
) {
  const { config, cleanCtx } = ctx;
  const body = cleanOldSopBody(mainBodyLines.join("\n"), cleanCtx);
  if (config.proseBaseHeader) {
    overviewBlocks.unshift({
      kind: "markdown",
      text: `## ${baseHeading.name}\n\n${body}`,
    });
    return;
  }
  baseTalents.unshift({
    id: baseHeading.id,
    name: baseHeading.name,
    tier: "base",
    sphere: config.sphere,
    bookSlug: resolveBookSlug(baseHeading, config, ctx),
    tags: baseHeading.tags,
    body,
  });
  overviewBlocks.unshift({ kind: "marker", name: baseHeading.name });
}

function parseBaseSection(section, ctx) {
  const { config, cleanCtx } = ctx;
  const baseHeading = parseOldSopHeading(section.rawTitle);
  const baseSubNames = new Set(
    (config.baseSubAbilityHeadings ?? []).map((n) => n.toLowerCase()),
  );
  const baseProseNames = new Set(
    (config.baseProseSubHeadings ?? []).map((n) => n.toLowerCase()),
  );
  const overviewH2Names = new Set(
    (config.baseOverviewH2Headings ?? []).map((n) => n.toLowerCase()),
  );
  const { keptLines, overviewSections } = splitBaseOverviewH2(
    section.lines,
    overviewH2Names,
  );
  const trailingOverviewBlocks = overviewSections.map((sec) => ({
    kind: "markdown",
    text: renderOverviewSection(sec, cleanCtx),
  }));

  if (baseSubNames.size === 0 && baseProseNames.size === 0) {
    const baseTalents = [];
    const overviewBlocks = [...trailingOverviewBlocks];
    attachBaseHeader(baseHeading, keptLines, baseTalents, overviewBlocks, ctx);
    return { baseTalents, overviewBlocks };
  }

  const { preambleLines, blocks } = splitH4SubBlocks(keptLines);
  const mainBodyLines = [...preambleLines];
  const baseTalents = [];
  const overviewBlocks = [];

  for (const block of blocks) {
    const parsed = parseOldSopHeading(block.rawTitle);
    const lower = parsed.name.toLowerCase();
    if (baseSubNames.has(lower)) {
      baseTalents.push({
        id: parsed.id,
        name: parsed.name,
        tier: "base",
        sphere: config.sphere,
        bookSlug: resolveBookSlug(parsed, config, ctx),
        tags: parsed.tags,
        body: cleanOldSopBody(block.lines.join("\n"), cleanCtx),
      });
      overviewBlocks.push({ kind: "marker", name: parsed.name });
    } else if (baseProseNames.has(lower)) {
      overviewBlocks.push({
        kind: "markdown",
        text: `### ${parsed.name}\n\n${cleanOldSopBody(block.lines.join("\n"), cleanCtx)}`,
      });
    } else {
      mainBodyLines.push(`++++* ${block.rawTitle}`, ...block.lines);
    }
  }

  attachBaseHeader(
    baseHeading,
    mainBodyLines,
    baseTalents,
    overviewBlocks,
    ctx,
  );
  overviewBlocks.push(...trailingOverviewBlocks);
  return { baseTalents, overviewBlocks };
}

function reconcileDuplicateCitation(existing, incoming, ctx) {
  if (!incoming.hasExplicitCitation) return;
  if (!existing.hasExplicitCitation) {
    existing.bookSlug = incoming.bookSlug;
    existing.hasExplicitCitation = true;
    return;
  }
  if (existing.bookSlug !== incoming.bookSlug) {
    const msg = `Conflicting explicit citations for duplicate talent "${incoming.name}" in ${ctx.config.sphere}: "${existing.bookSlug}" vs "${incoming.bookSlug}"`;
    ctx.citationConflicts.push(msg);
    ctx.flagged.push(msg);
  }
}

function mergeTalentDuplicate(existing, incoming, ctx) {
  existing.tags = [...new Set([...existing.tags, ...incoming.tags])].sort();
  reconcileDuplicateCitation(existing, incoming, ctx);
  const normA = existing.body.replace(/\s+/g, " ").trim();
  const normB = incoming.body.replace(/\s+/g, " ").trim();
  if (normA !== normB) {
    ctx.flagged.push(
      `Duplicate talent "${incoming.name}" in ${ctx.config.sphere} had slight body diff (kept first occurrence)`,
    );
  }
}

function resolveTalentId(parsedId, sectionTitle, config) {
  return (
    config.sectionIdOverrides?.[sectionTitle]?.[parsedId] ??
    config.idOverrides?.[parsedId] ??
    parsedId
  );
}

function parseTalentSection(section, sectionTitle, sectionTags, ctx, tier) {
  const minLevel = ctx.config.allowH3Talents ? 3 : 4;
  const { preambleLines, blocks } = splitH4SubBlocks(section.lines, minLevel);
  const targetMap =
    tier === "advanced" ? ctx.advancedTalentsById : ctx.talentsById;
  for (const block of blocks) {
    const parsed = parseOldSopHeading(block.rawTitle);
    const id = resolveTalentId(parsed.id, sectionTitle, ctx.config);
    const body = prependHeadingRequires(
      cleanOldSopBody(block.lines.join("\n"), ctx.cleanCtx),
      parsed.headingRequires,
    );
    const tags = [...new Set([...parsed.tags, ...sectionTags])].sort();
    const bookSlug = resolveBookSlug({ ...parsed, id }, ctx.config, ctx);
    const candidate = {
      id,
      name: parsed.name,
      tier,
      sphere: ctx.config.sphere,
      bookSlug,
      hasExplicitCitation: Boolean(parsed.sourceKey),
      tags,
      body,
    };
    const existing = targetMap.get(candidate.id);
    if (existing) {
      ctx.stats.deduplicated += 1;
      mergeTalentDuplicate(existing, candidate, ctx);
    } else {
      targetMap.set(candidate.id, candidate);
    }
  }
  return cleanOldSopBody(preambleLines.join("\n"), ctx.cleanCtx);
}

function renderOverviewSection(section, cleanCtx) {
  const parsed = parseOldSopHeading(section.rawTitle);
  const title = parsed.name || cleanInlineMarkup(section.rawTitle, cleanCtx);
  const body = cleanOldSopBody(section.lines.join("\n"), cleanCtx);
  return `## ${title}\n\n${body}`;
}

function appendBaseSection(section, ctx) {
  const parsed = parseBaseSection(section, ctx);
  ctx.baseTalents.push(...parsed.baseTalents);
  for (const blk of parsed.overviewBlocks) {
    ctx.overviewParts.push(blk.kind === "marker" ? `[${blk.name}]` : blk.text);
  }
}

function appendTalentSection(section, title, sectionTags, ctx, tier = "basic") {
  const preamble = parseTalentSection(section, title, sectionTags, ctx, tier);
  if (preamble && !ctx.skipPreambleNames.has(title.toLowerCase())) {
    ctx.overviewParts.push(`### ${title}\n\n${preamble}`);
  }
}

function extractSkippedSectionNote(section, cleanCtx) {
  const cleaned = cleanOldSopBody(section.lines.join("\n"), cleanCtx);
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p && !/^click the header above\b/i.test(p));
  if (paragraphs.length === 0) return null;
  return `**Wiki Note:** ${paragraphs.join("\n\n")}`;
}

function handleSkippedSection(section, parsedTitle, ctx) {
  const skippedName = cleanInlineMarkup(
    parsedTitle.name || section.rawTitle,
  ).trim();
  ctx.skippedSections.push(skippedName);
  if (ctx.preserveSkippedNoteNames.has(skippedName.toLowerCase())) {
    const note = extractSkippedSectionNote(section, ctx.cleanCtx);
    if (note) ctx.overviewParts.push(note);
  }
  if (!isAllowedSkippedSection(skippedName, ctx.config)) {
    ctx.unexpectedSections.push(skippedName);
    ctx.flagged.push(
      `Unexpected skipped section "${skippedName}" in ${ctx.config.sphere} — add to base/talent/overview or allowedSkippedSections`,
    );
  }
}

function processSphereSection(section, ctx) {
  const parsedTitle = parseOldSopHeading(section.rawTitle);
  const lowerName = parsedTitle.name.toLowerCase();

  if (ctx.baseNames.has(lowerName)) {
    appendBaseSection(section, ctx);
    return;
  }
  const sectionTags = ctx.config.talentSections[parsedTitle.name];
  if (sectionTags !== undefined) {
    appendTalentSection(section, parsedTitle.name, sectionTags, ctx, "basic");
    return;
  }
  const advSectionTags = ctx.config.advancedTalentSections?.[parsedTitle.name];
  if (advSectionTags !== undefined) {
    appendTalentSection(
      section,
      parsedTitle.name,
      advSectionTags,
      ctx,
      "advanced",
    );
    return;
  }
  if (ctx.overviewNames.has(lowerName)) {
    if (parsedTitle.sourceKey) {
      resolveBookSlug(parsedTitle, ctx.config, ctx);
    }
    ctx.overviewParts.push(renderOverviewSection(section, ctx.cleanCtx));
    return;
  }
  handleSkippedSection(section, parsedTitle, ctx);
}

function normalizeIntroText(introText, config) {
  if (!config.stripIntroWikiNote) return introText;
  return introText.replace(/^\*\*Wiki Note:\*\*[^\n]*(?:\n\n|$)/, "").trim();
}

function splitFirstSentence(text) {
  const match = text.match(/^([^.!?]+[.!?])\s+([\s\S]+)$/);
  if (!match) return null;
  return { description: match[1].trim(), leadingOverview: match[2].trim() };
}

function resolveIntroAndDescription(introText, config) {
  const text = normalizeIntroText(introText, config);
  if (config.introMode === "overview") {
    return {
      description: config.defaultDescription || "",
      leadingOverview: text,
    };
  }
  if (config.introMode === "first-sentence") {
    const split = splitFirstSentence(text);
    if (split) return split;
  }
  return {
    description: text || config.defaultDescription || "",
    leadingOverview: "",
  };
}

/**
 * @typedef {object} ParsedOldSopTalent
 * @property {string} id
 * @property {string} name
 * @property {"base" | "basic" | "advanced"} tier
 * @property {string} sphere
 * @property {string} bookSlug
 * @property {boolean} [hasExplicitCitation]
 * @property {string[]} tags
 * @property {string} body
 */

export function parseOldSopSphere(rawText, config, options = {}) {
  const unmappedLinks = /** @type {Set<string>} */ (new Set());
  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildRepoLinkResolver(options.contentDir ?? DEFAULT_CONTENT_DIR),
    unmappedLinks,
  };
  const preprocessed = preprocessOldSopSource(rawText);
  const { introLines, sections } = splitTopLevelSections(preprocessed, config);
  const introText = cleanOldSopBody(introLines.join("\n"), cleanCtx);
  const { description, leadingOverview } = resolveIntroAndDescription(
    introText,
    config,
  );

  const ctx = {
    config,
    cleanCtx,
    baseNames: new Set(config.baseHeadingNames.map((n) => n.toLowerCase())),
    overviewNames: new Set(
      (config.overviewSections ?? []).map((n) => n.toLowerCase()),
    ),
    skipPreambleNames: new Set(
      (config.skipPreambleSections ?? []).map((n) => n.toLowerCase()),
    ),
    preserveSkippedNoteNames: new Set(
      (config.preserveSkippedSectionNotes ?? []).map((n) => n.toLowerCase()),
    ),
    baseTalents: /** @type {ParsedOldSopTalent[]} */ ([]),
    talentsById: /** @type {Map<string, ParsedOldSopTalent>} */ (new Map()),
    advancedTalentsById: /** @type {Map<string, ParsedOldSopTalent>} */ (
      new Map()
    ),
    overviewParts: /** @type {string[]} */ (
      leadingOverview ? [leadingOverview] : []
    ),
    skippedSections: /** @type {string[]} */ ([]),
    unexpectedSections: /** @type {string[]} */ ([]),
    citationConflicts: /** @type {string[]} */ ([]),
    unknownSourceKeys: /** @type {string[]} */ ([]),
    flagged: /** @type {string[]} */ ([]),
    stats: { deduplicated: 0 },
  };

  for (const section of sections) {
    processSphereSection(section, ctx);
  }

  return {
    sphereEntry: {
      id: config.sphere,
      name: config.name,
      icon: config.icon,
      description,
      bookSlug: config.coreBook,
      sectionDefinitions: config.sectionDefinitions,
      body: ctx.overviewParts.join("\n\n"),
    },
    baseTalents: ctx.baseTalents,
    basicTalents: [...ctx.talentsById.values()],
    advancedTalents: [...ctx.advancedTalentsById.values()],
    skippedSections: ctx.skippedSections,
    unexpectedSections: ctx.unexpectedSections,
    citationConflicts: ctx.citationConflicts,
    unknownSourceKeys: ctx.unknownSourceKeys,
    unmappedLinks: [...unmappedLinks].sort(),
    flagged: ctx.flagged,
    deduplicated: ctx.stats.deduplicated,
  };
}

// ─── Stage 4b: Standalone Old Advanced Talents page ──────────────────────────

const OLD_ADVANCED_SOURCE_FILE = "old-advanced-talents.txt";
const ALLOWED_SKIPPED_ADVANCED_SECTIONS = new Set([
  "advanced fallen fey talents",
]);

function readEditionFromYaml(filePath) {
  if (!fs.existsSync(filePath)) return "";
  const raw = fs.readFileSync(filePath, "utf8");
  return raw.match(/^edition:\s*["']?([^"'\s#]+)["']?/m)?.[1] ?? "";
}

function readEditionFromFrontmatter(filePath) {
  const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return "";
  return fm[1].match(/^edition:\s*["']?([^"'\s#]+)["']?/m)?.[1] ?? "";
}

function scanSphereTalentFiles(talentsDir, bookEdition, idMap) {
  if (!fs.existsSync(talentsDir)) return;
  for (const file of fs.readdirSync(talentsDir, { withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith(".md")) continue;
    const filePath = path.join(talentsDir, file.name);
    const effEdition = readEditionFromFrontmatter(filePath) || bookEdition;
    if (effEdition === "ultimate") continue;
    const id = file.name.slice(0, -3);
    const existing = idMap.get(id) ?? new Set();
    existing.add(path.resolve(filePath));
    idMap.set(id, existing);
  }
}

function scanBookPowerTalents(bookDir, bookEdition, idMap) {
  const spheresDir = path.join(bookDir, "power", "spheres");
  if (!fs.existsSync(spheresDir)) return;
  for (const sphereDir of fs.readdirSync(spheresDir, { withFileTypes: true })) {
    if (!sphereDir.isDirectory()) continue;
    scanSphereTalentFiles(
      path.join(spheresDir, sphereDir.name, "talents"),
      bookEdition,
      idMap,
    );
  }
}

function scanExistingPowerTalentIds(contentDir) {
  const idMap = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return idMap;
  for (const book of fs.readdirSync(contentDir, { withFileTypes: true })) {
    if (!book.isDirectory()) continue;
    const bookDir = path.join(contentDir, book.name);
    const bookEdition = readEditionFromYaml(path.join(bookDir, "_book.yaml"));
    scanBookPowerTalents(bookDir, bookEdition, idMap);
  }
  return idMap;
}

function collectUnknownPieces(inner, unknown) {
  if (isRequiresParen(inner)) return;
  for (const piece of inner.split(/[,/]/)) {
    const trimmed = piece.trim();
    const lower = trimmed.toLowerCase();
    if (lower && !Object.hasOwn(PAREN_TAG_MAP, lower)) {
      unknown.push(trimmed);
    }
  }
}

function findUnknownHeadingParenTokens(rawTitle) {
  const stripped = unwrapHeadingExternalLinks(
    normalizeQuotes(stripWikidotColor(rawTitle)),
  )
    .replace(/\s*\[[^\]]+\]/g, "")
    .trim();
  const unknown = [];
  for (const m of stripped.matchAll(/\(([^)]+)\)/g)) {
    collectUnknownPieces(m[1].trim(), unknown);
  }
  return unknown;
}

function resolveAdvancedSectionSphere(sectionTitle) {
  const match = sectionTitle.trim().match(/^advanced\s+(.+?)\s+talents$/i);
  if (!match) return null;
  const sphereId = kebab(match[1]);
  return Object.hasOwn(OLD_SPHERE_CONFIGS, sphereId) ? sphereId : null;
}

function buildTalentFilePath(contentDir, talent) {
  return path.join(
    contentDir,
    talent.bookSlug,
    "power",
    "spheres",
    talent.sphere,
    "talents",
    `${talent.id}.md`,
  );
}

function checkExistingDiskCollisions(candidate, ctx) {
  if (!ctx.contentDir) return;
  const diskPaths = ctx.existingIds.get(candidate.id);
  if (!diskPaths) return;
  const targetPath = path.resolve(
    buildTalentFilePath(ctx.contentDir, candidate),
  );
  for (const diskPath of diskPaths) {
    if (diskPath === targetPath) continue;
    const msg = `Advanced talent id "${candidate.id}" (${candidate.sphere}) collides with existing file ${diskPath}`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
  }
}

function checkAdvancedIdCollisions(candidate, ctx) {
  const existing = ctx.talentsById.get(candidate.id);
  if (existing) {
    const msg = `Duplicate advanced talent id "${candidate.id}" (${existing.sphere} vs ${candidate.sphere})`;
    ctx.idCollisions.push(msg);
    ctx.flagged.push(msg);
    return;
  }
  checkExistingDiskCollisions(candidate, ctx);
}

function collectAdvancedTalentBlock(block, sectionTitle, config, ctx) {
  const parsed = parseOldSopHeading(block.rawTitle);
  for (const token of findUnknownHeadingParenTokens(block.rawTitle)) {
    const msg = `Unknown tag "(${token})" on "${parsed.name}" (${config.sphere})`;
    ctx.unknownTags.push(msg);
    ctx.flagged.push(msg);
  }
  const id = resolveTalentId(parsed.id, sectionTitle, config);
  const bookSlug = resolveBookSlug({ ...parsed, id }, config, ctx);
  const body = prependHeadingRequires(
    cleanOldSopBody(block.lines.join("\n"), ctx.cleanCtx),
    parsed.headingRequires,
  );
  const candidate = {
    id,
    name: parsed.name,
    tier: "advanced",
    sphere: config.sphere,
    bookSlug,
    hasExplicitCitation: Boolean(parsed.sourceKey),
    tags: parsed.tags,
    body,
  };
  checkAdvancedIdCollisions(candidate, ctx);
  if (!ctx.talentsById.has(candidate.id)) {
    ctx.talentsById.set(candidate.id, candidate);
    ctx.bySphere[config.sphere].push(candidate);
  }
}

function processAdvancedSection(section, ctx) {
  const parsedTitle = parseOldSopHeading(section.rawTitle);
  const sectionTitle = parsedTitle.name || section.rawTitle.trim();
  const { blocks } = splitH4SubBlocks(section.lines, 4);

  if (ALLOWED_SKIPPED_ADVANCED_SECTIONS.has(sectionTitle.toLowerCase())) {
    if (blocks.length > 0) {
      ctx.unexpectedSections.push(sectionTitle);
      ctx.flagged.push(
        `Allowed skipped advanced section "${sectionTitle}" unexpectedly contained ${blocks.length} H4 entries`,
      );
    } else {
      ctx.skippedSections.push(sectionTitle);
    }
    return;
  }

  const sphereId = resolveAdvancedSectionSphere(sectionTitle);
  if (!sphereId || blocks.length === 0) {
    ctx.unexpectedSections.push(sectionTitle);
    ctx.flagged.push(
      `Unexpected advanced talents section "${sectionTitle}" (sphere=${sphereId ?? "unknown"}, entries=${blocks.length})`,
    );
    return;
  }

  const config = OLD_SPHERE_CONFIGS[sphereId];
  ctx.bySphere[sphereId] = ctx.bySphere[sphereId] ?? [];
  for (const block of blocks) {
    collectAdvancedTalentBlock(block, sectionTitle, config, ctx);
  }
}

export function parseOldSopAdvancedTalents(rawText, options = {}) {
  const unmappedLinks = /** @type {Set<string>} */ (new Set());
  const cleanCtx = {
    linkResolver:
      options.linkResolver ??
      buildRepoLinkResolver(options.linkContentDir ?? DEFAULT_CONTENT_DIR),
    unmappedLinks,
  };
  const preprocessed = preprocessOldSopSource(rawText);
  const { sections } = splitTopLevelSections(preprocessed, {});
  const ctx = {
    contentDir: options.contentDir ?? null,
    existingIds: scanExistingPowerTalentIds(options.contentDir),
    cleanCtx,
    talentsById: /** @type {Map<string, ParsedOldSopTalent>} */ (new Map()),
    bySphere: /** @type {Record<string, ParsedOldSopTalent[]>} */ ({}),
    skippedSections: /** @type {string[]} */ ([]),
    unexpectedSections: /** @type {string[]} */ ([]),
    citationConflicts: /** @type {string[]} */ ([]),
    unknownSourceKeys: /** @type {string[]} */ ([]),
    unknownTags: /** @type {string[]} */ ([]),
    idCollisions: /** @type {string[]} */ ([]),
    flagged: /** @type {string[]} */ ([]),
  };

  for (const section of sections) {
    processAdvancedSection(section, ctx);
  }

  return {
    talents: [...ctx.talentsById.values()],
    bySphere: ctx.bySphere,
    skippedSections: ctx.skippedSections,
    unexpectedSections: ctx.unexpectedSections,
    citationConflicts: ctx.citationConflicts,
    unknownSourceKeys: ctx.unknownSourceKeys,
    unknownTags: ctx.unknownTags,
    idCollisions: ctx.idCollisions,
    unmappedLinks: [...unmappedLinks].sort(),
    flagged: ctx.flagged,
  };
}

// ─── Stage 5: Markdown + YAML rendering ──────────────────────────────────────

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

function renderCategoryYaml(cat) {
  const lines = [`      - label: ${yamlQuote(cat.label)}`];
  if (cat.tiers) lines.push(`        tiers: ${fmArray(cat.tiers)}`);
  if (cat.tags) lines.push(`        tags: ${fmArray(cat.tags)}`);
  if (cat.excludeTags) {
    lines.push(`        excludeTags: ${fmArray(cat.excludeTags)}`);
  }
  return lines.join("\n");
}

function renderSectionDefinitionsYaml(sectionDefinitions) {
  const lines = ["sectionDefinitions:"];
  for (const sec of sectionDefinitions) {
    lines.push(`  - label: ${yamlQuote(sec.label)}`);
    lines.push("    categories:");
    for (const cat of sec.categories) {
      lines.push(renderCategoryYaml(cat));
    }
  }
  return lines.join("\n");
}

export function renderSphereMarkdown(sphereEntry) {
  const fmLines = [
    "---",
    `id: ${yamlQuote(sphereEntry.id)}`,
    `name: ${yamlQuote(sphereEntry.name)}`,
    `icon: ${sphereEntry.icon}`,
  ];
  if (sphereEntry.description) {
    fmLines.push(`description: ${yamlQuote(sphereEntry.description)}`);
  }
  fmLines.push("tags: []");
  fmLines.push(renderSectionDefinitionsYaml(sphereEntry.sectionDefinitions));
  fmLines.push("---");
  return `${fmLines.join("\n")}\n\n${sphereEntry.body}\n`;
}

export function renderTalentMarkdown(talent) {
  const fmLines = [
    "---",
    `id: ${yamlQuote(talent.id)}`,
    `name: ${yamlQuote(talent.name)}`,
    `tier: ${talent.tier}`,
  ];
  if (MIXED_EDITION_BOOKS.has(talent.bookSlug)) {
    fmLines.push('edition: "original"');
  }
  fmLines.push(`tags: ${fmArray(talent.tags)}`);
  fmLines.push("---");
  return `${fmLines.join("\n")}\n\n${talent.body}\n`;
}

// ─── Stage 6: Safe file writer ───────────────────────────────────────────────

function buildOutputPlan(parsed, contentDir) {
  const plan = [];
  const sphere = parsed.sphereEntry;
  plan.push({
    bookSlug: sphere.bookSlug,
    filePath: path.join(
      contentDir,
      sphere.bookSlug,
      "power",
      "spheres",
      sphere.id,
      `${sphere.id}.md`,
    ),
    content: renderSphereMarkdown(sphere),
  });

  for (const talent of [
    ...parsed.baseTalents,
    ...parsed.basicTalents,
    ...(parsed.advancedTalents ?? []),
  ]) {
    plan.push({
      bookSlug: talent.bookSlug,
      filePath: buildTalentFilePath(contentDir, talent),
      content: renderTalentMarkdown(talent),
    });
  }
  return plan;
}

function buildAdvancedOutputPlan(parsed, contentDir) {
  return parsed.talents.map((talent) => ({
    bookSlug: talent.bookSlug,
    sphere: talent.sphere,
    filePath: buildTalentFilePath(contentDir, talent),
    content: renderTalentMarkdown(talent),
  }));
}

function writePlan(plan, mode) {
  let written = 0;
  let skipped = 0;
  for (const item of plan) {
    if (item.bookSlug === "ultimate-spheres-of-power") {
      throw new Error(
        `Refusing to write to live Ultimate book: ${item.filePath}`,
      );
    }
    if (mode === "dry-run") {
      written += 1;
      continue;
    }
    if (fs.existsSync(item.filePath) && mode !== "force") {
      skipped += 1;
      continue;
    }
    fs.mkdirSync(path.dirname(item.filePath), { recursive: true });
    fs.writeFileSync(item.filePath, item.content, "utf8");
    written += 1;
  }
  return { written, skipped };
}

const MODE_FLAGS = {
  "--write": "write",
  "--force": "force",
  "--dry-run": "dry-run",
};

function applyCliArg(arg, nextVal, opts) {
  if (MODE_FLAGS[arg]) {
    opts.mode = MODE_FLAGS[arg];
    return 0;
  }
  if (arg === "--advanced") {
    opts.advanced = true;
    return 0;
  }
  if (arg === "--archive") {
    opts.archiveDir = nextVal;
    return 1;
  }
  if (arg === "--out") {
    opts.contentDir = nextVal;
    return 1;
  }
  if (arg === "--sphere") {
    opts.spheres.push(nextVal);
    return 1;
  }
  if (!arg.startsWith("-")) opts.spheres.push(arg);
  return 0;
}

function parseCliArgs(argv) {
  const opts = {
    advanced: false,
    spheres: [],
    archiveDir: DEFAULT_ARCHIVE_DIR,
    contentDir: DEFAULT_CONTENT_DIR,
    mode: "dry-run",
  };
  for (let i = 0; i < argv.length; i += 1) {
    i += applyCliArg(argv[i], argv[i + 1], opts);
  }
  if (
    !opts.advanced &&
    (opts.spheres.length === 0 || opts.spheres.includes("all"))
  ) {
    opts.spheres = Object.keys(OLD_SPHERE_CONFIGS);
  }
  return opts;
}

function countByField(items, field) {
  const counts = {};
  for (const item of items) {
    counts[item[field]] = (counts[item[field]] ?? 0) + 1;
  }
  return counts;
}

function logDiagnostics(parsed) {
  if (parsed.skippedSections.length > 0) {
    console.log(`  SKIPPED SECTIONS: ${parsed.skippedSections.join(" | ")}`);
  }
  if (parsed.unmappedLinks.length > 0) {
    console.log(`  UNMAPPED LINKS: ${parsed.unmappedLinks.join(" | ")}`);
  }
  for (const note of parsed.flagged) console.warn(`  FLAG: ${note}`);
}

function logSphereReport(sphereId, parsed, plan, writeResult) {
  const byBook = countByField(plan, "bookSlug");
  const advCount = parsed.advancedTalents?.length ?? 0;
  console.log(
    `[${sphereId}] base=${parsed.baseTalents.length} basic=${parsed.basicTalents.length} advanced=${advCount} dedup=${parsed.deduplicated} totalFiles=${plan.length} written=${writeResult.written} skipped=${writeResult.skipped} books=${JSON.stringify(byBook)}`,
  );
  logDiagnostics(parsed);
}

function logAdvancedReport(parsed, plan, writeResult) {
  const byBook = countByField(plan, "bookSlug");
  const bySphere = countByField(plan, "sphere");
  console.log(
    `[advanced-talents] talents=${parsed.talents.length} totalFiles=${plan.length} written=${writeResult.written} skipped=${writeResult.skipped} spheres=${JSON.stringify(bySphere)} books=${JSON.stringify(byBook)}`,
  );
  logDiagnostics(parsed);
}

function hasBlockingIssues(parsed) {
  return (
    parsed.unexpectedSections.length > 0 ||
    parsed.citationConflicts.length > 0 ||
    parsed.unknownSourceKeys.length > 0 ||
    (parsed.unknownTags?.length ?? 0) > 0 ||
    (parsed.idCollisions?.length ?? 0) > 0
  );
}

function collectSphereRuns(opts) {
  const runs = [];
  for (const sphereId of opts.spheres) {
    const config = OLD_SPHERE_CONFIGS[sphereId];
    if (!config) {
      console.error(`Unknown Original SoP sphere: "${sphereId}"`);
      process.exit(1);
    }
    const sourcePath = path.join(opts.archiveDir, config.sourceFile);
    const raw = fs.readFileSync(sourcePath, "utf8");
    const parsed = parseOldSopSphere(raw, config, {
      contentDir: opts.contentDir,
    });
    runs.push({
      sphereId,
      parsed,
      plan: buildOutputPlan(parsed, opts.contentDir),
    });
  }
  return runs;
}

function collectAdvancedRun(opts) {
  const sourcePath = path.join(opts.archiveDir, OLD_ADVANCED_SOURCE_FILE);
  const raw = fs.readFileSync(sourcePath, "utf8");
  const parsed = parseOldSopAdvancedTalents(raw, {
    contentDir: opts.contentDir,
  });
  return { parsed, plan: buildAdvancedOutputPlan(parsed, opts.contentDir) };
}

function runAdvancedCli(opts) {
  const { parsed, plan } = collectAdvancedRun(opts);
  if (hasBlockingIssues(parsed)) {
    logAdvancedReport(parsed, plan, { written: 0, skipped: 0 });
    console.error(
      "Aborting before writing files: unexpected section(s), conflicting citation(s), unmapped source key(s), unknown tag(s), or ID collision(s) encountered.",
    );
    process.exit(1);
  }
  const writeResult = writePlan(plan, opts.mode);
  logAdvancedReport(parsed, plan, writeResult);
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.advanced) {
    runAdvancedCli(opts);
    return;
  }
  const runs = collectSphereRuns(opts);
  const blocked = runs.some((run) => hasBlockingIssues(run.parsed));

  if (blocked) {
    for (const run of runs) {
      logSphereReport(run.sphereId, run.parsed, run.plan, {
        written: 0,
        skipped: 0,
      });
    }
    console.error(
      "Aborting before writing files: unexpected skipped section(s), conflicting explicit citation(s), or unmapped source key(s) encountered.",
    );
    process.exit(1);
  }

  for (const run of runs) {
    const writeResult = writePlan(run.plan, opts.mode);
    logSphereReport(run.sphereId, run.parsed, run.plan, writeResult);
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
