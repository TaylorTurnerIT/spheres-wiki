import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const store = readSrc("src/pages/store/index.astro");
const storeBar = readSrc("src/components/StoreBar.astro");
const css = readSrc("src/styles/global.css");

describe("Store top showcase", () => {
  it("reuses the Home StoreBar without its header", () => {
    expect(store).toMatch(/<StoreBar[^>]*showHeader=\{false\}/);
    expect(storeBar).toContain("showHeader = true");
  });

  it("shows every core book outside a carousel", () => {
    expect(store).toContain("coreBooks={featuredCoreBooks}");
    expect(store).not.toMatch(/featuredCoreBooks\.map\(/);
    expect(storeBar).not.toContain("StoreCarousel");
  });

  it("keeps core books out of New Arrivals", () => {
    expect(store).toContain("new Set([...CORE_BOOK_SLUGS, 'unknown-source'])");
  });

  it("marks missing core books as coming soon", () => {
    expect(storeBar).toContain("comingSoon={book.isComingSoon}");
  });

  it("splits the six core books into even rows", () => {
    const columnCounts = [...css.matchAll(/--home-store-cols:\s*(\d+)/g)].map(
      (match) => Number(match[1]),
    );
    expect(columnCounts.length).toBeGreaterThan(0);
    for (const count of columnCounts) expect(6 % count).toBe(0);
  });

  it("uses cover preference for New Arrivals, groups publishers by tier, and hides 0-entry store placeholders", () => {
    expect(store).toContain("{ preferCover: true }");
    expect(store).toContain("groupPublishersByTier");
    expect(store).toContain("activeBookSlugs");
  });
});
