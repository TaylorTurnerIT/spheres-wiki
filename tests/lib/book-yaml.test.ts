import fs from "node:fs";
import path from "node:path";
import {
  findMissingCcByBooks,
  findMissingOglBooks,
} from "@spheres-wiki/pf1e/lib/ogl";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { wikiSiteConfig } from "@/config/wiki.site.config";
import type { BookMeta } from "@/spheres/types";

const REQUIRED_FIELDS = [
  "title",
  "publisher",
  "publishedDate",
  "price",
  "buyUrl",
] as const;
const STAGED_REQUIRED_FIELDS = ["title", "publisher"] as const;
// Non-commercial community books have no storefront, price, or release date.
const COMMUNITY_PUBLISHER_RE = /\(Community\)$/;
const EPOCH_DATE = "1970-01-01";
const VALID_EDITIONS = new Set(["polished", "ultimate", "original"]);
const VALID_LICENSES = new Set(["ogl-1.0a", "cc-by-4.0"]);
// Price must match $_.__ format (dollar + digits + dot + two digits). PLACEHOLDER is not acceptable.
const PRICE_RE = /^\$\d+\.\d{2}$/;

const contentDir = path.resolve(__dirname, "../../sites/spheres/src/content");

const SYSTEM_BOOKS = new Set(["__built-in__"]);

/** Staged and community books have no storefront data to verify. */
function hasNoStorefront(data: Record<string, unknown>): boolean {
  return (
    data.staged === true ||
    COMMUNITY_PUBLISHER_RE.test(String(data.publisher ?? "").trim())
  );
}

function getSourceBookDirs(): string[] {
  if (!fs.existsSync(contentDir)) return [];
  return fs
    .readdirSync(contentDir)
    .filter((name) => fs.statSync(path.join(contentDir, name)).isDirectory())
    .filter((name) => !SYSTEM_BOOKS.has(name))
    .sort();
}

function loadBookYaml(book: string): Record<string, unknown> | null {
  const yamlPath = path.join(contentDir, book, "_book.yaml");
  if (!fs.existsSync(yamlPath)) return null;
  try {
    return parseYaml(fs.readFileSync(yamlPath, "utf8")) ?? {};
  } catch {
    return {};
  }
}

const sourceBooks = getSourceBookDirs();

function findCoverViolation(
  book: string,
  cover: string,
  coversDir: string,
): string | null {
  if (/^(?:https?:)?\/\//.test(cover)) {
    return `${book}: coverImage="${cover}" (cannot be a hotlink)`;
  }
  if (!fs.existsSync(path.join(coversDir, cover))) {
    return `${book}: coverImage="${cover}" (file does not exist in src/assets/covers/)`;
  }
  return null;
}

function collectLiveBookMeta(): {
  bookMetaMap: Map<string, BookMeta>;
  liveSlugs: Set<string>;
} {
  const bookMetaMap = new Map<string, BookMeta>();
  const liveSlugs = new Set<string>();
  const hasMarkdown = (dir: string): boolean => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (hasMarkdown(path.join(dir, entry.name))) return true;
      } else if (entry.name.endsWith(".md")) {
        return true;
      }
    }
    return false;
  };

  for (const book of sourceBooks) {
    const data = loadBookYaml(book);
    if (!data) continue;
    bookMetaMap.set(book, { slug: book, ...data } as BookMeta);
    if (hasMarkdown(path.join(contentDir, book))) {
      liveSlugs.add(book);
    }
  }
  return { bookMetaMap, liveSlugs };
}

describe("_book.yaml validation", () => {
  it("every source book directory has a _book.yaml", () => {
    const missing = sourceBooks.filter(
      (book) => !fs.existsSync(path.join(contentDir, book, "_book.yaml")),
    );
    if (missing.length > 0) {
      expect.fail(`Missing _book.yaml in:\n  ${missing.join("\n  ")}`);
    }
  });

  it("every _book.yaml has all required fields filled (no empty values)", () => {
    const violations: string[] = [];
    for (const book of sourceBooks) {
      const data = loadBookYaml(book);
      if (!data) continue;
      const fields = hasNoStorefront(data)
        ? STAGED_REQUIRED_FIELDS
        : REQUIRED_FIELDS;
      for (const field of fields) {
        const val = data[field];
        if (val === undefined || String(val).trim() === "") {
          violations.push(`${book}: "${field}" is empty or missing`);
        }
      }
    }
    if (violations.length > 0) {
      expect.fail(
        `Incomplete _book.yaml fields:\n  ${violations.join("\n  ")}`,
      );
    }
  });

  it("no live _book.yaml uses epoch date placeholder (1970-01-01)", () => {
    const violations: string[] = [];
    for (const book of sourceBooks) {
      const data = loadBookYaml(book);
      if (!data || hasNoStorefront(data)) continue;
      if (String(data.publishedDate ?? "") === EPOCH_DATE) {
        violations.push(book);
      }
    }
    if (violations.length > 0) {
      expect.fail(`Epoch date placeholder in:\n  ${violations.join("\n  ")}`);
    }
  });

  it("no live _book.yaml uses PLACEHOLDER for price — must be $_.__ format", () => {
    const violations: string[] = [];
    for (const book of sourceBooks) {
      const data = loadBookYaml(book);
      if (!data || hasNoStorefront(data)) continue;
      const price = String(data.price ?? "");
      if (price === "PLACEHOLDER" || !PRICE_RE.test(price)) {
        violations.push(
          `${book}: price="${price}" (must be $_.__ e.g. $19.99)`,
        );
      }
    }
    if (violations.length > 0) {
      expect.fail(`Invalid price in:\n  ${violations.join("\n  ")}`);
    }
  });

  it("every non-empty buyUrl in _book.yaml is a valid https: URL", () => {
    const violations: string[] = [];
    for (const book of sourceBooks) {
      const raw = loadBookYaml(book)?.buyUrl;
      if (raw === undefined || String(raw).trim() === "") continue;
      const buyUrl = String(raw).trim();
      if (!URL.canParse(buyUrl) || new URL(buyUrl).protocol !== "https:") {
        violations.push(`${book}: buyUrl="${buyUrl}" (must be an https: URL)`);
      }
    }
    if (violations.length > 0) {
      expect.fail(`Invalid buyUrl in:\n  ${violations.join("\n  ")}`);
    }
  });

  it("coverImage must be a local file and must exist in sites/spheres/src/assets/covers/", () => {
    const coversDir = path.resolve(
      __dirname,
      "../../sites/spheres/src/assets/covers",
    );
    const violations = sourceBooks
      .map((book) => {
        const cover = String(loadBookYaml(book)?.coverImage ?? "").trim();
        if (!cover || cover === "undefined") return null;
        return findCoverViolation(book, cover, coversDir);
      })
      .filter((item): item is string => item !== null);
    if (violations.length > 0) {
      expect.fail(`Invalid coverImage in:\n  ${violations.join("\n  ")}`);
    }
  });

  it("optional edition field is 'polished', 'ultimate' or 'original'", () => {
    const violations: string[] = [];
    for (const book of sourceBooks) {
      const edition = loadBookYaml(book)?.edition;
      if (edition !== undefined && !VALID_EDITIONS.has(String(edition))) {
        violations.push(`${book}: edition="${String(edition)}"`);
      }
    }
    if (violations.length > 0) {
      expect.fail(`Invalid edition in:\n  ${violations.join("\n  ")}`);
    }
  });

  it("optional license field is 'ogl-1.0a' or 'cc-by-4.0'", () => {
    const violations: string[] = [];
    for (const book of sourceBooks) {
      const license = loadBookYaml(book)?.license;
      if (license !== undefined && !VALID_LICENSES.has(String(license))) {
        violations.push(`${book}: license="${String(license)}"`);
      }
    }
    if (violations.length > 0) {
      expect.fail(`Invalid license in:\n  ${violations.join("\n  ")}`);
    }
  });

  it("every live commercial book with entries has an OGL Section 15 notice in legal.md or _book.yaml oglNotice", () => {
    const legalMd = fs.readFileSync(
      path.join(contentDir, "__built-in__/articles/legal.md"),
      "utf8",
    );
    const { bookMetaMap, liveSlugs } = collectLiveBookMeta();

    const missing = findMissingOglBooks(bookMetaMap, legalMd, liveSlugs, {
      publisherOrder: wikiSiteConfig.publisherOrder,
      legalTitleAliases: wikiSiteConfig.legalTitleAliases,
    });
    if (missing.length > 0) {
      expect.fail(
        `Live commercial books missing from OGL Section 15 (add oglNotice in _book.yaml or notice in legal.md):\n  ${missing.map((b) => `${b.slug} (${b.title})`).join("\n  ")}`,
      );
    }
  });

  it("every live non-staged cc-by-4.0 book with entries has a non-empty attribution in _book.yaml", () => {
    const { bookMetaMap, liveSlugs } = collectLiveBookMeta();
    const missing = findMissingCcByBooks(bookMetaMap, liveSlugs);
    if (missing.length > 0) {
      expect.fail(
        `Live non-staged cc-by-4.0 books missing attribution in _book.yaml:\n  ${missing.map((b) => `${b.slug} (${b.title})`).join("\n  ")}`,
      );
    }
  });
});
