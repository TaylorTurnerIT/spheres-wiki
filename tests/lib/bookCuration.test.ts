import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  bookPublisher,
  byNewestFirst,
  CORE_BOOK_SLUGS,
  coreBooksOf,
  DRIVETHRU_AFFILIATE_ID,
  formatStoreBuyUrl,
  groupByPublisher,
  groupPublishersByTier,
  isDisplayableSourceBook,
  isDriveThruStoreUrl,
  isStoreBook,
  isVisiblePublisherBook,
  latestReleases,
  PUBLISHER_TIER_LABELS,
  publisherSlug,
  publisherTier,
  storeHost,
} from "@/spheres/lib/bookCuration";
import type { BookMeta } from "@/spheres/types";

const book = (over: Partial<BookMeta>): BookMeta => ({
  slug: "b",
  title: "B",
  publisher: "Drop Dead Studios",
  publishedDate: "2020-01-01",
  price: "$9.99",
  buyUrl: "https://www.drivethrurpg.com/product/1/B",
  ...over,
});

describe("bookCuration", () => {
  it("normalizes blank publishers to Unknown", () => {
    expect(bookPublisher(book({ publisher: "  " }))).toBe("Unknown");
    expect(bookPublisher(book({ publisher: "Acme Press" }))).toBe("Acme Press");
  });

  it("hides internal __built-in__ and __system__ books while allowing real and Paizo books", () => {
    expect(isDisplayableSourceBook(undefined)).toBe(false);
    expect(
      isDisplayableSourceBook(
        book({ slug: "__built-in__", publisher: "__system__" }),
      ),
    ).toBe(false);
    expect(
      isDisplayableSourceBook(
        book({ slug: "__built-in__", publisher: "Drop Dead Studios" }),
      ),
    ).toBe(false);
    expect(
      isDisplayableSourceBook(
        book({ slug: "internal-book", publisher: "__system__" }),
      ),
    ).toBe(false);
    expect(
      isDisplayableSourceBook(
        book({
          slug: "ultimate-spheres-of-power",
          publisher: "Drop Dead Studios",
        }),
      ),
    ).toBe(true);
    expect(
      isDisplayableSourceBook(
        book({ slug: "pathfinder-core-rulebook", publisher: "Paizo" }),
      ),
    ).toBe(true);
  });

  it("identifies visible publisher books neutrally", () => {
    expect(
      isVisiblePublisherBook(book({ publisher: "Drop Dead Studios" })),
    ).toBe(true);
    expect(
      isVisiblePublisherBook(
        book({ publisher: "Diamond Recreational Studios" }),
      ),
    ).toBe(true);
    expect(isVisiblePublisherBook(book({ publisher: "Studio M—" }))).toBe(true);
    expect(isVisiblePublisherBook(book({ publisher: "Paizo" }))).toBe(false);
    expect(isVisiblePublisherBook(book({ publisher: "Unknown" }))).toBe(false);
    expect(isVisiblePublisherBook(book({ publisher: "__system__" }))).toBe(
      false,
    );
    expect(isVisiblePublisherBook(book({ publisher: "" }))).toBe(false);
  });

  it("sells only visible publisher books that list a price or buy link", () => {
    expect(isStoreBook(book({}))).toBe(true);
    expect(isStoreBook(book({ buyUrl: undefined }))).toBe(true);
    expect(isStoreBook(book({ price: undefined }))).toBe(true);
    expect(isStoreBook(book({ price: "  ", buyUrl: " " }))).toBe(false);
    expect(isStoreBook(book({ price: undefined, buyUrl: undefined }))).toBe(
      false,
    );
    expect(isStoreBook(book({ publisher: "Paizo" }))).toBe(false);
    expect(isStoreBook(book({ publisher: "__system__" }))).toBe(false);
  });

  it("keeps a non-commercial community book visible but off the store shelves", () => {
    const community = book({
      slug: "spheres-of-power-wiki",
      publisher: "Spheres of Power Wiki (Community)",
      publishedDate: "2030-01-01",
      price: undefined,
      buyUrl: undefined,
    });
    expect(isVisiblePublisherBook(community)).toBe(true);
    expect(isStoreBook(community)).toBe(false);
    expect(
      latestReleases([community, book({ slug: "real" })], 2).map((b) => b.slug),
    ).toEqual(["real"]);
    expect(groupByPublisher([community]).map((group) => group.name)).toEqual([
      "Spheres of Power Wiki (Community)",
    ]);
  });

  it("produces deterministic kebab-case publisher slugs", () => {
    expect(publisherSlug("Drop Dead Studios")).toBe("drop-dead-studios");
    expect(publisherSlug("Studio M—")).toBe("studio-m");
    expect(publisherSlug("Diamond Recreational Studios")).toBe(
      "diamond-recreational-studios",
    );
    expect(publisherSlug("Lost Spheres Publishing")).toBe(
      "lost-spheres-publishing",
    );
    expect(publisherSlug("Legendary Games")).toBe("legendary-games");
    expect(publisherSlug("Spheres of Power Wiki (Community)")).toBe(
      "spheres-of-power-wiki-community",
    );
  });

  it("sorts newest first", () => {
    const a = book({ slug: "old", publishedDate: "2019-01-01" });
    const b = book({ slug: "new", publishedDate: "2024-01-01" });
    expect(byNewestFirst(b, a)).toBeLessThanOrEqual(0);
    expect([...[a, b]].sort(byNewestFirst)[0]).toBe(b);
  });

  it("picks latest visible releases respecting excludeSlugs and count", () => {
    const books = [
      book({ slug: "paizo", publisher: "Paizo", publishedDate: "2026-01-01" }),
      book({
        slug: "core",
        publisher: "Drop Dead Studios",
        publishedDate: "2025-01-01",
      }),
      book({ slug: "b", publisher: "Studio M—", publishedDate: "2024-01-01" }),
      book({
        slug: "c",
        publisher: "Drop Dead Studios",
        publishedDate: "2023-01-01",
      }),
      book({
        slug: "d",
        publisher: "Legendary Games",
        publishedDate: "2022-01-01",
      }),
    ];
    expect(
      latestReleases(books, 2, new Set(["core"])).map((b) => b.slug),
    ).toEqual(["b", "c"]);
    expect(latestReleases([], 2)).toEqual([]);
  });

  it("prefers books with cover images when preferCover is enabled", () => {
    const books = [
      book({ slug: "no-cover-1", publishedDate: "2026-07-01" }),
      book({
        slug: "cover-1",
        publishedDate: "2026-03-01",
        coverImage: "c1.webp",
      }),
      book({ slug: "no-cover-2", publishedDate: "2026-02-01" }),
      book({
        slug: "cover-2",
        publishedDate: "2025-11-01",
        coverImage: "c2.webp",
      }),
    ];
    expect(
      latestReleases(books, 2, undefined, { preferCover: true }).map(
        (b) => b.slug,
      ),
    ).toEqual(["cover-1", "cover-2"]);
    expect(
      latestReleases(books.slice(0, 3), 2, undefined, {
        preferCover: true,
      }).map((b) => b.slug),
    ).toEqual(["cover-1", "no-cover-1"]);
  });

  it("returns core books in canonical order, omitting missing", () => {
    const map = new Map<string, BookMeta>([
      ["legends-of-the-spheres", book({ slug: "legends-of-the-spheres" })],
      ["spheres-of-might", book({ slug: "spheres-of-might" })],
      [
        "ultimate-spheres-of-power",
        book({ slug: "ultimate-spheres-of-power" }),
      ],
    ]);
    expect(coreBooksOf(map).map((b) => b.slug)).toEqual([
      "ultimate-spheres-of-power",
      "spheres-of-might",
      "legends-of-the-spheres",
    ]);
  });

  it("groups by publisher sorted by size desc then alphabetically, books newest first", () => {
    const books = [
      book({ slug: "1", publisher: "Zeta", publishedDate: "2020-01-01" }),
      book({ slug: "2", publisher: "Zeta", publishedDate: "2023-01-01" }),
      book({ slug: "3", publisher: "Beta Press", publishedDate: "2021-01-01" }),
      book({
        slug: "4",
        publisher: "Alpha Press",
        publishedDate: "2021-01-01",
      }),
    ];
    const groups = groupByPublisher(books);
    expect(groups.map((g) => g.name)).toEqual([
      "Zeta",
      "Alpha Press",
      "Beta Press",
    ]);
    expect(groups[0].books[0].slug).toBe("2");
  });

  it("exposes six core slugs including Spheres of Origin and Legends of the Spheres", () => {
    expect(CORE_BOOK_SLUGS).toHaveLength(6);
    expect(CORE_BOOK_SLUGS).toContain("spheres-of-origin");
    expect(CORE_BOOK_SLUGS).toContain("legends-of-the-spheres");
  });

  it("matches valid DriveThru store hosts and rejects non-DriveThru or spoofed URLs", () => {
    expect(DRIVETHRU_AFFILIATE_ID).toBe("549120");
    expect(
      isDriveThruStoreUrl(
        "https://www.drivethrurpg.com/en/product/307962/arcforge-campaign-setting-spheres-left-behind",
      ),
    ).toBe(true);
    expect(
      isDriveThruStoreUrl(
        "https://www.drivethrurpg.com/product/196160/The-Shapeshifters-Handbook",
      ),
    ).toBe(true);
    expect(
      isDriveThruStoreUrl("https://legacy.drivethrurpg.com/product/303193"),
    ).toBe(true);
    expect(isDriveThruStoreUrl("https://drivethrurpg.com/product/129448")).toBe(
      true,
    );
    expect(
      isDriveThruStoreUrl("https://www.drivethrucards.com/product/12345"),
    ).toBe(true);
    expect(
      isDriveThruStoreUrl("https://drivethrufiction.com/product/67890"),
    ).toBe(true);
    expect(
      isDriveThruStoreUrl("https://www.drivethrucomics.com/product/24680"),
    ).toBe(true);
    expect(isDriveThruStoreUrl("http://DRIVETHRURPG.COM/product/129448")).toBe(
      true,
    );

    expect(isDriveThruStoreUrl("https://paizo.com/products/btpy88yj")).toBe(
      false,
    );
    expect(
      isDriveThruStoreUrl("https://notdrivethrurpg.com/product/12345"),
    ).toBe(false);
    expect(
      isDriveThruStoreUrl("https://drivethrurpg.com.example.com/product/12345"),
    ).toBe(false);
    expect(isDriveThruStoreUrl("javascript:alert(1)")).toBe(false);
    expect(isDriveThruStoreUrl("ftp://www.drivethrurpg.com/product/1")).toBe(
      false,
    );
    expect(isDriveThruStoreUrl("not a url")).toBe(false);
    expect(isDriveThruStoreUrl("")).toBe(false);
  });

  it("appends or replaces affiliate_id on DriveThru store URLs while preserving query and fragment", () => {
    expect(
      formatStoreBuyUrl(
        "https://www.drivethrurpg.com/en/product/431419/spheres-of-guile",
      ),
    ).toBe(
      "https://www.drivethrurpg.com/en/product/431419/spheres-of-guile?affiliate_id=549120",
    );
    expect(
      formatStoreBuyUrl(
        "https://www.drivethrurpg.com/product/129448/Spheres-of-Power",
      ),
    ).toBe(
      "https://www.drivethrurpg.com/product/129448/Spheres-of-Power?affiliate_id=549120",
    );
    expect(
      formatStoreBuyUrl("https://legacy.drivethrurpg.com/product/303193"),
    ).toBe(
      "https://legacy.drivethrurpg.com/product/303193?affiliate_id=549120",
    );
    expect(formatStoreBuyUrl("https://drivethrurpg.com/product/129448")).toBe(
      "https://drivethrurpg.com/product/129448?affiliate_id=549120",
    );
    expect(
      formatStoreBuyUrl("https://www.drivethrucards.com/product/12345"),
    ).toBe("https://www.drivethrucards.com/product/12345?affiliate_id=549120");
    expect(
      formatStoreBuyUrl("https://drivethrufiction.com/product/67890"),
    ).toBe("https://drivethrufiction.com/product/67890?affiliate_id=549120");
    expect(
      formatStoreBuyUrl(
        "https://www.drivethrurpg.com/product/129448/Spheres-of-Power?src=featured#reviews",
      ),
    ).toBe(
      "https://www.drivethrurpg.com/product/129448/Spheres-of-Power?src=featured&affiliate_id=549120#reviews",
    );
    expect(
      formatStoreBuyUrl(
        "https://www.drivethrurpg.com/product/129448/Spheres-of-Power?affiliate_id=111111&src=featured#top",
      ),
    ).toBe(
      "https://www.drivethrurpg.com/product/129448/Spheres-of-Power?affiliate_id=549120&src=featured#top",
    );
    expect(
      formatStoreBuyUrl(
        "https://www.drivethrurpg.com/product/129448/Spheres-of-Power",
        "",
      ),
    ).toBe("https://www.drivethrurpg.com/product/129448/Spheres-of-Power");
  });

  it("leaves valid https non-DriveThru URLs unchanged and rejects non-https or malformed URLs", () => {
    for (const url of [
      "https://paizo.com/products/btpy88yj",
      "https://notdrivethrurpg.com/product/12345",
      "https://drivethrurpg.com.example.com/product/12345",
    ]) {
      expect(formatStoreBuyUrl(url)).toBe(url);
    }

    for (const rejected of [
      "http://www.drivethrurpg.com/product/129448/Spheres-of-Power",
      "http://paizo.com/products/btpy88yj",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "ftp://www.drivethrurpg.com/product/1",
      "//www.drivethrurpg.com/product/1",
      "not a url",
      "",
      "   ",
    ]) {
      expect(formatStoreBuyUrl(rejected)).toBeUndefined();
    }
  });

  it("formats store hostnames without www prefix and falls back when invalid", () => {
    expect(
      storeHost("https://www.drivethrurpg.com/product/129448/Spheres-of-Power"),
    ).toBe("drivethrurpg.com");
    expect(storeHost("https://legacy.drivethrurpg.com/product/303193")).toBe(
      "legacy.drivethrurpg.com",
    );
    expect(storeHost("https://paizo.com/products/btpy88yj")).toBe("paizo.com");
    expect(storeHost("not a url")).toBe("the publisher store");
    expect(storeHost("javascript:alert(1)")).toBe("the publisher store");
  });

  it("lists the real community wiki book as a publisher but not a store book", () => {
    const raw = parseYaml(
      readFileSync(
        path.resolve(
          process.cwd(),
          "src/content/spheres-of-power-wiki/_book.yaml",
        ),
        "utf8",
      ),
    ) as Record<string, string | boolean | undefined>;
    const wiki = book({
      slug: "spheres-of-power-wiki",
      title: String(raw.title),
      publisher: String(raw.publisher),
      publishedDate: String(raw.publishedDate),
      price: raw.price as string | undefined,
      buyUrl: raw.buyUrl as string | undefined,
    });
    expect(raw.staged).toBeUndefined();
    expect(raw.title).toBe("Spheres of Power Wiki");
    expect(raw.edition).toBeUndefined();
    expect(isVisiblePublisherBook(wiki)).toBe(true);
    expect(isStoreBook(wiki)).toBe(false);
    expect(groupByPublisher([wiki])[0].name).toBe(
      "Spheres of Power Wiki (Community)",
    );
  });

  it("classifies publishers into Official, Third-Party, and Community tiers while omitting empty tiers", () => {
    expect(publisherTier("Drop Dead Studios")).toBe("official");
    expect(publisherTier("Studio M—")).toBe("third-party");
    expect(publisherTier("Spheres of Power Wiki (Community)")).toBe(
      "community",
    );

    const tiers = groupPublishersByTier([
      book({ slug: "dds-1", publisher: "Drop Dead Studios" }),
      book({ slug: "drs-1", publisher: "Diamond Recreational Studios" }),
      book({ slug: "sm-1", publisher: "Studio M—" }),
    ]);
    expect(tiers.map((t) => [t.tier, t.label])).toEqual([
      ["official", PUBLISHER_TIER_LABELS.official],
      ["third-party", PUBLISHER_TIER_LABELS["third-party"]],
    ]);
    expect(tiers[0].publishers.map((p) => p.name)).toEqual([
      "Drop Dead Studios",
    ]);
    expect(tiers[1].publishers.map((p) => p.name)).toEqual([
      "Diamond Recreational Studios",
      "Studio M—",
    ]);
  });
});
