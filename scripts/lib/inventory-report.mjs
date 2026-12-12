/** Markdown sections that list what is still missing from the wiki. */

const OPEN_STATUSES = new Set(["missing", "partial"]);
const FAVORED_CLASS_RE = /favou?red class|\bfcb\b/i;

function isFavoredClassBonus(item) {
  return FAVORED_CLASS_RE.test(`${item.section ?? ""} ${item.name}`);
}

function openItems(page) {
  return (page.items ?? []).filter((item) => OPEN_STATUSES.has(item.status));
}

/** One row per category: open items, how many are favored class bonuses. */
function tallyOpenItems(pages) {
  const rows = new Map();
  for (const page of pages) {
    const open = openItems(page);
    if (open.length === 0) continue;
    const row = rows.get(page.category) ?? { items: 0, fcb: 0, slugs: [] };
    row.items += open.length;
    row.fcb += open.filter(isFavoredClassBonus).length;
    row.slugs.push(`${page.slug} (${open.length})`);
    rows.set(page.category, row);
  }
  return [...rows].sort((a, b) => b[1].items - a[1].items);
}

function openItemSection(pages) {
  const rows = tallyOpenItems(pages).map(
    ([category, row]) =>
      `| ${category} | ${row.items} | ${row.fcb} | ${row.items - row.fcb} | ${row.slugs.length} | ${row.slugs.join(", ")} |`,
  );
  return [
    "## Open Items by Category",
    "",
    "Open means `missing` or `partial`. The favored class bonus column counts items whose name or section names a favored class bonus.",
    "",
    "| Category | Open Items | Favored Class Bonuses | Other | Pages | Pages (open items) |",
    "|---|---:|---:|---:|---:|---|",
    ...rows,
    "",
  ];
}

function rulesCount(row) {
  return row.paragraphs.filter((paragraph) => paragraph.kind === "rules")
    .length;
}

function textGapSection(textGaps) {
  if (!textGaps) return [];
  const rows = textGaps.pages
    .map((row) => ({ ...row, rules: rulesCount(row) }))
    .filter((row) => row.rules > 0)
    .sort((a, b) => b.rules - a.rules || a.slug.localeCompare(b.slug))
    .map((row) => `| \`${row.slug}\` | ${row.category} | ${row.rules} |`);
  const kinds = Object.entries(textGaps.by_kind).map(
    ([kind, count]) => `| ${kind} | ${count} |`,
  );
  return [
    "## Missing Source Paragraphs",
    "",
    "These source paragraphs are in no content file, also where the page or item is `ported`. Tables are not checked. The full list with line numbers is in `text_gaps` in the JSON file.",
    "",
    "| Kind | Paragraphs |",
    "|---|---:|",
    ...kinds,
    "",
    "| Page with missing rules paragraphs | Category | Paragraphs |",
    "|---|---|---:|",
    ...rows,
    "",
  ];
}

function alternateVersionSection(versions) {
  if (!versions?.length) return [];
  return [
    "## Alternate Book Versions Not Ported",
    "",
    "| Page | Book tab | Share of its text in the wiki |",
    "|---|---|---:|",
    ...versions.map(
      (row) => `| \`${row.slug}\` | ${row.version} | ${row.coverage} |`,
    ),
    "",
  ];
}

function editionGapSection(gaps) {
  if (!gaps?.length) return [];
  return [
    "## Editions Without an Entry",
    "",
    "A page tab for one book defines these names, but only the other book has an entry. The text can differ between the two books.",
    "",
    "| Page | Book without an entry | Name | Entry exists in |",
    "|---|---|---|---|",
    ...gaps.map(
      (gap) =>
        `| \`${gap.slug}\` | \`${gap.book}\` | ${gap.name} | \`${gap.other_book}\` |`,
    ),
    "",
  ];
}

function unverifiedSection(pages) {
  const rows = pages.flatMap((page) =>
    (page.items ?? [])
      .filter((item) => item.unverified)
      .map((item) => `| \`${page.slug}\` | ${item.name} | ${item.status} |`),
  );
  if (rows.length === 0) return [];
  return [
    "## Items Not Checked Against Text",
    "",
    "These items match a whole page, and the archive has no block under their name. They are `partial` when the page has a missing rules paragraph.",
    "",
    "| Page | Item | Status |",
    "|---|---|---|",
    ...rows,
    "",
  ];
}

export function renderGapSections(inv) {
  return [
    ...openItemSection(inv.pages),
    ...textGapSection(inv.text_gaps),
    ...editionGapSection(inv.edition_gaps),
    ...alternateVersionSection(inv.alternate_versions),
    ...unverifiedSection(inv.pages),
  ];
}
