import { readFileSync } from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const STYLES_INDEX_PATH = path.resolve(
  REPO_ROOT,
  "sites/spheres/src/styles/index.css",
);
const PRINT_BUNDLE_PATH = path.resolve(
  REPO_ROOT,
  "sites/spheres/src/styles/print-bundle.css",
);
const CORE_PKG_PREFIX = "@spheres-wiki/core/";
const SPHERES_PKG_PREFIX = "@spheres-wiki/spheres/";

/**
 * Route- and feature-scoped stylesheets split out of `styles/index.css` so they
 * only ship on routes/components that use them. Included here in canonical
 * layer order so CSS contract tests audit the full design system.
 */
const SPLIT_COMPONENT_STYLES: readonly string[] = [
  "@spheres-wiki/core/styles/components/theme-picker-modal.css",
  "@spheres-wiki/core/styles/components/search-dropdown.css",
  "@spheres-wiki/core/styles/components/recent-jump-strip.css",
  "@spheres-wiki/core/styles/components/store-bar.css",
  "@spheres-wiki/core/styles/components/ref-cards.css",
  "./components/spheres-ref-cards.css",
  "@spheres-wiki/core/styles/components/entry-cards.css",
  "@spheres-wiki/core/styles/components/store-carousel.css",
  "@spheres-wiki/core/styles/components/store.css",
  "@spheres-wiki/core/styles/components/toc.css",
  "@spheres-wiki/core/styles/components/mobile-toc.css",
  "@spheres-wiki/core/styles/components/segmented-control.css",
  "@spheres-wiki/core/styles/components/system-index.css",
  "@spheres-wiki/spheres/styles/components/spheres-system-index.css",
  "./components/edition-switcher.css",
  "@spheres-wiki/spheres/styles/components/sphere-page.css",
  "@spheres-wiki/core/styles/tomSelect.css",
];

function resolveImportTarget(indexDir: string, spec: string): string {
  if (spec.startsWith(CORE_PKG_PREFIX)) {
    return path.resolve(
      REPO_ROOT,
      "packages/core/src",
      spec.slice(CORE_PKG_PREFIX.length),
    );
  }
  if (spec.startsWith(SPHERES_PKG_PREFIX)) {
    return path.resolve(
      REPO_ROOT,
      "packages/spheres/src",
      spec.slice(SPHERES_PKG_PREFIX.length),
    );
  }
  return path.resolve(indexDir, spec);
}

function readImportsFromEntry(entryPath: string): string[] {
  const entryDir = path.dirname(entryPath);
  const src = readFileSync(entryPath, "utf8");
  const chunks: string[] = [];
  for (const match of src.matchAll(/@import\s+["']([^"']+)["']\s*;/g)) {
    chunks.push(readFileSync(resolveImportTarget(entryDir, match[1]), "utf8"));
  }
  return chunks;
}

/**
 * Read `src/styles/index.css`, all route/component split stylesheets, and
 * `print-bundle.css` in canonical cascade order for CSS contract tests.
 */
export function readLayeredCss(): string {
  const indexDir = path.dirname(STYLES_INDEX_PATH);
  return [
    ...readImportsFromEntry(STYLES_INDEX_PATH),
    ...SPLIT_COMPONENT_STYLES.map((spec) =>
      readFileSync(resolveImportTarget(indexDir, spec), "utf8"),
    ),
    ...readImportsFromEntry(PRINT_BUNDLE_PATH),
  ].join("\n");
}
