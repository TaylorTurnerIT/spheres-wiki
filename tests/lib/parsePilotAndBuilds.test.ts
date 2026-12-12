import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  cleanWikiInline,
  convertSuperscript,
  EXAMPLE_BUILDS,
  PILOT_EXPECTED_IDS,
  parseExampleBuildArchive,
  parsePilotArchive,
  planAllFiles,
  validatePlannedPlan,
} from "../../scripts/parse-pilot-and-builds.mjs";

const ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";
const HAS_ARCHIVE = fs.existsSync(path.join(ARCHIVE_DIR, "pilot.txt"));

describe("parse-pilot-and-builds helpers", () => {
  it("converts superscripts to Unicode or parentheticals without raw HTML", () => {
    expect(convertSuperscript("ATE")).toBe("ᴬᵀᴱ");
    expect(convertSuperscript("LRW")).toBe("ᴸᴿᵂ");
    expect(convertSuperscript("UP")).toBe("ᵁᴾ");
    expect(convertSuperscript("ACG")).toBe(" (ACG)");
    expect(convertSuperscript("ATE")).not.toContain("<sup");
  });

  it("cleans Wikidot inline markup without corrupting adjacent bold spans", () => {
    expect(
      cleanWikiInline("**AC** 12, **touch** 12, **flat-footed** 10 (+2 Dex)"),
    ).toBe("**AC** 12, **touch** 12, **flat-footed** 10 (+2 Dex)");
    expect(cleanWikiInline("**Space** 10 ft.; **Reach **10 ft.")).toBe(
      "**Space** 10 ft.; **Reach** 10 ft.",
    );
    expect(cleanWikiInline("Human [[[Troubadour]]] 1")).toBe(
      "Human [Troubadour](@champions:class:troubadour) 1",
    );
    expect(cleanWikiInline("**//Angry bear noises.//**")).toBe(
      "***Angry bear noises.***",
    );
    expect(cleanWikiInline("__Boons:__ Deathful Magic")).toBe(
      "**Boons:** Deathful Magic",
    );
    expect(cleanWikiInline("drake companions^^LRW^^, eidolons^^ACG^^")).toBe(
      "drake companionsᴸᴿᵂ, eidolons (ACG)",
    );
  });

  it("parses a synthetic example-build fixture with 100% word conservation and zero raw HTML", () => {
    const fixture = [
      "title:Sample Hero",
      "parent:start",
      "Sample Hero is a first-level community character.",
      "----",
      "**Sample Hero**",
      "Human [[[Troubadour]]] 1",
      "++ ##000000|Defense##",
      "**AC** 13, **touch** 13, **flat-footed** 10 (+3 Dex)",
      "++ ##000000|Magic##",
      "**Tradition** Blood Magic (__Boons:__ Deathful Magic)",
      " - //Divine//",
      "----",
      "[[include cots]]",
    ].join("\n");

    const parsed = parseExampleBuildArchive(
      "sample-hero",
      "champions",
      fixture,
    );
    expect(parsed.file.relPath).toBe(
      "spheres-of-power-wiki/champions/articles/sample-hero.md",
    );
    expect(parsed.stats.emittedWordCount).toBe(parsed.stats.sourceWordCount);
    expect(parsed.stats.emittedTableRows).toBe(0);
    expect(parsed.file.content).toContain("id: sample-hero");
    expect(parsed.file.content).toContain("name: Sample Hero");
    expect(parsed.file.content).not.toContain("system:");
    expect(parsed.file.content).not.toContain("[[include");
    expect(parsed.file.content).not.toMatch(/<[a-zA-Z/][^>]*>/);
    expect(parsed.file.content).toContain(
      "**AC** 13, **touch** 13, **flat-footed** 10 (+3 Dex)",
    );
  });

  it("parses a synthetic Pilot sphere fixture with deprecation callout and collision-safe talent IDs", () => {
    const fixture = [
      "title:Pilot",
      "[[module CSS]]",
      ".noselect { user-select: none; }",
      "[[/module]]",
      "[[tabview]]",
      "[[tab Author's Note]]",
      '[[div class="noselect"]]',
      '[[image https://example.com/cover.jpg link="https://www.drivethrurpg.com/product/123"]]',
      "**Arcforge Players Compendium**",
      "[[/div]]",
      "+ Author's Note",
      "Pilot was revised in Arcforge Players Compendium.",
      "[[/tab]]",
      "[[tab Spheres Left Behind]]",
      "[[toc]]",
      '[[div class="noselect"]]',
      "[[/div]]**Wiki Note:** First published in Spheres Left Behind.",
      "----",
      "Pilots excel with vehicles.",
      "++ ##993300|Adept Pilot##",
      "Drake companions^^LRW^^ cannot gain this.",
      "----",
      "+ ##993300|Pilot Packages##",
      "++ ##993300|Naval##",
      "Swim check swap.",
      "+ ##993300|Pilot Talents##",
      "++ ##993300|Cruise Control##",
      "Reduce piloting action cost.",
      "++ ##993300|Moving Target##",
      "Gain dodge bonus while driving.",
      "+ ##993300|Legendary Talents##",
      "++ ##993300|Autopilot##",
      "**Prerequisite:** cruise control",
      "Further reduce action cost.",
      "----",
      "++ ##993300|Conscript Specialization: Pilot##",
      "**Companion Vessel (Ex):** Gain a mech.",
      "----",
      "+ ##993300|Prodigy Integrated Techniques: Pilot##",
      "**Into the Fray (opener):** Mount a vessel.",
      "----",
      "+ ##993300|Sphere-Specific Drawbacks##",
      "++ ##993300|Cyborg Pilot##",
      "Restricted to integrated mechs.",
      "----",
      "+ ##993300|New Feats##",
      "++++ Supernatural Pilot Bond",
      "**Benefit:** Share powers of a psicrystalUP.",
      "[[/tab]]",
      "[[/tabview]]",
      "[[include som-template]]",
    ].join("\n");

    const parsed = parsePilotArchive(fixture);
    const byPath = new Map(parsed.files.map((f) => [f.relPath, f.content]));

    const sphere = byPath.get(
      "arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/pilot.md",
    );
    expect(sphere).toContain(
      "> **Author's Note (Deprecated Sphere):** Pilot was revised in Arcforge Players Compendium.",
    );
    expect(sphere).toContain(
      "**Wiki Note:** First published in Spheres Left Behind.",
    );
    expect(sphere).toContain("[Adept Pilot]");
    expect(sphere).toContain("### Cyborg Pilot");
    expect(sphere).toContain(
      "@might:class-trait:conscript-sphere-specialization-pilot",
    );
    expect(sphere).toContain(
      "@champions:class-trait:prodigy-integrated-techniques-pilot",
    );
    expect(sphere).not.toContain("drivethrurpg");

    expect(
      byPath.has(
        "arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/talents/cruise-control-pilot.md",
      ),
    ).toBe(true);
    expect(
      byPath.has(
        "arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/talents/moving-target-pilot.md",
      ),
    ).toBe(true);
    expect(
      byPath.get(
        "arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/talents/autopilot.md",
      ),
    ).toContain("[cruise control](@might:talent:cruise-control-pilot)");
    expect(
      byPath.get(
        "arcforge-campaign-setting-spheres-left-behind/might/feats/practitioner/supernatural-pilot-bond.md",
      ),
    ).toContain("psicrystalᵁᴾ");
  });

  it("rejects repeated Pilot talent headings with a duplicate planned output path error", () => {
    const duplicateFixture = [
      "title:Pilot",
      "[[tabview]]",
      "[[tab Author's Note]]",
      "+ Author's Note",
      "Pilot was revised.",
      "[[/tab]]",
      "[[tab Spheres Left Behind]]",
      "Intro text.",
      "++ ##993300|Adept Pilot##",
      "Base ability.",
      "+ ##993300|Pilot Packages##",
      "++ ##993300|Naval##",
      "Naval text.",
      "+ ##993300|Pilot Talents##",
      "++ ##993300|Assured Repair##",
      "First definition.",
      "++ ##993300|Assured Repair##",
      "Second colliding definition.",
      "+ ##993300|Legendary Talents##",
      "++ ##993300|Autopilot##",
      "Autopilot text.",
      "++ ##993300|Conscript Specialization: Pilot##",
      "Conscript text.",
      "+ ##993300|Prodigy Integrated Techniques: Pilot##",
      "Prodigy text.",
      "+ ##993300|Sphere-Specific Drawbacks##",
      "++ ##993300|Cyborg Pilot##",
      "Drawback text.",
      "+ ##993300|New Feats##",
      "++++ Supernatural Pilot Bond",
      "**Benefit:** Share powers of a psicrystalUP.",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");

    const parsed = parsePilotArchive(duplicateFixture);
    const errors = validatePlannedPlan({
      files: parsed.files,
      pilotStats: parsed.stats,
      buildStats: [],
    });
    expect(
      errors.some((msg) =>
        msg.includes(
          "Duplicate planned output path: arcforge-campaign-setting-spheres-left-behind/might/spheres/pilot/talents/assured-repair.md",
        ),
      ),
    ).toBe(true);
  });
});

describe.skipIf(!HAS_ARCHIVE)(
  "parse-pilot-and-builds real archive verification (V73)",
  () => {
    it("validates all 62 Pilot and Example Build files against the live archive", () => {
      const plan = planAllFiles(ARCHIVE_DIR);
      expect(validatePlannedPlan(plan)).toEqual([]);
      const expectedTotal =
        PILOT_EXPECTED_IDS.sphere.length +
        PILOT_EXPECTED_IDS.base.length +
        PILOT_EXPECTED_IDS.basic.length +
        PILOT_EXPECTED_IDS.advanced.length +
        PILOT_EXPECTED_IDS.classTraits.length +
        PILOT_EXPECTED_IDS.feats.length +
        EXAMPLE_BUILDS.length;
      expect(plan.files).toHaveLength(expectedTotal);
      expect(EXAMPLE_BUILDS).toHaveLength(22);
    });
  },
);
