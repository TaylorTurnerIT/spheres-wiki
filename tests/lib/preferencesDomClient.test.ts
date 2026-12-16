// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bindCollapseToggle } from "../../src/core/lib/collapseClient";
import {
  buildDefaultPreferences,
  type ContentPreferences,
} from "../../src/spheres/lib/contentPreferences";
import { applyDomPreferenceFilters } from "../../src/spheres/lib/preferencesDomClient";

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
});
