import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SYSTEMS } from "../../sites/spheres/src/config/site";
import {
  CHANGELOG_ENTRIES,
  LATEST_ANNOUNCEMENT,
} from "../../sites/spheres/src/data/changelog";
import { readLayeredCss } from "./readLayeredCss";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

describe("UI and route regressions (#19, #20, #43, #48)", () => {
  it("replaces SystemArt with SystemBookCollageBanner on system index pages", () => {
    expect(
      existsSync(
        path.resolve(
          process.cwd(),
          "sites/spheres/src/components/SystemArt.astro",
        ),
      ),
    ).toBe(false);

    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");
    expect(systemIndex).toContain("SystemBookCollageBanner");
    expect(systemIndex).not.toContain("SystemArt");
    expect(systemIndex).not.toContain("system-banner");
    expect(systemIndex).not.toMatch(
      /<SystemBookCollageBanner[\s\S]*?\/>\s*<hr class="page-title-rule" \/>\s*<div class="gs-grid">/,
    );

    const banner = readSrc(
      "packages/core/src/components/SystemBookCollageBanner.astro",
    );
    expect(banner).toContain("--clr-ns");
    expect(banner).toContain("--clr-surface");
    expect(banner).toContain("#si-system-");
    expect(banner).toContain("calc(var(--sp-4) * -1)");
    expect(banner).toContain("border-bottom:");
    expect(banner).not.toContain("border-top: 3px solid var(--clr-ns)");
    expect(banner).not.toMatch(/var\(--clr-(power|might|guile|champ)\)/);
    expect(banner).not.toContain("pill");
    expect(banner).not.toContain("data-sphere-image");
    expect(banner).not.toContain("<script>");
    expect(readSrc("packages/core/src/layouts/Base.astro")).toContain(
      "initSystemCollageShuffle",
    );
    expect(banner).toMatch(
      /\.system-collage-copy\s+\.page-title\s*\{[^}]*font-size:\s*calc\(clamp\([^)]+\)\s*\*\s*var\(--content-scale\)\);[^}]*text-box-trim:\s*trim-both;[^}]*text-box-edge:\s*cap alphabetic;/s,
    );

    const globalCss = readLayeredCss();
    expect(globalCss).toMatch(
      /\.gs-grid\s*\{[^}]*margin:\s*0 calc\(var\(--sp-5\) \* -1\) var\(--sp-5\);[^}]*padding:\s*0 var\(--sp-5\) var\(--sp-5\);[^}]*border-bottom:\s*1px solid var\(--clr-border\);/s,
    );
  });

  it("renders store md SectionHeading instances with the eyebrow variant (#20)", () => {
    const heading = readSrc(
      "packages/core/src/components/SectionHeading.astro",
    );
    const store = readSrc("sites/spheres/src/pages/store/index.astro");
    expect(heading).toContain('level ?? (size === "md" ? "eyebrow" : "group")');
    const mdCalls = store.match(/<SectionHeading[^>]*size="md"[^>]*\/>/g) ?? [];
    expect(mdCalls.length).toBeGreaterThanOrEqual(3);
    for (const call of mdCalls) {
      expect(call).toContain('level="eyebrow"');
    }
    expect(store).not.toContain("arrival-badge");
    expect(store).not.toContain("Official Publishers");
    expect(store).not.toContain("Third-Party Publishers");
    expect(store).not.toContain("Third Party Content");
    expect(store).not.toContain("Community Publishers");
    expect(store).toContain("Browse by Publisher");

    const bookCuration = readSrc(
      "sites/spheres/src/spheres/lib/bookCuration.ts",
    );
    expect(bookCuration).not.toContain("Official Publishers");
    expect(bookCuration).not.toContain("Third-Party Publishers");
    expect(bookCuration).not.toContain("groupPublishersByTier");
    expect(bookCuration).not.toContain("PUBLISHER_TIER_LABELS");

    const aboutMd = readSrc(
      "sites/spheres/src/content/__built-in__/articles/about.md",
    );
    const aboutPage = readSrc("sites/spheres/src/pages/about/index.astro");
    expect(aboutMd).not.toMatch(/third[- ]party|\b3PP\b/i);
    expect(aboutPage).not.toMatch(/third[- ]party|\b3PP\b/i);
  });

  it("scales content-main, entry cards, tags, and preview cards via --content-scale (#109)", () => {
    const css = readLayeredCss();
    const layoutScaleRule =
      css.match(
        /\.content-main,\s*\.entry-card-block[\s\S]*?font-size:\s*var\(--fs-body\);/,
      )?.[0] ?? "";
    expect(layoutScaleRule).toContain(".pref-preview-card");
    expect(layoutScaleRule).toContain("--fs-2xs:");
    expect(layoutScaleRule).toContain("--fs-3xs:");
    expect(layoutScaleRule).toContain("var(--content-scale)");
  });

  it("allows entry header rows and source titles to wrap on mobile (#43)", () => {
    const css = readLayeredCss();
    const headerTop = css.match(/\.talent-header-top\s*\{[^}]+\}/)?.[0] ?? "";
    const sourceRule = css.match(/\.talent-source\s*\{[^}]+\}/)?.[0] ?? "";
    expect(headerTop).toContain("flex-wrap: wrap");
    expect(sourceRule).toContain("white-space: normal");
    expect(sourceRule).toContain("overflow-wrap: break-word");
    expect(sourceRule).not.toContain("white-space: nowrap");
  });

  it("provides a base-path-aware 404 page linked to home, search, and systems (#48)", () => {
    const page = readSrc("sites/spheres/src/pages/404.astro");
    expect(page).toContain("pagefindIgnore={true}");
    expect(page).toContain('url("/search/")');
    expect(page).toContain('url("/")');
    expect(page).toContain("url(sys.route)");
    expect(page).toContain("Object.values(SYSTEMS)");
  });

  it("does not enable incompatible Astro incrementalBuild alongside concurrency > 1 (#54)", () => {
    const config = readSrc("sites/spheres/astro.config.mjs");
    expect(config).toMatch(/concurrency:\s*(?:[2-9]|\d{2,}|Number\()/);
    expect(config).not.toMatch(/incrementalBuild\s*:\s*true/);
  });

  it("loads Fontsource with font-display: swap, metric-adjusted fallbacks, and critical upright preloads (#24)", () => {
    const pkg = readSrc("package.json");
    const base = readSrc("packages/core/src/layouts/Base.astro");
    const fonts = readSrc("packages/core/src/styles/fonts.css");
    const globalCss = readLayeredCss();
    expect(pkg).not.toContain("patch-fontsource");
    expect(
      existsSync(
        path.resolve(process.cwd(), "scripts", "patch-fontsource.mjs"),
      ),
    ).toBe(false);
    const preloadMatches =
      base.match(/<link\s+rel="preload"[^>]*as="font"[^>]*>/g) ?? [];
    expect(preloadMatches).toHaveLength(4);
    expect(
      preloadMatches.some((tag) => tag.includes('media="(min-width: 1025px)"')),
    ).toBe(false);
    for (const tag of preloadMatches) {
      expect(tag).toContain('type="font/woff2"');
      expect(tag).toContain("crossorigin");
    }
    expect(base).toContain("cinzel-latin-700-normal.woff2?url");
    expect(base).toContain("crimson-text-latin-400-normal.woff2?url");
    expect(base).toContain("crimson-text-latin-600-normal.woff2?url");
    expect(base).not.toContain("italic.woff2?url");
    expect(fonts).toContain(
      "@fontsource/cinzel/files/cinzel-latin-700-normal.woff2",
    );
    expect(fonts).toContain(
      "@fontsource/crimson-text/files/crimson-text-latin-400-normal.woff2",
    );
    expect(fonts).toContain(
      "@fontsource/crimson-text/files/crimson-text-latin-600-normal.woff2",
    );
    expect(fonts).toContain(
      "@fontsource/crimson-text/files/crimson-text-latin-700-normal.woff2",
    );
    expect(fonts).toContain(
      "@fontsource/crimson-text/files/crimson-text-latin-700-italic.woff2",
    );

    // Ensure every @fontsource face uses font-display: swap (never optional/block,
    // which can leave cold-cache visits stuck on fallback fonts until refresh).
    const fontsNoComments = fonts.replace(/\/\*[\s\S]*?\*\//g, "");
    const fontDisplayMatches =
      fontsNoComments.match(/font-display:\s*[^;]+;/g) ?? [];
    expect(fontDisplayMatches).toHaveLength(14);
    for (const decl of fontDisplayMatches) {
      expect(decl).toBe("font-display: swap;");
    }
    expect(fontsNoComments).not.toContain("font-display: optional;");
    expect(fontsNoComments).not.toContain("font-display: block;");

    // Metric-adjusted fallback faces keep swap CLS near zero (including uppercase Cinzel & Android).
    expect(fonts).toContain('font-family: "Cinzel Fallback";');
    expect(fonts).toContain('font-family: "Cinzel Uppercase Fallback";');
    expect(fonts).toContain('local("Noto Serif")');
    expect(fonts).toContain('font-family: "Crimson Text Fallback";');
    expect(fonts).toContain("size-adjust:");
    expect(fonts).toContain("ascent-override:");
    expect(fonts).toContain("descent-override:");
    expect(fonts).toContain("line-gap-override:");
    expect(globalCss).toContain(
      '--font-display: "Cinzel", "Cinzel Fallback", Georgia, serif;',
    );
    expect(globalCss).toContain(
      '--font-display-upper: "Cinzel", "Cinzel Uppercase Fallback", Georgia, serif;',
    );
    expect(globalCss).toContain(
      '--font-body: "Crimson Text", "Crimson Text Fallback", Georgia, serif;',
    );
    expect(globalCss).toContain("--clr-text-strong:");
    expect(globalCss).toContain("color: var(--clr-text-strong);");
    expect(readSrc("packages/core/src/styles/print.css")).toContain(
      "--clr-text-strong:",
    );
  });

  it("emits canonical, Open Graph, Twitter, and noindex policy metadata (#47)", () => {
    const base = readSrc("packages/core/src/layouts/Base.astro");
    const tabFragment = readSrc(
      "sites/spheres/src/pages/power/casting-traditions/tabs/[slug].astro",
    );
    const robots = readSrc("sites/spheres/public/robots.txt");
    expect(base).toContain('<link rel="canonical" href={canonicalUrl} />');
    expect(base).toContain('property="og:title"');
    expect(base).toContain('property="og:url"');
    expect(base).toContain('name="twitter:card"');
    expect(base).toContain('name="robots" content="noindex, follow"');
    expect(tabFragment).toContain('name="robots" content="noindex, nofollow"');
    expect(tabFragment).toContain("data-tab-fragment");
    expect(robots).toContain("Disallow: /power/casting-traditions/tabs/");
    expect(robots).toContain("Sitemap: https://spheres.wiki/sitemap-index.xml");
  });

  it("publishes dated Recent Changes entries shared with the site announcement banner (#49)", () => {
    const page = readSrc("sites/spheres/src/pages/recent-changes/index.astro");
    expect(CHANGELOG_ENTRIES.length).toBeGreaterThanOrEqual(3);
    expect(LATEST_ANNOUNCEMENT).toBeTruthy();
    expect(page).not.toContain("will appear here as they are published");
    expect(page).toContain("CHANGELOG_ENTRIES");

    const seenTitles = new Set<string>();
    let prevDate: string | undefined;
    for (const entry of CHANGELOG_ENTRIES) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (prevDate !== undefined) {
        expect(entry.date <= prevDate).toBe(true);
      }
      prevDate = entry.date;

      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(seenTitles.has(entry.title)).toBe(false);
      seenTitles.add(entry.title);

      expect(entry.summary.trim().length).toBeGreaterThan(0);

      for (const link of entry.links) {
        expect(link.label.trim().length).toBeGreaterThan(0);
        expect(link.href.startsWith("/")).toBe(true);
      }
    }
  });

  it("coordinates theme transitions via View Transitions with reduced-motion fallback (#56)", () => {
    const switcher = readSrc("packages/core/src/theme/themeSwitch.ts");
    const css = readLayeredCss();
    expect(switcher).toContain("startViewTransition");
    expect(switcher).toContain("prefers-reduced-motion: reduce");
    expect(switcher).toContain("theme-switching");
    expect(css).toContain(".theme-switching");
  });

  it("avoids unnecessary named heading transitions and isolates view-transition blend modes (#62)", () => {
    const heading = readSrc("packages/core/src/components/PageHeading.astro");
    const css = readLayeredCss();
    expect(heading).not.toContain("transition:name");
    expect(css).toContain("::view-transition-old(*)");
    expect(css).toContain("::view-transition-new(*)");
  });

  it("wires all Might, Guile, and Champions getting-started cards and sidebar links (#45)", () => {
    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");
    const sidebar = readSrc(
      "sites/spheres/src/spheres/components/Sidebar.astro",
    );
    const expectedRoutesBySystem: Record<string, string[]> = {
      might: [
        "/might/articles/using-spheres-of-might/",
        "/might/articles/how-to-build-a-practitioner/",
        "/might/articles/martial-traditions/",
      ],
      guile: [
        "/guile/articles/using-spheres-of-guile/",
        "/guile/articles/how-to-build-an-operative/",
        "/guile/articles/trade-traditions/",
      ],
      champions: [
        "/champions/articles/using-champions-of-the-spheres/",
        "/champions/articles/how-to-build-a-champion/",
        "/champions/articles/unified-traditions/",
      ],
    };
    for (const [sys, expectedRoutes] of Object.entries(
      expectedRoutesBySystem,
    )) {
      const guideHrefs = SYSTEMS[sys].guides.map((guide) => guide.href);
      for (const route of expectedRoutes) {
        expect(guideHrefs).toContain(route);
      }
    }
    expect(systemIndex).toContain("sysConfig.guides");
    expect(systemIndex).toContain("editionLinks(card)");
    expect(sidebar).toContain("editionLinks(guide)");
    expect(systemIndex).not.toContain("card1Href");
    expect(sidebar).toContain("Object.values(SYSTEMS)");
    expect(sidebar).toContain("sys.guides");
    expect(sidebar).not.toContain("/might/articles/using-spheres-of-might/");
  });

  it("excludes prestige classes from home and system normal class rosters", () => {
    const home = readSrc("sites/spheres/src/pages/index.astro");
    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");
    const searchConfig = readSrc("sites/spheres/src/spheres/searchConfig.ts");
    expect(home).toContain("isPrestigeClass");
    expect(home).toContain("!isPrestigeClass(c)");
    expect(systemIndex).toContain("isPrestigeClass");
    expect(systemIndex).toContain("!isPrestigeClass(c)");
    expect(systemIndex).toContain("prestigeClasses");
    expect(systemIndex).toContain('label="Prestige Classes"');
    expect(searchConfig).toContain('id: "class"');
    expect(searchConfig).toContain("includeInTagDetail: true");
  });

  it("renders every mobile outline through the shared MobileToc (V49)", () => {
    const shared = readSrc("packages/core/src/components/MobileToc.astro");
    expect(shared).toContain('<summary class="sphere-mobile-toc-summary">');
    for (const consumerPath of [
      "packages/core/src/layouts/ArticlePage.astro",
      "packages/spheres/src/components/SphereMobileToc.astro",
      "packages/pf1e/src/components/ClassDetailContent.astro",
      "packages/pf1e/src/components/ArchetypeDetailContent.astro",
    ]) {
      const consumer = readSrc(consumerPath);
      expect(consumer).toMatch(
        /import MobileToc from ["'](?:@spheres-wiki\/core|\.\.)\/components\/MobileToc\.astro["'];/,
      );
      expect(consumer).toContain("<MobileToc");
      expect(consumer).not.toContain("sphere-mobile-toc-summary");
    }
  });

  it("keeps the feat catalog a continuous table under two control rows", () => {
    const table = readSrc("packages/core/src/components/BrowseTable.astro");
    const controls = readSrc(
      "packages/core/src/components/BrowseControls.astro",
    );
    const client = readSrc("packages/core/src/lib/browseFilterClient.ts");
    const feats = readSrc("sites/spheres/src/pages/feats/index.astro");
    const browseShell = readSrc(
      "packages/core/src/components/BrowseCatalogShell.astro",
    );

    for (const src of [table, client]) {
      expect(src).not.toContain("data-letter-header");
      expect(src).not.toContain("browse-letter-row");
      expect(src).not.toContain("browse-letter-cell");
    }
    // Zebra striping restarts in every letter group, so there is none.
    expect(table).not.toContain("nth-child(even)");
    expect(table).toContain('class="browse-letter-group" data-letter={letter}');
    // The description toggle stays out of the filter row and shares the table bar with the count.
    expect(table).toMatch(
      /browse-jump-row[\s\S]*-jump`[\s\S]*<\/nav>[\s\S]*class="browse-table-bar"[\s\S]*browse-count-summary[\s\S]*<label class="browse-desc-toggle">/,
    );
    expect(controls).not.toContain("-desc`");
    expect(controls).not.toContain("-sort`");
    expect(table).toContain("data-sort-col={col.sortCol}");
    expect(table).toContain("browse-sort-arrow--both");
    expect(table).toContain("browse-sort-arrow--asc");
    expect(table).toContain("browse-sort-arrow--desc");
    expect(feats).not.toContain("feats-intro");
    // The browse heading is the page's only title.
    expect(feats).not.toContain('<h1 class="page-title"');
    expect(feats).not.toContain("page-title-rule");
    expect(feats).toContain("<BrowseCatalogShell");
    expect(browseShell).toContain('headingTag = "h1"');
    expect(feats).not.toContain("A searchable catalog of every feat");
  });

  it("keeps summary content valid and the closed archetype selector under the outline", () => {
    const card = readSrc("packages/core/src/components/EntryCard.astro");
    const swapper = readSrc(
      "packages/pf1e/src/components/ArchetypeSwapper.astro",
    );

    // <summary> allows phrasing content only.
    expect(card).toContain('<span class="entry-card-preview"');
    expect(card).not.toContain('<p class="entry-card-preview"');
    expect(swapper).not.toMatch(/style="[^"]*z-index/);
    expect(swapper).toContain(":has(.ts-wrapper.dropdown-active)");
  });

  it("uses separate declarative browse columns with zero fake meta badge pills", () => {
    const table = readSrc("packages/core/src/components/BrowseTable.astro");
    const rowLib = readSrc("packages/core/src/lib/browseRow.ts");
    const client = readSrc("packages/core/src/lib/browseFilterClient.ts");
    for (const src of [table, rowLib, client]) {
      expect(src).not.toContain("browse-meta-badge");
      expect(src).not.toContain("metaBadges");
    }
    for (const browsePage of [
      "sites/spheres/src/pages/magic-items/index.astro",
      "sites/spheres/src/pages/feats/index.astro",
      "sites/spheres/src/pages/archetypes/index.astro",
      "sites/spheres/src/pages/prestige-classes/index.astro",
      "sites/spheres/src/pages/pages/index.astro",
      "sites/spheres/src/pages/tags/index.astro",
      "sites/spheres/src/pages/tags/[tag].astro",
    ]) {
      const page = readSrc(browsePage);
      expect(page).not.toContain("secondColumnLabel");
      expect(page).not.toContain("thirdColumnLabel");
      expect(page).not.toContain("fourthColumnLabel");
    }
  });

  it("keeps collapsed class traits findable and filterable", () => {
    const catalog = readSrc(
      "packages/pf1e/src/components/TraitCatalogSection.astro",
    );
    const swapper = readSrc(
      "packages/pf1e/src/components/ArchetypeSwapper.astro",
    );
    const swapperClient = readSrc(
      "packages/pf1e/src/lib/archetypeSwapperClient.ts",
    );

    expect(catalog).toContain('hidden="until-found"');
    expect(catalog).not.toMatch(/\sinert[\s>]/);
    expect(catalog).toContain("data-trait-filter");
    // classPageClient is the only toggle binding for trait catalogs.
    expect(swapper).not.toContain(".inert");
    expect(swapperClient).not.toContain(".inert");
    expect(swapperClient).toContain("CLASS_FEATURES_RESET_EVENT");
  });

  it("does not reintroduce arbitrary inventory counts on sphere or index pages", () => {
    const sphereIndex = readSrc(
      "sites/spheres/src/pages/[system]/[sphere]/index.astro",
    );
    const sphereShell = readSrc(
      "packages/spheres/src/components/SpherePageShell.astro",
    );
    const spherePage = readSrc("sites/spheres/src/spheres/lib/spherePage.ts");
    const mobileToc = readSrc(
      "packages/spheres/src/components/SphereMobileToc.astro",
    );
    const workbench = readSrc(
      "packages/spheres/src/components/SphereWorkbench.astro",
    );
    const pagesIndex = readSrc("sites/spheres/src/pages/pages/index.astro");
    const archetypesIndex = readSrc(
      "sites/spheres/src/pages/archetypes/index.astro",
    );
    const tagsIndex = readSrc("sites/spheres/src/pages/tags/index.astro");
    const entryKinds = readSrc("sites/spheres/src/spheres/entryKinds.ts");

    expect(sphereIndex).not.toContain("sphere-inventory");
    expect(sphereShell).not.toContain("sphere-inventory");
    expect(spherePage).not.toContain("buildSphereInventorySummary");
    expect(mobileToc).not.toContain("sphere-mobile-toc-count");
    expect(workbench).not.toContain("sphere-seg-count");
    expect(workbench).not.toContain("All books ({");
    expect(pagesIndex).not.toContain("pages indexed");
    expect(archetypesIndex).not.toContain("archetype{");
    expect(archetypesIndex).not.toContain("totalCount");
    expect(tagsIndex).not.toContain("tags-summary");
    expect(tagsIndex).not.toContain("total &mdash;");
    expect(entryKinds).not.toContain("SPHERE_TALENT_COUNTS");
  });

  it("does not reintroduce purged hardcoded class, system, publisher, or route maps", () => {
    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");
    const entryKinds = readSrc("sites/spheres/src/spheres/entryKinds.ts");
    const browseTable = readSrc(
      "packages/core/src/components/BrowseTable.astro",
    );
    const headerSearch = readSrc("packages/core/src/lib/headerSearchClient.ts");
    const tags = readSrc("packages/core/src/lib/tags.ts");
    const contentPrefs = readSrc(
      "sites/spheres/src/spheres/lib/contentPreferences.ts",
    );
    const searchIndex = readSrc("sites/spheres/src/pages/search/index.astro");
    const searchClient = readSrc("packages/core/src/lib/searchClient.ts");
    const pagesIndex = readSrc("sites/spheres/src/spheres/lib/pagesIndex.ts");
    const articleDetail = readSrc(
      "sites/spheres/src/pages/[system]/articles/[article].astro",
    );

    expect(systemIndex).not.toContain("baseClassIds");
    expect(systemIndex).not.toContain("classDescs");
    expect(systemIndex).not.toContain("classTiers");
    expect(systemIndex).not.toContain("twenty different spheres");
    expect(systemIndex).not.toContain("twenty-three different spheres");

    expect(entryKinds).not.toContain("CLASS_SUBTITLES");
    expect(entryKinds).not.toContain("SPHERE_SYSTEM_SUBTITLES");

    expect(browseTable).not.toContain("systemLabelMap");

    expect(headerSearch).not.toContain("spheres-wiki");
    expect(headerSearch).not.toContain(
      '["power", "might", "guile", "champions"]',
    );

    expect(tags).not.toContain("NON_3PP_PUBLISHERS");

    expect(contentPrefs).not.toContain("APRIL_FOOLS_SLUGS");
    expect(contentPrefs).not.toContain("ORIGINAL_POWER_ONLY_SLUGS");

    expect(searchIndex).not.toContain("TYPE_LABELS_SSR");
    expect(searchClient).not.toContain("displayMap");

    expect(pagesIndex).not.toContain("CANONICAL_ARTICLE_HREFS");
    expect(articleDetail).not.toContain("CANONICAL_ARTICLE_ALIASES");

    const prefsPage = readSrc(
      "sites/spheres/src/pages/preferences/index.astro",
    );
    expect(prefsPage).not.toContain("pref-toggle-track");
    expect(prefsPage).not.toContain("pref-toggle-thumb");
    expect(prefsPage).not.toContain("pref-jump-pill");
    expect(prefsPage).toContain(
      'import TabbedContent from "@spheres-wiki/core/components/TabbedContent.astro"',
    );
    expect(prefsPage).toContain('slug: "theme-builder"');
    expect(prefsPage).toContain(
      'import InfoTooltip from "@spheres-wiki/core/components/InfoTooltip.astro"',
    );
    expect(prefsPage).toContain("Not sure? Stick with Polished.");
    const editionGroup =
      prefsPage.match(
        /aria-label="Spheres of Power Edition">([\s\S]*?)<\/div>/,
      )?.[1] ?? "";
    const optionBlocks = [
      ...editionGroup.matchAll(
        /<label class="sphere-seg-option">([\s\S]*?)<\/label>/g,
      ),
    ].map((match) => match[1]);
    expect(optionBlocks).toHaveLength(3);

    const cardViewGroup =
      prefsPage.match(
        /role="radiogroup"\s+aria-label="Sphere Talent Cards">([\s\S]*?)<\/div>/,
      )?.[1] ?? "";
    const cardViewOptions = [
      ...cardViewGroup.matchAll(
        /<label class="sphere-seg-option">([\s\S]*?)<\/label>/g,
      ),
    ].map((match) => match[1]);
    expect(cardViewOptions).toHaveLength(2);
    expect(cardViewOptions[0]).toMatch(
      /<input[^>]*name="pref-sphere-card-view"[^>]*value="full"[^>]*checked/,
    );
    expect(cardViewOptions[0]).toContain("<span>Full text</span>");
    expect(cardViewOptions[1]).toMatch(
      /<input[^>]*name="pref-sphere-card-view"[^>]*value="compact"/,
    );
    expect(cardViewOptions[1]).toContain("<span>Summaries</span>");
    for (const [index, [edition, label, align]] of (
      [
        ["polished", "Polished", "start"],
        ["ultimate", "Ultimate", "center"],
        ["original", "Original", "end"],
      ] as const
    ).entries()) {
      const block = optionBlocks[index];
      const tipId = `pref-edition-tip-${edition}`;
      expect(block).toMatch(
        new RegExp(
          `<input[^>]*value="${edition}"[^>]*aria-label="${label}"[^>]*aria-describedby="${tipId}"`,
        ),
      );
      expect(block).toMatch(
        new RegExp(
          `${label}\\s*<InfoTooltip[\\s\\S]*?id="${tipId}"[\\s\\S]*?align="${align}"`,
        ),
      );
    }
  });

  it("hides internal source-book cards across ArticlePage, SourceBookCallout, and EntryDetailPage", () => {
    const articlePage = readSrc("packages/core/src/layouts/ArticlePage.astro");
    const callout = readSrc(
      "packages/core/src/components/SourceBookCallout.astro",
    );
    const entryDetail = readSrc(
      "packages/core/src/components/EntryDetailPage.astro",
    );

    expect(articlePage).toContain("isDisplayableSourceBook");
    expect(articlePage).toContain(
      "const displayBook = isDisplayableSourceBook(book) ? book : undefined;",
    );
    expect(articlePage).toContain(
      "{(displayBook || Astro.slots.has('sidebar') || hasToc || hasErrata) && (",
    );
    expect(articlePage).toContain(
      "{displayBook && <BookCard book={displayBook} eager />}",
    );

    expect(callout).toContain("isDisplayableSourceBook");
    expect(callout).toContain(
      "const displayBook = isDisplayableSourceBook(book) ? book : undefined;",
    );
    expect(callout).toContain("<BookCard book={displayBook} eager />");

    // The rail needs a displayable book or its own content. The callout
    // inside it hides internal books by itself.
    expect(entryDetail).toContain(
      "const hasSourceBook = isDisplayableSourceBook(sourceBook);",
    );
    expect(entryDetail).toMatch(
      /const hasRail =\s*hasSourceBook \|\|\s*hasDetailToc \|\|\s*hasErrata/,
    );
    expect(entryDetail).toMatch(/\{hasRail && \(\s*<aside class="right-rail"/);
    expect(entryDetail).toContain("<SourceBookCallout book={sourceBook} />");
  });

  it("keeps SourceBookCallout free of inline style attributes and wires EntryDetailPage enhancements", () => {
    const callout = readSrc(
      "packages/core/src/components/SourceBookCallout.astro",
    );
    const entryDetail = readSrc(
      "packages/core/src/components/EntryDetailPage.astro",
    );
    const spheresEntryDetail = readSrc(
      "sites/spheres/src/spheres/components/SpheresEntryDetailPage.astro",
    );
    expect(callout).not.toContain('style="display: flex;');
    expect(readSrc("packages/core/src/styles/components/store.css")).toContain(
      ".source-callout-wrapper {",
    );

    const summaryCard = readSrc(
      "packages/core/src/components/DetailSummaryCard.astro",
    );
    expect(entryDetail).toContain("content-columns--single");
    expect(entryDetail).toContain("<DetailSummaryCard");
    expect(summaryCard).toContain("detail-summary");
    expect(summaryCard).toContain("font-size: var(--fs-body);");
    expect(summaryCard).not.toContain("border-left:");
    expect(summaryCard).not.toContain("detail-summary-facts");
    expect(entryDetail).not.toContain("detail-rail-links");
    expect(entryDetail).not.toContain('slot name="rail-top"');
    expect(entryDetail).toContain("detail-toc");
    expect(entryDetail).toContain("<ErrataNotice");
    expect(spheresEntryDetail).toContain("renderPrerequisitesHtml");
    expect(entryDetail).toContain("extractEntrySummary");
  });

  it("renders dynamic v2 system landing Indexes, Rules & Subsystems, container-queried ClassRoster, and Wild Magic sphere table hub", () => {
    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");
    const classRoster = readSrc(
      "packages/pf1e/src/components/ClassRoster.astro",
    );
    const articleDetail = readSrc(
      "sites/spheres/src/pages/[system]/articles/[article].astro",
    );

    expect(systemIndex).toContain("buildSystemIndexLinks");
    expect(systemIndex).toContain("buildSystemRulesGroups");
    expect(systemIndex).toContain('label="Indexes"');
    expect(systemIndex).toContain('label="Rules & Subsystems"');
    expect(systemIndex).not.toContain("quickLinksBySystem");
    expect(systemIndex).not.toContain("about-advanced-magic#wild-magic");

    expect(classRoster).toContain("container: roster / inline-size");
    expect(classRoster).toContain("@container roster (min-width: 430px)");

    expect(articleDetail).toContain("buildWildMagicSphereTables");
    expect(articleDetail).toContain("wild-magic-tables-by-sphere");
  });
});

describe("tag pill box model", () => {
  const css = readLayeredCss().replace(/\/\*[\s\S]*?\*\//g, "");
  /** Bodies of every rule whose selector is exactly `selector`. */
  const rules = (source: string, selector: string) =>
    [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((match) => match[1].trim() === selector)
      .map((match) => match[2]);

  it("makes .talent-tag a self-contained, centered pill", () => {
    const pill = rules(css, ".talent-tag").join("\n");
    expect(pill).toContain("display: inline-flex;");
    expect(pill).toContain("align-items: center;");
    expect(pill).toMatch(/line-height:\s*[\d.]+;/);
  });

  it("never lets .tag-wrapper override the pill display", () => {
    expect(rules(css, ".tag-wrapper").join("\n")).not.toContain("display:");
  });

  it("centers sibling tags in the catalog tag list", () => {
    const table = readSrc("packages/core/src/components/BrowseTable.astro");
    expect(rules(table, ".browse-tag-list").join("\n")).toContain(
      "align-items: center;",
    );
  });

  it("keeps TagBadge free of scoped pill overrides", () => {
    const badge = readSrc("packages/core/src/components/TagBadge.astro");
    const badgeVe = readSrc("packages/core/src/styles/tagBadge.css.ts");
    expect(badge).not.toContain("<style");
    expect(badge).toContain('from "../styles/tagBadge.css"');
    expect(badgeVe).toContain("tagSystemClass");
    expect(badgeVe).not.toMatch(/\.talent-tag(?![\w-])/);
  });
});

describe("three-edition Power CSS contract", () => {
  const base = readSrc("packages/core/src/layouts/Base.astro");
  const spheresEarlyBoot = readSrc("sites/spheres/src/spheres/earlyBoot.ts");
  const spheresHeadStyle = readSrc(
    "sites/spheres/src/spheres/components/SpheresHeadStyle.astro",
  );
  // Biome wraps long selectors, so compare with collapsed whitespace.
  const css = readLayeredCss()
    .replace(/\s+/g, " ")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")");
  const headStyle = readSrc("sites/spheres/src/styles/edition-visibility.css")
    .replace(/\s+/g, " ")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")");
  const POLISHED =
    ':root:not([data-power-edition="ultimate"]):not([data-power-edition="original"])';

  it("externalizes static edition rules out of SpheresHeadStyle.astro into styles/index.css", () => {
    expect(spheresHeadStyle).not.toContain("<style");
    expect(readSrc("sites/spheres/src/styles/index.css")).toContain(
      '@import "./edition-visibility.css";',
    );
  });

  it("sets Polished as the head-script default and mirrors the DRS toggle", () => {
    expect(spheresEarlyBoot).toContain("var edition = 'polished'");
    expect(spheresEarlyBoot).toContain("storedEdition === 'ultimate'");
    expect(spheresEarlyBoot).toContain("root.dataset.powerEdition = edition");
    expect(spheresEarlyBoot).toContain("root.dataset.drsHidden = 'true'");
    expect(spheresEarlyBoot).toContain("diamond-recreational-studios");
    expect(spheresEarlyBoot).toContain("pref:hidden-publishers");
    expect(base).toContain("applyStoredSphereCardView");
    expect(base).toContain("pref:sphere-card-view");
    expect(base).toContain("root.dataset.sphereCardView = 'compact'");
    expect(base).toContain("delete root.dataset.sphereCardView");
    expect(headStyle).toContain(
      ':root[data-sphere-card-view="compact"] .sphere-catalog:not([data-sphere-ready="true"]) .entry-card--collapsible > .entry-card-body',
    );
  });

  it.each(["data-pref-provenance", "data-provenance"])(
    "hides the right tokens per mode on [%s] before first paint",
    (attr) => {
      const token = (t: string) => `[${attr}~="${t}"]`;
      for (const hidden of ["edition:original", "original"]) {
        expect(headStyle).toContain(`${POLISHED} ${token(hidden)}`);
      }
      expect(headStyle).toContain(
        `${POLISHED}:not([data-drs-hidden="true"]) ${token("superseded:polished")}`,
      );
      for (const hidden of [
        "edition:polished",
        "edition:original",
        "original",
      ]) {
        expect(headStyle).toContain(
          `:root[data-power-edition="ultimate"] ${token(hidden)}`,
        );
      }
      for (const hidden of ["edition:polished", "edition:ultimate"]) {
        expect(headStyle).toContain(
          `:root[data-power-edition="original"] ${token(hidden)}`,
        );
      }
      // Ultimate stays visible in Polished mode; Polished stays visible in it.
      expect(headStyle).not.toContain(
        `${POLISHED} ${token("edition:ultimate")}`,
      );
      expect(headStyle).not.toContain(
        `${POLISHED} ${token("edition:polished")}`,
      );
    },
  );

  it("collapses empty home class headings in every mode", () => {
    expect(css).toContain(`${POLISHED} .ref-card--system`);
    expect(css).toContain('[data-pref-provenance~="superseded:polished"]');
    expect(css).toContain(
      ':root[data-power-edition="ultimate"] .ref-card--system',
    );
    expect(css).toContain(
      ':root[data-power-edition="original"] .ref-card--system',
    );
    expect(css).toContain(
      `${POLISHED}:not([data-drs-hidden="true"]) .ref-card--system`,
    );
  });

  it("shows exactly one mismatch notice per active reading mode", () => {
    for (const mode of ["ultimate", "original"]) {
      expect(css).toContain(
        `:root[data-power-edition="${mode}"] .article-edition-mismatch[data-pref-edition="${mode}"]`,
      );
    }
    // Hiding DRS also hides the Polished pages this notice would offer.
    expect(css).toContain(
      `${POLISHED}:not([data-drs-hidden="true"]) .article-edition-mismatch[data-pref-edition="polished"]`,
    );
    expect(css).toContain(".article-edition-polished-badge");
  });
});

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (/\.(astro|ts|tsx|css)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("unified tooltip contract", () => {
  it("forbids content: attr(data-tooltip) pseudo-element tooltips across site and workspace packages", () => {
    const srcFiles = [
      ...walkSourceFiles(path.resolve(process.cwd(), "sites/spheres/src")),
      ...walkSourceFiles(path.resolve(process.cwd(), "packages/core/src")),
      ...walkSourceFiles(path.resolve(process.cwd(), "packages/pf1e/src")),
      ...walkSourceFiles(path.resolve(process.cwd(), "packages/spheres/src")),
    ];
    const offenders = srcFiles.filter((file) =>
      /content:\s*attr\(data-tooltip\)/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("migrates Sidebar Discord buttons away from .tooltip-content to data-tooltip with sr-only descriptions", () => {
    const sidebar = readSrc(
      "sites/spheres/src/spheres/components/Sidebar.astro",
    );
    expect(sidebar).not.toContain("tooltip-content");
    expect(sidebar.match(/data-tooltip=/g)).toHaveLength(2);
    expect(sidebar).toContain('aria-describedby="sidebar-discord-dds-desc"');
    expect(sidebar).toContain('aria-describedby="sidebar-discord-drs-desc"');
    expect(sidebar).toContain('id="sidebar-discord-dds-desc" class="sr-only"');
    expect(sidebar).toContain('id="sidebar-discord-drs-desc" class="sr-only"');
    expect(sidebar.match(/alt="" class="pub-logo"/g)).toHaveLength(2);
  });

  it("wires static aria-describedby and sr-only descriptions on class progression table tooltips", () => {
    const clsPage = readSrc(
      "sites/spheres/src/pages/[system]/classes/[class].astro",
    );
    const clsContent = readSrc(
      "packages/pf1e/src/components/ClassDetailContent.astro",
    );
    const clsRoutes = readSrc("packages/pf1e/src/lib/classPageRoutes.ts");
    const provider = readSrc(
      "sites/spheres/src/spheres/classProgressionProvider.ts",
    );
    expect(clsPage).toContain("spheresClassProgressionProvider");
    expect(clsRoutes).toContain("progressionProvider.getProgression");
    expect(clsContent).toContain(
      '<span id={tip.id} class="sr-only">{tip.text}</span>',
    );
    expect(provider).toContain("class-table-bonus-talents-desc");
    expect(provider).toContain("class-table-cam-desc");
    expect(provider).toContain("aria-describedby=");
  });

  it("uses InfoTooltip in casting-traditions builder instead of raw title= builder-catalog-info", () => {
    const builder = readSrc(
      "packages/spheres/src/castingTraditions/TraditionBuilder.astro",
    );
    expect(builder).toContain(
      'import InfoTooltip from "@spheres-wiki/core/components/InfoTooltip.astro"',
    );
    expect(builder).toContain('id="builder-catalog-backup-tip"');
    expect(builder).not.toContain("builder-catalog-info");
  });

  it("drives both .tag-wrapper[data-tt-name] and [data-tooltip] through #global-tag-tooltip with unified styling", () => {
    const base = readSrc("packages/core/src/layouts/Base.astro");
    const client = readSrc("packages/core/src/lib/globalTooltipClient.ts");
    const css = readLayeredCss();

    expect(base).toContain('import("../lib/globalTooltipClient")');
    expect(base).toContain("initGlobalTooltipRuntime()");
    expect(client).toContain(".tag-wrapper[data-tt-name], [data-tooltip]");
    expect(client).toContain("state.descEl.textContent = d.tooltip");
    expect(client).not.toMatch(/innerHTML\s*=\s*d\.tooltip/);

    const tooltipRule = css.match(/\.tag-tooltip\s*\{[^}]+\}/)?.[0] ?? "";
    expect(tooltipRule).toContain("border-radius: 10px;");
    expect(tooltipRule).toContain("box-shadow: var(--shadow-floating);");
    expect(css).toContain("#global-tag-tooltip::before");
    expect(css).toContain('#global-tag-tooltip[data-placement="bottom"]');
    // :popover-open and .is-visible must remain separate rules so browsers without
    // :popover-open support do not invalidate the .is-visible fallback rule.
    expect(css).not.toMatch(
      /#global-tag-tooltip:popover-open\s*,\s*#global-tag-tooltip\.is-visible/,
    );
    expect(css).toMatch(/#global-tag-tooltip:popover-open\s*\{/);
    expect(css).toMatch(/#global-tag-tooltip\.is-visible\s*\{/);
  });
});

describe("collapsible EntryCard accessibility contract", () => {
  it("uses a stretched disclosure button so tag links and detail links stay real clickable <a> elements without nested interactive controls", () => {
    const entryCard = readSrc("packages/core/src/components/EntryCard.astro");
    const css = readLayeredCss();

    expect(entryCard).toContain("const showTitleLink = Boolean(href);");
    expect(entryCard).toContain(
      "const showInlineAnchor = Boolean(anchorCopyId) && !collapsible;",
    );
    expect(entryCard).not.toContain("asSpan={collapsible}");
    expect(entryCard).not.toContain("<EntryCardShell");
    expect(entryCard).not.toContain('collapsible ? "details"');
    expect(entryCard).not.toContain('collapsible ? "summary"');
    expect(entryCard).not.toContain("entry-header-detail-link");
    expect(entryCard).toContain('class="entry-card-toggle"');
    expect(entryCard).toMatch(/aria-label=\{`Toggle \$\{name\}`\}/);
    expect(entryCard).toContain(
      'aria-expanded={defaultOpen ? "true" : "false"}',
    );
    expect(entryCard).toContain("aria-controls={bodyId}");
    expect(entryCard).toContain('("until-found" as const)');

    const toggleMatch = entryCard.match(
      /<button[^>]*class="entry-card-toggle"[^>]*>([\s\S]*?)<\/button>/,
    );
    expect(toggleMatch?.[1]).toBeTruthy();
    expect(toggleMatch?.[1]).not.toContain("<a ");
    expect(toggleMatch?.[1]).not.toContain("<TagBadge");
    expect(toggleMatch?.[1]).toContain('class="entry-chevron"');

    expect(css).toContain(
      ".entry-card--collapsible .talent-header-bottom .talent-tag",
    );
    expect(css).toContain(".entry-card--collapsible a.talent-name");
    expect(css).not.toContain(".entry-card--collapsible a.talent-name::after");
    expect(css).toContain(".entry-card-toggle::after");
    expect(css).toContain("@supports (content-visibility: hidden)");
  });
});

describe("SEO social metadata, ARIA, navigation, and print CSS contracts", () => {
  it("emits og:image, twitter summary_large_image, apple-touch-icon, and site fallback title", () => {
    const base = readSrc("packages/core/src/layouts/Base.astro");
    const siteConfig = readSrc("sites/spheres/src/config/wiki.site.config.ts");
    const site = readSrc("sites/spheres/src/config/site.ts");
    expect(base).toContain("title = wikiSiteConfig.title");
    expect(siteConfig).toContain("title: SITE_TITLE");
    expect(site).toContain('SITE_TITLE = "Spheres Wiki"');
    expect(base).toContain('property="og:image"');
    expect(base).toContain('property="og:image:width" content="1200"');
    expect(base).toContain('property="og:image:height" content="630"');
    expect(base).toContain('name="twitter:card" content="summary_large_image"');
    expect(base).toContain('name="twitter:image"');
    expect(base).toContain('rel="apple-touch-icon"');
  });

  it("provides unique descriptions on class routes and Prestige Classes nav link on /pages/", () => {
    const cls = readSrc(
      "sites/spheres/src/pages/[system]/classes/[class].astro",
    );
    const clsRoutes = readSrc("packages/pf1e/src/lib/classPageRoutes.ts");
    const pages = readSrc("sites/spheres/src/pages/pages/index.astro");
    expect(cls).toContain("description={renderData.pageDescription}");
    expect(clsRoutes).toContain("pageDescription:");
    expect(pages).toContain('href: "/prestige-classes/"');
    expect(pages).toMatch(/<nav[^>]+class="pages-other-indexes"/);
  });

  it("sets accessible tablist/button/breadcrumb semantics", () => {
    const tabs = readSrc("packages/core/src/components/TabbedContent.astro");
    const crumb = readSrc("packages/core/src/components/Breadcrumb.astro");
    expect(tabs).toContain('role="tablist" aria-label={tabListLabel}');
    expect(tabs).toContain('type="button"');
    expect(crumb).toContain('aria-current={isLast ? "page" : undefined}');
    expect(crumb).toContain('aria-hidden="true"');
  });

  it("isolates view-transition canvas background and loads unlayered @media print non-blocking via media=print", () => {
    const indexCss = readSrc("sites/spheres/src/styles/index.css");
    const printBundleCss = readSrc("sites/spheres/src/styles/print-bundle.css");
    const printCss = readSrc("packages/core/src/styles/print.css");
    const spheresHeadStyle = readSrc(
      "sites/spheres/src/spheres/components/SpheresHeadStyle.astro",
    );
    const css = readLayeredCss();
    expect(css).toMatch(
      /html,\s*::view-transition\s*\{\s*background-color:\s*var\(--clr-bg\);/,
    );
    expect(printCss).not.toContain("@layer ");
    expect(indexCss).not.toContain("print.css");
    expect(printBundleCss.trim().endsWith('@import "./print.css";')).toBe(true);
    expect(spheresHeadStyle).toContain('media="print"');
    const firstPrint = css.indexOf("@media print {");
    const lastMobile = css.lastIndexOf("@media (max-width: 360px)");
    expect(firstPrint).toBeGreaterThan(lastMobile);
    expect(css.slice(firstPrint)).toContain(
      ".entry-card--collapsible > .entry-card-body",
    );
    expect(css.slice(firstPrint)).toContain("break-inside: avoid;");
  });

  it("wires opt-in Unverified Imports SEO, privacy, preferences, and zero-flash contracts", () => {
    const spheresEarlyBoot = readSrc("sites/spheres/src/spheres/earlyBoot.ts");
    const editionVisibilityCss = readSrc(
      "sites/spheres/src/styles/edition-visibility.css",
    );
    const prefsPage = readSrc(
      "sites/spheres/src/pages/preferences/index.astro",
    );
    const queuePage = readSrc(
      "sites/spheres/src/pages/import-queue/index.astro",
    );
    const queueClient = readSrc(
      "sites/spheres/src/spheres/lib/importQueueClient.ts",
    );
    const navClient = readSrc(
      "sites/spheres/src/spheres/lib/importQueueNavClient.ts",
    );
    const robots = readSrc("sites/spheres/public/robots.txt");
    const astroConfig = readSrc("sites/spheres/astro.config.mjs");

    expect(queuePage).toContain('name="robots" content="noindex, nofollow"');
    expect(robots).toContain("Disallow: /import-queue/");
    expect(astroConfig).toContain("/\\/import-queue(?:\\/|$)/");

    expect(prefsPage).toContain('id="pref-show-unverified-imports"');
    expect(prefsPage).toContain("Show unverified auto-imports");
    expect(prefsPage).toMatch(
      /<div class="pref-check-row pref-check-row--standalone">\s*<input type="checkbox" id="pref-show-unverified-imports"/,
    );

    expect(spheresEarlyBoot).toContain("applyStoredUnverifiedImports");
    expect(spheresEarlyBoot).toContain("pref:show-unverified-imports");
    expect(editionVisibilityCss).toContain(
      ':root:not([data-unverified-imports="on"]) [data-unverified-imports-nav]',
    );

    for (const src of [queuePage, queueClient, navClient]) {
      expect(src.toLowerCase()).not.toContain("beta");
    }
  });

  it("wires shareable custom Casting Tradition links, preview SEO, and #builder anchor", () => {
    const sharePage = readSrc(
      "sites/spheres/src/pages/power/casting-traditions/share/index.astro",
    );
    const builderComponent = readSrc(
      "packages/spheres/src/castingTraditions/TraditionBuilder.astro",
    );
    const astroConfig = readSrc("sites/spheres/astro.config.mjs");

    expect(sharePage).toContain("pagefindIgnore={true}");
    expect(sharePage).toContain("noindex={true}");
    expect(sharePage).toContain("data-shared-tradition-page");
    expect(sharePage).toContain('class="detail-summary"');
    expect(sharePage).not.toContain("border-left:");
    expect(builderComponent).toContain('id="builder"');
    expect(builderComponent).toContain('id="tb-share-btn"');
    expect(builderComponent).toContain('id="tb-preview-share-btn"');
    expect(builderComponent).toContain('id="tb-notes"');
    expect(builderComponent).toMatch(
      /\.builder-save-row--divider\s*\{[^}]*flex-wrap:\s*nowrap;/,
    );
    expect(builderComponent).toMatch(
      /\.builder-catalog-row\s*\{[^}]*flex-wrap:\s*wrap;/,
    );
    expect(builderComponent).toContain("minmax(0, 1fr)");
    expect(astroConfig).toContain("/\\/casting-traditions\\/share(?:\\/|$)/");
  });

  it("unifies inline base ability cards with collapsible catalog EntryCards", () => {
    const entryCard = readSrc("packages/core/src/components/EntryCard.astro");
    const spherePage = readSrc(
      "packages/spheres/src/components/SpherePageShell.astro",
    );
    const css = readLayeredCss();
    const editionVisibilityCss = readSrc(
      "sites/spheres/src/styles/edition-visibility.css",
    )
      .replace(/\s+/g, " ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")");

    expect(entryCard).not.toContain("entry-card--base");
    expect(entryCard).not.toContain('variant?: "default" | "base"');
    expect(spherePage).not.toContain('variant="base"');
    expect(css).not.toContain(".entry-card--base");
    expect(css).not.toMatch(
      /\.sphere-page\s+\.entry-card--collapsible\s*\{[^}]*content-visibility:\s*auto/,
    );
    expect(css).toContain(
      ".sphere-catalog .entry-card--collapsible,\n  .sphere-related .entry-card--collapsible {\n    content-visibility: auto;",
    );
    expect(editionVisibilityCss).toContain(
      ':root[data-sphere-card-view="compact"] .sphere-page:not([data-sphere-ready="true"]) .sphere-overview .entry-card--collapsible > .entry-card-body',
    );

    // Preview lives outside .entry-card-summary so the header bar stays one fixed height open vs closed.
    const summaryBlock = entryCard.match(
      /<div class=\{headerClass\}>([\s\S]*?)<div class="entry-card-body"/,
    )?.[1];
    expect(summaryBlock).toBeTruthy();
    const previewIdx = entryCard.indexOf('<span class="entry-card-preview"');
    const summaryEndIdx = entryCard.indexOf(
      "  </div>",
      entryCard.indexOf("<div class={headerClass}>"),
    );
    const bodyStartIdx = entryCard.indexOf('<div class="entry-card-body"');
    expect(previewIdx).toBeGreaterThan(summaryEndIdx);
    expect(previewIdx).toBeLessThan(bodyStartIdx);

    expect(css).toContain("border-bottom: 1px solid transparent;");
    expect(css).toContain("border-bottom-color: var(--clr-border);");
    expect(css).toContain("content-visibility: visible;");
    expect(css).toContain(
      '.entry-card--collapsible[data-open="false"]:hover:not(:has(a:hover))',
    );
    expect(css).toContain(
      '.entry-card--collapsible[data-open="true"] .entry-card-toggle:hover::after',
    );

    const client = readSrc("packages/core/src/lib/catalogHubClient.ts");
    expect(client).toContain("installSpherePageRuntime");
    expect(client).not.toContain("win[runtimeKey] = true");
  });

  it("uses the dark inset talent-card background token on ClassInfoBlock and ClassProgressionTable with a matching Class Details heading", () => {
    const classInfo = readSrc(
      "packages/pf1e/src/components/ClassInfoBlock.astro",
    );
    const classTable = readSrc(
      "packages/pf1e/src/components/ClassProgressionTable.astro",
    );
    expect(classInfo).toContain(
      '<h2 id="class-details-heading" class="class-table-heading">Class Details</h2>',
    );
    expect(classInfo).toMatch(
      /\.class-info-block\s*\{[^}]*background:\s*var\(--clr-bg\);/,
    );
    expect(classInfo).not.toMatch(
      /\.class-info-block\s*\{[^}]*background:\s*var\(--clr-surface\);/,
    );
    expect(classTable).toMatch(
      /\.class-progression-table\s*\{[^}]*background:\s*var\(--clr-bg\);/,
    );
    expect(classTable).not.toMatch(
      /\.class-progression-table\s*\{[^}]*background:\s*var\(--clr-surface\);/,
    );
  });

  it("wires ErrataNotice across sphere, class, archetype, and article routes (T13)", () => {
    const sphereRail = readSrc(
      "packages/spheres/src/components/SphereRightRail.astro",
    );
    const classPage = readSrc(
      "sites/spheres/src/pages/[system]/classes/[class].astro",
    );
    const classContent = readSrc(
      "packages/pf1e/src/components/ClassDetailContent.astro",
    );
    const archetypePage = readSrc(
      "sites/spheres/src/pages/[system]/classes/[class]/[archetype].astro",
    );
    const archetypeContent = readSrc(
      "packages/pf1e/src/components/ArchetypeDetailContent.astro",
    );
    const articlePage = readSrc("packages/core/src/layouts/ArticlePage.astro");
    const spheresArticlePage = readSrc(
      "sites/spheres/src/spheres/layouts/SpheresArticlePage.astro",
    );
    const builtInArticlePage = readSrc(
      "sites/spheres/src/spheres/components/BuiltInArticlePage.astro",
    );
    const articleRoutes = readSrc(
      "sites/spheres/src/spheres/lib/articleRoutes.ts",
    );

    expect(sphereRail).toContain("<ErrataNotice bookTitle={bookTitle}");
    expect(classPage).toContain("<ClassDetailContent");
    expect(classContent).toContain("<ErrataNotice bookTitle={bookTitle}");
    expect(archetypePage).toContain("<ArchetypeDetailContent");
    expect(archetypeContent).toContain("<ErrataNotice bookTitle={bookTitle}");
    expect(articlePage).toContain("<ErrataNotice bookTitle={bookTitle}");
    expect(spheresArticlePage).toContain("patchBookTitles = []");
    expect(builtInArticlePage).toContain("patchBookTitles");
    expect(articleRoutes).toContain("patchBooksOf");
  });

  it("keeps sequential top-level heading tags on preferences, theme builder, and sphere base abilities", () => {
    const prefs = readSrc("sites/spheres/src/pages/preferences/index.astro");
    const themeBuilder = readSrc(
      "packages/core/src/components/ThemeBuilder.astro",
    );
    const spherePage = readSrc(
      "packages/spheres/src/components/SpherePageShell.astro",
    );
    const ctBuilder = readSrc(
      "packages/spheres/src/castingTraditions/TraditionBuilder.astro",
    );

    expect(prefs).toContain(
      '<h2 id="pref-heading-display" class="sr-only">Display</h2>',
    );
    expect(themeBuilder).toContain('as="h2"');
    expect(themeBuilder).toContain(
      '<h2 id="tb-heading" class="sr-only">Theme Builder</h2>',
    );
    expect(spherePage).toContain('headingTag="h2"');
    expect(ctBuilder).toContain(
      '<h4 id="tb-summary-name" class="builder-summary-name" data-tb-summary-name>',
    );
  });

  it("replaces redundant sphere group eyebrows with a major-category separator between visible groups", () => {
    const spherePage = readSrc(
      "packages/spheres/src/components/SpherePageShell.astro",
    );
    const related = readSrc(
      "packages/spheres/src/components/SphereRelatedSections.astro",
    );
    const css = readLayeredCss();

    expect(spherePage).not.toContain("sphere-group-eyebrow");
    expect(spherePage).not.toContain("showGroupEyebrows");
    expect(related).not.toContain("sphere-group-eyebrow");
    expect(related).not.toContain("showGroupEyebrow");
    expect(spherePage).toContain('class="section-group sphere-catalog-group"');
    expect(related).toContain('class="section-group sphere-related-group"');
    expect(css).not.toContain(".sphere-group-eyebrow");
    expect(css).toContain(
      ".sphere-catalog-group:not([hidden]) ~ .sphere-catalog-group,",
    );
    expect(css).toContain(".sphere-page .sphere-related-group");
  });

  it("applies the Vanilla Extract browseHeadingClass on tag detail headings", () => {
    const tagDetailPage = readSrc("sites/spheres/src/pages/tags/[tag].astro");
    const tagDetailShell = readSrc(
      "packages/core/src/components/TagDetailShell.astro",
    );

    expect(tagDetailPage).toContain("<TagDetailShell");
    expect(tagDetailShell).toContain(
      'import { browseHeadingClass } from "../styles/browse.css";',
    );
    expect(tagDetailShell).not.toContain('class="browse-heading"');
    expect(
      tagDetailShell.match(/browse-heading \$\{browseHeadingClass\}/g),
    ).toHaveLength(2);
  });

  it("enforces eager sync above-the-fold images, compact home icons, and View Transition image preloading", () => {
    const sphereIcon = readSrc(
      "packages/spheres/src/components/SphereIcon.astro",
    );
    const refCard = readSrc(
      "sites/spheres/src/spheres/components/RefCard.astro",
    );
    const sphereBadge = readSrc(
      "packages/spheres/src/components/SphereBadge.astro",
    );
    const collageBanner = readSrc(
      "packages/core/src/components/SystemBookCollageBanner.astro",
    );
    const sidebar = readSrc(
      "sites/spheres/src/spheres/components/Sidebar.astro",
    );
    const base = readSrc("packages/core/src/layouts/Base.astro");
    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");

    expect(sphereIcon).toContain("size?: 'default' | 'sm';");
    expect(sphereIcon).toContain("loading === 'eager' ? 'sync' : 'async'");
    expect(refCard).toContain('size="sm" loading="eager"');
    expect(sphereBadge).toContain('loading="eager"');
    expect(collageBanner).toContain('loading="eager"');
    expect(collageBanner).toContain('decoding="sync"');
    expect(collageBanner).not.toContain('fetchpriority="high"');
    expect(collageBanner).toContain("data-collage-count={covers.length}");
    expect(sidebar).toContain('transition:persist="site-sidebar"');
    expect(sidebar).not.toContain('decoding="async"');
    expect(base).toContain("initTransitionImagePreload");
    expect(base).toContain("initSystemCollageShuffle");
    expect(base).toContain("spheres-collage-shuffle");
    expect(systemIndex).toContain('name="spheres-collage-shuffle"');
  });

  it("shows sphere identity tags on sphere-associated detail pages while omitting them on sphere index pages", () => {
    const talentDetail = readSrc(
      "sites/spheres/src/pages/[system]/[sphere]/[talent].astro",
    );
    const featDetail = readSrc(
      "sites/spheres/src/pages/[system]/feats/[category]/[feat].astro",
    );
    const drawbackDetail = readSrc(
      "sites/spheres/src/pages/power/casting-traditions/drawbacks/[drawback].astro",
    );
    const sphereIndex = readSrc(
      "sites/spheres/src/pages/[system]/[sphere]/index.astro",
    );
    const spherePageLib = readSrc(
      "sites/spheres/src/spheres/lib/spherePage.ts",
    );

    expect(talentDetail).toContain("includeSphere: true");
    expect(featDetail).toContain("includeSphere: true");
    expect(drawbackDetail).toContain("includeSphere: true");
    expect(sphereIndex).not.toContain("includeSphere: true");
    expect(sphereIndex).not.toContain("showHidden: true");
    expect(spherePageLib).not.toContain("includeSphere: true");
    expect(spherePageLib).not.toContain("showHidden: true");
  });
});
