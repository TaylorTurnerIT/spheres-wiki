import { describe, expect, it } from "vitest";
import {
  sphereScopeKey,
  verifyBaseAbilityMarkers,
} from "../../scripts/check-base-abilities.mjs";

describe("check-base-abilities multi-edition verification", () => {
  it("verifies Ultimate and Original spheres independently without key collision", () => {
    const sphereBodies = new Map([
      [
        sphereScopeKey("ultimate", "power", "alteration"),
        {
          body: "Ultimate intro\n\n[Shapeshift]\n",
          filePath:
            "ultimate-spheres-of-power/power/spheres/alteration/alteration.md",
        },
      ],
      [
        sphereScopeKey("original", "power", "alteration"),
        {
          body: "Original intro\n\n[Shapeshift]\n",
          filePath: "spheres-of-power/power/spheres/alteration/alteration.md",
        },
      ],
    ]);

    const baseTalents = [
      {
        id: "shapeshift",
        name: "Shapeshift",
        sphere: "alteration",
        system: "power",
        edition: "ultimate",
        filePath:
          "ultimate-spheres-of-power/power/spheres/alteration/talents/shapeshift.md",
      },
      {
        id: "shapeshift",
        name: "Shapeshift",
        sphere: "alteration",
        system: "power",
        edition: "original",
        filePath:
          "spheres-of-power/power/spheres/alteration/talents/shapeshift.md",
      },
    ];

    expect(verifyBaseAbilityMarkers(sphereBodies, baseTalents)).toEqual([]);
  });

  it("reports a missing marker in Original even when Ultimate has that marker", () => {
    const sphereBodies = new Map([
      [
        sphereScopeKey("ultimate", "power", "death"),
        {
          body: "[Ghost Strike]\n\n[Reanimate]\n",
          filePath: "ultimate-spheres-of-power/power/spheres/death/death.md",
        },
      ],
      [
        sphereScopeKey("original", "power", "death"),
        {
          body: "[Ghost Strike]\n",
          filePath: "spheres-of-power/power/spheres/death/death.md",
        },
      ],
    ]);

    const baseTalents = [
      {
        id: "reanimate",
        name: "Reanimate",
        sphere: "death",
        system: "power",
        edition: "ultimate",
        filePath:
          "ultimate-spheres-of-power/power/spheres/death/talents/reanimate.md",
      },
      {
        id: "reanimate",
        name: "Reanimate",
        sphere: "death",
        system: "power",
        edition: "original",
        filePath: "spheres-of-power/power/spheres/death/talents/reanimate.md",
      },
    ];

    const errors = verifyBaseAbilityMarkers(sphereBodies, baseTalents);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("spheres-of-power/power/spheres/death");
    expect(errors[0]).toContain("[Reanimate]");
  });

  it("reports when an Original sphere body is missing instead of falling back to Ultimate", () => {
    const sphereBodies = new Map([
      [
        sphereScopeKey("ultimate", "power", "dark"),
        {
          body: "[Darkness]\n",
          filePath: "ultimate-spheres-of-power/power/spheres/dark/dark.md",
        },
      ],
    ]);

    const baseTalents = [
      {
        id: "darkness",
        name: "Darkness",
        sphere: "dark",
        system: "power",
        edition: "original",
        filePath: "spheres-of-power/power/spheres/dark/talents/darkness.md",
      },
    ];

    const errors = verifyBaseAbilityMarkers(sphereBodies, baseTalents);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("power/original");
  });
});
