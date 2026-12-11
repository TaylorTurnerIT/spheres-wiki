import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const refCard = readSrc("src/components/RefCard.astro");
const home = readSrc("src/pages/index.astro");
const css = readSrc("src/styles/global.css");

describe("home Quick Reference cards", () => {
  it("receives book metadata and alphabetically sorted spheres from the home page", () => {
    expect(home).toMatch(
      /spheres: \[\.\.\.sphereMap\.values\(\)\]\s*\.filter\(\(s\) => s\.system === id\)\s*\.sort\(\(a, b\) => a\.name\.localeCompare\(b\.name\)\)/,
    );
    const cards = home.match(/<RefCard [^>]*\/>/g) ?? [];
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).toContain("bookMetaMap={bookMetaMap}");
    }
  });

  it("emits preference attributes on every sphere and class link", () => {
    expect(refCard).toContain("classifyEntryProvenance(");
    expect(refCard.match(/data-pref-system=\{system\}/g)).toHaveLength(2);
    expect(refCard).toContain(
      "data-pref-provenance={provenanceOf(s, supersededSpheres)}",
    );
    expect(refCard).toContain(
      "data-pref-provenance={provenanceOf(cls, supersededClasses)}",
    );
  });

  it("renders spheres as one flat list so CSS balances the two columns", () => {
    expect(refCard).not.toContain(".slice(");
    expect(refCard.match(/spheres\.map\(/g)).toHaveLength(1);
    const rule = css.match(/\n\.sphere-cols\s*\{[^}]+\}/)?.[0] ?? "";
    expect(rule).toContain("columns: 2");
  });

  it("lets long names wrap instead of overflowing a narrow card", () => {
    const linkRule =
      css.match(/\.sphere-list a,\s*\.sphere-cols a\s*\{[^}]+\}/)?.[0] ?? "";
    expect(linkRule).toContain("min-width: 0");
    expect(linkRule).toContain("overflow-wrap: anywhere");
    expect(linkRule).not.toContain("nowrap");
    expect(css).toContain("container: ref-card / inline-size");
  });

  it("keeps publisher-hidden links hidden despite the flex display rule", () => {
    expect(css).toMatch(
      /\.sphere-list a\[hidden\],\s*\.sphere-cols a\[hidden\]\s*\{\s*display: none;/,
    );
  });
});
