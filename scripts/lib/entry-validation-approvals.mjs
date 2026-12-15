/**
 * Hash-pinned approval manifest support for reviewed non-rule minor-drift items
 * in per-entry Wikidot archive validation.
 *
 * Approvals bind to `(page, id, repoPath, tab)` plus both `sourceHash` and
 * `entryHash` so any future edit to either the archive slice or the Markdown
 * entry automatically expires the approval back to unreviewed `minor-drift`.
 */
import fs from "node:fs";

const CATEGORY_LABELS = {
  "wikidot-typo-fix": "Wikidot spelling, grammar, or doubled-word fix",
  "editorial-or-citation":
    "Intentional source citation, errata link, or wiki note",
  "table-or-layout-formatting":
    "Markdown table, collapsible, or heading formatting",
  "edition-or-tab-variant": "Edition or alternate-tab wording alignment",
  "validator-slicing-artifact":
    "Verbatim content with validator slicing/markup boundary",
};

/** Stable lookup key for one proof record or approval manifest entry. */
function approvalKey(row) {
  return `${row.page}::${row.id}::${row.repoPath ?? ""}::${row.tab ?? ""}`;
}

function loadApprovalManifest(approvalsPath) {
  if (!approvalsPath || !fs.existsSync(approvalsPath)) return [];
  const parsed = JSON.parse(fs.readFileSync(approvalsPath, "utf8"));
  return Array.isArray(parsed?.entries) ? parsed.entries : [];
}

function indexApprovals(entries) {
  const byKey = new Map();
  for (const entry of entries) {
    byKey.set(approvalKey(entry), entry);
  }
  return byKey;
}

function matchesApprovalHashes(row, entry) {
  return (
    Boolean(row.sourceHash) &&
    Boolean(row.entryHash) &&
    entry.sourceHash === row.sourceHash &&
    entry.entryHash === row.entryHash
  );
}

function findStaleApprovals(entries, usedKeys, rowByKey) {
  const stale = [];
  for (const entry of entries) {
    const key = approvalKey(entry);
    if (usedKeys.has(key)) continue;
    const row = rowByKey.get(key);
    const status =
      row?.verdict === "minor-drift" && !row.exactOnPage
        ? "hash-changed"
        : "resolved-or-missing";
    stale.push({ page: entry.page, id: entry.id, status });
  }
  return stale;
}

/**
 * Annotate matching hash-pinned `minor-drift` proof records with `approved`.
 */
export function applyApprovedDrifts(
  results,
  approvalsPath,
  { checkStale = true } = {},
) {
  const entries = loadApprovalManifest(approvalsPath);
  if (entries.length === 0) {
    return { approvedCount: 0, staleApprovals: [] };
  }

  const byKey = indexApprovals(entries);
  const usedKeys = new Set();
  const rowByKey = new Map();
  let approvedCount = 0;

  for (const row of results) {
    const key = approvalKey(row);
    rowByKey.set(key, row);
    if (row.verdict !== "minor-drift" || row.exactOnPage) continue;
    const entry = byKey.get(key);
    if (!entry || !matchesApprovalHashes(row, entry)) continue;
    row.approved = { category: entry.category, reason: entry.reason };
    usedKeys.add(key);
    approvedCount++;
  }

  const staleApprovals = checkStale
    ? findStaleApprovals(entries, usedKeys, rowByKey)
    : [];
  return { approvedCount, staleApprovals };
}

/** Aggregate approved minor-drift counts by category directly from results. */
export function summarizeApprovedDrifts(results) {
  let approvedCount = 0;
  const byCategory = new Map();
  for (const row of results) {
    if (row.verdict !== "minor-drift" || row.exactOnPage || !row.approved) {
      continue;
    }
    approvedCount++;
    const cat = row.approved.category ?? "other";
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + 1);
  }
  return { approvedCount, byCategory };
}

function formatStaleLines(staleApprovals) {
  if (staleApprovals.length === 0) return [];
  const samples = staleApprovals
    .slice(0, 15)
    .map((s) => `\`${s.page}::${s.id}\` (${s.status})`)
    .join(", ");
  return ["", `- **Stale approvals (${staleApprovals.length}):** ${samples}`];
}

/** Render the Markdown breakdown section for approved minor-drift entries. */
export function formatApprovedDriftSection(byCategory, staleApprovals = []) {
  if (byCategory.size === 0 && staleApprovals.length === 0) return "";
  const lines = [
    "## Approved Minor-Drift Breakdown",
    "",
    "Reviewed non-rule drifts pinned by `(sourceHash, entryHash)` in `src/config/approved-entry-drifts.json`. Editing either the Wikidot archive slice or the repo Markdown entry automatically invalidates the approval back to unreviewed `minor-drift`.",
    "",
    "| Category | Meaning | Approved Entries |",
    "|---|---|---:|",
  ];
  const entries = [...byCategory.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  for (const [category, count] of entries) {
    const meaning = CATEGORY_LABELS[category] ?? category;
    lines.push(`| \`${category}\` | ${meaning} | ${count} |`);
  }
  lines.push(...formatStaleLines(staleApprovals), "");
  return lines.join("\n");
}
