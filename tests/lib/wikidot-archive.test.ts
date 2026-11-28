import { describe, expect, it } from "vitest";
import {
  cleanInlineText,
  convertArchiveBody,
  formatArchiveEntry,
  slugifyArchiveId,
} from "../../scripts/lib/wikidot-archive.mjs";

describe("wikidot-archive deterministic converter", () => {
  it("produces V2/V59-safe kebab-case ids", () => {
    expect(slugifyArchiveId("Archmage's Path (Mythic)")).toBe(
      "archmages-path-mythic",
    );
    expect(slugifyArchiveId("993300-color-bug")).toBe("entry-993300-color-bug");
    expect(slugifyArchiveId("deadcaller")).toBe("deadcaller");
  });

  it("cleans inline Wikidot markup, color spans, wikilinks, and citation tags", () => {
    expect(
      cleanInlineText(
        "See [[[archmage|Archmage Path]]] and ##4B0092|Mythic## __focus__ //italic// [Apoc] [SoG] ^^2nd^^.",
      ),
    ).toBe("See Archmage Path and Mythic *focus* *italic* <sup>2nd</sup>.");
  });

  it("handles long italics, long superscripts, unclosed color prefixes, trailing breaks, glued bold labels, and preserves URLs", () => {
    const longText = "a".repeat(140);
    const longSup = "b".repeat(60);
    expect(cleanInlineText(`//${longText}// ^^${longSup}^^`)).toBe(
      `*${longText}* <sup>${longSup}</sup>`,
    );
    expect(cleanInlineText("##000000|Heading Text")).toBe("Heading Text");
    expect(cleanInlineText("Sentence ending here. _")).toBe(
      "Sentence ending here.",
    );
    expect(cleanInlineText("**Target:**Wielded firearm")).toBe(
      "**Target:** Wielded firearm",
    );
    expect(
      cleanInlineText(
        "See https://example.com/a/b and [link](http://foo.example/test)",
      ),
    ).toBe("See https://example.com/a/b and [link](http://foo.example/test)");
  });

  it("converts headings, tabs, collapsibles, notes, tables, and rules into validate-clean Markdown", () => {
    const raw = [
      "[[toc]]",
      "^^Source: Mythic Solutions^^",
      "+ Overview",
      "Intro paragraph.",
      "----",
      "[[tabview]]",
      "[[tab Abilities]]",
      "++ Tier 1",
      "++++* Unnumbered Heading",
      "||~ Name ||~ Effect ||",
      "|| Surge || Add 1d6 ||",
      '[[collapsible show="+ Details"]]',
      "* Bullet item",
      "[[/collapsible]]",
      "[[note]]",
      "Clarification text.",
      "[[/note]]",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");

    const converted = convertArchiveBody(raw);
    expect(converted).toContain("## Overview");
    expect(converted).toContain("\n\n---\n\n");
    expect(converted).toContain("### Abilities");
    expect(converted).toContain("### Tier 1");
    expect(converted).toContain("##### Unnumbered Heading");
    expect(converted).not.toContain("++++*");
    expect(converted).toContain("| Name | Effect |");
    expect(converted).toContain("<details>\n<summary>Details</summary>");
    expect(converted).toContain("- Bullet item");
    expect(converted).toContain("> Clarification text.");
    expect(converted).not.toContain("[[collapsible");
    expect(converted).not.toContain("[[toc]]");
    expect(converted).not.toContain("^^Source:");
  });

  it("formats frontmatter and body deterministically", () => {
    const md = formatArchiveEntry({
      id: "archmage",
      name: "Archmage",
      body: "## Overview\n\nMythic arcane path.",
    });
    expect(md).toBe(
      "---\nid: archmage\nname: Archmage\n---\n\n## Overview\n\nMythic arcane path.\n",
    );
  });
});
