/**
 * Client-side TOC highlight logic for ArticleTOC. Imported as a side-effect by
 * ArticlePage.astro so it loads even when the ArticleTOC component is rendered
 * inside <template> tags (e.g. by TabbedContent.astro), where inline <script>
 * blocks are inert. Scroll-spy machinery lives in the shared tocEngine module.
 */
import { ARTICLE_TOC_REINIT_EVENT, mountOncePerPage } from "./pageLifecycle";
import { createTocEngine, type TocEngine } from "./tocEngine";

// ── Sidebar scroll ────────────────────────────────────────────────
function scrollSidebarToActive(nav: HTMLElement) {
  const sidebar = nav.closest<HTMLElement>(".article-sidebar");
  const active =
    nav.querySelector<HTMLElement>(".is-current") ??
    nav.querySelector<HTMLElement>(".is-active .toc-cat-link");
  if (!sidebar || !active) return;
  const sb = sidebar.getBoundingClientRect();
  const el = active.getBoundingClientRect();
  const pad = 8;
  if (el.bottom > sb.bottom - pad) {
    sidebar.scrollBy({ top: el.bottom - sb.bottom + pad, behavior: "smooth" });
  } else if (el.top < sb.top + pad) {
    sidebar.scrollBy({ top: el.top - sb.top - pad, behavior: "smooth" });
  }
}

function createArticleToc(nav: HTMLElement): TocEngine | null {
  let lastActiveKey = "";
  return createTocEngine({
    nav,
    deferInitial: true,
    onChange(active, activeSub) {
      const key = `${active?.dataset.tocSection ?? ""}|${activeSub?.dataset.tocItem ?? ""}`;
      if (key !== lastActiveKey) {
        lastActiveKey = key;
        scrollSidebarToActive(nav);
      }
    },
  });
}

mountOncePerPage("core:article-toc", (ctx) => {
  let engine: TocEngine | null = null;

  const stop = () => {
    engine?.stop();
    engine = null;
  };

  const reinitFromSidebar = () => {
    stop();
    const sidebar = document.getElementById("article-sidebar");
    const nav = sidebar?.querySelector<HTMLElement>(".article-toc");
    if (nav) engine = createArticleToc(nav);
  };

  const nav = document.querySelector<HTMLElement>(".article-toc");
  if (nav && !nav.closest("template")) {
    engine = createArticleToc(nav);
  }

  document.addEventListener(ARTICLE_TOC_REINIT_EVENT, reinitFromSidebar, {
    signal: ctx.signal,
  });
  ctx.onCleanup(stop);
});
