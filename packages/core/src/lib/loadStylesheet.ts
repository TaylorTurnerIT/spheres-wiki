/**
 * Inject a same-origin stylesheet `<link rel="stylesheet">` into `document.head`
 * on demand for lazy-loaded interactive chrome (e.g. theme modal, quick-search
 * dropdown). Checks live `document.head` so Astro View Transitions that swap
 * `<head>` automatically re-attach the link on next interaction.
 */
export function ensureStylesheet(href: string): void {
  if (!href || typeof document === "undefined") return;
  for (const link of document.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]',
  )) {
    if (link.getAttribute("href") === href) return;
  }
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}
