// @vitest-environment happy-dom

import { bindCollapseToggle } from "@spheres-wiki/core/lib/collapseClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDefaultPreferences,
  type ContentPreferences,
} from "../../sites/spheres/src/spheres/lib/contentPreferences";
import { applyDomPreferenceFilters } from "../../sites/spheres/src/spheres/lib/preferencesDomClient";

const ARCHETYPE_GROUPS_HTML = `
  <div class="arc-class-group" id="group-ult-only">
    <div class="arc-list">
      <div class="arc-entry" id="ult-arc" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate"></div>
    </div>
  </div>
  <div class="arc-class-group" id="group-orig-only">
    <div class="arc-list">
      <div class="arc-entry" id="orig-arc" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original"></div>
    </div>
  </div>
  <div class="arc-class-group" id="group-mixed">
    <div class="arc-list">
      <div class="arc-entry" id="mixed-ult" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate"></div>
      <div class="arc-entry" id="mixed-orig" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original"></div>
    </div>
  </div>
  <div class="arc-class-group" id="group-3pp">
    <div class="arc-list">
      <div class="arc-entry" id="studio-m-arc" data-pref-system="power" data-pref-provenance="pub:studio-m"></div>
    </div>
  </div>
`;

const ARCHETYPE_SYSTEMS_HTML = `
  <div class="arc-system-block" id="system-power">
    <div class="arc-class-group" id="class-incanter">
      <div class="arc-list">
        <div class="arc-entry" id="incanter-dds" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate"></div>
        <div class="arc-entry" id="incanter-studio-m" data-pref-system="power" data-pref-provenance="pub:studio-m edition:ultimate"></div>
      </div>
    </div>
    <div class="arc-class-group" id="class-mageknight">
      <div class="arc-list">
        <div class="arc-entry" id="mageknight-legendary" data-pref-system="power" data-pref-provenance="pub:legendary-games edition:ultimate"></div>
      </div>
    </div>
  </div>
  <div class="arc-system-block" id="system-might">
    <div class="arc-class-group" id="class-commander">
      <div class="arc-list">
        <div class="arc-entry" id="commander-dds" data-pref-system="might" data-pref-provenance="pub:drop-dead-studios"></div>
      </div>
    </div>
  </div>
`;

function hiddenIds(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>("[id]"))
    .filter((element) => element.hidden)
    .map((element) => element.id);
}

function groupHiddenState() {
  return {
    ultOnly: document.getElementById("group-ult-only")?.hidden,
    origOnly: document.getElementById("group-orig-only")?.hidden,
    mixed: document.getElementById("group-mixed")?.hidden,
    thirdParty: document.getElementById("group-3pp")?.hidden,
  };
}

describe("preferencesDomClient", () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = ARCHETYPE_GROUPS_HTML;
  });

  afterEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("hides .arc-class-group containers whose .arc-entry children are all hidden by edition preferences", () => {
    const ultimatePrefs = buildDefaultPreferences();
    expect(applyDomPreferenceFilters(ultimatePrefs)).toBe(2);
    expect(groupHiddenState()).toEqual({
      ultOnly: false,
      origOnly: true,
      mixed: false,
      thirdParty: false,
    });

    const originalPrefs: ContentPreferences = {
      ...ultimatePrefs,
      powerEdition: "original",
    };
    expect(applyDomPreferenceFilters(originalPrefs)).toBe(2);
    expect(groupHiddenState()).toEqual({
      ultOnly: true,
      origOnly: false,
      mixed: false,
      thirdParty: false,
    });
  });

  it("hides .arc-class-group containers whose .arc-entry children are all hidden by publisher preferences", () => {
    const hideStudioM: ContentPreferences = {
      ...buildDefaultPreferences(),
      hiddenPublishers: ["studio-m"],
    };
    expect(applyDomPreferenceFilters(hideStudioM)).toBe(3);
    expect(groupHiddenState()).toEqual({
      ultOnly: false,
      origOnly: true,
      mixed: false,
      thirdParty: true,
    });
  });

  describe("/archetypes/ system blocks", () => {
    beforeEach(() => {
      document.body.innerHTML = ARCHETYPE_SYSTEMS_HTML;
    });

    it("keeps the class group and system block when only some entries are hidden", () => {
      applyDomPreferenceFilters({
        ...buildDefaultPreferences(),
        hiddenPublishers: ["studio-m"],
      });
      expect(hiddenIds()).toEqual(["incanter-studio-m"]);
    });

    it("keeps the system block when one of its class groups is entirely hidden", () => {
      applyDomPreferenceFilters({
        ...buildDefaultPreferences(),
        hiddenPublishers: ["legendary-games"],
      });
      expect(hiddenIds()).toEqual(["class-mageknight", "mageknight-legendary"]);
    });

    it("hides a system block with no visible class group and restores it on switching back", () => {
      const ultimatePrefs = buildDefaultPreferences();
      applyDomPreferenceFilters({ ...ultimatePrefs, powerEdition: "original" });
      expect(hiddenIds()).toEqual([
        "system-power",
        "class-incanter",
        "incanter-dds",
        "incanter-studio-m",
        "class-mageknight",
        "mageknight-legendary",
      ]);

      applyDomPreferenceFilters(ultimatePrefs);
      expect(hiddenIds()).toEqual([]);
    });
  });

  it("ignores native select options that use data-opt-pref-* attributes", () => {
    document.body.innerHTML = `
      <select id="archetype-select" multiple>
        <option value="orig-arc" data-opt-pref-system="power" data-opt-pref-provenance="pub:drop-dead-studios edition:original">Original</option>
        <option value="ult-arc" data-opt-pref-system="power" data-opt-pref-provenance="pub:drop-dead-studios edition:ultimate">Ultimate</option>
      </select>
    `;
    const hideDds: ContentPreferences = {
      ...buildDefaultPreferences(),
      hiddenPublishers: ["drop-dead-studios"],
    };
    expect(applyDomPreferenceFilters(hideDds)).toBe(0);
    const options = Array.from(document.querySelectorAll("option"));
    expect(options.every((opt) => !opt.hidden)).toBe(true);
  });

  it("preserves preference-hidden trait catalogs when bindCollapseToggle runs afterwards", () => {
    document.body.innerHTML = `
      <div class="trait-catalog">
        <button class="trait-catalog-toggle" aria-expanded="false" aria-controls="cat-list">Traits</button>
        <div id="cat-list" class="trait-catalog-wrapper" hidden="until-found" aria-hidden="true">
          <div class="entry-card-block" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Trait</div>
        </div>
      </div>
    `;
    const hideOrig: ContentPreferences = {
      ...buildDefaultPreferences(),
      powerEdition: "polished",
    };
    applyDomPreferenceFilters(hideOrig);
    const btn = document.querySelector<HTMLButtonElement>(
      ".trait-catalog-toggle",
    );
    const wrapper = document.querySelector<HTMLElement>(
      ".trait-catalog-wrapper",
    );
    expect(btn?.hidden).toBe(true);
    expect(wrapper?.getAttribute("hidden")).toBe("");

    if (btn && wrapper) {
      bindCollapseToggle(btn, wrapper);
    }
    expect(wrapper?.getAttribute("hidden")).toBe("");
    expect(wrapper?.hidden).toBe(true);
  });

  it("hides .class-archetypes and its desktop/mobile TOC links when all archetypes are filtered out", () => {
    document.body.innerHTML = `
      <nav class="toc">
        <ul class="toc-list">
          <li class="toc-group" id="toc-options-group">
            <ul class="toc-group-categories">
              <li class="toc-category" id="toc-cat-archetypes" data-toc-section="archetypes">
                <a href="#archetypes" class="toc-cat-link">Archetypes</a>
              </li>
            </ul>
          </li>
        </ul>
      </nav>
      <details class="sphere-mobile-toc">
        <div class="sphere-mobile-toc-group" id="mobile-options-group">
          <a href="#archetypes" id="mobile-link-archetypes" class="sphere-mobile-toc-link">Archetypes</a>
        </div>
      </details>
      <section class="class-archetypes" id="class-archetypes-sec">
        <h2 id="archetypes" class="class-table-heading">Archetypes</h2>
        <div class="class-archetypes-group" id="arc-group-main">
          <ul class="class-archetypes-list">
            <li id="arc-ult" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate">Warshifter</li>
          </ul>
        </div>
      </section>
    `;

    applyDomPreferenceFilters({
      ...buildDefaultPreferences(),
      powerEdition: "original",
    });
    expect(document.getElementById("arc-ult")?.hidden).toBe(true);
    expect(document.getElementById("arc-group-main")?.hidden).toBe(true);
    expect(document.getElementById("class-archetypes-sec")?.hidden).toBe(true);
    expect(document.getElementById("toc-cat-archetypes")?.hidden).toBe(true);
    expect(document.getElementById("toc-options-group")?.hidden).toBe(true);
    expect(document.getElementById("mobile-link-archetypes")?.hidden).toBe(
      true,
    );
    expect(document.getElementById("mobile-options-group")?.hidden).toBe(true);

    applyDomPreferenceFilters(buildDefaultPreferences());
    expect(document.getElementById("class-archetypes-sec")?.hidden).toBe(false);
    expect(document.getElementById("toc-cat-archetypes")?.hidden).toBe(false);
    expect(document.getElementById("toc-options-group")?.hidden).toBe(false);
    expect(document.getElementById("mobile-link-archetypes")?.hidden).toBe(
      false,
    );
    expect(document.getElementById("mobile-options-group")?.hidden).toBe(false);
  });

  it("hides sphere Associated Archetypes section and TOC category when all cards are filtered out", () => {
    document.body.innerHTML = `
      <nav class="toc">
        <ul class="toc-list">
          <li class="toc-group" id="toc-related-group">
            <ul class="toc-group-categories">
              <li class="toc-category" id="toc-cat-associated" data-toc-section="associated-archetypes">
                <a href="#associated-archetypes" class="toc-cat-link">Associated Archetypes</a>
              </li>
            </ul>
          </li>
        </ul>
      </nav>
      <div class="sphere-related" id="sphere-related-wrap" data-sphere-related>
        <div class="section-group" id="related-group">
          <div class="section-block" id="associated-block" data-associated-archetypes>
            <h2><span id="associated-archetypes">Associated Archetypes</span></h2>
            <div class="section-entries" id="associated-archetypes-entries">
              <ul class="associated-archetypes-grid">
                <li class="associated-archetype-card" id="assoc-card" data-pref-system="power" data-pref-provenance="pub:diamond-recreational-studios edition:polished">Polished</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    `;

    applyDomPreferenceFilters({
      ...buildDefaultPreferences(),
      hiddenPublishers: ["diamond-recreational-studios"],
    });
    expect(document.getElementById("assoc-card")?.hidden).toBe(true);
    expect(document.getElementById("associated-block")?.hidden).toBe(true);
    expect(document.getElementById("related-group")?.hidden).toBe(true);
    expect(document.getElementById("sphere-related-wrap")?.hidden).toBe(true);
    expect(document.getElementById("toc-cat-associated")?.hidden).toBe(true);
    expect(document.getElementById("toc-related-group")?.hidden).toBe(true);

    applyDomPreferenceFilters(buildDefaultPreferences());
    expect(document.getElementById("associated-block")?.hidden).toBe(false);
    expect(document.getElementById("sphere-related-wrap")?.hidden).toBe(false);
    expect(document.getElementById("toc-cat-associated")?.hidden).toBe(false);
    expect(document.getElementById("toc-related-group")?.hidden).toBe(false);
  });

  it("keeps mixed-card .section-block visible when only one card type is fully hidden", () => {
    document.body.innerHTML = `
      <div class="section-block" id="mixed-entry-dual">
        <div class="entry-card-block" id="visible-entry" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate">Ultimate</div>
        <div class="dual-sphere-card" id="hidden-dual">
          <ul class="dual-sphere-entries">
            <li id="hidden-dual-item" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Original</li>
          </ul>
        </div>
      </div>
      <div class="section-block" id="mixed-entry-assoc">
        <div class="entry-card-block" id="hidden-entry" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Original</div>
        <div class="associated-archetype-card" id="visible-assoc" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate">Ultimate</div>
      </div>
      <div class="section-block" id="mixed-all-hidden">
        <div class="entry-card-block" id="all-hidden-entry" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Original</div>
        <div class="dual-sphere-card" id="all-hidden-dual">
          <ul class="dual-sphere-entries">
            <li id="all-hidden-dual-item" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Original</li>
          </ul>
        </div>
      </div>
    `;

    applyDomPreferenceFilters(buildDefaultPreferences());
    expect(document.getElementById("visible-entry")?.hidden).toBe(false);
    expect(document.getElementById("hidden-dual")?.hidden).toBe(true);
    expect(document.getElementById("mixed-entry-dual")?.hidden).toBe(false);

    expect(document.getElementById("hidden-entry")?.hidden).toBe(true);
    expect(document.getElementById("visible-assoc")?.hidden).toBe(false);
    expect(document.getElementById("mixed-entry-assoc")?.hidden).toBe(false);

    expect(document.getElementById("mixed-all-hidden")?.hidden).toBe(true);
  });

  it("skips document.cookie IPC when applyDomPreferenceFilters reads default preferences", () => {
    document.body.innerHTML = `
      <div class="entry-card-block" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original">Original</div>
    `;
    const cookieGetter = vi.spyOn(document, "cookie", "get");
    try {
      applyDomPreferenceFilters();
      expect(cookieGetter).not.toHaveBeenCalled();
    } finally {
      cookieGetter.mockRestore();
    }
  });
});
