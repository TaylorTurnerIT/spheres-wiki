import { describe, expect, it } from "vitest";
import {
  findBodyArtifacts,
  runConversionPipeline,
} from "../../scripts/converter/core/pipeline.mjs";
import { CONTENT_SECURITY_RULES } from "../../scripts/lib/content-security.mjs";
import { BODY_MARKUP_RULES } from "../../scripts/lib/wikidot-markup-rules.mjs";

function ruleByName(name: string) {
  return BODY_MARKUP_RULES.find((rule) => rule.name === name);
}

describe("wikidot-markup-rules canonical rule set", () => {
  it("defines unique rule names with non-empty hints and excludes duplicated security rules", () => {
    const names = BODY_MARKUP_RULES.map((rule) => rule.name);
    expect(new Set(names).size).toBe(names.length);

    for (const rule of BODY_MARKUP_RULES) {
      expect(rule.re).toBeInstanceOf(RegExp);
      expect(rule.hint.trim().length).toBeGreaterThan(0);
    }

    const securityNames = new Set(
      CONTENT_SECURITY_RULES.map((rule) => rule.name),
    );
    for (const name of names) {
      expect(securityNames.has(name)).toBe(false);
    }
  });

  it("includes unified rules ported from the converter pipeline without drift", () => {
    const rawTable = ruleByName("Raw Wikidot pipe table");
    expect(rawTable?.re.test("|| cell A || cell B ||")).toBe(true);
    expect(rawTable?.re.test("| cell A | cell B |")).toBe(false);

    const blockTag = ruleByName("Wikidot block tag");
    for (const tag of [
      "[[collapsible]]",
      "[[note]]",
      "[[div]]",
      "[[tabview]]",
      "[[toc]]",
      "[[table]]",
      "[[row]]",
      "[[cell]]",
      "[[hcell]]",
    ]) {
      expect(blockTag?.re.test(tag)).toBe(true);
    }

    const citation = ruleByName("Stray Wikidot citation bracket");
    expect(citation?.re.test("[Apoc]")).toBe(true);
    expect(citation?.re.test("[Jester's HB]")).toBe(true);
    expect(citation?.re.test("[Jester’s HB]")).toBe(true);
    expect(citation?.re.test("[3PP Note](https://example.com)")).toBe(false);

    const sourceLine = ruleByName("Body Source line");
    expect(sourceLine?.re.test("*Source: Spheres of Power*")).toBe(true);
    expect(sourceLine?.re.test("**Source: Spheres of Power**")).toBe(true);
    expect(sourceLine?.re.test("Source: Ultimate Spheres of Power")).toBe(true);
    expect(sourceLine?.re.test("The source of the river is hidden.")).toBe(
      false,
    );
  });

  it("keeps converter pipeline findBodyArtifacts aligned with BODY_MARKUP_RULES and CONTENT_SECURITY_RULES", () => {
    const samples = [
      ["|| a || b ||", "Raw Wikidot pipe table"],
      ["[[row]][[cell]]x[[/cell]][[/row]]", "Wikidot block tag"],
      ["[Jester’s HB]", "Stray Wikidot citation bracket"],
      ["*Source: Core*", "Body Source line"],
      ["<script>alert(1)</script>", "Dangerous raw HTML tag"],
    ] as const;

    for (const [text, expectedRule] of samples) {
      expect(findBodyArtifacts(text)).toContain(expectedRule);
    }

    expect(
      findBodyArtifacts(
        "Clean prose with [3PP reference](https://example.com).",
      ),
    ).toEqual([]);

    const pipe = runConversionPipeline([
      {
        relPath: "book/power/articles/test.md",
        frontmatter: { id: "test", name: "Test" },
        body: "|| raw || table ||",
      },
    ]);
    expect(pipe.ok).toBe(false);
    expect(pipe.errors[0]).toContain("Raw Wikidot pipe table");
  });
});
