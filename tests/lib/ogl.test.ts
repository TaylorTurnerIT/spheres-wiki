import fs from "node:fs";
import path from "node:path";
import {
  buildAutoOglGroups,
  buildCcByAttributionGroups,
  findMissingCcByBooks,
  findMissingOglBooks,
  isBookCoveredInLegalMd,
  isCcByBook,
  isCommercialOglBook,
  normalizeOglTitle,
} from "@spheres-wiki/pf1e/lib/ogl";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { wikiSiteConfig } from "@/config/wiki.site.config";
import type { BookMeta } from "@/spheres/types";

const CONTENT_DIR = path.resolve(__dirname, "../../sites/spheres/src/content");

function bookHasMarkdown(bookDir: string): boolean {
  const walk = (dir: string): boolean => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (walk(path.join(dir, entry.name))) return true;
      } else if (entry.name.endsWith(".md")) {
        return true;
      }
    }
    return false;
  };
  return walk(bookDir);
}

describe("ogl Section 15 automation", () => {
  it("normalizes punctuation, smart quotes, ampersands, and leading articles", () => {
    expect(normalizeOglTitle("The Conjurer’s Handbook")).toBe(
      "conjurer s handbook",
    );
    expect(normalizeOglTitle("Diamond Spheres: Erudition & Esoterica")).toBe(
      "diamond spheres erudition and esoterica",
    );
    expect(normalizeOglTitle("Baron’s Imposing Mausoleum")).toBe(
      "baron s imposing mausoleum",
    );
  });

  it("identifies commercial OGL books vs staged, built-in, empty, or community books", () => {
    const base: BookMeta = {
      slug: "sample-book",
      title: "Sample Book",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-01-01",
    };
    expect(isCommercialOglBook(base, true)).toBe(true);
    expect(isCommercialOglBook(base, false)).toBe(false);
    expect(isCommercialOglBook({ ...base, staged: true }, true)).toBe(false);
    expect(isCommercialOglBook({ ...base, slug: "__built-in__" }, true)).toBe(
      false,
    );
    expect(
      isCommercialOglBook(
        { ...base, publisher: "Spheres of Power Wiki (Community)" },
        true,
      ),
    ).toBe(false);
    expect(isCommercialOglBook({ ...base, license: "ogl-1.0a" }, true)).toBe(
      true,
    );
    expect(isCommercialOglBook({ ...base, license: "cc-by-4.0" }, true)).toBe(
      false,
    );
  });

  it("excludes books already listed in legal.md and groups missing ones by publisher", () => {
    const legalMd = [
      "## Section 15: Copyright Notices",
      "",
      "### Drop Dead Studios",
      "",
      "Spheres of Power © 2014, Drop Dead Studios; Authors: Adam Meyers",
      "",
      "## Website Policies & Attribution",
    ].join("\n");

    const map = new Map<string, BookMeta>([
      [
        "spheres-of-power",
        {
          slug: "spheres-of-power",
          title: "Spheres of Power",
          publisher: "Drop Dead Studios",
          publishedDate: "2014-08-01",
          oglNotice: "Duplicate notice should not render",
        },
      ],
      [
        "spheres-of-origin",
        {
          slug: "spheres-of-origin",
          title: "Spheres of Origin",
          publisher: "Drop Dead Studios",
          publishedDate: "2022-02-25",
          oglNotice:
            "Spheres of Origin, © 2022, Drop Dead Studios; Author: Matt Daley",
        },
      ],
      [
        "diamond-book",
        {
          slug: "diamond-book",
          title: "Diamond Book",
          publisher: "Diamond Recreational Studios",
          publishedDate: "2025-01-01",
          oglNotice:
            "Diamond Book, © 2025, Diamond Recreational Studios; Author: Test",
        },
      ],
      [
        "missing-notice-book",
        {
          slug: "missing-notice-book",
          title: "Missing Notice Book",
          publisher: "Drop Dead Studios",
          publishedDate: "2026-01-01",
        },
      ],
    ]);

    const live = new Set(map.keys());
    const sop = map.get("spheres-of-power");
    const soo = map.get("spheres-of-origin");
    if (!sop || !soo) throw new Error("Expected test books in map");
    expect(isBookCoveredInLegalMd(sop, legalMd)).toBe(true);
    expect(isBookCoveredInLegalMd(soo, legalMd)).toBe(false);

    const oglOptions = {
      publisherOrder: wikiSiteConfig.publisherOrder,
      legalTitleAliases: wikiSiteConfig.legalTitleAliases,
    };
    const groups = buildAutoOglGroups(map, legalMd, live, oglOptions);
    expect(groups).toEqual([
      {
        publisher: "Drop Dead Studios",
        slug: "ogl-drop-dead-studios",
        notices: [
          {
            slug: "spheres-of-origin",
            title: "Spheres of Origin",
            notice:
              "Spheres of Origin, © 2022, Drop Dead Studios; Author: Matt Daley",
          },
        ],
      },
      {
        publisher: "Diamond Recreational Studios",
        slug: "ogl-diamond-recreational-studios",
        notices: [
          {
            slug: "diamond-book",
            title: "Diamond Book",
            notice:
              "Diamond Book, © 2025, Diamond Recreational Studios; Author: Test",
          },
        ],
      },
    ]);

    expect(findMissingOglBooks(map, legalMd, live).map((b) => b.slug)).toEqual([
      "missing-notice-book",
    ]);
  });

  it("includes all 16 auto-generated notices from live _book.yaml files", () => {
    const legalMd = fs.readFileSync(
      path.join(CONTENT_DIR, "__built-in__/articles/legal.md"),
      "utf8",
    );
    const map = new Map<string, BookMeta>();
    const liveSlugs = new Set<string>();
    for (const slug of fs.readdirSync(CONTENT_DIR)) {
      const yamlPath = path.join(CONTENT_DIR, slug, "_book.yaml");
      if (!fs.existsSync(yamlPath)) continue;
      const parsed = parseYaml(fs.readFileSync(yamlPath, "utf8")) ?? {};
      map.set(slug, { slug, ...parsed });
      if (bookHasMarkdown(path.join(CONTENT_DIR, slug))) {
        liveSlugs.add(slug);
      }
    }

    const oglOptions = {
      publisherOrder: wikiSiteConfig.publisherOrder,
      legalTitleAliases: wikiSiteConfig.legalTitleAliases,
    };
    expect(findMissingOglBooks(map, legalMd, liveSlugs, oglOptions)).toEqual(
      [],
    );
    const groups = buildAutoOglGroups(map, legalMd, liveSlugs, oglOptions);
    const totalAutoNotices = groups.reduce(
      (sum, group) => sum + group.notices.length,
      0,
    );
    expect(totalAutoNotices).toBe(16);
  });

  it("sorts publishers alphabetically by default when no publisherOrder is provided", () => {
    const map = new Map<string, BookMeta>([
      [
        "zeta-book",
        {
          slug: "zeta-book",
          title: "Zeta Book",
          publisher: "Zeta Press",
          publishedDate: "2026-01-01",
          oglNotice: "Zeta Book, © 2026, Zeta Press",
        },
      ],
      [
        "alpha-book",
        {
          slug: "alpha-book",
          title: "Alpha Book",
          publisher: "Alpha Games",
          publishedDate: "2026-01-01",
          oglNotice: "Alpha Book, © 2026, Alpha Games",
        },
      ],
    ]);
    const groups = buildAutoOglGroups(map, "", new Set(map.keys()));
    expect(groups.map((g) => g.publisher)).toEqual([
      "Alpha Games",
      "Zeta Press",
    ]);
  });
});

describe("CC-BY-4.0 licensing & attribution", () => {
  it("identifies live non-staged CC-BY-4.0 books including community books", () => {
    const base: BookMeta = {
      slug: "cc-srd",
      title: "5e SRD 5.2",
      publisher: "Partner Press",
      publishedDate: "2026-01-01",
      license: "cc-by-4.0",
    };
    expect(isCcByBook(base, true)).toBe(true);
    expect(
      isCcByBook({ ...base, publisher: "Wiki Helpers (Community)" }, true),
    ).toBe(true);
    expect(isCcByBook(base, false)).toBe(false);
    expect(isCcByBook({ ...base, staged: true }, true)).toBe(false);
    expect(isCcByBook({ ...base, slug: "__built-in__" }, true)).toBe(false);
    expect(isCcByBook({ ...base, license: "ogl-1.0a" }, true)).toBe(false);
    expect(isCcByBook({ ...base, license: undefined }, true)).toBe(false);
  });

  it("finds live non-staged CC-BY-4.0 books missing attribution via findMissingCcByBooks", () => {
    const map = new Map<string, BookMeta>([
      [
        "srd-valid",
        {
          slug: "srd-valid",
          title: "SRD Valid",
          publisher: "Wizards of the Coast",
          publishedDate: "2025-04-22",
          license: "cc-by-4.0",
          attribution:
            "This work includes material from the System Reference Document 5.2 by Wizards of the Coast LLC.",
        },
      ],
      [
        "srd-missing",
        {
          slug: "srd-missing",
          title: "SRD Missing",
          publisher: "Partner Press",
          publishedDate: "2026-01-01",
          license: "cc-by-4.0",
        },
      ],
      [
        "community-missing",
        {
          slug: "community-missing",
          title: "Community Missing",
          publisher: "5e Wiki (Community)",
          publishedDate: "2026-01-01",
          license: "cc-by-4.0",
          attribution: "   ",
        },
      ],
      [
        "staged-cc",
        {
          slug: "staged-cc",
          title: "Staged CC",
          publisher: "Partner Press",
          publishedDate: "2026-01-01",
          license: "cc-by-4.0",
          staged: true,
        },
      ],
      [
        "empty-cc",
        {
          slug: "empty-cc",
          title: "Empty CC",
          publisher: "Partner Press",
          publishedDate: "2026-01-01",
          license: "cc-by-4.0",
        },
      ],
      [
        "ogl-default",
        {
          slug: "ogl-default",
          title: "OGL Default",
          publisher: "Partner Press",
          publishedDate: "2026-01-01",
        },
      ],
    ]);

    const liveSlugs = new Set([
      "srd-valid",
      "srd-missing",
      "community-missing",
      "staged-cc",
      "ogl-default",
    ]);

    expect(findMissingCcByBooks(map, liveSlugs).map((b) => b.slug)).toEqual([
      "community-missing",
      "srd-missing",
    ]);
  });

  it("groups CC-BY-4.0 attribution notices by publisher with default and custom licenseUrl", () => {
    const map = new Map<string, BookMeta>([
      [
        "srd-52",
        {
          slug: "srd-52",
          title: "System Reference Document 5.2",
          publisher: "Wizards of the Coast",
          publishedDate: "2025-04-22",
          license: "cc-by-4.0",
          attribution:
            "SRD 5.2 by Wizards of the Coast LLC, licensed under CC BY 4.0.",
        },
      ],
      [
        "alpha-cc",
        {
          slug: "alpha-cc",
          title: "Alpha CC Supplement",
          publisher: "Alpha Press",
          publishedDate: "2026-02-01",
          license: "cc-by-4.0",
          attribution: "Alpha CC Supplement by Alpha Press.",
          licenseUrl: "https://creativecommons.org/licenses/by/4.0/legalcode",
        },
      ],
      [
        "ogl-book",
        {
          slug: "ogl-book",
          title: "OGL Book",
          publisher: "Drop Dead Studios",
          publishedDate: "2020-01-01",
          license: "ogl-1.0a",
          oglNotice: "OGL notice",
        },
      ],
    ]);

    const groups = buildCcByAttributionGroups(map, new Set(map.keys()), {
      publisherOrder: ["Wizards of the Coast"],
    });

    expect(groups).toEqual([
      {
        publisher: "Wizards of the Coast",
        slug: "cc-by-wizards-of-the-coast",
        notices: [
          {
            slug: "srd-52",
            title: "System Reference Document 5.2",
            attribution:
              "SRD 5.2 by Wizards of the Coast LLC, licensed under CC BY 4.0.",
            licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
          },
        ],
      },
      {
        publisher: "Alpha Press",
        slug: "cc-by-alpha-press",
        notices: [
          {
            slug: "alpha-cc",
            title: "Alpha CC Supplement",
            attribution: "Alpha CC Supplement by Alpha Press.",
            licenseUrl: "https://creativecommons.org/licenses/by/4.0/legalcode",
          },
        ],
      },
    ]);
  });
});
