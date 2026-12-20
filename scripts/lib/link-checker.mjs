// Reusable post-build route, link, anchor, and HTML integrity audit runner.
import fs from "node:fs";
import path from "node:path";
import { checkHtmlIntegrity } from "./html-integrity.mjs";

function normalizeBasePath(rawBase) {
  let base = rawBase || "/";
  if (!base.startsWith("/")) base = `/${base}`;
  if (!base.endsWith("/")) base = `${base}/`;
  return base;
}

function normalizeOrigin(rawOrigin) {
  return rawOrigin.replace(/\/+$/, "");
}

function findHtmlFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...findHtmlFiles(fullPath));
    else if (entry.name.endsWith(".html")) files.push(fullPath);
  }
  return files;
}

function pageUrl(filePath, distDir, basePath) {
  const relative = path.relative(distDir, filePath).replaceAll(path.sep, "/");
  const route =
    relative === "index.html"
      ? "/"
      : relative.endsWith("/index.html")
        ? `/${relative.slice(0, -"index.html".length)}`
        : `/${relative}`;
  return `${basePath.slice(0, -1)}${route}`;
}

function isExternal(href) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
}

function targetCandidates(pathname, distDir, basePath) {
  let relative = decodeURIComponent(pathname.slice(basePath.length));
  if (!relative) relative = "index.html";
  if (relative.endsWith("/")) {
    return [path.join(distDir, relative, "index.html")];
  }
  return [
    path.join(distDir, relative),
    path.join(distDir, relative, "index.html"),
    path.join(distDir, `${relative}.html`),
  ];
}

function targetExists(candidate, knownFiles, existsCache) {
  if (candidate.endsWith(".html")) return knownFiles.has(candidate);
  if (existsCache.has(candidate)) return existsCache.get(candidate);
  const exists = fs.existsSync(candidate);
  existsCache.set(candidate, exists);
  return exists;
}

function findTarget(pathname, ctx) {
  if (!pathname.startsWith(ctx.basePath)) {
    return { error: `missing ${ctx.basePath} base path` };
  }
  const candidates = targetCandidates(pathname, ctx.distDir, ctx.basePath);
  const filePath = candidates.find((candidate) =>
    targetExists(candidate, ctx.knownFiles, ctx.existsCache),
  );
  return filePath ? { filePath } : { error: "no generated target" };
}

function parseInternalUrl(href, sourceUrl, origin) {
  if (!href || href === "#" || isExternal(href)) return null;
  let targetUrl;
  try {
    targetUrl = new URL(href, origin + sourceUrl);
  } catch {
    return { error: `invalid URL: ${href}` };
  }
  if (targetUrl.origin !== origin) return null;
  return { targetUrl };
}

function fragmentIds(html) {
  const ids = new Set();
  const idPattern = /\b(?:id|name)=["']([^"']+)["']/g;
  let match;
  while ((match = idPattern.exec(html))) ids.add(match[1]);
  return ids;
}

function getFragmentIds(filePath, fragmentIdCache) {
  let ids = fragmentIdCache.get(filePath);
  if (!ids) {
    ids = fragmentIds(fs.readFileSync(filePath, "utf8"));
    fragmentIdCache.set(filePath, ids);
  }
  return ids;
}

function validateFragment(target, targetUrl, href, fragmentIdCache) {
  const ids = getFragmentIds(target.filePath, fragmentIdCache);
  const fragment = decodeURIComponent(targetUrl.hash.slice(1));
  return ids.has(fragment) ? null : `missing anchor #${fragment}: ${href}`;
}

function isRootRelativeHref(href) {
  return href.startsWith("/") && !href.startsWith("//");
}

function validateInternalHref(href, sourceUrl, ctx) {
  const parsed = parseInternalUrl(href, sourceUrl, ctx.origin);
  if (!parsed) return null;
  if (parsed.error) return parsed.error;
  const target = findTarget(parsed.targetUrl.pathname, ctx);
  if (target.error) return `${target.error}: ${href}`;
  if (parsed.targetUrl.hash) {
    return validateFragment(
      target,
      parsed.targetUrl,
      href,
      ctx.fragmentIdCache,
    );
  }
  return null;
}

function validateHref(href, sourceUrl, ctx) {
  if (/^https?:(?!\/\/)/i.test(href)) {
    return `malformed external URL (missing //): ${href}`;
  }
  if (isRootRelativeHref(href)) {
    if (ctx.rootHrefCache.has(href)) return ctx.rootHrefCache.get(href);
    const result = validateInternalHref(href, "/", ctx);
    ctx.rootHrefCache.set(href, result);
    return result;
  }
  return validateInternalHref(href, sourceUrl, ctx);
}

export function runLinkCheck({
  distDir,
  basePath = "/",
  origin = "https://spheres.wiki",
  checkIntegrity = checkHtmlIntegrity,
}) {
  if (!fs.existsSync(distDir)) {
    throw new Error(
      `dist directory does not exist at ${distDir}. Run the production build first.`,
    );
  }

  const normalizedBase = normalizeBasePath(basePath);
  const normalizedOrigin = normalizeOrigin(origin);
  const htmlFiles = findHtmlFiles(distDir);
  const ctx = {
    distDir,
    basePath: normalizedBase,
    origin: normalizedOrigin,
    knownFiles: new Set(htmlFiles),
    existsCache: new Map(),
    fragmentIdCache: new Map(),
    rootHrefCache: new Map(),
  };

  const errors = [];
  const hrefPattern = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/g;
  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, "utf8");
    const relPath = path.relative(distDir, filePath).replaceAll(path.sep, "/");
    const sourceUrl = pageUrl(filePath, distDir, normalizedBase);
    hrefPattern.lastIndex = 0;
    let match;
    while ((match = hrefPattern.exec(html))) {
      const error = validateHref(match[1], sourceUrl, ctx);
      if (error) errors.push(`${relPath}: ${error}`);
    }
    if (checkIntegrity) {
      errors.push(...checkIntegrity(html, relPath));
    }
  }

  return { htmlFileCount: htmlFiles.length, errors };
}
