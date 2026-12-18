import { LATEST_ANNOUNCEMENT } from "../data/changelog";

export const SITE_TITLE = "Spheres Wiki";
export const SITE_ORIGIN = "https://spheres.wiki";

export const HEADER_NAV = [
  { label: "About", href: "/about/" },
  { label: "Legal & OGL", href: "/legal/" },
  { label: "Recent Changes", href: "/recent-changes/" },
] as const;

type SystemGuide = {
  title: string;
  sidebarLabel?: string;
  desc: string;
  href: string;
  /** Original-edition route of a guide that exists in both Power editions */
  originalHref?: string;
};

export type SystemConfig = {
  label: string;
  shortLabel: string;
  sidebarLabel?: string;
  color: string;
  darkColor: string;
  route: string;
  cssKey: string;
  subtitle: string;
  sphereLabel: string;
  advancedTierLabel: string;
  classLabel: string;
  coreBook: string;
  description: string;
  introLinkText: string;
  buildText: string;
  buildHref: string;
  guides: readonly SystemGuide[];
  /** Whether classes under this system generate public routes and index rows. */
  routableClasses?: boolean;
};

export const SYSTEMS: Record<string, SystemConfig> = {
  power: {
    routableClasses: true,
    label: "Spheres of Power",
    shortLabel: "Power",
    color: "#174B93",
    darkColor: "#0D2850",
    route: "/power/",
    cssKey: "power",
    subtitle: "Magic Spheres",
    sphereLabel: "Magic sphere",
    advancedTierLabel: "Advanced",
    classLabel: "Spherecaster Classes",
    coreBook: "ultimate-spheres-of-power",
    description:
      "The magic system. Build custom spellcasters by combining magical spheres — flexible talents over spell slots.",
    introLinkText: "Using Spheres of Power →",
    buildText: "Using Spheres of Power →",
    buildHref: "/power/using-spheres-of-power/",
    guides: [
      {
        title: "Using Spheres of Power",
        desc: "Fundamental rules for casting, spell points, and caster levels.",
        href: "/power/using-spheres-of-power/",
        originalHref: "/power/articles/using-spheres-of-power-sop/",
      },
      {
        title: "How to Build a Spherecaster",
        desc: "A step-by-step guide to creating your first magical character.",
        href: "/power/how-to-build-spherecaster/",
        originalHref: "/power/articles/how-to-build-spherecaster-sop/",
      },
      {
        title: "Casting Traditions",
        desc: "Rules for defining how your character uses magic.",
        href: "/power/casting-traditions/",
        originalHref: "/power/articles/casting-traditions-sop/",
      },
    ],
  },
  might: {
    routableClasses: true,
    label: "Spheres of Might",
    shortLabel: "Might",
    color: "#8f2d00",
    darkColor: "#3D1200",
    route: "/might/",
    cssKey: "might",
    subtitle: "Combat Spheres",
    sphereLabel: "Combat sphere",
    advancedTierLabel: "Legendary",
    classLabel: "Practitioner Classes",
    coreBook: "spheres-of-might",
    description:
      "For martial characters. Craft fighters, archers, brawlers, and commanders from talents instead of rigid feat trees.",
    introLinkText: "Using Spheres of Might →",
    buildText: "Using Spheres of Might →",
    buildHref: "/might/articles/using-spheres-of-might/",
    guides: [
      {
        title: "Using Spheres of Might",
        desc: "Core rules for combat talents, martial focus, attack actions, and practitioner save DCs.",
        href: "/might/articles/using-spheres-of-might/",
      },
      {
        title: "How to Build a Practitioner",
        desc: "A step-by-step guide to creating your first martial character.",
        href: "/might/articles/how-to-build-a-practitioner/",
      },
      {
        title: "Martial Traditions",
        desc: "Tradition rules for martial training and starting talents.",
        href: "/might/articles/martial-traditions/",
      },
    ],
  },
  guile: {
    routableClasses: true,
    label: "Spheres of Guile",
    shortLabel: "Guile",
    color: "#5A2D96",
    darkColor: "#180B2E",
    route: "/guile/",
    cssKey: "guile",
    subtitle: "Skill Spheres",
    sphereLabel: "Skill sphere",
    advancedTierLabel: "Exceptional",
    classLabel: "Operative Classes",
    coreBook: "spheres-of-guile",
    description:
      "The skills system. Run organizations, craft masterworks, infiltrate networks — with real mechanical weight.",
    introLinkText: "Using Spheres of Guile →",
    buildText: "Using Spheres of Guile →",
    buildHref: "/guile/articles/using-spheres-of-guile/",
    guides: [
      {
        title: "Using Spheres of Guile",
        desc: "Core rules for skill spheres, skill expertise, utility talents, associated skills, and operative DCs.",
        href: "/guile/articles/using-spheres-of-guile/",
      },
      {
        title: "How to Build an Operative",
        desc: "A step-by-step guide to creating your first skill-based character.",
        href: "/guile/articles/how-to-build-an-operative/",
      },
      {
        title: "Trade Traditions",
        desc: "Tradition rules for skill training, trade ranks, and professional focus.",
        href: "/guile/articles/trade-traditions/",
      },
    ],
  },
  champions: {
    routableClasses: true,
    label: "Champions of the Spheres",
    shortLabel: "Champions",
    sidebarLabel: "Champions",
    color: "#165A1C",
    darkColor: "#091E0C",
    route: "/champions/",
    cssKey: "champ",
    subtitle: "Multi-system",
    sphereLabel: "Champion sphere",
    advancedTierLabel: "Advanced",
    classLabel: "Champion Classes",
    coreBook: "champions-of-the-spheres",
    description:
      "Blend magic and martial together. Bridge both systems for characters who fight and cast in equal measure.",
    introLinkText: "Using Champions →",
    buildText: "Using Champions of the Spheres →",
    buildHref: "/champions/articles/using-champions-of-the-spheres/",
    guides: [
      {
        title: "Using Champions of the Spheres",
        sidebarLabel: "Using Champions",
        desc: "Core rules for Blended Training, champion classes, champion feats, and combining Power and Might.",
        href: "/champions/articles/using-champions-of-the-spheres/",
      },
      {
        title: "How to Build a Champion",
        desc: "A step-by-step guide to creating your first hybrid character.",
        href: "/champions/articles/how-to-build-a-champion/",
      },
      {
        title: "Unified Traditions",
        desc: "Tradition rules for characters blending magic and martial training.",
        href: "/champions/articles/unified-traditions/",
      },
    ],
  },
};

export const SYSTEM_DEFAULT = {
  color: "#535048",
  darkColor: "#3E3830",
  cssKey: "",
} as const;

/**
 * Shown as a banner at the top of the home page. Derived from `src/data/changelog.ts`
 * so the announcement and `/recent-changes/` stay synchronized (#49).
 */
export const ANNOUNCEMENT: string | null = LATEST_ANNOUNCEMENT;
