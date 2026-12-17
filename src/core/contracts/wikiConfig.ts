// Public WikiConfig contracts for @spheres-wiki/core.
// Split cleanly into a tiny client-safe theme contract (virtual:wiki-config/theme)
// and an SSR/SSG site contract (virtual:wiki-config/site) so global client bundles
// never pull full site descriptions or navigation trees.

/** @public Top-level navigation link descriptor. */
export interface WikiNavItem {
  readonly label: string;
  readonly href: string;
}

/** @public Getting-started guide card descriptor for a game system. */
export interface WikiSystemGuide {
  readonly title: string;
  readonly sidebarLabel?: string;
  readonly desc: string;
  readonly href: string;
  /** Optional alternate-edition route when a site supports multiple editions. */
  readonly originalHref?: string;
}

export interface WikiSystemConfig {
  readonly label: string;
  readonly shortLabel: string;
  readonly sidebarLabel?: string;
  readonly color: string;
  readonly darkColor: string;
  readonly route: string;
  readonly cssKey: string;
  readonly subtitle: string;
  readonly sphereLabel: string;
  readonly advancedTierLabel: string;
  readonly classLabel: string;
  readonly coreBook: string;
  readonly description: string;
  readonly introLinkText: string;
  readonly buildText: string;
  readonly buildHref: string;
  readonly guides: readonly WikiSystemGuide[];
  /** Whether classes under this system generate public routes and index rows. */
  readonly routableClasses?: boolean;
}

/** @public Per-accent OKLCH hue window for algorithmic theme synthesis. */
export interface WikiAccentHueWindow {
  readonly light: readonly [number, number];
  readonly dark: readonly [number, number];
  readonly target: number;
}

/** @public Per-system accent token definition for theme synthesis and swatches. */
export interface WikiSystemAccent {
  readonly id: string;
  readonly cssKey: string;
  readonly label: string;
  readonly cssVar: string;
  readonly linkedToken?: string;
  readonly hueWindow?: WikiAccentHueWindow;
}

/** @public Cross-subdomain partner wiki descriptor. */
export interface WikiNetworkSite {
  readonly id: string;
  readonly label: string;
  readonly origin: string;
  readonly accentColor: string;
}

/** @public Light or dark polarity of a theme preset or custom palette. */
export type WikiThemePolarity = "light" | "dark";

/** @public Per-role OKLCH hue override for a synthesized theme recipe. */
export interface WikiThemeRoleHueOverride {
  readonly min: number;
  readonly max: number;
  readonly target: number;
}

/** @public Declarative mood/constraint recipe for `synthesizeTheme()`. */
export interface WikiThemeRecipe {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly polarity: WikiThemePolarity;
  readonly surfaceHue: number;
  readonly surfaceChroma: number;
  readonly bgLightness: number;
  readonly brandHue: number;
  readonly minContrast: number;
  readonly roleHueOverrides?: Readonly<
    Record<string, WikiThemeRoleHueOverride>
  >;
}

/** @public Single built-in theme preset definition. */
export interface WikiThemeDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly polarity: WikiThemePolarity;
  readonly contrast?: "aa" | "aaa";
  readonly isDefault?: boolean;
  readonly heroVariant: string;
  readonly tokens: Readonly<Record<string, string>>;
}

export interface WikiThemeConfig {
  readonly storageKey: string;
  readonly customStorageKey: string;
  readonly defaultLightTheme: string;
  readonly defaultDarkTheme: string;
  readonly builderHref: string;
  /** Optional root domain (e.g. "spheres.wiki") for cross-subdomain UI cookie mirroring. */
  readonly sharedCookieDomain?: string;
  /** Optional storage key prefix for site-scoped client preferences. */
  readonly storagePrefix?: string;
  /** CSS variable backing primary CTA buttons (defaults to "--clr-cta"). */
  readonly ctaToken?: string;
  readonly tagRulesHueWindow?: WikiAccentHueWindow;
  readonly tokenKeys: readonly string[];
  readonly systemAccents: readonly WikiSystemAccent[];
  readonly themes: readonly WikiThemeDefinition[];
  readonly lightThemes: readonly WikiThemeDefinition[];
  readonly darkThemes: readonly WikiThemeDefinition[];
  readonly themeById: Readonly<Record<string, WikiThemeDefinition>>;
  readonly legacyAliases: Readonly<Record<string, string>>;
  readonly themeRecipes?: readonly WikiThemeRecipe[];
}

export interface WikiSiteConfig {
  readonly title: string;
  readonly origin: string;
  readonly defaultDescription: string;
  readonly searchPlaceholder: string;
  readonly headerNav: readonly WikiNavItem[];
  readonly systems: Readonly<Record<string, WikiSystemConfig>>;
  readonly defaultSystem: {
    readonly color: string;
    readonly darkColor: string;
    readonly cssKey: string;
  };
  readonly networkSites?: readonly WikiNetworkSite[];
  readonly networkLabel?: string;
  /** Required footer disclaimer (e.g. non-affiliation notice). */
  readonly footerDisclaimer: string;
  /** Canonical publisher ordering for OGL Section 15 grouping. */
  readonly publisherOrder?: readonly string[];
  /** Book slug -> alternate Section 15 title strings recognized in legal.md. */
  readonly legalTitleAliases?: Readonly<Record<string, readonly string[]>>;
  /** Base-game publishers excluded from storefront and publisher preference lists. */
  readonly excludedCorePublishers?: readonly string[];
  readonly affiliateId?: string;
  readonly ogImageAlt?: string;
}

export function defineWikiThemeConfig<T extends WikiThemeConfig>(config: T): T {
  return config;
}

export function defineWikiSiteConfig<T extends WikiSiteConfig>(config: T): T {
  return config;
}
