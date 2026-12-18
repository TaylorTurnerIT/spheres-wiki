import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SYSTEMS } from "../../sites/spheres/src/config/site";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

describe("Prestige classes browsing (#92)", () => {
  it("provides a dedicated /prestige-classes/ index using shared browse primitives without hardcoded IDs or counts", () => {
    const pagePath = path.resolve(
      process.cwd(),
      "sites/spheres/src/pages/prestige-classes/index.astro",
    );
    expect(existsSync(pagePath)).toBe(true);

    const page = readSrc(
      "sites/spheres/src/pages/prestige-classes/index.astro",
    );
    const shell = readSrc(
      "packages/core/src/components/BrowseCatalogShell.astro",
    );
    const browse = readSrc("packages/pf1e/src/lib/prestigeBrowse.ts");
    expect(browse).toContain("isPrestigeClass");
    expect(browse).toContain("wikiSiteConfig");
    expect(page).toContain("<BrowseCatalogShell");
    expect(shell).toContain("BrowseControls");
    expect(shell).toContain("BrowseTable");
    expect(shell).toContain("browseFilterClient");
    expect(page).toContain("bookMetaMap={store.books}");
    expect(page).toContain('idPrefix="prestige"');
    expect(shell).toContain('headingTag = "h1"');
    expect(page).toContain("showDescToggle={false}");
    expect(Object.keys(SYSTEMS)).toEqual([
      "power",
      "might",
      "guile",
      "champions",
    ]);

    const hardcodedIds = [
      "aeronaut-captain",
      "ascendant-vanguard",
      "bokor",
      "cyborg",
      "forest-lord",
      "kingking",
      "renowned-warrior",
      "superintelligence",
      "tempestarii",
      "waking-sleeper",
    ];
    for (const id of hardcodedIds) {
      expect(page).not.toContain(id);
      expect(browse).not.toContain(id);
    }

    expect(page).not.toMatch(/\.length\s*\}\s*(?:class|prestige)/i);
    expect(page).not.toContain("totalCount");
  });

  it("separates prestigeClasses from base classes on system index pages", () => {
    const systemIndex = readSrc("sites/spheres/src/pages/[system]/index.astro");
    expect(systemIndex).toContain("!isPrestigeClass(c)");
    expect(systemIndex).toContain("isPrestigeClass(c)");
    expect(systemIndex).toContain("prestigeClasses");
    expect(systemIndex).toContain('label="Prestige Classes"');
    expect(systemIndex).toContain("/prestige-classes/");
  });

  it("wires /prestige-classes/ into Sidebar navigation and excludes it and /store/ from SiteFooter", () => {
    const sidebar = readSrc(
      "sites/spheres/src/spheres/components/Sidebar.astro",
    );
    const footer = readSrc("packages/core/src/components/SiteFooter.astro");
    expect(sidebar).toContain('url("/prestige-classes/")');
    expect(footer).not.toContain("/prestige-classes/");
    expect(footer).not.toContain("/store/");
  });
});
