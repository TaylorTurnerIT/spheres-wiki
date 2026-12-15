// Public WikiConfig contracts for @spheres-wiki/core.
// Split cleanly into a tiny client-safe theme contract (virtual:wiki-config/theme)
// and an SSR/SSG site contract (virtual:wiki-config/site) so global client bundles
// never pull full site descriptions or navigation trees.

export interface WikiNavItem {
  readonly label: string;
  readonly href: string;
}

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

export interface WikiSystemAccent {
  readonly id: string;
  readonly cssKey: string;
  readonly label: string;
  readonly cssVar: string;
  readonly linkedToken?: string;
}

export interface WikiNetworkSite {
  readonly id: string;
  readonly label: string;
  readonly origin: string;
  readonly accentColor: string;
}

export interface WikiThemeConfig {
  readonly storageKey: string;
  readonly customStorageKey: string;
  readonly defaultLightTheme: string;
  readonly defaultDarkTheme: string;
  readonly builderHref: string;
  readonly tokenKeys: readonly string[];
  readonly systemAccents: readonly WikiSystemAccent[];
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
}

export function defineWikiThemeConfig<T extends WikiThemeConfig>(config: T): T {
  return config;
}

export function defineWikiSiteConfig<T extends WikiSiteConfig>(config: T): T {
  return config;
}
