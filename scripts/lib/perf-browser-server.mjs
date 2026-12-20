/**
 * Ephemeral gzipped HTTP/1.1 static server for live Chrome performance audits.
 *
 * Binds to `127.0.0.1:0` by default so parallel runs and existing preview
 * servers (such as port 4321) never collide. Pre-caches level-6 gzipped
 * buffers, serves immutable cache headers for hashed/font/image assets, and
 * serves `no-cache` for HTML and JSON payloads.
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".wasm": "application/wasm",
  ".pf_fragment": "application/octet-stream",
  ".pf_index": "application/octet-stream",
  ".pf_meta": "application/octet-stream",
  ".pf_filter": "application/octet-stream",
  ".pagefind": "application/octet-stream",
};

const COMPRESSIBLE_EXTS = new Set([
  ".html",
  ".css",
  ".js",
  ".mjs",
  ".json",
  ".svg",
  ".xml",
  ".txt",
  ".wasm",
]);

const IMMUTABLE_EXTS = new Set([
  ".woff2",
  ".woff",
  ".webp",
  ".png",
  ".jpg",
  ".jpeg",
  ".avif",
  ".ico",
]);

function resolveStaticFile(rootDir, rawUrl) {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent((rawUrl || "/").split("?")[0]);
  } catch {
    return null;
  }

  const normalizedRoot = path.resolve(rootDir);
  const rootPrefix = normalizedRoot.endsWith(path.sep)
    ? normalizedRoot
    : `${normalizedRoot}${path.sep}`;
  let candidate = path.resolve(
    normalizedRoot,
    `.${cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`}`,
  );
  if (candidate !== normalizedRoot && !candidate.startsWith(rootPrefix)) {
    return null;
  }

  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.join(candidate, "index.html");
  } else if (!fs.existsSync(candidate) && !path.extname(candidate)) {
    const indexCandidate = path.join(candidate, "index.html");
    if (fs.existsSync(indexCandidate)) candidate = indexCandidate;
  }

  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    return null;
  }
  return candidate;
}

function getCacheControl(filePath, ext, htmlCacheControl) {
  if (ext === ".html") return htmlCacheControl;
  if (ext === ".json") return "no-cache";
  const inAstroDir = filePath.includes(`${path.sep}_astro${path.sep}`);
  if (inAstroDir || IMMUTABLE_EXTS.has(ext)) {
    return "public, max-age=31536000, immutable";
  }
  return "public, max-age=3600";
}

function readCachedPayload(filePath, shouldGzip, rawCache, gzipCache) {
  let raw = rawCache.get(filePath);
  if (!raw) {
    raw = fs.readFileSync(filePath);
    rawCache.set(filePath, raw);
  }
  if (!shouldGzip) return raw;
  let zipped = gzipCache.get(filePath);
  if (!zipped) {
    zipped = zlib.gzipSync(raw, { level: 6 });
    gzipCache.set(filePath, zipped);
  }
  return zipped;
}

function buildResponseHeaders(contentType, cacheControl, length, shouldGzip) {
  const headers = {
    "Content-Type": contentType,
    "Content-Length": length,
    "Cache-Control": cacheControl,
  };
  if (shouldGzip) {
    headers["Content-Encoding"] = "gzip";
    headers.Vary = "Accept-Encoding";
  }
  return headers;
}

function createStaticHandler(rootDir, htmlCacheControl) {
  const rawCache = new Map();
  const gzipCache = new Map();

  return (req, res) => {
    const filePath = resolveStaticFile(rootDir, req.url);
    if (!filePath) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const cacheControl = getCacheControl(filePath, ext, htmlCacheControl);
    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    const shouldGzip =
      COMPRESSIBLE_EXTS.has(ext) && acceptEncoding.includes("gzip");
    const body = readCachedPayload(filePath, shouldGzip, rawCache, gzipCache);
    const headers = buildResponseHeaders(
      contentType,
      cacheControl,
      body.length,
      shouldGzip,
    );

    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(body);
  };
}

/**
 * Start a pre-cached gzipped static server for `distDir` on `127.0.0.1`.
 *
 * @public
 * @param {{ distDir?: string; port?: number; htmlCacheControl?: string }} [options]
 */
export function startPerfStaticServer({
  distDir = "dist",
  port = 0,
  htmlCacheControl = "no-cache",
} = {}) {
  const resolvedRoot = path.resolve(distDir);
  if (!fs.existsSync(resolvedRoot)) {
    throw new Error(`Static dist directory does not exist: ${resolvedRoot}`);
  }

  const server = http.createServer(
    createStaticHandler(resolvedRoot, htmlCacheControl),
  );

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const actualPort =
        typeof address === "object" && address ? address.port : port;
      resolve({
        server,
        port: actualPort,
        origin: `http://127.0.0.1:${actualPort}`,
        managed: true,
        close: () =>
          new Promise((resolveClose) => {
            server.close(() => resolveClose());
          }),
      });
    });
  });
}

/**
 * Reuse an existing `baseUrl` or start an auto-closing ephemeral static server.
 *
 * @public
 * @param {{ distDir?: string; baseUrl?: string; htmlCacheControl?: string }} [options]
 */
export async function resolvePerfServer({
  distDir = "dist",
  baseUrl = "",
  htmlCacheControl = "no-cache",
} = {}) {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed) {
    const parsed = new URL(trimmed);
    const port = parsed.port
      ? Number(parsed.port)
      : parsed.protocol === "https:"
        ? 443
        : 80;
    return {
      origin: trimmed,
      port,
      managed: false,
      close: async () => {},
    };
  }
  return startPerfStaticServer({ distDir, port: 0, htmlCacheControl });
}
