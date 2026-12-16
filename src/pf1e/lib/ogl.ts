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

/** @public Site-level options for OGL Section 15 grouping and matching. */
export interface OglOptions {
  /** Preferred publisher sort order; unlisted publishers sort alphabetically. */
  readonly publisherOrder?: readonly string[];
  /** Book slug -> alternate Section 15 title phrasings recognized in legal.md. */
  readonly legalTitleAliases?: Readonly<Record<string, readonly string[]>>;
  /** Pattern identifying community/non-commercial publishers exempt from OGL notices. */
  readonly communityPublisherPattern?: RegExp;
  /** Heading marking the start of Section 15 in legal.md. */
  readonly section15Heading?: string;
  /** Heading marking the end of Section 15 in legal.md. */
  readonly section15EndHeading?: string;
}

const DEFAULT_COMMUNITY_PUBLISHER_RE = /\(Community\)$/;
const DEFAULT_SECTION_15_HEADING = "## Section 15:";
const DEFAULT_SECTION_15_END_HEADING = "## Website Policies";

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
  options?: Pick<OglOptions, "communityPublisherPattern">,
): boolean {
  if (!hasEntries) return false;
  if (book.staged === true) return false;
  if (book.slug === "__built-in__") return false;
  const communityRe =
    options?.communityPublisherPattern ?? DEFAULT_COMMUNITY_PUBLISHER_RE;
  if (communityRe.test(book.publisher.trim())) return false;
  return true;
}

function extractSection15Text(
  legalMd: string,
  options?: Pick<OglOptions, "section15Heading" | "section15EndHeading">,
): string {
  const startHeading = options?.section15Heading ?? DEFAULT_SECTION_15_HEADING;
  const endHeading =
    options?.section15EndHeading ?? DEFAULT_SECTION_15_END_HEADING;
  const start = legalMd.indexOf(startHeading);
  if (start === -1) return legalMd;
  const end = legalMd.indexOf(endHeading, start);
  return end === -1 ? legalMd.slice(start) : legalMd.slice(start, end);
}

function normalizedSection15Lines(
  legalMd: string,
  options?: Pick<OglOptions, "section15Heading" | "section15EndHeading">,
): string[] {
  return extractSection15Text(legalMd, options)
    .split(/\n+/)
    .map((line) => normalizeOglTitle(line))
    .filter(Boolean);
}

function candidateTitlesForBook(
  book: BookMeta,
  legalTitleAliases?: Readonly<Record<string, readonly string[]>>,
): string[] {
  const aliases = legalTitleAliases?.[book.slug] ?? [];
  return [book.title, ...aliases].map(normalizeOglTitle).filter(Boolean);
}

export function isBookCoveredInLegalMd(
  book: BookMeta,
  legalMd: string,
  section15Lines?: string[],
  options?: Pick<
    OglOptions,
    "legalTitleAliases" | "section15Heading" | "section15EndHeading"
  >,
): boolean {
  const lines = section15Lines ?? normalizedSection15Lines(legalMd, options);
  const candidates = candidateTitlesForBook(book, options?.legalTitleAliases);
  return candidates.some((candidate) =>
    lines.some((line) => line.includes(candidate)),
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

function comparePublishers(
  a: string,
  b: string,
  publisherOrder: readonly string[] = [],
): number {
  const ia = publisherOrder.indexOf(a);
  const ib = publisherOrder.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b);
}

export function buildAutoOglGroups(
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  legalMd: string,
  liveSlugs: Set<string>,
  options?: OglOptions,
): AutoOglGroup[] {
  const section15Lines = normalizedSection15Lines(legalMd, options);
  const byPublisher = new Map<string, AutoOglNotice[]>();

  for (const book of bookMetaMap.values()) {
    if (!isCommercialOglBook(book, liveSlugs.has(book.slug), options)) continue;
    const notice = book.oglNotice?.trim();
    if (!notice) continue;
    if (isBookCoveredInLegalMd(book, legalMd, section15Lines, options)) {
      continue;
    }

    const list = byPublisher.get(book.publisher) ?? [];
    list.push({ slug: book.slug, title: book.title, notice });
    byPublisher.set(book.publisher, list);
  }

  return [...byPublisher.entries()]
    .sort(([pubA], [pubB]) =>
      comparePublishers(pubA, pubB, options?.publisherOrder),
    )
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
  options?: OglOptions,
): BookMeta[] {
  const section15Lines = normalizedSection15Lines(legalMd, options);
  const missing: BookMeta[] = [];

  for (const book of bookMetaMap.values()) {
    if (!isCommercialOglBook(book, liveSlugs.has(book.slug), options)) continue;
    if (book.oglNotice?.trim()) continue;
    if (!isBookCoveredInLegalMd(book, legalMd, section15Lines, options)) {
      missing.push(book);
    }
  }

  return missing.sort((a, b) => a.slug.localeCompare(b.slug));
}
