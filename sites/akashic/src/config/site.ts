import type { WikiSystemConfig } from "@spheres-wiki/core/contracts/wikiConfig";

export const SITE_TITLE = "Akashic Mysteries Wiki";
export const SITE_ORIGIN = "https://akashic.spheres.wiki";

export const HEADER_NAV = [
  { label: "Rules", href: "/rules/" },
  { label: "About", href: "/about/" },
  { label: "Legal & OGL", href: "/legal/" },
  { label: "Recent Changes", href: "/recent-changes/" },
] as const;

export interface ChakraSlotMeta {
  readonly id: string;
  readonly label: string;
  readonly tier: "low" | "middle" | "high" | "pinnacle" | "special" | "minor";
  readonly tierShort: string;
  readonly tierLabel: string;
  readonly isSpecial?: boolean;
  readonly region: string;
  readonly description: string;
}

export const CHAKRA_SLOTS: readonly ChakraSlotMeta[] = [
  {
    id: "hands",
    label: "Hands",
    tier: "low",
    tierShort: "L",
    tierLabel: "Low Chakra",
    region: "Left Palm",
    description:
      "Offensive, tactile, and weapon-shaping veils bound to the Hands chakra.",
  },
  {
    id: "feet",
    label: "Feet",
    tier: "low",
    tierShort: "L",
    tierLabel: "Low Chakra",
    region: "Foot / Ankle",
    description:
      "Mobility, positioning, and traversal veils bound to the Feet chakra.",
  },
  {
    id: "head",
    label: "Head",
    tier: "low",
    tierShort: "L",
    tierLabel: "Low Chakra",
    region: "Face / Temples",
    description:
      "Sensory, gaze, and protective helm veils bound to the Head chakra.",
  },
  {
    id: "wrists",
    label: "Wrists",
    tier: "middle",
    tierShort: "M",
    tierLabel: "Middle Chakra",
    region: "Left Forearm",
    description:
      "Martial prowess, deflection, and utility bracer veils bound to the Wrists chakra.",
  },
  {
    id: "shoulders",
    label: "Shoulders",
    tier: "middle",
    tierShort: "M",
    tierLabel: "Middle Chakra",
    region: "Right Shoulder",
    description: "Cloak, aura, and mantle veils bound to the Shoulders chakra.",
  },
  {
    id: "headband",
    label: "Headband",
    tier: "middle",
    tierShort: "M",
    tierLabel: "Middle Chakra",
    region: "Crown / Forehead",
    description:
      "Mental, divination, and telepathic veils bound to the Headband chakra.",
  },
  {
    id: "neck",
    label: "Neck",
    tier: "high",
    tierShort: "H",
    tierLabel: "High Chakra",
    region: "Throat",
    description:
      "Breath, voice, resistance, and talisman veils bound to the Neck chakra.",
  },
  {
    id: "belt",
    label: "Belt",
    tier: "high",
    tierShort: "H",
    tierLabel: "High Chakra",
    region: "Waist",
    description:
      "Endurance, resilience, and physical enhancement veils bound to the Belt chakra.",
  },
  {
    id: "chest",
    label: "Chest",
    tier: "high",
    tierShort: "H",
    tierLabel: "High Chakra",
    region: "Sternum / Chest",
    description:
      "Core vitality, armor, and heart-center veils bound to the Chest chakra.",
  },
  {
    id: "body",
    label: "Body",
    tier: "pinnacle",
    tierShort: "P",
    tierLabel: "Pinnacle Chakra",
    region: "Torso / Core",
    description:
      "Transformative full-form veils bound to the pinnacle Body chakra.",
  },
  {
    id: "ring",
    label: "Ring",
    tier: "special",
    tierShort: "S",
    tierLabel: "Special Chakra",
    region: "Right Finger",
    description:
      "Specialized Ring-slot veils unlocked by specific classes, feats, or features.",
  },
  {
    id: "blood",
    label: "Blood",
    tier: "special",
    tierShort: "S",
    tierLabel: "Special Chakra",
    region: "Heart / Vital Core",
    description:
      "Visceral Blood-slot veils woven directly into a creature's life force.",
  },
  {
    id: "storm",
    label: "Storm",
    tier: "special",
    tierShort: "Sp",
    tierLabel: "Expanded Slot",
    isSpecial: true,
    region: "Tempest Aura",
    description:
      "Weather and tempest veils shaped into the Stormbound's Storm slot.",
  },
  {
    id: "voice",
    label: "Voice",
    tier: "special",
    tierShort: "Sp",
    tierLabel: "Expanded Slot",
    isSpecial: true,
    region: "Vocal Resonance",
    description:
      "Resonant vocal and sonic veils shaped into the Voice chakra slot.",
  },
  {
    id: "interface",
    label: "Interface",
    tier: "special",
    tierShort: "Sp",
    tierLabel: "Expanded Slot",
    isSpecial: true,
    region: "CyberAkasha Link",
    description:
      "CyberAkasha and technomantic veils shaped into the Interface slot.",
  },
  {
    id: "minor",
    label: "Minor",
    tier: "minor",
    tierShort: "0",
    tierLabel: "Minor Veils",
    isSpecial: true,
    region: "Cantrip-Scale",
    description:
      "Cantrip-scale utility veils that expand everyday akashic versatility.",
  },
] as const;

interface PillarLink {
  readonly label: string;
  readonly href: string;
  readonly emphasized?: boolean;
}

interface HomePillarMeta {
  readonly systemId: string;
  readonly countLabel: string;
  readonly tagLabel: string;
  readonly tagIsRules?: boolean;
  readonly buttonLabel: string;
  readonly buttonHref: string;
  readonly links: readonly PillarLink[];
}

export const SYSTEMS: Readonly<Record<string, WikiSystemConfig>> = {
  veils: {
    label: "Veils & Chakras",
    shortLabel: "Veils",
    sidebarLabel: "Veils & Chakras",
    color: "#0c5870",
    darkColor: "#4dd4eb",
    route: "/veils/",
    cssKey: "veils",
    subtitle: "Shaped Essence & Chakra Binds",
    sphereLabel: "Chakra slot",
    advancedTierLabel: "Enhanced",
    classLabel: "Veil Lists",
    coreBook: "akashic-mysteries-core",
    description:
      "Browse veils by chakra slot, class list, or tradition—Standard, Trinity, Lunar, Brand, Storm, Dao, Minor, and Enhanced.",
    introLinkText: "Veilweaving Rules →",
    buildText: "Veilweaving Rules →",
    buildHref: "/rules/",
    guides: [
      {
        title: "Veilweaving Rules",
        desc: "Shaping veils, investing essence, capacity limits, and binding chakras.",
        href: "/rules/",
      },
      {
        title: "All Veils Catalog",
        desc: "Filterable catalog of veils by slot, class list, descriptor, and book.",
        href: "/veils/",
      },
    ],
  },
  classes: {
    routableClasses: true,
    label: "Classes & Paths",
    shortLabel: "Classes",
    sidebarLabel: "Classes & Paths",
    color: "#7c3f00",
    darkColor: "#f2b45e",
    route: "/classes/",
    cssKey: "classes",
    subtitle: "Veilweavers, Archetypes & Races",
    sphereLabel: "Class",
    advancedTierLabel: "Prestige",
    classLabel: "Veilweaving Classes",
    coreBook: "akashic-mysteries-core",
    description:
      "Base veilweaving classes, prestige classes, PF1e class archetypes, class options, races, and favored class bonuses.",
    introLinkText: "Browse Classes →",
    buildText: "Browse Classes →",
    buildHref: "/classes/",
    guides: [
      {
        title: "Base & Prestige Classes",
        desc: "Vizier, Daevic, Guru, Rajah, Zodiac, Eclipse, Nexus, Radiant, and more.",
        href: "/classes/",
      },
      {
        title: "Akashic Archetypes",
        desc: "Archetypes that weave essence and veils into PF1e classes.",
        href: "/archetypes/",
      },
    ],
  },
  astral: {
    label: "Astral & Titles",
    shortLabel: "Astral",
    sidebarLabel: "Astral & Titles",
    color: "#612a87",
    darkColor: "#caa0f7",
    route: "/astral/",
    cssKey: "astral",
    subtitle: "Constellations, Titles & Sets",
    sphereLabel: "Tradition",
    advancedTierLabel: "Cosmology",
    classLabel: "Astral Traditions",
    coreBook: "akashic-mysteries-core",
    description:
      "Zodiac Constellations, Rajah Title Veils, multi-piece Veil Sets, Cosmologies, and Akashic Kingdoms Investitures.",
    introLinkText: "Explore Astral Traditions →",
    buildText: "Explore Astral Traditions →",
    buildHref: "/astral/",
    guides: [
      {
        title: "Constellations & Titles",
        desc: "Zodiac constellations, Rajah title veils, veil sets, and investitures.",
        href: "/astral/",
      },
    ],
  },
  essence: {
    label: "Feats & Martial",
    shortLabel: "Feats",
    sidebarLabel: "Feats, Martial & Gear",
    color: "#145f36",
    darkColor: "#6ed69b",
    route: "/feats/",
    cssKey: "essence",
    subtitle: "Feats, Disciplines & Treasures",
    sphereLabel: "Option",
    advancedTierLabel: "Discipline",
    classLabel: "Essence Options",
    coreBook: "akashic-mysteries-core",
    description:
      "Essence-investable Akashic feats, traits, Radiant Dawn maneuvers, Akashic Treasures, weapons, and wondrous items.",
    introLinkText: "Browse Feats & Gear →",
    buildText: "Browse Feats & Gear →",
    buildHref: "/feats/",
    guides: [
      {
        title: "Akashic Feats & Gear",
        desc: "Essence feats, traits, Radiant Dawn maneuvers, and Akashic Treasures.",
        href: "/feats/",
      },
    ],
  },
};

export const HOME_PILLARS: readonly HomePillarMeta[] = [
  {
    systemId: "veils",
    countLabel: "16 Slots",
    tagLabel: "Chakra",
    buttonLabel: "All Veils",
    buttonHref: "/veils/",
    links: [
      { label: "Standard", href: "/veils/?kind=standard" },
      { label: "Trinity", href: "/veils/?kind=trinity" },
      { label: "Lunar", href: "/veils/?kind=lunar" },
      { label: "Brand", href: "/veils/?kind=brand" },
      { label: "Storm", href: "/veils/slot/storm/" },
      { label: "Dao", href: "/veils/?kind=dao" },
      { label: "Minor", href: "/veils/slot/minor/" },
      { label: "Enhanced", href: "/veils/?kind=enhanced" },
      { label: "Veilweaving Rules", href: "/rules/", emphasized: true },
    ],
  },
  {
    systemId: "classes",
    countLabel: "Base & PrC",
    tagLabel: "Veilweaver",
    buttonLabel: "All Classes",
    buttonHref: "/classes/",
    links: [
      { label: "Vizier", href: "/classes/#vizier" },
      { label: "Daevic", href: "/classes/#daevic" },
      { label: "Guru", href: "/classes/#guru" },
      { label: "Rajah", href: "/classes/#rajah" },
      { label: "Zodiac", href: "/classes/#zodiac" },
      { label: "Eclipse", href: "/classes/#eclipse" },
      { label: "Nexus", href: "/classes/#nexus" },
      { label: "Radiant", href: "/classes/#radiant" },
      { label: "Archetypes", href: "/archetypes/", emphasized: true },
      { label: "Prestige", href: "/classes/#prestige", emphasized: true },
      { label: "Races & FCBs", href: "/classes/#races", emphasized: true },
    ],
  },
  {
    systemId: "astral",
    countLabel: "Sets & Lore",
    tagLabel: "Title",
    buttonLabel: "Astral Hub",
    buttonHref: "/astral/",
    links: [
      {
        label: "Constellations",
        href: "/astral/#constellations",
        emphasized: true,
      },
      { label: "Title Veils", href: "/astral/#titles", emphasized: true },
      { label: "Veil Sets", href: "/astral/#sets", emphasized: true },
      {
        label: "Investitures",
        href: "/astral/#investitures",
        emphasized: true,
      },
      { label: "Cosmologies", href: "/astral/#cosmologies" },
    ],
  },
  {
    systemId: "essence",
    countLabel: "Options",
    tagLabel: "Su · Essence",
    tagIsRules: true,
    buttonLabel: "All Feats",
    buttonHref: "/feats/",
    links: [
      { label: "Akashic Feats", href: "/feats/#feats", emphasized: true },
      { label: "Traits", href: "/feats/#traits", emphasized: true },
      {
        label: "Radiant Dawn & Disciplines",
        href: "/feats/#disciplines",
        emphasized: true,
      },
      {
        label: "Akashic Treasures",
        href: "/feats/#treasures",
        emphasized: true,
      },
      { label: "Weapons & Items", href: "/feats/#items", emphasized: true },
    ],
  },
];

export const SPHERES_CROSSOVERS = [
  {
    title: "Spheres of Akasha",
    publisher: "Lost Spheres Publishing",
    entries: 120,
    href: "https://spheres.wiki/power/veilweaving/",
    note: "Veilweaving sphere, 42 talents, Sphereshaper, and Spheres-Akashic archetypes.",
  },
  {
    title: "Akashic Spheres: Unwoven Magic",
    publisher: "Studio M—",
    entries: 77,
    href: "https://spheres.wiki/champions/classes/raveler/",
    note: "Raveler class, 13 Ravel feats, class traits, and Champions crossovers.",
  },
] as const;

export const SYSTEM_DEFAULT = {
  color: "#243578",
  darkColor: "#98b5ff",
  cssKey: "",
} as const;
