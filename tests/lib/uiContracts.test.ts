import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ANNOUNCEMENT } from "../../src/config/site";
import {
  CHANGELOG_ENTRIES,
  LATEST_ANNOUNCEMENT,
} from "../../src/data/changelog";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

describe("UI and route regressions (#19, #20, #43, #48)", () => {
  it("renders the shared radial glow overlay for Might banners (#19)", () => {
    const systemArt = readSrc("src/components/SystemArt.astro");
    expect(systemArt).toContain("url(#sysglow-");
    expect(systemArt).toContain("isBanner && <rect");
    expect(systemArt).not.toContain('system !== "might"');
  });

  it("renders store md SectionHeading instances with the eyebrow variant (#20)", () => {
    const heading = readSrc("src/components/SectionHeading.astro");
    const store = readSrc("src/pages/store/index.astro");
    expect(heading).toContain('level ?? (size === "md" ? "eyebrow" : "group")');
    const mdCalls = store.match(/<SectionHeading[^>]*size="md"[^>]*\/>/g) ?? [];
    expect(mdCalls.length).toBeGreaterThanOrEqual(4);
    for (const call of mdCalls) {
      expect(call).toContain('level="eyebrow"');
    }
  });

  it("allows entry header rows and source titles to wrap on mobile (#43)", () => {
    const css = readSrc("src/styles/global.css");
    const headerTop = css.match(/\.talent-header-top\s*\{[^}]+\}/)?.[0] ?? "";
    const sourceRule = css.match(/\.talent-source\s*\{[^}]+\}/)?.[0] ?? "";
    expect(headerTop).toContain("flex-wrap: wrap");
    expect(sourceRule).toContain("white-space: normal");
    expect(sourceRule).toContain("overflow-wrap: break-word");
    expect(sourceRule).not.toContain("white-space: nowrap");
  });

  it("provides a base-path-aware 404 page linked to home, search, and systems (#48)", () => {
    const page = readSrc("src/pages/404.astro");
    expect(page).toContain("pagefindIgnore={true}");
    expect(page).toContain('url("/search/")');
    expect(page).toContain('url("/")');
    expect(page).toContain("url(sys.route)");
    expect(page).toContain("Object.values(SYSTEMS)");
  });

  it("does not enable incompatible Astro incrementalBuild alongside concurrency > 1 (#54)", () => {
    const config = readSrc("astro.config.mjs");
    expect(config).toContain("concurrency: 6");
    expect(config).not.toMatch(/incrementalBuild\s*:\s*true/);
  });

  it("loads Fontsource without postinstall patching and preloads only critical upright Latin faces (#24)", () => {
    const pkg = readSrc("package.json");
    const base = readSrc("src/layouts/Base.astro");
    const fonts = readSrc("src/styles/fonts.css");
    expect(pkg).not.toContain("patch-fontsource");
    expect(
      existsSync(
        path.resolve(process.cwd(), "scripts", "patch-fontsource.mjs"),
      ),
    ).toBe(false);
    const preloadMatches = base.match(/rel="preload"[^>]*as="font"/g) ?? [];
    expect(preloadMatches).toHaveLength(3);
    expect(base).toContain("cinzel-latin-700-normal.woff2?url");
    expect(base).toContain("crimson-text-latin-400-normal.woff2?url");
    expect(base).toContain("crimson-text-latin-600-normal.woff2?url");
    expect(base).not.toContain("italic.woff2?url");
    expect(fonts).toContain("font-display: optional;");
    expect(fonts).not.toContain("font-display: block;");
  });

  it("emits canonical, Open Graph, Twitter, and noindex policy metadata (#47)", () => {
    const base = readSrc("src/layouts/Base.astro");
    const tabFragment = readSrc(
      "src/pages/power/casting-traditions/tabs/[slug].astro",
    );
    const robots = readSrc("public/robots.txt");
    expect(base).toContain('<link rel="canonical" href={canonicalUrl} />');
    expect(base).toContain('property="og:title"');
    expect(base).toContain('property="og:url"');
    expect(base).toContain('name="twitter:card"');
    expect(base).toContain('name="robots" content="noindex, follow"');
    expect(tabFragment).toContain('name="robots" content="noindex, nofollow"');
    expect(tabFragment).toContain("data-tab-fragment");
    expect(robots).toContain(
      "Disallow: /spheres-wiki/power/casting-traditions/tabs/",
    );
  });

  it("publishes dated Recent Changes entries shared with the site announcement banner (#49)", () => {
    const page = readSrc("src/pages/recent-changes/index.astro");
    expect(CHANGELOG_ENTRIES.length).toBeGreaterThanOrEqual(3);
    expect(LATEST_ANNOUNCEMENT).toBeTruthy();
    expect(ANNOUNCEMENT).toBe(LATEST_ANNOUNCEMENT);
    expect(page).not.toContain("will appear here as they are published");
    expect(page).toContain("CHANGELOG_ENTRIES");
  });

  it("coordinates theme transitions via View Transitions with reduced-motion fallback (#56)", () => {
    const switcher = readSrc("src/components/ThemeSwitcher.astro");
    const css = readSrc("src/styles/global.css");
    expect(switcher).toContain("startViewTransition");
    expect(switcher).toContain("prefers-reduced-motion: reduce");
    expect(switcher).toContain("theme-switching");
    expect(css).toContain(".theme-switching");
  });

  it("avoids unnecessary named heading transitions and isolates view-transition blend modes (#62)", () => {
    const heading = readSrc("src/components/PageHeading.astro");
    const css = readSrc("src/styles/global.css");
    expect(heading).not.toContain("transition:name");
    expect(css).toContain("::view-transition-old(*)");
    expect(css).toContain("::view-transition-new(*)");
  });

  it("wires all Might, Guile, and Champions getting-started cards and sidebar links (#45)", () => {
    const systemIndex = readSrc("src/pages/[system]/index.astro");
    const sidebar = readSrc("src/components/Sidebar.astro");
    const expectedRoutes = [
      "/might/articles/using-spheres-of-might/",
      "/might/articles/how-to-build-a-practitioner/",
      "/might/articles/martial-traditions/",
      "/guile/articles/using-spheres-of-guile/",
      "/guile/articles/how-to-build-an-operative/",
      "/guile/articles/trade-traditions/",
      "/champions/articles/using-champions-of-the-spheres/",
      "/champions/articles/how-to-build-a-champion/",
      "/champions/articles/unified-traditions/",
    ];
    for (const route of expectedRoutes) {
      expect(systemIndex).toContain(route);
      expect(sidebar).toContain(route);
    }
    expect(systemIndex).not.toContain("card1Href: '/might/'");
    expect(systemIndex).not.toContain("card1Href: '/guile/'");
    expect(systemIndex).not.toContain("card1Href: '/champions/'");
  });

  it("excludes prestige classes from home and system normal class rosters", () => {
    const home = readSrc("src/pages/index.astro");
    const systemIndex = readSrc("src/pages/[system]/index.astro");
    const tagDetail = readSrc("src/lib/tagDetail.ts");
    expect(home).toContain("isPrestigeClass");
    expect(home).toContain("!isPrestigeClass(c)");
    expect(systemIndex).toContain("isPrestigeClass");
    expect(systemIndex).toContain("!isPrestigeClass(c)");
    expect(systemIndex).not.toContain("prestigeClasses");
    expect(tagDetail).toContain("classMap");
    expect(tagDetail).toContain('entryType: "class"');
  });

  it("does not reintroduce arbitrary inventory counts on sphere or index pages", () => {
    const sphereIndex = readSrc("src/pages/[system]/[sphere]/index.astro");
    const spherePage = readSrc("src/lib/spherePage.ts");
    const mobileToc = readSrc("src/components/SphereMobileToc.astro");
    const workbench = readSrc("src/components/SphereWorkbench.astro");
    const tagRow = readSrc("src/components/TagRow.astro");
    const pagesIndex = readSrc("src/pages/pages/index.astro");
    const archetypesIndex = readSrc("src/pages/archetypes/index.astro");
    const tagsIndex = readSrc("src/pages/tags/index.astro");
    const searchData = readSrc("src/lib/searchData.ts");

    expect(sphereIndex).not.toContain("sphere-inventory");
    expect(spherePage).not.toContain("buildSphereInventorySummary");
    expect(mobileToc).not.toContain("sphere-mobile-toc-count");
    expect(workbench).not.toContain("sphere-seg-count");
    expect(workbench).not.toContain("All books ({");
    expect(tagRow).not.toContain("tag-count");
    expect(pagesIndex).not.toContain("pages indexed");
    expect(archetypesIndex).not.toContain("archetype{");
    expect(archetypesIndex).not.toContain("totalCount");
    expect(tagsIndex).not.toContain("tags-summary");
    expect(tagsIndex).not.toContain("total &mdash;");
    expect(searchData).not.toContain("SPHERE_TALENT_COUNTS");
  });
});
