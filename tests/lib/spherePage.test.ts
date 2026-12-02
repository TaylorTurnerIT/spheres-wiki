// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  advancedTierLabel,
  buildRenderedSphereSections,
  buildSphereFilterFacets,
  buildSphereInventorySummary,
  buildSphereMetaDescription,
  collectPairedSpheres,
  collectSphereDrawbacks,
} from "../../src/lib/spherePage";
import {
  extractCardCopyText,
  initializeSpherePage,
  matchesSphereCard,
  readStateFromUrl,
  teardownSpherePage,
} from "../../src/lib/spherePageClient";
import type {
  BookMeta,
  DrawbackEntry,
  FeatEntry,
  SphereEntry,
  TagEntry,
  TalentEntry,
} from "../../src/lib/types";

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

  it("formats plain inventory summaries and per-page meta descriptions", () => {
    expect(
      buildSphereInventorySummary({
        baseCount: 1,
        talentCount: 66,
        featCount: 33,
        bookCount: 10,
      }),
    ).toBe("1 base ability, 66 talents, 33 feats across 10 books");

    expect(
      buildSphereInventorySummary({
        baseCount: 0,
        talentCount: 1,
        featCount: 0,
        bookCount: 1,
      }),
    ).toBe("1 talent");

    expect(
      buildSphereInventorySummary({
        baseCount: 0,
        talentCount: 0,
        featCount: 0,
        bookCount: 1,
      }),
    ).toBe("Reference rules and overview");

    expect(
      buildSphereMetaDescription(
        "Alteration",
        "Spheres of Power",
        "Change physical makeup of creatures",
        { baseCount: 1, talentCount: 66, featCount: 33, bookCount: 10 },
      ),
    ).toBe(
      "Change physical makeup of creatures. Alteration sphere (Spheres of Power): 1 base ability, 66 talents, 33 feats across 10 books.",
    );

    expect(
      buildSphereMetaDescription("Athletics", "Spheres of Might", undefined, {
        baseCount: 6,
        talentCount: 40,
        featCount: 3,
        bookCount: 4,
      }),
    ).toBe(
      "Athletics sphere for Spheres of Might: 6 base abilities, 40 talents, 3 feats across 4 books.",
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

    expect(facets.tierOptions.map((o) => [o.value, o.count])).toEqual([
      ["all", 4],
      ["basic", 2],
      ["advanced", 1],
      ["feat", 1],
    ]);
    expect(facets.bookOptions[0]).toEqual({
      value: "ultimate-spheres-of-power",
      label: "Ultimate Spheres of Power",
      count: 2,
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

  it("collects paired spheres and Power sphere drawbacks cleanly", () => {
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
    expect(
      collectPairedSpheres([], feats, sphereMap, alterationSphere),
    ).toEqual([{ id: "destruction", name: "Destruction", count: 1 }]);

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

    expect(collectSphereDrawbacks(drawbacks, "power", "alteration")).toEqual([
      { id: "dual-one", name: "Alpha Dual" },
      { id: "lycanthropic", name: "Lycanthropic" },
    ]);
    expect(collectSphereDrawbacks(drawbacks, "might", "alteration")).toEqual(
      [],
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
      catalogData: {
        tier: "basic",
        tags: ["body"],
        book: "ultimate-spheres-of-power",
      },
    });
    expect(rendered[0].categories[0].cards[1]).toMatchObject({
      id: "explosive-shape",
      Content: "F_CONTENT",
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

function mountSphereFixture(): void {
  document.body.innerHTML = `
    <div class="sphere-page" data-sphere-page>
      <select id="sphere-switcher">
        <option value="/spheres-wiki/power/alteration/" selected>Alteration</option>
        <option value="/spheres-wiki/power/destruction/">Destruction</option>
      </select>
      <details class="sphere-mobile-toc" open>
        <summary>On this page</summary>
        <button data-toggle-all-sections type="button">Collapse all</button>
        <a href="#aberrant-body">Aberrant Body</a>
      </details>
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
        <div id="sphere-filter-active-bar" hidden>
          <span id="sphere-filter-status"></span>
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
              <span data-section-count="body-talents">2</span>
            </button>
            <div class="section-entries" id="body-talents-entries" aria-hidden="false">
              <details class="entry-card-block entry-card--collapsible" id="aberrant-body" open data-sphere-catalog-card data-entry-tier="basic" data-entry-tags="body" data-entry-book="ultimate-spheres-of-power">
                <summary>
                  <span class="talent-name">Aberrant Body</span>
                  <span class="talent-source">Ultimate Spheres of Power</span>
                </summary>
                <div class="entry-card-body">
                  <div class="entry-description"><p>Acid spit and many eyes.</p><ul><li>Cannot be flanked.</li></ul></div>
                  <button type="button" class="entry-copy-btn" data-anchor-copy="aberrant-body" data-anchor-name="Aberrant Body"><svg><use href="#ui-link"></use></svg><span class="entry-copy-label">Copy link</span></button>
                  <button type="button" class="entry-copy-btn" data-text-copy="aberrant-body" data-anchor-name="Aberrant Body"><svg><use href="#ui-copy"></use></svg><span class="entry-copy-label">Copy text</span></button>
                </div>
              </details>
              <details class="entry-card-block entry-card--collapsible" id="cosmic-body" open data-sphere-catalog-card data-entry-tier="advanced" data-entry-tags="body" data-entry-book="alienists-handbook">
                <summary>Cosmic Body</summary>
                <div class="entry-card-body">
                  <div class="entry-description">Starlight cosmic resilience.</div>
                </div>
              </details>
            </div>
          </div>
        </div>
        <div class="section-group" id="group-feats">
          <div class="section-block" id="block-feats">
            <button type="button" class="section-heading-toggle" aria-expanded="true" data-cat-id="dual-feats">
              <span class="section-heading-text" id="dual-feats">Dual Sphere Feats</span>
              <span data-section-count="dual-feats">1</span>
            </button>
            <div class="section-entries" id="dual-feats-entries" aria-hidden="false">
              <details class="entry-card-block entry-card--collapsible" id="explosive-shape" open data-sphere-catalog-card data-entry-tier="feat" data-entry-tags="dual-sphere" data-entry-book="alienists-handbook">
                <summary>Explosive Shape</summary>
                <div class="entry-card-body">
                  <div class="entry-description">Explosive shapeshift burst.</div>
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>
      <nav class="toc">
        <div class="toc-header">
          <p class="toc-title">On This Page</p>
          <button id="toggle-all-sections" data-toggle-all-sections type="button">Collapse all</button>
        </div>
        <ul class="toc-list">
          <li class="toc-group" id="toc-group-talents">
            <ul class="toc-group-categories">
              <li class="toc-category" data-toc-section="body-talents">
                <a href="#body-talents" class="toc-cat-link">
                  <span>Body Talents</span>
                  <span class="toc-cat-level">2</span>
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
                  <span class="toc-cat-level">1</span>
                </a>
                <div class="toc-sub-list"><div class="toc-sub-inner">
                  <a href="#explosive-shape" data-toc-item="explosive-shape">Explosive Shape</a>
                </div></div>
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
    window.history.replaceState(null, "", "/spheres-wiki/power/alteration/");
    mountSphereFixture();
  });

  afterEach(() => {
    teardownSpherePage();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("parses URL filter parameters safely against valid facet sets", () => {
    const state = readStateFromUrl(
      "?q=Dragon&tier=advanced&tag=invalid&book=alienists-handbook&view=compact",
      new Set(["all", "basic", "advanced"]),
      new Set(["all", "body"]),
      new Set(["all", "alienists-handbook"]),
    );
    expect(state).toEqual({
      q: "dragon",
      tier: "advanced",
      tag: "all",
      book: "alienists-handbook",
      view: "compact",
    });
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

    search.value = "acid";
    search.dispatchEvent(new Event("input"));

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
    expect(status.textContent).toBe("Showing 1 of 3");
    expect(window.location.search).toBe("?q=acid");
  });

  it("shows empty state for unmatched queries and resets cleanly", () => {
    initializeSpherePage();
    const search = document.getElementById(
      "sphere-filter-search",
    ) as HTMLInputElement;
    const activeBar = document.getElementById("sphere-filter-active-bar");
    const reset = document.getElementById("sphere-filter-reset");
    const empty = document.getElementById("sphere-filter-empty");

    search.value = "nonexistent-xyz";
    search.dispatchEvent(new Event("input"));
    expect(empty?.hidden).toBe(false);
    expect(document.getElementById("sphere-filter-status")?.textContent).toBe(
      "Showing 0 of 3",
    );

    reset?.click();
    expect(empty?.hidden).toBe(true);
    expect(activeBar?.hidden).toBe(true);
    expect(document.getElementById("cosmic-body")?.hidden).toBe(false);
    expect(document.getElementById("group-feats")?.hidden).toBe(false);
    expect(window.location.search).toBe("");
  });

  it("toggles native details cards via Collapsed/Expanded and supports tier filtering", () => {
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
    const card = document.getElementById("aberrant-body") as HTMLDetailsElement;

    expect(card.open).toBe(true);
    if (compactRadio) {
      compactRadio.checked = true;
      compactRadio.dispatchEvent(new Event("change"));
    }
    expect(catalog?.dataset.density).toBe("compact");
    expect(card.open).toBe(false);
    expect(window.location.search).toBe("?view=compact");

    // Expanding back to full re-opens cards
    if (fullRadio) {
      fullRadio.checked = true;
      fullRadio.dispatchEvent(new Event("change"));
    }
    expect(card.open).toBe(true);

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

  it("keeps relocated Collapse all synced across desktop + mobile, opens hash details, and copies links", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    initializeSpherePage();
    const desktopToggleAll = document.getElementById(
      "toggle-all-sections",
    ) as HTMLButtonElement;
    const allToggleAllBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        "[data-toggle-all-sections]",
      ),
    );
    const toggles = Array.from(
      document.querySelectorAll<HTMLButtonElement>(".section-heading-toggle"),
    );
    const card = document.getElementById("aberrant-body") as HTMLDetailsElement;
    card.open = false;

    // Manually collapse all categories -> both Collapse all buttons update to Expand all
    for (const btn of toggles) btn.click();
    for (const btn of allToggleAllBtns) {
      expect(btn.textContent?.trim()).toBe("Expand all");
    }

    // Clicking an anchor inside mobile TOC opens collapsed section + collapsed details card
    const mobileLink = document.querySelector<HTMLAnchorElement>(
      '.sphere-mobile-toc a[href="#aberrant-body"]',
    );
    mobileLink?.click();
    expect(toggles[0].getAttribute("aria-expanded")).toBe("true");
    expect(card.open).toBe(true);
    expect(
      document.querySelector<HTMLDetailsElement>(".sphere-mobile-toc")?.open,
    ).toBe(false);
    expect(desktopToggleAll.textContent?.trim()).toBe("Collapse all");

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
    search.value = "acid";
    search.dispatchEvent(new Event("input"));
    expect(document.getElementById("sphere-filter-status")?.textContent).toBe(
      "Showing 1 of 2",
    );

    const focusSpy = vi.spyOn(search, "focus");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "/" }));
    expect(focusSpy).toHaveBeenCalledOnce();
  });
});
