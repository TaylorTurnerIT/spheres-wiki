import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditCssSnippet,
  evaluateConformanceRatchet,
  extractAstroStyleBlocks,
  findStaticInlineStyles,
  runCssConformanceChecks,
  summarizeConformanceCounts,
} from "../../scripts/lib/css-conformance.mjs";
import { runCoreIdiomChecks } from "../../scripts/lib/idiom-checks.mjs";

describe("LightningCSS AST CSS conformance engine (Gate C3)", () => {
  it("flags raw color literals while ignoring transparent, currentColor, and synthesized gradient background colors", () => {
    const css = `
      .ok-transparent { background: transparent; border-color: currentColor; color: var(--clr-text); }
      .ok-gradient { background: linear-gradient(180deg, var(--clr-bg), var(--clr-surface)); }
      .ok-mix { background: color-mix(in srgb, var(--clr-brand) 12%, transparent); }
      .bad-hex { color: #ff0000; }
      .bad-rgba-unparsed { background: rgba(var(--clr-raw), 0.5); }
      .bad-shadow { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2); }
      .bad-grad-literal { background: linear-gradient(90deg, #111, #222); }
    `;
    const { findings, warnings } = auditCssSnippet(css, {
      file: "src/core/components/Test.astro",
    });
    expect(warnings).toEqual([]);
    const colorFindings = findings.filter(
      (f) => f.rule === "no-raw-color-literal",
    );
    expect(colorFindings).toHaveLength(4);
    expect(colorFindings.map((f) => f.line)).toEqual([5, 6, 7, 8]);
  });

  it("exempts token-definition files and @media print from no-raw-color-literal", () => {
    const tokenCss = `:root { --clr-bg: #e3ddd6; }`;
    expect(
      auditCssSnippet(tokenCss, { file: "packages/core/src/styles/tokens.css" })
        .findings,
    ).toEqual([]);

    const printCss = `@media print { body { background: #fff !important; color: #000 !important; } }`;
    expect(
      auditCssSnippet(printCss, { file: "packages/core/src/styles/print.css" })
        .findings,
    ).toEqual([]);
  });

  it("checks typed and unparsed z-index declarations", () => {
    const css = `
      .ok-low { z-index: -1; }
      .ok-two { z-index: 2; }
      .ok-token { z-index: var(--z-header); }
      .ok-calc { z-index: calc(var(--z-sticky) + 5); }
      .bad-magic { z-index: 50; }
      .bad-unscaled-var { z-index: var(--other-z); }
    `;
    const { findings } = auditCssSnippet(css, {
      file: "src/core/components/Test.astro",
    });
    const zFindings = findings.filter((f) => f.rule === "no-magic-z-index");
    expect(zFindings).toHaveLength(2);
    expect(zFindings.map((f) => f.line)).toEqual([6, 7]);
  });

  it("enforces no-sub-12px-font-size and no-raw-font-size on typed, calc, clamp, and unparsed declarations", () => {
    const css = `
      .ok-token { font-size: var(--fs-sm); }
      .ok-calc-token { font-size: calc(var(--fs-md) * var(--content-scale)); }
      .ok-clamp { font-size: clamp(1rem, 2vw, 1.5rem); }
      .ok-inherit { font-size: inherit; }
      .ok-em { font-size: 0.9em; }
      .bad-sub12-px { font-size: 10px; }
      .bad-sub12-rem { font-size: 0.625rem; }
      .bad-sub12-calc { font-size: calc(9px + 1px); }
      .bad-raw-14px { font-size: 14px; }
    `;
    const { findings } = auditCssSnippet(css, {
      file: "src/core/components/Test.astro",
    });
    const sub12 = findings.filter((f) => f.rule === "no-sub-12px-font-size");
    const raw = findings.filter((f) => f.rule === "no-raw-font-size");
    expect(sub12.map((f) => f.line)).toEqual([7, 8, 9]);
    expect(raw.map((f) => f.line)).toEqual([10]);
  });

  it("reads importantDeclarations directly while exempting print, reduced-motion, and .sr-only", () => {
    const css = `
      .bad { display: none !important; color: var(--clr-brand) !important; }
      .sr-only { width: 1px !important; }
      @media print { .p { display: block !important; } }
      @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
    `;
    const { findings } = auditCssSnippet(css, {
      file: "src/core/components/Test.astro",
    });
    const imp = findings.filter((f) => f.rule === "no-important");
    expect(imp).toHaveLength(2);
    expect(imp.every((f) => f.line === 2)).toBe(true);
  });

  it("filters benign :global() SelectorError warnings and flags non-allowlisted :global() and [data-theme] preset selectors", () => {
    const css = `
      :global(.leak) { display: block; }
      :root[data-theme="dark-night"] .panel { display: block; }
      :root[data-theme="custom"] .panel { display: block; }
      html[data-theme].theme-switching { transition: none; }
    `;
    const { findings, warnings } = auditCssSnippet(css, {
      file: "src/core/components/Unlisted.astro",
    });
    expect(warnings).toEqual([]);
    expect(findings.map((f) => [f.rule, f.line])).toEqual([
      ["no-global-piercing", 2],
      ["no-theme-id-selector", 3],
    ]);
  });

  it("extracts Astro <style> line offsets and catches static inline style attributes without flagging dynamic bindings", () => {
    const astro = [
      "---",
      'const style = "color: red";',
      "---",
      '<div style="margin-top: 8px">Static</div>',
      `<div style={\`--accent: \${style}\`}>Dynamic</div>`,
      '<!-- <div style="color: blue">Commented</div> -->',
      "<script>const s = '<span style=\"color:red\"></span>';</script>",
      "<style>",
      "  .x { z-index: 99; }",
      "</style>",
    ].join("\n");

    const inlineFindings = findStaticInlineStyles(
      astro,
      "src/core/components/Sample.astro",
    );
    expect(inlineFindings).toHaveLength(1);
    expect(inlineFindings[0].line).toBe(4);

    const blocks = extractAstroStyleBlocks(astro);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].lineOffset).toBe(7);
    const { findings } = auditCssSnippet(blocks[0].css, {
      file: "src/core/components/Sample.astro",
      lineOffset: blocks[0].lineOffset,
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].rule).toBe("no-magic-z-index");
    expect(findings[0].line).toBe(9);
  });

  it("enforces conflict-free aggregate ratchet budgets for styles and per-file budgets for .astro", () => {
    const counts = summarizeConformanceCounts([
      { rule: "no-raw-color-literal", file: "src/styles/a.css" },
      { rule: "no-raw-color-literal", file: "src/styles/b.css" },
      { rule: "no-magic-z-index", file: "src/pages/index.astro" },
    ]);
    expect(counts).toEqual({
      stylesAggregate: { "no-raw-color-literal": 2 },
      astroFiles: { "src/pages/index.astro": { "no-magic-z-index": 1 } },
    });

    const over = evaluateConformanceRatchet(counts, {
      stylesAggregate: { "no-raw-color-literal": 1 },
      astroFiles: {},
    });
    expect(over.violations).toHaveLength(2);

    const under = evaluateConformanceRatchet(counts, {
      stylesAggregate: { "no-raw-color-literal": 3 },
      astroFiles: { "src/pages/index.astro": { "no-magic-z-index": 1 } },
    });
    expect(under.violations).toEqual([]);
    expect(under.reductions).toHaveLength(1);
  });

  it("passes live core idiom and CSS conformance ratchet checks", () => {
    const rootDir = path.resolve(process.cwd());
    const idiom = runCoreIdiomChecks(rootDir);
    const css = runCssConformanceChecks(rootDir);

    expect(idiom.passed).toBe(true);
    expect(idiom.failures).toEqual([]);
    expect(css.passed).toBe(true);
    expect(css.violations).toEqual([]);
  });
});
