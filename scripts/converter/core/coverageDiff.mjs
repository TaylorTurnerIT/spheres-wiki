/**
 * Coverage-diff and quarantine classifier for multi-source onboarding (#368).
 *
 * Classifies incoming `NormalizedSourceDoc` entries into:
 * - `new`: no existing match, no blocking warnings, and verified source book.
 * - `changed`: matches an existing entry (by id, normalized name, or alias)
 *   with clean provenance; emits a structured token diff without overwriting.
 * - `quarantined`: missing/unverified OGL notice, ambiguous/unknown book match,
 *   or unparsed template/table warnings.
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { loadBookMeta } from "../../lib/book-meta.mjs";
import { getMarkdownFilesRecursively } from "../../lib/content-files.mjs";
import {
  analyzeTokenDiff,
  shortSha256,
  tokenizeRules,
} from "../../lib/entry-validation-diff.mjs";

const BLOCKING_WARNING_RE = /unparsed|template|rowspan|malformed|table/i;

function normalizeKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function splitFrontmatter(raw) {
  const match = String(raw ?? "").match(
    /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/,
  );
  if (!match) return null;
  try {
    const data = parseYaml(match[1]) ?? {};
    return typeof data === "object" ? { data, body: match[2].trim() } : null;
  } catch {
    return null;
  }
}

function hasVerifiedBookLicense(slug, meta) {
  if (slug === "__built-in__") return true;
  if (meta.license && meta.license !== "ogl-1.0a") return true;
  return Boolean(typeof meta.oglNotice === "string" && meta.oglNotice.trim());
}

function buildBookIndex(contentDir) {
  const rawMeta = loadBookMeta(contentDir);
  const books = new Map();
  for (const [slug, meta] of rawMeta.entries()) {
    const title = String(meta.title ?? slug).trim();
    books.set(slug, {
      slug,
      title,
      normalizedTitle: normalizeKey(title),
      publisher: String(meta.publisher ?? "").trim(),
      license: String(meta.license ?? "ogl-1.0a").trim(),
      oglNotice:
        typeof meta.oglNotice === "string" ? meta.oglNotice.trim() : "",
      hasVerifiedOgl: hasVerifiedBookLicense(slug, meta),
    });
  }
  return books;
}

function registerLookup(map, key, entry) {
  if (!key || map.has(key)) return;
  map.set(key, entry);
}

function indexEntryRecord(filePath, contentDir, state) {
  const parsed = splitFrontmatter(fs.readFileSync(filePath, "utf8"));
  if (!parsed) return;
  const relPath = path.relative(contentDir, filePath).replaceAll(path.sep, "/");
  const slug = relPath.split("/")[0] ?? "";
  const id =
    typeof parsed.data.id === "string"
      ? parsed.data.id.trim().toLowerCase()
      : path.basename(filePath, ".md").toLowerCase();
  const name = String(parsed.data.name ?? parsed.data.title ?? "").trim();
  const aliases = Array.isArray(parsed.data.aliases)
    ? parsed.data.aliases.map((a) => String(a).trim()).filter(Boolean)
    : [];
  const record = {
    id,
    name,
    aliases,
    sourceBook: String(parsed.data.sourceBook ?? slug).trim(),
    relPath,
    body: parsed.body,
    bodyHash: shortSha256(parsed.body),
  };
  state.entries.push(record);
  registerLookup(state.byId, id, record);
  registerLookup(state.byName, normalizeKey(name), record);
  for (const alias of aliases) {
    registerLookup(state.byAlias, normalizeKey(alias), record);
  }
}

/**
 * Scan a site's `src/content/` directory for book OGL metadata and existing entries.
 */
export function indexExistingContent(contentDir) {
  const books = buildBookIndex(contentDir);
  const state = {
    books,
    entries: [],
    byId: new Map(),
    byName: new Map(),
    byAlias: new Map(),
  };

  if (!fs.existsSync(contentDir)) return state;
  const files = getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  }).sort();
  for (const filePath of files) {
    indexEntryRecord(filePath, contentDir, state);
  }
  return state;
}

function findMatchingBooksForName(rawName, booksMap) {
  const norm = normalizeKey(rawName);
  if (!norm) return [];
  const exact = [];
  for (const book of booksMap.values()) {
    if (book.slug === norm || book.normalizedTitle === norm) {
      exact.push(book);
    }
  }
  if (exact.length > 0) return exact;

  const partial = [];
  for (const book of booksMap.values()) {
    if (
      book.normalizedTitle &&
      (book.normalizedTitle.includes(norm) ||
        norm.includes(book.normalizedTitle))
    ) {
      partial.push(book);
    }
  }
  return partial;
}

function resolveDocBooks(doc, booksMap) {
  const resolved = [];
  const seen = new Set();
  const ambiguous = [];
  const unresolved = [];

  for (const candidate of doc.detectedSourceBooks ?? []) {
    const matches = findMatchingBooksForName(candidate, booksMap);
    if (matches.length === 0) {
      unresolved.push(candidate);
      continue;
    }
    if (matches.length > 1) {
      ambiguous.push({
        candidate,
        books: matches.map((m) => m.slug),
      });
      continue;
    }
    const book = matches[0];
    if (!seen.has(book.slug)) {
      seen.add(book.slug);
      resolved.push(book);
    }
  }
  return { resolved, ambiguous, unresolved };
}

function findExistingMatch(doc, existingIndex) {
  const idKey = String(doc.id ?? "")
    .trim()
    .toLowerCase();
  if (idKey && existingIndex.byId.has(idKey)) {
    return { existing: existingIndex.byId.get(idKey), matchedBy: "id" };
  }
  const nameKey = normalizeKey(doc.title);
  if (nameKey && existingIndex.byName.has(nameKey)) {
    return { existing: existingIndex.byName.get(nameKey), matchedBy: "name" };
  }
  if (nameKey && existingIndex.byAlias.has(nameKey)) {
    return { existing: existingIndex.byAlias.get(nameKey), matchedBy: "alias" };
  }
  return null;
}

function collectQuarantineReasons(doc, bookInfo, options) {
  const reasons = [];
  for (const warning of doc.warnings ?? []) {
    if (BLOCKING_WARNING_RE.test(warning)) {
      reasons.push(`Adapter warning: ${warning}`);
    }
  }
  for (const item of bookInfo.ambiguous) {
    reasons.push(
      `Ambiguous book match "${item.candidate}" (${item.books.join(", ")})`,
    );
  }
  const hasVerifiedBook = bookInfo.resolved.some((b) => b.hasVerifiedOgl);
  const hasRawOgl = Boolean(doc.rawOglText?.trim());
  const requireKnownBook = options.requireKnownBook ?? true;

  if (!hasVerifiedBook && !hasRawOgl) {
    reasons.push(
      bookInfo.resolved.length > 0
        ? "Resolved source book lacks verified OGL notice"
        : "Missing or unverified OGL book notice",
    );
  } else if (bookInfo.resolved.length === 0 && requireKnownBook) {
    const label =
      bookInfo.unresolved.length > 0
        ? `Unresolved source book: ${bookInfo.unresolved.join(", ")}`
        : "No source book matched existing _book.yaml metadata";
    reasons.push(label);
  }
  return reasons;
}

function summarizeDiff(doc, existing) {
  const diff = analyzeTokenDiff(
    tokenizeRules(existing.body),
    tokenizeRules(doc.markdown),
  );
  return {
    existingHash: existing.bodyHash,
    incomingHash: shortSha256(doc.markdown),
    sourceWords: diff.sourceWords,
    entryWords: diff.entryWords,
    missingWords: diff.missingWords,
    extraWords: diff.extraWords,
    recall: diff.recall,
    precision: diff.precision,
    changedNumbers: diff.changedNumbers,
    changedNegations: diff.changedNegations,
    missingSamples: diff.missingSamples,
    extraSamples: diff.extraSamples,
  };
}

/**
 * Classify normalized source documents into `new`, `changed`, and `quarantined` buckets.
 */
export function classifyIncomingDocs(docs, existingIndex, options = {}) {
  const newItems = [];
  const changedItems = [];
  const quarantinedItems = [];

  for (const doc of docs ?? []) {
    const bookInfo = resolveDocBooks(doc, existingIndex.books);
    const match = findExistingMatch(doc, existingIndex);
    const reasons = collectQuarantineReasons(doc, bookInfo, options);

    if (reasons.length > 0) {
      quarantinedItems.push({
        doc,
        reasons,
        resolvedBooks: bookInfo.resolved,
        ...(match
          ? { matchedExisting: match.existing, matchedBy: match.matchedBy }
          : {}),
      });
      continue;
    }

    if (match) {
      changedItems.push({
        doc,
        existing: match.existing,
        matchedBy: match.matchedBy,
        resolvedBooks: bookInfo.resolved,
        diff: summarizeDiff(doc, match.existing),
      });
      continue;
    }

    newItems.push({
      doc,
      resolvedBooks: bookInfo.resolved,
    });
  }

  return {
    new: newItems,
    changed: changedItems,
    quarantined: quarantinedItems,
    summary: {
      total: (docs ?? []).length,
      newCount: newItems.length,
      changedCount: changedItems.length,
      quarantinedCount: quarantinedItems.length,
    },
  };
}

function escapeCell(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n+/g, " ");
}

function renderQuarantinedSection(items) {
  if (items.length === 0) return "## Quarantined\n\n_None._";
  const rows = items.map(
    (item) =>
      `| ${escapeCell(item.doc.id)} | ${escapeCell(item.doc.title)} | ${escapeCell(item.doc.source)} | ${escapeCell(item.reasons.join("; "))} |`,
  );
  return [
    "## Quarantined",
    "",
    "| ID | Title | Source | Reasons |",
    "| --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

function renderChangedSection(items) {
  if (items.length === 0) return "## Changed (Existing Matches)\n\n_None._";
  const rows = items.map((item) => {
    const recallPct = `${(item.diff.recall * 100).toFixed(1)}%`;
    const drift = [
      ...item.diff.changedNumbers.map((n) => `num:${n}`),
      ...item.diff.changedNegations.map((n) => `neg:${n}`),
    ];
    const driftText = drift.length > 0 ? drift.join(", ") : "none";
    return `| ${escapeCell(item.doc.id)} | ${escapeCell(item.matchedBy)} | ${escapeCell(item.existing.relPath)} | ${recallPct} | ${escapeCell(driftText)} |`;
  });
  return [
    "## Changed (Existing Matches)",
    "",
    "| ID | Matched By | Existing Path | Recall | Drift |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

function renderNewSection(items) {
  if (items.length === 0) return "## New (Ready for Onboarding)\n\n_None._";
  const rows = items.map((item) => {
    const bookSlugs =
      item.resolvedBooks.map((b) => b.slug).join(", ") || "none";
    return `| ${escapeCell(item.doc.id)} | ${escapeCell(item.doc.title)} | ${escapeCell(item.doc.source)} | ${escapeCell(bookSlugs)} |`;
  });
  return [
    "## New (Ready for Onboarding)",
    "",
    "| ID | Title | Source | Verified Books |",
    "| --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

/**
 * Render a Markdown summary table and itemized quarantine report for PR review.
 */
export function renderQuarantineReport(result) {
  const { total, newCount, changedCount, quarantinedCount } = result.summary;
  return [
    "# Source Import Coverage & Quarantine Report",
    "",
    "| Bucket | Count |",
    "| --- | --- |",
    `| New (onboarding) | ${newCount} |`,
    `| Changed (existing match) | ${changedCount} |`,
    `| Quarantined | ${quarantinedCount} |`,
    `| Total | ${total} |`,
    "",
    renderQuarantinedSection(result.quarantined),
    "",
    renderChangedSection(result.changed),
    "",
    renderNewSection(result.new),
    "",
  ].join("\n");
}
