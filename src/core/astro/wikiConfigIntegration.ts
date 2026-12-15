// Astro integration + Vite plugin registering split virtual config modules:
//   - virtual:wiki-config/theme (tiny, safe for client bundles + Base.astro head)
//   - virtual:wiki-config/site  (SSR/SSG site metadata, systems, and navigation)
//
// Backed by plain TypeScript config files on disk so Vitest and Node scripts can
// import the exact same configuration without depending on Astro's build graph.
import path from "node:path";
import type { AstroIntegration } from "astro";

const VIRTUAL_WIKI_SITE_ID = "virtual:wiki-config/site";
const VIRTUAL_WIKI_THEME_ID = "virtual:wiki-config/theme";

const RESOLVED_SITE_ID = `\0${VIRTUAL_WIKI_SITE_ID}`;
const RESOLVED_THEME_ID = `\0${VIRTUAL_WIKI_THEME_ID}`;

export interface WikiConfigPluginOptions {
  /** Absolute path to the site's TS module exporting `wikiSiteConfig`. */
  siteConfigPath: string;
  /** Absolute path to the site's TS module exporting `wikiThemeConfig`. */
  themeConfigPath: string;
}

function toImportPath(filePath: string): string {
  return path.resolve(filePath).replaceAll("\\", "/");
}

export function createWikiConfigVitePlugin(options: WikiConfigPluginOptions) {
  const siteImport = JSON.stringify(toImportPath(options.siteConfigPath));
  const themeImport = JSON.stringify(toImportPath(options.themeConfigPath));

  return {
    name: "spheres-wiki-virtual-config",
    resolveId(id: string) {
      if (id === VIRTUAL_WIKI_SITE_ID) return RESOLVED_SITE_ID;
      if (id === VIRTUAL_WIKI_THEME_ID) return RESOLVED_THEME_ID;
      return null;
    },
    load(id: string) {
      if (id === RESOLVED_SITE_ID) {
        return `export { wikiSiteConfig } from ${siteImport};\n`;
      }
      if (id === RESOLVED_THEME_ID) {
        return `export { wikiThemeConfig } from ${themeImport};\n`;
      }
      return null;
    },
  };
}

export function wikiConfigIntegration(
  options: WikiConfigPluginOptions,
): AstroIntegration {
  return {
    name: "@spheres-wiki/core:wiki-config",
    hooks: {
      "astro:config:setup"({ updateConfig }) {
        updateConfig({
          vite: {
            plugins: [createWikiConfigVitePlugin(options)],
          },
        });
      },
    },
  };
}
