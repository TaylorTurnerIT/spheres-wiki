import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readLayeredCss } from "./readLayeredCss";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

const refCard = readSrc("sites/spheres/src/spheres/components/RefCard.astro");
const home = readSrc("sites/spheres/src/pages/index.astro");
const css = readLayeredCss();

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

  it("renders spheres as one full-width two-column list without fit-content drift", () => {
    expect(refCard).not.toContain(".slice(");
    expect(refCard.match(/spheres\.map\(/g)).toHaveLength(1);
    const rule = css.match(/\n[ \t]*\.sphere-cols\s*\{[^}]+\}/)?.[0] ?? "";
    expect(rule).toContain("columns: 2");
    expect(rule).toContain("width: 100%");
    expect(rule).not.toContain("fit-content");
  });

  it("wraps sphere labels as real flex items so long names never overflow a column", () => {
    expect(refCard).toContain('<span class="sphere-col-name">{s.name}</span>');
    const linkRule =
      css.match(/\.sphere-list a,\s*\.sphere-cols a\s*\{[^}]+\}/)?.[0] ?? "";
    expect(linkRule).toContain("min-width: 0");
    expect(linkRule).toContain("overflow-wrap: anywhere");
    expect(linkRule).not.toContain("nowrap");
    const labelRule =
      css.match(/\n[ \t]*\.sphere-col-name\s*\{[^}]+\}/)?.[0] ?? "";
    expect(labelRule).toContain("min-width: 0");
    expect(labelRule).toContain("overflow-wrap: anywhere");
    expect(css).toContain("container: ref-card / inline-size");
  });

  it("keeps publisher-hidden links hidden despite the flex display rule", () => {
    expect(css).toMatch(
      /\.sphere-list a\[hidden\],\s*\.sphere-cols a\[hidden\]\s*\{\s*display: none;/,
    );
  });

  it("keeps home sphere logos at 32px on 1440px+ desktop and 28px at the narrow step", () => {
    expect(css).toContain("container: ref-card / inline-size");

    const baseIconRule = css.match(/\n[ \t]*\.si\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(baseIconRule).toMatch(/(?<![-\w])width:\s*32px;/);
    expect(baseIconRule).toMatch(/(?<![-\w])height:\s*32px;/);

    const extractAtBlock = (header: string): string | null => {
      const idx = css.indexOf(header);
      if (idx === -1) return null;
      const open = css.indexOf("{", idx);
      if (open === -1) return null;
      let depth = 1;
      let i = open + 1;
      while (i < css.length && depth > 0) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
        i++;
      }
      return css.slice(open + 1, i - 1);
    };

    const desktopBody = extractAtBlock(
      "@container ref-card (max-width: 311px)",
    );
    expect(desktopBody).not.toBeNull();
    expect(desktopBody).not.toMatch(/\.sphere-cols\s+\.si\s*\{/);

    const narrowBody = extractAtBlock("@container ref-card (max-width: 268px)");
    expect(narrowBody).not.toBeNull();
    const iconMatch = narrowBody?.match(
      /\.sphere-cols\s+\.si\s*\{[^}]*(?<![-\w])width:\s*(\d+)px;\s*(?<![-\w])height:\s*(\d+)px;/,
    );
    expect(iconMatch).not.toBeNull();
    expect(Number(iconMatch?.[1])).toBe(28);
    expect(Number(iconMatch?.[2])).toBe(28);
  });

  it("gives the Using ... build link hover, focus-visible, active, arrow-glide, and reduced-motion microinteractions", () => {
    expect(refCard).toContain(
      '<span class="build-link-label">{buildLabel}</span>',
    );
    expect(refCard).toContain(
      '<span class="build-link-arrow" aria-hidden="true">→</span>',
    );

    const baseRule = css.match(/\n[ \t]*\.build-link\s*\{[^}]+\}/)?.[0] ?? "";
    expect(baseRule).toContain("border-radius: var(--radius)");
    expect(baseRule).toContain("transition:");
    expect(baseRule).toContain("background-color");
    expect(baseRule).toContain("transform");

    const arrowRule =
      css.match(/\n[ \t]*\.build-link-arrow\s*\{[^}]+\}/)?.[0] ?? "";
    expect(arrowRule).toContain("display: inline-block");
    expect(arrowRule).toContain("transition: transform");

    const hoverRule =
      css.match(
        /\.build-link:hover,\s*\.build-link:focus-visible\s*\{[^}]+\}/,
      )?.[0] ?? "";
    expect(hoverRule).toContain("background-color: color-mix(");
    expect(hoverRule).toContain("var(--clr-ns, currentColor)");
    expect(hoverRule).toContain("transform: translateX(");

    const labelHoverRule =
      css.match(
        /\.build-link:hover\s+\.build-link-label,\s*\.build-link:focus-visible\s+\.build-link-label\s*\{[^}]+\}/,
      )?.[0] ?? "";
    expect(labelHoverRule).toContain("text-decoration: underline");

    const arrowHoverRule =
      css.match(
        /\.build-link:hover\s+\.build-link-arrow,\s*\.build-link:focus-visible\s+\.build-link-arrow\s*\{[^}]+\}/,
      )?.[0] ?? "";
    expect(arrowHoverRule).toContain("transform: translateX(");

    const activeRule =
      css.match(/\n[ \t]*\.build-link:active\s*\{[^}]+\}/)?.[0] ?? "";
    expect(activeRule).toContain("background-color: color-mix(");
    expect(activeRule).toContain("scale(");

    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.build-link,\s*\.build-link-arrow\s*\{[^}]*transition:\s*none;/,
    );
  });
});
