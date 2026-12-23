import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const spriteSource = readFileSync(
  path.join(ROOT, "packages/spheres/src/components/SpheresSvgSprite.astro"),
  "utf8",
);
const legalSource = readFileSync(
  path.join(ROOT, "sites/spheres/src/content/__built-in__/articles/legal.md"),
  "utf8",
);

const PLACEHOLDER_IDS = [
  "bear",
  "technomancy",
  "veilweaving",
  "pilot",
  "tinker",
  "occultism",
] as const;

const FALLBACK_IDS = [
  "fallback",
  "fallback-power",
  "fallback-might",
  "fallback-guile",
  "fallback-champions",
] as const;

function readComponent(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

function extractMedallionFrame(): string {
  const match = spriteSource.match(
    /<g\s+id="medallion-frame"[^>]*>[\s\S]*?<\/g>/,
  );
  if (!match) {
    throw new Error('Missing <g id="medallion-frame"> in SVGSprite.astro');
  }
  return match[0];
}

function extractSymbolBlock(id: string): string {
  const match = spriteSource.match(
    new RegExp(`<symbol\\s+id="si-${id}"[^>]*>[\\s\\S]*?</symbol>`),
  );
  if (!match) {
    throw new Error(`Missing <symbol id="si-${id}"> in SVGSprite.astro`);
  }
  return match[0];
}

describe("Game-icons.net placeholder sphere medallions", () => {
  it("defines all 6 sphere symbols with 512x512 viewBox and currentColor only", () => {
    for (const id of PLACEHOLDER_IDS) {
      const symbol = extractSymbolBlock(id);
      expect(symbol).toMatch(
        /^<symbol\s+id="si-[^"]+"\s+viewBox="0 0 512 512">/,
      );
      expect(symbol).toContain('<use href="#medallion-frame" />');
      expect(symbol).toContain("currentColor");
      expect(symbol).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it("does not ship unapproved raster medallions for the 6 placeholder spheres", () => {
    for (const id of PLACEHOLDER_IDS) {
      const filePath = path.join(
        ROOT,
        `packages/spheres/src/assets/spheres-icons/${id}.webp`,
      );
      expect(existsSync(filePath)).toBe(false);
    }
  });

  it("matches the sphereIconAssets.ts symbol discovery regex", () => {
    const discovered = new Set(
      Array.from(
        spriteSource.matchAll(/<symbol\s+id="si-([^"]+)"/g),
        (m) => m[1],
      ),
    );
    for (const id of PLACEHOLDER_IDS) {
      expect(discovered.has(id)).toBe(true);
    }
  });

  it("extracts #medallion-frame with currentColor only and keeps it out of icon discovery", () => {
    const frame = extractMedallionFrame();
    expect(frame).toContain("currentColor");
    expect(frame).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const discovered = new Set(
      Array.from(
        spriteSource.matchAll(/<symbol\s+id="si-([^"]+)"/g),
        (m) => m[1],
      ),
    );
    expect(discovered.has("medallion-frame")).toBe(false);
    expect(spriteSource).not.toMatch(/<symbol\s+id="si-medallion-frame"/);
  });

  it("defines all 5 fallback medallion symbols using #medallion-frame and currentColor only", () => {
    const discovered = new Set(
      Array.from(
        spriteSource.matchAll(/<symbol\s+id="si-([^"]+)"/g),
        (m) => m[1],
      ),
    );

    for (const id of FALLBACK_IDS) {
      const symbol = extractSymbolBlock(id);
      expect(symbol).toMatch(
        /^<symbol\s+id="si-[^"]+"\s+viewBox="0 0 512 512">/,
      );
      expect(symbol).toContain('<use href="#medallion-frame" />');
      expect(symbol).toContain("currentColor");
      expect(symbol).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(discovered.has(id)).toBe(true);
    }
  });

  it("wires SphereIcon and its sphere-rendering callers to pass system", () => {
    const sphereIconSource = readComponent(
      "packages/spheres/src/components/SphereIcon.astro",
    );
    expect(sphereIconSource).toContain("system?: string;");
    expect(sphereIconSource).toMatch(
      /fallback-\$\{system\.toLowerCase\(\)\.trim\(\)\}/,
    );

    for (const relPath of [
      "sites/spheres/src/spheres/components/RefCard.astro",
      "packages/spheres/src/components/SphereBadge.astro",
      "packages/spheres/src/components/SpherePageShell.astro",
      "packages/spheres/src/components/SphereRelatedSections.astro",
    ]) {
      const source = readComponent(relPath);
      expect(source).toMatch(/<SphereIcon\b[^>]*\bsystem=\{system!?\}/);
    }
  });

  it("attributes Game-icons.net and Noun Project CC BY 3.0 authors in legal.md", () => {
    expect(legalSource).toContain("### Icon Attribution");
    const attrSection = legalSource.slice(
      legalSource.indexOf("### Icon Attribution"),
      legalSource.indexOf("### Terms of Use"),
    );
    expect(attrSection).toContain("(with minor modifications)");
    for (const credit of [
      "Game-icons.net",
      "CC BY 3.0",
      "Delapouite",
      "Lorc",
      "Skoll",
      "Sparker",
      "Guvnor Co.",
      "https://thenounproject.com/icon/crossed-axes-240658/",
    ]) {
      expect(attrSection).toContain(credit);
    }
  });

  it("uses polished processor, magic-swirl, and ringless circumcenter-aligned pentagram paths", () => {
    const technomancy = extractSymbolBlock("technomancy");
    expect(technomancy).toContain("M228.844 32.22");
    expect(technomancy).not.toContain("M413.72 19.395");

    const veilweaving = extractSymbolBlock("veilweaving");
    expect(veilweaving).toContain("M247.79 18.734");
    expect(veilweaving).not.toContain("M477.117 18");

    const occultism = extractSymbolBlock("occultism");
    expect(occultism).toContain(
      'transform="translate(71.68 55.01) scale(0.72)"',
    );
    for (const arcCmd of [
      "a183.269",
      "a182.425",
      "a182.447",
      "a181.922",
      "a183.685",
    ]) {
      expect(occultism).not.toContain(arcCmd);
    }
  });

  it("removes unused orphan symbols si-champ-star and si-info", () => {
    expect(spriteSource).not.toContain('id="si-champ-star"');
    expect(spriteSource).not.toContain('id="si-info"');
  });

  it("upgrades si-system-* symbols without raster images or SVG filters and keeps helpers out of icon discovery", () => {
    expect(spriteSource).not.toMatch(/<image\b/);
    expect(spriteSource).not.toMatch(/<filter\b/);

    for (const sysId of [
      "system-power",
      "system-might",
      "system-guile",
      "system-champions",
    ]) {
      const symbol = extractSymbolBlock(sysId);
      expect(symbol).toMatch(
        /^<symbol\s+id="si-[^"]+"\s+viewBox="-58 -58 116 116">/,
      );
    }

    const wikiSymbol = extractSymbolBlock("system-wiki");
    expect(wikiSymbol).toMatch(
      /^<symbol\s+id="si-system-wiki"\s+viewBox="0 0 128 128">/,
    );

    const discovered = new Set(
      Array.from(
        spriteSource.matchAll(/<symbol\s+id="si-([^"]+)"/g),
        (m) => m[1],
      ),
    );
    expect(discovered.has("medallion-frame")).toBe(false);
    expect(discovered.has("sys-halo-master")).toBe(false);
    expect(discovered.has("sys-sphere-master")).toBe(false);
    for (const id of discovered) {
      expect(id.startsWith("sys-")).toBe(false);
    }
  });

  it("preserves SiteHeader orb animation classes and self-contained favicons", () => {
    const siteHeaderSource = readComponent(
      "sites/spheres/src/spheres/components/SiteHeader.astro",
    );
    for (const cls of [
      "spheres-site-logo",
      "logo-dial",
      "logo-orb-power",
      "logo-orb-might",
      "logo-orb-guile",
      "logo-orb-champ",
    ]) {
      expect(siteHeaderSource).toContain(cls);
    }

    const siteLogoCss = readComponent(
      "sites/spheres/src/styles/components/site-logo.css",
    );
    for (const expected of [
      '.site-header-wrap:has(~ .layout .content-area[data-system="power"])',
      "--logo-dial-angle: 45deg",
      "--logo-dial-angle: 135deg",
      "--logo-dial-angle: 225deg",
      "--logo-dial-angle: 315deg",
      "transform: rotate(calc(var(--logo-dial-angle, 0deg) + 360deg))",
      "transform: rotate(calc(-1 * var(--logo-dial-angle, 0deg) - 360deg))",
      "0.7s cubic-bezier(0.22, 1, 0.36, 1)",
    ]) {
      expect(siteLogoCss).toContain(expected);
    }

    const faviconSvg = readComponent("sites/spheres/public/favicon.svg");
    expect(faviconSvg).not.toMatch(/<use\b/);
    expect(faviconSvg).not.toMatch(/<filter\b/);

    const faviconIcoStat = statSync(
      path.join(ROOT, "sites/spheres/public/favicon.ico"),
    );
    expect(faviconIcoStat.size).toBeGreaterThan(0);
  });
});
