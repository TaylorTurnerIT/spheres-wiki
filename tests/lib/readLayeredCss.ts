import { readFileSync } from "node:fs";
import path from "node:path";

const STYLES_INDEX_PATH = path.resolve(process.cwd(), "src/styles/index.css");

/**
 * Read `src/styles/index.css` and inline all `@import`ed layer files in exact
 * cascade order for CSS contract tests.
 */
export function readLayeredCss(): string {
  const indexDir = path.dirname(STYLES_INDEX_PATH);
  const indexSrc = readFileSync(STYLES_INDEX_PATH, "utf8");
  const chunks: string[] = [];
  for (const match of indexSrc.matchAll(/@import\s+["']([^"']+)["']\s*;/g)) {
    const target = path.resolve(indexDir, match[1]);
    chunks.push(readFileSync(target, "utf8"));
  }
  return chunks.join("\n");
}
