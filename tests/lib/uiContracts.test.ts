import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
});
