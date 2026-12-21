// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import {
  extractCardCopyText,
  initializeSpherePage,
  matchesSphereCard,
  readStateFromUrl,
  teardownSpherePage,
} from "@spheres-wiki/core/lib/catalogHubClient";
import { attachGlobalSearchShortcut } from "@spheres-wiki/core/lib/quickSearch";
import { collectDualSpheresCore } from "@spheres-wiki/spheres/lib/sphereCatalog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spheresEntryPolicy } from "../../sites/spheres/src/spheres/entryPolicy";
import {
  advancedTierLabel,
  buildRenderedSphereDrawbacks,
  buildRenderedSphereSections,
  buildSphereFilterFacets,
  buildSphereMetaDescription,
  collectDualSpheres,
  collectSphereArchetypes,
  collectSphereArchetypesFromIndex,
  collectSphereDrawbacks,
  collectSphereDrawbacksFromIndex,
  createSphereArchetypeIndex,
  createSphereDrawbackIndex,
  isCompatiblePowerEdition,
} from "../../sites/spheres/src/spheres/lib/spherePage";
import type {
  ArchetypeEntry,
  BookMeta,
  ClassEntry,
  DrawbackEntry,
  FeatEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "../../sites/spheres/src/spheres/types";
import { readLayeredCss } from "./readLayeredCss";

const books = new Map<string, BookMeta>([
  [
    "ultimate-spheres-of-power",
    {
      slug: "ultimate-spheres-of-power",
      title: "Ultimate Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-01-01",
    },
  ],
  [
    "alienists-handbook",
    {
      slug: "alienists-handbook",
      title: "The Alienist's Handbook",
      publisher: "Drop Dead Studios",
      publishedDate: "2021-01-01",
    },
  ],
]);

const tags = new Map<string, TagEntry>([
  [
    "talent",
    {
      type: "tag",
      id: "talent",
      label: "Talent",
      priority: 1,
      description: "A talent.",
      sourceBook: "__built-in__",
    },
  ],
  [
    "basic",
    {
      type: "tag",
      id: "basic",
      label: "Basic",
      priority: 2,
      description: "A basic talent.",
      sourceBook: "__built-in__",
    },
  ],
  [
    "advanced",
    {
      type: "tag",
      id: "advanced",
      label: "Advanced",
      priority: 3,
      description: "An advanced talent.",
      sourceBook: "__built-in__",
    },
  ],
  [
    "body",
    {
      type: "tag",
      id: "body",
      label: "Body",
      priority: 10,
      description: "A body talent.",
      sourceBook: "ultimate-spheres-of-power",
    },
  ],
  [
    "transformation",
    {
      type: "tag",
      id: "transformation",
      label: "Transformation",
      priority: 11,
      description: "A transformation talent.",
      sourceBook: "ultimate-spheres-of-power",
    },
  ],
  [
    "dual-sphere",
    {
      type: "tag",
      id: "dual-sphere",
      label: "Dual Sphere",
      priority: 12,
      description: "A dual sphere entry.",
      sourceBook: "__built-in__",
    },
  ],
  [
    "has-prerequisites",
    {
      type: "tag",
      id: "has-prerequisites",
      label: "Has Prerequisites",
      priority: -6,
      description: "This entry lists prerequisites.",
      sourceBook: "__built-in__",
    },
  ],
  [
    "sphere-specific-drawback",
    {
      type: "tag",
      id: "sphere-specific-drawback",
      label: "Sphere-Specific Drawback",
      priority: -10,
      description: "A sphere-specific casting drawback.",
      sourceBook: "__built-in__",
    },
  ],
]);

const alterationSphere: SphereEntry = {
  type: "sphere",
  id: "alteration",
  system: "power",
  name: "Alteration",
  icon: "alteration",
  sourceBook: "ultimate-spheres-of-power",
  tags: [],
};

const destructionSphere: SphereEntry = {
  type: "sphere",
  id: "destruction",
  system: "power",
  name: "Destruction",
  icon: "destruction",
  sourceBook: "ultimate-spheres-of-power",
  tags: [],
};

describe("spherePage data helpers", () => {
  it("returns system-appropriate advanced tier labels", () => {
    expect(advancedTierLabel("power")).toBe("Advanced");
    expect(advancedTierLabel("might")).toBe("Legendary");
    expect(advancedTierLabel("guile")).toBe("Exceptional");
  });

  it("formats per-page meta descriptions without arbitrary inventory counts", () => {
    expect(
      buildSphereMetaDescription(
        "Alteration",
        "Spheres of Power",
        "Change physical makeup of creatures",
      ),
    ).toBe(
      "Change physical makeup of creatures. Alteration sphere reference for Spheres of Power.",
    );

    expect(
      buildSphereMetaDescription("Athletics", "Spheres of Might", undefined),
    ).toBe(
      "Athletics sphere overview, talents, and feats for Spheres of Might on Spheres Wiki.",
    );
  });

  it("builds tier, tag, and book facets with primary source book first", () => {
    const talents: TalentEntry[] = [
      {
        type: "talent",
        id: "aberrant-body",
        sphere: "alteration",
        system: "power",
        tier: "basic",
        name: "Aberrant Body",
        sourceBook: "alienists-handbook",
        tags: ["body"],
      },
      {
        type: "talent",
        id: "dragon-transformation",
        sphere: "alteration",
        system: "power",
        tier: "basic",
        name: "Dragon Transformation",
        sourceBook: "ultimate-spheres-of-power",
        tags: ["transformation"],
      },
      {
        type: "talent",
        id: "permanent-transformation",
        sphere: "alteration",
        system: "power",
        tier: "advanced",
        name: "Permanent Transformation",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
    ];
    const feats: FeatEntry[] = [
      {
        type: "feat",
        id: "explosive-shape",
        system: "power",
        sphere: "alteration",
        dualSphere: "destruction",
        name: "Explosive Shape",
        sourceBook: "alienists-handbook",
        tags: [],
      },
    ];

    const { facets, entryFilterTags } = buildSphereFilterFacets(
      "power",
      alterationSphere,
      talents,
      feats,
      tags,
      books,
    );

    expect(facets.tierOptions).toEqual([
      { value: "all", label: "All" },
      { value: "basic", label: "Basic" },
      { value: "advanced", label: "Advanced" },
      { value: "feat", label: "Feats" },
    ]);
    expect(facets.bookOptions[0]).toEqual({
      value: "ultimate-spheres-of-power",
      label: "Ultimate Spheres of Power",
    });
    expect(facets.tagOptions.map((t) => t.value)).toEqual([
      "body",
      "dual-sphere",
      "transformation",
    ]);
    expect(entryFilterTags.get("talent:aberrant-body")).toEqual(["body"]);
    expect(entryFilterTags.get("feat:explosive-shape")).toContain(
      "dual-sphere",
    );
  });

  it("collects dual-spheres and Power sphere drawbacks cleanly", () => {
    const sphereMap = new Map<string, SphereEntry>([
      ["power:alteration", alterationSphere],
      ["power:destruction", destructionSphere],
    ]);
    const feats: FeatEntry[] = [
      {
        type: "feat",
        id: "blast-shift",
        system: "power",
        sphere: "alteration",
        dualSphere: "destruction",
        name: "Blast Shift",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "feat",
        id: "any-shift",
        system: "power",
        sphere: "alteration",
        dualSphere: "any",
        name: "Any Shift",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
    ];
    expect(collectDualSpheres([], feats, sphereMap, alterationSphere)).toEqual([
      {
        id: "destruction",
        name: "Destruction",
        icon: "destruction",
        entries: [
          { id: "blast-shift", name: "Blast Shift", href: "#blast-shift" },
        ],
      },
    ]);

    const drawbacks = new Map<string, DrawbackEntry>([
      [
        "power:lycanthropic",
        {
          type: "drawback",
          id: "lycanthropic",
          system: "power",
          name: "Lycanthropic",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
          drawbackKind: "sphere",
          drawbackValue: 1,
          sphere: "alteration",
        },
      ],
      [
        "power:general-one",
        {
          type: "drawback",
          id: "general-one",
          system: "power",
          name: "General One",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
          drawbackKind: "general",
          drawbackValue: 1,
        },
      ],
      [
        "power:dual-one",
        {
          type: "drawback",
          id: "dual-one",
          system: "power",
          name: "Alpha Dual",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
          drawbackKind: "dual-sphere",
          drawbackValue: 1,
          spheres: ["alteration", "destruction"],
        },
      ],
    ]);

    const collected = collectSphereDrawbacks(drawbacks, "power", "alteration");
    expect(collected.map((d) => ({ id: d.id, name: d.name }))).toEqual([
      { id: "dual-one", name: "Alpha Dual" },
      { id: "lycanthropic", name: "Lycanthropic" },
    ]);
    expect(collectSphereDrawbacks(drawbacks, "might", "alteration")).toEqual(
      [],
    );

    const renderedDrawbacks = buildRenderedSphereDrawbacks(
      collected,
      new Map([
        ["dual-one", "DUAL_CONTENT"],
        ["lycanthropic", "LYCAN_CONTENT"],
      ]),
      books,
      tags,
      new Map([
        ["dual-one", "You cannot use this sphere on allies. Second sentence."],
        ["lycanthropic", "You may only shapeshift yourself."],
      ]),
    );
    expect(renderedDrawbacks[0]).toMatchObject({
      id: "dual-one",
      anchorId: "drawback-dual-one",
      name: "Alpha Dual",
      sourceBookTitle: "Ultimate Spheres of Power",
      Content: "DUAL_CONTENT",
      summary: "You cannot use this sphere on allies.",
    });
    expect(renderedDrawbacks[0].tagIds).toEqual([
      "sphere-specific-drawback",
      "dual-sphere",
    ]);
    expect(renderedDrawbacks[1].tagIds).toEqual(["sphere-specific-drawback"]);
    expect(renderedDrawbacks[0].href).toContain(
      "/power/casting-traditions/drawbacks/dual-one/",
    );
  });

  it("isolates collectDualSpheres and collectSphereDrawbacks by Power edition", () => {
    const editionBooks = new Map<string, BookMeta>([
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
        "shared-3pp",
        {
          slug: "shared-3pp",
          title: "Shared 3PP Supplement",
          publisher: "Third Party",
          publishedDate: "2019-01-01",
        },
      ],
    ]);

    const origAlteration: SphereEntry = {
      type: "sphere",
      id: "alteration-sop",
      canonicalId: "alteration",
      system: "power",
      name: "Alteration",
      icon: "alteration",
      sourceBook: "spheres-of-power",
      tags: [],
    };
    const origDeath: SphereEntry = {
      type: "sphere",
      id: "death-sop",
      canonicalId: "death",
      system: "power",
      name: "Death",
      icon: "death",
      sourceBook: "spheres-of-power",
      tags: [],
    };
    const sphereMap = new Map<string, SphereEntry>([
      ["power:alteration", alterationSphere],
      ["power:destruction", destructionSphere],
      ["power:alteration-sop", origAlteration],
      ["power:death-sop", origDeath],
    ]);

    const feats: FeatEntry[] = [
      {
        type: "feat",
        id: "orig-grave-shift",
        system: "power",
        sphere: "alteration-sop",
        dualSphere: "death-sop",
        name: "Grave Shift",
        sourceBook: "spheres-of-power",
        tags: [],
      },
      {
        type: "feat",
        id: "orig-unported-partner",
        system: "power",
        sphere: "alteration-sop",
        dualSphere: "destruction",
        name: "Blast Shift (Old)",
        sourceBook: "spheres-of-power",
        tags: [],
      },
      {
        type: "feat",
        id: "ult-blast-shift",
        system: "power",
        sphere: "alteration",
        dualSphere: "destruction",
        name: "Blast Shift",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "feat",
        id: "ult-cross-leak",
        system: "power",
        sphere: "alteration-sop",
        dualSphere: "death-sop",
        name: "Ultimate Leak",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
    ];

    expect(
      collectDualSpheres([], feats, sphereMap, origAlteration, editionBooks),
    ).toEqual([
      {
        id: "death-sop",
        name: "Death",
        icon: "death",
        provenance: "pub:drop-dead-studios edition:original",
        entries: [
          {
            id: "orig-grave-shift",
            name: "Grave Shift",
            href: "#orig-grave-shift",
            provenance: "pub:drop-dead-studios edition:original",
          },
        ],
      },
    ]);

    expect(
      collectDualSpheres([], feats, sphereMap, alterationSphere, editionBooks),
    ).toEqual([
      {
        id: "destruction",
        name: "Destruction",
        icon: "destruction",
        provenance: "pub:drop-dead-studios edition:ultimate",
        entries: [
          {
            id: "ult-blast-shift",
            name: "Blast Shift",
            href: "#ult-blast-shift",
            provenance: "pub:drop-dead-studios edition:ultimate",
          },
        ],
      },
    ]);

    // Attaches superseded:polished on replaced partner spheres/entries so Polished hides them cleanly.
    const darkPolished: SphereEntry = {
      type: "sphere",
      id: "dark",
      system: "power",
      name: "Dark",
      icon: "dark",
      sourceBook: "diamond-polished-spheres-dark-sphere",
      tags: [],
    };
    const darkUsop: SphereEntry = {
      type: "sphere",
      id: "dark-usop",
      canonicalId: "dark",
      system: "power",
      name: "Dark",
      icon: "dark",
      sourceBook: "ultimate-spheres-of-power",
      tags: [],
    };
    const darkBooks = new Map<string, BookMeta>([
      ...editionBooks,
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
    const dualWithDark = collectDualSpheres(
      [],
      [
        {
          type: "feat",
          id: "polished-blast",
          system: "power",
          sphere: "destruction",
          dualSphere: "dark",
          name: "Polished Blast",
          sourceBook: "diamond-polished-spheres-dark-sphere",
          tags: [],
        },
        {
          type: "feat",
          id: "usop-blast",
          system: "power",
          sphere: "destruction",
          dualSphere: "dark-usop",
          name: "USoP Blast",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
        },
      ],
      new Map([
        ...sphereMap,
        ["power:dark", darkPolished],
        ["power:dark-usop", darkUsop],
      ]),
      sphereMap.get("power:destruction") as SphereEntry,
      darkBooks,
      {
        sphereIds: new Set(["dark-usop"]),
        featKeys: new Set(["power:usop-blast"]),
      },
    );
    expect(dualWithDark).toEqual([
      {
        id: "dark",
        name: "Dark",
        icon: "dark",
        provenance: "pub:diamond-recreational-studios edition:polished",
        entries: [
          {
            id: "polished-blast",
            name: "Polished Blast",
            href: "#polished-blast",
            provenance: "pub:diamond-recreational-studios edition:polished",
          },
        ],
      },
      {
        id: "dark-usop",
        name: "Dark",
        icon: "dark",
        provenance:
          "pub:drop-dead-studios edition:ultimate superseded:polished",
        entries: [
          {
            id: "usop-blast",
            name: "USoP Blast",
            href: "#usop-blast",
            provenance:
              "pub:drop-dead-studios edition:ultimate superseded:polished",
          },
        ],
      },
    ]);

    const drawbacks = new Map<string, DrawbackEntry>([
      [
        "power:lycanthropic-ult",
        {
          type: "drawback",
          id: "lycanthropic-ult",
          system: "power",
          name: "Lycanthropic (Ultimate)",
          sourceBook: "ultimate-spheres-of-power",
          tags: [],
          drawbackKind: "sphere",
          drawbackValue: 1,
          sphere: "alteration-sop",
        },
      ],
      [
        "power:lycanthropic-orig",
        {
          type: "drawback",
          id: "lycanthropic-orig",
          system: "power",
          name: "Lycanthropic (Original)",
          sourceBook: "spheres-of-power",
          tags: [],
          drawbackKind: "sphere",
          drawbackValue: 1,
          sphere: "alteration-sop",
        },
      ],
      [
        "power:shared-drawback",
        {
          type: "drawback",
          id: "shared-drawback",
          system: "power",
          name: "Shared Drawback",
          sourceBook: "shared-3pp",
          tags: [],
          drawbackKind: "sphere",
          drawbackValue: 1,
          sphere: "alteration-sop",
        },
      ],
    ]);

    expect(
      collectSphereDrawbacks(
        drawbacks,
        "power",
        "alteration-sop",
        "original",
        editionBooks,
      ).map((d) => d.id),
    ).toEqual(["lycanthropic-orig", "shared-drawback"]);

    expect(
      collectSphereDrawbacks(
        drawbacks,
        "power",
        "alteration-sop",
        "ultimate",
        editionBooks,
      ).map((d) => d.id),
    ).toEqual(["lycanthropic-ult", "shared-drawback"]);

    const { facets } = buildSphereFilterFacets(
      "power",
      origAlteration,
      [
        {
          type: "talent",
          id: "size-change-sop",
          sphere: "alteration-sop",
          canonicalSphere: "alteration",
          system: "power",
          tier: "basic",
          name: "Size Change",
          sourceBook: "spheres-of-power",
          tags: ["transformation"],
        },
      ],
      [],
      tags,
      editionBooks,
    );
    expect(facets.tagOptions.map((o) => o.value)).not.toContain(
      "alteration-sphere",
    );
    expect(facets.tagOptions.map((o) => o.value)).not.toContain(
      "alteration-sop-sphere",
    );
  });

  it("builds rendered sphere section card view models cleanly", () => {
    const talent: TalentEntry = {
      type: "talent",
      id: "aberrant-body",
      sphere: "alteration",
      system: "power",
      tier: "basic",
      name: "Aberrant Body",
      sourceBook: "ultimate-spheres-of-power",
      tags: ["body"],
    };
    const feat: FeatEntry = {
      type: "feat",
      id: "explosive-shape",
      system: "power",
      sphere: "alteration",
      dualSphere: "destruction",
      name: "Explosive Shape",
      sourceBook: "alienists-handbook",
      tags: [],
      hasPrerequisites: true,
    };
    const rendered = buildRenderedSphereSections({
      system: "power",
      sphereId: "alteration",
      sections: [
        {
          id: "talents",
          label: "Talents",
          categories: [
            {
              id: "body-talents",
              label: "Body Talents",
              entries: [
                { id: "aberrant-body", type: "talent" },
                { id: "explosive-shape", type: "feat" },
                { id: "missing", type: "talent" },
              ],
            },
          ],
        },
      ],
      talentById: new Map([[talent.id, talent]]),
      featById: new Map([[feat.id, feat]]),
      talentContentMap: new Map([[talent.id, "T_CONTENT"]]),
      featContentMap: new Map([[feat.id, "F_CONTENT"]]),
      talentBodyMap: new Map([
        [
          talent.id,
          "You gain aberrant anatomy with acid spit. Additional details follow.",
        ],
      ]),
      featBodyMap: new Map([
        [
          feat.id,
          "**Prerequisites:** Alteration sphere.\n\n**Benefit:** Trigger an explosive burst when shapeshifting. Extra text.",
        ],
      ]),
      entryFilterTags: new Map([
        ["talent:aberrant-body", ["body"]],
        ["feat:explosive-shape", ["has-prerequisites", "dual-sphere"]],
      ]),
      bookMetaMap: books,
      tagMap: tags,
    });

    expect(rendered[0].categories[0].cards).toHaveLength(2);
    expect(rendered[0].categories[0].cards[0]).toMatchObject({
      id: "aberrant-body",
      sourceBookTitle: "Ultimate Spheres of Power",
      Content: "T_CONTENT",
      summary: "You gain aberrant anatomy with acid spit.",
      catalogData: {
        tier: "basic",
        tags: ["body"],
        book: "ultimate-spheres-of-power",
      },
    });
    expect(rendered[0].categories[0].cards[1]).toMatchObject({
      id: "explosive-shape",
      Content: "F_CONTENT",
      summary: "Trigger an explosive burst when shapeshifting.",
      catalogData: {
        tier: "feat",
        tags: ["has-prerequisites", "dual-sphere"],
        book: "alienists-handbook",
      },
    });
    expect(rendered[0].categories[0].cards[1].tagIds).toContain(
      "has-prerequisites",
    );
  });
});

function isFixtureCardOpen(card: HTMLElement | null): boolean {
  if (!card) return false;
  const open = card.dataset.open === "true";
  const toggle = card.querySelector<HTMLButtonElement>(".entry-card-toggle");
  const body = card.querySelector<HTMLElement>(".entry-card-body");
  expect(toggle?.getAttribute("aria-expanded")).toBe(String(open));
  expect(body?.getAttribute("hidden")).toBe(open ? null : "until-found");
  return open;
}

function mountSphereFixture(): void {
  document.body.innerHTML = `
    <div class="sphere-page" data-sphere-page>
      <details class="sphere-mobile-toc" open>
        <summary>On this page</summary>
        <a href="#aberrant-body">Aberrant Body</a>
      </details>
      <section class="sphere-overview" aria-label="Sphere overview">
        <div class="entry-card-block accent-card entry-card--collapsible" id="shapeshift" data-open="true">
          <div class="talent-header entry-card-summary">
            <div class="entry-header-main">
              <div class="talent-header-top">
                <h3 class="entry-card-heading">
                  <a href="/power/alteration/shapeshift/" class="talent-name">Shapeshift</a>
                </h3>
              </div>
              <div class="talent-header-bottom">
                <a href="/tags/base-ability/" class="tag-wrapper talent-tag" data-tag="base-ability">Base Ability</a>
              </div>
            </div>
            <span class="talent-source">Ultimate Spheres of Power</span>
            <button type="button" class="entry-card-toggle" aria-expanded="true" aria-controls="shapeshift-card-body" aria-label="Toggle Shapeshift">
              <span class="entry-chevron" aria-hidden="true"></span>
            </button>
          </div>
          <span class="entry-card-preview">Change a creature into a new form.</span>
          <div class="entry-card-body" id="shapeshift-card-body">
            <div class="entry-description"><p>Change a creature into a new form.</p></div>
          </div>
        </div>
      </section>
      <section class="sphere-workbench" id="sphere-catalog">
        <input id="sphere-filter-search" type="search" />
        <button id="sphere-filter-clear-search" type="button" hidden>×</button>
        <input type="radio" name="sphere-view" value="full" checked />
        <input type="radio" name="sphere-view" value="compact" />
        <input type="radio" name="sphere-tier" value="all" checked />
        <input type="radio" name="sphere-tier" value="basic" />
        <input type="radio" name="sphere-tier" value="advanced" />
        <input type="radio" name="sphere-tier" value="feat" />
        <select id="sphere-filter-tag">
          <option value="all">All tags</option>
          <option value="body">Body</option>
          <option value="dual-sphere">Dual Sphere</option>
        </select>
        <select id="sphere-filter-book">
          <option value="all">All books</option>
          <option value="ultimate-spheres-of-power">Ultimate Spheres of Power</option>
          <option value="alienists-handbook">The Alienist's Handbook</option>
        </select>
        <div id="sphere-filter-active-bar" class="sphere-wb-status-bar" hidden>
          <span id="sphere-filter-status" class="sphere-wb-status-text" aria-live="polite"></span>
          <button id="sphere-filter-reset" type="button">Reset filters</button>
        </div>
      </section>
      <div class="sphere-catalog" data-sphere-catalog data-density="full">
        <div id="sphere-filter-empty" hidden>
          <button id="sphere-empty-reset" type="button">Clear filters</button>
        </div>
        <div class="section-group" id="group-talents">
          <div class="section-block" id="block-body">
            <button type="button" class="section-heading-toggle" aria-expanded="true" data-cat-id="body-talents">
              <span class="section-heading-text" id="body-talents">Body Talents</span>
            </button>
            <div class="section-entries" id="body-talents-entries" aria-hidden="false">
              <div class="entry-card-block entry-card--collapsible" id="aberrant-body" data-open="true" data-sphere-catalog-card data-entry-tier="basic" data-entry-tags="body" data-entry-book="ultimate-spheres-of-power">
                <div class="talent-header entry-card-summary">
                  <div class="entry-header-main">
                    <div class="talent-header-top">
                      <h3 class="entry-card-heading">
                        <a href="/power/alteration/aberrant-body/" class="talent-name">Aberrant Body</a>
                      </h3>
                    </div>
                    <div class="talent-header-bottom">
                      <a href="/tags/body/" class="tag-wrapper talent-tag" data-tag="body">Body</a>
                    </div>
                  </div>
                  <span class="talent-source">Ultimate Spheres of Power</span>
                  <button type="button" class="entry-card-toggle" aria-expanded="true" aria-controls="aberrant-body-card-body" aria-label="Toggle Aberrant Body">
                    <span class="entry-chevron" aria-hidden="true"></span>
                  </button>
                </div>
                <span class="entry-card-preview">Acid spit and many eyes.</span>
                <div class="entry-card-body" id="aberrant-body-card-body">
                  <div class="entry-description"><p>Acid spit and many eyes.</p><ul><li>Cannot be flanked.</li></ul></div>
                  <button type="button" class="entry-copy-btn" data-anchor-copy="aberrant-body" data-anchor-name="Aberrant Body"><svg><use href="#ui-link"></use></svg><span class="entry-copy-label">Copy link</span></button>
                  <button type="button" class="entry-copy-btn" data-text-copy="aberrant-body" data-anchor-name="Aberrant Body"><svg><use href="#ui-copy"></use></svg><span class="entry-copy-label">Copy text</span></button>
                </div>
              </div>
              <div class="entry-card-block entry-card--collapsible" id="cosmic-body" data-open="true" data-sphere-catalog-card data-entry-tier="advanced" data-entry-tags="body" data-entry-book="alienists-handbook">
                <div class="talent-header entry-card-summary">
                  <div class="entry-header-main">
                    <h3 class="entry-card-heading">
                      <a href="/power/alteration/cosmic-body/" class="talent-name">Cosmic Body</a>
                    </h3>
                  </div>
                  <button type="button" class="entry-card-toggle" aria-expanded="true" aria-controls="cosmic-body-card-body" aria-label="Toggle Cosmic Body">
                    <span class="entry-chevron" aria-hidden="true"></span>
                  </button>
                </div>
                <div class="entry-card-body" id="cosmic-body-card-body">
                  <div class="entry-description">Starlight cosmic resilience.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="section-group" id="group-feats">
          <div class="section-block" id="block-feats">
            <button type="button" class="section-heading-toggle" aria-expanded="true" data-cat-id="dual-feats">
              <span class="section-heading-text" id="dual-feats">Dual Sphere Feats</span>
            </button>
            <div class="section-entries" id="dual-feats-entries" aria-hidden="false">
              <div class="entry-card-block entry-card--collapsible" id="explosive-shape" data-open="true" data-sphere-catalog-card data-entry-tier="feat" data-entry-tags="dual-sphere" data-entry-book="alienists-handbook">
                <div class="talent-header entry-card-summary">
                  <div class="entry-header-main">
                    <h3 class="entry-card-heading">
                      <a href="/power/alteration/explosive-shape/" class="talent-name">Explosive Shape</a>
                    </h3>
                  </div>
                  <button type="button" class="entry-card-toggle" aria-expanded="true" aria-controls="explosive-shape-card-body" aria-label="Toggle Explosive Shape">
                    <span class="entry-chevron" aria-hidden="true"></span>
                  </button>
                </div>
                <div class="entry-card-body" id="explosive-shape-card-body">
                  <div class="entry-description">Explosive shapeshift burst.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="sphere-related" data-sphere-related>
        <div class="section-group" id="group-related">
          <div class="section-block" id="block-drawbacks">
            <button type="button" class="section-heading-toggle" aria-expanded="true" data-cat-id="sphere-drawbacks">
              <span class="section-heading-text" id="sphere-drawbacks">Sphere Drawbacks</span>
            </button>
            <div class="section-entries" id="sphere-drawbacks-entries" aria-hidden="false">
              <div class="entry-card-block entry-card--collapsible" id="drawback-lycanthropic" data-open="false">
                <div class="talent-header entry-card-summary">
                  <div class="entry-header-main">
                    <h3 class="entry-card-heading">
                      <a href="/power/casting-traditions/drawbacks/lycanthropic/" class="talent-name">Lycanthropic</a>
                    </h3>
                  </div>
                  <button type="button" class="entry-card-toggle" aria-expanded="false" aria-controls="drawback-lycanthropic-card-body" aria-label="Toggle Lycanthropic">
                    <span class="entry-chevron" aria-hidden="true"></span>
                  </button>
                </div>
                <div class="entry-card-body" id="drawback-lycanthropic-card-body" hidden="until-found">
                  <div class="entry-description">Shapeshift yourself only.</div>
                </div>
              </div>
            </div>
          </div>
          <div class="section-block" id="block-dual-spheres">
            <button type="button" class="section-heading-toggle" aria-expanded="true" data-cat-id="dual-spheres">
              <span class="section-heading-text" id="dual-spheres">Dual-Spheres</span>
            </button>
            <div class="section-entries" id="dual-spheres-entries" aria-hidden="false">
              <a id="dual-jump-explosive" href="#explosive-shape">Explosive Shape</a>
            </div>
          </div>
        </div>
      </div>
      <nav class="toc">
        <p class="toc-title">On This Page</p>
        <ul class="toc-list">
          <li class="toc-group" id="toc-group-talents">
            <ul class="toc-group-categories">
              <li class="toc-category" data-toc-section="body-talents">
                <a href="#body-talents" class="toc-cat-link">
                  <span>Body Talents</span>
                </a>
                <div class="toc-sub-list"><div class="toc-sub-inner">
                  <a href="#aberrant-body" data-toc-item="aberrant-body">Aberrant Body</a>
                  <a href="#cosmic-body" data-toc-item="cosmic-body">Cosmic Body</a>
                </div></div>
              </li>
            </ul>
          </li>
          <li class="toc-group" id="toc-group-feats">
            <ul class="toc-group-categories">
              <li class="toc-category" data-toc-section="dual-feats">
                <a href="#dual-feats" class="toc-cat-link">
                  <span>Dual Sphere Feats</span>
                </a>
                <div class="toc-sub-list"><div class="toc-sub-inner">
                  <a href="#explosive-shape" data-toc-item="explosive-shape">Explosive Shape</a>
                </div></div>
              </li>
            </ul>
          </li>
          <li class="toc-group" id="toc-group-related">
            <ul class="toc-group-categories">
              <li class="toc-category" data-toc-section="sphere-drawbacks">
                <a href="#sphere-drawbacks" class="toc-cat-link">
                  <span>Sphere Drawbacks</span>
                </a>
                <div class="toc-sub-list"><div class="toc-sub-inner">
                  <a href="#drawback-lycanthropic" data-toc-item="drawback-lycanthropic">Lycanthropic</a>
                </div></div>
              </li>
              <li class="toc-category" data-toc-section="dual-spheres">
                <a href="#dual-spheres" class="toc-cat-link">
                  <span>Dual-Spheres</span>
                </a>
              </li>
            </ul>
          </li>
        </ul>
      </nav>
    </div>
  `;
}

describe("spherePageClient interactions", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.sphereCardView;
    window.history.replaceState(null, "", "/power/alteration/");
    mountSphereFixture();
  });

  afterEach(() => {
    teardownSpherePage();
    localStorage.clear();
    delete document.documentElement.dataset.sphereCardView;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("parses URL filter parameters safely against valid facet sets", () => {
    const state = readStateFromUrl(
      "?q=Dragon&tier=advanced&tag=invalid&book=alienists-handbook&view=full",
      new Set(["all", "basic", "advanced"]),
      new Set(["all", "body"]),
      new Set(["all", "alienists-handbook"]),
    );
    expect(state).toEqual({
      q: "dragon",
      tier: "advanced",
      tag: "all",
      book: "alienists-handbook",
      view: "full",
    });
  });

  it("defaults to the expanded Full text view unless the URL or saved preference asks for Summaries", () => {
    const facets = new Set(["all"]);
    for (const search of ["", "?view=full", "?view=bogus"]) {
      expect(readStateFromUrl(search, facets, facets, facets).view).toBe(
        "full",
      );
    }

    initializeSpherePage();
    const catalog = document.querySelector<HTMLElement>(
      "[data-sphere-catalog]",
    );
    expect(catalog?.dataset.density).toBe("full");
    expect(catalog?.dataset.sphereReady).toBe("true");
    expect(
      document.querySelector<HTMLInputElement>(
        'input[name="sphere-view"][value="full"]',
      )?.checked,
    ).toBe(true);
    for (const card of document.querySelectorAll<HTMLElement>(
      "[data-sphere-catalog-card]",
    )) {
      expect(isFixtureCardOpen(card)).toBe(true);
    }
    expect(window.location.search).toBe("");
  });

  it("collapses every card on load for ?view=compact", () => {
    window.history.replaceState(null, "", "?view=compact");
    initializeSpherePage();

    const catalog = document.querySelector<HTMLElement>(
      "[data-sphere-catalog]",
    );
    expect(catalog?.dataset.density).toBe("compact");
    expect(catalog?.dataset.sphereReady).toBe("true");
    expect(
      document.querySelector<HTMLInputElement>(
        'input[name="sphere-view"][value="compact"]',
      )?.checked,
    ).toBe(true);
    for (const card of document.querySelectorAll<HTMLElement>(
      "[data-sphere-catalog-card]",
    )) {
      expect(isFixtureCardOpen(card)).toBe(false);
    }
    expect(window.location.search).toBe("?view=compact");
  });

  it("reads saved pref:sphere-card-view='compact' without writing ?view=compact to the URL and allows ?view=full override", () => {
    localStorage.setItem("pref:sphere-card-view", "compact");
    initializeSpherePage();

    const catalog = document.querySelector<HTMLElement>(
      "[data-sphere-catalog]",
    );
    expect(catalog?.dataset.density).toBe("compact");
    expect(catalog?.dataset.sphereReady).toBe("true");
    expect(
      document.querySelector<HTMLInputElement>(
        'input[name="sphere-view"][value="compact"]',
      )?.checked,
    ).toBe(true);
    for (const card of document.querySelectorAll<HTMLElement>(
      "[data-sphere-catalog-card]",
    )) {
      expect(isFixtureCardOpen(card)).toBe(false);
    }
    expect(window.location.search).toBe("");

    // Searching preserves the clean URL without injecting ?view=compact
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    vi.useFakeTimers();
    search.value = "acid";
    search.dispatchEvent(new Event("input"));
    expect(window.location.search).toBe("");
    vi.advanceTimersByTime(120);
    vi.useRealTimers();
    expect(window.location.search).toBe("?q=acid");

    // Overriding saved compact preference via ?view=full expands all cards and keeps ?view=full
    teardownSpherePage();
    mountSphereFixture();
    window.history.replaceState(null, "", "/power/alteration/?view=full");
    initializeSpherePage();
    const reloadedCatalog = document.querySelector<HTMLElement>(
      "[data-sphere-catalog]",
    );
    expect(reloadedCatalog?.dataset.density).toBe("full");
    expect(reloadedCatalog?.dataset.sphereReady).toBe("true");
    expect(
      document.querySelector<HTMLInputElement>(
        'input[name="sphere-view"][value="full"]',
      )?.checked,
    ).toBe(true);
    for (const card of document.querySelectorAll<HTMLElement>(
      "[data-sphere-catalog-card]",
    )) {
      expect(isFixtureCardOpen(card)).toBe(true);
    }
    expect(window.location.search).toBe("?view=full");
  });

  it("opens only the deep-linked card when the page loads with a hash in compact mode", () => {
    localStorage.setItem("pref:sphere-card-view", "compact");
    window.history.replaceState(null, "", "#cosmic-body");
    initializeSpherePage();

    expect(
      document.querySelector<HTMLElement>("[data-sphere-catalog]")?.dataset
        .sphereReady,
    ).toBe("true");
    expect(isFixtureCardOpen(document.getElementById("cosmic-body"))).toBe(
      true,
    );
    expect(isFixtureCardOpen(document.getElementById("aberrant-body"))).toBe(
      false,
    );
  });

  it("toggles cards on disclosure button click without hijacking title or tag links, and opens on beforematch", () => {
    initializeSpherePage();
    const card = document.getElementById("aberrant-body") as HTMLElement;
    const toggle = card.querySelector<HTMLButtonElement>(".entry-card-toggle");
    const titleLink = card.querySelector<HTMLAnchorElement>("a.talent-name");
    const tagLink = card.querySelector<HTMLAnchorElement>("a.talent-tag");
    const body = card.querySelector<HTMLElement>(".entry-card-body");

    expect(isFixtureCardOpen(card)).toBe(true);

    // Clicking the title link or a tag pill must not toggle the card.
    titleLink?.addEventListener("click", (event) => event.preventDefault());
    tagLink?.addEventListener("click", (event) => event.preventDefault());
    titleLink?.click();
    expect(isFixtureCardOpen(card)).toBe(true);
    tagLink?.click();
    expect(isFixtureCardOpen(card)).toBe(true);

    // Clicking the disclosure toggle collapses the card.
    toggle?.click();
    expect(isFixtureCardOpen(card)).toBe(false);

    // Clicking the title link or a tag pill on a collapsed card keeps it collapsed so navigation runs cleanly.
    titleLink?.click();
    expect(isFixtureCardOpen(card)).toBe(false);
    tagLink?.click();
    expect(isFixtureCardOpen(card)).toBe(false);

    // Browser Find-in-page (`beforematch`) expands a collapsed card cleanly.
    body?.dispatchEvent(new Event("beforematch", { bubbles: true }));
    expect(isFixtureCardOpen(card)).toBe(true);
  });

  it("hides active bar at rest, filters cards by search query, and syncs TOC + URL", () => {
    initializeSpherePage();
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const activeBar = document.getElementById(
      "sphere-filter-active-bar",
    ) as HTMLElement;
    const status = document.getElementById(
      "sphere-filter-status",
    ) as HTMLElement;

    expect(activeBar.hidden).toBe(true);
    expect(status.textContent).toBe("");

    vi.useFakeTimers();
    search.value = "acid";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);
    vi.useRealTimers();

    expect(activeBar.hidden).toBe(false);
    expect(
      (document.getElementById("aberrant-body") as HTMLElement).hidden,
    ).toBe(false);
    expect((document.getElementById("cosmic-body") as HTMLElement).hidden).toBe(
      true,
    );
    expect((document.getElementById("group-feats") as HTMLElement).hidden).toBe(
      true,
    );
    expect(
      (document.querySelector('[data-toc-item="cosmic-body"]') as HTMLElement)
        .hidden,
    ).toBe(true);
    expect(
      (document.getElementById("toc-group-feats") as HTMLElement).hidden,
    ).toBe(true);
    expect(
      (document.getElementById("group-related") as HTMLElement).hidden,
    ).toBe(false);
    expect(
      (document.getElementById("toc-group-related") as HTMLElement).hidden,
    ).toBe(false);
    expect(status.textContent).toBe("1 of 3 entries match");
    expect(window.location.search).toBe("?q=acid");

    // Clicking a Dual-Sphere link to a filtered-out card clears filters and reveals it
    (
      document.getElementById("dual-jump-explosive") as HTMLAnchorElement
    ).click();
    expect(
      (document.getElementById("explosive-shape") as HTMLElement).hidden,
    ).toBe(false);
    expect(activeBar.hidden).toBe(true);
  });

  it("shows empty state for unmatched queries and resets cleanly", () => {
    initializeSpherePage();
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const activeBar = document.getElementById(
      "sphere-filter-active-bar",
    ) as HTMLElement;
    const reset = document.getElementById(
      "sphere-filter-reset",
    ) as HTMLButtonElement;
    const empty = document.getElementById("sphere-filter-empty") as HTMLElement;

    vi.useFakeTimers();
    search.value = "nonexistent-xyz";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);
    vi.useRealTimers();
    expect(empty.hidden).toBe(false);
    expect(
      (document.getElementById("sphere-filter-status") as HTMLElement)
        .textContent,
    ).toBe("0 of 3 entries match");

    reset.click();
    expect(empty.hidden).toBe(true);
    expect(activeBar.hidden).toBe(true);
    expect((document.getElementById("cosmic-body") as HTMLElement).hidden).toBe(
      false,
    );
    expect((document.getElementById("group-feats") as HTMLElement).hidden).toBe(
      false,
    );
    expect(window.location.search).toBe("");
  });

  it("toggles collapsible cards via Summaries/Full text and supports tier filtering", () => {
    initializeSpherePage();
    const catalog = document.querySelector<HTMLElement>(
      "[data-sphere-catalog]",
    );
    const compactRadio = document.querySelector<HTMLInputElement>(
      'input[name="sphere-view"][value="compact"]',
    );
    const fullRadio = document.querySelector<HTMLInputElement>(
      'input[name="sphere-view"][value="full"]',
    );
    const card = document.getElementById("aberrant-body") as HTMLElement;

    expect(isFixtureCardOpen(card)).toBe(true);
    if (compactRadio) {
      compactRadio.checked = true;
      compactRadio.dispatchEvent(new Event("change"));
    }
    expect(catalog?.dataset.density).toBe("compact");
    expect(isFixtureCardOpen(card)).toBe(false);
    expect(window.location.search).toBe("?view=compact");

    // Returning to Full text expands cards and drops the URL parameter
    if (fullRadio) {
      fullRadio.checked = true;
      fullRadio.dispatchEvent(new Event("change"));
    }
    expect(catalog?.dataset.density).toBe("full");
    expect(isFixtureCardOpen(card)).toBe(true);
    expect(window.location.search).toBe("");

    const tierRadio = document.querySelector<HTMLInputElement>(
      'input[name="sphere-tier"][value="feat"]',
    );
    if (tierRadio) {
      tierRadio.checked = true;
      tierRadio.dispatchEvent(new Event("change"));
    }
    expect(document.getElementById("explosive-shape")?.hidden).toBe(false);
    expect(document.getElementById("aberrant-body")?.hidden).toBe(true);
  });

  it("expands collapsed sections and cards on anchor jumps, and copies links and text", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    initializeSpherePage();
    const toggles = Array.from(
      document.querySelectorAll<HTMLButtonElement>(".section-heading-toggle"),
    );
    const card = document.getElementById("aberrant-body") as HTMLElement;
    card.querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    expect(isFixtureCardOpen(card)).toBe(false);

    // Collapse all categories individually
    for (const btn of toggles) btn.click();
    for (const btn of toggles) {
      expect(btn.getAttribute("aria-expanded")).toBe("false");
    }

    // Clicking an anchor inside mobile TOC opens collapsed section + collapsed card
    const mobileLink = document.querySelector<HTMLAnchorElement>(
      '.sphere-mobile-toc a[href="#aberrant-body"]',
    );
    mobileLink?.click();
    expect(toggles[0].getAttribute("aria-expanded")).toBe("true");
    expect(isFixtureCardOpen(card)).toBe(true);
    expect(
      document.querySelector<HTMLDetailsElement>(".sphere-mobile-toc")?.open,
    ).toBe(false);

    // Clicking a TOC link to a collapsed drawback opens both its section and card
    const drawbackLink = document.querySelector(
      '[data-toc-item="drawback-lycanthropic"]',
    ) as HTMLAnchorElement;
    drawbackLink.click();
    expect(
      isFixtureCardOpen(document.getElementById("drawback-lycanthropic")),
    ).toBe(true);

    // Clicking a collapsed section heading anchor expands that section
    const dualToggle = document.querySelector(
      '[data-cat-id="dual-spheres"]',
    ) as HTMLButtonElement;
    expect(dualToggle.getAttribute("aria-expanded")).toBe("false");
    const dualTocLink = document.querySelector(
      'a[href="#dual-spheres"]',
    ) as HTMLAnchorElement;
    dualTocLink.click();
    expect(dualToggle.getAttribute("aria-expanded")).toBe("true");

    // Copy link button copies URL, updates hash, swaps icon to checkmark
    const copyLinkBtn = document.querySelector(
      '[data-anchor-copy="aberrant-body"]',
    ) as HTMLButtonElement;
    copyLinkBtn.click();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe("#aberrant-body");
    expect(copyLinkBtn.dataset.copied).toBe("true");
    expect(copyLinkBtn.querySelector("use")?.getAttribute("href")).toBe(
      "#ui-check",
    );
    expect(copyLinkBtn.querySelector(".entry-copy-label")?.textContent).toBe(
      "Copied",
    );

    // Copy text button copies clean plain text without UI chrome
    const copyTextBtn = document.querySelector(
      '[data-text-copy="aberrant-body"]',
    ) as HTMLButtonElement;
    copyTextBtn.click();
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenLastCalledWith(
      "Aberrant Body (Ultimate Spheres of Power)\n\nAcid spit and many eyes.\n\n- Cannot be flanked.",
    );
    expect(extractCardCopyText(card)).toContain("Aberrant Body");
    expect(copyTextBtn.querySelector("use")?.getAttribute("href")).toBe(
      "#ui-check",
    );
  });

  it("respects preference-hidden cards and focuses search on / key", () => {
    const cosmic = document.getElementById("cosmic-body");
    if (cosmic) cosmic.dataset.prefHidden = "true";

    initializeSpherePage();
    expect(cosmic?.hidden).toBe(true);
    expect(
      matchesSphereCard(cosmic as HTMLElement, {
        q: "",
        tier: "all",
        tag: "all",
        book: "all",
        view: "full",
      }),
    ).toBe(false);

    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    vi.useFakeTimers();
    search.value = "acid";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);
    vi.useRealTimers();
    expect(
      (document.getElementById("sphere-filter-status") as HTMLElement)
        .textContent,
    ).toBe("1 of 2 entries match");

    const focusSpy = vi.spyOn(search, "focus");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "/" }));
    expect(focusSpy).toHaveBeenCalledOnce();
  });

  it("stops / shortcut propagation so global header search does not steal focus from sphere filter", () => {
    const headerInput = document.createElement("input");
    headerInput.id = "page-search";
    headerInput.type = "search";
    document.body.appendChild(headerInput);

    const controller = new AbortController();
    initializeSpherePage();
    attachGlobalSearchShortcut(controller.signal);

    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const headerFocusSpy = vi.spyOn(headerInput, "focus");

    try {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "/",
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(document.activeElement).toBe(search);
      expect(headerFocusSpy).not.toHaveBeenCalled();
    } finally {
      controller.abort();
    }
  });

  it("ignores / shortcut when an aria-modal dialog or sidebar is open", () => {
    initializeSpherePage();
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const focusSpy = vi.spyOn(search, "focus");

    const modal = document.createElement("aside");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);

    const slashEvent = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(slashEvent);

    expect(slashEvent.defaultPrevented).toBe(false);
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("re-scrolls anchor targets via requestAnimationFrame after expanding collapsed cards or sections", () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      }),
    );

    initializeSpherePage();
    const card = document.getElementById("aberrant-body") as HTMLElement;
    card.querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    const scrollSpy = vi.fn();
    card.scrollIntoView = scrollSpy;

    const mobileLink = document.querySelector<HTMLAnchorElement>(
      '.sphere-mobile-toc a[href="#aberrant-body"]',
    );
    mobileLink?.click();

    expect(isFixtureCardOpen(card)).toBe(true);
    expect(rafCallbacks).toHaveLength(1);
    expect(scrollSpy).not.toHaveBeenCalled();

    rafCallbacks[0](0);
    expect(scrollSpy).toHaveBeenCalledWith({ block: "start" });

    // A second alignment runs after off-screen cards take their real height.
    rafCallbacks[1](16);
    rafCallbacks[2](32);
    expect(scrollSpy).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("expands collapsed cards on beforeprint and restores only script-opened cards on afterprint", () => {
    initializeSpherePage();
    const openCard = document.getElementById("aberrant-body") as HTMLElement;
    const closedCatalogCard = document.getElementById(
      "cosmic-body",
    ) as HTMLElement;
    const closedDrawbackCard = document.getElementById(
      "drawback-lycanthropic",
    ) as HTMLElement;

    closedCatalogCard
      .querySelector<HTMLButtonElement>(".entry-card-toggle")
      ?.click();
    expect(isFixtureCardOpen(openCard)).toBe(true);
    expect(isFixtureCardOpen(closedCatalogCard)).toBe(false);
    expect(isFixtureCardOpen(closedDrawbackCard)).toBe(false);

    window.dispatchEvent(new Event("beforeprint"));
    expect(isFixtureCardOpen(openCard)).toBe(true);
    expect(isFixtureCardOpen(closedCatalogCard)).toBe(true);
    expect(isFixtureCardOpen(closedDrawbackCard)).toBe(true);

    window.dispatchEvent(new Event("afterprint"));
    expect(isFixtureCardOpen(openCard)).toBe(true);
    expect(isFixtureCardOpen(closedCatalogCard)).toBe(false);
    expect(isFixtureCardOpen(closedDrawbackCard)).toBe(false);

    // Listeners detach cleanly on teardown
    teardownSpherePage();
    window.dispatchEvent(new Event("beforeprint"));
    expect(isFixtureCardOpen(closedCatalogCard)).toBe(false);
    expect(isFixtureCardOpen(closedDrawbackCard)).toBe(false);
  });

  it("omits masthead jump links from sphere mastheads while keeping TOC and related sections", () => {
    const spherePageSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/pages/[system]/[sphere]/index.astro",
      ),
      "utf8",
    );
    const sphereShellSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/components/SpherePageShell.astro",
      ),
      "utf8",
    );
    const sphereRoutesSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/lib/spherePageRoutes.ts",
      ),
      "utf8",
    );
    const sphereRightRailSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/components/SphereRightRail.astro",
      ),
      "utf8",
    );
    const globalCssSrc = readLayeredCss();
    for (const src of [spherePageSrc, sphereShellSrc]) {
      expect(src).not.toContain("mastheadLinks");
      expect(src).not.toContain("sphere-masthead-meta");
      expect(src).not.toContain("sphere-meta-link");
      expect(src).not.toContain("Browse talents and feats");
      expect(src).not.toContain("showBrowseJump");
      expect(src).not.toContain("Sphere drawbacks");
      expect(src).not.toContain("Dual-spheres");
      expect(src).not.toContain("sphere-switcher");
      expect(src).not.toContain("systemSpheres");
    }
    expect(sphereRoutesSrc).toContain("relatedTocCategories");
    expect(sphereRoutesSrc).toContain("Sphere Drawbacks");
    expect(sphereRoutesSrc).toContain("Dual-Spheres");
    expect(sphereShellSrc).toContain("<SphereRelatedSections");
    expect(sphereRightRailSrc).not.toContain("Filter and jump");
    expect(sphereRightRailSrc).not.toContain("rail-filter-jump");
    expect(globalCssSrc).not.toContain(".sphere-masthead-meta");
    expect(globalCssSrc).not.toContain(".sphere-meta-link");
    expect(globalCssSrc).not.toContain(".sphere-switcher");
    expect(globalCssSrc).not.toContain(".rail-filter-jump");
  });

  it("does not impose ch-based max-width prose line-length caps in layered styles", () => {
    const globalCssSrc = readLayeredCss();
    expect(globalCssSrc).not.toMatch(/max-width:\s*\d+ch\b/);
  });

  it("renders visible #sphere-filter-status inside #sphere-filter-active-bar and fixes missing-marker base TOC", () => {
    const workbenchSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/components/SphereWorkbench.astro",
      ),
      "utf8",
    );
    expect(workbenchSrc).toMatch(
      /id="sphere-filter-active-bar"[\s\S]*id="sphere-filter-status"[\s\S]*<\/div>/,
    );
    expect(workbenchSrc).not.toContain(
      'id="sphere-filter-status" class="sr-only"',
    );
    expect(workbenchSrc).toContain("justify-content: space-between;");

    const sphereShellSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/components/SpherePageShell.astro",
      ),
      "utf8",
    );
    const sphereRoutesSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/lib/spherePageRoutes.ts",
      ),
      "utf8",
    );
    expect(sphereShellSrc).toContain("Jump to Talents &amp; Feats");
    expect(sphereRoutesSrc).toContain(
      "overviewItems.push(input.buildBaseAbilityItem(talent))",
    );
    expect(sphereShellSrc).toContain("overviewSub");

    const entryCardSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/core/src/components/EntryCard.astro",
      ),
      "utf8",
    );
    expect(entryCardSrc).not.toContain("entry-header-detail-link");
    expect(entryCardSrc).toContain("const showTitleLink = Boolean(href);");
    expect(entryCardSrc).toContain(":global(.entry-detail-link)");
  });
});

describe("isCompatiblePowerEdition", () => {
  type E = "polished" | "ultimate" | "original" | undefined;
  it.each<[E, E, boolean]>([
    ["polished", "polished", true],
    ["polished", "ultimate", true],
    ["polished", "original", false],
    ["ultimate", "polished", false],
    ["ultimate", "ultimate", true],
    ["ultimate", "original", false],
    ["original", "polished", false],
    ["original", "ultimate", false],
    ["original", "original", true],
    [undefined, "polished", true],
    [undefined, "ultimate", true],
    [undefined, "original", true],
    ["polished", undefined, true],
    ["original", undefined, true],
  ])("entry %s on a %s sphere page: %s", (entry, sphere, expected) => {
    expect(isCompatiblePowerEdition(entry, sphere)).toBe(expected);
  });
});

describe("spherePageClient empty state when preferences hide all cards", () => {
  afterEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("shows a preference-specific empty state and hides reset when all cards are preference-hidden", async () => {
    const { initializeSpherePage } = await import(
      "../../packages/core/src/lib/catalogHubClient"
    );
    const { applyDomPreferenceFilters } = await import(
      "../../sites/spheres/src/spheres/lib/preferencesDomClient"
    );
    document.body.innerHTML = `
      <div class="sphere-page" data-sphere-page>
        <div class="sphere-workbench">
          <input id="sphere-filter-search" value="" />
          <input type="radio" name="sphere-tier" value="all" checked />
          <select id="sphere-filter-tag"><option value="all">All</option></select>
          <select id="sphere-filter-book"><option value="all">All</option></select>
          <div id="sphere-filter-active-bar" hidden>
            <span id="sphere-filter-status"></span>
            <button id="sphere-filter-reset" type="button">Reset</button>
          </div>
        </div>
        <div class="sphere-catalog" data-sphere-catalog data-density="full">
          <div id="sphere-filter-empty" class="sphere-empty-state" hidden>
            <p class="sphere-empty-title">No Void entries match those filters.</p>
            <p class="sphere-empty-hint">Try broadening the search term, tag, tier, or source book.</p>
            <a id="sphere-empty-prefs" href="/preferences/" class="btn" hidden>Open Content Preferences</a>
            <button id="sphere-empty-reset" type="button" class="btn">Clear filters</button>
          </div>
          <div class="section-group">
            <div class="section-block">
              <div class="section-entries">
                <details class="entry-card-block" open data-sphere-catalog-card data-pref-system="power" data-pref-provenance="pub:diamond-recreational-studios" data-entry-tier="basic" data-entry-tags="" data-entry-book="void-book">
                  <summary><span class="talent-name">Dark Void</span></summary>
                </details>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    localStorage.setItem(
      "pref:hidden-publishers",
      JSON.stringify(["diamond-recreational-studios"]),
    );
    applyDomPreferenceFilters();
    initializeSpherePage();

    const empty = document.getElementById("sphere-filter-empty");
    const title = empty?.querySelector<HTMLElement>(".sphere-empty-title");
    const prefsLink = document.getElementById(
      "sphere-empty-prefs",
    ) as HTMLAnchorElement;
    const resetBtn = document.getElementById(
      "sphere-empty-reset",
    ) as HTMLButtonElement;

    expect(empty?.hidden).toBe(false);
    expect(title?.textContent).toContain("Content Preferences");
    expect(prefsLink.hidden).toBe(false);
    expect(resetBtn.hidden).toBe(true);

    localStorage.removeItem("pref:hidden-publishers");
    applyDomPreferenceFilters();
    expect(empty?.hidden).toBe(true);
    expect(title?.textContent).toBe("No Void entries match those filters.");
    expect(prefsLink.hidden).toBe(true);
    expect(resetBtn.hidden).toBe(false);
  });

  it("syncs inline overview base ability cards with Full text / Summaries without hiding them on catalog filter", () => {
    mountSphereFixture();
    initializeSpherePage();
    const baseCard = document.getElementById("shapeshift") as HTMLElement;
    const drawbackCard = document.getElementById(
      "drawback-lycanthropic",
    ) as HTMLElement;
    const compactRadio = document.querySelector<HTMLInputElement>(
      'input[name="sphere-view"][value="compact"]',
    );
    const fullRadio = document.querySelector<HTMLInputElement>(
      'input[name="sphere-view"][value="full"]',
    );

    expect(isFixtureCardOpen(baseCard)).toBe(true);
    expect(isFixtureCardOpen(drawbackCard)).toBe(false);

    if (!compactRadio || !fullRadio) throw new Error("Missing view radios");
    compactRadio.checked = true;
    compactRadio.dispatchEvent(new Event("change"));
    expect(isFixtureCardOpen(baseCard)).toBe(false);
    expect(isFixtureCardOpen(drawbackCard)).toBe(false);

    // Individual toggle opens the inline base ability card cleanly.
    baseCard.querySelector<HTMLButtonElement>(".entry-card-toggle")?.click();
    expect(isFixtureCardOpen(baseCard)).toBe(true);

    // Catalog search filters never hide inline overview base ability cards.
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    vi.useFakeTimers();
    search.value = "starlight";
    search.dispatchEvent(new Event("input"));
    vi.advanceTimersByTime(120);
    vi.useRealTimers();
    expect(baseCard.hidden).toBe(false);

    // Switching back to Full text expands overview and catalog cards while keeping drawbacks collapsed.
    fullRadio.checked = true;
    fullRadio.dispatchEvent(new Event("change"));
    expect(isFixtureCardOpen(baseCard)).toBe(true);
    expect(isFixtureCardOpen(drawbackCard)).toBe(false);
  });

  it("toggles cards from the sibling preview strip and summary bar while ensuring sphere-ready on open", () => {
    localStorage.setItem("pref:sphere-card-view", "compact");
    mountSphereFixture();
    initializeSpherePage();

    const pageRoot = document.querySelector<HTMLElement>("[data-sphere-page]");
    const baseCard = document.getElementById("shapeshift") as HTMLElement;
    const basePreview = baseCard.querySelector<HTMLElement>(
      ":scope > .entry-card-preview",
    );
    const catalogCard = document.getElementById("aberrant-body") as HTMLElement;
    const catalogPreview = catalogCard.querySelector<HTMLElement>(
      ":scope > .entry-card-preview",
    );
    const catalogSummary = catalogCard.querySelector<HTMLElement>(
      ":scope > .entry-card-summary",
    );

    expect(basePreview).not.toBeNull();
    expect(catalogPreview).not.toBeNull();
    expect(isFixtureCardOpen(baseCard)).toBe(false);
    expect(isFixtureCardOpen(catalogCard)).toBe(false);

    // Clicking the sibling preview strip opens an inline base ability card and ensures sphereReady.
    delete pageRoot?.dataset.sphereReady;
    basePreview?.click();
    expect(isFixtureCardOpen(baseCard)).toBe(true);
    expect(pageRoot?.dataset.sphereReady).toBe("true");

    // Clicking the sibling preview opens a catalog card; clicking the summary bar collapses it.
    catalogPreview?.click();
    expect(isFixtureCardOpen(catalogCard)).toBe(true);
    catalogSummary?.click();
    expect(isFixtureCardOpen(catalogCard)).toBe(false);

    // Clicking the closed card frame padding around the preview opens it cleanly.
    catalogCard.click();
    expect(isFixtureCardOpen(catalogCard)).toBe(true);

    // Clicking body prose inside an open card must not collapse it.
    catalogCard.querySelector<HTMLElement>(".entry-description")?.click();
    expect(isFixtureCardOpen(catalogCard)).toBe(true);
  });
});

describe("collectSphereArchetypes", () => {
  const testBooks = new Map<string, BookMeta>([
    [
      "ultimate-spheres-of-power",
      {
        slug: "ultimate-spheres-of-power",
        title: "Ultimate Spheres of Power",
        publisher: "Drop Dead Studios",
        publishedDate: "2019-12-12",
        edition: "ultimate",
      },
    ],
    [
      "shapeshifters-handbook",
      {
        slug: "shapeshifters-handbook",
        title: "The Shapeshifter's Handbook",
        publisher: "Drop Dead Studios",
        publishedDate: "2016-01-01",
        edition: "original",
      },
    ],
    [
      "worldwalkers-handbook",
      {
        slug: "worldwalkers-handbook",
        title: "Worldwalker's Handbook",
        publisher: "Drop Dead Studios",
        publishedDate: "2018-01-01",
        edition: "original",
      },
    ],
    [
      "spheres-of-might",
      {
        slug: "spheres-of-might",
        title: "Spheres of Might",
        publisher: "Drop Dead Studios",
        publishedDate: "2017-01-01",
      },
    ],
    [
      "diamond-polished-spheres-dark-sphere",
      {
        slug: "diamond-polished-spheres-dark-sphere",
        title: "Diamond-Polished Spheres: Dark Sphere",
        publisher: "Diamond Recreational Studios",
        publishedDate: "2024-10-06",
        edition: "polished",
      },
    ],
  ]);

  const altSphere: SphereEntry = {
    ...alterationSphere,
    sourceBook: "ultimate-spheres-of-power",
  };
  const altSopSphere: SphereEntry = {
    type: "sphere",
    id: "alteration-sop",
    canonicalId: "alteration",
    system: "power",
    name: "Alteration",
    icon: "alteration",
    sourceBook: "shapeshifters-handbook",
    tags: [],
  };
  const openHandSphere: SphereEntry = {
    type: "sphere",
    id: "open-hand",
    system: "might",
    name: "Open Hand",
    icon: "open-hand",
    sourceBook: "spheres-of-might",
    tags: [],
  };

  const testSpheres = new Map<string, SphereEntry>([
    ["power:alteration", altSphere],
    ["power:alteration-sop", altSopSphere],
    ["might:open-hand", openHandSphere],
  ]);

  const testClasses = new Map<string, ClassEntry>([
    [
      "power:shifter",
      {
        type: "class",
        id: "shifter",
        system: "power",
        name: "Shifter",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
    ],
    [
      "power:shifter-sop",
      {
        type: "class",
        id: "shifter-sop",
        canonicalId: "shifter",
        system: "power",
        name: "Shifter",
        sourceBook: "shapeshifters-handbook",
        tags: [],
      },
    ],
    [
      "champions:sage",
      {
        type: "class",
        id: "sage",
        system: "champions",
        name: "Sage",
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
    ],
    [
      "pf1e:unchained-monk",
      {
        type: "class",
        id: "unchained-monk",
        system: "pf1e",
        name: "Unchained Monk",
        sourceBook: "pathfinder-unchained",
        tags: [],
      },
    ],
  ]);

  it("matches cross-system archetypes, filters incompatible Power editions, and preserves provenance", () => {
    const archetypes: ArchetypeEntry[] = [
      {
        type: "archetype",
        id: "warshifter",
        name: "Warshifter",
        system: "power",
        className: "shifter",
        spheres: ["alteration", "alteration"],
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "archetype",
        id: "warshifter-tssh",
        canonicalId: "warshifter",
        name: "Warshifter",
        system: "power",
        className: "shifter-sop",
        canonicalClassName: "shifter",
        spheres: ["alteration-sop"],
        sourceBook: "shapeshifters-handbook",
        tags: [],
      },
      {
        type: "archetype",
        id: "battleshifter",
        name: "Battleshifter",
        system: "champions",
        className: "sage",
        spheres: ["alteration"],
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "archetype",
        id: "polished-shifter",
        canonicalId: "warshifter",
        name: "Polished Warshifter",
        system: "power",
        className: "shifter",
        spheres: ["alteration"],
        sourceBook: "diamond-polished-spheres-dark-sphere",
        tags: [],
      },
    ];

    const ultResults = collectSphereArchetypes(
      archetypes,
      testSpheres,
      altSphere,
      testClasses,
      testBooks,
      new Set(["power:warshifter"]),
    );
    expect(
      ultResults.map((r) => [r.id, r.className, r.system, r.provenance]),
    ).toEqual([
      ["battleshifter", "Sage", "champions", "pub:drop-dead-studios"],
      [
        "polished-shifter",
        "Shifter",
        "power",
        "pub:diamond-recreational-studios edition:polished",
      ],
      [
        "warshifter",
        "Shifter",
        "power",
        "pub:drop-dead-studios edition:ultimate superseded:polished",
      ],
    ]);

    const origResults = collectSphereArchetypes(
      archetypes,
      testSpheres,
      altSopSphere,
      testClasses,
      testBooks,
    );
    expect(origResults.map((r) => [r.id, r.provenance])).toEqual([
      ["battleshifter", "pub:drop-dead-studios"],
      ["warshifter-tssh", "pub:drop-dead-studios edition:original"],
    ]);
  });

  it("deduplicates same-edition canonical archetype reprints on edition-neutral spheres", () => {
    const archetypes: ArchetypeEntry[] = [
      {
        type: "archetype",
        id: "drifting-lotus-usop",
        canonicalId: "drifting-lotus",
        name: "Drifting Lotus",
        system: "champions",
        className: "unchained-monk",
        spheres: ["open-hand"],
        sourceBook: "ultimate-spheres-of-power",
        tags: [],
      },
      {
        type: "archetype",
        id: "drifting-lotus",
        name: "Drifting Lotus",
        system: "champions",
        className: "unchained-monk",
        spheres: ["open-hand"],
        sourceBook: "worldwalkers-handbook",
        tags: [],
      },
    ];

    const results = collectSphereArchetypes(
      archetypes,
      testSpheres,
      openHandSphere,
      testClasses,
      testBooks,
    );
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("drifting-lotus");
    expect(results[0].href).toBe(
      "/champions/classes/unchained-monk/drifting-lotus/",
    );
    expect(results[0].className).toBe("Unchained Monk");
  });

  it("wires Associated Archetypes into SphereRelatedSections and sphere TOC", () => {
    const spherePageSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/pages/[system]/[sphere]/index.astro",
      ),
      "utf8",
    );
    const sphereRoutesSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/lib/spherePageRoutes.ts",
      ),
      "utf8",
    );
    const relatedSrc = readFileSync(
      path.resolve(
        process.cwd(),
        "packages/spheres/src/components/SphereRelatedSections.astro",
      ),
      "utf8",
    );
    expect(spherePageSrc).toContain("collectSphereArchetypes");
    expect(sphereRoutesSrc).toContain("associated-archetypes");
    expect(sphereRoutesSrc).toContain("Associated Archetypes");
    expect(relatedSrc).toContain('id="associated-archetypes"');
    expect(relatedSrc).toContain("data-pref-system=");
    expect(relatedSrc).toContain("data-pref-provenance=");
  });

  it("matches pre-indexed drawback and archetype lookups with single-shot helpers", () => {
    const books = new Map<string, BookMeta>([
      [
        "usop",
        {
          slug: "usop",
          title: "Ultimate Spheres of Power",
          publisher: "Drop Dead Studios",
          publishedDate: "2020-01-01",
          edition: "ultimate",
        },
      ],
    ]);
    const spheres = new Map<string, SphereEntry>([
      [
        "power:dark",
        {
          type: "sphere",
          id: "dark",
          system: "power",
          name: "Dark",
          icon: "dark",
          sourceBook: "usop",
          tags: [],
        },
      ],
    ]);
    const drawbacks = new Map<string, DrawbackEntry>([
      [
        "power:d1",
        {
          type: "drawback",
          id: "d1",
          system: "power",
          name: "Shadow Bound",
          sourceBook: "usop",
          drawbackKind: "sphere",
          drawbackValue: 1,
          sphere: "dark",
          tags: [],
        },
      ],
    ]);
    const classes = new Map<string, ClassEntry>([
      [
        "power:thaumaturge",
        {
          type: "class",
          id: "thaumaturge",
          system: "power",
          name: "Thaumaturge",
          sourceBook: "usop",
          tags: [],
          hitDie: "d8",
          alignment: "Any",
          startingWealth: "3d6 x 10 gp",
          skillRanks: 4,
          classSkills: [],
          babProgression: "medium",
          fortSaveProgression: "poor",
          refSaveProgression: "poor",
          willSaveProgression: "good",
          classTable: "[]",
          casterTier: "high",
        },
      ],
    ]);
    const archetypes: ArchetypeEntry[] = [
      {
        type: "archetype",
        id: "night-adept",
        system: "power",
        className: "thaumaturge",
        name: "Night Adept",
        spheres: ["dark"],
        sourceBook: "usop",
        tags: [],
      },
    ];
    const dbIdx = createSphereDrawbackIndex(drawbacks, books);
    expect(
      collectSphereDrawbacksFromIndex(dbIdx, "power", "dark", "ultimate"),
    ).toEqual(
      collectSphereDrawbacks(drawbacks, "power", "dark", "ultimate", books),
    );
    const arcIdx = createSphereArchetypeIndex(
      archetypes,
      spheres,
      classes,
      books,
    );
    const darkSphere = spheres.get("power:dark");
    if (!darkSphere) throw new Error("Expected power:dark fixture");
    expect(collectSphereArchetypesFromIndex(arcIdx, darkSphere)).toEqual(
      collectSphereArchetypes(archetypes, spheres, darkSphere, classes, books),
    );
  });

  it("keeps unchanged Ultimate partner spheres on Polished pages while excluding Ultimate entries and superseded partners", () => {
    const books = new Map<string, BookMeta>([
      [
        "dps-dark",
        {
          slug: "dps-dark",
          title: "Diamond-Polished Spheres: Dark",
          publisher: "Diamond Recreational Studios",
          publishedDate: "2024-01-01",
          edition: "polished",
        },
      ],
      [
        "usop",
        {
          slug: "usop",
          title: "Ultimate Spheres of Power",
          publisher: "Drop Dead Studios",
          publishedDate: "2020-01-01",
          edition: "ultimate",
        },
      ],
      [
        "sop",
        {
          slug: "sop",
          title: "Spheres of Power",
          publisher: "Drop Dead Studios",
          publishedDate: "2014-09-01",
          edition: "original",
        },
      ],
    ]);
    const darkPolished: SphereEntry = {
      type: "sphere",
      id: "dark",
      system: "power",
      name: "Dark",
      icon: "dark",
      sourceBook: "dps-dark",
      tags: [],
    };
    const darkUsop: SphereEntry = {
      type: "sphere",
      id: "dark-usop",
      canonicalId: "dark",
      system: "power",
      name: "Dark",
      icon: "dark",
      sourceBook: "usop",
      tags: [],
    };
    const illusionUlt: SphereEntry = {
      type: "sphere",
      id: "illusion",
      system: "power",
      name: "Illusion",
      icon: "illusion",
      sourceBook: "usop",
      tags: [],
    };
    const lightOrig: SphereEntry = {
      type: "sphere",
      id: "light-sop",
      system: "power",
      name: "Light",
      icon: "light",
      sourceBook: "sop",
      tags: [],
    };
    const sphereMap = new Map<string, SphereEntry>([
      ["power:dark", darkPolished],
      ["power:dark-usop", darkUsop],
      ["power:illusion", illusionUlt],
      ["power:light-sop", lightOrig],
    ]);
    const feats: FeatEntry[] = [
      {
        type: "feat",
        id: "polished-shadow-trick",
        system: "power",
        name: "Polished Shadow Trick",
        sphere: "dark",
        dualSphere: "illusion",
        sourceBook: "dps-dark",
        tags: [],
      },
      {
        type: "feat",
        id: "legacy-shadow-trick",
        system: "power",
        name: "Legacy Shadow Trick",
        sphere: "dark",
        dualSphere: "illusion",
        sourceBook: "usop",
        tags: [],
      },
      {
        type: "feat",
        id: "superseded-partner-trick",
        system: "power",
        name: "Superseded Partner Trick",
        sphere: "dark",
        dualSphere: "dark-usop",
        sourceBook: "dps-dark",
        tags: [],
      },
      {
        type: "feat",
        id: "orig-partner-trick",
        system: "power",
        name: "Orig Partner Trick",
        sphere: "dark",
        dualSphere: "light-sop",
        sourceBook: "dps-dark",
        tags: [],
      },
    ];
    const groups = collectDualSpheres(
      [],
      feats.filter((f) => f.sphere === "dark" || f.dualSphere === "dark"),
      sphereMap,
      darkPolished,
      books,
      { sphereIds: new Set(["dark-usop"]) },
    );
    expect(groups.map((g) => g.id)).toEqual(["illusion"]);
    expect(groups[0].entries.map((e) => e.id)).toEqual([
      "polished-shadow-trick",
    ]);

    // On a replaced Ultimate sphere's own page, its Ultimate partners and entries stay visible.
    const usopFeats: FeatEntry[] = [
      {
        type: "feat",
        id: "usop-shadow-trick",
        system: "power",
        name: "USoP Shadow Trick",
        sphere: "dark-usop",
        dualSphere: "illusion",
        sourceBook: "usop",
        tags: [],
      },
      {
        type: "feat",
        id: "usop-orig-partner-trick",
        system: "power",
        name: "USoP Orig Partner Trick",
        sphere: "dark-usop",
        dualSphere: "light-sop",
        sourceBook: "usop",
        tags: [],
      },
    ];
    const usopGroups = collectDualSpheresCore({
      talents: [],
      feats: usopFeats,
      sphereMap,
      currentSphere: darkUsop,
      bookMetaMap: books,
      entryPolicy: spheresEntryPolicy,
      isEntryCompatible: (entryEd, sphereEd) =>
        isCompatiblePowerEdition(
          entryEd as "polished" | "ultimate" | "original" | undefined,
          sphereEd as "polished" | "ultimate" | "original" | undefined,
        ),
      supersededSphereIds: new Set(["dark-usop"]),
    });
    expect(usopGroups.map((g) => g.id)).toEqual(["illusion"]);
    expect(usopGroups[0].entries.map((e) => e.id)).toEqual([
      "usop-shadow-trick",
    ]);
  });
});
