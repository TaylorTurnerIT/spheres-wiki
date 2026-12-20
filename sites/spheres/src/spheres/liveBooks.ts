import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const _moduleDir = path.dirname(fileURLToPath(import.meta.url));
const CANDIDATE_CONTENT_DIRS = [
  path.resolve(_moduleDir, "../content"),
  path.resolve(process.cwd(), "sites/spheres/src/content"),
  path.resolve(process.cwd(), "src/content"),
];

function resolveDefaultContentDir(): string {
  return (
    CANDIDATE_CONTENT_DIRS.find((dir) => fs.existsSync(dir)) ??
    CANDIDATE_CONTENT_DIRS[0]
  );
}

function dirContainsMarkdown(dir: string): boolean {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (dirContainsMarkdown(path.join(dir, entry.name))) return true;
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      return true;
    }
  }
  return false;
}

/**
 * Discover every book slug under `contentDir` that has both `_book.yaml` and
 * at least one `.md` entry. Uses `node:fs` directly instead of Vite's
 * `import.meta.glob` so Vite/Rolldown never expands 19k+ `.md` paths into
 * dynamic imports or megabyte key maps during builds.
 */
export function discoverLiveBookSlugs(
  contentDir = resolveDefaultContentDir(),
): string[] {
  if (!fs.existsSync(contentDir)) return [];
  const slugs: string[] = [];
  for (const entry of fs.readdirSync(contentDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const bookDir = path.join(contentDir, entry.name);
    if (
      fs.existsSync(path.join(bookDir, "_book.yaml")) &&
      dirContainsMarkdown(bookDir)
    ) {
      slugs.push(entry.name);
    }
  }
  slugs.sort((a, b) => a.localeCompare(b));
  return slugs;
}
