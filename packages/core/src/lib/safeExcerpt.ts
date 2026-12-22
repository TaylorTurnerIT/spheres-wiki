/**
 * Strict `<mark>`-only Pagefind excerpt sanitizer.
 * Split from `safeDom.ts` so routes that do not render Pagefind search cards
 * never pay for excerpt DOM parsing on cold load.
 * Pure/side-effect free on import.
 */

const EXCERPT_DROP_TAGS = new Set([
  "script",
  "style",
  "template",
  "iframe",
  "object",
  "embed",
  "noscript",
]);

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
