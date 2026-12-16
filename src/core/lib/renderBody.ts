// Core Markdown rendering helpers for @spheres-wiki/core.
// Parameterized by an optional site `remarkEntryLinks` plugin so core stays site-agnostic.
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

export interface FragmentHeading {
  id: string;
  label: string;
  depth: 2 | 3;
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

interface CoreMarkdownRenderOptions {
  edition?: string;
  system?: string;
  headings?: FragmentHeading[];
  usedSlugs?: Set<string>;
}

export function createMarkdownRenderer(
  remarkEntryLinksPlugin?: (options: {
    base?: string;
    edition?: string;
    system?: string;
  }) => any,
) {
  function buildProcessor(
    base: string,
    options: {
      edition?: string;
      system?: string;
      fragmentHeadings?: FragmentHeading[];
      usedSlugs?: Set<string>;
      renderedHeadings?: RenderedHeading[];
    } = {},
  ) {
    const chain = unified().use(remarkParse);
    if (remarkEntryLinksPlugin) {
      chain.use(remarkEntryLinksPlugin, {
        base,
        edition: options.edition,
        system: options.system,
      });
    }
    chain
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
  }

  async function renderMarkdownFragment(
    md: string,
    options?: CoreMarkdownRenderOptions,
  ): Promise<string> {
    const base = import.meta.env.BASE_URL;
    const file = await buildProcessor(base, {
      edition: options?.edition,
      system: options?.system,
      fragmentHeadings: options?.headings,
      usedSlugs: options?.usedSlugs,
    }).process(md);
    return String(file);
  }

  async function renderMarkdownWithHeadings(
    md: string,
    options?: { edition?: string; system?: string },
  ): Promise<{ html: string; headings: RenderedHeading[] }> {
    const base = import.meta.env.BASE_URL;
    const headings: RenderedHeading[] = [];
    const file = await buildProcessor(base, {
      edition: options?.edition,
      system: options?.system,
      renderedHeadings: headings,
    }).process(md);
    return { html: String(file), headings };
  }

  async function renderEntryDetailBody(
    collEntry: { body?: string } | null | undefined,
    renderEntry: (
      entry: any,
    ) => Promise<{ Content: any; headings: RenderedHeading[] }>,
    options?: { edition?: string; system?: string },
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

  async function renderPrerequisitesHtml(
    prerequisites: string,
    options?: { edition?: string; system?: string },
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

  return {
    renderMarkdownFragment,
    renderMarkdownWithHeadings,
    renderEntryDetailBody,
    renderPrerequisitesHtml,
  };
}
