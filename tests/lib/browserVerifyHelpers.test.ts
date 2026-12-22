import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHROME_CANDIDATES,
  resolveChromePath,
} from "../../scripts/lib/chrome.mjs";
import {
  ensureV59SafeId,
  hasHexPrefixId,
} from "../../scripts/lib/entry-id.mjs";

describe("resolveChromePath", () => {
  it("prefers CHROME_PATH and PUPPETEER_EXECUTABLE_PATH when set and existing", () => {
    const exists = (p: string) => p === "/opt/chrome/chrome";
    expect(
      resolveChromePath({
        env: { CHROME_PATH: "/opt/chrome/chrome" },
        exists,
      }),
    ).toBe("/opt/chrome/chrome");

    expect(
      resolveChromePath({
        env: { PUPPETEER_EXECUTABLE_PATH: "/opt/chrome/chrome" },
        exists,
      }),
    ).toBe("/opt/chrome/chrome");
  });

  it("throws when an explicitly configured Chrome path does not exist", () => {
    expect(() =>
      resolveChromePath({
        env: { CHROME_PATH: "/missing/chrome" },
        exists: () => false,
      }),
    ).toThrow("Configured Chrome executable does not exist: /missing/chrome");
  });

  it("requires CHROME_PATH in CI by default and allows opt-out", () => {
    const exists = (p: string) => p === DEFAULT_CHROME_CANDIDATES[0];
    expect(() => resolveChromePath({ env: { CI: "true" }, exists })).toThrow(
      "CI requires CHROME_PATH",
    );

    expect(
      resolveChromePath({
        env: { CI: "true" },
        exists,
        requireExplicitInCi: false,
      }),
    ).toBe(DEFAULT_CHROME_CANDIDATES[0]);
  });

  it("falls back to known candidates locally and throws with purpose if none exist", () => {
    expect(
      resolveChromePath({
        env: {},
        candidates: ["/a", "/b"],
        exists: (p) => p === "/b",
      }),
    ).toBe("/b");

    expect(() =>
      resolveChromePath({
        env: {},
        candidates: ["/a"],
        exists: () => false,
        purpose: "the UX fuzzer",
      }),
    ).toThrow("set CHROME_PATH before running the UX fuzzer");
  });
});

describe("entry-id V59 helpers", () => {
  it("detects 6-character hex prefixes containing at least one digit", () => {
    expect(hasHexPrefixId("123456-foo")).toBe(true);
    expect(hasHexPrefixId("ab12cd-bar")).toBe(true);
    expect(hasHexPrefixId("AB12CD-bar")).toBe(true);
    expect(hasHexPrefixId("abcdef-only-letters")).toBe(false);
    expect(hasHexPrefixId("12345")).toBe(false);
    expect(hasHexPrefixId("fireball")).toBe(false);
    expect(hasHexPrefixId(null)).toBe(false);
  });

  it("prefixes V59-unsafe slugs with entry- and leaves safe slugs unchanged", () => {
    expect(ensureV59SafeId("12ab34-thing")).toBe("entry-12ab34-thing");
    expect(ensureV59SafeId("abcdef-thing")).toBe("abcdef-thing");
    expect(ensureV59SafeId("fireball")).toBe("fireball");
  });
});
