// Core Markdown rendering helpers for @spheres-wiki/core.
// Parameterized by an optional site `remarkEntryLinks` plugin so core stays site-agnostic.
import rehypeRaw from "rehype-raw";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { EXCLUDE_SENTINEL, type RenderedHeading } from "./articleToc";
import rehypeNormalizeHeadings, {
  hasHeadingHierarchySkip,
} from "./rehypeNormalizeHeadings";
import rehypeNoteCallouts from "./rehypeNoteCallouts";
import rehypeSanitizeContent from "./rehypeSanitizeContent";
import rehypeTableScroll from "./rehypeTableScroll";
import remarkStripTocFlags from "./remarkStripTocFlags";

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

function rehypeFragmentHeadings() {
  return (tree: any, file: any) => {
    const headings = file.data?.fragmentHeadings as
      | FragmentHeading[]
      | undefined;
    const headingIdPrefix = file.data?.headingIdPrefix as string | undefined;
    if (!headings && !headingIdPrefix) return;

    const usedSlugs =
      (file.data?.usedSlugs as Set<string> | undefined) ?? new Set<string>();
    const counts = new Map<string, number>();
    visit(tree, "element", (node: any) => {
      const depth = headingDepth(node);
      if (depth === null) return;
      const label = extractHastText(node).trim();
      if (!label) return;
      const existingId =
        typeof node.properties?.id === "string" ? node.properties.id : "";
      let id = existingId;
      if (!id) {
        if (headingIdPrefix) {
          const baseSlug = slugifyHeading(label);
          const count = counts.get(baseSlug) ?? 0;
          counts.set(baseSlug, count + 1);
          const localSlug = count === 0 ? baseSlug : `${baseSlug}-${count}`;
          id = `${headingIdPrefix}--${localSlug}`;
        } else if (headings && (depth === 2 || depth === 3)) {
          id = nextHeadingSlug(slugifyHeading(label), usedSlugs);
        }
      }
      if (id) {
        node.properties ??= {};
        node.properties.id = id;
      }
      if (headings && (depth === 2 || depth === 3) && id) {
        headings.push({ id, label, depth });
      }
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

function rehypeCollectHeadings() {
  return (tree: any, file: any) => {
    const headings: RenderedHeading[] = [];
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
    file.data.headings = headings;
  };
}

interface CoreMarkdownRenderOptions {
  edition?: string;
  system?: string;
  headings?: FragmentHeading[];
  usedSlugs?: Set<string>;
  minHeadingDepth?: number;
  headingIdPrefix?: string;
}

export function createMarkdownRenderer(
  remarkEntryLinksPlugin?: (options: {
    base?: string;
    edition?: string;
    system?: string;
  }) => any,
) {
  const processorCache = new Map<string, any>();

  function getProcessor(
    mode: "fragment" | "headings",
    base: string,
    options: {
      edition?: string;
      system?: string;
      minHeadingDepth?: number;
    } = {},
  ) {
    const cacheKey = `${mode}|${base}|${options.edition ?? ""}|${options.system ?? ""}|${options.minHeadingDepth ?? ""}`;
    const cached = processorCache.get(cacheKey);
    if (cached) return cached;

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
      .use(rehypeSanitizeContent)
      .use(rehypeNoteCallouts);

    if (typeof options.minHeadingDepth === "number") {
      chain.use(rehypeNormalizeHeadings, {
        minDepth: options.minHeadingDepth,
      });
    }
    if (mode === "fragment") {
      chain.use(rehypeFragmentHeadings);
    }
    chain.use(rehypeTableScroll);
    if (mode === "headings") {
      chain.use(rehypeCollectHeadings);
    }

    const frozen = chain.use(rehypeStringify).freeze();
    processorCache.set(cacheKey, frozen);
    return frozen;
  }

  async function renderMarkdownFragment(
    md: string,
    options?: CoreMarkdownRenderOptions,
  ): Promise<string> {
    const base = import.meta.env.BASE_URL;
    const processor = getProcessor("fragment", base, {
      edition: options?.edition,
      system: options?.system,
      minHeadingDepth: options?.minHeadingDepth,
    });
    const file = await processor.process({
      value: md,
      data: {
        fragmentHeadings: options?.headings,
        usedSlugs: options?.usedSlugs,
        headingIdPrefix: options?.headingIdPrefix,
      },
    });
    return String(file);
  }

  async function renderMarkdownWithHeadings(
    md: string,
    options?: { edition?: string; system?: string; minHeadingDepth?: number },
  ): Promise<{ html: string; headings: RenderedHeading[] }> {
    const base = import.meta.env.BASE_URL;
    const processor = getProcessor("headings", base, {
      edition: options?.edition,
      system: options?.system,
      minHeadingDepth: options?.minHeadingDepth,
    });
    const file = await processor.process(md);
    const headings =
      (file.data.headings as RenderedHeading[] | undefined) ?? [];
    return { html: String(file), headings };
  }

  async function renderEntryDetailBody(
    collEntry: { body?: string } | null | undefined,
    renderEntry: (
      entry: any,
    ) => Promise<{ Content: any; headings: RenderedHeading[] }>,
    options?: { edition?: string; system?: string; minHeadingDepth?: number },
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
      const minDepth = options?.minHeadingDepth;
      if (!minDepth || !hasHeadingHierarchySkip(rendered.headings, minDepth)) {
        return {
          Content: rendered.Content,
          headings: rendered.headings,
          cleanBody,
        };
      }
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

  async function renderEmbeddedMarkdownBody(
    collEntry: { body?: string } | null | undefined,
    renderEntry: (
      entry: any,
    ) => Promise<{ Content: any; headings: RenderedHeading[] }>,
    options: {
      edition?: string;
      system?: string;
      minHeadingDepth: number;
      headingIdPrefix?: string;
    },
  ): Promise<{ Content: any; bodyHtml?: string }> {
    if (!collEntry) return { Content: null };
    const rendered = await renderEntry(collEntry);
    if (!hasHeadingHierarchySkip(rendered.headings, options.minHeadingDepth)) {
      return { Content: rendered.Content };
    }
    const cleanBody = stripBodySource(collEntry.body ?? "");
    if (!cleanBody) return { Content: null };
    const bodyHtml = await renderMarkdownFragment(cleanBody, options);
    return { Content: null, bodyHtml };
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
    renderEmbeddedMarkdownBody,
    renderPrerequisitesHtml,
  };
}
