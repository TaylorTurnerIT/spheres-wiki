// Astro integration + Vite plugin exposing `virtual:spheres/icons` so all
// medallion artwork in `packages/spheres/src/assets/spheres-icons/` is
// auto-discovered across workspace boundaries regardless of consumer Astro root.
import fs from "node:fs";
import path from "node:path";
import type { AstroIntegration } from "astro";

const VIRTUAL_SPHERES_ICONS_ID = "virtual:spheres/icons";
const RESOLVED_ICONS_ID = `\0${VIRTUAL_SPHERES_ICONS_ID}`;
const ICON_EXT_RE = /\.(?:webp|png)$/i;
const DEFAULT_ICONS_DIR = path.resolve(
  import.meta.dirname,
  "../assets/spheres-icons",
);

function toImportPath(filePath: string): string {
  return path.resolve(filePath).replaceAll("\\", "/");
}

function buildIconsModuleCode(iconsDir: string): string {
  const resolvedDir = path.resolve(iconsDir);
  if (!fs.existsSync(resolvedDir)) {
    return "export const sphereIconModules = {};\n";
  }
  const files = fs
    .readdirSync(resolvedDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && ICON_EXT_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const imports = files.map(
    (fileName, idx) =>
      `import icon_${idx} from ${JSON.stringify(toImportPath(path.join(resolvedDir, fileName)))};`,
  );
  const entries = files.map(
    (fileName, idx) => `  ${JSON.stringify(fileName)}: icon_${idx},`,
  );
  return `${imports.join("\n")}\nexport const sphereIconModules = {\n${entries.join("\n")}\n};\n`;
}

export function createSpheresAssetsVitePlugin(iconsDir = DEFAULT_ICONS_DIR) {
  return {
    name: "spheres-assets-virtual-icons",
    resolveId(id: string) {
      if (id === VIRTUAL_SPHERES_ICONS_ID) return RESOLVED_ICONS_ID;
      return null;
    },
    load(id: string) {
      if (id === RESOLVED_ICONS_ID) {
        return buildIconsModuleCode(iconsDir);
      }
      return null;
    },
  };
}

export function spheresAssetsIntegration(
  iconsDir = DEFAULT_ICONS_DIR,
): AstroIntegration {
  return {
    name: "@spheres-wiki/spheres:assets",
    hooks: {
      "astro:config:setup"({ updateConfig }) {
        updateConfig({
          vite: {
            plugins: [createSpheresAssetsVitePlugin(iconsDir)],
          },
        });
      },
    },
  };
}
