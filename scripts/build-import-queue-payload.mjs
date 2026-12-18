#!/usr/bin/env node
/**
 * Build static JSON payloads (`dist/import-queue/manifest.json` and
 * `dist/import-queue/items/<slug>.json`) for unverified imports from `origin/import-queue`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const ACTIVE_STATUSES = new Set(["pending", "needs-review"]);
const SUMMARY_MAX_CHARS = 180;

const ENTRY_DIR_TYPES = new Map([
  ["spheres", "sphere"],
  ["talents", "talent"],
  ["feats", "feat"],
  ["magic-items", "magic-item"],
  ["classes", "class"],
  ["class-features", "class-feature"],
  ["class-traits", "class-trait"],
  ["archetypes", "archetype"],
  ["archetype-features", "archetype-feature"],
  ["articles", "article"],
  ["drawbacks", "drawback"],
  ["boons", "boon"],
  ["traditions", "tradition"],
]);

const LIVE_SYSTEMS = new Set(["power", "might", "guile", "champions", "pf1e"]);

const BLOCKED_QUEUE_TAGS = new Set([
  "img",
  "picture",
  "source",
  "track",
  "audio",
  "video",
]);
const SAFE_QUEUE_GLOBAL_ATTRS = (defaultSchema.attributes?.["*"] ?? []).filter(
  (attr) => attr !== "id" && attr !== "name" && attr !== "className",
);
const QUEUE_SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: (defaultSchema.tagNames ?? []).filter(
    (tag) => !BLOCKED_QUEUE_TAGS.has(tag),
  ),
  clobber: [],
  clobberPrefix: "",
  protocols: {
    cite: ["http", "https"],
    href: ["http", "https", "mailto"],
  },
  attributes: {
    ...defaultSchema.attributes,
    "*": SAFE_QUEUE_GLOBAL_ATTRS,
  },
};

const markdownProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, QUEUE_SANITIZE_SCHEMA)
  .use(rehypeStringify);

function gitRevParse(repoDir, ref) {
  try {
    return execFileSync(
      "git",
      ["-C", repoDir, "rev-parse", "--verify", `${ref}^{commit}`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    ).trim();
  } catch {
    return null;
  }
}

function gitShow(repoDir, ref, relPath) {
  try {
    return execFileSync("git", ["-C", repoDir, "show", `${ref}:${relPath}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return null;
  }
}

function stripBodySource(body) {
  return String(body ?? "")
    .replace(/(?:^|\r?\n)[ \t]*\*{1,2}Source:\*{0,2}[^\r\n]*/g, "")
    .replace(/[ \t]+\*{1,2}Source:\*{0,2}[ \t]+[^\r\n[]+$/gm, "")
    .trimEnd();
}

function parseFrontmatterAndBody(rawMarkdown) {
  const normalized = String(rawMarkdown ?? "").replace(/\r\n?/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: normalized };
  }
  const parsed = parseYaml(match[1]);
  const frontmatter =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  return { frontmatter, body: match[2] ?? "" };
}

function htmlToSummary(html) {
  const plain = String(html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= SUMMARY_MAX_CHARS) return plain;
  const slice = plain.slice(0, SUMMARY_MAX_CHARS - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace >= 120 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

const CONTENT_PREFIX = "sites/spheres/src/content/";

function stripContentPrefix(relPath) {
  const clean = String(relPath ?? "").replaceAll("\\", "/");
  if (clean.startsWith(CONTENT_PREFIX)) {
    return clean.slice(CONTENT_PREFIX.length);
  }
  return clean.startsWith("src/content/")
    ? clean.slice("src/content/".length)
    : clean;
}

function inferPathMeta(relPath) {
  const stripped = stripContentPrefix(relPath);
  const parts = stripped.split("/");
  const system =
    parts.length >= 3 && LIVE_SYSTEMS.has(parts[1]) ? parts[1] : null;
  const matchedDir = parts.find((part) => ENTRY_DIR_TYPES.has(part));
  const type = matchedDir ? ENTRY_DIR_TYPES.get(matchedDir) : "entry";
  const id = path.basename(stripped, ".md");
  return { system, type, id };
}

function resolveBookTitle(bookSlug, repoDir, queueRef, bookTitleCache) {
  if (!bookSlug) return null;
  if (bookTitleCache.has(bookSlug)) return bookTitleCache.get(bookSlug);

  const raw =
    gitShow(repoDir, queueRef, `${CONTENT_PREFIX}${bookSlug}/_book.yaml`) ??
    gitShow(repoDir, queueRef, `src/content/${bookSlug}/_book.yaml`) ??
    (fs.existsSync(
      path.join(repoDir, "sites/spheres/src/content", bookSlug, "_book.yaml"),
    )
      ? fs.readFileSync(
          path.join(
            repoDir,
            "sites/spheres/src/content",
            bookSlug,
            "_book.yaml",
          ),
          "utf8",
        )
      : fs.existsSync(path.join(repoDir, "src/content", bookSlug, "_book.yaml"))
        ? fs.readFileSync(
            path.join(repoDir, "src/content", bookSlug, "_book.yaml"),
            "utf8",
          )
        : null);

  let title = bookSlug;
  if (raw) {
    const parsed = parseYaml(raw);
    if (typeof parsed?.title === "string" && parsed.title.trim()) {
      title = parsed.title.trim();
    }
  }
  bookTitleCache.set(bookSlug, title);
  return title;
}

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/;

function assertSafeSlug(slug) {
  if (
    typeof slug !== "string" ||
    !SAFE_SLUG_RE.test(slug) ||
    slug.includes("..")
  ) {
    throw new Error(`Unsafe queue item slug "${slug}".`);
  }
}

function countStatuses(items) {
  let pending = 0;
  let needsReview = 0;
  let validated = 0;
  for (const item of items) {
    if (item.status === "pending") pending++;
    else if (item.status === "needs-review") needsReview++;
    else if (item.status === "validated") validated++;
  }
  return { pending, needsReview, validated };
}

const DEFAULT_METRICS = {
  recall: 1,
  changedNumbers: [],
  changedNegations: [],
  warnings: [],
  quarantinedCount: 0,
};

function strOrFallback(value, fallback) {
  return typeof value === "string" ? value : fallback;
}

async function renderQueueEntryFile(relPath, item, { repoDir, queueRef }) {
  const clean = String(relPath ?? "").replaceAll("\\", "/");
  const gitPath =
    clean.startsWith(CONTENT_PREFIX) || clean.startsWith("src/content/")
      ? clean
      : `${CONTENT_PREFIX}${clean}`;
  const raw = gitShow(repoDir, queueRef, gitPath);
  if (raw === null) return null;

  const { frontmatter, body } = parseFrontmatterAndBody(raw);
  const cleanedBody = stripBodySource(body);
  const bodyHtml = String(await markdownProcessor.process(cleanedBody)).trim();
  const pathMeta = inferPathMeta(gitPath);
  const id = strOrFallback(frontmatter.id, pathMeta.id);

  return {
    relPath: gitPath,
    id,
    name: strOrFallback(frontmatter.name, id),
    type: pathMeta.type,
    system: pathMeta.system ?? item.system ?? null,
    edition: strOrFallback(frontmatter.edition, item.edition ?? null),
    tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [],
    frontmatter,
    bodyHtml,
  };
}

function writeJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function writeEmptyManifest(
  outDir,
  generatedAt,
  queueSha = null,
  counts = null,
) {
  const manifest = {
    schemaVersion: 1,
    generatedAt,
    queueSha,
    count: 0,
    counts: counts ?? { pending: 0, needsReview: 0, validated: 0 },
    items: [],
  };
  writeJsonFile(path.join(outDir, "manifest.json"), manifest);
  return manifest;
}

function toManifestSummary(itemPayload, entryCount, summary) {
  return {
    slug: itemPayload.slug,
    title: itemPayload.title,
    category: itemPayload.category,
    system: itemPayload.system,
    edition: itemPayload.edition,
    bookSlug: itemPayload.bookSlug,
    bookTitle: itemPayload.bookTitle,
    changeType: itemPayload.changeType,
    status: itemPayload.status,
    queuedAt: itemPayload.queuedAt,
    archiveSha: itemPayload.archiveSha,
    wikidotUrl: itemPayload.wikidotUrl,
    liveHref: itemPayload.liveHref,
    entryCount,
    summary,
    metrics: itemPayload.metrics,
    reviewNotes: itemPayload.reviewNotes,
    reviewedAt: itemPayload.reviewedAt,
  };
}

async function renderItemEntries(item, ctx) {
  const renderedEntries = [];
  for (const relPath of item.files ?? []) {
    const rendered = await renderQueueEntryFile(relPath, item, ctx);
    if (rendered) renderedEntries.push(rendered);
  }
  return renderedEntries;
}

function optVal(value, fallback = null) {
  return value ?? fallback;
}

function buildItemPayloadRecord(item, bookTitle, renderedEntries) {
  return {
    slug: item.slug,
    title: optVal(item.title, item.slug),
    category: item.category,
    system: optVal(item.system),
    edition: optVal(item.edition),
    bookSlug: optVal(item.bookSlug),
    bookTitle,
    changeType: optVal(item.changeType, "new"),
    status: item.status,
    queuedAt: optVal(item.queuedAt),
    archiveSha: optVal(item.archiveSha),
    wikidotUrl: optVal(
      item.wikidotUrl,
      `https://spheresofpower.wikidot.com/${item.slug}`,
    ),
    liveHref: optVal(item.liveHref),
    metrics: optVal(item.metrics, DEFAULT_METRICS),
    reviewNotes: optVal(item.reviewNotes),
    reviewedAt: optVal(item.reviewedAt),
    entries: renderedEntries,
  };
}

async function buildSingleItemPayload(item, ctx) {
  assertSafeSlug(item.slug);
  const renderedEntries = await renderItemEntries(item, ctx);
  const bookTitle = resolveBookTitle(
    item.bookSlug,
    ctx.repoDir,
    ctx.queueRef,
    ctx.bookTitleCache,
  );
  const summary = renderedEntries[0]
    ? htmlToSummary(renderedEntries[0].bodyHtml)
    : "";
  const itemPayload = buildItemPayloadRecord(item, bookTitle, renderedEntries);

  writeJsonFile(
    path.join(ctx.outDir, "items", `${item.slug}.json`),
    itemPayload,
  );
  return toManifestSummary(itemPayload, renderedEntries.length, summary);
}

/**
 * Build static unverified-import JSON files under `outDir`.
 * @param {{ queueRef?: string, queueFile?: string, outDir?: string, repoDir?: string }} [rawOpts]
 */
export async function buildImportQueuePayload(rawOpts = {}) {
  const repoDir = path.resolve(rawOpts.repoDir ?? REPO_ROOT);
  const queueRef = rawOpts.queueRef ?? "origin/import-queue";
  const queueRel = (rawOpts.queueFile ?? "docs/import-queue.json").replaceAll(
    "\\",
    "/",
  );
  const outDir = path.resolve(repoDir, rawOpts.outDir ?? "dist/import-queue");
  const generatedAt = new Date().toISOString();
  fs.rmSync(path.join(outDir, "items"), { recursive: true, force: true });

  const queueSha = gitRevParse(repoDir, queueRef);
  const rawQueue = queueSha ? gitShow(repoDir, queueRef, queueRel) : null;
  if (!queueSha || rawQueue === null) {
    return writeEmptyManifest(outDir, generatedAt, null);
  }

  const parsedQueue = JSON.parse(rawQueue);
  const allItems = Array.isArray(parsedQueue?.items) ? parsedQueue.items : [];
  const counts = countStatuses(allItems);
  const activeItems = allItems.filter((item) =>
    ACTIVE_STATUSES.has(item.status),
  );
  if (activeItems.length === 0) {
    return writeEmptyManifest(outDir, generatedAt, queueSha, counts);
  }

  const ctx = {
    repoDir,
    queueRef,
    outDir,
    bookTitleCache: new Map(),
  };
  const manifestItems = [];
  for (const item of activeItems) {
    manifestItems.push(await buildSingleItemPayload(item, ctx));
  }

  const manifest = {
    schemaVersion: 1,
    generatedAt,
    queueSha,
    count: manifestItems.length,
    counts,
    items: manifestItems,
  };
  writeJsonFile(path.join(outDir, "manifest.json"), manifest);
  return manifest;
}

/** Parse CLI options for `build-import-queue-payload.mjs`. */
export function parseBuildPayloadCli(argv) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      "queue-ref": { type: "string" },
      "queue-file": { type: "string" },
      "out-dir": { type: "string" },
      "repo-dir": { type: "string" },
    },
  });
  return {
    queueRef: values["queue-ref"] ?? "origin/import-queue",
    queueFile: values["queue-file"] ?? "docs/import-queue.json",
    outDir: values["out-dir"] ?? "dist/import-queue",
    repoDir: values["repo-dir"] ?? REPO_ROOT,
  };
}

async function main() {
  const opts = parseBuildPayloadCli(process.argv.slice(2));
  const manifest = await buildImportQueuePayload(opts);
  console.log(
    `Import queue payload built: ${manifest.count} active item(s) (queueSha=${manifest.queueSha ?? "none"}).`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
