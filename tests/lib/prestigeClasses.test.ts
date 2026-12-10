import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SYSTEMS } from "../../src/config/site";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

describe("Prestige classes browsing (#92)", () => {
  it("provides a dedicated /prestige-classes/ index using shared primitives without hardcoded IDs or counts", () => {
    const pagePath = path.resolve(
      process.cwd(),
      "src/pages/prestige-classes/index.astro",
    );
    expect(existsSync(pagePath)).toBe(true);

    const page = readSrc("src/pages/prestige-classes/index.astro");
    expect(page).toContain("isPrestigeClass");
    expect(page).toContain("SYSTEMS");
    expect(page).toContain("SectionHeading");
    expect(page).toContain("sys-pill");
    expect(page).toContain("<ClassRoster");
    expect(page).toContain("bookMetaMap={bookMetaMap}");
    const roster = readSrc("src/components/ClassRoster.astro");
    expect(roster).toContain("class-roster");
    expect(roster).toContain("class-item");
    expect(roster).toContain("talent-source");
    expect(page).toMatch(/href=\{`#\$\{group\.system\}`\}/);
    expect(page).toContain("id={group.system}");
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
    }

    expect(page).not.toMatch(/\.length\s*\}\s*(?:class|prestige)/i);
    expect(page).not.toContain("totalCount");
  });

  it("separates prestigeClasses from base classes on system index pages", () => {
    const systemIndex = readSrc("src/pages/[system]/index.astro");
    expect(systemIndex).toContain("!isPrestigeClass(c)");
    expect(systemIndex).toContain("isPrestigeClass(c)");
    expect(systemIndex).toContain("prestigeClasses");
    expect(systemIndex).toContain('label="Prestige Classes"');
    expect(systemIndex).toContain('href: "/prestige-classes/"');
  });

  it("wires /prestige-classes/ into Sidebar and SiteFooter navigation", () => {
    const sidebar = readSrc("src/components/Sidebar.astro");
    const footer = readSrc("src/components/SiteFooter.astro");
    expect(sidebar).toContain('url("/prestige-classes/")');
    expect(footer).toContain("url('/prestige-classes/')");
  });
});
