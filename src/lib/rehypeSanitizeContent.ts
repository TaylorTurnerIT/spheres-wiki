import rehypeSanitize, { defaultSchema, type Options } from "rehype-sanitize";

const BLOCKED_TAGS = new Set(["img", "picture", "source"]);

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
 * Strips executable/embed/media/form tags, inline event handlers, unsafe URL
 * protocols, and external `<use href>` references while preserving all safe
 * rules formatting (`details`, `summary`, `sup`, `table`, and built-in
 * static `<svg>` icon markup).
 */
const CONTENT_SANITIZE_SCHEMA: Options = {
  ...defaultSchema,
  ancestors: {
    ...defaultSchema.ancestors,
    path: ["svg"],
    use: ["svg"],
  },
  tagNames: [
    ...(defaultSchema.tagNames ?? []).filter((tag) => !BLOCKED_TAGS.has(tag)),
    "svg",
    "path",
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
  clobber: [],
  clobberPrefix: "",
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
    path: ["d"],
    use: [["href", /^#si-[a-z0-9-]+$/]],
  },
};

export default function rehypeSanitizeContent() {
  return rehypeSanitize(CONTENT_SANITIZE_SCHEMA);
}
