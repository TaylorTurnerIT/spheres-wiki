import rehypeSanitize, { defaultSchema, type Options } from "rehype-sanitize";
import { visit } from "unist-util-visit";

interface HastElementNode {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
}

const BLOCKED_TAGS = new Set(["img", "picture", "source"]);
const URL_ATTRS = ["href", "cite"] as const;
const PROTOCOL_RELATIVE_RE = /^(?:\/\/|\/\\|\\\/|\\\\)/;

const SAFE_GLOBAL_ATTRS = (defaultSchema.attributes?.["*"] ?? []).filter(
  (attr) => attr !== "name" && attr !== "action" && attr !== "method",
);

const SAFE_A_ATTRS = (defaultSchema.attributes?.a ?? []).filter(
  (attr) => !(Array.isArray(attr) && attr[0] === "className"),
);

/**
 * Shared HAST sanitization schema for all Markdown rendering pipelines
 * (`astro.config.mjs` and `src/lib/renderBody.ts`, #268).
 *
 * Strips executable/embed/media/form tags, inline event handlers, raw SVG
 * `<path>` shapes (SPEC V96), DOM-clobbering raw HTML `id`/`name` attrs,
 * unsafe or protocol-relative URLs, and external `<use href>` references while
 * preserving safe rules formatting (`details`, `summary`, `sup`, `table`, and
 * `#si-*`/`#ui-*` sprite icon references).
 */
const CONTENT_SANITIZE_SCHEMA: Options = {
  ...defaultSchema,
  ancestors: {
    ...defaultSchema.ancestors,
    use: ["svg"],
  },
  tagNames: [
    ...(defaultSchema.tagNames ?? []).filter((tag) => !BLOCKED_TAGS.has(tag)),
    "svg",
    "use",
  ],
  strip: [
    ...(defaultSchema.strip ?? []),
    "style",
    "iframe",
    "object",
    "embed",
    "noscript",
    "template",
  ],
  clobber: ["id", "name"],
  clobberPrefix: "user-content-",
  protocols: {
    cite: ["http", "https"],
    href: ["http", "https", "mailto"],
  },
  attributes: {
    ...defaultSchema.attributes,
    "*": SAFE_GLOBAL_ATTRS,
    a: [
      ...SAFE_A_ATTRS,
      ["className", "data-footnote-backref", "resource-card"],
      ["target", "_blank"],
      ["rel", "noopener", "noreferrer", "nofollow"],
    ],
    details: [["className", "legal-accordion"]],
    div: [
      ...(defaultSchema.attributes?.div ?? []),
      ["className", "community-resources-list", "table-scroll"],
    ],
    p: [["className", "table-footnote"]],
    pre: [
      ["className", "astro-code", "github-dark"],
      "tabIndex",
      "dataLanguage",
    ],
    span: [
      [
        "className",
        "resource-icon",
        "resource-text",
        "resource-name",
        "resource-desc",
        "resource-external-icon",
        "line",
      ],
      ["ariaHidden", "true"],
    ],
    table: [
      ...(defaultSchema.attributes?.table ?? []),
      ["className", "wiki-table"],
    ],
    svg: [
      ["className", "si"],
      "width",
      "height",
      "viewBox",
      "fill",
      "stroke",
      "strokeWidth",
      "strokeLinecap",
      "strokeLinejoin",
      ["ariaHidden", "true"],
    ],
    use: [["href", /^#(?:si|ui)-[a-z0-9-]+$/]],
  },
};

function stripControlAndWs(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x20) {
      out += value[i];
    }
  }
  return out;
}

function isProtocolRelativeUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return PROTOCOL_RELATIVE_RE.test(stripControlAndWs(value));
}

function enforceSafeLinkRel(properties: Record<string, unknown>): void {
  if (properties.target !== "_blank") return;
  const existing = Array.isArray(properties.rel)
    ? properties.rel.filter(
        (token): token is string => typeof token === "string",
      )
    : typeof properties.rel === "string"
      ? properties.rel.split(/\s+/).filter(Boolean)
      : [];
  const tokens = new Set(existing);
  tokens.add("noopener");
  tokens.add("noreferrer");
  properties.rel = [...tokens];
}

function hardenSanitizedTree(tree: HastElementNode): void {
  visit(tree, "element", (node: HastElementNode) => {
    const properties = node.properties;
    if (!properties) return;
    for (const attr of URL_ATTRS) {
      if (isProtocolRelativeUrl(properties[attr])) {
        delete properties[attr];
      }
    }
    if (node.tagName === "a") {
      enforceSafeLinkRel(properties);
    }
  });
}

export default function rehypeSanitizeContent() {
  const sanitize = rehypeSanitize(CONTENT_SANITIZE_SCHEMA);
  return (tree: HastElementNode) => {
    const sanitized = sanitize(tree as never) as HastElementNode | undefined;
    const target = sanitized ?? tree;
    hardenSanitizedTree(target);
    return target;
  };
}
