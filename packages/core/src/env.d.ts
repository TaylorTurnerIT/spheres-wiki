/// <reference types="astro/client" />

declare module "virtual:wiki-config/site" {
  export const wikiSiteConfig: import("./contracts/wikiConfig").WikiSiteConfig;
}

declare module "virtual:wiki-config/theme" {
  export const wikiThemeConfig: import("./contracts/wikiConfig").WikiThemeConfig;
}

declare module "virtual:wiki-config/covers" {
  export const coverImages: Record<
    string,
    () => Promise<{ default: import("astro").ImageMetadata }>
  >;
}
