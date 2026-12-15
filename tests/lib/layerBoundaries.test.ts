import { describe, expect, it } from "vitest";
import { findLayerBoundaryViolations } from "../../scripts/lib/layer-boundaries.mjs";

describe("layer-boundaries guard (Gate 1)", () => {
  it("allows src/core files to import other core modules, packages, and virtual wiki config", () => {
    const source = `
      import { z } from "zod";
      import { wikiSiteConfig } from "virtual:wiki-config/site";
      import { defineWikiSiteConfig } from "./wikiConfig";
      import type { EntryPolicy } from "@/core/contracts/entryPolicy";
    `;
    expect(
      findLayerBoundaryViolations("src/core/contracts/example.ts", source),
    ).toEqual([]);
  });

  it("blocks src/core from importing pf1e, spheres, site config, legacy src, or astro:content", () => {
    const source = `
      import { getCollection } from "astro:content";
      import { SYSTEMS } from "@/config/site";
      import { foo } from "../../pf1e/contracts/classProgression";
      import { bar } from "@/spheres/entryPolicy";
      import { baz } from "../../lib/resolveEntries";
    `;
    const violations = findLayerBoundaryViolations(
      "src/core/contracts/bad.ts",
      source,
    );
    expect(violations).toHaveLength(5);
    expect(violations.some((v) => v.includes("astro:content"))).toBe(true);
    expect(violations.some((v) => v.includes("src/config/"))).toBe(true);
    expect(violations.some((v) => v.includes("src/pf1e/"))).toBe(true);
    expect(violations.some((v) => v.includes("src/spheres/"))).toBe(true);
    expect(violations.some((v) => v.includes("src/lib/"))).toBe(true);
  });

  it("blocks src/core from referencing /src/content/ glob paths", () => {
    const source = `const files = import.meta.glob("/src/content/**/*.md");`;
    const violations = findLayerBoundaryViolations(
      "src/core/loader.ts",
      source,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("/src/content/");
  });

  it("enforces boundaries inside .astro frontmatter and script blocks", () => {
    const astroSource = `---
import { SYSTEMS } from "@/config/site";
import { helper } from "@/spheres/classProgressionProvider";
---
<div>Hello</div>`;
    const violations = findLayerBoundaryViolations(
      "src/pf1e/components/ClassTable.astro",
      astroSource,
    );
    expect(violations).toHaveLength(2);
    expect(violations.some((v) => v.includes("src/config/"))).toBe(true);
    expect(violations.some((v) => v.includes("src/spheres/"))).toBe(true);
  });

  it("allows src/pf1e to import src/core and src/pf1e modules", () => {
    const source = `
      import type { EntryPolicy } from "@/core/contracts/entryPolicy";
      import { mergeRegistryItems } from "./classProgression";
    `;
    expect(
      findLayerBoundaryViolations("src/pf1e/contracts/example.ts", source),
    ).toEqual([]);
  });

  it("allows src/spheres to import core, pf1e, spheres, and site config", () => {
    const source = `
      import { SYSTEMS } from "@/config/site";
      import type { ClassProgressionProvider } from "@/pf1e/contracts/classProgression";
      import type { EntryPolicy } from "@/core/contracts/entryPolicy";
    `;
    expect(
      findLayerBoundaryViolations("src/spheres/example.ts", source),
    ).toEqual([]);
  });
});
