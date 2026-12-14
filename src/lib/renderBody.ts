import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import rehypeTableScroll from "./rehypeTableScroll";
import remarkEntryLinks from "./remarkEntryLinks";
import type { PowerEdition } from "./types";

export interface FragmentHeading {
  id: string;
  label: string;
  depth: 2 | 3;
}

export type BodySegment =
  | { type: "markdown"; text: string }
  | { type: "base-ability"; id: string };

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
 * Strips a trailing `*Source: Book*` line from a markdown body (V42).
 * Source attribution renders via metadata labels and sidebar callouts,
 * never inline in body text.
 */
export function stripBodySource(body: string): string {
  return body.replace(/\n\*Source:.+$/m, "").trimEnd();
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

function extractHastText(node: any): string {
  if (node?.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  if (!Array.isArray(node?.children)) return "";
  return node.children.map(extractHastText).join("");
}

function slugifyFragmentHeading(text: string): string {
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
  headings?: FragmentHeading[],
  usedSlugs: Set<string> = new Set(),
) {
  return (tree: any) => {
    if (!headings) return;
    visit(tree, "element", (node: any) => {
      const tag = node.tagName?.toLowerCase();
      if (tag !== "h2" && tag !== "h3") return;
      const label = extractHastText(node).trim();
      if (!label) return;
      const existingId =
        typeof node.properties?.id === "string" ? node.properties.id : "";
      const id =
        existingId || nextHeadingSlug(slugifyFragmentHeading(label), usedSlugs);
      node.properties ??= {};
      node.properties.id = id;
      headings.push({ id, label, depth: tag === "h2" ? 2 : 3 });
    });
  };
}

const processor = (
  base: string,
  edition?: PowerEdition,
  headings?: FragmentHeading[],
  usedSlugs?: Set<string>,
) =>
  unified()
    .use(remarkParse)
    .use(remarkEntryLinks, { base, edition })
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeFragmentHeadings, headings, usedSlugs)
    .use(rehypeTableScroll)
    .use(rehypeStringify, { allowDangerousHtml: true });

export async function renderMarkdownFragment(
  md: string,
  options?: {
    edition?: PowerEdition;
    headings?: FragmentHeading[];
    usedSlugs?: Set<string>;
  },
): Promise<string> {
  const base = import.meta.env.BASE_URL;
  const file = await processor(
    base,
    options?.edition,
    options?.headings,
    options?.usedSlugs,
  ).process(md);
  return String(file);
}
