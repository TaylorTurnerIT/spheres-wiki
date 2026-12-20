// Astro integration + Vite plugin registering split virtual config modules:
//   - virtual:wiki-config/theme  (tiny, safe for client bundles + Base.astro head)
//   - virtual:wiki-config/site   (SSR/SSG site metadata, systems, and navigation)
//   - virtual:wiki-config/covers (SSR/SSG lazy cover asset map from site coversDir)
//
// Backed by plain TypeScript config files on disk so Vitest and Node scripts can
// import the exact same configuration without depending on Astro's build graph.
import fs from "node:fs";
import path from "node:path";
import type { AstroIntegration } from "astro";

const VIRTUAL_WIKI_SITE_ID = "virtual:wiki-config/site";
const VIRTUAL_WIKI_THEME_ID = "virtual:wiki-config/theme";
const VIRTUAL_WIKI_COVERS_ID = "virtual:wiki-config/covers";

const RESOLVED_SITE_ID = `\0${VIRTUAL_WIKI_SITE_ID}`;
const RESOLVED_THEME_ID = `\0${VIRTUAL_WIKI_THEME_ID}`;
const RESOLVED_COVERS_ID = `\0${VIRTUAL_WIKI_COVERS_ID}`;

const COVER_IMAGE_EXT_RE = /\.(?:jpeg|jpg|png|gif|webp)$/i;

interface WikiConfigPluginOptions {
  /** Absolute path to the site's TS module exporting `wikiSiteConfig`. */
  siteConfigPath: string;
  /** Absolute path to the site's TS module exporting `wikiThemeConfig`. */
  themeConfigPath: string;
  /** Optional absolute path to the site's book cover images directory. */
  coversDir?: string;
}

function toImportPath(filePath: string): string {
  return path.resolve(filePath).replaceAll("\\", "/");
}

function buildCoversModuleCode(coversDir?: string): string {
  if (!coversDir) return "export const coverImages = {};\n";
  const resolvedDir = path.resolve(coversDir);
  if (!fs.existsSync(resolvedDir)) {
    return "export const coverImages = {};\n";
  }
  const files = fs
    .readdirSync(resolvedDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && COVER_IMAGE_EXT_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
  const entries = files.map((fileName) => {
    const absPath = toImportPath(path.join(resolvedDir, fileName));
    return `  ${JSON.stringify(fileName)}: () => import(${JSON.stringify(absPath)}),`;
  });
  return `export const coverImages = {\n${entries.join("\n")}\n};\n`;
}

export function createWikiConfigVitePlugin(options: WikiConfigPluginOptions) {
  const siteImport = JSON.stringify(toImportPath(options.siteConfigPath));
  const themeImport = JSON.stringify(toImportPath(options.themeConfigPath));

  return {
    name: "spheres-wiki-virtual-config",
    resolveId(id: string) {
      if (id === VIRTUAL_WIKI_SITE_ID) return RESOLVED_SITE_ID;
      if (id === VIRTUAL_WIKI_THEME_ID) return RESOLVED_THEME_ID;
      if (id === VIRTUAL_WIKI_COVERS_ID) return RESOLVED_COVERS_ID;
      return null;
    },
    load(id: string) {
      if (id === RESOLVED_SITE_ID) {
        return `export { wikiSiteConfig } from ${siteImport};\n`;
      }
      if (id === RESOLVED_THEME_ID) {
        return `export { wikiThemeConfig, wikiThemeRecipes } from ${themeImport};\n`;
      }
      if (id === RESOLVED_COVERS_ID) {
        return buildCoversModuleCode(options.coversDir);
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
