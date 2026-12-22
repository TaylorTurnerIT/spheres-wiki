import {
  extractEntrySummary,
  resolveEntrySummary,
} from "@spheres-wiki/core/lib/entrySummary";
import { describe, expect, it } from "vitest";

describe("extractEntrySummary", () => {
  it("returns null for empty, undefined, or non-prose bodies", () => {
    expect(extractEntrySummary(undefined)).toBeNull();
    expect(extractEntrySummary("")).toBeNull();
    expect(extractEntrySummary("   \n\t  ")).toBeNull();
    expect(extractEntrySummary("<!-- comment only -->")).toBeNull();
    expect(
      extractEntrySummary(`
| Level | Bonus |
|-------|-------|
| 1     | +1    |
`),
    ).toBeNull();
    expect(
      extractEntrySummary(
        "<table><tr><th>A</th></tr><tr><td>1</td></tr></table>",
      ),
    ).toBeNull();
    expect(extractEntrySummary("## Heading Only\n\n*Source: Book*")).toBeNull();
  });

  it("extracts the first sentence cleanly from standard talent prose", () => {
    const md = `
Your destructive blast deals acid damage. Any creature struck by the attack suffers 1 point of acid damage per die on the following round.
`;
    expect(extractEntrySummary(md)).toBe(
      "Your destructive blast deals acid damage.",
    );
  });

  it("skips metadata lines, comments, blockquotes, tables, and headings before prose", () => {
    const md = `
<!-- generated -->
*Source: Ultimate Spheres of Power*
<p class="source">Source: Legacy Book</p>
> **Wiki Note:** Ignore this callout.

## Overview

| Die | Value |
|---|---|
| 1 | 2 |

Your attacks ignore 5 points of hardness. Second sentence ignored.
`;
    expect(extractEntrySummary(md)).toBe(
      "Your attacks ignore 5 points of hardness.",
    );
  });

  it("skips Prerequisites lines and strips leading Benefit/Normal/Special/Effect/Note labels", () => {
    const featMd = `
**Prerequisites:** Enhancement sphere, Extended Casting drawback.

**Benefit:** Your slow casting style results in more firmly constructed sphere effects. You add your casting ability modifier to MSD.
`;
    expect(extractEntrySummary(featMd)).toBe(
      "Your slow casting style results in more firmly constructed sphere effects.",
    );

    expect(
      extractEntrySummary(
        "**Prerequisite:** Alteration sphere.\n**Benefits:** Gain darkvision 60 ft. for 1 hour. Extra details.",
      ),
    ).toBe("Gain darkvision 60 ft. for 1 hour.");

    expect(
      extractEntrySummary("**Effect:** Create a 10-foot wall of stone."),
    ).toBe("Create a 10-foot wall of stone.");
    expect(
      extractEntrySummary("**Special:** You may take this feat twice."),
    ).toBe("You may take this feat twice.");
    expect(
      extractEntrySummary("**Normal:** Without this feat, casting provokes."),
    ).toBe("Without this feat, casting provokes.");
    expect(
      extractEntrySummary("**Note:** Ask your GM before selecting this."),
    ).toBe("Ask your GM before selecting this.");
  });

  it("converts inline markdown, links, code, and @ref tokens to plain text", () => {
    const md =
      "Use [Destruction](@sphere:destruction) with **acid** and *cold* (`1d6`) via @power:talent:acid-blast to melt armor. Next sentence.";
    expect(extractEntrySummary(md)).toBe(
      "Use Destruction with acid and cold (1d6) via acid blast to melt armor.",
    );
  });

  it("preserves decimals, dice notation, abbreviations, and parentheticals", () => {
    const md =
      "Deal 1.5 times your Strength modifier (e.g. 1d6 + 3 damage at 30 ft. range; min. 1) on a hit. Extra rules follow.";
    expect(extractEntrySummary(md)).toBe(
      "Deal 1.5 times your Strength modifier (e.g. 1d6 + 3 damage at 30 ft. range; min. 1) on a hit.",
    );
  });

  it("truncates long first sentences cleanly at a word boundary with ellipsis", () => {
    const longSentence =
      "Whenever you spend a spell point to augment your telekinetic bludgeon, you may launch up to one additional weapon per two caster levels at distinct targets within medium range without incurring additional multi-attack penalties beyond normal limits.";
    const summary = extractEntrySummary(longSentence);
    expect(summary).not.toBeNull();
    expect(summary?.length ?? 0).toBeLessThanOrEqual(160);
    expect(summary?.endsWith("…")).toBe(true);
    expect(summary).not.toMatch(/[,;:\s]…$/);
  });

  it("strips trailing *Source:* lines when there is only one sentence", () => {
    const md = "Gain +2 bonus to Stealth checks.\n*Source: Spheres of Guile*";
    expect(extractEntrySummary(md)).toBe("Gain +2 bonus to Stealth checks.");
  });
});

describe("resolveEntrySummary", () => {
  it("prefers trimmed explicit summary over extracted body summary", () => {
    expect(
      resolveEntrySummary(
        "  Explicit 1-line summary.  ",
        "Extracted fallback sentence from markdown body.",
      ),
    ).toBe("Explicit 1-line summary.");
  });

  it("falls back to extracted body summary when explicit summary is absent or blank", () => {
    expect(
      resolveEntrySummary(undefined, "Fallback sentence. Second sentence."),
    ).toBe("Fallback sentence.");
    expect(
      resolveEntrySummary("   ", "Fallback sentence. Second sentence."),
    ).toBe("Fallback sentence.");
    expect(resolveEntrySummary(undefined, undefined)).toBeUndefined();
  });
});
