// tests/lib/headerSearch.test.ts

import { registerSearchClientConfig } from "@spheres-wiki/core/contracts/searchRegistry";
import {
  detectEntryType,
  formatSubtitle,
  groupSearchResults,
  type HeaderSearchItem,
  renderResultsPanel,
  renderSearchErrorPanel,
  scoreSearchItem,
} from "@spheres-wiki/core/lib/headerSearchClient";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  getSphereSubtitle,
  SPHERES_SEARCH_CLIENT_CONFIG,
} from "@/spheres/searchConfig";

beforeAll(() => {
  registerSearchClientConfig(SPHERES_SEARCH_CLIENT_CONFIG);
});

describe("Header Search Client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("detects entry types correctly from meta or URLs", () => {
    expect(detectEntryType("type:sphere", "/power/alteration/")).toBe("sphere");
    expect(
      detectEntryType(
        "type:talent",
        "/power/alteration/sustaining-shapeshift/",
      ),
    ).toBe("talent");
    expect(detectEntryType("type:feat", "/feats/combat/extra-trait/")).toBe(
      "feat",
    );
    expect(detectEntryType("type:class", "/power/classes/shifter/")).toBe(
      "class",
    );
    expect(
      detectEntryType(
        "type:class-trait",
        "/power/classes/shifter/traits/bestial-rage/",
      ),
    ).toBe("class-trait");
    expect(
      detectEntryType(undefined, "/power/classes/shifter/traits/trait-id/"),
    ).toBe("class-trait");
    expect(
      detectEntryType(undefined, "/power/classes/shifter/archetype-id/"),
    ).toBe("archetype");
    expect(detectEntryType(undefined, "/power/classes/shifter/")).toBe("class");
    expect(detectEntryType(undefined, "/power/alteration/")).toBe("sphere");
    expect(
      detectEntryType(undefined, "/power/alteration/sustaining-shapeshift/"),
    ).toBe("talent");
  });

  it("formats subtitles according to the design specification", () => {
    const alterationSphere: HeaderSearchItem = {
      url: "/power/alteration/",
      title: "Alteration",
      type: "sphere",
      system: "Spheres of Power",
    };
    expect(formatSubtitle(alterationSphere)).toBe("Magic sphere");

    const sustainingShapeshift: HeaderSearchItem = {
      url: "/power/alteration/sustaining-shapeshift/",
      title: "Sustaining Shapeshift",
      type: "talent",
      sphere: "Alteration",
      system: "Spheres of Power",
    };
    expect(formatSubtitle(sustainingShapeshift)).toBe("Alteration · talent");

    const extraTrait: HeaderSearchItem = {
      url: "/power/alteration/extra-trait/",
      title: "Extra Trait",
      type: "feat",
      sphere: "Alteration",
      system: "Spheres of Power",
    };
    expect(formatSubtitle(extraTrait)).toBe("Alteration · feat");

    const shifterClass: HeaderSearchItem = {
      url: "/power/classes/shifter/",
      title: "Shifter",
      type: "class",
      system: "Spheres of Power",
      subtitle: "Alteration specialist",
    };
    expect(formatSubtitle(shifterClass)).toBe("Class · Alteration specialist");
  });

  it("derives sphere subtitles across systems and detects URLs relative to BASE_URL", () => {
    expect(getSphereSubtitle("Spheres of Power")).toBe("Magic sphere");
    expect(getSphereSubtitle("Spheres of Might")).toBe("Combat sphere");
    expect(getSphereSubtitle("Spheres of Guile")).toBe("Skill sphere");
    expect(getSphereSubtitle("Champions of the Spheres")).toBe(
      "Champion sphere",
    );
    expect(getSphereSubtitle("Unknown")).toBe("Sphere");

    vi.stubEnv("BASE_URL", "/");
    expect(detectEntryType(undefined, "/might/athletics/")).toBe("sphere");
    expect(detectEntryType(undefined, "/might/athletics/leap/")).toBe("talent");
    expect(detectEntryType(undefined, "/power/classes/shifter/")).toBe("class");
    expect(
      detectEntryType(undefined, "/power/classes/shifter/apex-shifter/"),
    ).toBe("archetype");
    expect(
      formatSubtitle({
        url: "/guile/bluster/quick-quip/",
        title: "Quick Quip",
        type: "talent",
      }),
    ).toBe("Bluster · talent");

    vi.stubEnv("BASE_URL", "/preview/");
    expect(detectEntryType(undefined, "/preview/might/athletics/")).toBe(
      "sphere",
    );
    expect(
      formatSubtitle({
        url: "/preview/guile/bluster/quick-quip/",
        title: "Quick Quip",
        type: "talent",
      }),
    ).toBe("Bluster · talent");
  });

  it("groups search results into categories with configured limits", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "/power/alteration/",
        title: "Alteration",
        type: "sphere",
        system: "Spheres of Power",
      },
      {
        url: "/power/alteration/sustaining-shapeshift/",
        title: "Sustaining Shapeshift",
        type: "talent",
        sphere: "Alteration",
      },
      {
        url: "/power/alteration/alteration-mastery/",
        title: "Alteration Mastery",
        type: "talent",
        sphere: "Alteration",
      },
      {
        url: "/power/feats/extra-trait/",
        title: "Extra Trait",
        type: "feat",
        sphere: "Alteration",
      },
      {
        url: "/power/classes/shifter/",
        title: "Shifter",
        type: "class",
        system: "Spheres of Power",
        subtitle: "Alteration specialist",
      },
    ];

    const groups = groupSearchResults(items);
    expect(groups.get("sphere")?.length).toBe(1);
    expect(groups.get("talent")?.length).toBe(2);
    expect(groups.get("feat")?.length).toBe(1);
    expect(groups.get("class")?.length).toBe(1);
  });

  it("scores and ranks items with priority for spheres, title prefixes, and sphere associations", () => {
    const alterationSphere: HeaderSearchItem = {
      url: "/power/alteration/",
      title: "Alteration",
      type: "sphere",
    };
    const alterTalent: HeaderSearchItem = {
      url: "/power/creation/alter/",
      title: "Alter",
      type: "talent",
      sphere: "Creation",
    };
    const sustainingShapeshift: HeaderSearchItem = {
      url: "/power/alteration/sustaining-shapeshift/",
      title: "Sustaining Shapeshift",
      type: "talent",
      sphere: "Alteration",
    };
    const randomItem: HeaderSearchItem = {
      url: "/power/destruction/fire/",
      title: "Fire Blast",
      type: "talent",
    };

    expect(scoreSearchItem(alterationSphere, "alter")).toBeGreaterThan(
      scoreSearchItem(sustainingShapeshift, "alter"),
    );
    expect(scoreSearchItem(alterTalent, "alter")).toBeGreaterThan(
      scoreSearchItem(randomItem, "alter"),
    );
    expect(scoreSearchItem(randomItem, "alter")).toBe(0);

    const items: HeaderSearchItem[] = [
      randomItem,
      alterTalent,
      alterationSphere,
      sustainingShapeshift,
    ];
    const grouped = groupSearchResults(items, "alter");
    expect(grouped.get("sphere")?.[0].title).toBe("Alteration");
    expect(grouped.get("talent")?.[0].title).toBe("Alter");
  });

  it("renders the results panel HTML matching the design structure", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "/power/alteration/",
        title: "Alteration",
        type: "sphere",
        system: "Spheres of Power",
        icon: "alteration",
      },
      {
        url: "/power/alteration/sustaining-shapeshift/",
        title: "Sustaining Shapeshift",
        type: "talent",
        sphere: "Alteration",
      },
      {
        url: "/power/feats/extra-trait/",
        title: "Extra Trait",
        type: "feat",
        sphere: "Alteration",
      },
      {
        url: "/power/classes/shifter/",
        title: "Shifter",
        type: "class",
        system: "Spheres of Power",
        subtitle: "Alteration specialist",
      },
    ];

    const groups = groupSearchResults(items);
    const { html, totalRendered } = renderResultsPanel(
      groups,
      { shifter: "/img/shifter.png" },
      "alter",
      0,
      {
        alteration:
          '<img data-sphere-image src="/_astro/alteration.webp" width="180" height="180" loading="lazy" alt="">',
      },
    );

    expect(totalRendered).toBe(4);
    expect(html).toContain("SPHERES");
    expect(html).toContain("TALENTS");
    expect(html).toContain("FEATS");
    expect(html).toContain("CLASSES");
    expect(html).toContain("Alteration");
    expect(html).toContain("Magic sphere");
    expect(html).not.toContain("66 talents");
    expect(html).toContain("Sustaining Shapeshift");
    expect(html).toContain("Alteration · talent");
    expect(html).toContain("Extra Trait");
    expect(html).toContain("Alteration · feat");
    expect(html).toContain("Shifter");
    expect(html).toContain("Class · Alteration specialist");
    expect(html).toContain('src="/img/shifter.png"');
    expect(html).toContain('src="/_astro/alteration.webp"');
    expect(html).not.toContain("#si-alteration");
    expect(html).toContain("↑ ↓ navigate");
    expect(html).toContain("↵ open");
    expect(html).toContain("esc close");
    expect(html).toContain("/ to focus");
  });

  it("renders si-system-* icons at 32x32 without a hardcoded viewBox", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "/power/feats/extra-spell-points/",
        title: "Extra Spell Points",
        type: "feat",
        system: "Spheres of Power",
      },
      {
        url: "/might/magic-items/weapon/striker-blade/",
        title: "Striker Blade",
        type: "magic-item",
        system: "Spheres of Might",
      },
      {
        url: "/guile/classes/envoy/master-spy/",
        title: "Master Spy",
        type: "archetype",
        system: "Spheres of Guile",
      },
      {
        url: "/champions/classes/troubadour/",
        title: "Troubadour",
        type: "class",
        system: "Champions of the Spheres",
      },
      {
        url: "/about/",
        title: "About Spheres Wiki",
        type: "article",
      },
    ];

    const { html, totalRendered } = renderResultsPanel(
      groupSearchResults(items),
      {},
      "test",
    );

    expect(totalRendered).toBe(5);
    expect(html).not.toContain('viewBox="-1 -1 18 18"');
    for (const logo of [
      "system-power",
      "system-might",
      "system-guile",
      "system-champions",
      "system-wiki",
    ]) {
      expect(html).toContain(
        `<svg class="search-panel-sphere-icon" width="32" height="32" aria-hidden="true"><use href="#si-${logo}"/></svg>`,
      );
    }
  });
});

describe("Header Search Client: magic items", () => {
  const coin: HeaderSearchItem = {
    url: "/power/magic-items/charm/lucky-coin/",
    title: "Lucky Coin",
    type: "magic-item",
    system: "Spheres of Power",
    subtitle: "Charm",
  };

  it("detects the type from a magic item URL", () => {
    expect(detectEntryType(undefined, coin.url)).toBe("magic-item");
  });

  it("shows the category and system as the subtitle", () => {
    expect(formatSubtitle(coin)).toBe("Charm · Spheres of Power");
    expect(formatSubtitle({ ...coin, system: undefined })).toBe("Charm");
    expect(formatSubtitle({ ...coin, subtitle: undefined })).toBe(
      "Spheres of Power · Magic Item",
    );
    expect(
      formatSubtitle({ ...coin, subtitle: undefined, system: undefined }),
    ).toBe("Magic Item");
  });

  it("groups under MAGIC ITEMS and never reads the route as a sphere", () => {
    const { html } = renderResultsPanel(
      groupSearchResults([coin]),
      {},
      "coin",
      1,
      { "magic-items": '<img data-sphere-image alt="not-a-sphere">' },
    );
    expect(html).toContain("MAGIC ITEMS");
    expect(html).not.toContain("not-a-sphere");
  });

  it("formats tier badges cleanly and wraps footer hints for narrow panels", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "/power/alteration/shapeshift/",
        title: "Shapeshift",
        type: "talent",
        sphere: "Alteration",
        tier: "base",
      },
      {
        url: "/power/alteration/size-change/",
        title: "Size Change",
        type: "talent",
        sphere: "Alteration",
        tier: "basic",
      },
      {
        url: "/power/alteration/permanent-transformation/",
        title: "Permanent Transformation",
        type: "feat",
        sphere: "Alteration",
        tier: "advanced",
      },
    ];

    const { html } = renderResultsPanel(
      groupSearchResults(items),
      {},
      "shape",
      5,
    );
    expect(html).toContain('<span class="search-badge">Base Ability</span>');
    expect(html).toContain('<span class="search-badge">Basic</span>');
    expect(html).toContain('<span class="search-badge">Advanced</span>');
    expect(html).toContain("flex-wrap:wrap");
  });

  it("prefixes the See all results link with BASE_URL and a slash separator", () => {
    vi.stubEnv("BASE_URL", "/spheres-wiki/");
    const items: HeaderSearchItem[] = [
      {
        url: "/spheres-wiki/power/alteration/",
        title: "Alteration",
        type: "sphere",
      },
    ];

    const { html } = renderResultsPanel(
      groupSearchResults(items),
      {},
      "alter shape",
      12,
    );
    expect(html).toContain('href="/spheres-wiki/search/?q=alter%20shape"');
    expect(html).not.toContain("spheres-wikisearch");
  });

  it("prefixes option IDs uniquely per panel and renders search error panels distinctly", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "/power/alteration/",
        title: "Alteration",
        type: "sphere",
      },
    ];
    const { html } = renderResultsPanel(
      groupSearchResults(items),
      {},
      "alter",
      0,
      {},
      "hero-search-results",
    );
    expect(html).toContain('id="hero-search-results-option-0"');
    expect(html).toContain('role="group"');

    const errorHtml = renderSearchErrorPanel("alter <bad>");
    expect(errorHtml).toContain("Search index unavailable");
    expect(errorHtml).toContain("alter &lt;bad&gt;");
    expect(errorHtml).not.toContain("No results found");
  });

  it("groups manifest-only kinds (drawback, boon, tradition) into own groups and preserves subtitles", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "/power/casting-traditions/drawbacks/wild-magic/",
        title: "Wild Magic",
        type: "drawback",
        system: "Spheres of Power",
        subtitle: "General Drawback",
      },
      {
        url: "/power/casting-traditions/boons/easy-focus/",
        title: "Easy Focus",
        type: "boon",
        system: "Spheres of Power",
        subtitle: "Magic Boon",
      },
      {
        url: "/power/casting-traditions/traditions/druidic/",
        title: "Druidic",
        type: "tradition",
        system: "Spheres of Power",
        subtitle: "Sample Tradition",
      },
    ];

    const groups = groupSearchResults(items, "a");
    expect(groups.get("drawback")).toHaveLength(1);
    expect(groups.get("boon")).toHaveLength(1);
    expect(groups.get("tradition")).toHaveLength(1);
    expect(groups.get("other")).toHaveLength(0);

    expect(formatSubtitle(items[0])).toBe(
      "General Drawback · Spheres of Power",
    );
    expect(formatSubtitle(items[1])).toBe("Magic Boon · Spheres of Power");
    expect(formatSubtitle(items[2])).toBe(
      "Sample Tradition · Spheres of Power",
    );
    expect(
      formatSubtitle({
        url: "/power/casting-traditions/boons/no-sub/",
        title: "No Sub",
        type: "boon",
        system: "Spheres of Power",
      }),
    ).toBe("Spheres of Power · Boon");

    const { html } = renderResultsPanel(groups, {}, "a");
    expect(html).toContain("DRAWBACKS");
    expect(html).toContain("BOONS");
    expect(html).toContain("TRADITIONS");
    expect(html).not.toContain(">OTHER<");
  });

  it("guards prototype-key lookups and sanitizes unsafe URLs in result panels", () => {
    const items: HeaderSearchItem[] = [
      {
        url: "javascript:alert(1)",
        title: "Unsafe Link",
        type: "class",
        system: "constructor",
        tier: "toString",
      },
      {
        url: "/power/classes/constructor/",
        title: "Proto Class",
        type: "class",
      },
    ];
    const { html } = renderResultsPanel(
      groupSearchResults(items),
      { bad: "javascript:alert(2)" },
      "test",
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("function Object");
    expect(html).not.toContain("function toString");
    expect(html).toContain('href="#"');
  });
});
