import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  buildContentSecurityPolicy,
  compactInlineScript,
  serializeInlineJson,
  sha256CspHash,
} from "@spheres-wiki/core/lib/csp";
import { describe, expect, it } from "vitest";

function readRepoFile(relPath: string): string {
  return readFileSync(
    fileURLToPath(new URL(`../../${relPath}`, import.meta.url)),
    "utf8",
  );
}

describe("Content Security Policy (#273)", () => {
  it("builds a strict production CSP with script hashes, wasm-unsafe-eval, and no unsafe-inline scripts", () => {
    const sampleScript = "(function(){console.log(1);})();";
    const expectedHash = `'sha256-${createHash("sha256").update(sampleScript, "utf8").digest("base64")}'`;
    expect(sha256CspHash(sampleScript)).toBe(expectedHash);

    const csp = buildContentSecurityPolicy([sampleScript]);
    const directives = new Map(
      csp.split(";").map((part) => {
        const trimmed = part.trim();
        const firstSpace = trimmed.indexOf(" ");
        return [
          trimmed.slice(0, firstSpace),
          trimmed.slice(firstSpace + 1).trim(),
        ];
      }),
    );

    expect(directives.get("default-src")).toBe("'self'");
    expect(directives.get("script-src")).toBe(
      `'self' 'wasm-unsafe-eval' ${expectedHash}`,
    );
    expect(directives.get("script-src")).not.toContain("'unsafe-inline'");
    expect(directives.get("script-src")).not.toContain("'unsafe-eval'");
    expect(directives.get("style-src")).toBe("'self' 'unsafe-inline'");
    expect(directives.get("img-src")).toBe("'self' data:");
    expect(directives.get("font-src")).toBe("'self'");
    expect(directives.get("connect-src")).toBe("'self'");
    expect(directives.get("object-src")).toBe("'none'");
    expect(directives.get("base-uri")).toBe("'self'");
    expect(directives.get("form-action")).toBe("'self'");

    // Meta-delivered CSP must not emit directives ignored by browsers (avoids console warnings).
    expect(directives.has("frame-ancestors")).toBe(false);
    expect(directives.has("report-uri")).toBe(false);
    expect(directives.has("sandbox")).toBe(false);
  });

  it("escapes < characters in serializeInlineJson to prevent </script> breakout", () => {
    const out = serializeInlineJson({
      text: "</script><script>alert(1)</script>",
    });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({
      text: "</script><script>alert(1)</script>",
    });
  });

  it("emits the CSP meta tag in Base.astro and standalone tab fragments and removes X-Content-Type-Options", () => {
    const base = readRepoFile("packages/core/src/layouts/Base.astro");
    const tabFragment = readRepoFile(
      "sites/spheres/src/pages/power/casting-traditions/tabs/[slug].astro",
    );
    expect(base).not.toContain("X-Content-Type-Options");
    expect(base).not.toContain("nosniff");
    expect(base).toContain(
      '<meta http-equiv="Content-Security-Policy" content={cspContent} />',
    );
    expect(base).toContain(
      "buildContentSecurityPolicy(\n  [standardEarlyBootScript, collageEarlyBootScript],",
    );
    expect(base).toContain("<script is:inline set:html={earlyBootScript} />");
    expect(tabFragment).toContain(
      '<meta http-equiv="Content-Security-Policy" content={cspContent} />',
    );
  });

  it("keeps TabbedContent.astro and ScrapeProof.astro free of executable inline scripts", () => {
    const tabbed = readRepoFile(
      "packages/core/src/components/TabbedContent.astro",
    );
    const scrapeProof = readRepoFile(
      "packages/core/src/components/ScrapeProof.astro",
    );
    // TabbedContent and ScrapeProof may only emit non-executable JSON data blocks via is:inline.
    for (const src of [tabbed, scrapeProof]) {
      const inlineMatches = [
        ...src.matchAll(/<script\b([^>]*\bis:inline\b[^>]*)>/g),
      ];
      for (const m of inlineMatches) {
        expect(m[1]).toContain('type="application/json"');
      }
    }
  });

  it("prevents Astro/Vite from inlining JS module chunks into inline <script type=module> tags", async () => {
    const mod = await import("../../sites/spheres/astro.config.mjs");
    const limit = mod.default.vite?.build?.assetsInlineLimit;
    expect(typeof limit).toBe("function");
    if (typeof limit === "function") {
      expect(limit("_astro/TabNav.abc123.js", Buffer.from("var x=1;"))).toBe(
        false,
      );
      expect(limit("_astro/ScrollToTop.abc123.mjs", Buffer.from("x"))).toBe(
        false,
      );
      expect(limit("_astro/icon.svg", Buffer.from("<svg/>"))).toBeUndefined();
    }
  });

  it("compacts inline boot scripts safely and memoizes identical CSP policies", () => {
    const raw =
      "  // comment line\n\n  var a = 1;\n  var re = /^#[0-9a-f]{6}$/i;\n";
    const compacted = compactInlineScript(raw);
    expect(compacted).toBe("var a = 1;\nvar re = /^#[0-9a-f]{6}$/i;");
    expect(buildContentSecurityPolicy([compacted])).toBe(
      buildContentSecurityPolicy([compacted]),
    );
  });
});
