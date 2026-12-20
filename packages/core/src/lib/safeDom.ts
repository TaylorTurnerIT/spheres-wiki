/**
 * Safe DOM, URL, and same-origin fetch boundaries for client-side search,
 * browse, and catalog modules. Pure/side-effect free on import.
 */

// biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally rejects ASCII control chars in URLs
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const SVG_USE_HREF_RE = /^#[a-zA-Z0-9_-]+$/;
const SAFE_DATA_ATTR_RE = /^data-[a-z0-9-]+$/;
const SAFE_ARIA_ATTR_RE = /^aria-[a-z0-9-]+$/;
const SVG_NS = "http://www.w3.org/2000/svg";

const EXCERPT_DROP_TAGS = new Set([
  "script",
  "style",
  "template",
  "iframe",
  "object",
  "embed",
  "noscript",
]);

const FRAGMENT_DROP_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "base",
  "meta",
  "noscript",
  "template",
  "link",
  "input",
  "button",
  "select",
  "textarea",
  "option",
  "foreignobject",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
]);

const ALLOWED_HTML_TAGS = new Set([
  "div",
  "span",
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "caption",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "colgroup",
  "col",
  "blockquote",
  "pre",
  "code",
  "em",
  "strong",
  "b",
  "i",
  "u",
  "s",
  "small",
  "sub",
  "sup",
  "mark",
  "abbr",
  "cite",
  "q",
  "details",
  "summary",
  "aside",
  "section",
  "a",
]);

const ALLOWED_GLOBAL_ATTRS = new Set([
  "class",
  "id",
  "title",
  "colspan",
  "rowspan",
  "scope",
  "headers",
  "span",
  "open",
  "start",
  "reversed",
  "lang",
  "dir",
  "tabindex",
  "role",
]);

const SVG_ATTR_CASE_MAP: Readonly<Record<string, string>> = {
  viewbox: "viewBox",
  width: "width",
  height: "height",
  fill: "fill",
  stroke: "stroke",
  "stroke-width": "stroke-width",
  "stroke-linecap": "stroke-linecap",
  "stroke-linejoin": "stroke-linejoin",
  class: "class",
  "aria-hidden": "aria-hidden",
};

const BLOCKED_ATTR_NAMES = new Set([
  "name",
  "style",
  "srcdoc",
  "action",
  "formaction",
]);

/**
 * Validate that a URL string is safe for `href` navigation.
 * Rejects control characters, protocol-relative prefixes, backslash tricks,
 * and every scheme other than `http:` and `https:`.
 */
export function isSafeHref(raw: string): boolean {
  if (typeof raw !== "string" || CONTROL_CHAR_RE.test(raw)) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("\\\\") ||
    trimmed.startsWith("/\\") ||
    trimmed.startsWith("\\/")
  ) {
    return false;
  }
  if (SCHEME_RE.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  return true;
}

/** Return a trimmed safe href, or `fallback` when empty or unsafe. */
export function sanitizeHref(
  raw: string | null | undefined,
  fallback = "#",
): string {
  if (typeof raw !== "string" || !isSafeHref(raw)) return fallback;
  return raw.trim();
}

function resolveBaseUrl(baseHref?: string): URL | null {
  const candidate =
    baseHref ?? (typeof window !== "undefined" ? window.location.href : "");
  if (!candidate || CONTROL_CHAR_RE.test(candidate)) return null;
  try {
    const base = new URL(candidate);
    if (base.protocol !== "http:" && base.protocol !== "https:") return null;
    return base;
  } catch {
    return null;
  }
}

/** Return true iff `raw` is a safe `http:`/`https:` URL sharing the base origin and protocol. */
export function isSameOriginUrl(raw: string, baseHref?: string): boolean {
  if (!isSafeHref(raw)) return false;
  const base = resolveBaseUrl(baseHref);
  if (!base) return false;
  try {
    const parsed = new URL(raw.trim(), base);
    return parsed.protocol === base.protocol && parsed.origin === base.origin;
  } catch {
    return false;
  }
}

/** Fetch response text from a verified same-origin URL, blocking cross-origin redirects. */
export async function fetchSameOriginText(
  rawUrl: string,
  options?: { signal?: AbortSignal; baseHref?: string },
): Promise<string> {
  if (!isSameOriginUrl(rawUrl, options?.baseHref)) {
    throw new Error(`Blocked cross-origin or unsafe URL: ${rawUrl}`);
  }
  const response = await fetch(rawUrl.trim(), {
    credentials: "same-origin",
    redirect: "follow",
    signal: options?.signal,
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  if (response.url && !isSameOriginUrl(response.url, options?.baseHref)) {
    throw new Error(`Blocked cross-origin redirect: ${response.url}`);
  }
  return response.text();
}

function appendSanitizedExcerptNode(node: Node, target: Node): void {
  if (node.nodeType === 3) {
    target.appendChild(document.createTextNode(node.nodeValue ?? ""));
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (EXCERPT_DROP_TAGS.has(tag)) return;

  if (tag === "mark") {
    const mark = document.createElement("mark");
    for (const child of Array.from(el.childNodes)) {
      appendSanitizedExcerptNode(child, mark);
    }
    target.appendChild(mark);
    return;
  }

  for (const child of Array.from(el.childNodes)) {
    appendSanitizedExcerptNode(child, target);
  }
}

/**
 * Build a strict `<mark>`-only DOM fragment from Pagefind excerpt HTML.
 * Strips all attributes and drops executable/embedded subtrees; unwraps all other tags.
 */
export function renderPagefindExcerpt(rawHtml: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (!rawHtml) return fragment;
  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  for (const child of Array.from(doc.body.childNodes)) {
    appendSanitizedExcerptNode(child, fragment);
  }
  return fragment;
}

/** Serialize a strict `<mark>`-only Pagefind excerpt to HTML string. */
export function sanitizePagefindExcerptHtml(rawHtml: string): string {
  if (!rawHtml) return "";
  const container = document.createElement("div");
  container.appendChild(renderPagefindExcerpt(rawHtml));
  return container.innerHTML;
}

function copySafeAnchorAttrs(source: Element, target: Element): void {
  const href = source.getAttribute("href");
  if (href !== null && isSafeHref(href)) {
    target.setAttribute("href", href.trim());
  }
  if (source.getAttribute("target") === "_blank") {
    target.setAttribute("target", "_blank");
    target.setAttribute("rel", "noopener noreferrer");
  }
}

function copySafeHtmlAttrs(
  source: Element,
  target: Element,
  tag: string,
): void {
  for (const attr of Array.from(source.attributes)) {
    const lower = attr.name.toLowerCase();
    if (
      lower.startsWith("on") ||
      lower.startsWith("data-tt-") ||
      BLOCKED_ATTR_NAMES.has(lower) ||
      lower === "href" ||
      lower === "src" ||
      lower === "xlink:href" ||
      lower === "target" ||
      lower === "rel"
    ) {
      continue;
    }
    if (
      ALLOWED_GLOBAL_ATTRS.has(lower) ||
      SAFE_ARIA_ATTR_RE.test(lower) ||
      SAFE_DATA_ATTR_RE.test(lower)
    ) {
      target.setAttribute(lower, attr.value);
    }
  }
  if (tag === "a") copySafeAnchorAttrs(source, target);
}

function copySafeSvgAttrs(source: Element, target: Element, tag: string): void {
  for (const attr of Array.from(source.attributes)) {
    const lower = attr.name.toLowerCase();
    if (tag === "svg" && Object.hasOwn(SVG_ATTR_CASE_MAP, lower)) {
      target.setAttribute(SVG_ATTR_CASE_MAP[lower], attr.value);
    } else if (tag === "path" && lower === "d") {
      target.setAttribute("d", attr.value);
    } else if (
      tag === "use" &&
      lower === "href" &&
      SVG_USE_HREF_RE.test(attr.value.trim())
    ) {
      target.setAttribute("href", attr.value.trim());
    }
  }
}

function appendSanitizedFragmentNode(
  node: Node,
  target: Node,
  inSvg: boolean,
): void {
  if (node.nodeType === 3) {
    target.appendChild(document.createTextNode(node.nodeValue ?? ""));
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (FRAGMENT_DROP_TAGS.has(tag)) return;

  if (tag === "svg") {
    const cleanSvg = document.createElementNS(SVG_NS, "svg");
    copySafeSvgAttrs(el, cleanSvg, tag);
    for (const child of Array.from(el.childNodes)) {
      appendSanitizedFragmentNode(child, cleanSvg, true);
    }
    target.appendChild(cleanSvg);
    return;
  }

  if (inSvg && (tag === "use" || tag === "path")) {
    const cleanChild = document.createElementNS(SVG_NS, tag);
    copySafeSvgAttrs(el, cleanChild, tag);
    target.appendChild(cleanChild);
    return;
  }

  if (!inSvg && ALLOWED_HTML_TAGS.has(tag)) {
    const cleanEl = document.createElement(tag);
    copySafeHtmlAttrs(el, cleanEl, tag);
    for (const child of Array.from(el.childNodes)) {
      appendSanitizedFragmentNode(child, cleanEl, false);
    }
    target.appendChild(cleanEl);
    return;
  }

  for (const child of Array.from(el.childNodes)) {
    appendSanitizedFragmentNode(child, target, inSvg);
  }
}

/**
 * Sanitize untrusted or fetched same-origin HTML into a fresh `DocumentFragment`.
 * Never mutates input DOM nodes in place.
 */
export function sanitizeHtmlFragment(
  input: Element | DocumentFragment | string,
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (typeof input === "string") {
    if (!input) return fragment;
    const doc = new DOMParser().parseFromString(input, "text/html");
    for (const child of Array.from(doc.body.childNodes)) {
      appendSanitizedFragmentNode(child, fragment, false);
    }
    return fragment;
  }
  if (input.nodeType === 11) {
    for (const child of Array.from(input.childNodes)) {
      appendSanitizedFragmentNode(child, fragment, false);
    }
    return fragment;
  }
  appendSanitizedFragmentNode(input, fragment, false);
  return fragment;
}
