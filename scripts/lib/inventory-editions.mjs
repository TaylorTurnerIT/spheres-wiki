/**
 * A page can show one tab per book. A name that has an entry for one of those
 * books, but not for the tab's own book, is not ported for that edition.
 */
import { normalizeText, trackTab } from "./inventory-evidence.mjs";

/** The bold line under a tab names its book. */
const BOOK_LINE_RE = /^\s*\*\*(.+?)\*\*\s*$/;
const DEFINITION_RE = /^\+{3,6}\*?\s+(.*)$/;

/** Compare names without qualifiers, apostrophes, hyphens, or spaces. */
export function editionKey(name) {
  const bare = String(name)
    .replace(/##[a-z0-9]+\|/gi, "")
    .replace(/\([^()]*\)|\[[^\]]*\]/g, "");
  return normalizeText(bare).replace(/ /g, "");
}

/** `Spheres of Influence` is a book tab; `Madness` is only a topic tab. */
function bookOfLine(line, tab, bookByTitle) {
  const title = normalizeText(line.match(BOOK_LINE_RE)?.[1] ?? "");
  return title.includes(normalizeText(tab))
    ? bookByTitle.get(title)
    : undefined;
}

/** Books that a heading cites by code, inside another book's tab. */
const CODE_BOOKS = new Map([
  ["ACS:SLB", "arcforge campaign setting spheres left behind"],
]);

function citedBook(title, bookByTitle) {
  const code = [...CODE_BOOKS.keys()].find((key) => title.includes(`[${key}]`));
  return code ? bookByTitle.get(CODE_BOOKS.get(code)) : undefined;
}

/** A heading may cite its book on the first line of its text instead. */
function readCitation(entry, line, bookByTitle) {
  if (!entry.pending || line.trim() === "") return;
  entry.pending.cited ??= citedBook(line, bookByTitle);
  entry.pending = null;
}

function readTabLine(entry, line, tab, bookByTitle) {
  entry.book ??= bookOfLine(line, tab, bookByTitle);
  const title = line.match(DEFINITION_RE)?.[1];
  if (!title) return readCitation(entry, line, bookByTitle);
  entry.pending = {
    name: title.trim(),
    cited: citedBook(title, bookByTitle),
  };
  entry.names.set(editionKey(title), entry.pending);
  return undefined;
}

/** The tabs of a page that are named after a book, with what each defines. */
function bookTabs(source, bookByTitle) {
  const tabs = new Map();
  let tab = null;
  for (const line of String(source).split(/\r?\n/)) {
    tab = trackTab(line, tab);
    if (!tab) continue;
    if (!tabs.has(tab)) tabs.set(tab, { tab, names: new Map() });
    readTabLine(tabs.get(tab), line, tab, bookByTitle);
  }
  return [...tabs.values()].filter((entry) => entry.book);
}

function tabGaps(own, tabs, namesByBook) {
  const holds = (book, key) => namesByBook.get(book)?.has(key);
  const rows = [];
  for (const [key, { name, cited }] of own.names) {
    const book = cited ?? own.book;
    if (!key || holds(book, key)) continue;
    const other = tabs.find(
      (entry) => entry.book !== own.book && holds(entry.book, key),
    );
    if (!other) continue;
    rows.push({
      tab: own.tab,
      book,
      key,
      name,
      other_book: other.book,
    });
  }
  return rows;
}

/** Names that another book tab's book holds but the tab's own book does not. */
export function findEditionGaps(source, bookByTitle, namesByBook) {
  const tabs = bookTabs(source, bookByTitle);
  return tabs.flatMap((own) => tabGaps(own, tabs, namesByBook));
}

/** An item listed under a tab that has no entry in the tab's book. */
export function markOtherEditions(items, gaps) {
  const open = new Map(gaps.map((gap) => [`${gap.tab}|${gap.key}`, gap]));
  for (const item of items ?? []) {
    const tab = String(item.section ?? "").split(" / ")[0];
    const gap = open.get(`${tab}|${editionKey(item.name)}`);
    if (!gap || item.status === "out-of-scope") continue;
    item.source_book = gap.book_title ?? item.source_book;
    if (item.status === "ported" && !item.evidence) {
      item.matched_path ??= item.repo_path;
    }
    item.status = item.repo_path ? "partial" : "missing";
    item.evidence = "other-edition";
  }
}
