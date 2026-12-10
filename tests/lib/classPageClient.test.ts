// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CLASS_FEATURES_RESET_EVENT,
  initializeClassPage,
  teardownClassPage,
} from "../../src/lib/classPageClient";

const FEATURE = `
  <button type="button" class="trait-catalog-toggle is-collapsed" data-feature-id="bestial-trait" aria-expanded="false" aria-controls="bestial-trait-traits">Bestial Trait</button>
  <div class="trait-catalog-wrapper" id="bestial-trait-traits" aria-hidden="true" hidden="until-found">
    <div class="trait-catalog">
      <input type="search" data-trait-filter />
      <span data-trait-filter-status></span>
      <div class="entry-card-block" id="claws">Claws: a natural attack.</div>
      <div class="entry-card-block" id="gills">Gills: breathe water.</div>
      <p data-trait-filter-empty hidden>No options match that filter.</p>
    </div>
  </div>
`;

function el<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

const toggle = () => el<HTMLButtonElement>(".trait-catalog-toggle");
const wrapper = () => el(".trait-catalog-wrapper");

function filterBy(value: string): void {
  const input = el<HTMLInputElement>("[data-trait-filter]");
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  history.replaceState(null, "", "/spheres-wiki/power/classes/shifter/");
  document.body.innerHTML = `
    <details class="sphere-mobile-toc" open>
      <summary>On this page</summary>
      <a href="#gills">Gills</a>
    </details>
    <div id="feature">${FEATURE}</div>
  `;
});

afterEach(() => {
  teardownClassPage();
  document.body.innerHTML = "";
});

describe("classPageClient trait catalogs", () => {
  it("toggles a catalog and keeps it findable while collapsed", () => {
    initializeClassPage();
    expect(wrapper().getAttribute("hidden")).toBe("until-found");

    toggle().click();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(wrapper().hasAttribute("hidden")).toBe(false);

    toggle().click();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(wrapper().getAttribute("hidden")).toBe("until-found");
  });

  it("opens the catalog when Find-in-page matches inside it", () => {
    initializeClassPage();
    wrapper().dispatchEvent(new Event("beforematch"));
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(wrapper().getAttribute("aria-hidden")).toBe("false");
  });

  it("filters traits by text and reports matches", () => {
    initializeClassPage();

    filterBy("water");
    expect(el("#claws").hidden).toBe(true);
    expect(el("#gills").hidden).toBe(false);
    expect(el("[data-trait-filter-status]").textContent).toBe("1 of 2 match");
    expect(el("[data-trait-filter-empty]").hidden).toBe(true);

    filterBy("no-such-trait");
    expect(el("[data-trait-filter-empty]").hidden).toBe(false);

    filterBy("");
    expect(el("#claws").hidden).toBe(false);
    expect(el("[data-trait-filter-status]").textContent).toBe("");
  });

  it("closes the mobile outline and reveals a filtered, collapsed target", () => {
    initializeClassPage();
    filterBy("claws");

    el<HTMLAnchorElement>('a[href="#gills"]').click();

    expect(el<HTMLDetailsElement>(".sphere-mobile-toc").open).toBe(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(el("#gills").hidden).toBe(false);
    expect(el<HTMLInputElement>("[data-trait-filter]").value).toBe("");
  });

  it("reveals the trait named in the URL hash on load", () => {
    history.replaceState(null, "", "#claws");
    initializeClassPage();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("binds rebuilt cards after an archetype reset without double binding", () => {
    initializeClassPage();
    // A reset with unchanged DOM must not add a second click listener.
    document.dispatchEvent(new CustomEvent(CLASS_FEATURES_RESET_EVENT));
    toggle().click();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");

    el("#feature").innerHTML = FEATURE;
    document.dispatchEvent(new CustomEvent(CLASS_FEATURES_RESET_EVENT));
    toggle().click();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("detaches every listener on teardown", () => {
    initializeClassPage();
    teardownClassPage();

    toggle().click();
    filterBy("water");

    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(el("#claws").hidden).toBe(false);
  });
});
