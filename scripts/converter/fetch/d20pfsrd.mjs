/**
 * Polite allowlisted HTML fetcher and link discovery helper for d20pfsrd (#368).
 */
import { decodeHtmlEntities } from "../sources/normalizedDoc.mjs";
import {
  readSnapshot,
  slugifySourceTitle,
  updateManifest,
  writeSnapshot,
} from "./archiveStore.mjs";

export const DEFAULT_D20PFSRD_ALLOW_PREFIX = "https://www.d20pfsrd.com/";
export const DEFAULT_D20PFSRD_DELAY_MS = 500;
const DEFAULT_D20PFSRD_USER_AGENT =
  "spheres-wiki-source-pull/1.0 (+https://spheres.wiki; offline archive cache)";

const ASSET_EXT_RE =
  /\.(?:png|jpe?g|gif|webp|svg|ico|css|js|json|xml|pdf|zip|mp3|mp4|woff2?)$/i;
const HREF_ATTR_RE =
  /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi;
const TITLE_TAG_RE = /<title\b[^>]*>([\s\S]*?)<\/title>/i;

function delay(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeHttpUrl(rawUrl) {
  const parsed = new URL(String(rawUrl ?? "").trim());
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Disallowed URL protocol: "${parsed.protocol}"`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }
  return parsed;
}

/**
 * Enforce host and path prefix allowlist. Throws when `rawUrl` is outside `allowPrefix`.
 */
export function assertAllowlistedUrl(
  rawUrl,
  allowPrefix = DEFAULT_D20PFSRD_ALLOW_PREFIX,
) {
  const target = normalizeHttpUrl(rawUrl);
  const prefix = normalizeHttpUrl(allowPrefix);
  if (target.origin !== prefix.origin) {
    throw new Error(
      `URL "${target.href}" is outside allowlisted origin "${prefix.origin}"`,
    );
  }
  if (!target.pathname.startsWith(prefix.pathname)) {
    throw new Error(
      `URL "${target.href}" is outside allowlisted prefix "${prefix.href}"`,
    );
  }
  return target.href;
}

function titleFromUrlPath(urlHref) {
  const parsed = new URL(urlHref);
  const segments = parsed.pathname.split("/").filter(Boolean);
  const last = (segments.at(-1) ?? "index").replace(/\.html?$/i, "");
  return last
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function slugFromUrl(urlHref) {
  const parsed = new URL(urlHref);
  const cleanPath = parsed.pathname.replace(/\.html?$/i, "");
  return slugifySourceTitle(cleanPath || "index");
}

function extractHtmlTitle(html, fallbackUrl) {
  const match = String(html ?? "").match(TITLE_TAG_RE);
  if (match) {
    const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, " ").trim();
    if (cleaned) return cleaned;
  }
  return titleFromUrlPath(fallbackUrl);
}

function resolveCandidateLink(rawHref, baseUrl, allowPrefix) {
  const decoded = decodeHtmlEntities(rawHref).trim();
  if (!decoded || decoded.startsWith("#")) return null;
  if (/^(?:mailto|javascript|vbscript|data|tel):/i.test(decoded)) return null;

  let resolved;
  try {
    resolved = new URL(decoded, baseUrl);
  } catch {
    return null;
  }
  resolved.hash = "";
  if (ASSET_EXT_RE.test(resolved.pathname)) return null;

  try {
    return assertAllowlistedUrl(resolved.href, allowPrefix);
  } catch {
    return null;
  }
}

/**
 * Extract deduplicated, in-scope child URLs from an HTML index page.
 */
export function discoverD20pfsrdLinks(
  html,
  baseUrl,
  allowPrefix = DEFAULT_D20PFSRD_ALLOW_PREFIX,
) {
  const normalizedBase = assertAllowlistedUrl(baseUrl, allowPrefix);
  const baseNoHash = normalizedBase.split("#")[0];
  const links = new Set();

  for (const match of String(html ?? "").matchAll(HREF_ATTR_RE)) {
    const rawHref = match[1] ?? match[2] ?? match[3] ?? "";
    const candidate = resolveCandidateLink(rawHref, baseNoHash, allowPrefix);
    if (!candidate || candidate === baseNoHash) continue;
    links.add(candidate);
  }
  return [...links].sort();
}

function buildConditionalHeaders(existing, force, userAgent) {
  const headers = {
    Accept: "text/html,application/xhtml+xml",
    "User-Agent": userAgent,
  };
  if (!force && existing?.etag) headers["If-None-Match"] = existing.etag;
  if (!force && existing?.lastModified) {
    headers["If-Modified-Since"] = existing.lastModified;
  }
  return headers;
}

async function fetchSingleD20pfsrdPage(url, ctx) {
  const slug = slugFromUrl(url);
  const existing = readSnapshot({
    archiveDir: ctx.archiveDir,
    source: ctx.source,
    namespace: ctx.namespace,
    slug,
  });
  const headers = buildConditionalHeaders(existing, ctx.force, ctx.userAgent);
  const response = await ctx.fetchImpl(url, { headers });

  if (response.status === 304 && existing) {
    ctx.skipped.push({ url, slug, reason: "304 Not Modified" });
    ctx.snapshots.push(existing);
    return;
  }
  if (!response.ok) {
    ctx.failed.push({ url, error: `HTTP ${response.status}` });
    return;
  }

  const rawContent = await response.text();
  const etag = response.headers?.get?.("etag") ?? undefined;
  const lastModified = response.headers?.get?.("last-modified") ?? undefined;
  const snapshot = writeSnapshot(ctx.archiveDir, {
    source: ctx.source,
    namespace: ctx.namespace,
    slug,
    title: extractHtmlTitle(rawContent, url),
    url,
    fetchedAt: ctx.now(),
    ...(etag ? { etag } : {}),
    ...(lastModified ? { lastModified } : {}),
    rawFormat: "html",
    rawContent,
  });
  ctx.written.push(snapshot);
  ctx.snapshots.push(snapshot);
  ctx.fetched.push({ url, slug, title: snapshot.title });
}

/**
 * Fetch allowlisted d20pfsrd HTML pages politely using ETag / Last-Modified
 * conditional requests and persist raw HTML snapshots.
 */
export async function fetchD20pfsrdPages({
  urls,
  archiveDir,
  source = "d20pfsrd",
  namespace = "pages",
  allowPrefix = DEFAULT_D20PFSRD_ALLOW_PREFIX,
  delayMs = DEFAULT_D20PFSRD_DELAY_MS,
  force = false,
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_D20PFSRD_USER_AGENT,
  now = () => new Date().toISOString(),
} = {}) {
  const uniqueUrls = [
    ...new Set(
      (urls ?? []).map((rawUrl) => assertAllowlistedUrl(rawUrl, allowPrefix)),
    ),
  ];

  const ctx = {
    archiveDir,
    source,
    namespace,
    force,
    fetchImpl,
    userAgent,
    now,
    fetched: [],
    skipped: [],
    failed: [],
    written: [],
    snapshots: [],
  };

  for (let i = 0; i < uniqueUrls.length; i++) {
    if (i > 0) await delay(delayMs);
    const url = uniqueUrls[i];
    try {
      await fetchSingleD20pfsrdPage(url, ctx);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      ctx.failed.push({ url, error: message });
    }
  }

  if (ctx.written.length > 0) {
    updateManifest(archiveDir, source, ctx.written, now());
  }

  return {
    fetched: ctx.fetched,
    skipped: ctx.skipped,
    failed: ctx.failed,
    snapshots: ctx.snapshots,
  };
}
