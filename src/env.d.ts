/// <reference path="../.astro/types.d.ts" />

declare module "virtual:wiki-config/site" {
  export const wikiSiteConfig: import("./core/contracts/wikiConfig").WikiSiteConfig;
}

declare module "virtual:wiki-config/theme" {
  export const wikiThemeConfig: import("./core/contracts/wikiConfig").WikiThemeConfig;
}

declare module "virtual:wiki-config/covers" {
  export const coverImages: Record<
    string,
    () => Promise<{ default: import("astro").ImageMetadata }>
  >;
}
