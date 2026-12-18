import { readFileSync } from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const STYLES_INDEX_PATH = path.resolve(
  REPO_ROOT,
  "sites/spheres/src/styles/index.css",
);
const CORE_PKG_PREFIX = "@spheres-wiki/core/";
const SPHERES_PKG_PREFIX = "@spheres-wiki/spheres/";

/**
 * Read `src/styles/index.css` and inline all `@import`ed layer files in exact
 * cascade order for CSS contract tests.
 */
export function readLayeredCss(): string {
  const indexDir = path.dirname(STYLES_INDEX_PATH);
  const indexSrc = readFileSync(STYLES_INDEX_PATH, "utf8");
  const chunks: string[] = [];
  for (const match of indexSrc.matchAll(/@import\s+["']([^"']+)["']\s*;/g)) {
    const spec = match[1];
    const target = spec.startsWith(CORE_PKG_PREFIX)
      ? path.resolve(
          REPO_ROOT,
          "packages/core/src",
          spec.slice(CORE_PKG_PREFIX.length),
        )
      : spec.startsWith(SPHERES_PKG_PREFIX)
        ? path.resolve(
            REPO_ROOT,
            "packages/spheres/src",
            spec.slice(SPHERES_PKG_PREFIX.length),
          )
        : path.resolve(indexDir, spec);
    chunks.push(readFileSync(target, "utf8"));
  }
  return chunks.join("\n");
}
