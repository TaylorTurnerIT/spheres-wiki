/**
 * Favored Class Bonuses for class pages. The FCB articles are the single source
 * of truth: an article with the id `{name}-fcbs` feeds the class pages, and no
 * bonus text lives anywhere else.
 *
 * Two article layouts exist:
 * - one class: `{class}-fcbs` lists bonuses by race, as `**Race:** bonus`
 *   paragraphs, `### Race` headings, or "of any race" lists.
 * - many classes: `{group}-fcbs` (no class has that id) lists `**Class:** bonus`
 *   lines below one heading for each race.
 *
 * Plain text is read as an introduction only above the first bonus line. Later
 * text outside a race heading must start with "Note:" or "Wiki Note:".
 */
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { resolveEffectivePowerEdition } from "./contentPreferences";
import { systemIdKey } from "./systems";
import type { ArticleEntry, BookMeta, ClassEntry } from "./types";

export const FCB_SECTION_ID = "favored-class-bonuses";
export const FCB_SECTION_LABEL = "Favored Class Bonuses";

const ARTICLE_SUFFIX = "-fcbs";
const ANY_RACE = "Any race";
const LEAD_IN_RE = /can (?:also )?choose (?:from )?the following:$/;
const ANY_RACE_RE = /\bof any race can\b/;
const NAMED_RACE_RE = /^(.+?) can also choose/;
const NOTE_RE = /^(?:Wiki )?Note:/;

/** A node of the Markdown syntax tree, with the fields this parser reads. */
interface MdNode {
  type: string;
  value?: string;
  depth?: number;
  children?: MdNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

/** `name` is the bold lead-in of a line; `bonus` is verbatim Markdown. */
export type FcbLine =
  | { kind: "labelled"; heading?: string; name: string; bonus: string }
  | { kind: "listed"; race: string; bonus: string }
  | { kind: "prose"; heading?: string; bonus: string };

interface ParseState {
  source: string;
  /** Headings such as "Core Races" that only group race headings. */
  groupHeadings: ReadonlySet<MdNode>;
  heading?: string;
  /** Race named by the latest "... can choose the following:" sentence. */
  audience?: string;
  lines: FcbLine[];
}

export interface FcbRow {
  /** Race, as Markdown (some names carry a `<sup>` source mark). */
  race: string;
  bonus: string;
}

export interface FcbSource {
  article: ArticleEntry;
  rows: FcbRow[];
}

/** An article and its raw Markdown body. */
export interface FcbArticle {
  article: ArticleEntry;
  body: string;
}

function textOf(node: MdNode): string {
  if (node.type === "html") return "";
  return node.value ?? (node.children ?? []).map(textOf).join("");
}

function offsets(node: MdNode): { start: number; end: number } {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) {
    throw new Error(`Markdown node "${node.type}" has no source position`);
  }
  return { start, end };
}

function slice(state: ParseState, start: number, end: number): string {
  return state.source.slice(start, end).trim();
}

/** The `**Name:** bonus` or `**Name**: bonus` form of a paragraph. */
function labelledParts(
  state: ParseState,
  paragraph: MdNode,
): { name: string; bonus: string } | undefined {
  const [lead] = paragraph.children ?? [];
  if (lead?.type !== "strong") return undefined;
  const { start, end } = offsets(lead);
  const inner = slice(state, start + 2, end - 2);
  let bonusStart = end;
  if (!inner.endsWith(":")) {
    if (state.source[end] !== ":") {
      throw new Error(`Add a colon after the bold name: "${inner}"`);
    }
    bonusStart = end + 1;
  }
  const bonus = slice(state, bonusStart, offsets(paragraph).end);
  // A second line could be another bonus, so one bonus stays on one line.
  if (bonus.includes("\n")) {
    throw new Error(`Put a blank line between FCB lines: "${bonus}"`);
  }
  return { name: inner.replace(/:$/, "").trim(), bonus };
}

function audienceOf(leadIn: string): string {
  if (ANY_RACE_RE.test(leadIn)) return ANY_RACE;
  const race = NAMED_RACE_RE.exec(leadIn)?.[1];
  if (!race) throw new Error(`Cannot read the race from "${leadIn}"`);
  return race;
}

function readParagraph(state: ParseState, node: MdNode): void {
  const labelled = labelledParts(state, node);
  if (labelled) {
    state.lines.push({
      kind: "labelled",
      heading: state.heading,
      ...labelled,
    });
    return;
  }
  const text = textOf(node).trim();
  if (LEAD_IN_RE.test(text)) {
    state.audience = audienceOf(text);
    return;
  }
  const { start, end } = offsets(node);
  const bonus = slice(state, start, end);
  if (!state.heading) assertNotALostBonus(state.lines, bonus);
  state.lines.push({ kind: "prose", heading: state.heading, bonus });
}

/** Text outside a race heading is an introduction or a marked note. */
function assertNotALostBonus(lines: FcbLine[], text: string): void {
  if (NOTE_RE.test(text)) return;
  if (lines.some((line) => line.kind !== "prose")) {
    throw new Error(`Start this FCB text with "Note:" or fix it: "${text}"`);
  }
}

function readListItem(state: ParseState, item: MdNode): void {
  const [first, ...rest] = item.children ?? [];
  if (first?.type !== "paragraph" || rest.length > 0) {
    throw new Error("An FCB list item must be one line of text");
  }
  const labelled = labelledParts(state, first);
  if (labelled) {
    state.lines.push({
      kind: "labelled",
      heading: state.heading,
      ...labelled,
    });
    return;
  }
  const { start, end } = offsets(first);
  const bonus = slice(state, start, end);
  if (!state.audience) {
    throw new Error(`FCB list item has no race: "${bonus}"`);
  }
  state.lines.push({ kind: "listed", race: state.audience, bonus });
}

const BLOCK_READERS: Record<string, (state: ParseState, node: MdNode) => void> =
  {
    heading: (state, node) => {
      state.heading = state.groupHeadings.has(node)
        ? undefined
        : textOf(node).trim();
      state.audience = undefined;
    },
    paragraph: readParagraph,
    list: (state, node) => {
      for (const item of node.children ?? []) readListItem(state, item);
    },
    thematicBreak: () => {},
  };

/** A heading whose next heading is deeper groups races and names none. */
function findGroupHeadings(blocks: MdNode[]): Set<MdNode> {
  const headings = blocks.filter((block) => block.type === "heading");
  return new Set(
    headings.filter(
      (heading, at) => (headings[at + 1]?.depth ?? 0) > (heading.depth ?? 0),
    ),
  );
}

/** Every line of an FCB article body. Unknown block types throw. */
export function parseFcbBody(body: string): FcbLine[] {
  const source = body.replace(/\r\n/g, "\n");
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .parse(source) as MdNode;
  const blocks = tree.children ?? [];
  const groupHeadings = findGroupHeadings(blocks);
  const state: ParseState = { source, groupHeadings, lines: [] };
  for (const node of blocks) {
    const read = BLOCK_READERS[node.type];
    if (!read) throw new Error(`Unsupported "${node.type}" block in FCB text`);
    read(state, node);
  }
  return state.lines;
}

function nameKey(name: string): string {
  return name
    .replace(/<sup>.*?<\/sup>/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type ClassIndex = Map<string, ClassEntry[]>;

/** Classes of one system under their canonical id and their name. */
function indexClasses(classes: Iterable<ClassEntry>): ClassIndex {
  const index: ClassIndex = new Map();
  for (const cls of classes) {
    const keys = new Set([cls.canonicalId ?? cls.id, nameKey(cls.name)]);
    for (const key of keys) {
      const id = systemIdKey(cls.system, key);
      index.set(id, [...(index.get(id) ?? []), cls]);
    }
  }
  return index;
}

/** An edition-specific article does not feed a class of another edition. */
function editionAllows(
  article: ArticleEntry,
  cls: ClassEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): boolean {
  const edition = (entry: ArticleEntry | ClassEntry) =>
    resolveEffectivePowerEdition(
      bookMetaMap.get(entry.sourceBook),
      entry.edition,
      entry.system,
    );
  const articleEdition = edition(article);
  const classEdition = edition(cls);
  if (!articleEdition || !classEdition) return true;
  return articleEdition === classEdition;
}

type ClassRow = { classKey: string; row: FcbRow };

/** Rows of a one-class article: every line belongs to the article's class. */
function singleClassRows(classKey: string, lines: FcbLine[]): ClassRow[] {
  return lines.flatMap((line) => {
    if (line.kind === "labelled") {
      return [{ classKey, row: { race: line.name, bonus: line.bonus } }];
    }
    const race = line.kind === "listed" ? line.race : line.heading;
    // Prose above the first heading is an introduction, not a bonus.
    return race ? [{ classKey, row: { race, bonus: line.bonus } }] : [];
  });
}

/** Rows of a many-class article: `**Class:** bonus` below a race heading. */
function multiClassRows(lines: FcbLine[]): ClassRow[] {
  return lines.flatMap((line) => {
    if (line.kind === "prose" && (!line.heading || NOTE_RE.test(line.bonus))) {
      return [];
    }
    if (line.kind !== "labelled" || !line.heading) {
      throw new Error(
        `Expected "**Class:** bonus" below a race: ${line.bonus}`,
      );
    }
    const row = { race: line.heading, bonus: line.bonus };
    return [{ classKey: nameKey(line.name), row }];
  });
}

function articleRows(
  { article, body }: FcbArticle,
  classes: ClassIndex,
): ClassRow[] {
  const prefix = (article.canonicalId ?? article.id).slice(
    0,
    -ARTICLE_SUFFIX.length,
  );
  const lines = parseFcbBody(body);
  return classes.has(systemIdKey(article.system ?? "", prefix))
    ? singleClassRows(prefix, lines)
    : multiClassRows(lines);
}

export function isFcbArticle(article: ArticleEntry): boolean {
  return (article.canonicalId ?? article.id).endsWith(ARTICLE_SUFFIX);
}

/** The classes that one row feeds. An unknown class name fails the build. */
function targetClasses(
  article: ArticleEntry,
  classKey: string,
  classes: ClassIndex,
): ClassEntry[] {
  const targets = classes.get(systemIdKey(article.system ?? "", classKey));
  if (!targets) {
    throw new Error(
      `${article.sourceBook}/${article.id}: no ${article.system} class "${classKey}"`,
    );
  }
  return targets;
}

function appendRow(
  sources: FcbSource[],
  article: ArticleEntry,
  row: FcbRow,
): void {
  const last = sources.at(-1);
  if (last?.article === article) last.rows.push(row);
  else sources.push({ article, rows: [row] });
}

/**
 * FCB rows of every class that has any, keyed `system:classId`. Rows keep the
 * article order; articles sort by book date so the list is stable.
 */
export function buildFavoredClassBonusIndex(
  articles: Iterable<FcbArticle>,
  classes: Iterable<ClassEntry>,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): Map<string, FcbSource[]> {
  const classIndex = indexClasses(classes);
  const published = ({ article }: FcbArticle) =>
    `${bookMetaMap.get(article.sourceBook)?.publishedDate ?? ""}:${article.sourceBook}:${article.id}`;
  const index = new Map<string, FcbSource[]>();
  const sorted = [...articles].sort((a, b) =>
    published(a).localeCompare(published(b)),
  );
  for (const fcb of sorted) {
    for (const { classKey, row } of articleRows(fcb, classIndex)) {
      for (const cls of targetClasses(fcb.article, classKey, classIndex)) {
        if (!editionAllows(fcb.article, cls, bookMetaMap)) continue;
        const id = systemIdKey(cls.system, cls.id);
        const sources = index.get(id) ?? [];
        appendRow(sources, fcb.article, row);
        index.set(id, sources);
      }
    }
  }
  return index;
}
