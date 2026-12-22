// Measure cold-load ES module JS graph (entries + static imports) for a built HTML route.
import fs from "node:fs";
import path from "node:path";

const SCRIPT_SRC_RE = /<script\b[^>]*\bsrc=["']([^"']+\.js)["']/gi;
const STATIC_IMPORT_RE = /(?:\bimport|\bfrom)\s*["'](\.[^"']+\.js)["']/g;

function resolveModuleFile(distDir, resolvedDist, relUrl) {
  const cleanPath = relUrl.split(/[?#]/, 1)[0].replace(/^\/+/, "");
  const absPath = path.resolve(distDir, cleanPath);
  if (!absPath.startsWith(`${resolvedDist}${path.sep}`)) return null;
  if (!fs.existsSync(absPath)) return null;
  return absPath;
}

function walkStaticImports(relUrl, ctx) {
  if (ctx.visited.has(relUrl)) return;
  const absPath = resolveModuleFile(ctx.distDir, ctx.resolvedDist, relUrl);
  if (!absPath) return;

  const code = fs.readFileSync(absPath, "utf8");
  const bytes = Buffer.byteLength(code, "utf8");
  ctx.visited.set(relUrl, bytes);

  const dirUrl = path.posix.dirname(relUrl);
  for (const match of code.matchAll(STATIC_IMPORT_RE)) {
    const childUrl = path.posix.normalize(path.posix.join(dirUrl, match[1]));
    walkStaticImports(childUrl, ctx);
  }
}

/**
 * Measure the cold-load ES module script graph referenced by a built HTML document.
 *
 * @param {string} html
 * @param {string} distDir
 * @param {{ assetPrefix?: string }} [options]
 */
export function measureJsPayload(html, distDir, options = {}) {
  const assetPrefix = options.assetPrefix ?? "/_astro/";
  const resolvedDist = path.resolve(distDir);
  const entryUrls = [];
  for (const match of html.matchAll(SCRIPT_SRC_RE)) {
    if (match[1].startsWith(assetPrefix)) {
      entryUrls.push(match[1]);
    }
  }

  const visited = new Map();
  const ctx = { distDir, resolvedDist, visited };
  for (const entryUrl of entryUrls) {
    walkStaticImports(entryUrl, ctx);
  }

  let totalBytes = 0;
  for (const bytes of visited.values()) {
    totalBytes += bytes;
  }

  return {
    entryCount: entryUrls.length,
    moduleCount: visited.size,
    totalBytes,
  };
}
