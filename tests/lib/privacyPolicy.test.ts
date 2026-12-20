import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const privacyPath = fileURLToPath(
  new URL(
    "../../sites/spheres/src/content/__built-in__/articles/privacy.md",
    import.meta.url,
  ),
);

const aboutPath = fileURLToPath(
  new URL(
    "../../sites/spheres/src/content/__built-in__/articles/about.md",
    import.meta.url,
  ),
);

describe("privacy policy disclosures (SPEC V13)", () => {
  const privacy = readFileSync(privacyPath, "utf8");
  const about = readFileSync(aboutPath, "utf8");

  it("discloses Google Search Console aggregate search analytics without on-site scripts", () => {
    expect(privacy).toContain("## Google Search Console");
    expect(privacy).toContain(
      "[Google Search Console](#google-search-console)",
    );
    expect(privacy).toContain("aggregated");
    expect(privacy).toContain("no scripts, tracking pixels, or cookies");
    expect(privacy).toContain("https://policies.google.com/privacy");
  });

  it("avoids claiming zero analytics overall while preserving zero on-site analytics", () => {
    expect(privacy).not.toContain("We collect no analytics");
    expect(privacy).not.toContain("collects no analytics");
    expect(privacy).toContain("no on-site analytics scripts");
    expect(about).not.toContain("collects no analytics");
    expect(about).toContain("no on-site analytics scripts");
    expect(about).toContain("Google Search Console");
  });
});
