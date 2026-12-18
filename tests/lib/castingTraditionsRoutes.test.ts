import { describe, expect, it } from "vitest";
import {
  boonDetailPath,
  buildDrawbackMetadata,
  buildTraditionDetailEntryLists,
  buildTraditionMetadata,
  drawbackCategoryLabel,
  drawbackDetailPath,
  drawbackTabAnchor,
  formatBoonCost,
  formatTraditionCam,
  traditionCategoryLabel,
  traditionDetailPath,
  traditionTabAnchor,
} from "../../sites/spheres/src/spheres/castingTraditions/routes";
import {
  BOON_PAIRING,
  buildEditionInfo,
  DRAWBACK_PAIRING,
  getEditionInfo,
  TRADITION_PAIRING,
} from "../../sites/spheres/src/spheres/lib/editionCounterparts";
import { getEntryUrl } from "../../sites/spheres/src/spheres/lib/entryDatabase";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  TraditionEntry,
} from "../../sites/spheres/src/spheres/types";

const books = new Map<string, BookMeta>([
  [
    "ultimate-spheres-of-power",
    {
      slug: "ultimate-spheres-of-power",
      title: "Ultimate Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-01-01",
      edition: "ultimate",
    },
  ],
  [
    "spheres-of-power",
    {
      slug: "spheres-of-power",
      title: "Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original",
    },
  ],
  [
    "diamond-polished-spheres-dark-sphere",
    {
      slug: "diamond-polished-spheres-dark-sphere",
      title: "Diamond-Polished Spheres: Dark Sphere",
      publisher: "Diamond Recreational Studios",
      publishedDate: "2024-01-01",
      edition: "polished",
    },
  ],
]);

describe("castingTraditions detail routes & metadata helpers", () => {
  it("builds canonical paths, tabs, and labels for drawbacks, boons, and traditions", () => {
    expect(drawbackDetailPath({ system: "power", id: "somatic-casting" })).toBe(
      "/power/casting-traditions/drawbacks/somatic-casting/",
    );
    expect(boonDetailPath({ system: "power", id: "easy-focus" })).toBe(
      "/power/casting-traditions/boons/easy-focus/",
    );
    expect(
      traditionDetailPath({ system: "power", id: "traditional-magic" }),
    ).toBe("/power/casting-traditions/traditions/traditional-magic/");

    expect(drawbackTabAnchor({ drawbackKind: "general" })).toBe(
      "general-drawbacks",
    );
    expect(drawbackTabAnchor({ drawbackKind: "sphere" })).toBe(
      "sphere-specific-drawbacks",
    );
    expect(drawbackTabAnchor({ drawbackKind: "dual-sphere" })).toBe(
      "sphere-specific-drawbacks",
    );
    expect(drawbackCategoryLabel({ drawbackKind: "general" })).toBe(
      "General Drawback",
    );
    expect(drawbackCategoryLabel({ drawbackKind: "sphere" })).toBe(
      "Sphere-Specific Drawback",
    );
    expect(drawbackCategoryLabel({ drawbackKind: "dual-sphere" })).toBe(
      "Dual-Sphere Drawback",
    );

    expect(traditionTabAnchor({ traditionKind: "standard" })).toBe(
      "standard-traditions",
    );
    expect(traditionTabAnchor({ traditionKind: "custom" })).toBe(
      "custom-traditions",
    );
    expect(traditionTabAnchor({ traditionKind: "card" })).toBe(
      "custom-traditions",
    );
    expect(traditionCategoryLabel({ traditionKind: "standard" })).toBe(
      "Standard Tradition",
    );
    expect(traditionCategoryLabel({ traditionKind: "variant" })).toBe(
      "Variant Tradition",
    );
  });

  it("formats boon cost, CAM, drawback metadata, and tradition metadata cleanly", () => {
    expect(formatBoonCost(1)).toBe("1 slot");
    expect(formatBoonCost(2)).toBe("2 slots");
    expect(formatTraditionCam({ mode: "fixed", abilities: ["int"] })).toBe(
      "INT",
    );
    expect(
      formatTraditionCam({ mode: "choose-one", abilities: ["int", "wis"] }),
    ).toBe("Choose: INT/WIS");

    expect(
      buildDrawbackMetadata({
        drawbackKind: "general",
        buyoff: "feat",
        repeat: { max: 2 },
      }),
    ).toEqual({
      Type: "General Drawback",
      Buyoff: "Feat",
      "Max Repeat": "2",
    });

    expect(
      buildTraditionMetadata(
        {
          magicType: "arcane",
          cam: { mode: "fixed", abilities: ["int"] },
        },
        true,
      ),
    ).toEqual({
      "Magic Type": "Arcane",
      "Casting Ability Modifier": "INT",
    });

    expect(
      buildTraditionDetailEntryLists(
        {
          drawbacks: [{ id: "somatic-casting" }],
          sphereDrawbacks: [{ id: "unknown-drawback" }],
          boons: [{ id: "easy-focus" }],
        },
        new Map([
          [
            "somatic-casting",
            {
              name: "Somatic Casting",
              href: "/power/casting-traditions/drawbacks/somatic-casting/",
            },
          ],
        ]),
        new Map([
          [
            "easy-focus",
            {
              name: "Easy Focus",
              href: "/power/casting-traditions/boons/easy-focus/",
            },
          ],
        ]),
      ),
    ).toEqual([
      {
        label: "Drawbacks",
        items: [
          {
            name: "Somatic Casting",
            href: "/power/casting-traditions/drawbacks/somatic-casting/",
          },
        ],
      },
      {
        label: "Sphere Drawbacks",
        items: [{ name: "unknown-drawback" }],
      },
      {
        label: "Boons",
        items: [
          {
            name: "Easy Focus",
            href: "/power/casting-traditions/boons/easy-focus/",
          },
        ],
      },
    ]);
  });

  it("pairs Power drawbacks (scoped by kind/sphere), boons, and traditions across editions", () => {
    const drawbacks: DrawbackEntry[] = [
      {
        type: "drawback",
        id: "shadow-cursed",
        system: "power",
        name: "Shadow Cursed",
        sourceBook: "diamond-polished-spheres-dark-sphere",
        tags: [],
        drawbackKind: "sphere",
        drawbackValue: 1,
        sphere: "dark",
      },
      {
        type: "drawback",
        id: "shadow-cursed-usop",
        canonicalId: "shadow-cursed",
        system: "power",
        name: "Shadow Cursed",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
        drawbackKind: "sphere",
        drawbackValue: 1,
        sphere: "dark-usop",
        canonicalSphere: "dark",
      },
      {
        type: "drawback",
        id: "shadow-cursed-general",
        canonicalId: "shadow-cursed",
        system: "power",
        name: "Shadow Cursed",
        sourceBook: "spheres-of-power",
        tags: [],
        drawbackKind: "general",
        drawbackValue: 1,
      },
      {
        type: "drawback",
        id: "twilight-bound",
        system: "power",
        name: "Twilight Bound",
        sourceBook: "diamond-polished-spheres-dark-sphere",
        tags: [],
        drawbackKind: "dual-sphere",
        drawbackValue: 1,
        spheres: ["light", "dark"],
      },
      {
        type: "drawback",
        id: "twilight-bound-usop",
        canonicalId: "twilight-bound",
        system: "power",
        name: "Twilight Bound",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
        drawbackKind: "dual-sphere",
        drawbackValue: 1,
        spheres: ["dark-usop", "light"],
      },
    ];
    const drawbackEditions = buildEditionInfo(
      drawbacks,
      books,
      DRAWBACK_PAIRING,
    );
    // Sphere drawbacks pair with each other across Polished/Ultimate, never with a general drawback
    expect(
      getEditionInfo(drawbackEditions, drawbacks[0])?.counterparts,
    ).toEqual([
      {
        edition: "ultimate",
        label: "Ultimate",
        href: "/power/casting-traditions/drawbacks/shadow-cursed-usop/",
      },
    ]);
    expect(
      getEditionInfo(drawbackEditions, drawbacks[2])?.counterparts,
    ).toEqual([]);
    // Dual-sphere drawbacks pair regardless of sphere ordering or edition suffix
    expect(
      getEditionInfo(drawbackEditions, drawbacks[3])?.counterparts,
    ).toEqual([
      {
        edition: "ultimate",
        label: "Ultimate",
        href: "/power/casting-traditions/drawbacks/twilight-bound-usop/",
      },
    ]);

    const boons: BoonEntry[] = [
      {
        type: "boon",
        id: "easy-focus",
        system: "power",
        name: "Easy Focus",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
        boonCost: 1,
      },
      {
        type: "boon",
        id: "easy-focus-sop",
        canonicalId: "easy-focus",
        system: "power",
        name: "Easy Focus",
        sourceBook: "spheres-of-power",
        tags: [],
        boonCost: 1,
      },
    ];
    const boonEditions = buildEditionInfo(boons, books, BOON_PAIRING);
    expect(getEditionInfo(boonEditions, boons[0])?.counterparts).toEqual([
      {
        edition: "original",
        label: "Original",
        href: "/power/casting-traditions/boons/easy-focus-sop/",
      },
    ]);

    const traditions: TraditionEntry[] = [
      {
        type: "tradition",
        id: "traditional-magic",
        system: "power",
        name: "Traditional Magic",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
        traditionKind: "standard",
        cam: { mode: "fixed", abilities: ["int"] },
        drawbacks: [],
        boons: [],
      },
      {
        type: "tradition",
        id: "traditional-magic-sop",
        canonicalId: "traditional-magic",
        system: "power",
        name: "Traditional Magic",
        sourceBook: "spheres-of-power",
        tags: [],
        traditionKind: "standard",
        cam: { mode: "fixed", abilities: ["int"] },
        drawbacks: [],
        boons: [],
      },
    ];
    const traditionEditions = buildEditionInfo(
      traditions,
      books,
      TRADITION_PAIRING,
    );
    expect(
      getEditionInfo(traditionEditions, traditions[0])?.counterparts,
    ).toEqual([
      {
        edition: "original",
        label: "Original",
        href: "/power/casting-traditions/traditions/traditional-magic-sop/",
      },
    ]);
  });

  it("resolves real @drawback, @boon, and @tradition URLs in entryDatabase", () => {
    expect(getEntryUrl("drawback", "somatic-casting", "/", "power")).toBe(
      "/power/casting-traditions/drawbacks/somatic-casting/",
    );
    expect(getEntryUrl("boon", "easy-focus", "/", "power")).toBe(
      "/power/casting-traditions/boons/easy-focus/",
    );
    expect(getEntryUrl("tradition", "traditional-magic", "/", "power")).toBe(
      "/power/casting-traditions/traditions/traditional-magic/",
    );
  });
});
