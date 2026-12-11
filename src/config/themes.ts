// Single source of truth for Spheres Wiki built-in color themes and storage keys.
// Every token record here matches its corresponding block in src/styles/global.css
// (enforced by tests/lib/designTokens.test.ts).

import type { ThemePolarity } from "@/lib/themeSynth";

export const THEME_STORAGE_KEY = "spheres-wiki-theme";
export const CUSTOM_THEME_STORAGE_KEY = "spheres-wiki-custom-theme";
export const DEFAULT_LIGHT_THEME = "light";
export const DEFAULT_DARK_THEME = "dark-night";

export const THEME_TOKEN_KEYS = [
  "--clr-bg",
  "--clr-surface",
  "--clr-border",
  "--clr-text",
  "--clr-muted",
  "--clr-brand",
  "--clr-power",
  "--clr-might",
  "--clr-guile",
  "--clr-champ",
  "--clr-active",
  "--clr-cta",
  "--clr-tag-rules",
] as const;

export type ThemeTokenKey = (typeof THEME_TOKEN_KEYS)[number];
export type ThemeTokenRecord = Record<ThemeTokenKey, string>;
export type HeroVariant = "light" | "night" | "parchment";

export type BuiltInThemeId =
  | "light"
  | "light-vellum"
  | "light-sage"
  | "light-slate"
  | "light-linen"
  | "light-lavender"
  | "light-moss"
  | "light-rose"
  | "light-high-contrast"
  | "light-aon"
  | "dark-night"
  | "dark-night-glacier"
  | "dark-night-d"
  | "dark-parchment"
  | "dark-smoked-umber"
  | "dark-mahogany"
  | "dark-vellum-slate"
  | "dark-obsidian"
  | "dark-forest"
  | "dark-plum"
  | "dark-high-contrast"
  | "dark-aon"
  | "dark-orc";

export interface ThemeDefinition {
  readonly id: BuiltInThemeId;
  readonly label: string;
  readonly description: string;
  readonly polarity: ThemePolarity;
  readonly isDefault?: boolean;
  readonly heroVariant: HeroVariant;
  readonly tokens: Readonly<ThemeTokenRecord>;
}

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: "light",
    label: "Light",
    description: "Classic warm stone parchment with crimson brand ink.",
    polarity: "light",
    isDefault: true,
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#e3ddd6",
      "--clr-surface": "#ede8df",
      "--clr-border": "#c0b9b0",
      "--clr-text": "#1c1c1c",
      "--clr-muted": "#5c524d",
      "--clr-brand": "#990000",
      "--clr-power": "#174b93",
      "--clr-might": "#8f2d00",
      "--clr-guile": "#5a2d96",
      "--clr-champ": "#165a1c",
      "--clr-active": "#990000",
      "--clr-cta": "#2c8738",
      "--clr-tag-rules": "#8c1d40",
    },
  },
  {
    id: "light-vellum",
    label: "Ivory Vellum",
    description: "Warm archival ivory paper with deep garnet brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#e5dfd6",
      "--clr-surface": "#f1ebe1",
      "--clr-border": "#c4bdb2",
      "--clr-text": "#1b1814",
      "--clr-muted": "#59554e",
      "--clr-brand": "#7d0419",
      "--clr-power": "#0c559e",
      "--clr-might": "#844007",
      "--clr-guile": "#643d7f",
      "--clr-champ": "#04613b",
      "--clr-active": "#7d0419",
      "--clr-cta": "#04613b",
      "--clr-tag-rules": "#6e0d42",
    },
  },
  {
    id: "light-sage",
    label: "Botanical Folio",
    description: "Muted sage-stone low-glare daylight paper.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#d7dfd7",
      "--clr-surface": "#e2ebe2",
      "--clr-border": "#b4beb4",
      "--clr-text": "#000100",
      "--clr-muted": "#2a2f2a",
      "--clr-brand": "#07494c",
      "--clr-power": "#0c559e",
      "--clr-might": "#903208",
      "--clr-guile": "#6d377d",
      "--clr-champ": "#106221",
      "--clr-active": "#07494c",
      "--clr-cta": "#106221",
      "--clr-tag-rules": "#67212d",
    },
  },
  {
    id: "light-slate",
    label: "Glacier Ledger",
    description:
      "Cool blue-slate archival paper with deep sapphire-indigo brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#dbe4ed",
      "--clr-surface": "#e6f0fa",
      "--clr-border": "#b7c3cd",
      "--clr-text": "#1b2024",
      "--clr-muted": "#545c63",
      "--clr-brand": "#1a2c95",
      "--clr-power": "#085b87",
      "--clr-might": "#844007",
      "--clr-guile": "#763c74",
      "--clr-champ": "#00672d",
      "--clr-active": "#1a2c95",
      "--clr-cta": "#00672d",
      "--clr-tag-rules": "#730927",
    },
  },
  {
    id: "light-linen",
    label: "Warm Linen",
    description: "Sun-bleached linen-sandstone paper with burnt-sienna brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#ede1d4",
      "--clr-surface": "#faecdf",
      "--clr-border": "#cdbeb0",
      "--clr-text": "#231e19",
      "--clr-muted": "#645a50",
      "--clr-brand": "#6b2005",
      "--clr-power": "#08598f",
      "--clr-might": "#7a4800",
      "--clr-guile": "#6f3f7d",
      "--clr-champ": "#046737",
      "--clr-active": "#6b2005",
      "--clr-cta": "#046737",
      "--clr-tag-rules": "#742e3f",
    },
  },
  {
    id: "light-lavender",
    label: "Arcane Folio",
    description: "Soft lavender-stone paper with rich imperial plum brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#e5e2ed",
      "--clr-surface": "#f1edfa",
      "--clr-border": "#c1bdcb",
      "--clr-text": "#201e24",
      "--clr-muted": "#5d5a63",
      "--clr-brand": "#671353",
      "--clr-power": "#0a5292",
      "--clr-might": "#774200",
      "--clr-guile": "#53407d",
      "--clr-champ": "#04613b",
      "--clr-active": "#671353",
      "--clr-cta": "#04613b",
      "--clr-tag-rules": "#9a1b39",
    },
  },
  {
    id: "light-moss",
    label: "Herbarium",
    description:
      "Warm sage-parchment daylight paper with deep emerald-forest brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#e3e5d4",
      "--clr-surface": "#eff1df",
      "--clr-border": "#c1c3b0",
      "--clr-text": "#1f2019",
      "--clr-muted": "#5c5d51",
      "--clr-brand": "#056641",
      "--clr-power": "#00558a",
      "--clr-might": "#803a05",
      "--clr-guile": "#6a3a78",
      "--clr-champ": "#425607",
      "--clr-active": "#056641",
      "--clr-cta": "#425607",
      "--clr-tag-rules": "#73092c",
    },
  },
  {
    id: "light-rose",
    label: "Wax & Vellum",
    description: "Dusty-rose parchment with deep burgundy-mulberry brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#efdede",
      "--clr-surface": "#fbeaea",
      "--clr-border": "#cfbcbc",
      "--clr-text": "#251d1d",
      "--clr-muted": "#645757",
      "--clr-brand": "#64223f",
      "--clr-power": "#08598f",
      "--clr-might": "#844007",
      "--clr-guile": "#6b4080",
      "--clr-champ": "#046737",
      "--clr-active": "#64223f",
      "--clr-cta": "#046737",
      "--clr-tag-rules": "#740c15",
    },
  },
  {
    id: "light-high-contrast",
    label: "High-Contrast Parchment",
    description:
      "Crisp off-white paper with ultramarine ink targeting WCAG AAA (>= 7.0:1).",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#ece9e4",
      "--clr-surface": "#f6f3ed",
      "--clr-border": "#ada9a3",
      "--clr-text": "#161512",
      "--clr-muted": "#4c4a46",
      "--clr-brand": "#100475",
      "--clr-power": "#053c59",
      "--clr-might": "#5f2108",
      "--clr-guile": "#4f1d4a",
      "--clr-champ": "#1a4216",
      "--clr-active": "#100475",
      "--clr-cta": "#1a4216",
      "--clr-tag-rules": "#38010e",
    },
  },
  {
    id: "light-aon",
    label: "Classic Reference",
    description:
      "Neutral alabaster reference sheet with classic ruby-crimson brand.",
    polarity: "light",
    heroVariant: "light",
    tokens: {
      "--clr-bg": "#e7e8e9",
      "--clr-surface": "#f2f3f5",
      "--clr-border": "#c2c3c5",
      "--clr-text": "#1f1f20",
      "--clr-muted": "#5d5e5e",
      "--clr-brand": "#7d0515",
      "--clr-power": "#08598f",
      "--clr-might": "#7b4704",
      "--clr-guile": "#6b4080",
      "--clr-champ": "#046737",
      "--clr-active": "#7d0515",
      "--clr-cta": "#046737",
      "--clr-tag-rules": "#6e0d42",
    },
  },
  {
    id: "dark-night",
    label: "Dark Night",
    description: "Cool midnight navy with luminous sky-blue brand.",
    polarity: "dark",
    isDefault: true,
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#131a2b",
      "--clr-surface": "#1e2942",
      "--clr-border": "#3a4a6e",
      "--clr-text": "#e6ecf8",
      "--clr-muted": "#aebbd8",
      "--clr-brand": "#8fb0ff",
      "--clr-power": "#7fb0f0",
      "--clr-might": "#f0934e",
      "--clr-guile": "#c09bf5",
      "--clr-champ": "#6fd27d",
      "--clr-active": "#8fb0ff",
      "--clr-cta": "#6fd27d",
      "--clr-tag-rules": "#f08ba0",
    },
  },
  {
    id: "dark-night-glacier",
    label: "Dark Night (Glacier)",
    description:
      "Dark Night navy with Glacier Cerulean (#62c9e8) Power accent.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#131a2b",
      "--clr-surface": "#1e2942",
      "--clr-border": "#3a4a6e",
      "--clr-text": "#e6ecf8",
      "--clr-muted": "#aebbd8",
      "--clr-brand": "#8fb0ff",
      "--clr-power": "#62c9e8",
      "--clr-might": "#f0934e",
      "--clr-guile": "#c09bf5",
      "--clr-champ": "#6fd27d",
      "--clr-active": "#8fb0ff",
      "--clr-cta": "#6fd27d",
      "--clr-tag-rules": "#f08ba0",
    },
  },
  {
    id: "dark-night-d",
    label: "Dark Night (Cyan D)",
    description:
      "Dark Night navy with high-separation Cyan D (#19dae3) Power accent.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#131a2b",
      "--clr-surface": "#1e2942",
      "--clr-border": "#3a4a6e",
      "--clr-text": "#e6ecf8",
      "--clr-muted": "#aebbd8",
      "--clr-brand": "#8fb0ff",
      "--clr-power": "#19dae3",
      "--clr-might": "#f0934e",
      "--clr-guile": "#c09bf5",
      "--clr-champ": "#6fd27d",
      "--clr-active": "#8fb0ff",
      "--clr-cta": "#6fd27d",
      "--clr-tag-rules": "#f08ba0",
    },
  },
  {
    id: "dark-parchment",
    label: "Aged Leather",
    description:
      "Rich dark espresso-leather parchment with warm gilt amber brand.",
    polarity: "dark",
    heroVariant: "parchment",
    tokens: {
      "--clr-bg": "#1f1410",
      "--clr-surface": "#2b1f1a",
      "--clr-border": "#53443d",
      "--clr-text": "#eee6dc",
      "--clr-muted": "#c1b3a9",
      "--clr-brand": "#f8b955",
      "--clr-power": "#5dbbff",
      "--clr-might": "#f58f6e",
      "--clr-guile": "#bf9adf",
      "--clr-champ": "#78c38e",
      "--clr-active": "#f8b955",
      "--clr-cta": "#78c38e",
      "--clr-tag-rules": "#ff8dac",
    },
  },
  {
    id: "dark-smoked-umber",
    label: "Smoked Umber",
    description: "Deep hearth-smoked umber with burnished gold brand.",
    polarity: "dark",
    heroVariant: "parchment",
    tokens: {
      "--clr-bg": "#1c1613",
      "--clr-surface": "#26201d",
      "--clr-border": "#4e443d",
      "--clr-text": "#eee6de",
      "--clr-muted": "#bfb3aa",
      "--clr-brand": "#eec265",
      "--clr-power": "#64bbff",
      "--clr-might": "#ef9164",
      "--clr-guile": "#c19ade",
      "--clr-champ": "#61c58a",
      "--clr-active": "#eec265",
      "--clr-cta": "#61c58a",
      "--clr-tag-rules": "#fd8aa0",
    },
  },
  {
    id: "dark-mahogany",
    label: "Mahogany & Wax Seal",
    description: "Warm dark mahogany binding with pale gold brand.",
    polarity: "dark",
    heroVariant: "parchment",
    tokens: {
      "--clr-bg": "#1e1312",
      "--clr-surface": "#2a1e1c",
      "--clr-border": "#52423f",
      "--clr-text": "#ede6e0",
      "--clr-muted": "#c1b2ac",
      "--clr-brand": "#f4d578",
      "--clr-power": "#68baff",
      "--clr-might": "#ed9260",
      "--clr-guile": "#c199de",
      "--clr-champ": "#71c988",
      "--clr-active": "#f4d578",
      "--clr-cta": "#71c988",
      "--clr-tag-rules": "#f98699",
    },
  },
  {
    id: "dark-vellum-slate",
    label: "Candlelit Vellum-Slate",
    description: "Warm charcoal slate lit by soft candlelight gold.",
    polarity: "dark",
    heroVariant: "parchment",
    tokens: {
      "--clr-bg": "#1a1715",
      "--clr-surface": "#25211e",
      "--clr-border": "#4a443f",
      "--clr-text": "#f2eae0",
      "--clr-muted": "#beb5ac",
      "--clr-brand": "#f0ce7c",
      "--clr-power": "#54b9ff",
      "--clr-might": "#f19059",
      "--clr-guile": "#c298e3",
      "--clr-champ": "#57c689",
      "--clr-active": "#f0ce7c",
      "--clr-cta": "#57c689",
      "--clr-tag-rules": "#ffa3af",
    },
  },
  {
    id: "dark-obsidian",
    label: "Obsidian & Brass",
    description: "Neutral charcoal dark slate with warm antique brass brand.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#13181d",
      "--clr-surface": "#1e2328",
      "--clr-border": "#3c4249",
      "--clr-text": "#dde2e6",
      "--clr-muted": "#a9afb5",
      "--clr-brand": "#e3b835",
      "--clr-power": "#35c8e4",
      "--clr-might": "#f79068",
      "--clr-guile": "#b0a7ff",
      "--clr-champ": "#76ca8a",
      "--clr-active": "#e3b835",
      "--clr-cta": "#76ca8a",
      "--clr-tag-rules": "#f89fbd",
    },
  },
  {
    id: "dark-forest",
    label: "Verdant Library",
    description: "Deep pine-slate study hall with warm honey-amber brand.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#0d1b14",
      "--clr-surface": "#17261f",
      "--clr-border": "#34473d",
      "--clr-text": "#d9e5de",
      "--clr-muted": "#a3b3aa",
      "--clr-brand": "#deac27",
      "--clr-power": "#35c8e4",
      "--clr-might": "#fc956d",
      "--clr-guile": "#b0a7ff",
      "--clr-champ": "#76ca8a",
      "--clr-active": "#deac27",
      "--clr-cta": "#76ca8a",
      "--clr-tag-rules": "#f89fbd",
    },
  },
  {
    id: "dark-plum",
    label: "Arcane Twilight",
    description:
      "Muted aubergine-indigo dark surface with celestial aqua-silver brand.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#191526",
      "--clr-surface": "#242133",
      "--clr-border": "#433f56",
      "--clr-text": "#e3e1f0",
      "--clr-muted": "#b0adc1",
      "--clr-brand": "#15d9d1",
      "--clr-power": "#6dbbfe",
      "--clr-might": "#eca15c",
      "--clr-guile": "#c5a0f4",
      "--clr-champ": "#8cc778",
      "--clr-active": "#15d9d1",
      "--clr-cta": "#8cc778",
      "--clr-tag-rules": "#fe849a",
    },
  },
  {
    id: "dark-high-contrast",
    label: "High-Contrast Ink",
    description:
      "Ultra-legible dark slate with bright gold brand targeting WCAG AAA (>= 7.0:1).",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#060b10",
      "--clr-surface": "#0f151b",
      "--clr-border": "#444c54",
      "--clr-text": "#e3e9ee",
      "--clr-muted": "#aeb6bc",
      "--clr-brand": "#f7d856",
      "--clr-power": "#51c9e8",
      "--clr-might": "#f99d70",
      "--clr-guile": "#b4acfc",
      "--clr-champ": "#79cd96",
      "--clr-active": "#f7d856",
      "--clr-cta": "#79cd96",
      "--clr-tag-rules": "#fcb2ca",
    },
  },
  {
    id: "dark-aon",
    label: "Archives of Nethys",
    description:
      "Classic AoNPRD neutral dark charcoal with luminous Nethys crimson-ruby brand.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#131517",
      "--clr-surface": "#1e2022",
      "--clr-border": "#3f4143",
      "--clr-text": "#e0e1e3",
      "--clr-muted": "#acaeb0",
      "--clr-brand": "#fa8180",
      "--clr-power": "#3bc7e9",
      "--clr-might": "#eca15c",
      "--clr-guile": "#b0a7ff",
      "--clr-champ": "#6fcb90",
      "--clr-active": "#fa8180",
      "--clr-cta": "#6fcb90",
      "--clr-tag-rules": "#f991d3",
    },
  },
  {
    id: "dark-orc",
    label: "Orchives",
    description:
      "Deep war-paint obsidian-green dark with vibrant Orc neon-lime brand.",
    polarity: "dark",
    heroVariant: "night",
    tokens: {
      "--clr-bg": "#070f06",
      "--clr-surface": "#111910",
      "--clr-border": "#313c30",
      "--clr-text": "#d9e1d8",
      "--clr-muted": "#a4afa3",
      "--clr-brand": "#bdc84a",
      "--clr-power": "#49c4f0",
      "--clr-might": "#f39c69",
      "--clr-guile": "#b0a7ff",
      "--clr-champ": "#58cda2",
      "--clr-active": "#bdc84a",
      "--clr-cta": "#58cda2",
      "--clr-tag-rules": "#f89fbd",
    },
  },
];

export const LIGHT_THEMES: readonly ThemeDefinition[] = THEMES.filter(
  (theme) => theme.polarity === "light",
);

export const DARK_THEMES: readonly ThemeDefinition[] = THEMES.filter(
  (theme) => theme.polarity === "dark",
);

export const THEME_BY_ID: Readonly<Record<string, ThemeDefinition>> =
  Object.fromEntries(THEMES.map((theme) => [theme.id, theme]));
