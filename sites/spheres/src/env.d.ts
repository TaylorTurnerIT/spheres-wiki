/// <reference path="../.astro/types.d.ts" />
/// <reference path="../../../packages/core/src/env.d.ts" />
/// <reference path="../../../packages/spheres/src/env.d.ts" />

declare module "virtual:wiki-config/site" {
  export const wikiSiteConfig: import("@spheres-wiki/core/contracts/wikiConfig").WikiSiteConfig;
}

declare module "virtual:wiki-config/theme" {
  export const wikiThemeConfig: import("@spheres-wiki/core/contracts/wikiConfig").WikiThemeConfig;
}

declare module "virtual:wiki-config/covers" {
  export const coverImages: Record<
    string,
    () => Promise<{ default: import("astro").ImageMetadata }>
  >;
}
