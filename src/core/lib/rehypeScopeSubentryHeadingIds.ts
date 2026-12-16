import { visit } from "unist-util-visit";

const SUBENTRY_FILE_RE =
  /(?:^|\/)(?:class-traits|archetype-features|class-features|talents|feats)\/(?:.+\/)?([^/]+)\.md$/;
const HEADING_TAG_RE = /^h[1-6]$/;

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

interface VFileLike {
  path?: string | URL;
  history?: (string | URL)[];
}

function normalizeFilePath(raw: string | URL | undefined): string {
  if (!raw) return "";
  if (raw instanceof URL) return raw.pathname.replace(/\\/g, "/");
  if (raw.startsWith("file://")) {
    try {
      return new URL(raw).pathname.replace(/\\/g, "/");
    } catch {
      return raw.replace(/\\/g, "/");
    }
  }
  return raw.replace(/\\/g, "/");
}

function extractSubentrySlug(file: VFileLike | undefined): string | null {
  const candidates = [file?.path, file?.history?.[0]];
  for (const candidate of candidates) {
    const normalized = normalizeFilePath(candidate);
    if (!normalized) continue;
    const match = SUBENTRY_FILE_RE.exec(normalized);
    if (match) return match[1];
  }
  return null;
}

function extractText(node: HastNode): string {
  if (node.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  if (!Array.isArray(node.children)) return "";
  let out = "";
  for (const child of node.children) {
    out += extractText(child);
  }
  return out;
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

function nextUniqueSlug(baseSlug: string, counts: Map<string, number>): string {
  const count = counts.get(baseSlug) ?? 0;
  counts.set(baseSlug, count + 1);
  return count === 0 ? baseSlug : `${baseSlug}-${count}`;
}

/**
 * Scope heading `id` attributes on embedded Markdown sub-entries so repeated
 * headings across traits, features, feats, or talents never collide in rendered
 * class, archetype, or sphere index pages.
 */
export default function rehypeScopeSubentryHeadingIds() {
  return (tree: any, file: VFileLike) => {
    const entrySlug = extractSubentrySlug(file);
    if (!entrySlug) return;

    const counts = new Map<string, number>();
    visit(tree, "element", (node: HastNode) => {
      if (!node.tagName || !HEADING_TAG_RE.test(node.tagName.toLowerCase())) {
        return;
      }
      if (typeof node.properties?.id === "string") return;

      const baseSlug = slugifyHeading(extractText(node));
      const localSlug = nextUniqueSlug(baseSlug, counts);
      node.properties ??= {};
      node.properties.id = `${entrySlug}--${localSlug}`;
    });
  };
}
