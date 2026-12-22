import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  archetypeFeaturesEndpointPath,
  buildCompatibleByArchetype,
  buildSwapFeaturePayload,
} from "../../packages/pf1e/src/lib/archetypeSwapFeatures";
import type { Pf1eArchetypeFeatureEntry } from "../../packages/pf1e/src/types";
import {
  hydrateBuilderStoreBodies,
  resolveEntrySnippet,
} from "../../packages/spheres/src/castingTraditions/builderCoreHelpers";
import {
  exportTraditionJson,
  exportTraditionMarkdown,
} from "../../packages/spheres/src/castingTraditions/export";

const readSrc = (relPath: string) =>
  readFileSync(new URL(`../../${relPath}`, import.meta.url), "utf8");

describe("ArchetypeSwapper JSON payload and lazy placeholder", () => {
  it("builds endpoint paths and resolves canonical compatibleWith partners", () => {
    expect(archetypeFeaturesEndpointPath("power", "shifter")).toBe(
      "/power/classes/shifter/archetype-features.json",
    );

    const compat = buildCompatibleByArchetype([
      {
        id: "champion-shifter-usop",
        canonicalId: "champion-shifter",
        compatibleWith: ["beastlord"],
      },
      {
        id: "beastlord-usop",
        canonicalId: "beastlord",
      },
    ]);
    expect(compat.get("champion-shifter-usop")).toEqual(["beastlord-usop"]);
  });

  it("serializes archetype features and ACFs into RenderedSwapFeature payloads", () => {
    const features: Pf1eArchetypeFeatureEntry[] = [
      {
        type: "archetype-feature",
        id: "night-terror-creature",
        name: "Creature of Night",
        system: "power",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
        archetypeId: "night-terror",
        level: 1,
        replaces: ["shifter-wild-empathy-ex"],
        alters: ["shifter-shapeshifter"],
      },
      {
        type: "archetype-feature",
        id: "shifter-acf-fey",
        name: "Fey Form",
        system: "power",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
        archetypeId: "shifter-alternate-class-features",
        isAlternateClassFeature: true,
        level: [1, 5],
        replaces: ["shifter-bestial-trait"],
      },
    ];

    const payload = buildSwapFeaturePayload(
      features,
      [{ id: "night-terror", compatibleWith: ["beastlord"] }],
      new Map([
        [
          "night-terror-creature",
          "/power/classes/shifter/night-terror/night-terror-creature/",
        ],
      ]),
      new Map([
        ["night-terror-creature", "<p>Shadow traits.</p>"],
        ["shifter-acf-fey", "<p>Fey traits.</p>"],
      ]),
    );

    expect(payload).toEqual([
      {
        featureId: "night-terror-creature",
        name: "Creature of Night",
        href: "/power/classes/shifter/night-terror/night-terror-creature/",
        archetypeId: "night-terror",
        level: 1,
        replaces: ["shifter-wild-empathy-ex"],
        alters: ["shifter-shapeshifter"],
        mutuallyExclusive: true,
        compatibleWith: ["beastlord"],
        classOverrides: {},
        html: "<p>Shadow traits.</p>",
      },
      {
        featureId: "shifter-acf-fey",
        name: "Fey Form",
        archetypeId: "shifter-acf-fey",
        level: [1, 5],
        replaces: ["shifter-bestial-trait"],
        alters: [],
        mutuallyExclusive: true,
        classOverrides: {},
        html: "<p>Fey traits.</p>",
      },
    ]);
  });

  it("renders a height-reserved SSR placeholder and lazy-imports the swapper client", () => {
    const swapper = readSrc(
      "packages/pf1e/src/components/ArchetypeSwapper.astro",
    );
    const classPage = readSrc(
      "sites/spheres/src/pages/[system]/classes/[class].astro",
    );
    const endpoint = readSrc(
      "sites/spheres/src/pages/[system]/classes/[class]/archetype-features.json.ts",
    );
    const tocNode = readSrc(
      "packages/core/src/components/ArticleTocNode.astro",
    );

    expect(swapper).toContain('id="archetype-select-placeholder"');
    expect(swapper).toContain("ts-placeholder-wrapper");
    expect(swapper).toContain("data-archetype-features-src={featuresSrc}");
    expect(swapper).toContain("import('../lib/archetypeSwapperClient')");
    expect(swapper).not.toContain("@spheres-wiki/core/lib/tomSelectInit");
    expect(classPage).toContain("archetypeFeaturesEndpointPath");
    expect(endpoint).toContain("buildSwapFeaturePayload");
    expect(tocNode).not.toContain("style={`--toc-depth");
  });
});

describe("Casting Traditions builder split hydration & export", () => {
  it("hydrates lazy bodyHtml into compact builder entries and derives plain text for exports", () => {
    const store = {
      drawbacks: [
        {
          id: "somatic-casting",
          name: "Somatic Casting",
          drawbackKind: "general",
          drawbackValue: 1,
          sourceBookTitle: "Ultimate Spheres of Power",
          tags: [],
          snippet: "You must gesture to cast.",
        },
      ],
      boons: [
        {
          id: "easy-focus",
          name: "Easy Focus",
          boonCost: 1,
          sourceBookTitle: "Ultimate Spheres of Power",
          tags: [],
          snippet: "Maintain concentration as a move action.",
        },
      ],
      traditions: [],
    };

    expect(resolveEntrySnippet(store.drawbacks[0])).toBe(
      "You must gesture to cast.",
    );

    hydrateBuilderStoreBodies(store, {
      drawbacks: {
        "somatic-casting":
          "<p>You must gesture &amp; move freely to cast spells.</p>",
      },
      boons: {
        "easy-focus": "<p>Maintain concentration as a move action.</p>",
      },
    });

    const selection = {
      name: "Split Test",
      cam: "wis" as const,
      drawbacks: [{ id: "somatic-casting" }],
      sphereDrawbacks: [],
      boons: [{ id: "easy-focus" }],
    };

    const md = exportTraditionMarkdown(selection, store as any, true);
    expect(md).toContain("You must gesture & move freely to cast spells.");
    expect(md).toContain("Maintain concentration as a move action.");

    const exported = JSON.parse(exportTraditionJson(selection, store as any));
    expect(exported.drawbacks[0].bodyHtml).toBe(
      "<p>You must gesture &amp; move freely to cast spells.</p>",
    );
    expect(exported.drawbacks[0].bodyPlain).toBe(
      "You must gesture & move freely to cast spells.",
    );
    expect(exported.boons[0].bodyPlain).toBe(
      "Maintain concentration as a move action.",
    );
  });
});
