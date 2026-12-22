import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkLayerBoundaries,
  findLayerBoundaryViolations,
  verifyBoundaryStateMachine,
} from "../../scripts/lib/layer-boundaries.mjs";

function collectSrcFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSrcFiles(full));
    } else if (/\.(astro|ts|tsx|css)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("layer-boundaries state machine (Gate 4)", () => {
  it("allows src/core files to import other core modules, packages, and virtual wiki config", () => {
    const source = `
      import { z } from "zod";
      import { wikiSiteConfig } from "virtual:wiki-config/site";
      import { defineWikiSiteConfig } from "./wikiConfig";
      import type { EntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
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
    expect(violations.some((v) => v.includes("core-no-content"))).toBe(true);
    expect(violations.some((v) => v.includes("site-config"))).toBe(true);
    expect(violations.some((v) => v.includes("pf1e"))).toBe(true);
    expect(violations.some((v) => v.includes("spheres"))).toBe(true);
    expect(violations.some((v) => v.includes("legacy"))).toBe(true);
  });

  it("blocks src/core from referencing /src/content/ glob paths via AST", () => {
    const source = `const files = import.meta.glob("/src/content/**/*.md");`;
    const violations = findLayerBoundaryViolations(
      "src/core/loader.ts",
      source,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("core-no-content");
  });

  it("ignores HTML template prose while checking Astro frontmatter and bundled scripts", () => {
    const astroSource = `---
import { SYSTEMS } from "@/config/site";
import { helper } from "@/spheres/classProgressionProvider";
---
<p>Example: import { x } from "@/spheres/fake";</p>`;
    const violations = findLayerBoundaryViolations(
      "packages/pf1e/src/components/ClassTable.astro",
      astroSource,
    );
    expect(violations).toHaveLength(2);
    expect(violations.some((v) => v.includes("site-config"))).toBe(true);
    expect(violations.some((v) => v.includes("spheres"))).toBe(true);
  });

  it("catches multi-hop transitive layer leaks with shortest counterexample trace", () => {
    const violations = verifyBoundaryStateMachine({
      "packages/pf1e/src/entry.ts": `import { helper } from "@spheres-wiki/pf1e/bridge"; export const x = helper;`,
      "packages/pf1e/src/bridge.ts": `import { spheresOnly } from "@/spheres/policy"; export const helper = spheresOnly;`,
      "src/spheres/policy.ts": `export const spheresOnly = 1;`,
    });
    expect(
      violations.some(
        (v) =>
          v.includes("packages/pf1e/src/entry.ts") &&
          v.includes("packages/pf1e/src/bridge.ts") &&
          v.includes("src/spheres/policy.ts"),
      ),
    ).toBe(true);

    const legacyViolations = verifyBoundaryStateMachine({
      "packages/pf1e/src/entry.ts": `import { legacyThing } from "@/lib/oldHelper"; export const y = legacyThing;`,
      "src/lib/oldHelper.ts": `export const legacyThing = 1;`,
    });
    expect(
      legacyViolations.some((v) => v.includes("no-legacy-directories")),
    ).toBe(true);
    expect(
      legacyViolations.some((v) => v.includes("pf1e-layer-isolation")),
    ).toBe(true);
  });

  it("forbids any files under retired src/lib/, src/components/, and src/layouts/ directories", () => {
    const violations = verifyBoundaryStateMachine({
      "src/lib/stray.ts": "export const x = 1;",
      "src/components/Stray.astro": "---\n---\n<div></div>",
      "src/layouts/Stray.astro": "---\n---\n<slot />",
    });
    expect(violations).toHaveLength(3);
    expect(violations.every((v) => v.includes("no-legacy-directories"))).toBe(
      true,
    );
  });

  it("enforces client runtime isolation while permitting erased type-only imports", () => {
    const safeGraph = verifyBoundaryStateMachine({
      "src/spheres/components/SiteHeader.astro": `---
import { wikiSiteConfig } from "virtual:wiki-config/site";
---
<header>{wikiSiteConfig.title}</header>
<script>
  import { wikiThemeConfig } from "virtual:wiki-config/theme";
  import { initHeader } from "@/spheres/lib/headerClient";
  initHeader(wikiThemeConfig.defaultLightTheme);
</script>`,
      "src/spheres/lib/headerClient.ts": `import type { ThemePolarity } from "@spheres-wiki/core/theme/themeSynth";
export function initHeader(_theme: string): ThemePolarity { return "light"; }`,
      "packages/core/src/theme/themeSynth.ts": `export type ThemePolarity = "light" | "dark"; export const synth = () => {};`,
    });
    expect(safeGraph).toEqual([]);

    const leakyGraph = verifyBoundaryStateMachine({
      "src/spheres/components/SiteHeader.astro": `---
---
<script>
  import { initHeader } from "@/spheres/lib/headerClient";
  initHeader();
</script>`,
      "src/spheres/lib/headerClient.ts": `import { synth } from "@spheres-wiki/core/theme/themeSynth"; export const initHeader = synth;`,
      "packages/core/src/theme/themeSynth.ts": `export const synth = () => {};`,
    });
    expect(leakyGraph).toHaveLength(1);
    expect(leakyGraph[0]).toContain("client-chunk-budget");
    expect(leakyGraph[0]).toContain(
      "src/spheres/components/SiteHeader.astro [client]",
    );
    expect(leakyGraph[0]).toContain("src/spheres/lib/headerClient.ts");
    expect(leakyGraph[0]).toContain("packages/core/src/theme/themeSynth.ts");
  });

  it("allows preferences client scripts to import themeSynth while blocking server-only imports", () => {
    const prefsOk = verifyBoundaryStateMachine({
      "src/pages/preferences/index.astro": `---
---
<script>
  import { synth } from "@spheres-wiki/core/theme/themeSynth";
  synth();
</script>`,
      "packages/core/src/theme/themeSynth.ts": `export const synth = () => {};`,
    });
    expect(prefsOk).toEqual([]);

    const prefsServerLeak = verifyBoundaryStateMachine({
      "src/pages/preferences/index.astro": `---
---
<script>
  import { wikiSiteConfig } from "virtual:wiki-config/site";
  console.log(wikiSiteConfig.title);
</script>`,
    });
    expect(prefsServerLeak).toHaveLength(1);
    expect(prefsServerLeak[0]).toContain("client-no-site-config");
  });

  it("blocks client reachability to *.recipes.css.ts and detects .css shadowing .css.ts stems", () => {
    const recipeLeak = verifyBoundaryStateMachine({
      "packages/core/src/components/EntryCard.astro": `---
import { entryCardRecipe } from "../styles/entryCard.recipes.css";
---
<div class={entryCardRecipe()}></div>
<script>
  import { entryCardRecipe } from "../styles/entryCard.recipes.css";
  console.log(entryCardRecipe);
</script>`,
      "packages/core/src/styles/entryCard.recipes.css.ts": `import { recipe } from "@vanilla-extract/recipes"; export const entryCardRecipe = recipe({ base: {} });`,
    });
    expect(recipeLeak.some((v) => v.includes("client-no-ve-recipes"))).toBe(
      true,
    );

    const shadowViolations = verifyBoundaryStateMachine({
      "src/core/styles/card.css": ".card { display: block; }",
      "src/core/styles/card.css.ts": "export const card = 'card';",
    });
    expect(shadowViolations.some((v) => v.includes("ve-css-shadowing"))).toBe(
      true,
    );
  });

  it("blocks packages/spheres from importing packages/pf1e, src/spheres, or src/config", () => {
    const violations = verifyBoundaryStateMachine({
      "packages/spheres/src/entry.ts": `import { a } from "@spheres-wiki/pf1e/types"; import { b } from "@/spheres/entryPolicy"; import { c } from "@/config/site"; export const x = [a, b, c];`,
      "packages/pf1e/src/types.ts": `export const a = 1;`,
      "src/spheres/entryPolicy.ts": `export const b = 2;`,
      "src/config/site.ts": `export const c = 3;`,
    });
    expect(violations).toHaveLength(3);
    expect(
      violations.every((v) => v.includes("spheres-pkg-layer-isolation")),
    ).toBe(true);
  });

  it("passes with zero transitive or client-env violations across the entire live sites/spheres/src/ and packages/* trees", () => {
    const rootDir = path.resolve(process.cwd());
    const srcFiles = [
      ...collectSrcFiles(path.join(rootDir, "packages/core/src")),
      ...collectSrcFiles(path.join(rootDir, "packages/pf1e/src")),
      ...collectSrcFiles(path.join(rootDir, "packages/spheres/src")),
      ...collectSrcFiles(path.join(rootDir, "sites/spheres/src")),
    ];
    expect(checkLayerBoundaries(srcFiles, rootDir)).toEqual([]);
  });
});
