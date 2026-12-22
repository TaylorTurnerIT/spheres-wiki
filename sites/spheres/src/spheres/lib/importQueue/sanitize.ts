import {
  isSafeHttpUrl,
  isSafeQueueHref,
} from "@/spheres/lib/importQueue/safeUrl";

const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const NON_NEG_INT_RE = /^\d+$/;

const ALLOWED_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "details",
  "dfn",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "ins",
  "kbd",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "q",
  "s",
  "samp",
  "section",
  "small",
  "span",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "time",
  "tr",
  "u",
  "ul",
  "var",
  "wbr",
]);

const DROP_SUBTREE_TAGS = new Set([
  "applet",
  "area",
  "audio",
  "base",
  "button",
  "canvas",
  "datalist",
  "embed",
  "fieldset",
  "form",
  "frame",
  "frameset",
  "head",
  "iframe",
  "img",
  "input",
  "label",
  "legend",
  "link",
  "map",
  "math",
  "meta",
  "noscript",
  "object",
  "optgroup",
  "option",
  "output",
  "picture",
  "portal",
  "script",
  "select",
  "source",
  "style",
  "svg",
  "template",
  "textarea",
  "title",
  "track",
  "video",
]);

const SAFE_ALIGN_VALUES = new Set(["left", "center", "right", "justify"]);
const SAFE_SCOPE_VALUES = new Set(["row", "col", "rowgroup", "colgroup"]);

function copySafeEnumAttr(
  src: Element,
  dst: Element,
  attrName: string,
  allowed: ReadonlySet<string>,
): void {
  const val = src.getAttribute(attrName)?.trim().toLowerCase();
  if (val && allowed.has(val)) dst.setAttribute(attrName, val);
}

function copySafeIntAttr(src: Element, dst: Element, attrName: string): void {
  const val = src.getAttribute(attrName)?.trim();
  if (val && NON_NEG_INT_RE.test(val)) dst.setAttribute(attrName, val);
}

function copyAnchorAttributes(src: Element, dst: Element): void {
  const rawHref = src.getAttribute("href");
  if (!rawHref || !isSafeQueueHref(rawHref)) return;
  dst.setAttribute("href", rawHref.trim());
  dst.setAttribute("rel", "noopener noreferrer");
  if (src.getAttribute("target")?.trim() === "_blank") {
    dst.setAttribute("target", "_blank");
  }
}

function copyTableCellAttributes(src: Element, dst: Element): void {
  copySafeIntAttr(src, dst, "colspan");
  copySafeIntAttr(src, dst, "rowspan");
  copySafeEnumAttr(src, dst, "align", SAFE_ALIGN_VALUES);
  copySafeEnumAttr(src, dst, "scope", SAFE_SCOPE_VALUES);
}

function copyOptionalAttr(src: Element, dst: Element, attrName: string): void {
  const value = src.getAttribute(attrName);
  if (value !== null) dst.setAttribute(attrName, value);
}

function copyTagSpecificAttributes(
  src: Element,
  dst: Element,
  tag: string,
): void {
  switch (tag) {
    case "a":
      copyAnchorAttributes(src, dst);
      return;
    case "th":
    case "td":
      copyTableCellAttributes(src, dst);
      return;
    case "col":
    case "colgroup":
      copySafeIntAttr(src, dst, "span");
      copySafeEnumAttr(src, dst, "align", SAFE_ALIGN_VALUES);
      return;
    case "ol":
      copySafeIntAttr(src, dst, "start");
      return;
    case "li":
      copySafeIntAttr(src, dst, "value");
      return;
    case "details":
      if (src.hasAttribute("open")) dst.setAttribute("open", "");
      return;
    case "time":
      copyOptionalAttr(src, dst, "datetime");
      return;
    case "blockquote":
    case "q": {
      const cite = src.getAttribute("cite");
      if (cite && isSafeHttpUrl(cite)) dst.setAttribute("cite", cite.trim());
      return;
    }
    default:
      return;
  }
}

function copyAllowedAttributes(src: Element, dst: Element, tag: string): void {
  copyOptionalAttr(src, dst, "title");
  copyTagSpecificAttributes(src, dst, tag);
}

function sanitizeNodeTree(sourceRoot: Node, targetParent: Node): void {
  for (const node of Array.from(sourceRoot.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      targetParent.appendChild(document.createTextNode(node.nodeValue ?? ""));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    if (el.namespaceURI && el.namespaceURI !== XHTML_NAMESPACE) continue;
    const tag = el.localName.toLowerCase();
    if (DROP_SUBTREE_TAGS.has(tag)) continue;
    if (!ALLOWED_TAGS.has(tag)) {
      sanitizeNodeTree(el, targetParent);
      continue;
    }
    const clean = document.createElement(tag);
    copyAllowedAttributes(el, clean, tag);
    sanitizeNodeTree(el, clean);
    targetParent.appendChild(clean);
  }
}

/**
 * Sanitize pre-rendered import-queue HTML into a `DocumentFragment` directly.
 * Blocks all external media (`img`, `picture`, `source`, `track`, `audio`, `video`),
 * strips DOM-clobbering (`id`, `name`), tracking (`ping`), styling, and handler
 * attributes, restricts `<a href>` schemes, and enforces `rel="noopener noreferrer"`.
 * Throws when called without a DOM `document`.
 */
export function sanitizeQueueHtml(html: string): DocumentFragment {
  if (typeof document === "undefined") {
    throw new Error("sanitizeQueueHtml requires a DOM Document.");
  }
  const fragment = document.createDocumentFragment();
  if (!html) return fragment;
  const input = document.createElement("template");
  input.innerHTML = html;
  sanitizeNodeTree(input.content, fragment);
  return fragment;
}
