// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildDefaultPreferences,
  type ContentPreferences,
} from "../../src/lib/contentPreferences";
import { applyDomPreferenceFilters } from "../../src/lib/preferencesDomClient";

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
});
