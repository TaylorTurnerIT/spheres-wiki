import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { EXCLUDE_SENTINEL, type RenderedHeading } from "@/core/lib/articleToc";
import rehypeSanitizeContent from "@/core/lib/rehypeSanitizeContent";
import rehypeTableScroll from "@/core/lib/rehypeTableScroll";
import remarkStripTocFlags from "@/core/lib/remarkStripTocFlags";
import remarkEntryLinks from "./remarkEntryLinks";
import type { PowerEdition } from "./types";

export interface FragmentHeading {
  id: string;
  label: string;
  depth: 2 | 3;
}

type BodySegment =
  { type: "markdown"; text: string } | { type: "base-ability"; id: string };

// Matches a standalone paragraph that is only [SomeName] — the base ability marker.
// Legacy migrated spheres can place an H2 immediately after the marker
// (`[Ability]## Shared Rules`), so the lookahead accepts that form too.
// Case-insensitive so authors can write [Shapeshift] or [shapeshift].
const MARKER_RE = /^\[([\p{L}][^\]\r\n]*)\](?=\s*(?:##|$))/gmu;

function markerId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function findBaseAbilityByMarker<T extends { id: string; name: string }>(
  baseAbilities: T[],
  segId: string,
): T | undefined {
  return (
    baseAbilities.find((entry) => entry.id === segId) ??
    baseAbilities.find((entry) => markerId(entry.name) === segId)
  );
}

/**
 * Strips trailing `*Source: Book*` / `**Source:** Book` lines (and unlinked
 * inline `**Source:** Book` tails) from a markdown body (V42).
 * Source attribution renders via metadata labels and sidebar callouts,
 * never inline in body text.
 */
export function stripBodySource(body: string): string {
  return body
    .replace(/(?:^|\r?\n)[ \t]*\*{1,2}Source:\*{0,2}[^\r\n]*/g, "")
    .replace(/[ \t]+\*{1,2}Source:\*{0,2}[ \t]+[^\r\n[]+$/gm, "")
    .trimEnd();
}

export function splitBodyOnMarkers(body: string | undefined): BodySegment[] {
  if (!body) return [];
  const segments: BodySegment[] = [];
  MARKER_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MARKER_RE.exec(body)) !== null) {
    const before = body.slice(lastIndex, match.index).trim();
    if (before) segments.push({ type: "markdown", text: before });
    segments.push({
      type: "base-ability",
      id: markerId(match[1]),
    });
    lastIndex = match.index + match[0].length;
  }

  const after = body.slice(lastIndex).trim();
  if (after) segments.push({ type: "markdown", text: after });

  return segments;
}

function extractHastText(node: {
  type?: string;
  value?: string;
  children?: any[];
}): string {
  if (node?.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  if (!Array.isArray(node?.children)) return "";
  return node.children.map(extractHastText).join("");
}

function slugifyHeading(text: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

function nextHeadingSlug(baseSlug: string, usedSlugs: Set<string>): string {
  if (!usedSlugs.has(baseSlug)) {
    usedSlugs.add(baseSlug);
    return baseSlug;
  }
  let suffix = 2;
  while (usedSlugs.has(`${baseSlug}-${suffix}`)) {
    suffix += 1;
  }
  const unique = `${baseSlug}-${suffix}`;
  usedSlugs.add(unique);
  return unique;
}

function rehypeFragmentHeadings(
  headings: FragmentHeading[],
  usedSlugs: Set<string> = new Set(),
) {
  return () => (tree: any) => {
    visit(tree, "element", (node: any) => {
      const tag = node.tagName?.toLowerCase();
      if (tag !== "h2" && tag !== "h3") return;
      const label = extractHastText(node).trim();
      if (!label) return;
      const existingId =
        typeof node.properties?.id === "string" ? node.properties.id : "";
      const id =
        existingId || nextHeadingSlug(slugifyHeading(label), usedSlugs);
      node.properties ??= {};
      node.properties.id = id;
      headings.push({ id, label, depth: tag === "h2" ? 2 : 3 });
    });
  };
}

function headingDepth(node: { tagName?: unknown }): number | null {
  if (typeof node.tagName !== "string") return null;
  const match = node.tagName.toLowerCase().match(/^h([1-6])$/);
  return match ? Number(match[1]) : null;
}

function resolveHeadingId(
  node: { properties?: Record<string, unknown> },
  cleanText: string,
  counts: Map<string, number>,
): string {
  const existingId = node.properties?.id;
  if (typeof existingId === "string" && existingId) return existingId;

  const baseSlug = slugifyHeading(cleanText);
  const count = counts.get(baseSlug) ?? 0;
  counts.set(baseSlug, count + 1);
  return count === 0 ? baseSlug : `${baseSlug}-${count}`;
}

function rehypeCollectHeadings(headings: RenderedHeading[]) {
  return () => (tree: any) => {
    const counts = new Map<string, number>();
    visit(tree, "element", (node: any) => {
      const depth = headingDepth(node);
      if (depth === null) return;

      const rawText = extractHastText(node);
      const cleanText = rawText.replaceAll(EXCLUDE_SENTINEL, "").trim();
      const slug = resolveHeadingId(node, cleanText, counts);

      node.properties ??= {};
      node.properties.id = slug;

      if (!rawText.includes(EXCLUDE_SENTINEL) && cleanText) {
        headings.push({ depth, slug, text: cleanText });
      }
    });
  };
}

interface ProcessorOptions {
  edition?: PowerEdition;
  system?: string;
  fragmentHeadings?: FragmentHeading[];
  usedSlugs?: Set<string>;
  renderedHeadings?: RenderedHeading[];
}

const processor = (base: string, options: ProcessorOptions = {}) => {
  const chain = unified()
    .use(remarkParse)
    .use(remarkEntryLinks, {
      base,
      edition: options.edition,
      system: options.system,
    })
    .use(remarkStripTocFlags)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitizeContent);

  if (options.fragmentHeadings) {
    chain.use(
      rehypeFragmentHeadings(options.fragmentHeadings, options.usedSlugs),
    );
  }
  chain.use(rehypeTableScroll);
  if (options.renderedHeadings) {
    chain.use(rehypeCollectHeadings(options.renderedHeadings));
  }

  return chain.use(rehypeStringify);
};

export async function renderMarkdownFragment(
  md: string,
  options?: {
    edition?: PowerEdition;
    system?: string;
    headings?: FragmentHeading[];
    usedSlugs?: Set<string>;
  },
): Promise<string> {
  const base = import.meta.env.BASE_URL;
  const file = await processor(base, {
    edition: options?.edition,
    system: options?.system,
    fragmentHeadings: options?.headings,
    usedSlugs: options?.usedSlugs,
  }).process(md);
  return String(file);
}

export async function renderMarkdownWithHeadings(
  md: string,
  options?: { edition?: PowerEdition; system?: string },
): Promise<{ html: string; headings: RenderedHeading[] }> {
  const base = import.meta.env.BASE_URL;
  const headings: RenderedHeading[] = [];
  const file = await processor(base, {
    edition: options?.edition,
    system: options?.system,
    renderedHeadings: headings,
  }).process(md);
  return { html: String(file), headings };
}

/**
 * Render a detail-page collection entry while stripping any legacy inline
 * `*Source: ...*` lines (SPEC V42). Uses Astro's compiled `render()` when the
 * body is unchanged, and falls back to `renderMarkdownWithHeadings()` only when
 * source stripping altered the body.
 */
export async function renderEntryDetailBody(
  collEntry: { body?: string } | null | undefined,
  renderEntry: (
    entry: any,
  ) => Promise<{ Content: any; headings: RenderedHeading[] }>,
  options?: { edition?: PowerEdition; system?: string },
): Promise<{
  Content: any;
  bodyHtml?: string;
  headings: RenderedHeading[];
  cleanBody?: string;
}> {
  if (!collEntry) {
    return { Content: null, headings: [] };
  }
  const rawBody = collEntry.body ?? "";
  const cleanBody = stripBodySource(rawBody);
  if (cleanBody === rawBody.trimEnd()) {
    const rendered = await renderEntry(collEntry);
    return {
      Content: rendered.Content,
      headings: rendered.headings,
      cleanBody,
    };
  }
  if (!cleanBody) {
    return { Content: null, headings: [], cleanBody: "" };
  }
  const formatted = await renderMarkdownWithHeadings(cleanBody, options);
  return {
    Content: null,
    bodyHtml: formatted.html,
    headings: formatted.headings,
    cleanBody,
  };
}

/**
 * Renders a plain-text prerequisite string through the entry-links pipeline
 * and strips the outer `<p>` and synthetic `<strong>Prerequisites:</strong>`
 * prefix so `EntryDetailPage` can inline linked sphere/class/talent refs.
 */
export async function renderPrerequisitesHtml(
  prerequisites: string,
  options?: { edition?: PowerEdition; system?: string },
): Promise<string> {
  const trimmed = prerequisites.trim();
  if (!trimmed) return "";
  const html = await renderMarkdownFragment(`**Prerequisites:** ${trimmed}`, {
    edition: options?.edition,
    system: options?.system,
  });
  return html
    .trim()
    .replace(/^<p>/i, "")
    .replace(/<\/p>$/i, "")
    .replace(/^<strong>Prerequisites:<\/strong>\s*/i, "")
    .trim();
}
