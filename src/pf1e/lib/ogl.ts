import type { CoreBookMeta as BookMeta } from "@/core/contracts/entryPlugin";

interface AutoOglNotice {
  slug: string;
  title: string;
  notice: string;
}

interface AutoOglGroup {
  publisher: string;
  slug: string;
  notices: AutoOglNotice[];
}

const COMMUNITY_PUBLISHER_RE = /\(Community\)$/;

const PUBLISHER_ORDER = [
  "Drop Dead Studios",
  "Diamond Recreational Studios",
  "Studio M—",
  "Lost Spheres Publishing",
];

// Existing Section 15 lines in legal.md use slightly different punctuation or
// title phrasing than _book.yaml for these five books.
const LEGAL_TITLE_ALIASES: Record<string, readonly string[]> = {
  "crimson-dancers-handbook": ["The Crimson Dancer"],
  "inventors-handbook": ["The Inventor's Handbook"],
  "pathfinder-core-rulebook": ["Pathfinder RPG Core Rulebook"],
  "spheres-apocrypha-alchemy-poisons-2": [
    "Spheres Apocrypha: Alchemical Poisons 2",
  ],
  "spheres-apocrypha-radiant-and-righteous": [
    "Spheres Apocrypha: Radiant and Righteous",
  ],
};

export function normalizeOglTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/&/g, " and ")
    .replace(/\u2014/g, " ")
    .replace(/^the\s+/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isCommercialOglBook(
  book: BookMeta,
  hasEntries: boolean,
): boolean {
  if (!hasEntries) return false;
  if (book.staged === true) return false;
  if (book.slug === "__built-in__") return false;
  if (COMMUNITY_PUBLISHER_RE.test(book.publisher.trim())) return false;
  return true;
}

function extractSection15Text(legalMd: string): string {
  const start = legalMd.indexOf("## Section 15:");
  if (start === -1) return legalMd;
  const end = legalMd.indexOf("## Website Policies", start);
  return end === -1 ? legalMd.slice(start) : legalMd.slice(start, end);
}

function normalizedSection15Lines(legalMd: string): string[] {
  return extractSection15Text(legalMd)
    .split(/\n+/)
    .map((line) => normalizeOglTitle(line))
    .filter(Boolean);
}

function candidateTitlesForBook(book: BookMeta): string[] {
  const aliases = LEGAL_TITLE_ALIASES[book.slug] ?? [];
  return [book.title, ...aliases].map(normalizeOglTitle).filter(Boolean);
}

export function isBookCoveredInLegalMd(
  book: BookMeta,
  legalMd: string,
  section15Lines = normalizedSection15Lines(legalMd),
): boolean {
  const candidates = candidateTitlesForBook(book);
  return candidates.some((candidate) =>
    section15Lines.some((line) => line.includes(candidate)),
  );
}

function publisherAnchorSlug(publisher: string): string {
  const normalized = publisher
    .toLowerCase()
    .replace(/\u2014/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `ogl-${normalized || "publisher"}`;
}

function comparePublishers(a: string, b: string): number {
  const ia = PUBLISHER_ORDER.indexOf(a);
  const ib = PUBLISHER_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b);
}

export function buildAutoOglGroups(
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  legalMd: string,
  liveSlugs: Set<string>,
): AutoOglGroup[] {
  const section15Lines = normalizedSection15Lines(legalMd);
  const byPublisher = new Map<string, AutoOglNotice[]>();

  for (const book of bookMetaMap.values()) {
    if (!isCommercialOglBook(book, liveSlugs.has(book.slug))) continue;
    const notice = book.oglNotice?.trim();
    if (!notice) continue;
    if (isBookCoveredInLegalMd(book, legalMd, section15Lines)) continue;

    const list = byPublisher.get(book.publisher) ?? [];
    list.push({ slug: book.slug, title: book.title, notice });
    byPublisher.set(book.publisher, list);
  }

  return [...byPublisher.entries()]
    .sort(([pubA], [pubB]) => comparePublishers(pubA, pubB))
    .map(([publisher, notices]) => ({
      publisher,
      slug: publisherAnchorSlug(publisher),
      notices: notices.sort((a, b) => a.title.localeCompare(b.title)),
    }));
}

export function findMissingOglBooks(
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  legalMd: string,
  liveSlugs: Set<string>,
): BookMeta[] {
  const section15Lines = normalizedSection15Lines(legalMd);
  const missing: BookMeta[] = [];

  for (const book of bookMetaMap.values()) {
    if (!isCommercialOglBook(book, liveSlugs.has(book.slug))) continue;
    if (book.oglNotice?.trim()) continue;
    if (!isBookCoveredInLegalMd(book, legalMd, section15Lines)) {
      missing.push(book);
    }
  }

  return missing.sort((a, b) => a.slug.localeCompare(b.slug));
}
