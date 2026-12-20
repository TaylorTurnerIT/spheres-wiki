/**
 * Polite MediaWiki Action API fetcher for Library of Metzofitz (Miraheze)
 * and other MediaWiki wikis (#368).
 */
import {
  readSnapshot,
  slugifySourceTitle,
  updateManifest,
  writeSnapshot,
} from "./archiveStore.mjs";

export const DEFAULT_MEDIAWIKI_API_URL = "https://metzo.miraheze.org/w/api.php";
export const DEFAULT_MEDIAWIKI_DELAY_MS = 350;
const DEFAULT_MEDIAWIKI_USER_AGENT =
  "spheres-wiki-source-pull/1.0 (+https://spheres.wiki; offline archive cache)";

const MAX_TITLES_PER_BATCH = 50;

function delay(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildApiUrl(apiUrl, params) {
  const url = new URL(apiUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url.href;
}

function buildWikiPageUrl(apiUrl, title) {
  const parsed = new URL(apiUrl);
  const encodedTitle = encodeURIComponent(String(title).replace(/ /g, "_"));
  return `${parsed.origin}/wiki/${encodedTitle}`;
}

function normalizeCategoryTitle(category) {
  const trimmed = String(category ?? "").trim();
  if (!trimmed) throw new Error("Category name must be non-empty");
  return /^category:/i.test(trimmed) ? trimmed : `Category:${trimmed}`;
}

async function fetchMediaWikiJson(url, { fetchImpl, userAgent }) {
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": userAgent,
    },
  });
  if (!response.ok) {
    throw new Error(`MediaWiki API HTTP ${response.status} for ${url}`);
  }
  const data = await response.json();
  if (data?.error) {
    throw new Error(
      `MediaWiki API error: ${data.error.code ?? "unknown"} - ${data.error.info ?? ""}`.trim(),
    );
  }
  return data;
}

function dedupeTitles(titles) {
  const seen = new Set();
  const out = [];
  for (const raw of titles ?? []) {
    const trimmed = String(raw ?? "").trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function chunkItems(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function resolveMaxItems(limit) {
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.floor(limit);
}

function appendUniqueCategoryMembers(items, members, seen, maxItems) {
  for (const item of items ?? []) {
    if (!item?.title || seen.has(item.title)) continue;
    seen.add(item.title);
    members.push({
      ...(item.pageid !== undefined ? { pageid: item.pageid } : {}),
      ...(item.ns !== undefined ? { ns: item.ns } : {}),
      title: item.title,
    });
    if (members.length >= maxItems) break;
  }
}

/**
 * Fetch members of a MediaWiki category with `cmcontinue` pagination.
 * @returns {Promise<Array<{ pageid?: number, ns?: number, title: string }>>}
 */
export async function fetchCategoryMembers({
  apiUrl = DEFAULT_MEDIAWIKI_API_URL,
  category,
  limit,
  delayMs = DEFAULT_MEDIAWIKI_DELAY_MS,
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_MEDIAWIKI_USER_AGENT,
} = {}) {
  const cmtitle = normalizeCategoryTitle(category);
  const maxItems = resolveMaxItems(limit);
  const members = [];
  const seen = new Set();
  let cmcontinue = "";
  let requestCount = 0;

  while (members.length < maxItems) {
    if (requestCount > 0) await delay(delayMs);
    const remaining = Number.isFinite(maxItems)
      ? Math.min(500, maxItems - members.length)
      : 500;
    const url = buildApiUrl(apiUrl, {
      action: "query",
      list: "categorymembers",
      cmtitle,
      cmlimit: remaining,
      cmcontinue,
      format: "json",
      formatversion: "2",
    });
    const data = await fetchMediaWikiJson(url, { fetchImpl, userAgent });
    requestCount++;
    appendUniqueCategoryMembers(
      data?.query?.categorymembers,
      members,
      seen,
      maxItems,
    );
    cmcontinue = data?.continue?.cmcontinue ?? "";
    if (!cmcontinue) break;
  }

  return members;
}

function extractMainSlotContent(revision) {
  if (!revision || typeof revision !== "object") return "";
  const slot = revision.slots?.main;
  if (typeof slot?.content === "string") return slot.content;
  if (typeof revision.content === "string") return revision.content;
  return "";
}

function extractPageCategories(page) {
  if (!Array.isArray(page?.categories)) return [];
  return page.categories
    .map((cat) =>
      String(cat?.title ?? "")
        .replace(/^Category:/i, "")
        .trim(),
    )
    .filter(Boolean);
}

function saveMediaWikiPage(page, ctx) {
  if (page?.missing) {
    ctx.failed.push({
      title: page.title ?? "(unknown)",
      error: "Page missing",
    });
    return;
  }
  const revision = page?.revisions?.[0];
  if (!revision) {
    ctx.failed.push({
      title: page?.title ?? "(unknown)",
      error: "No revision data returned",
    });
    return;
  }

  const title = String(page.title ?? "").trim();
  const slug = slugifySourceTitle(title);
  const existing = ctx.force
    ? null
    : readSnapshot({
        archiveDir: ctx.archiveDir,
        source: ctx.source,
        namespace: ctx.namespace,
        slug,
      });

  if (
    existing &&
    existing.revid !== undefined &&
    existing.revid === revision.revid
  ) {
    ctx.skipped.push({ title, slug, revid: revision.revid });
    ctx.snapshots.push(existing);
    return;
  }

  const snapshot = writeSnapshot(ctx.archiveDir, {
    source: ctx.source,
    namespace: ctx.namespace,
    slug,
    title,
    url: buildWikiPageUrl(ctx.apiUrl, title),
    fetchedAt: ctx.now(),
    revid: revision.revid,
    categories: extractPageCategories(page),
    rawFormat: "wikitext",
    rawContent: extractMainSlotContent(revision),
  });
  ctx.written.push(snapshot);
  ctx.snapshots.push(snapshot);
  ctx.fetched.push({ title, slug, revid: revision.revid });
}

async function fetchMediaWikiBatch(batch, ctx, { fetchImpl, userAgent }) {
  const url = buildApiUrl(ctx.apiUrl, {
    action: "query",
    prop: "revisions|categories",
    rvprop: "ids|timestamp|content",
    rvslots: "main",
    cllimit: "max",
    titles: batch.join("|"),
    format: "json",
    formatversion: "2",
  });
  try {
    const data = await fetchMediaWikiJson(url, { fetchImpl, userAgent });
    for (const page of data?.query?.pages ?? []) saveMediaWikiPage(page, ctx);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    for (const title of batch) ctx.failed.push({ title, error: message });
  }
}

/**
 * Fetch MediaWiki pages in batches (max 50 titles per request) and persist raw
 * wikitext snapshots. Skips rewriting unchanged pages when `revid` matches.
 */
export async function fetchMediaWikiPages({
  apiUrl = DEFAULT_MEDIAWIKI_API_URL,
  titles,
  archiveDir,
  source = "lom",
  namespace = "pages",
  delayMs = DEFAULT_MEDIAWIKI_DELAY_MS,
  force = false,
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_MEDIAWIKI_USER_AGENT,
  now = () => new Date().toISOString(),
} = {}) {
  const ctx = {
    apiUrl,
    archiveDir,
    source,
    namespace,
    force,
    now,
    fetched: [],
    skipped: [],
    failed: [],
    written: [],
    snapshots: [],
  };

  const batches = chunkItems(dedupeTitles(titles), MAX_TITLES_PER_BATCH);
  for (let i = 0; i < batches.length; i++) {
    if (i > 0) await delay(delayMs);
    await fetchMediaWikiBatch(batches[i], ctx, { fetchImpl, userAgent });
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
