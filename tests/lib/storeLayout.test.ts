import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readLayeredCss } from "./readLayeredCss";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const store = readSrc("sites/spheres/src/pages/store/index.astro");
const home = readSrc("sites/spheres/src/pages/index.astro");
const storeBar = readSrc("packages/core/src/components/StoreBar.astro");
const css = readLayeredCss();

describe("Store top showcase", () => {
  it("reuses the Home StoreBar without its header", () => {
    expect(store).toMatch(/<StoreBar[^>]*showHeader=\{false\}/);
    expect(storeBar).toContain("showHeader = true");
  });

  it("opens directly into the showcase without publisher pills or a visible store header", () => {
    expect(store).toContain('<h1 class="sr-only">Store</h1>');
    expect(store).not.toContain('<h1 class="page-title"');
    expect(store).not.toContain("page-subtitle");
    expect(store).not.toContain("page-title-rule");
    expect(store).not.toContain("store-pub-pill");
  });

  it("shows every core book outside a carousel", () => {
    expect(store).toContain("coreBooks={featuredCoreBooks}");
    expect(store).not.toMatch(/featuredCoreBooks\.map\(/);
    expect(storeBar).not.toContain("StoreCarousel");
  });

  it("keeps core books out of New Arrivals and leads with illustrated covers in a carousel", () => {
    expect(store).toContain("new Set([...CORE_BOOK_SLUGS, 'unknown-source'])");
    expect(store).toMatch(/latestReleases\(\s*storeBooks,\s*12,/);
    expect(store).toContain("preferCover: true");
    expect(store).toMatch(/store-arrivals[\s\S]*<StoreCarousel>/);
    expect(home).toMatch(/latestReleases\(\s*allBooks,\s*6,/);
  });

  it("marks missing core books as coming soon", () => {
    expect(storeBar).toContain("comingSoon={book.isComingSoon}");
  });

  it("splits the six books into full-width even rows without side-by-side shrinking", () => {
    const columnCounts = [...css.matchAll(/--home-store-cols:\s*(\d+)/g)].map(
      (match) => Number(match[1]),
    );
    expect(columnCounts).toEqual([2, 3, 6]);
    for (const count of columnCounts) expect(6 % count).toBe(0);
    expect(storeBar).not.toContain("--home-store-cols");
  });

  it("uses cover preference for New Arrivals, groups publishers neutrally, and hides 0-entry store placeholders", () => {
    expect(store).toContain("{ preferCover: true }");
    expect(store).toContain("groupByPublisher(storeBooks)");
    expect(store).not.toContain("groupPublishersByTier");
    expect(store).not.toContain("data-publisher-tier");
    expect(store).toContain("activeBookSlugs");
  });

  it("prioritizes above-the-fold Store Core Books, uses responsive cover widths and #ui-cart, and applies content-visibility", () => {
    const bookCard = readSrc("packages/core/src/components/BookCard.astro");
    expect(store).toMatch(/<StoreBar[^>]*eagerCoreBooks/);
    expect(storeBar).toContain("eagerCoreBooks = false");
    expect(storeBar).toContain("const EAGER_CORE_BOOK_LIMIT = 2;");
    expect(storeBar).toContain("eager={index < eagerCoreCount}");
    expect(storeBar).toContain("priority={index === firstPriorityCoreIndex}");
    expect(bookCard).toContain("widths={[184, 360]}");
    expect(bookCard).toContain('sizes="(max-width: 768px) 162px, 182px"');
    expect(store).toContain("const STORE_COVER_WIDTHS = [184, 360];");
    expect(store).toContain(
      'const STORE_COVER_SIZES = "(max-width: 768px) 162px, 182px";',
    );
    expect(store).toContain('rel="preload"');
    expect(store).toContain('as="image"');
    expect(store).toContain("imagesrcset={lcpCoverPreload.srcSet}");
    expect(store).toContain(
      "imagesizes={lcpCoverPreload.srcSet ? lcpCoverPreload.sizes : undefined}",
    );
    expect(store).toContain(
      "href={lcpCoverPreload.srcSet ? undefined : lcpCoverPreload.src}",
    );
    expect(store).toContain('fetchpriority="high"');
    expect(store).toContain('slot="head"');
    expect(bookCard).toContain('href="#ui-cart"');
    expect(bookCard).not.toContain("M2 2h2l2.5 8h6l1.5-5H6.5");
    expect(bookCard).toContain("fetchpriority={coverFetchPriority}");
    expect(store).toContain("content-visibility: auto;");
    expect(store).toContain("contain-intrinsic-size: auto 340px;");
    expect(css).toContain(
      ".class-feature,\n  .class-feature .entry-card-block",
    );
  });
});
