import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const spriteSource = readFileSync(
  path.join(ROOT, "src/components/SVGSprite.astro"),
  "utf8",
);
const legalSource = readFileSync(
  path.join(ROOT, "src/content/__built-in__/articles/legal.md"),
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
      expect(symbol).toContain("currentColor");
      expect(symbol).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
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

  it("attributes Game-icons.net CC BY 3.0 authors in legal.md", () => {
    expect(legalSource).toContain("### Icon Attribution");
    for (const credit of [
      "Game-icons.net",
      "CC BY 3.0",
      "Delapouite",
      "Lorc",
      "Skoll",
    ]) {
      expect(legalSource).toContain(credit);
    }
  });
});
