#!/usr/bin/env node
/**
 * Exports all original-Wikidot self-conflicts (`verdict === "mismatch"` with
 * `exactOnPage` set in `docs/entry-validation-proof.jsonl`) into a clean,
 * deterministic Markdown report (`docs/wikidot-self-conflicts-report.md`).
 *
 * Usage:
 *   bun scripts/generate-self-conflicts-report.mjs [--dry-run | --write]
 *     [--archive-dir <dir>] [--proof <file>] [--inventory <file>] [--output <file>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  findSourceBlocks,
  normalizeText,
  parseSourcePage,
} from "./lib/inventory-evidence.mjs";
import { extractTabSlices } from "./lib/inventory-siblings.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_PROOF_PATH = path.join(
  REPO_ROOT,
  "docs/entry-validation-proof.jsonl",
);
const DEFAULT_INVENTORY_PATH = path.join(
  REPO_ROOT,
  "docs/wikidot-inventory.json",
);
const DEFAULT_OUTPUT_PATH = path.join(
  REPO_ROOT,
  "docs/wikidot-self-conflicts-report.md",
);
const ARCHIVE_CANDIDATES = [
  "/tmp/spheresofpower-wikidot-archive/pages",
  path.resolve(REPO_ROOT, "../spheresofpower-wikidot-archive/pages"),
];

const CHROME_LINE_RE =
  /^\s*(?:\[\[\/?(?:div|tab|tabview|module|collapsible|span|size|a|f<|f>|note)\b[^\]]*\]\]|-{4,})\s*$/i;
const MAX_EXCERPT_CHARS = 400;

function compareCodePoint(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function resolveArchiveDir(explicitDir) {
  if (explicitDir) {
    const resolved = path.resolve(explicitDir);
    return fs.existsSync(resolved) ? resolved : null;
  }
  for (const candidate of ARCHIVE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** Parse a JSONL validation proof file into an array of records. */
export function readProofRecords(proofPath) {
  const raw = fs.readFileSync(proofPath, "utf8");
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function exactLookupKey(page, repoPath, id) {
  return `${page}::${repoPath ?? ""}::${id}`;
}

/** Index `exact` and `equivalent` proof records by `(page, repoPath, id)`. */
export function buildExactLookup(records) {
  const byFullKey = new Map();
  const byPageAndId = new Map();
  for (const rec of records) {
    if (rec.verdict !== "exact" && rec.verdict !== "equivalent") continue;
    const fullKey = exactLookupKey(rec.page, rec.repoPath, rec.id);
    if (!byFullKey.has(fullKey)) byFullKey.set(fullKey, rec);
    const shortKey = `${rec.page}::${rec.id}`;
    if (!byPageAndId.has(shortKey)) byPageAndId.set(shortKey, rec);
  }
  return { byFullKey, byPageAndId };
}

function lookupExactRecord(lookup, record) {
  const fullKey = exactLookupKey(
    record.exactOnPage,
    record.repoPath,
    record.id,
  );
  return (
    lookup.byFullKey.get(fullKey) ??
    lookup.byPageAndId.get(`${record.exactOnPage}::${record.id}`) ??
    null
  );
}

/** Collect `mismatch` and `minor-drift` self-conflict summaries from proof records. */
export function collectSelfConflicts(records) {
  const lookup = buildExactLookup(records);
  const mismatches = [];
  const minorDrifts = [];
  const minorDriftPairs = new Set();

  for (const rec of records) {
    if (!rec.exactOnPage) continue;
    if (rec.verdict === "mismatch") {
      mismatches.push({
        mismatch: rec,
        exact: lookupExactRecord(lookup, rec),
      });
    } else if (rec.verdict === "minor-drift") {
      minorDrifts.push(rec);
      minorDriftPairs.add(`${rec.page}\0${rec.exactOnPage}`);
    }
  }

  return {
    mismatches,
    minorDriftCount: minorDrifts.length,
    minorDriftPairCount: minorDriftPairs.size,
  };
}

function compareConflictsInPair(a, b) {
  const lineA = a.mismatch.sourceLine ?? Number.MAX_SAFE_INTEGER;
  const lineB = b.mismatch.sourceLine ?? Number.MAX_SAFE_INTEGER;
  return (
    lineA - lineB ||
    compareCodePoint(a.mismatch.id, b.mismatch.id) ||
    compareCodePoint(a.mismatch.name, b.mismatch.name)
  );
}

function comparePairGroups(a, b) {
  return (
    b.items.length - a.items.length ||
    compareCodePoint(a.page, b.page) ||
    compareCodePoint(a.exactOnPage, b.exactOnPage)
  );
}

/** Group self-conflicts by `(page, exactOnPage)` sorted by count descending. */
export function groupSelfConflicts(conflicts) {
  const byPair = new Map();
  for (const entry of conflicts) {
    const { page, exactOnPage } = entry.mismatch;
    const key = `${page}\0${exactOnPage}`;
    let group = byPair.get(key);
    if (!group) {
      group = { page, exactOnPage, items: [] };
      byPair.set(key, group);
    }
    group.items.push(entry);
  }
  const groups = [...byPair.values()];
  for (const group of groups) {
    group.items.sort(compareConflictsInPair);
  }
  groups.sort(comparePairGroups);
  return groups;
}

function cleanBlockLines(lines) {
  return lines
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "" && !CHROME_LINE_RE.test(line));
}

function splitSentences(text) {
  return text
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z(*[])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function clipText(text, maxLen = MAX_EXCERPT_CHARS) {
  if (text.length <= maxLen) return text;
  const cut = text.lastIndexOf(" ", maxLen);
  const slice = text.slice(0, cut > maxLen * 0.6 ? cut : maxLen).trimEnd();
  return `${slice} …`;
}

function buildExcerptFromIndex(sentences, start, maxLen) {
  const prefix = start > 0 ? "… " : "";
  let acc = prefix;
  for (let idx = start; idx < sentences.length; idx++) {
    const next =
      acc === prefix
        ? `${prefix}${sentences[idx]}`
        : `${acc}\n${sentences[idx]}`;
    if (next.length > maxLen && acc !== prefix) return `${acc} …`;
    acc = next;
    if (acc.length >= maxLen) return clipText(acc, maxLen);
  }
  return acc;
}

/** Extract short side-by-side excerpts focused on the first differing sentence. */
export function focusExcerpt(
  leftRawLines,
  rightRawLines,
  maxLen = MAX_EXCERPT_CHARS,
) {
  const lFull = cleanBlockLines(leftRawLines).join("\n");
  const rFull = cleanBlockLines(rightRawLines).join("\n");
  if (lFull.length <= maxLen && rFull.length <= maxLen) {
    return [lFull, rFull];
  }
  const lSent = splitSentences(lFull);
  const rSent = splitSentences(rFull);
  let divergeIdx = 0;
  while (
    divergeIdx < lSent.length &&
    divergeIdx < rSent.length &&
    normalizeText(lSent[divergeIdx]) === normalizeText(rSent[divergeIdx])
  ) {
    divergeIdx++;
  }
  const minLen = Math.min(lSent.length, rSent.length);
  const start =
    minLen === 0 ? 0 : Math.min(divergeIdx, Math.max(0, minLen - 1));
  return [
    buildExcerptFromIndex(lSent, start, maxLen),
    buildExcerptFromIndex(rSent, start, maxLen),
  ];
}

function createArchiveReader(inventoryPages, archiveDir) {
  const pageBySlug = new Map(
    (inventoryPages ?? []).map((page) => [page.slug, page]),
  );
  const parsedCache = new Map();

  return (slug) => {
    if (!parsedCache.has(slug)) {
      const page = pageBySlug.get(slug) ?? null;
      const fileName = page?.file ?? `${slug}.txt`;
      const fullPath = path.join(archiveDir, fileName);
      const raw = fs.existsSync(fullPath)
        ? fs.readFileSync(fullPath, "utf8")
        : "";
      parsedCache.set(slug, {
        page,
        fileName,
        raw,
        parsed: parseSourcePage(raw),
        tabSlices: extractTabSlices(raw),
      });
    }
    return parsedCache.get(slug);
  };
}

function itemMatchesRepoPath(item, repoPath) {
  if (!repoPath) return true;
  if (item.repo_path === repoPath) return true;
  return Boolean(item.sibling_paths?.some((s) => s.repo_path === repoPath));
}

function locateBlockLines(archiveEntry, record) {
  const { page, parsed, tabSlices } = archiveEntry;
  const tabRaw = record.tab ? tabSlices?.get(record.tab) : null;
  const targetParsed = tabRaw ? parseSourcePage(tabRaw) : parsed;
  if (!targetParsed.lines.length) return [];
  const invItem = page?.items?.find(
    (item) =>
      item.id === record.id && itemMatchesRepoPath(item, record.repoPath),
  ) ?? { id: record.id, name: record.name };
  const blocks = findSourceBlocks(targetParsed, invItem);
  const matched =
    blocks.find((block) => block.line === record.sourceLine) ?? blocks[0];
  if (matched) {
    return targetParsed.lines.slice(matched.line - 1, matched.endLine);
  }
  if (record.sourceLine != null && record.sourceLine > 0) {
    const start = record.sourceLine - 1;
    return targetParsed.lines.slice(start, start + 8);
  }
  return [];
}

function headingAnchor(page, exactOnPage, count) {
  return `${page}-vs-${exactOnPage}-${count}`
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/\s+/g, "-");
}

function escapeTableCell(text) {
  if (!text) return "_(unavailable)_";
  return text
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("|", "\\|")
    .replace(/\r?\n/g, "<br>");
}

function formatCodeList(items, limit = 6) {
  if (!items?.length) return null;
  const shown = items.slice(0, limit).map((val) => `\`${val}\``);
  const more = items.length > limit ? ` (+${items.length - limit} more)` : "";
  return `${shown.join(", ")}${more}`;
}

function formatLocationLabel(slug, fileName, line, suffix = "") {
  const lineStr = line != null ? `L${line}` : "L?";
  const tail = suffix ? `, ${suffix}` : "";
  return `\`${slug}\` (\`${fileName}\`, ${lineStr}${tail})`;
}

function formatColumnHeader(slug, line, verdictSuffix = "") {
  const lineStr = line != null ? `L${line}` : "L?";
  const suffix = verdictSuffix ? `, ${verdictSuffix}` : "";
  return `\`${slug}\` (${lineStr}${suffix})`;
}

function renderSummaryTable(groups) {
  const lines = [
    "## Page Pair Summary",
    "",
    "| # | Mismatching Page | Canonical Page | Conflicts | Number Diffs | Negation Diffs | Sample Entries |",
    "|---:|---|---|---:|---:|---:|---|",
  ];
  groups.forEach((group, idx) => {
    const numDiffs = group.items.filter(
      (item) => item.mismatch.changedNumbers?.length,
    ).length;
    const negDiffs = group.items.filter(
      (item) => item.mismatch.changedNegations?.length,
    ).length;
    const samples = group.items
      .slice(0, 3)
      .map((item) => `\`${item.mismatch.id}\``)
      .join(", ");
    const extra = group.items.length > 3 ? ", …" : "";
    const anchor = headingAnchor(
      group.page,
      group.exactOnPage,
      group.items.length,
    );
    lines.push(
      `| ${idx + 1} | [\`${group.page}\`](#${anchor}) | \`${group.exactOnPage}\` | ${group.items.length} | ${numDiffs} | ${negDiffs} | ${samples}${extra} |`,
    );
  });
  lines.push("");
  return lines;
}

function renderDiffBullets(mismatch) {
  const lines = [];
  const nums = formatCodeList(mismatch.changedNumbers);
  if (nums) lines.push(`- **Changed numbers/dice/levels:** ${nums}`);
  const negs = formatCodeList(mismatch.changedNegations);
  if (negs) lines.push(`- **Changed negations:** ${negs}`);
  const missing = formatCodeList(mismatch.missingSamples, 4);
  if (missing) {
    lines.push(
      `- **On mismatching page only (missing from canonical):** ${missing}`,
    );
  }
  const extra = formatCodeList(mismatch.extraSamples, 4);
  if (extra) {
    lines.push(
      `- **On canonical page only (missing from mismatching):** ${extra}`,
    );
  }
  return lines;
}

function renderConflictItem(item) {
  const { mismatch, exact, leftFile, rightFile, leftExcerpt, rightExcerpt } =
    item;
  const exactLine = exact?.sourceLine ?? null;
  const exactVerdict = exact?.verdict ?? "exact";
  const precisionStr =
    mismatch.precision != null ? String(mismatch.precision) : "n/a";

  return [
    `### ${mismatch.name} (\`${mismatch.id}\`)`,
    "",
    `- **Pages:** ${formatLocationLabel(mismatch.page, leftFile, mismatch.sourceLine)} vs ${formatLocationLabel(mismatch.exactOnPage, rightFile, exactLine, exactVerdict)}`,
    `- **Token match:** recall \`${mismatch.recall}\`, precision \`${precisionStr}\` (${mismatch.sourceWords} vs ${mismatch.entryWords} words)`,
    ...renderDiffBullets(mismatch),
    "",
    `| ${formatColumnHeader(mismatch.page, mismatch.sourceLine)} | ${formatColumnHeader(mismatch.exactOnPage, exactLine, exactVerdict)} |`,
    "|---|---|",
    `| ${escapeTableCell(leftExcerpt)} | ${escapeTableCell(rightExcerpt)} |`,
    "",
  ];
}

function renderGroupSection(group) {
  const lines = [
    `## \`${group.page}\` vs \`${group.exactOnPage}\` (${group.items.length})`,
    "",
    `Mismatching archive file: \`${group.leftFile}\` — Canonical archive file: \`${group.rightFile}\``,
    "",
  ];
  for (const item of group.items) {
    lines.push(...renderConflictItem(item));
  }
  return lines;
}

/** Render the Markdown self-conflicts report from grouped entries and counts. */
export function renderSelfConflictsReport({
  groups,
  totalMismatches,
  minorDriftCount,
  minorDriftPairCount,
}) {
  const lines = [
    "# Original Wikidot Self-Conflicts Report",
    "",
    `This report lists all **${totalMismatches}** rule-altering \`mismatch\` self-conflicts across **${groups.length}** page pairs in \`docs/entry-validation-proof.jsonl\`.`,
    "",
    "In each entry below, the mismatching Wikidot archive page (`page`) conflicts with another Wikidot archive page (`exactOnPage`) whose text matches our validated repository Markdown (`exact` or `equivalent`). Page pairs are sorted by conflict count descending.",
    "",
    `> **Note on \`minor-drift\`:** An additional **${minorDriftCount}** \`minor-drift\` entries across **${minorDriftPairCount}** page pairs also set \`exactOnPage\`. Those entries differ only in minor wording, punctuation, or whitespace without changed numbers, negations, or large omissions, and are omitted from the sections below.`,
    "",
    ...renderSummaryTable(groups),
  ];

  for (const group of groups) {
    lines.push(...renderGroupSection(group));
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

function enrichConflictItem(entry, readArchive) {
  const { mismatch, exact } = entry;
  const leftArchive = readArchive(mismatch.page);
  const rightArchive = readArchive(mismatch.exactOnPage);
  const leftLines = locateBlockLines(leftArchive, mismatch);
  const rightLines = locateBlockLines(
    rightArchive,
    exact ?? {
      id: mismatch.id,
      name: mismatch.name,
      repoPath: mismatch.repoPath,
      sourceLine: null,
    },
  );
  const [leftExcerpt, rightExcerpt] = focusExcerpt(leftLines, rightLines);
  return {
    ...entry,
    leftFile: leftArchive.fileName,
    rightFile: rightArchive.fileName,
    leftExcerpt,
    rightExcerpt,
  };
}

/** Build grouped conflict data and render the Markdown report. */
export function buildSelfConflictsReport({
  proofPath = DEFAULT_PROOF_PATH,
  inventoryPath = DEFAULT_INVENTORY_PATH,
  archiveDir,
}) {
  const records = readProofRecords(proofPath);
  const inventory = JSON.parse(fs.readFileSync(inventoryPath, "utf8"));
  const readArchive = createArchiveReader(inventory.pages, archiveDir);
  const { mismatches, minorDriftCount, minorDriftPairCount } =
    collectSelfConflicts(records);

  const enriched = mismatches.map((entry) =>
    enrichConflictItem(entry, readArchive),
  );
  const groups = groupSelfConflicts(enriched).map((group) => ({
    ...group,
    leftFile: group.items[0]?.leftFile ?? `${group.page}.txt`,
    rightFile: group.items[0]?.rightFile ?? `${group.exactOnPage}.txt`,
  }));

  const markdown = renderSelfConflictsReport({
    groups,
    totalMismatches: enriched.length,
    minorDriftCount,
    minorDriftPairCount,
  });

  return {
    markdown,
    totalMismatches: enriched.length,
    pairCount: groups.length,
    minorDriftCount,
    minorDriftPairCount,
  };
}

function main() {
  const { values } = parseArgs({
    options: {
      write: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "archive-dir": { type: "string" },
      proof: { type: "string" },
      inventory: { type: "string" },
      output: { type: "string" },
    },
  });

  const archiveDir = resolveArchiveDir(values["archive-dir"]);
  if (!archiveDir) {
    console.error(
      "ERROR: Wikidot archive directory not found. Pass --archive-dir <path>.",
    );
    process.exit(1);
  }

  const proofPath = values.proof
    ? path.resolve(values.proof)
    : DEFAULT_PROOF_PATH;
  const inventoryPath = values.inventory
    ? path.resolve(values.inventory)
    : DEFAULT_INVENTORY_PATH;
  const outputPath = values.output
    ? path.resolve(values.output)
    : DEFAULT_OUTPUT_PATH;

  const result = buildSelfConflictsReport({
    proofPath,
    inventoryPath,
    archiveDir,
  });

  console.log(
    `Exported ${result.totalMismatches} mismatch self-conflicts across ${result.pairCount} page pairs (${result.minorDriftCount} minor-drift across ${result.minorDriftPairCount} pairs noted).`,
  );

  if (!values.write || values["dry-run"]) return;

  fs.writeFileSync(outputPath, result.markdown, "utf8");
  console.log(
    `Wrote ${outputPath} (${(Buffer.byteLength(result.markdown) / 1024).toFixed(1)} KB).`,
  );
}

const isEntrypoint =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) main();
