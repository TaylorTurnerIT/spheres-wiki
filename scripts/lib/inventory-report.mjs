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
    "These source paragraphs are candidate gaps: fewer than 30% of their four-word runs are in any content file. A reworded rule can be listed here, and a paragraph that is only partly lost can be left out. A listed paragraph can belong to a page or item that is `ported`. Check it against the content before you port it. Tables, paragraphs under 12 words, and alternate version tabs are not checked. The full list with line numbers is in `text_gaps` in the JSON file.",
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
      .filter((item) => item.status === "unverified")
      .map(
        (item) =>
          `| \`${page.slug}\` | ${item.name} | ${item.unmatched_paragraphs} |`,
      ),
  );
  if (rows.length === 0) return [];
  return [
    "## Unverified Items",
    "",
    "The archive has no block under the name of each item, and the text check does not find some rules paragraphs of the page in its files. These items are not confirmed as `ported` or as gaps. A person must check them. Page status does not count them.",
    "",
    "| Page | Item | Page paragraphs not in its own files |",
    "|---|---|---:|",
    ...rows,
    "",
  ];
}

function excludedSection(pages) {
  const rows = pages.flatMap((page) =>
    (page.items ?? [])
      .filter((item) => item.excluded_status)
      .map(
        (item) =>
          `| \`${page.slug}\` | ${item.name} | ${page.status} | ${item.excluded_status} |`,
      ),
  );
  if (rows.length === 0) return [];
  return [
    "## Items on Excluded Pages",
    "",
    "These items are on hub (`meta`) pages, which repeat other pages, on pages outside Spheres scope, or only send the reader to another page. They are not counted as open work. The last column is the status before exclusion.",
    "",
    "| Page | Item | Page status | Was |",
    "|---|---|---|---|",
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
    ...excludedSection(inv.pages),
  ];
}
