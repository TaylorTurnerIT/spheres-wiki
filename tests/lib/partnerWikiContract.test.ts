/**
 * Synthetic partner-wiki contract test suite (Gate C5).
 *
 * Proves that partner wikis with N = 0, N = 2 (Kineticist fire + water), and
 * N = 8 subsystem accents pass every portable verification engine and
 * cross-wiki contract with ZERO imports from `src/spheres/`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildExternalLinkIndexManifest,
  type CoreBookMeta,
  type CoreEntryStore,
  type ExternalWikiManifest,
  lookupExternalWikiLink,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  buildSearchClientConfig,
  formatCrossWikiSearchFallbackUrl,
} from "@spheres-wiki/core/contracts/searchRegistry";
import type {
  WikiSystemAccent,
  WikiThemeConfig,
  WikiThemeDefinition,
} from "@spheres-wiki/core/contracts/wikiConfig";
import { createRemarkEntryLinks } from "@spheres-wiki/core/lib/remarkEntryLinks";
import { DEFAULT_TIER_MIXES } from "@spheres-wiki/core/theme/colorPareto";
import { synthesizeTheme } from "@spheres-wiki/core/theme/themeSynth";
import { afterEach, describe, expect, it } from "vitest";
import { verifyContentEntries } from "../../scripts/lib/content-entries-check.mjs";
import { verifyContentRoutes } from "../../scripts/lib/content-routes-check.mjs";
import { runCssConformanceChecks } from "../../scripts/lib/css-conformance.mjs";
import { runCoreIdiomChecks } from "../../scripts/lib/idiom-checks.mjs";
import { verifyImagePayloads } from "../../scripts/lib/image-payload.mjs";
import { verifyOglCompliance } from "../../scripts/lib/ogl-check.mjs";
import { verifyPerformanceBudgets } from "../../scripts/lib/performance-checker.mjs";
import { verifyTagRules } from "../../scripts/lib/tag-validation.mjs";
import {
  verifyDesignDocsParity,
  verifyThemeData,
} from "../../scripts/lib/theme-data-check.mjs";
import { verifyTocCoverage } from "../../scripts/lib/toc-coverage-check.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function buildPartnerThemeConfig(
  accents: readonly WikiSystemAccent[],
): WikiThemeConfig {
  const synthConfig = { systemAccents: accents };
  const lightSynth = synthesizeTheme(
    {
      id: "partner-light",
      name: "Partner Light",
      polarity: "light",
      surfaceHue: 70,
      surfaceChroma: 0.015,
      bgLightness: 0.96,
      brandHue: 230,
      minContrast: 4.5,
    },
    DEFAULT_TIER_MIXES,
    synthConfig,
  );
  const darkSynth = synthesizeTheme(
    {
      id: "partner-dark",
      name: "Partner Dark",
      polarity: "dark",
      surfaceHue: 250,
      surfaceChroma: 0.015,
      bgLightness: 0.16,
      brandHue: 210,
      minContrast: 4.5,
    },
    DEFAULT_TIER_MIXES,
    synthConfig,
  );

  const lightTheme: WikiThemeDefinition = {
    id: "partner-light",
    label: "Partner Light",
    description: "Synthesized partner light theme",
    polarity: "light",
    isDefault: true,
    heroVariant: "default",
    tokens: { ...lightSynth.tokens },
  };
  const darkTheme: WikiThemeDefinition = {
    id: "partner-dark",
    label: "Partner Dark",
    description: "Synthesized partner dark theme",
    polarity: "dark",
    isDefault: true,
    heroVariant: "default",
    tokens: { ...darkSynth.tokens },
  };

  const tokenKeys = Object.keys(lightSynth.tokens);
  return {
    storageKey: "partner-theme",
    customStorageKey: "partner-custom-theme",
    defaultLightTheme: "partner-light",
    defaultDarkTheme: "partner-dark",
    builderHref: "/preferences/",
    sharedCookieDomain: "spheres.wiki",
    tokenKeys,
    systemAccents: accents,
    themes: [lightTheme, darkTheme],
    lightThemes: [lightTheme],
    darkThemes: [darkTheme],
    themeById: {
      [lightTheme.id]: lightTheme,
      [darkTheme.id]: darkTheme,
    },
    legacyAliases: {},
  };
}

describe("Partner wiki portable contract suite (Gate C5, zero Spheres imports)", () => {
  it("keeps this test suite strictly free of src/spheres/ imports", () => {
    const selfPath = fileURLToPath(import.meta.url);
    const source = fs.readFileSync(selfPath, "utf8");
    expect(source).not.toMatch(/from\s+["'][^"']*\/spheres\//);
  });

  it.each([
    { label: "N=0 (single-brand wiki)", accents: [] as WikiSystemAccent[] },
    {
      label: "N=2 (Kineticist fire + water)",
      accents: [
        {
          id: "fire",
          cssKey: "fire",
          label: "Fire",
          cssVar: "--clr-fire",
        },
        {
          id: "water",
          cssKey: "water",
          label: "Water",
          cssVar: "--clr-water",
        },
      ],
    },
    {
      label: "N=8 (eight-school subsystem)",
      accents: Array.from({ length: 8 }, (_, idx) => ({
        id: `school-${idx + 1}`,
        cssKey: `school${idx + 1}`,
        label: `School ${idx + 1}`,
        cssVar: `--clr-school${idx + 1}`,
      })),
    },
  ])(
    "synthesizes and verifies partner themes for $label via themeSynth + verifyThemeData + verifyDesignDocsParity",
    ({ accents }) => {
      const themeConfig = buildPartnerThemeConfig(accents);
      const dataResult = verifyThemeData(themeConfig);
      expect(dataResult.errors).toEqual([]);
      expect(dataResult.passed).toBe(true);
      expect(dataResult.verifiedThemes).toBe(2);

      const dir = makeTempDir("partner-design-");
      const designMd = path.join(dir, "DESIGN.md");
      fs.writeFileSync(
        designMd,
        "# Partner Design\n- `partner-light`\n- `partner-dark`\n",
      );
      const docResult = verifyDesignDocsParity(themeConfig.themes, designMd);
      expect(docResult.passed).toBe(true);
      expect(docResult.documentedCount).toBe(2);
    },
  );

  it("passes runCoreIdiomChecks and runCssConformanceChecks on a clean partner src/ tree", () => {
    const rootDir = makeTempDir("partner-src-");
    fs.mkdirSync(path.join(rootDir, "src/styles"), { recursive: true });
    fs.mkdirSync(path.join(rootDir, "src/pages"), { recursive: true });
    fs.writeFileSync(
      path.join(rootDir, "src/styles/app.css"),
      "@layer components { .card { color: var(--clr-text); font-size: var(--fs-base); z-index: var(--z-sticky); } }\n",
    );
    fs.writeFileSync(
      path.join(rootDir, "src/pages/index.astro"),
      "---\nconst title = 'Kineticist';\n---\n<main><h1>{title}</h1></main>\n",
    );

    const idiomRes = runCoreIdiomChecks(rootDir, {
      siteBrandPattern: /kineticist\.spheres\.wiki/,
    });
    expect(idiomRes.passed).toBe(true);
    expect(idiomRes.failures).toEqual([]);

    const budgetPath = path.join(rootDir, "css-budget.json");
    fs.writeFileSync(
      budgetPath,
      JSON.stringify({ stylesAggregate: {}, astroFiles: {} }),
    );
    const cssRes = runCssConformanceChecks(rootDir, { budgetPath });
    expect(cssRes.passed).toBe(true);
    expect(cssRes.violations).toEqual([]);
  });

  it("verifies partner content entries, tags, routes, TOC, image payloads, and performance budgets", () => {
    const rootDir = makeTempDir("partner-site-");
    const contentDir = path.join(rootDir, "content");
    const distDir = path.join(rootDir, "dist");

    fs.mkdirSync(path.join(contentDir, "kineticist-core/fire/elements"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(contentDir, "kineticist-core/tags"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(contentDir, "kineticist-core/_book.yaml"),
      "title: Kineticist Core\npublisher: Partner Press\npublishedDate: '2026-01-01'\n",
    );
    fs.writeFileSync(
      path.join(contentDir, "kineticist-core/tags/burn.md"),
      "---\nid: burn\nlabel: Burn\n---\nBurn cost tag.\n",
    );
    fs.writeFileSync(
      path.join(contentDir, "kineticist-core/fire/elements/fire-blast.md"),
      "---\nid: fire-blast\nname: Fire Blast\ntags: [burn]\n---\nA jet of flame.\n",
    );

    const contentRes = verifyContentEntries(contentDir, {
      inferFromPath: (rel) => {
        const parts = rel.split(path.sep);
        if (parts[0] === "tags") {
          return { type: "tag", id: path.basename(rel, ".md") };
        }
        return {
          system: parts[0],
          type: "element",
          id: path.basename(rel, ".md"),
        };
      },
      tagRuleOptions: { bannedTagIds: new Set(["banned-publisher"]) },
    });
    expect(contentRes.errors).toEqual([]);
    expect(contentRes.passed).toBe(true);
    expect(contentRes.filesChecked).toBe(2);

    const badTagRes = verifyTagRules(
      [
        {
          entryType: "element",
          id: "fire-blast",
          relPath: "fire/fire-blast.md",
          tags: ["banned-publisher"],
        },
      ],
      { bannedTagIds: new Set(["banned-publisher"]) },
    );
    expect(badTagRes.passed).toBe(false);

    fs.mkdirSync(path.join(distDir, "_astro"), { recursive: true });
    fs.mkdirSync(path.join(distDir, "fire/fire-blast"), { recursive: true });
    fs.writeFileSync(path.join(distDir, "_astro/fire.webp"), "fakewebpbytes");
    fs.writeFileSync(
      path.join(distDir, "index.html"),
      '<link rel="canonical" href="https://kineticist.spheres.wiki/"><img data-element-icon src="/_astro/fire.webp" loading="lazy" width="32" height="32">',
    );
    fs.writeFileSync(
      path.join(distDir, "fire/fire-blast/index.html"),
      '<aside><a data-toc-item="fire-blast">Fire Blast</a></aside><section class="entry-card-block" id="fire-blast">Fire Blast</section>',
    );

    const routeRes = verifyContentRoutes(
      distDir,
      [{ type: "element", system: "fire", id: "fire-blast" }],
      {
        routeFor: (entry) => `/${entry.system}/${entry.id}/`,
        seoAssertions: [
          {
            relPath: "index.html",
            patterns: [
              [
                "partner canonical",
                /<link rel="canonical" href="https:\/\/kineticist\.spheres\.wiki\/">/,
              ],
            ],
          },
        ],
      },
    );
    expect(routeRes.passed).toBe(true);

    const tocRes = verifyTocCoverage(distDir, {
      hubRouteMatcher: (rel) => /^fire\/[^/]+\/index\.html$/.test(rel),
    });
    expect(tocRes.passed).toBe(true);
    expect(tocRes.pagesChecked).toBe(1);

    const imgRes = verifyImagePayloads(
      fs.readFileSync(path.join(distDir, "index.html"), "utf8"),
      distDir,
      {
        label: "Element",
        spriteSelector: "[data-element-sprite] image",
        templateSelector: "",
        imageSelector: "img[data-element-icon]",
      },
    );
    expect(imgRes.count).toBe(1);

    const perfRes = verifyPerformanceBudgets(
      distDir,
      [
        {
          label: "element",
          max: 50_000,
          matches: (f) => f === "fire/fire-blast/index.html",
        },
      ],
      { logger: () => {} },
    );
    expect(perfRes.passed).toBe(true);
    expect(perfRes.checkedHtml).toBe(1);
  });

  it("enforces OGL compliance for partner publishers via verifyOglCompliance", () => {
    const books = new Map<string, CoreBookMeta>([
      [
        "kineticist-core",
        {
          slug: "kineticist-core",
          title: "Kineticist Core",
          publisher: "Partner Press",
          publishedDate: "2026-01-01",
          oglNotice: "Kineticist Core Copyright 2026 Partner Press.",
        },
      ],
      [
        "uncovered-book",
        {
          slug: "uncovered-book",
          title: "Missing License Book",
          publisher: "Partner Press",
          publishedDate: "2026-02-01",
        },
      ],
    ]);
    const legalMd = "## Section 15:\nOpen Game License v 1.0a\n";

    const ok = verifyOglCompliance(
      books,
      legalMd,
      new Set(["kineticist-core"]),
    );
    expect(ok.passed).toBe(true);

    const missing = verifyOglCompliance(
      books,
      legalMd,
      new Set(["kineticist-core", "uncovered-book"]),
    );
    expect(missing.passed).toBe(false);
    expect(missing.missingBooks.map((b) => b.slug)).toEqual(["uncovered-book"]);
  });

  it("resolves cross-wiki links (including aliases), emits link-index manifests, and formats cross-wiki search fallback", () => {
    const manifests: Record<string, ExternalWikiManifest> = {
      spheres: {
        slug: "spheres",
        origin: "https://spheres.wiki",
        entries: [
          {
            type: "sphere",
            system: "power",
            id: "alteration",
            name: "Alteration",
            href: "/power/alteration/",
          },
          {
            type: "talent",
            system: "power",
            id: "size-change-usop",
            name: "Size Change",
            href: "/power/alteration/size-change-usop/",
            aliases: ["size-change"],
          },
        ],
      },
      "kineticist-wiki": {
        slug: "kineticist-wiki",
        origin: "https://kineticist.spheres.wiki/",
        entries: [
          {
            type: "element",
            id: "fire",
            name: "Fire",
            href: "/elements/fire/",
          },
        ],
      },
    };

    expect(
      lookupExternalWikiLink(manifests, "spheres", {
        type: "talent",
        system: "power",
        id: "size-change",
      }),
    ).toBe("https://spheres.wiki/power/alteration/size-change-usop/");

    expect(
      lookupExternalWikiLink(manifests, "kineticist-wiki", {
        type: "element",
        id: "fire",
      }),
    ).toBe("https://kineticist.spheres.wiki/elements/fire/");

    const remarkPlugin = createRemarkEntryLinks({
      entryTypes: ["element", "talent"],
      getEntryUrl: () => null,
      getEntryUrlByName: () => null,
      externalManifests: manifests,
    });
    const tree = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "link",
              url: "@spheres:power:talent:size-change#notes",
              children: [{ type: "text", value: "Size Change" }],
            },
            {
              type: "link",
              url: "@kineticist-wiki:element:fire",
              children: [{ type: "text", value: "Fire" }],
            },
          ],
        },
      ],
    };
    remarkPlugin()(tree);
    expect(tree.children[0].children[0].url).toBe(
      "https://spheres.wiki/power/alteration/size-change-usop/#notes",
    );
    expect(tree.children[0].children[1].url).toBe(
      "https://kineticist.spheres.wiki/elements/fire/",
    );

    const brokenTree = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "link",
              url: "@spheres:power:sphere:does-not-exist",
              children: [{ type: "text", value: "Missing" }],
            },
          ],
        },
      ],
    };
    expect(() => remarkPlugin()(brokenTree)).toThrow(/Unresolved entry link/);

    const fakeStore = {
      types: () => ["element"],
      hasType: (t: string) => t === "element",
      values: () =>
        [
          {
            type: "element",
            id: "fire-revised",
            canonicalId: "fire",
            name: "Fire",
            system: "kineticist",
            sourceBook: "kineticist-core",
            tags: [],
          },
        ][Symbol.iterator](),
      urlOf: (e: { id: string }) => `/elements/${e.id}/`,
    } as unknown as CoreEntryStore;

    const emitted = buildExternalLinkIndexManifest({
      slug: "kineticist",
      origin: "https://kineticist.spheres.wiki/",
      store: fakeStore,
    });
    expect(emitted).toEqual({
      slug: "kineticist",
      origin: "https://kineticist.spheres.wiki",
      entries: [
        {
          type: "element",
          id: "fire-revised",
          name: "Fire",
          href: "/elements/fire-revised/",
          system: "kineticist",
          aliases: ["fire"],
        },
      ],
    });

    const searchCfg = buildSearchClientConfig({}, [], [], {
      crossWikiSearchFallback: {
        label: "Search Spheres Wiki Network",
        urlTemplate: "https://spheres.wiki/search/?q={query}",
      },
    });
    expect(searchCfg.crossWikiSearchFallback?.label).toBe(
      "Search Spheres Wiki Network",
    );
    expect(
      formatCrossWikiSearchFallbackUrl(
        searchCfg.crossWikiSearchFallback?.urlTemplate ?? "",
        "size change & fire",
      ),
    ).toBe("https://spheres.wiki/search/?q=size%20change%20%26%20fire");
  });

  it("fails verifyContentRoutes when sitemap-0.xml includes a noindex HTML page", () => {
    const distDir = makeTempDir("partner-noindex-sitemap-");
    fs.mkdirSync(path.join(distDir, "ok"), { recursive: true });
    fs.mkdirSync(path.join(distDir, "old"), { recursive: true });
    fs.writeFileSync(
      path.join(distDir, "ok/index.html"),
      '<!doctype html><html><head><link rel="canonical" href="https://example.test/ok/"></head><body>Ok</body></html>',
    );
    fs.writeFileSync(
      path.join(distDir, "old/index.html"),
      '<!doctype html><html><head><meta name="robots" content="noindex, follow"></head><body>Old</body></html>',
    );
    fs.writeFileSync(
      path.join(distDir, "sitemap-0.xml"),
      '<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://example.test/ok/</loc></url><url><loc>https://example.test/old/</loc></url></urlset>',
    );

    const res = verifyContentRoutes(distDir, [], {
      routeFor: () => null,
      requireSitemap: true,
    });
    expect(res.passed).toBe(false);
    expect(res.seoFailures).toEqual([
      "Sitemap must exclude noindex URLs (1 found, e.g. /old/)",
    ]);
  });
});
